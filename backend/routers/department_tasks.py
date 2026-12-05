"""
Router Giao việc trong phòng ban (/api/tasks) — Giai đoạn 2:
1. Trưởng phòng (require_department_head, phòng suy ra từ JWT):
   - POST /api/tasks                : giao việc mới cho nhân viên Đang làm việc CÙNG PHÒNG (không giao cho chính mình, hạn >= hôm nay).
   - GET  /api/tasks/department     : danh sách việc phòng mình (lọc status, assignee, overdue, date_from, date_to, phân trang).
   - PUT  /api/tasks/{id}           : sửa tiêu đề, mô tả, mức ưu tiên, hạn (khi chưa Hoàn thành/Đã hủy; đổi hạn -> thông báo người nhận).
   - POST /api/tasks/{id}/confirm   : xác nhận hoàn thành (chỉ từ 'Chờ xác nhận' -> 'Hoàn thành').
   - POST /api/tasks/{id}/reject    : trả về làm lại (chỉ từ 'Chờ xác nhận' -> 'Đang làm', bắt buộc review_note).
   - POST /api/tasks/{id}/cancel    : hủy việc (-> 'Đã hủy', bắt buộc lý do).
2. Nhân viên (mọi tài khoản có hồ sơ employees):
   - GET  /api/tasks/mine           : việc được giao cho mình (lọc status, overdue, phân trang).
   - POST /api/tasks/{id}/progress  : cập nhật tiến độ đúng luồng Chưa làm -> Đang làm -> Chờ xác nhận (chỉ việc của mình, khác trả 404).
3. Admin / HR (require_admin_or_hr):
   - GET  /api/tasks/all            : xem toàn bộ việc đã giao (lọc department, status, overdue, phân trang), không mất khi đổi/gỡ trưởng phòng.
"""
import logging
from datetime import date, datetime
from typing import Any, Dict, List, Optional, Tuple

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel

from backend.routers.employees import get_db
from backend.services.auth_deps import get_current_auth_user, require_admin_or_hr
from backend.services.department_scope import (
    evaluate_head_assignment_validity,
    require_department_head,
)
from backend.services.notification_service import notify

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/tasks", tags=["Department Tasks"])

VALID_PRIORITIES: Tuple[str, ...] = ("Thấp", "Trung bình", "Cao")
VALID_STATUSES: Tuple[str, ...] = ("Chưa làm", "Đang làm", "Chờ xác nhận", "Hoàn thành", "Đã hủy")
CLOSED_STATUSES: Tuple[str, ...] = ("Hoàn thành", "Đã hủy")

_TASKS_SCHEMA_ENSURED = False


def _is_real_mysql_conn(conn: Any) -> bool:
    return (type(conn).__module__ or "").startswith(("MySQLdb", "pymysql"))


def ensure_department_tasks_schema(conn: Any) -> None:
    """Đảm bảo bảng department_tasks tồn tại trên MySQL thật (tương thích MySQLdb/pymysql)."""
    global _TASKS_SCHEMA_ENSURED
    if _TASKS_SCHEMA_ENSURED or conn is None or not _is_real_mysql_conn(conn):
        return
    with conn.cursor() as cursor:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS `department_tasks` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `department` VARCHAR(120) NOT NULL,
                `title` VARCHAR(150) NOT NULL,
                `description` TEXT NULL,
                `assignee_employee_id` INT NOT NULL,
                `created_by_user_id` INT NOT NULL,
                `priority` VARCHAR(20) NOT NULL DEFAULT 'Trung bình',
                `due_date` DATE NOT NULL,
                `status` VARCHAR(30) NOT NULL DEFAULT 'Chưa làm',
                `progress_note` TEXT NULL,
                `review_note` TEXT NULL,
                `completed_at` TIMESTAMP NULL,
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX `idx_dt_assignee` (`assignee_employee_id`, `status`),
                INDEX `idx_dt_dept` (`department`, `status`, `due_date`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            """
        )
        conn.commit()
    _TASKS_SCHEMA_ENSURED = True


class CreateTaskPayload(BaseModel):
    title: str
    description: Optional[str] = ""
    assignee_employee_id: int
    priority: str = "Trung bình"
    due_date: str  # YYYY-MM-DD


class UpdateTaskPayload(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    priority: Optional[str] = None
    due_date: Optional[str] = None


class ConfirmTaskPayload(BaseModel):
    review_note: Optional[str] = None


class RejectTaskPayload(BaseModel):
    review_note: str


class CancelTaskPayload(BaseModel):
    reason: Optional[str] = None
    review_note: Optional[str] = None


class ProgressTaskPayload(BaseModel):
    status: str  # 'Đang làm' | 'Chờ xác nhận'
    progress_note: Optional[str] = None


def _parse_iso_date(val: str, field_name: str = "due_date") -> date:
    try:
        return datetime.strptime(str(val or "").strip()[:10], "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=422, detail=f"{field_name} phải có định dạng YYYY-MM-DD")


def _compute_is_overdue(due_val: Any, task_status: str) -> bool:
    if task_status in CLOSED_STATUSES:
        return False
    if isinstance(due_val, datetime):
        d = due_val.date()
    elif isinstance(due_val, date):
        d = due_val
    else:
        try:
            d = datetime.strptime(str(due_val or "")[:10], "%Y-%m-%d").date()
        except ValueError:
            return False
    return d < date.today()


def _fmt_ts(val: Any) -> Optional[str]:
    if not val:
        return None
    if hasattr(val, "strftime"):
        return val.strftime("%Y-%m-%d %H:%M:%S")
    return str(val)[:19]


def _fmt_date(val: Any) -> str:
    if not val:
        return ""
    if hasattr(val, "strftime"):
        return val.strftime("%Y-%m-%d")
    return str(val)[:10]


def _format_task(row: Dict[str, Any]) -> Dict[str, Any]:
    t_status = str(row.get("status") or "Chưa làm")
    due_str = _fmt_date(row.get("due_date"))
    return {
        "id": int(row["id"]),
        "department": str(row.get("department") or ""),
        "title": str(row.get("title") or ""),
        "description": str(row.get("description") or ""),
        "assignee_employee_id": int(row["assignee_employee_id"]),
        "assignee_name": str(row.get("assignee_name") or ""),
        "assignee_code": str(row.get("assignee_code") or ""),
        "created_by_user_id": int(row["created_by_user_id"]),
        "creator_name": str(row.get("creator_name") or ""),
        "priority": str(row.get("priority") or "Trung bình"),
        "due_date": due_str,
        "status": t_status,
        "is_overdue": _compute_is_overdue(row.get("due_date"), t_status),
        "progress_note": row.get("progress_note") or "",
        "review_note": row.get("review_note") or "",
        "completed_at": _fmt_ts(row.get("completed_at")),
        "created_at": _fmt_ts(row.get("created_at")),
        "updated_at": _fmt_ts(row.get("updated_at")),
    }


def _get_employee_for_user(cursor, user_id: int) -> Optional[Dict[str, Any]]:
    cursor.execute(
        "SELECT `id`, `full_name`, `department`, `status`, `user_id` FROM `employees` WHERE `user_id` = %s LIMIT 1",
        (int(user_id),),
    )
    return cursor.fetchone()


def _get_assignee_user_id(cursor, employee_id: int) -> Optional[int]:
    cursor.execute("SELECT `user_id` FROM `employees` WHERE `id` = %s LIMIT 1", (int(employee_id),))
    row = cursor.fetchone()
    if row and row.get("user_id") is not None:
        return int(row["user_id"])
    return None


def _get_active_head_user_id_for_department(conn: Any, department: str) -> Optional[int]:
    """Tìm user_id của trưởng phòng hiện tại đang hợp lệ cho phòng `department`."""
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT
                    dh.`department` AS dh_department,
                    dh.`employee_id` AS employee_id,
                    e.`department` AS emp_department,
                    e.`status` AS emp_status,
                    e.`user_id` AS user_id,
                    u.`role_id` AS role_id,
                    r.`role_name` AS role_name
                FROM `department_heads` dh
                INNER JOIN `employees` e ON dh.`employee_id` = e.`id`
                INNER JOIN `users` u ON e.`user_id` = u.`id`
                LEFT JOIN `roles` r ON u.`role_id` = r.`id`
                WHERE dh.`department` = %s
                LIMIT 1
                """,
                (department,),
            )
            row = cursor.fetchone()
            if row:
                valid, _ = evaluate_head_assignment_validity(row)
                if valid and row.get("user_id") is not None:
                    return int(row["user_id"])
    except Exception:
        logger.exception("Lỗi tìm trưởng phòng hiện tại cho phòng '%s'", department)
    return None


# ====================================================================
# 1. ENDPOINT CHO TRƯỞNG PHÒNG BAN (require_department_head)
# ====================================================================

@router.post("", status_code=status.HTTP_201_CREATED)
@router.post("/", status_code=status.HTTP_201_CREATED)
def create_task(
    payload: CreateTaskPayload,
    head_ctx: Dict[str, Any] = Depends(require_department_head),
):
    """Trưởng phòng giao việc mới cho nhân viên Đang làm việc CÙNG PHÒNG (không giao cho chính mình)."""
    clean_title = (payload.title or "").strip()
    if len(clean_title) < 3 or len(clean_title) > 150:
        raise HTTPException(status_code=422, detail="Tiêu đề công việc phải từ 3 đến 150 ký tự.")

    clean_desc = (payload.description or "").strip()
    if len(clean_desc) > 2000:
        raise HTTPException(status_code=422, detail="Mô tả công việc tối đa 2000 ký tự.")

    if payload.priority not in VALID_PRIORITIES:
        raise HTTPException(
            status_code=422,
            detail=f"Mức ưu tiên không hợp lệ (chỉ chấp nhận: {', '.join(VALID_PRIORITIES)}).",
        )

    due_d = _parse_iso_date(payload.due_date, "due_date")
    if due_d < date.today():
        raise HTTPException(status_code=400, detail="Hạn hoàn thành không được ở trong quá khứ.")

    managed_dept = head_ctx["managed_department"]
    head_emp_id = int(head_ctx["head_employee_id"])
    actor_uid = int(head_ctx["user_id"])

    if int(payload.assignee_employee_id) == head_emp_id:
        raise HTTPException(status_code=400, detail="Trưởng phòng không thể tự giao việc cho chính mình.")

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        ensure_department_tasks_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT `id`, `full_name`, `employee_code`, `department`, `status`, `user_id` FROM `employees` WHERE `id` = %s LIMIT 1",
                (int(payload.assignee_employee_id),),
            )
            emp = cursor.fetchone()
            if not emp:
                raise HTTPException(status_code=404, detail="Không tìm thấy nhân viên được giao việc.")

            emp_dept = str(emp.get("department") or "").strip()
            if emp_dept != managed_dept:
                raise HTTPException(
                    status_code=400,
                    detail=f"Chỉ được giao việc cho nhân viên thuộc phòng '{managed_dept}'.",
                )

            if str(emp.get("status") or "").strip() != "Đang làm việc":
                raise HTTPException(
                    status_code=400,
                    detail="Chỉ được giao việc cho nhân viên đang ở trạng thái 'Đang làm việc'.",
                )

            cursor.execute(
                """
                INSERT INTO `department_tasks`
                (`department`, `title`, `description`, `assignee_employee_id`, `created_by_user_id`, `priority`, `due_date`, `status`)
                VALUES (%s, %s, %s, %s, %s, %s, %s, 'Chưa làm')
                """,
                (
                    managed_dept,
                    clean_title,
                    clean_desc,
                    int(payload.assignee_employee_id),
                    actor_uid,
                    payload.priority,
                    due_d.strftime("%Y-%m-%d"),
                ),
            )
            new_id = int(cursor.lastrowid)
            conn.commit()

            cursor.execute(
                """
                SELECT t.*, e.`full_name` AS assignee_name, e.`employee_code` AS assignee_code,
                       COALESCE(NULLIF(u.`employee_name`, ''), u.`username`, '') AS creator_name
                FROM `department_tasks` t
                LEFT JOIN `employees` e ON t.`assignee_employee_id` = e.`id`
                LEFT JOIN `users` u ON t.`created_by_user_id` = u.`id`
                WHERE t.`id` = %s
                LIMIT 1
                """,
                (new_id,),
            )
            saved = cursor.fetchone()

        # Thông báo cho người nhận việc (sau commit, không làm hỏng thao tác chính)
        if emp.get("user_id") is not None:
            notify(
                conn,
                [int(emp["user_id"])],
                type="task_assigned",
                title=f"Bạn được giao việc mới: {clean_title}",
                body=f"Trưởng phòng {managed_dept} đã giao việc '{clean_title}' (ưu tiên: {payload.priority}, hạn: {due_d.strftime('%Y-%m-%d')}).",
                link_page="my-tasks",
                related_type="department_task",
                related_id=new_id,
                exclude_user_id=actor_uid,
            )

        return {
            "success": True,
            "message": "Đã giao việc thành công.",
            "data": _format_task(saved) if saved else {"id": new_id},
        }
    finally:
        conn.close()


@router.get("/department")
def list_department_tasks(
    task_status: Optional[str] = Query(None, alias="status"),
    assignee: Optional[int] = Query(None),
    overdue: Optional[bool] = Query(None),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    head_ctx: Dict[str, Any] = Depends(require_department_head),
):
    """Danh sách công việc thuộc phòng của trưởng phòng (suy từ JWT)."""
    managed_dept = head_ctx["managed_department"]
    if task_status and task_status not in VALID_STATUSES:
        raise HTTPException(status_code=400, detail="Trạng thái lọc không hợp lệ.")
    if date_from:
        _parse_iso_date(date_from, "date_from")
    if date_to:
        _parse_iso_date(date_to, "date_to")

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        ensure_department_tasks_schema(conn)
        with conn.cursor() as cursor:
            where = ["t.`department` = %s"]
            params: List[Any] = [managed_dept]
            if task_status:
                where.append("t.`status` = %s")
                params.append(task_status)
            if assignee is not None:
                where.append("t.`assignee_employee_id` = %s")
                params.append(int(assignee))
            if date_from:
                where.append("t.`due_date` >= %s")
                params.append(date_from[:10])
            if date_to:
                where.append("t.`due_date` <= %s")
                params.append(date_to[:10])
            if overdue is True:
                where.append("t.`due_date` < %s AND t.`status` NOT IN ('Hoàn thành', 'Đã hủy')")
                params.append(date.today().strftime("%Y-%m-%d"))
            elif overdue is False:
                where.append("(t.`due_date` >= %s OR t.`status` IN ('Hoàn thành', 'Đã hủy'))")
                params.append(date.today().strftime("%Y-%m-%d"))

            where_sql = " AND ".join(where)
            cursor.execute(f"SELECT COUNT(*) AS cnt FROM `department_tasks` t WHERE {where_sql}", tuple(params))
            total = int((cursor.fetchone() or {}).get("cnt") or 0)

            cursor.execute(
                f"""
                SELECT t.*, e.`full_name` AS assignee_name, e.`employee_code` AS assignee_code,
                       COALESCE(NULLIF(u.`employee_name`, ''), u.`username`, '') AS creator_name
                FROM `department_tasks` t
                LEFT JOIN `employees` e ON t.`assignee_employee_id` = e.`id`
                LEFT JOIN `users` u ON t.`created_by_user_id` = u.`id`
                WHERE {where_sql}
                ORDER BY t.`due_date` ASC, t.`id` DESC
                LIMIT %s OFFSET %s
                """,
                tuple(params + [int(limit), int(offset)]),
            )
            rows = cursor.fetchall() or []
            return {
                "success": True,
                "department": managed_dept,
                "data": [_format_task(r) for r in rows],
                "total": total,
            }
    finally:
        conn.close()


# ====================================================================
# 2. ENDPOINT CHO NHÂN VIÊN (mọi tài khoản có hồ sơ employees)
# ====================================================================

@router.get("/mine")
def list_my_tasks(
    task_status: Optional[str] = Query(None, alias="status"),
    overdue: Optional[bool] = Query(None),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """Danh sách công việc được giao cho chính nhân viên đang đăng nhập."""
    if task_status and task_status not in VALID_STATUSES:
        raise HTTPException(status_code=400, detail="Trạng thái lọc không hợp lệ.")

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        ensure_department_tasks_schema(conn)
        with conn.cursor() as cursor:
            emp = _get_employee_for_user(cursor, int(auth_user["user_id"]))
            if not emp:
                raise HTTPException(status_code=404, detail="Tài khoản chưa liên kết hồ sơ nhân viên.")
            emp_id = int(emp["id"])

            where = ["t.`assignee_employee_id` = %s"]
            params: List[Any] = [emp_id]
            if task_status:
                where.append("t.`status` = %s")
                params.append(task_status)
            if overdue is True:
                where.append("t.`due_date` < %s AND t.`status` NOT IN ('Hoàn thành', 'Đã hủy')")
                params.append(date.today().strftime("%Y-%m-%d"))
            elif overdue is False:
                where.append("(t.`due_date` >= %s OR t.`status` IN ('Hoàn thành', 'Đã hủy'))")
                params.append(date.today().strftime("%Y-%m-%d"))

            where_sql = " AND ".join(where)
            cursor.execute(f"SELECT COUNT(*) AS cnt FROM `department_tasks` t WHERE {where_sql}", tuple(params))
            total = int((cursor.fetchone() or {}).get("cnt") or 0)

            cursor.execute(
                f"""
                SELECT t.*, e.`full_name` AS assignee_name, e.`employee_code` AS assignee_code,
                       COALESCE(NULLIF(u.`employee_name`, ''), u.`username`, '') AS creator_name
                FROM `department_tasks` t
                LEFT JOIN `employees` e ON t.`assignee_employee_id` = e.`id`
                LEFT JOIN `users` u ON t.`created_by_user_id` = u.`id`
                WHERE {where_sql}
                ORDER BY t.`due_date` ASC, t.`id` DESC
                LIMIT %s OFFSET %s
                """,
                tuple(params + [int(limit), int(offset)]),
            )
            rows = cursor.fetchall() or []
            return {"success": True, "data": [_format_task(r) for r in rows], "total": total}
    finally:
        conn.close()


# ====================================================================
# 3. ENDPOINT CHO ADMIN / HR XEM TOÀN BỘ CÔNG VIỆC
# ====================================================================

@router.get("/all")
def list_all_tasks_admin_hr(
    department: Optional[str] = Query(None),
    task_status: Optional[str] = Query(None, alias="status"),
    overdue: Optional[bool] = Query(None),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """Admin/HR xem toàn bộ công việc đã giao trên hệ thống (không mất khi đổi/gỡ trưởng phòng)."""
    if task_status and task_status not in VALID_STATUSES:
        raise HTTPException(status_code=400, detail="Trạng thái lọc không hợp lệ.")

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        ensure_department_tasks_schema(conn)
        with conn.cursor() as cursor:
            where = ["1=1"]
            params: List[Any] = []
            if department and department.strip():
                where.append("t.`department` = %s")
                params.append(department.strip())
            if task_status:
                where.append("t.`status` = %s")
                params.append(task_status)
            if overdue is True:
                where.append("t.`due_date` < %s AND t.`status` NOT IN ('Hoàn thành', 'Đã hủy')")
                params.append(date.today().strftime("%Y-%m-%d"))
            elif overdue is False:
                where.append("(t.`due_date` >= %s OR t.`status` IN ('Hoàn thành', 'Đã hủy'))")
                params.append(date.today().strftime("%Y-%m-%d"))

            where_sql = " AND ".join(where)
            cursor.execute(f"SELECT COUNT(*) AS cnt FROM `department_tasks` t WHERE {where_sql}", tuple(params))
            total = int((cursor.fetchone() or {}).get("cnt") or 0)

            cursor.execute(
                f"""
                SELECT t.*, e.`full_name` AS assignee_name, e.`employee_code` AS assignee_code,
                       COALESCE(NULLIF(u.`employee_name`, ''), u.`username`, '') AS creator_name
                FROM `department_tasks` t
                LEFT JOIN `employees` e ON t.`assignee_employee_id` = e.`id`
                LEFT JOIN `users` u ON t.`created_by_user_id` = u.`id`
                WHERE {where_sql}
                ORDER BY t.`created_at` DESC, t.`id` DESC
                LIMIT %s OFFSET %s
                """,
                tuple(params + [int(limit), int(offset)]),
            )
            rows = cursor.fetchall() or []
            return {"success": True, "data": [_format_task(r) for r in rows], "total": total}
    finally:
        conn.close()


# ====================================================================
# 4. THAO TÁC TRÊN TỪNG CÔNG VIỆC ({task_id})
# ====================================================================

@router.put("/{task_id}")
def update_task(
    task_id: int,
    payload: UpdateTaskPayload,
    head_ctx: Dict[str, Any] = Depends(require_department_head),
):
    """Trưởng phòng sửa tiêu đề, mô tả, mức ưu tiên, hạn khi việc chưa Hoàn thành/Đã hủy."""
    managed_dept = head_ctx["managed_department"]
    actor_uid = int(head_ctx["user_id"])

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        ensure_department_tasks_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `department_tasks` WHERE `id` = %s LIMIT 1", (int(task_id),))
            existing = cursor.fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Không tìm thấy công việc.")
            if str(existing.get("department") or "").strip() != managed_dept:
                raise HTTPException(status_code=403, detail="Bạn chỉ có quyền thao tác trên công việc thuộc phòng mình.")
            if existing.get("status") in CLOSED_STATUSES:
                raise HTTPException(
                    status_code=409,
                    detail=f"Không thể chỉnh sửa công việc đã ở trạng thái '{existing.get('status')}'.",
                )

            updates = []
            vals: List[Any] = []
            due_changed = False
            new_due_str = _fmt_date(existing.get("due_date"))

            if payload.title is not None:
                t = payload.title.strip()
                if len(t) < 3 or len(t) > 150:
                    raise HTTPException(status_code=422, detail="Tiêu đề công việc phải từ 3 đến 150 ký tự.")
                updates.append("`title` = %s")
                vals.append(t)

            if payload.description is not None:
                d = payload.description.strip()
                if len(d) > 2000:
                    raise HTTPException(status_code=422, detail="Mô tả công việc tối đa 2000 ký tự.")
                updates.append("`description` = %s")
                vals.append(d)

            if payload.priority is not None:
                if payload.priority not in VALID_PRIORITIES:
                    raise HTTPException(status_code=422, detail="Mức ưu tiên không hợp lệ.")
                updates.append("`priority` = %s")
                vals.append(payload.priority)

            if payload.due_date is not None:
                parsed_due = _parse_iso_date(payload.due_date, "due_date")
                if parsed_due < date.today():
                    raise HTTPException(status_code=400, detail="Hạn hoàn thành không được ở trong quá khứ.")
                cand_due_str = parsed_due.strftime("%Y-%m-%d")
                if cand_due_str != new_due_str:
                    due_changed = True
                    new_due_str = cand_due_str
                updates.append("`due_date` = %s")
                vals.append(cand_due_str)

            if updates:
                vals.append(int(task_id))
                cursor.execute(
                    f"UPDATE `department_tasks` SET {', '.join(updates)} WHERE `id` = %s",
                    tuple(vals),
                )
                conn.commit()

            assignee_uid = _get_assignee_user_id(cursor, int(existing["assignee_employee_id"]))

        if due_changed and assignee_uid is not None:
            final_title = (payload.title.strip() if payload.title is not None else str(existing.get("title") or ""))
            notify(
                conn,
                [assignee_uid],
                type="task_update",
                title=f"Thay đổi hạn hoàn thành: {final_title}",
                body=f"Hạn hoàn thành công việc '{final_title}' đã được cập nhật thành {new_due_str}.",
                link_page="my-tasks",
                related_type="department_task",
                related_id=int(task_id),
                exclude_user_id=actor_uid,
            )

        return {"success": True, "message": "Đã cập nhật công việc thành công."}
    finally:
        conn.close()


@router.post("/{task_id}/confirm")
def confirm_task(
    task_id: int,
    payload: Optional[ConfirmTaskPayload] = None,
    head_ctx: Dict[str, Any] = Depends(require_department_head),
):
    """Trưởng phòng xác nhận hoàn thành (chỉ khi đang ở 'Chờ xác nhận' -> 'Hoàn thành')."""
    managed_dept = head_ctx["managed_department"]
    actor_uid = int(head_ctx["user_id"])

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        ensure_department_tasks_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `department_tasks` WHERE `id` = %s LIMIT 1", (int(task_id),))
            existing = cursor.fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Không tìm thấy công việc.")
            if str(existing.get("department") or "").strip() != managed_dept:
                raise HTTPException(status_code=403, detail="Bạn chỉ có quyền thao tác trên công việc thuộc phòng mình.")
            if existing.get("status") != "Chờ xác nhận":
                raise HTTPException(
                    status_code=409,
                    detail=f"Chỉ có thể xác nhận hoàn thành khi việc ở trạng thái 'Chờ xác nhận' (hiện tại: '{existing.get('status')}').",
                )

            note = (payload.review_note or "").strip() if payload else ""
            cursor.execute(
                """
                UPDATE `department_tasks`
                SET `status` = 'Hoàn thành', `review_note` = %s, `completed_at` = NOW()
                WHERE `id` = %s
                """,
                (note or None, int(task_id)),
            )
            conn.commit()
            assignee_uid = _get_assignee_user_id(cursor, int(existing["assignee_employee_id"]))

        if assignee_uid is not None:
            notify(
                conn,
                [assignee_uid],
                type="task_update",
                title=f"Công việc đã được xác nhận hoàn thành: {existing.get('title')}",
                body=f"Trưởng phòng {managed_dept} đã xác nhận hoàn thành công việc '{existing.get('title')}'.",
                link_page="my-tasks",
                related_type="department_task",
                related_id=int(task_id),
                exclude_user_id=actor_uid,
            )

        return {"success": True, "message": "Đã xác nhận hoàn thành công việc.", "status": "Hoàn thành"}
    finally:
        conn.close()


@router.post("/{task_id}/reject")
def reject_task(
    task_id: int,
    payload: RejectTaskPayload,
    head_ctx: Dict[str, Any] = Depends(require_department_head),
):
    """Trưởng phòng trả về làm lại (chỉ khi 'Chờ xác nhận' -> 'Đang làm', bắt buộc review_note)."""
    note = (payload.review_note or "").strip()
    if not note:
        raise HTTPException(status_code=422, detail="Vui lòng nhập lý do trả về làm lại (review_note).")

    managed_dept = head_ctx["managed_department"]
    actor_uid = int(head_ctx["user_id"])

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        ensure_department_tasks_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `department_tasks` WHERE `id` = %s LIMIT 1", (int(task_id),))
            existing = cursor.fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Không tìm thấy công việc.")
            if str(existing.get("department") or "").strip() != managed_dept:
                raise HTTPException(status_code=403, detail="Bạn chỉ có quyền thao tác trên công việc thuộc phòng mình.")
            if existing.get("status") != "Chờ xác nhận":
                raise HTTPException(
                    status_code=409,
                    detail=f"Chỉ có thể trả về làm lại khi việc ở trạng thái 'Chờ xác nhận' (hiện tại: '{existing.get('status')}').",
                )

            cursor.execute(
                "UPDATE `department_tasks` SET `status` = 'Đang làm', `review_note` = %s WHERE `id` = %s",
                (note, int(task_id)),
            )
            conn.commit()
            assignee_uid = _get_assignee_user_id(cursor, int(existing["assignee_employee_id"]))

        if assignee_uid is not None:
            notify(
                conn,
                [assignee_uid],
                type="task_update",
                title=f"Công việc được yêu cầu làm lại: {existing.get('title')}",
                body=f"Công việc '{existing.get('title')}' được trả về trạng thái Đang làm. Lý do: {note}",
                link_page="my-tasks",
                related_type="department_task",
                related_id=int(task_id),
                exclude_user_id=actor_uid,
            )

        return {"success": True, "message": "Đã trả công việc về trạng thái Đang làm.", "status": "Đang làm"}
    finally:
        conn.close()


@router.post("/{task_id}/cancel")
def cancel_task(
    task_id: int,
    payload: CancelTaskPayload,
    head_ctx: Dict[str, Any] = Depends(require_department_head),
):
    """Trưởng phòng hủy công việc (-> 'Đã hủy', bắt buộc lý do)."""
    reason = (payload.reason or payload.review_note or "").strip()
    if not reason:
        raise HTTPException(status_code=422, detail="Vui lòng nhập lý do hủy công việc.")

    managed_dept = head_ctx["managed_department"]
    actor_uid = int(head_ctx["user_id"])

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        ensure_department_tasks_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `department_tasks` WHERE `id` = %s LIMIT 1", (int(task_id),))
            existing = cursor.fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Không tìm thấy công việc.")
            if str(existing.get("department") or "").strip() != managed_dept:
                raise HTTPException(status_code=403, detail="Bạn chỉ có quyền thao tác trên công việc thuộc phòng mình.")
            if existing.get("status") in CLOSED_STATUSES:
                raise HTTPException(
                    status_code=409,
                    detail=f"Không thể hủy công việc đã ở trạng thái '{existing.get('status')}'.",
                )

            cursor.execute(
                "UPDATE `department_tasks` SET `status` = 'Đã hủy', `review_note` = %s WHERE `id` = %s",
                (reason, int(task_id)),
            )
            conn.commit()
            assignee_uid = _get_assignee_user_id(cursor, int(existing["assignee_employee_id"]))

        if assignee_uid is not None:
            notify(
                conn,
                [assignee_uid],
                type="task_update",
                title=f"Công việc đã bị hủy: {existing.get('title')}",
                body=f"Công việc '{existing.get('title')}' đã bị hủy bởi Trưởng phòng. Lý do: {reason}",
                link_page="my-tasks",
                related_type="department_task",
                related_id=int(task_id),
                exclude_user_id=actor_uid,
            )

        return {"success": True, "message": "Đã hủy công việc.", "status": "Đã hủy"}
    finally:
        conn.close()


@router.post("/{task_id}/progress")
def update_my_task_progress(
    task_id: int,
    payload: ProgressTaskPayload,
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """
    Nhân viên cập nhật tiến độ việc CỦA MÌNH theo đúng luồng:
    Chưa làm -> Đang làm -> Chờ xác nhận (không đổi được việc của người khác -> 404, sai luồng -> 409).
    """
    target_status = (payload.status or "").strip()
    if target_status not in ("Đang làm", "Chờ xác nhận"):
        raise HTTPException(
            status_code=422,
            detail="Trạng thái tiến độ chỉ chấp nhận 'Đang làm' hoặc 'Chờ xác nhận'.",
        )

    note = (payload.progress_note or "").strip() if payload.progress_note is not None else None
    if note is not None and len(note) > 2000:
        raise HTTPException(status_code=422, detail="Ghi chú tiến độ tối đa 2000 ký tự.")

    actor_uid = int(auth_user["user_id"])
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        ensure_department_tasks_schema(conn)
        with conn.cursor() as cursor:
            emp = _get_employee_for_user(cursor, actor_uid)
            if not emp:
                raise HTTPException(status_code=404, detail="Tài khoản chưa liên kết hồ sơ nhân viên.")
            my_emp_id = int(emp["id"])

            cursor.execute("SELECT * FROM `department_tasks` WHERE `id` = %s LIMIT 1", (int(task_id),))
            existing = cursor.fetchone()
            # Việc không tồn tại HOẶC không phải việc giao cho mình -> 404 (cách ly hoàn toàn)
            if not existing or int(existing.get("assignee_employee_id") or 0) != my_emp_id:
                raise HTTPException(status_code=404, detail="Không tìm thấy công việc được giao cho bạn.")

            curr_status = str(existing.get("status") or "")
            if curr_status in CLOSED_STATUSES:
                raise HTTPException(
                    status_code=409,
                    detail=f"Không thể cập nhật công việc đã ở trạng thái '{curr_status}'.",
                )

            # Kiểm tra đúng luồng: Chưa làm -> Đang làm -> Chờ xác nhận
            allowed_transition = (
                (curr_status == "Chưa làm" and target_status == "Đang làm")
                or (curr_status == "Đang làm" and target_status in ("Đang làm", "Chờ xác nhận"))
            )
            if not allowed_transition:
                raise HTTPException(
                    status_code=409,
                    detail=f"Không thể chuyển trạng thái từ '{curr_status}' sang '{target_status}'.",
                )

            if note is not None:
                cursor.execute(
                    "UPDATE `department_tasks` SET `status` = %s, `progress_note` = %s WHERE `id` = %s",
                    (target_status, note, int(task_id)),
                )
            else:
                cursor.execute(
                    "UPDATE `department_tasks` SET `status` = %s WHERE `id` = %s",
                    (target_status, int(task_id)),
                )
            conn.commit()

        # Khi nhân viên nộp 'Chờ xác nhận' -> thông báo cho trưởng phòng hiện tại của phòng ban đó
        if target_status == "Chờ xác nhận":
            task_dept = str(existing.get("department") or "").strip()
            head_uid = _get_active_head_user_id_for_department(conn, task_dept)
            if head_uid is not None:
                emp_name = str(emp.get("full_name") or auth_user.get("employee_name") or "Nhân viên")
                notify(
                    conn,
                    [head_uid],
                    type="task_update",
                    title=f"Nhân viên nộp công việc chờ xác nhận: {existing.get('title')}",
                    body=f"{emp_name} đã chuyển công việc '{existing.get('title')}' sang trạng thái Chờ xác nhận.",
                    link_page="department-tasks",
                    related_type="department_task",
                    related_id=int(task_id),
                    exclude_user_id=actor_uid,
                )

        return {
            "success": True,
            "message": f"Đã cập nhật tiến độ công việc sang '{target_status}'.",
            "status": target_status,
        }
    finally:
        conn.close()
