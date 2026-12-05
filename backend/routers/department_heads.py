"""
Router Trưởng phòng ban (Giai đoạn 1 — Backend nền tảng):
1. Quản lý chỉ định (prefix /api/department-heads, require_admin_or_hr):
   - GET    /api/department-heads             : danh sách mọi phòng ban kèm trưởng hiện tại & cờ hợp lệ.
   - PUT    /api/department-heads/{department}: gán/thay trưởng phòng trong 1 transaction + log + thông báo.
   - DELETE /api/department-heads/{department}: gỡ chỉ định trưởng phòng + log + thông báo.
2. Cổng Trưởng phòng (prefix /api/department/me, require_department_head):
   - KHÔNG nhận tên phòng ban từ client; luôn lấy managed_department từ JWT qua require_department_head.
   - GET /api/department/me/members   : thành viên cùng phòng (CHỈ 8 trường an toàn, không lương/CCCD/email cá nhân/địa chỉ/ngày sinh).
   - GET /api/department/me/attendance: chấm công phòng theo ngày (mặc định hôm nay, chỉ xem).
   - GET /api/department/me/overview  : tổng quan phòng hôm nay (thành viên, nghỉ phép, đi muộn, vắng).
"""
import logging
from datetime import date, datetime
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel

from backend.config import payroll_config
from backend.routers.employees import get_db
from backend.services.auth_deps import require_admin_or_hr
from backend.services.department_scope import (
    _is_employee_role,
    ensure_department_heads_schema,
    evaluate_head_assignment_validity,
    require_department_head,
)
from backend.services.notification_service import notify

logger = logging.getLogger(__name__)

heads_router = APIRouter(prefix="/api/department-heads", tags=["Department Heads"])
dept_me_router = APIRouter(prefix="/api/department/me", tags=["Department Head Portal"])


class AssignDepartmentHeadPayload(BaseModel):
    employee_id: int


def _get_client_ip(request: Optional[Request]) -> Optional[str]:
    if request is None:
        return None
    fwd = request.headers.get("x-forwarded-for") if request.headers else None
    if fwd:
        return fwd.split(",")[0].strip()[:64]
    if request.client and request.client.host:
        return str(request.client.host)[:64]
    return None


def _write_change_log(cursor, actor_uid: int, field: str, old_val: str, new_val: str, ip: Optional[str]) -> None:
    try:
        cursor.execute(
            """
            INSERT INTO `account_change_logs` (`user_id`, `field`, `old_value`, `new_value`, `ip`)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (actor_uid, field, old_val, new_val, ip),
        )
    except Exception:
        logger.exception("Không thể ghi account_change_logs cho field=%s", field)


def _list_all_departments(cursor) -> List[str]:
    depts: List[str] = []
    seen = set()
    try:
        cursor.execute("SELECT `name` FROM `departments` ORDER BY `name` ASC")
        for r in (cursor.fetchall() or []):
            n = str(r.get("name") or "").strip()
            if n and n not in seen:
                seen.add(n)
                depts.append(n)
    except Exception:
        pass
    try:
        cursor.execute(
            """
            SELECT DISTINCT `department`
            FROM `employees`
            WHERE `department` IS NOT NULL AND TRIM(`department`) != ''
            ORDER BY `department` ASC
            """
        )
        for r in (cursor.fetchall() or []):
            n = str(r.get("department") or "").strip()
            if n and n not in seen:
                seen.add(n)
                depts.append(n)
    except Exception:
        pass
    return depts


def _department_exists(cursor, department: str) -> bool:
    clean = (department or "").strip()
    if not clean:
        return False
    try:
        cursor.execute("SELECT `id` FROM `departments` WHERE `name` = %s LIMIT 1", (clean,))
        if cursor.fetchone():
            return True
    except Exception:
        pass
    try:
        cursor.execute("SELECT `id` FROM `employees` WHERE `department` = %s LIMIT 1", (clean,))
        if cursor.fetchone():
            return True
    except Exception:
        pass
    return False


# ====================================================================
# 1. QUẢN LÝ CHỈ ĐỊNH TRƯỞNG PHÒNG (Admin / HR)
# ====================================================================

@heads_router.get("")
@heads_router.get("/")
def list_department_heads(_user: Dict[str, Any] = Depends(require_admin_or_hr)):
    """Trả danh sách mọi phòng ban kèm thông tin trưởng phòng hiện tại và cờ hợp lệ (is_valid)."""
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        ensure_department_heads_schema(conn)
        with conn.cursor() as cursor:
            all_depts = _list_all_departments(cursor)
            cursor.execute(
                """
                SELECT
                    dh.`department` AS dh_department,
                    dh.`employee_id` AS employee_id,
                    dh.`assigned_by` AS assigned_by,
                    dh.`assigned_at` AS assigned_at,
                    e.`employee_code` AS employee_code,
                    e.`full_name` AS full_name,
                    e.`avatar` AS avatar,
                    e.`department` AS emp_department,
                    e.`status` AS emp_status,
                    e.`user_id` AS user_id,
                    u.`role_id` AS role_id,
                    r.`role_name` AS role_name
                FROM `department_heads` dh
                LEFT JOIN `employees` e ON dh.`employee_id` = e.`id`
                LEFT JOIN `users` u ON e.`user_id` = u.`id`
                LEFT JOIN `roles` r ON u.`role_id` = r.`id`
                """
            )
            head_rows = cursor.fetchall() or []
            head_map: Dict[str, Dict[str, Any]] = {}
            for hr in head_rows:
                d_name = str(hr.get("dh_department") or "").strip()
                if d_name:
                    head_map[d_name] = hr
                    if d_name not in all_depts:
                        all_depts.append(d_name)

            data = []
            for d_name in all_depts:
                hr = head_map.get(d_name)
                if not hr:
                    data.append(
                        {
                            "department": d_name,
                            "employee_id": None,
                            "employee_code": None,
                            "full_name": None,
                            "avatar": None,
                            "employee_status": None,
                            "is_valid": False,
                            "invalid_reason": None,
                            "assigned_by": None,
                            "assigned_at": None,
                        }
                    )
                else:
                    valid, invalid_reason = evaluate_head_assignment_validity(hr)
                    assigned_at = hr.get("assigned_at")
                    data.append(
                        {
                            "department": d_name,
                            "employee_id": int(hr["employee_id"]) if hr.get("employee_id") is not None else None,
                            "employee_code": hr.get("employee_code"),
                            "full_name": hr.get("full_name"),
                            "avatar": hr.get("avatar"),
                            "employee_status": hr.get("emp_status"),
                            "is_valid": valid,
                            "invalid_reason": invalid_reason,
                            "assigned_by": int(hr["assigned_by"]) if hr.get("assigned_by") is not None else None,
                            "assigned_at": (
                                assigned_at.strftime("%Y-%m-%d %H:%M:%S")
                                if hasattr(assigned_at, "strftime")
                                else (str(assigned_at)[:19] if assigned_at else None)
                            ),
                        }
                    )

            return {"success": True, "data": data}
    finally:
        conn.close()


@heads_router.put("/{department}")
def assign_department_head(
    department: str,
    payload: AssignDepartmentHeadPayload,
    request: Request,
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """Chỉ định hoặc thay đổi trưởng phòng ban trong 1 transaction + log + thông báo."""
    clean_dept = (department or "").strip()
    if not clean_dept:
        raise HTTPException(status_code=400, detail="Tên phòng ban không hợp lệ")

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    actor_uid = int(auth_user["user_id"])
    client_ip = _get_client_ip(request)
    try:
        ensure_department_heads_schema(conn)
        with conn.cursor() as cursor:
            if not _department_exists(cursor, clean_dept):
                raise HTTPException(status_code=404, detail=f"Không tìm thấy phòng ban '{clean_dept}'")

            cursor.execute(
                """
                SELECT
                    e.`id`, e.`full_name`, e.`department`, e.`status`, e.`user_id`,
                    u.`role_id`, r.`role_name`
                FROM `employees` e
                LEFT JOIN `users` u ON e.`user_id` = u.`id`
                LEFT JOIN `roles` r ON u.`role_id` = r.`id`
                WHERE e.`id` = %s
                LIMIT 1
                """,
                (int(payload.employee_id),),
            )
            emp = cursor.fetchone()
            if not emp:
                raise HTTPException(status_code=404, detail="Không tìm thấy hồ sơ nhân viên")

            emp_dept = str(emp.get("department") or "").strip()
            if emp_dept != clean_dept:
                raise HTTPException(
                    status_code=400,
                    detail=f"Nhân viên không thuộc phòng ban '{clean_dept}' (hiện thuộc '{emp_dept or 'Chưa phân phòng'}')",
                )

            if emp.get("user_id") is None:
                raise HTTPException(
                    status_code=400,
                    detail="Nhân viên chưa có tài khoản đăng nhập liên kết, không thể chỉ định làm trưởng phòng",
                )

            emp_status = str(emp.get("status") or "").strip()
            if emp_status not in payroll_config.HEAD_ALLOWED_STATUSES:
                raise HTTPException(
                    status_code=400,
                    detail=f"Chỉ nhân viên ở trạng thái {', '.join(payroll_config.HEAD_ALLOWED_STATUSES)} mới được chỉ định làm trưởng phòng (hiện tại: '{emp_status}')",
                )

            if not _is_employee_role(emp.get("role_id"), emp.get("role_name")):
                raise HTTPException(
                    status_code=400,
                    detail="Chỉ tài khoản có vai trò Employee mới được chỉ định làm trưởng phòng ban",
                )

            # Kiểm tra nhân viên này đã là trưởng phòng ban KHÁC chưa
            cursor.execute(
                "SELECT `department` FROM `department_heads` WHERE `employee_id` = %s AND `department` != %s LIMIT 1",
                (int(payload.employee_id), clean_dept),
            )
            other_dh = cursor.fetchone()
            if other_dh:
                raise HTTPException(
                    status_code=409,
                    detail=f"Nhân viên này hiện đã là trưởng phòng '{other_dh['department']}' (mỗi người chỉ được làm trưởng tối đa 1 phòng)",
                )

            # Kiểm tra trưởng phòng cũ (nếu có) để ghi log & gửi thông báo
            cursor.execute(
                """
                SELECT dh.`employee_id`, e.`user_id` AS old_user_id, e.`full_name` AS old_name
                FROM `department_heads` dh
                LEFT JOIN `employees` e ON dh.`employee_id` = e.`id`
                WHERE dh.`department` = %s
                LIMIT 1
                """,
                (clean_dept,),
            )
            old_head = cursor.fetchone()

        # Thực thi thay thế trong 1 transaction duy nhất
        conn.autocommit(False)
        try:
            with conn.cursor() as cursor:
                if old_head:
                    cursor.execute(
                        "DELETE FROM `department_heads` WHERE `department` = %s",
                        (clean_dept,),
                    )
                cursor.execute(
                    """
                    INSERT INTO `department_heads` (`department`, `employee_id`, `assigned_by`)
                    VALUES (%s, %s, %s)
                    """,
                    (clean_dept, int(payload.employee_id), actor_uid),
                )
                old_val = f"employee_id={old_head['employee_id']}" if old_head else "none"
                new_val = f"department={clean_dept}, employee_id={int(payload.employee_id)}"
                _write_change_log(cursor, actor_uid, f"department_head:{clean_dept}", old_val, new_val, client_ip)
            conn.commit()
        except Exception as exc:
            try:
                conn.rollback()
            except Exception:
                pass
            raise HTTPException(status_code=500, detail=f"Lỗi khi chỉ định trưởng phòng: {str(exc)}") from exc

        # Gửi thông báo sau commit (lỗi thông báo không làm hỏng hành động chính)
        new_uid = int(emp["user_id"])
        old_uid = int(old_head["old_user_id"]) if (old_head and old_head.get("old_user_id") is not None) else None
        if old_uid is not None and old_uid != new_uid:
            notify(
                conn,
                [old_uid],
                type="system",
                title=f"Thay đổi chỉ định Trưởng phòng {clean_dept}",
                body=f"Bạn không còn giữ vai trò Trưởng phòng {clean_dept}.",
                link_page="notifications",
                related_type="department_head",
                exclude_user_id=actor_uid,
            )
        if old_uid != new_uid:
            notify(
                conn,
                [new_uid],
                type="system",
                title=f"Bạn được chỉ định làm Trưởng phòng {clean_dept}",
                body=f"Bạn vừa được chỉ định làm Trưởng phòng {clean_dept}. Bạn có thể xem thành viên và chấm công của phòng trong cổng nhân viên.",
                link_page="notifications",
                related_type="department_head",
                exclude_user_id=actor_uid,
            )

        return {
            "success": True,
            "message": f"Đã chỉ định {emp.get('full_name') or 'nhân viên'} làm Trưởng phòng {clean_dept}",
            "data": {
                "department": clean_dept,
                "employee_id": int(payload.employee_id),
                "full_name": emp.get("full_name"),
                "is_valid": True,
            },
        }
    finally:
        conn.close()


@heads_router.delete("/{department}")
def remove_department_head(
    department: str,
    request: Request,
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """Gỡ chỉ định trưởng phòng ban + ghi log + thông báo cho người bị gỡ."""
    clean_dept = (department or "").strip()
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    actor_uid = int(auth_user["user_id"])
    client_ip = _get_client_ip(request)
    try:
        ensure_department_heads_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT dh.`employee_id`, e.`user_id` AS old_user_id, e.`full_name` AS old_name
                FROM `department_heads` dh
                LEFT JOIN `employees` e ON dh.`employee_id` = e.`id`
                WHERE dh.`department` = %s
                LIMIT 1
                """,
                (clean_dept,),
            )
            existing = cursor.fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail=f"Phòng ban '{clean_dept}' hiện chưa có trưởng phòng")

        conn.autocommit(False)
        try:
            with conn.cursor() as cursor:
                cursor.execute("DELETE FROM `department_heads` WHERE `department` = %s", (clean_dept,))
                _write_change_log(
                    cursor,
                    actor_uid,
                    f"department_head:{clean_dept}",
                    f"employee_id={existing['employee_id']}",
                    "removed",
                    client_ip,
                )
            conn.commit()
        except Exception as exc:
            try:
                conn.rollback()
            except Exception:
                pass
            raise HTTPException(status_code=500, detail=f"Lỗi khi gỡ chỉ định trưởng phòng: {str(exc)}") from exc

        if existing.get("old_user_id") is not None:
            notify(
                conn,
                [int(existing["old_user_id"])],
                type="system",
                title=f"Đã gỡ chỉ định Trưởng phòng {clean_dept}",
                body=f"Chỉ định Trưởng phòng {clean_dept} của bạn đã được gỡ bỏ.",
                link_page="notifications",
                related_type="department_head",
                exclude_user_id=actor_uid,
            )

        return {"success": True, "message": f"Đã gỡ chỉ định Trưởng phòng {clean_dept}"}
    finally:
        conn.close()


# ====================================================================
# 2. ENDPOINT CHO TRƯỞNG PHÒNG BAN (/api/department/me/*)
# ====================================================================

@dept_me_router.get("/members")
def get_my_department_members(
    head_ctx: Dict[str, Any] = Depends(require_department_head),
):
    """
    Trả danh sách thành viên thuộc phòng của trưởng phòng (suy ra từ JWT).
    CHỈ trả đúng 8 trường an toàn: id, employee_code, full_name, position, avatar, status, company_email, phone.
    Tuyệt đối KHÔNG trả lương, CCCD, email cá nhân, địa chỉ, ngày sinh.
    """
    dept = head_ctx["managed_department"]
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT `id`, `employee_code`, `full_name`, `position`, `avatar`, `status`, `company_email`, `phone`
                FROM `employees`
                WHERE `department` = %s
                  AND (`status` IS NULL OR `status` != 'Đã nghỉ việc')
                ORDER BY `full_name` ASC, `id` ASC
                """,
                (dept,),
            )
            rows = cursor.fetchall() or []
            members = [
                {
                    "id": int(r["id"]),
                    "employee_code": r.get("employee_code") or "",
                    "full_name": r.get("full_name") or "",
                    "position": r.get("position") or "",
                    "avatar": r.get("avatar") or None,
                    "status": r.get("status") or "",
                    "company_email": r.get("company_email") or "",
                    "phone": r.get("phone") or "",
                }
                for r in rows
            ]
            return {"success": True, "department": dept, "data": members, "total": len(members)}
    finally:
        conn.close()


@dept_me_router.get("/attendance")
def get_my_department_attendance(
    date_str: Optional[str] = Query(None, alias="date"),
    head_ctx: Dict[str, Any] = Depends(require_department_head),
):
    """Chấm công phòng ban theo ngày (mặc định hôm nay, chỉ xem — không cho sửa)."""
    dept = head_ctx["managed_department"]
    if date_str:
        try:
            target_date = datetime.strptime(date_str.strip()[:10], "%Y-%m-%d").strftime("%Y-%m-%d")
        except ValueError:
            raise HTTPException(status_code=400, detail="Tham số date phải có định dạng YYYY-MM-DD")
    else:
        target_date = date.today().strftime("%Y-%m-%d")

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT
                    e.`id` AS employee_id,
                    e.`employee_code`,
                    e.`full_name`,
                    a.`check_in_time`,
                    a.`check_out_time`,
                    a.`status` AS attendance_status
                FROM `employees` e
                LEFT JOIN `attendances` a
                  ON a.`user_id` = e.`user_id` AND a.`date` = %s
                WHERE e.`department` = %s
                  AND (e.`status` IS NULL OR e.`status` != 'Đã nghỉ việc')
                ORDER BY e.`full_name` ASC, e.`id` ASC
                """,
                (target_date, dept),
            )
            rows = cursor.fetchall() or []
            data = [
                {
                    "employee_id": int(r["employee_id"]),
                    "employee_code": r.get("employee_code") or "",
                    "full_name": r.get("full_name") or "",
                    "check_in_time": str(r["check_in_time"]) if r.get("check_in_time") else None,
                    "check_out_time": str(r["check_out_time"]) if r.get("check_out_time") else None,
                    "status": r.get("attendance_status") or "Chưa chấm công",
                }
                for r in rows
            ]
            return {
                "success": True,
                "department": dept,
                "date": target_date,
                "data": data,
                "total": len(data),
            }
    finally:
        conn.close()


@dept_me_router.get("/overview")
def get_my_department_overview(
    head_ctx: Dict[str, Any] = Depends(require_department_head),
):
    """Tổng quan phòng ban hôm nay: số thành viên, đang nghỉ phép, đi muộn, vắng."""
    dept = head_ctx["managed_department"]
    today_str = date.today().strftime("%Y-%m-%d")

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT `id`, `user_id`
                FROM `employees`
                WHERE `department` = %s
                  AND (`status` IS NULL OR `status` != 'Đã nghỉ việc')
                """,
                (dept,),
            )
            members = cursor.fetchall() or []
            member_count = len(members)
            member_uids = {int(m["user_id"]) for m in members if m.get("user_id") is not None}

            # 1. Đang nghỉ phép hôm nay (đơn Approved bao phủ hôm nay)
            cursor.execute(
                """
                SELECT DISTINCT lr.`user_id`
                FROM `leave_requests` lr
                INNER JOIN `employees` e ON e.`user_id` = lr.`user_id`
                WHERE e.`department` = %s
                  AND (e.`status` IS NULL OR e.`status` != 'Đã nghỉ việc')
                  AND lr.`status` = 'Approved'
                  AND lr.`start_date` <= %s
                  AND lr.`end_date` >= %s
                """,
                (dept, today_str, today_str),
            )
            on_leave_uids = {int(r["user_id"]) for r in (cursor.fetchall() or []) if r.get("user_id") is not None}

            # 2. Chấm công hôm nay
            cursor.execute(
                """
                SELECT a.`user_id`, a.`status`, a.`check_in_time`
                FROM `attendances` a
                INNER JOIN `employees` e ON e.`user_id` = a.`user_id`
                WHERE e.`department` = %s
                  AND (e.`status` IS NULL OR e.`status` != 'Đã nghỉ việc')
                  AND a.`date` = %s
                """,
                (dept, today_str),
            )
            att_rows = cursor.fetchall() or []
            present_uids = set()
            late_uids = set()
            explicit_absent_uids = set()
            for a in att_rows:
                uid = a.get("user_id")
                if uid is None:
                    continue
                uid_int = int(uid)
                st = str(a.get("status") or "").strip()
                if st == "Đi muộn":
                    late_uids.add(uid_int)
                    present_uids.add(uid_int)
                elif st in ("Đúng giờ", "Về sớm"):
                    present_uids.add(uid_int)
                elif st == "Vắng mặt":
                    explicit_absent_uids.add(uid_int)
                elif st == "Nghỉ có phép":
                    on_leave_uids.add(uid_int)
                elif a.get("check_in_time") and str(a.get("check_in_time")).strip() not in ("", "--:--:--"):
                    present_uids.add(uid_int)

            # Số người vắng: thành viên không đi làm và không nghỉ phép hôm nay
            absent_uids = (member_uids - present_uids - on_leave_uids) | (explicit_absent_uids - on_leave_uids)
            unlinked_count = sum(1 for m in members if m.get("user_id") is None)
            absent_today = len(absent_uids) + unlinked_count

            # 3. Số việc quá hạn & số việc chờ xác nhận trong phòng (từ department_tasks)
            overdue_tasks = 0
            pending_confirm_tasks = 0
            try:
                cursor.execute(
                    """
                    SELECT
                        COALESCE(SUM(CASE WHEN `due_date` < %s AND `status` NOT IN ('Hoàn thành', 'Đã hủy') THEN 1 ELSE 0 END), 0) AS overdue_cnt,
                        COALESCE(SUM(CASE WHEN `status` = 'Chờ xác nhận' THEN 1 ELSE 0 END), 0) AS pending_cnt
                    FROM `department_tasks`
                    WHERE `department` = %s
                    """,
                    (today_str, dept),
                )
                t_row = cursor.fetchone() or {}
                overdue_tasks = int(t_row.get("overdue_cnt") or 0)
                pending_confirm_tasks = int(t_row.get("pending_cnt") or 0)
            except Exception:
                logger.exception("Lỗi thống kê department_tasks cho overview phòng '%s'", dept)

            return {
                "success": True,
                "data": {
                    "department": dept,
                    "date": today_str,
                    "member_count": member_count,
                    "on_leave_today": len(on_leave_uids),
                    "late_today": len(late_uids),
                    "absent_today": absent_today,
                    "overdue_tasks": overdue_tasks,
                    "pending_confirm_tasks": pending_confirm_tasks,
                },
            }
    finally:
        conn.close()
