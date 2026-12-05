"""
Service phạm vi Trưởng phòng ban (Department Head Scope):
- ensure_department_heads_schema(conn): tự tạo bảng department_heads (tương thích MySQLdb & pymysql).
- get_managed_department(conn, user_id): xác thực hiệu lực TẠI THỜI ĐIỂM ĐỌC:
  1) có bản ghi trong department_heads gắn với employee của user_id,
  2) nhân viên còn thuộc ĐÚNG phòng đó (employees.department == department_heads.department),
  3) trạng thái nhân viên nằm trong HEAD_ALLOWED_STATUSES (mặc định chỉ 'Đang làm việc'),
  4) tài khoản có role Employee (role_id == 3 và không phải Admin/HR).
  Nếu bất kỳ điều kiện nào sai -> trả None (không báo 500).
- require_department_head: FastAPI dependency trả 403 rõ ràng nếu không phải trưởng phòng hợp lệ.
"""
import logging
from typing import Any, Dict, Optional, Tuple

from fastapi import Depends, HTTPException, status

from backend.config import payroll_config
from backend.routers.employees import get_db
from backend.services.auth_deps import get_current_auth_user

logger = logging.getLogger(__name__)

_DH_SCHEMA_ENSURED = False


def _is_real_mysql_conn(conn: Any) -> bool:
    return (type(conn).__module__ or "").startswith(("MySQLdb", "pymysql"))


def ensure_department_heads_schema(conn: Any) -> None:
    """Đảm bảo bảng department_heads tồn tại trên MySQL thật (chạy 1 lần, tương thích MySQLdb/pymysql)."""
    global _DH_SCHEMA_ENSURED
    if _DH_SCHEMA_ENSURED or conn is None or not _is_real_mysql_conn(conn):
        return
    with conn.cursor() as cursor:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS `department_heads` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `department` VARCHAR(120) NOT NULL,
                `employee_id` INT NOT NULL,
                `assigned_by` INT NULL,
                `assigned_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE KEY `uq_dh_department` (`department`),
                UNIQUE KEY `uq_dh_employee` (`employee_id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            """
        )
        conn.commit()
    _DH_SCHEMA_ENSURED = True


def _is_employee_role(role_id: Any, role_name: Any) -> bool:
    try:
        rid = int(role_id) if role_id is not None else 0
    except Exception:
        rid = 0
    rname = str(role_name or "").strip().lower()
    if rname in ("admin", "hr"):
        return False
    return rid == 3 or rname == "employee"


def evaluate_head_assignment_validity(row: Dict[str, Any]) -> Tuple[bool, Optional[str]]:
    """
    Kiểm tra tính hiệu lực của một bản ghi chỉ định trưởng phòng (tại thời điểm đọc).
    Trả về (is_valid, invalid_reason).
    """
    dh_dept = str(row.get("dh_department") or row.get("department") or "").strip()
    emp_id = row.get("employee_id")
    if not emp_id:
        return False, "Hồ sơ nhân viên không tồn tại"

    emp_dept = str(row.get("emp_department") or "").strip()
    if not dh_dept or emp_dept != dh_dept:
        return False, "Nhân viên đã chuyển sang phòng ban khác"

    emp_status = str(row.get("emp_status") or "").strip()
    if emp_status not in payroll_config.HEAD_ALLOWED_STATUSES:
        return False, f"Trạng thái nhân viên không hợp lệ ({emp_status or 'Chưa rõ'})"

    user_id = row.get("user_id")
    if user_id is None:
        return False, "Nhân viên chưa liên kết tài khoản đăng nhập"

    if not _is_employee_role(row.get("role_id"), row.get("role_name")):
        return False, "Tài khoản không còn giữ vai trò Employee"

    return True, None


def get_managed_department(conn: Any, user_id: int) -> Optional[Dict[str, Any]]:
    """
    Trả về {'department': str, 'employee_id': int} nếu user_id đang là trưởng phòng hợp lệ,
    ngược lại trả None (không ném 500).
    """
    if conn is None or not user_id:
        return None
    try:
        ensure_department_heads_schema(conn)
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
                WHERE u.`id` = %s
                LIMIT 1
                """,
                (int(user_id),),
            )
            row = cursor.fetchone()
            if not row:
                return None
            valid, _reason = evaluate_head_assignment_validity(row)
            if not valid:
                return None
            return {
                "department": str(row["dh_department"]).strip(),
                "employee_id": int(row["employee_id"]),
            }
    except Exception:
        logger.exception("Lỗi kiểm tra phạm vi trưởng phòng cho user_id=%s", user_id)
        return None


def require_department_head(
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
) -> Dict[str, Any]:
    """
    FastAPI Dependency bắt buộc người gọi là Trưởng phòng ban hợp lệ tại thời điểm gọi.
    Trả 403 rõ ràng nếu không phải trưởng phòng hoặc chỉ định không còn hiệu lực.
    """
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")
    try:
        scope = get_managed_department(conn, int(auth_user["user_id"]))
    finally:
        conn.close()

    if not scope:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bạn không có quyền truy cập: tài khoản hiện không phải Trưởng phòng ban hợp lệ.",
        )

    return {
        **auth_user,
        "managed_department": scope["department"],
        "head_employee_id": scope["employee_id"],
    }
