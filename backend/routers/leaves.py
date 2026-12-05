import calendar
import os
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
from datetime import datetime, date
from backend.config import payroll_config
from backend.routers.employees import get_db
from backend.services.auth_deps import get_current_auth_user, require_admin_or_hr
from backend.services.notification_service import (
    get_approver_user_ids,
    get_display_name,
    notify,
)

router = APIRouter(prefix="/api/leaves", tags=["Leaves"])
_LEAVE_SCHEMA_CHECKED = False


def _is_real_mysql_connection(conn) -> bool:
    conn_mod = (type(conn).__module__ or "")
    return conn_mod.startswith(("MySQLdb", "pymysql"))


def _ensure_leave_schema(conn) -> None:
    """Đảm bảo cột review_note tồn tại trên bảng leave_requests (hỗ trợ cả MySQLdb và pymysql)."""
    global _LEAVE_SCHEMA_CHECKED
    if _LEAVE_SCHEMA_CHECKED:
        return
    if not _is_real_mysql_connection(conn):
        return
    with conn.cursor() as cursor:
        cursor.execute(
            """
            SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'leave_requests' AND COLUMN_NAME = 'review_note'
            """
        )
        if int((cursor.fetchone() or {}).get("cnt") or 0) == 0:
            cursor.execute("ALTER TABLE `leave_requests` ADD COLUMN `review_note` VARCHAR(255) NULL")
            conn.commit()
    _LEAVE_SCHEMA_CHECKED = True


def _require_linked_employee_id(cursor, user_id: int) -> int:
    """Xác minh tài khoản có hồ sơ nhân viên liên kết (employees.user_id); nếu không trả 404."""
    cursor.execute("SELECT `id` FROM `employees` WHERE `user_id` = %s LIMIT 1", (int(user_id),))
    row = cursor.fetchone()
    if not row or row.get("id") is None:
        raise HTTPException(
            status_code=404,
            detail="Tài khoản này chưa liên kết hồ sơ nhân viên",
        )
    return int(row["id"])


def _deduct_leave_balance(cursor, user_id: int, year: int, leave_days: float) -> None:
    """Dùng chung logic trừ quỹ phép khi duyệt đơn (cả duyệt thường và Admin tự duyệt)."""
    cursor.execute(
        "SELECT * FROM `leave_balances` WHERE `user_id` = %s AND `year` = %s FOR UPDATE",
        (user_id, year),
    )
    bal_row = cursor.fetchone()
    if bal_row:
        cursor.execute(
            """
            UPDATE `leave_balances`
            SET `used_days` = `used_days` + %s, `updated_at` = NOW()
            WHERE `user_id` = %s AND `year` = %s
            """,
            (leave_days, user_id, year),
        )
    else:
        cursor.execute(
            """
            INSERT INTO `leave_balances` (`user_id`, `year`, `total_days`, `used_days`)
            VALUES (%s, %s, 12.0, %s)
            """,
            (user_id, year, leave_days),
        )

# Dữ liệu dự phòng chuẩn (In-memory fallback nếu MySQL gián đoạn)
SEED_LEAVE_TYPES = [
    {"id": 1, "name": "Phép năm", "is_paid": True, "description": "Nghỉ phép thường niên hưởng nguyên lương theo Luật Lao động (12 ngày/năm)"},
    {"id": 2, "name": "Nghỉ ốm", "is_paid": True, "description": "Nghỉ ốm đau có xác nhận của cơ sở y tế có thẩm quyền (BHXH chi trả)"},
    {"id": 3, "name": "Thai sản", "is_paid": True, "description": "Nghỉ thai sản và chăm sóc con nhỏ theo quy định BHXH"},
    {"id": 4, "name": "Không lương", "is_paid": False, "description": "Nghỉ việc riêng không hưởng lương (Trừ vào ngày công khi tính lương Payroll)"},
]

SEED_LEAVE_BALANCES = [
    {"id": 1, "user_id": 1, "year": 2026, "total_days": 14.0, "used_days": 1.0},
    {"id": 2, "user_id": 2, "year": 2026, "total_days": 14.0, "used_days": 0.0},
    {"id": 3, "user_id": 3, "year": 2026, "total_days": 12.0, "used_days": 1.0},
    {"id": 4, "user_id": 4, "year": 2026, "total_days": 12.0, "used_days": 0.0},
    {"id": 5, "user_id": 5, "year": 2026, "total_days": 12.0, "used_days": 2.0},
    {"id": 6, "user_id": 6, "year": 2026, "total_days": 12.0, "used_days": 1.0},
    {"id": 7, "user_id": 7, "year": 2026, "total_days": 12.0, "used_days": 0.5},
    {"id": 8, "user_id": 8, "year": 2026, "total_days": 12.0, "used_days": 2.0},
    {"id": 9, "user_id": 9, "year": 2026, "total_days": 12.0, "used_days": 0.0},
    {"id": 10, "user_id": 10, "year": 2026, "total_days": 12.0, "used_days": 1.0},
    {"id": 11, "user_id": 11, "year": 2026, "total_days": 12.0, "used_days": 0.0},
    {"id": 12, "user_id": 12, "year": 2026, "total_days": 12.0, "used_days": 2.0},
    {"id": 13, "user_id": 13, "year": 2026, "total_days": 12.0, "used_days": 0.0},
    {"id": 14, "user_id": 14, "year": 2026, "total_days": 12.0, "used_days": 1.5},
    {"id": 15, "user_id": 15, "year": 2026, "total_days": 12.0, "used_days": 0.0},
    {"id": 16, "user_id": 16, "year": 2026, "total_days": 12.0, "used_days": 1.0},
    {"id": 17, "user_id": 17, "year": 2026, "total_days": 12.0, "used_days": 0.0},
    {"id": 18, "user_id": 18, "year": 2026, "total_days": 12.0, "used_days": 3.0},
    {"id": 19, "user_id": 19, "year": 2026, "total_days": 12.0, "used_days": 0.0},
    {"id": 20, "user_id": 20, "year": 2026, "total_days": 12.0, "used_days": 1.0},
    {"id": 21, "user_id": 21, "year": 2026, "total_days": 12.0, "used_days": 0.0},
    {"id": 22, "user_id": 22, "year": 2026, "total_days": 12.0, "used_days": 0.0},
    {"id": 23, "user_id": 23, "year": 2026, "total_days": 12.0, "used_days": 1.0},
    {"id": 24, "user_id": 24, "year": 2026, "total_days": 12.0, "used_days": 0.0},
    {"id": 25, "user_id": 25, "year": 2026, "total_days": 12.0, "used_days": 2.0},
    {"id": 26, "user_id": 26, "year": 2026, "total_days": 12.0, "used_days": 0.0},
    {"id": 27, "user_id": 27, "year": 2026, "total_days": 12.0, "used_days": 1.0},
]

SEED_LEAVE_REQUESTS = [
    {
        "id": 1,
        "user_id": 6,
        "employee_name": "Bùi Hải Trọng",
        "department": "Developer",
        "username": "trong.bui",
        "leave_type_id": 1,
        "leave_type_name": "Phép năm",
        "is_paid": True,
        "start_date": "2026-11-10",
        "end_date": "2026-11-10",
        "days_count": 1.0,
        "reason": "Xin nghỉ phép thường niên giải quyết công việc cá nhân gia đình",
        "status": "Approved",
        "approved_by": 3,
        "approver_name": "Robot Tuyển Dụng",
        "created_at": "2026-11-05 09:30:00"
    },
    {
        "id": 2,
        "user_id": 8,
        "employee_name": "Nguyễn Thị Mai",
        "department": "Design",
        "username": "mai.nguyen",
        "leave_type_id": 2,
        "leave_type_name": "Nghỉ ốm",
        "is_paid": True,
        "start_date": "2026-11-05",
        "end_date": "2026-11-06",
        "days_count": 2.0,
        "reason": "Sốt xuất huyết theo chỉ định của bác sĩ tại Bệnh viện Đa khoa",
        "status": "Approved",
        "approved_by": 4,
        "approver_name": "Hoàng Kim Chi",
        "created_at": "2026-11-04 14:15:00"
    },
    {
        "id": 3,
        "user_id": 10,
        "employee_name": "Trần Thị Thanh Tâm",
        "department": "Kế toán",
        "username": "tam.tran",
        "leave_type_id": 1,
        "leave_type_name": "Phép năm",
        "is_paid": True,
        "start_date": "2026-11-12",
        "end_date": "2026-11-12",
        "days_count": 1.0,
        "reason": "Về quê có việc gia đình đột xuất",
        "status": "Approved",
        "approved_by": 3,
        "approver_name": "Robot Tuyển Dụng",
        "created_at": "2026-11-06 08:20:00"
    },
    {
        "id": 4,
        "user_id": 7,
        "employee_name": "Lê Minh Quân",
        "department": "Developer",
        "username": "quan.le",
        "leave_type_id": 4,
        "leave_type_name": "Không lương",
        "is_paid": False,
        "start_date": "2026-11-15",
        "end_date": "2026-11-15",
        "days_count": 1.0,
        "reason": "Nghỉ việc riêng không hưởng lương (việc cá nhân)",
        "status": "Pending",
        "approved_by": None,
        "approver_name": None,
        "created_at": "2026-11-07 10:00:00"
    },
    {
        "id": 5,
        "user_id": 12,
        "employee_name": "Ngô Thanh Phát",
        "department": "Developer",
        "username": "phat.ngo",
        "leave_type_id": 1,
        "leave_type_name": "Phép năm",
        "is_paid": True,
        "start_date": "2026-11-18",
        "end_date": "2026-11-19",
        "days_count": 2.0,
        "reason": "Nghỉ phép năm đi khám sức khỏe định kỳ chuyên khoa",
        "status": "Pending",
        "approved_by": None,
        "approver_name": None,
        "created_at": "2026-11-07 11:30:00"
    },
    {
        "id": 6,
        "user_id": 14,
        "employee_name": "Trần Đức Nam",
        "department": "Developer",
        "username": "nam.tran",
        "leave_type_id": 1,
        "leave_type_name": "Phép năm",
        "is_paid": True,
        "start_date": "2026-11-02",
        "end_date": "2026-11-03",
        "days_count": 2.0,
        "reason": "Xin nghỉ du lịch cùng gia đình cuối tuần",
        "status": "Rejected",
        "approved_by": 3,
        "approver_name": "Robot Tuyển Dụng",
        "created_at": "2026-11-01 16:45:00"
    },
    {
        "id": 7,
        "user_id": 18,
        "employee_name": "Nguyễn Văn A",
        "department": "Marketing",
        "username": "a.nguyen",
        "leave_type_id": 3,
        "leave_type_name": "Thai sản",
        "is_paid": True,
        "start_date": "2026-11-20",
        "end_date": "2026-12-20",
        "days_count": 31.0,
        "reason": "Nghỉ chế độ chăm sóc con nhỏ ốm đau",
        "status": "Pending",
        "approved_by": None,
        "approver_name": None,
        "created_at": "2026-11-07 15:10:00"
    },
    {
        "id": 8,
        "user_id": 25,
        "employee_name": "Nguyễn Tuấn Kiệt",
        "department": "Kỹ thuật",
        "username": "kiet.nguyen",
        "leave_type_id": 1,
        "leave_type_name": "Phép năm",
        "is_paid": True,
        "start_date": "2026-11-06",
        "end_date": "2026-11-06",
        "days_count": 1.0,
        "reason": "Nghỉ phép thường niên 1 ngày",
        "status": "Approved",
        "approved_by": 3,
        "approver_name": "Robot Tuyển Dụng",
        "created_at": "2026-10-20 09:00:00"
    }
]

class CreateLeaveRequestPayload(BaseModel):
    user_id: Optional[int] = None
    leave_type_id: int
    start_date: str
    end_date: str
    reason: Optional[str] = ""

class ApproveRejectPayload(BaseModel):
    hr_user_id: Optional[int] = None  # Bỏ qua từ client; luôn lấy ID người duyệt từ JWT
    reason: Optional[str] = None
    review_note: Optional[str] = None

def calculate_leave_days(start_date_str: str, end_date_str: str) -> float:
    """Tính số ngày nghỉ từ start_date đến end_date (tối thiểu 1 ngày)"""
    try:
        s = datetime.strptime(str(start_date_str)[:10], "%Y-%m-%d")
        e = datetime.strptime(str(end_date_str)[:10], "%Y-%m-%d")
        diff = (e - s).days + 1
        return max(1.0, float(diff))
    except Exception:
        return 1.0


def _ensure_leave_range_not_finalized(cursor, start_date_str: str, end_date_str: str) -> None:
    """Chặn tạo/duyệt/từ chối/hủy đơn nghỉ phép nếu có tháng thuộc kỳ lương 'Đã chốt'."""
    try:
        s = datetime.strptime(str(start_date_str)[:10], "%Y-%m-%d").date()
        e = datetime.strptime(str(end_date_str)[:10], "%Y-%m-%d").date()
    except ValueError:
        return

    y, m = s.year, s.month
    while (y, m) <= (e.year, e.month):
        try:
            cursor.execute(
                "SELECT `status` FROM `payroll_periods` WHERE `month` = %s AND `year` = %s LIMIT 1",
                (m, y),
            )
            p_row = cursor.fetchone()
            if p_row and p_row.get("status") == "Đã chốt":
                raise HTTPException(
                    status_code=400,
                    detail=f"Tháng {m:02d}/{y} đã chốt lương, không thể thao tác đơn nghỉ phép thuộc tháng này!",
                )
        except HTTPException:
            raise
        except Exception:
            # Nếu bảng payroll_periods chưa được tạo trên DB cũ thì bỏ qua kiểm tra
            pass
        if m == 12:
            y += 1
            m = 1
        else:
            m += 1

def _check_leave_approval_permission(cursor, owner_user_id: int, auth_user: Dict[str, Any]) -> None:
    """Cấm tự duyệt/từ chối đơn của chính mình; đơn của HR chỉ Admin mới được duyệt/từ chối."""
    actor_id = int(auth_user["user_id"])
    if int(owner_user_id) == actor_id:
        raise HTTPException(
            status_code=403,
            detail="Không thể tự duyệt hoặc từ chối đơn nghỉ phép của chính mình!",
        )
    actor_is_admin = auth_user["role_name"] == "Admin" or auth_user["role_id"] == 1
    if not actor_is_admin and cursor is not None:
        cursor.execute(
            """
            SELECT u.`role_id`, r.`role_name`
            FROM `users` u
            LEFT JOIN `roles` r ON u.`role_id` = r.`id`
            WHERE u.`id` = %s
            LIMIT 1
            """,
            (int(owner_user_id),),
        )
        owner_row = cursor.fetchone()
        if owner_row:
            owner_role_id = int(owner_row.get("role_id") or 3)
            owner_role_name = str(owner_row.get("role_name") or "").strip()
            if owner_role_id in (1, 2) or owner_role_name in ("Admin", "HR"):
                raise HTTPException(
                    status_code=403,
                    detail="Đơn nghỉ phép của HR/Admin chỉ Admin mới có quyền duyệt hoặc từ chối!",
                )


@router.get("/types")
def get_leave_types(_user: Dict[str, Any] = Depends(get_current_auth_user)):
    """Lấy danh sách các loại nghỉ phép từ bảng leave_types"""
    conn = get_db()
    if not conn:
        return {"success": True, "data": SEED_LEAVE_TYPES}
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT id, name, is_paid, description FROM `leave_types` ORDER BY id ASC")
            rows = cursor.fetchall()
            for r in rows:
                r["is_paid"] = bool(r.get("is_paid"))
            return {"success": True, "data": rows or SEED_LEAVE_TYPES}
    except Exception as e:
        return {"success": True, "data": SEED_LEAVE_TYPES, "warning": str(e)}
    finally:
        conn.close()


def _get_leave_balance_for_user(target_user_id: int, year: int) -> Dict[str, Any]:
    conn = get_db()
    if not conn:
        found = next((b for b in SEED_LEAVE_BALANCES if b["user_id"] == target_user_id and b["year"] == year), None)
        total = float(found["total_days"]) if found else 12.0
        used = float(found["used_days"]) if found else 0.0
        return {
            "success": True,
            "data": {
                "user_id": target_user_id,
                "year": year,
                "total_days": total,
                "used_days": used,
                "remaining_days": max(0.0, total - used)
            }
        }
    try:
        with conn.cursor() as cursor:
            _require_linked_employee_id(cursor, target_user_id)
            cursor.execute(
                "SELECT * FROM `leave_balances` WHERE `user_id` = %s AND `year` = %s LIMIT 1",
                (target_user_id, year)
            )
            row = cursor.fetchone()
            if not row:
                cursor.execute(
                    "INSERT INTO `leave_balances` (`user_id`, `year`, `total_days`, `used_days`) VALUES (%s, %s, 12.0, 0.0)",
                    (target_user_id, year)
                )
                conn.commit()
                total = 12.0
                used = 0.0
            else:
                total = float(row.get("total_days") or 12.0)
                used = float(row.get("used_days") or 0.0)

            return {
                "success": True,
                "data": {
                    "user_id": target_user_id,
                    "year": year,
                    "total_days": total,
                    "used_days": used,
                    "remaining_days": max(0.0, total - used)
                }
            }
    except HTTPException:
        raise
    except Exception as e:
        return {
            "success": True,
            "data": {
                "user_id": target_user_id,
                "year": year,
                "total_days": 12.0,
                "used_days": 0.0,
                "remaining_days": 12.0
            },
            "warning": str(e)
        }
    finally:
        conn.close()


@router.get("/balance/me")
def get_my_leave_balance(
    year: int = 2026,
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    return _get_leave_balance_for_user(int(auth_user["user_id"]), year)


@router.get("/balance/{user_id}")
def get_leave_balance(
    user_id: int,
    year: int = 2026,
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """Lấy số dư phép của chính mình (bỏ qua user_id từ client, luôn lấy từ JWT)."""
    return _get_leave_balance_for_user(int(auth_user["user_id"]), year)


def _range_overlaps_month_year(start_str: str, end_str: str, year: Optional[int], month: Optional[int]) -> bool:
    """Kiểm tra khoảng nghỉ [start_date, end_date] có giao với tháng/năm lọc hay không."""
    if year is None and month is None:
        return True
    try:
        s = datetime.strptime(str(start_str)[:10], "%Y-%m-%d").date()
        e = datetime.strptime(str(end_str)[:10], "%Y-%m-%d").date()
    except ValueError:
        return False
    if year is not None and month is not None:
        last_d = calendar.monthrange(year, month)[1]
        m_start = date(year, month, 1)
        m_end = date(year, month, last_d)
        return s <= m_end and e >= m_start
    if year is not None:
        return s <= date(year, 12, 31) and e >= date(year, 1, 1)
    # Chỉ lọc theo month (bất kỳ năm nào)
    y, m = s.year, s.month
    while (y, m) <= (e.year, e.month):
        if m == month:
            return True
        if m == 12:
            y += 1
            m = 1
        else:
            m += 1
    return False


def _compute_leave_stats(rows: List[Dict[str, Any]]) -> Dict[str, int]:
    return {
        "total": len(rows),
        "pending": sum(1 for r in rows if r.get("status") == "Pending"),
        "approved": sum(1 for r in rows if r.get("status") == "Approved"),
        "rejected": sum(1 for r in rows if r.get("status") == "Rejected"),
        "cancelled": sum(1 for r in rows if r.get("status") == "Cancelled"),
    }


@router.get("/requests")
def get_all_leave_requests(
    status: Optional[str] = Query(None),
    department: Optional[str] = Query(None),
    month: Optional[int] = Query(None, ge=1, le=12),
    year: Optional[int] = Query(None, ge=2000, le=2100),
    keyword: Optional[str] = Query(None),
    user_id: Optional[int] = Query(None),
    limit: Optional[int] = Query(None, ge=1, le=200),
    offset: int = Query(0, ge=0),
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    API Dành cho Admin/HR: Lấy danh sách đơn xin nghỉ phép của công ty,
    lọc ở backend theo status, department, month, year (giao khoảng ngày), keyword, và hỗ trợ phân trang.
    """
    norm_status = (status or "").strip()
    if norm_status in ("", "Tất cả"):
        norm_status = ""
    norm_dept = (department or "").strip()
    if norm_dept in ("", "Tất cả"):
        norm_dept = ""
    norm_kw = (keyword or "").strip().lower()

    conn = get_db()
    if not conn:
        reqs = list(SEED_LEAVE_REQUESTS)
        avail_years = sorted({int(str(r["start_date"])[:4]) for r in reqs if str(r.get("start_date") or "")[:4].isdigit()}, reverse=True)
        avail_depts = sorted({str(r.get("department") or "").strip() for r in reqs if (r.get("department") or "").strip()})
        if norm_status:
            reqs = [r for r in reqs if str(r.get("status") or "").lower() == norm_status.lower()]
        if norm_dept:
            reqs = [r for r in reqs if (r.get("department") or "").lower() == norm_dept.lower()]
        if user_id:
            reqs = [r for r in reqs if int(r.get("user_id") or 0) == int(user_id)]
        if month is not None or year is not None:
            reqs = [r for r in reqs if _range_overlaps_month_year(r.get("start_date", ""), r.get("end_date", ""), year, month)]
        if norm_kw:
            reqs = [
                r for r in reqs
                if norm_kw in f"{r.get('employee_name', '')} {r.get('username', '')} {r.get('department', '')} {r.get('leave_type_name', '')} {r.get('reason', '')}".lower()
            ]
        stats = _compute_leave_stats(reqs)
        total = len(reqs)
        page_rows = reqs[offset: offset + limit] if limit is not None else reqs[offset:]
        return {
            "success": True,
            "data": page_rows,
            "total": total,
            "stats": stats,
            "available_years": avail_years,
            "available_departments": avail_depts,
        }

    try:
        _ensure_leave_schema(conn)
        with conn.cursor() as cursor:
            query = """
                SELECT 
                    lr.id,
                    lr.user_id,
                    COALESCE(NULLIF(e.full_name, ''), u.employee_name) AS employee_name,
                    COALESCE(NULLIF(e.department, ''), u.department) AS department,
                    u.username,
                    u.role_id AS owner_role_id,
                    r.role_name AS owner_role_name,
                    lr.leave_type_id,
                    lt.name AS leave_type_name,
                    lt.is_paid,
                    lr.start_date,
                    lr.end_date,
                    lr.reason,
                    lr.status,
                    lr.approved_by,
                    lr.review_note,
                    app.employee_name AS approver_name,
                    lr.created_at
                FROM `leave_requests` lr
                JOIN `users` u ON lr.user_id = u.id
                LEFT JOIN `employees` e ON e.user_id = u.id
                LEFT JOIN `roles` r ON u.role_id = r.id
                JOIN `leave_types` lt ON lr.leave_type_id = lt.id
                LEFT JOIN `users` app ON lr.approved_by = app.id
                WHERE 1=1
            """
            params: List[Any] = []
            if norm_status:
                query += " AND lr.status = %s"
                params.append(norm_status)
            if norm_dept:
                query += " AND COALESCE(NULLIF(e.department, ''), u.department) = %s"
                params.append(norm_dept)
            if user_id:
                query += " AND lr.user_id = %s"
                params.append(int(user_id))
            if year is not None and month is not None:
                last_day = calendar.monthrange(year, month)[1]
                query += " AND lr.start_date <= %s AND lr.end_date >= %s"
                params.extend([f"{year:04d}-{month:02d}-{last_day:02d}", f"{year:04d}-{month:02d}-01"])
            elif year is not None:
                query += " AND lr.start_date <= %s AND lr.end_date >= %s"
                params.extend([f"{year:04d}-12-31", f"{year:04d}-01-01"])
            if norm_kw:
                like_val = f"%{norm_kw}%"
                query += " AND (LOWER(COALESCE(NULLIF(e.full_name, ''), u.employee_name, '')) LIKE %s OR LOWER(COALESCE(u.username, '')) LIKE %s OR LOWER(COALESCE(lr.reason, '')) LIKE %s OR LOWER(COALESCE(lt.name, '')) LIKE %s)"
                params.extend([like_val, like_val, like_val, like_val])

            query += " ORDER BY lr.id DESC"
            cursor.execute(query, tuple(params) if params else None)
            rows = cursor.fetchall() or []
            for r in rows:
                r["start_date"] = str(r.get("start_date") or "")[:10]
                r["end_date"] = str(r.get("end_date") or "")[:10]
                r["created_at"] = str(r.get("created_at") or "")[:19]
                r["is_paid"] = bool(r.get("is_paid"))
                r["days_count"] = calculate_leave_days(r["start_date"], r["end_date"])
                r["review_note"] = r.get("review_note") or ""

            # Trường hợp chỉ lọc month (không chọn year): lọc giao tháng trên toàn bộ bản ghi khớp
            if month is not None and year is None:
                rows = [r for r in rows if _range_overlaps_month_year(r["start_date"], r["end_date"], None, month)]

            # Lấy danh sách năm & phòng ban thực tế để đổ combobox (an toàn với cả FakeDB)
            avail_years: List[int] = []
            avail_depts: List[str] = []
            try:
                cursor.execute("SELECT DISTINCT YEAR(start_date) AS y FROM `leave_requests` UNION SELECT DISTINCT YEAR(end_date) AS y FROM `leave_requests`")
                avail_years = sorted({int(x["y"]) for x in (cursor.fetchall() or []) if x.get("y")}, reverse=True)
            except Exception:
                avail_years = sorted({int(r["start_date"][:4]) for r in rows if r["start_date"][:4].isdigit()}, reverse=True)
            try:
                cursor.execute("SELECT DISTINCT COALESCE(NULLIF(e.department, ''), u.department) AS dept FROM `leave_requests` lr JOIN `users` u ON lr.user_id = u.id LEFT JOIN `employees` e ON e.user_id = u.id")
                avail_depts = sorted({str(x["dept"]).strip() for x in (cursor.fetchall() or []) if (x.get("dept") or "").strip()})
            except Exception:
                avail_depts = sorted({str(r.get("department") or "").strip() for r in rows if (r.get("department") or "").strip()})

            stats = _compute_leave_stats(rows)
            total = len(rows)
            page_rows = rows[offset: offset + limit] if limit is not None else rows[offset:]
            return {
                "success": True,
                "data": page_rows,
                "total": total,
                "stats": stats,
                "available_years": avail_years,
                "available_departments": avail_depts,
            }
    except HTTPException:
        raise
    except Exception as e:
        print(f"[Leaves get_all_leave_requests Error]: {e}")
        raise HTTPException(status_code=500, detail=f"Lỗi tải danh sách đơn nghỉ phép: {str(e)}")
    finally:
        conn.close()


def _get_my_leave_requests_for_user(target_user_id: int, year: Optional[int] = None) -> Dict[str, Any]:
    conn = get_db()
    if not conn:
        user_reqs = [r for r in SEED_LEAVE_REQUESTS if r["user_id"] == target_user_id]
        if year is not None:
            user_reqs = [r for r in user_reqs if _range_overlaps_month_year(r.get("start_date", ""), r.get("end_date", ""), year, None)]
        return {"success": True, "data": user_reqs, "total": len(user_reqs)}
    try:
        _ensure_leave_schema(conn)
        with conn.cursor() as cursor:
            _require_linked_employee_id(cursor, target_user_id)
            sql = """
                SELECT 
                    lr.id,
                    lr.user_id,
                    COALESCE(NULLIF(e.full_name, ''), u.employee_name) AS employee_name,
                    COALESCE(NULLIF(e.department, ''), u.department) AS department,
                    lr.leave_type_id,
                    lt.name AS leave_type_name,
                    lt.is_paid,
                    lr.start_date,
                    lr.end_date,
                    lr.reason,
                    lr.status,
                    lr.approved_by,
                    lr.review_note,
                    app.employee_name AS approver_name,
                    lr.created_at
                FROM `leave_requests` lr
                JOIN `users` u ON lr.user_id = u.id
                LEFT JOIN `employees` e ON e.user_id = u.id
                JOIN `leave_types` lt ON lr.leave_type_id = lt.id
                LEFT JOIN `users` app ON lr.approved_by = app.id
                WHERE lr.user_id = %s
            """
            params: List[Any] = [target_user_id]
            if year is not None:
                sql += " AND lr.start_date <= %s AND lr.end_date >= %s"
                params.extend([f"{year:04d}-12-31", f"{year:04d}-01-01"])
            sql += " ORDER BY lr.id DESC"
            cursor.execute(sql, tuple(params))
            rows = cursor.fetchall() or []
            for r in rows:
                r["start_date"] = str(r.get("start_date") or "")[:10]
                r["end_date"] = str(r.get("end_date") or "")[:10]
                r["created_at"] = str(r.get("created_at") or "")[:19]
                r["is_paid"] = bool(r.get("is_paid"))
                r["days_count"] = calculate_leave_days(r["start_date"], r["end_date"])
                r["review_note"] = r.get("review_note") or ""
            return {"success": True, "data": rows, "total": len(rows)}
    except HTTPException:
        raise
    except Exception as e:
        print(f"[Leaves _get_my_leave_requests_for_user Error]: {e}")
        raise HTTPException(status_code=500, detail=f"Lỗi tải lịch sử nghỉ phép của bạn: {str(e)}")
    finally:
        conn.close()


@router.get("/my-requests/me")
def get_my_leave_requests_me(
    year: Optional[int] = Query(None, ge=2000, le=2100),
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    return _get_my_leave_requests_for_user(int(auth_user["user_id"]), year=year)


@router.get("/my-requests/{user_id}")
def get_my_leave_requests(
    user_id: int,
    year: Optional[int] = Query(None, ge=2000, le=2100),
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """Lấy danh sách đơn xin nghỉ phép của chính mình (luôn lấy user_id từ JWT)."""
    return _get_my_leave_requests_for_user(int(auth_user["user_id"]), year=year)


@router.post("/requests")
def create_leave_request(
    payload: CreateLeaveRequestPayload,
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """Tạo đơn xin nghỉ phép mới cho chính mình (user_id luôn lấy từ JWT)."""
    if not payload.start_date or not payload.end_date:
        raise HTTPException(status_code=400, detail="Vui lòng chọn ngày bắt đầu và kết thúc!")
    if payload.end_date < payload.start_date:
        raise HTTPException(status_code=400, detail="Ngày kết thúc không thể trước ngày bắt đầu!")

    owner_user_id = int(auth_user["user_id"])
    is_admin = auth_user.get("role_name") == "Admin" or int(auth_user.get("role_id") or 3) == 1
    auto_approve = is_admin and payroll_config.ADMIN_REQUEST_MODE == "AUTO_APPROVE"

    conn = get_db()
    created_id = None
    days = calculate_leave_days(payload.start_date, payload.end_date)
    year = int(str(payload.start_date)[:4]) if len(str(payload.start_date)) >= 4 else 2026
    final_status = "Approved" if auto_approve else "Pending"
    final_approved_by = owner_user_id if auto_approve else None
    final_review_note = "Admin tự duyệt" if auto_approve else None

    if conn:
        try:
            _ensure_leave_schema(conn)
            if auto_approve:
                conn.autocommit(False)
            with conn.cursor() as cursor:
                _require_linked_employee_id(cursor, owner_user_id)
                _ensure_leave_range_not_finalized(cursor, payload.start_date, payload.end_date)

                # Kiểm tra trùng ngày với đơn Pending/Approved đã có
                cursor.execute(
                    """
                    SELECT `id` FROM `leave_requests`
                    WHERE `user_id` = %s
                      AND `status` IN ('Pending', 'Approved')
                      AND `start_date` <= %s
                      AND `end_date` >= %s
                    LIMIT 1
                    """,
                    (owner_user_id, payload.end_date, payload.start_date),
                )
                if cursor.fetchone():
                    if auto_approve:
                        conn.rollback()
                    raise HTTPException(
                        status_code=400,
                        detail="Bạn đã có đơn nghỉ phép trùng ngày trong khoảng thời gian này!",
                    )

                # Kiểm tra số dư phép năm (áp dụng cho phép có lương)
                cursor.execute(
                    "SELECT `is_paid` FROM `leave_types` WHERE `id` = %s LIMIT 1",
                    (payload.leave_type_id,),
                )
                lt_row = cursor.fetchone()
                is_paid_type = bool(lt_row.get("is_paid")) if lt_row is not None else (payload.leave_type_id != 4)
                if is_paid_type:
                    cursor.execute(
                        "SELECT `total_days`, `used_days` FROM `leave_balances` WHERE `user_id` = %s AND `year` = %s LIMIT 1",
                        (owner_user_id, year),
                    )
                    bal_row = cursor.fetchone()
                    total_d = float(bal_row.get("total_days") or 12.0) if bal_row else 12.0
                    used_d = float(bal_row.get("used_days") or 0.0) if bal_row else 0.0
                    remaining_d = max(0.0, total_d - used_d)
                    if days > remaining_d:
                        if auto_approve:
                            conn.rollback()
                        raise HTTPException(
                            status_code=400,
                            detail=f"Số ngày phép còn lại ({remaining_d:.1f} ngày) không đủ cho đơn {days:.1f} ngày!",
                        )

                if auto_approve:
                    cursor.execute(
                        """
                        INSERT INTO `leave_requests`
                        (`user_id`, `leave_type_id`, `start_date`, `end_date`, `reason`, `status`, `approved_by`, `review_note`)
                        VALUES (%s, %s, %s, %s, %s, 'Approved', %s, 'Admin tự duyệt')
                        """,
                        (owner_user_id, payload.leave_type_id, payload.start_date, payload.end_date, payload.reason or "", owner_user_id),
                    )
                    created_id = cursor.lastrowid
                    _deduct_leave_balance(cursor, owner_user_id, year, days)
                else:
                    cursor.execute(
                        """
                        INSERT INTO `leave_requests`
                        (`user_id`, `leave_type_id`, `start_date`, `end_date`, `reason`, `status`, `approved_by`)
                        VALUES (%s, %s, %s, %s, %s, 'Pending', NULL)
                        """,
                        (owner_user_id, payload.leave_type_id, payload.start_date, payload.end_date, payload.reason or ""),
                    )
                    created_id = cursor.lastrowid
                conn.commit()
            if not auto_approve:
                approvers = get_approver_user_ids(conn, owner_user_id)
                if approvers:
                    sender_name = get_display_name(
                        conn,
                        owner_user_id,
                        fallback=auth_user.get("employee_name") or "Nhân viên",
                    )
                    notify(
                        conn,
                        approvers,
                        type="leave_request",
                        title="Đơn nghỉ phép mới chờ duyệt",
                        body=f"{sender_name} gửi đơn nghỉ phép từ {payload.start_date} đến {payload.end_date} ({days:g} ngày).",
                        link_page="leaves",
                        related_type="leave_request",
                        related_id=created_id,
                        exclude_user_id=owner_user_id,
                    )
        except HTTPException:
            if auto_approve:
                try:
                    conn.rollback()
                except Exception:
                    pass
            raise
        except Exception as e:
            if auto_approve:
                try:
                    conn.rollback()
                except Exception:
                    pass
            raise HTTPException(status_code=500, detail=f"Lỗi khi lưu đơn xin nghỉ phép: {str(e)}")
        finally:
            conn.close()
    else:
        created_id = len(SEED_LEAVE_REQUESTS) + 1
        lt = next((t for t in SEED_LEAVE_TYPES if t["id"] == payload.leave_type_id), SEED_LEAVE_TYPES[0])
        SEED_LEAVE_REQUESTS.insert(0, {
            "id": created_id,
            "user_id": owner_user_id,
            "employee_name": auth_user.get("employee_name") or "Nhân viên",
            "department": "IT",
            "leave_type_id": payload.leave_type_id,
            "leave_type_name": lt["name"],
            "is_paid": lt["is_paid"],
            "start_date": payload.start_date,
            "end_date": payload.end_date,
            "days_count": days,
            "reason": payload.reason or "",
            "status": final_status,
            "approved_by": final_approved_by,
            "approver_name": auth_user.get("employee_name") if auto_approve else None,
            "review_note": final_review_note or "",
            "created_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        })
        if auto_approve:
            bal = next((b for b in SEED_LEAVE_BALANCES if b["user_id"] == owner_user_id), None)
            if bal:
                bal["used_days"] = float(bal["used_days"]) + days

    return {
        "success": True,
        "message": (
            f"Đã tạo và tự động duyệt đơn nghỉ phép ({days:.1f} ngày — Admin tự duyệt)."
            if auto_approve
            else "Gửi đơn xin nghỉ phép thành công! Đơn của bạn đang chờ cấp trên phê duyệt."
        ),
        "id": created_id,
        "user_id": owner_user_id,
        "status": final_status,
        "approved_by": final_approved_by,
        "review_note": final_review_note,
        "days_count": days,
    }


@router.post("/requests/{request_id}/approve")
def approve_leave_request(
    request_id: int,
    payload: Optional[ApproveRejectPayload] = None,
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    LOGIC PHÊ DUYỆT ĐƠN NGHỈ PHÉP (Dành cho Admin/HR):
    - Người duyệt lấy từ JWT; cấm tự duyệt; đơn của HR chỉ Admin duyệt.
    """
    conn = get_db()
    approver_id = int(auth_user["user_id"])
    if not conn:
        req = next((r for r in SEED_LEAVE_REQUESTS if r["id"] == request_id), None)
        if not req:
            raise HTTPException(status_code=404, detail="Không tìm thấy đơn xin nghỉ phép!")
        _check_leave_approval_permission(None, int(req["user_id"]), auth_user)
        if req["status"] != "Pending":
            raise HTTPException(status_code=400, detail=f"Đơn này đã được xử lý (Trạng thái: {req['status']})!")
        
        days = calculate_leave_days(req["start_date"], req["end_date"])
        req["status"] = "Approved"
        req["approved_by"] = approver_id
        req["approver_name"] = auth_user.get("employee_name") or "Admin/HR"

        bal = next((b for b in SEED_LEAVE_BALANCES if b["user_id"] == req["user_id"]), None)
        if bal:
            bal["used_days"] = float(bal["used_days"]) + days
        return {
            "success": True,
            "message": f"Phê duyệt đơn thành công! Đã trừ {days:.1f} ngày vào quỹ phép của nhân viên.",
            "data": req
        }

    try:
        conn.autocommit(False)
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT * FROM `leave_requests` WHERE `id` = %s FOR UPDATE",
                (request_id,)
            )
            req_row = cursor.fetchone()
            if not req_row:
                conn.rollback()
                raise HTTPException(status_code=404, detail="Không tìm thấy đơn xin nghỉ phép!")

            user_id = int(req_row.get("user_id"))
            _check_leave_approval_permission(cursor, user_id, auth_user)

            curr_status = req_row.get("status")
            if curr_status != "Pending":
                conn.rollback()
                raise HTTPException(
                    status_code=400,
                    detail=f"Đơn này đã được xử lý trước đó với trạng thái: '{curr_status}'!"
                )

            s_date = str(req_row.get("start_date"))[:10]
            e_date = str(req_row.get("end_date"))[:10]
            _ensure_leave_range_not_finalized(cursor, s_date, e_date)
            leave_days = calculate_leave_days(s_date, e_date)
            year = int(s_date[:4]) if len(s_date) >= 4 else 2026

            cursor.execute(
                """
                UPDATE `leave_requests` 
                SET `status` = 'Approved', `approved_by` = %s, `updated_at` = NOW()
                WHERE `id` = %s
                """,
                (approver_id, request_id)
            )

            _deduct_leave_balance(cursor, user_id, year, leave_days)

            conn.commit()
            notify(
                conn,
                [user_id],
                type="leave_decision",
                title="Đơn nghỉ phép đã được phê duyệt",
                body=f"Đơn nghỉ phép từ {s_date} đến {e_date} ({leave_days:g} ngày) của bạn đã được phê duyệt.",
                link_page="my-leaves",
                related_type="leave_request",
                related_id=request_id,
                exclude_user_id=approver_id,
            )
            return {
                "success": True,
                "message": f"Phê duyệt đơn thành công! Đã tự động trừ {leave_days:.1f} ngày vào quỹ phép năm {year}.",
                "leave_days": leave_days
            }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=f"Lỗi hệ thống khi phê duyệt đơn: {str(e)}")
    finally:
        conn.close()


@router.post("/requests/{request_id}/reject")
def reject_leave_request(
    request_id: int,
    payload: Optional[ApproveRejectPayload] = None,
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    LOGIC TỪ CHỐI ĐƠN NGHỈ PHÉP (Dành cho Admin/HR):
    - Người từ chối lấy từ JWT; cấm tự từ chối; đơn của HR chỉ Admin từ chối.
    """
    conn = get_db()
    approver_id = int(auth_user["user_id"])
    if not conn:
        req = next((r for r in SEED_LEAVE_REQUESTS if r["id"] == request_id), None)
        if not req:
            raise HTTPException(status_code=404, detail="Không tìm thấy đơn xin nghỉ phép!")
        _check_leave_approval_permission(None, int(req["user_id"]), auth_user)
        if req["status"] != "Pending":
            raise HTTPException(status_code=400, detail=f"Đơn này đã được xử lý (Trạng thái: {req['status']})!")
        req["status"] = "Rejected"
        req["approved_by"] = approver_id
        req["approver_name"] = auth_user.get("employee_name") or "Admin/HR"
        return {"success": True, "message": "Đã từ chối đơn xin nghỉ phép!"}

    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT user_id, status, start_date, end_date FROM `leave_requests` WHERE `id` = %s", (request_id,))
            row = cursor.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Không tìm thấy đơn xin nghỉ phép!")
            _check_leave_approval_permission(cursor, int(row.get("user_id")), auth_user)
            if row.get("status") != "Pending":
                raise HTTPException(status_code=400, detail=f"Đơn này đã được xử lý với trạng thái '{row.get('status')}'!")
            _ensure_leave_range_not_finalized(cursor, str(row.get("start_date"))[:10], str(row.get("end_date"))[:10])

            cursor.execute(
                """
                UPDATE `leave_requests` 
                SET `status` = 'Rejected', `approved_by` = %s, `updated_at` = NOW()
                WHERE `id` = %s
                """,
                (approver_id, request_id)
            )
            conn.commit()
            s_date = str(row.get("start_date") or "")[:10]
            e_date = str(row.get("end_date") or "")[:10]
            reject_reason = ""
            if payload is not None:
                reject_reason = (payload.review_note or payload.reason or "").strip()
            body_msg = f"Đơn nghỉ phép từ {s_date} đến {e_date} của bạn đã bị từ chối."
            if reject_reason:
                body_msg += f" Lý do: {reject_reason}"
            notify(
                conn,
                [int(row.get("user_id"))],
                type="leave_decision",
                title="Đơn nghỉ phép bị từ chối",
                body=body_msg,
                link_page="my-leaves",
                related_type="leave_request",
                related_id=request_id,
                exclude_user_id=approver_id,
            )
            return {"success": True, "message": "Đã từ chối đơn xin nghỉ phép thành công!"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Lỗi khi từ chối đơn: {str(e)}")
    finally:
        conn.close()


@router.delete("/requests/{request_id}")
def cancel_leave_request(
    request_id: int,
    user_id: Optional[int] = Query(None),
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """Hủy đơn xin nghỉ phép của CHÍNH MÌNH (lấy user_id từ JWT, chỉ hủy khi Pending)."""
    owner_user_id = int(auth_user["user_id"])
    conn = get_db()
    if conn:
        try:
            with conn.cursor() as cursor:
                cursor.execute("SELECT id, user_id, status, start_date, end_date FROM `leave_requests` WHERE `id` = %s", (request_id,))
                row = cursor.fetchone()
                if not row:
                    raise HTTPException(status_code=404, detail="Không tìm thấy đơn xin nghỉ phép!")
                if int(row.get("user_id")) != owner_user_id:
                    raise HTTPException(status_code=403, detail="Bạn không có quyền hủy đơn nghỉ phép của người khác!")
                if row.get("status") != "Pending":
                    raise HTTPException(status_code=400, detail="Chỉ có thể hủy đơn nghỉ phép đang ở trạng thái Chờ duyệt (Pending)!")
                _ensure_leave_range_not_finalized(cursor, str(row.get("start_date"))[:10], str(row.get("end_date"))[:10])

                cursor.execute("DELETE FROM `leave_requests` WHERE `id` = %s", (request_id,))
                conn.commit()
                return {"success": True, "message": "Đã hủy đơn xin nghỉ phép thành công!"}
        finally:
            conn.close()
    else:
        idx = next((i for i, r in enumerate(SEED_LEAVE_REQUESTS) if r["id"] == request_id), -1)
        if idx == -1:
            raise HTTPException(status_code=404, detail="Không tìm thấy đơn xin nghỉ phép!")
        if int(SEED_LEAVE_REQUESTS[idx]["user_id"]) != owner_user_id:
            raise HTTPException(status_code=403, detail="Bạn không có quyền hủy đơn nghỉ phép của người khác!")
        if SEED_LEAVE_REQUESTS[idx]["status"] != "Pending":
            raise HTTPException(status_code=400, detail="Chỉ có thể hủy đơn nghỉ phép đang ở trạng thái Chờ duyệt (Pending)!")
        SEED_LEAVE_REQUESTS.pop(idx)
        return {"success": True, "message": "Đã hủy đơn xin nghỉ phép thành công!"}
