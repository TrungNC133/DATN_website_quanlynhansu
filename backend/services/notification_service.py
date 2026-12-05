"""
Service dùng chung cho Hệ thống Thông báo toàn hệ thống:
- ensure_notification_schema(conn): tự tạo bảng notifications & announcements (tương thích MySQLdb/pymysql).
- notify(...): chèn 1 thông báo/người nhận (bỏ trùng, bỏ exclude_user_id), văn bản thuần, validate độ dài,
  bọc lỗi bằng logger.exception (KHÔNG làm hỏng hành động chính, KHÔNG except: pass im lặng).
- get_approver_user_ids(conn, requester_user_id): trả danh sách người duyệt có hồ sơ nhân viên liên kết.
- get_admin_approver_user_ids(conn, exclude_user_id=None): chỉ Admin có hồ sơ nhân viên liên kết.
- get_user_ids_by_department(conn, department) & get_all_active_user_ids(conn).
- get_display_name(conn, user_id): lấy tên từ employees.full_name (fallback users.employee_name).
"""
import logging
from typing import Any, Iterable, List, Optional, Tuple

logger = logging.getLogger(__name__)

VALID_NOTIFICATION_TYPES: Tuple[str, ...] = (
    "leave_request",
    "leave_decision",
    "overtime_request",
    "overtime_decision",
    "reward_request",
    "reward_decision",
    "payroll_finalized",
    "announcement",
    "system",
    "task_assigned",
    "task_update",
    "performance_assign",
    "performance_result",
)

MAX_TITLE_LEN = 150
MAX_BODY_LEN = 2000
MAX_LINK_PAGE_LEN = 60

_NOTIF_SCHEMA_ENSURED = False


def _is_real_mysql_conn(conn: Any) -> bool:
    return (type(conn).__module__ or "").startswith(("MySQLdb", "pymysql"))


def ensure_notification_schema(conn: Any) -> None:
    """Đảm bảo bảng notifications và announcements tồn tại (chạy 1 lần trên MySQL thật)."""
    global _NOTIF_SCHEMA_ENSURED
    if _NOTIF_SCHEMA_ENSURED or conn is None or not _is_real_mysql_conn(conn):
        return
    with conn.cursor() as cursor:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS `notifications` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `user_id` INT NOT NULL,
                `type` VARCHAR(40) NOT NULL,
                `title` VARCHAR(150) NOT NULL,
                `body` TEXT NOT NULL,
                `link_page` VARCHAR(60) NULL,
                `related_type` VARCHAR(50) NULL,
                `related_id` INT NULL,
                `announcement_id` INT NULL,
                `is_read` TINYINT(1) NOT NULL DEFAULT 0,
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `read_at` TIMESTAMP NULL,
                INDEX `idx_notif_user_read_created` (`user_id`, `is_read`, `created_at`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS `announcements` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `title` VARCHAR(150) NOT NULL,
                `body` TEXT NOT NULL,
                `target_type` VARCHAR(20) NOT NULL DEFAULT 'all',
                `target_value` VARCHAR(120) NULL,
                `created_by` INT NOT NULL,
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX `idx_ann_created_at` (`created_at`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            """
        )
        conn.commit()
    _NOTIF_SCHEMA_ENSURED = True


def _clean_plain_text(val: Optional[str], max_len: int) -> str:
    text = "" if val is None else str(val).strip()
    if len(text) > max_len:
        text = text[: max_len - 1].rstrip() + "…"
    return text


def get_display_name(conn: Any, user_id: int, fallback: str = "Nhân viên") -> str:
    """Lấy tên hiển thị ưu tiên từ employees.full_name, fallback sang users.employee_name."""
    if conn is None:
        return fallback
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT COALESCE(NULLIF(e.`full_name`, ''), NULLIF(u.`employee_name`, ''), u.`username`) AS display_name
                FROM `users` u
                LEFT JOIN `employees` e ON e.`user_id` = u.`id`
                WHERE u.`id` = %s
                LIMIT 1
                """,
                (int(user_id),),
            )
            row = cursor.fetchone()
            if row and row.get("display_name"):
                return str(row["display_name"]).strip()
    except Exception:
        logger.exception("Lỗi lấy tên hiển thị cho user_id=%s", user_id)
    return fallback


def get_user_id_by_employee_id(conn: Any, employee_id: int) -> Optional[int]:
    """Tra user_id từ employees.id."""
    if conn is None:
        return None
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT `user_id` FROM `employees` WHERE `id` = %s LIMIT 1",
                (int(employee_id),),
            )
            row = cursor.fetchone()
            if row and row.get("user_id") is not None:
                return int(row["user_id"])
    except Exception:
        logger.exception("Lỗi tra user_id từ employee_id=%s", employee_id)
    return None


def get_admin_approver_user_ids(conn: Any, exclude_user_id: Optional[int] = None) -> List[int]:
    """Trả danh sách user_id của các Admin đang hoạt động CÓ hồ sơ nhân viên liên kết (loại sysadmin)."""
    if conn is None:
        return []
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT DISTINCT u.`id`
                FROM `users` u
                INNER JOIN `employees` e ON e.`user_id` = u.`id`
                LEFT JOIN `roles` r ON u.`role_id` = r.`id`
                WHERE (u.`role_id` = 1 OR LOWER(TRIM(COALESCE(r.`role_name`, ''))) = 'admin')
                  AND (e.`status` IS NULL OR e.`status` != 'Đã nghỉ việc')
                ORDER BY u.`id` ASC
                """
            )
            rows = cursor.fetchall() or []
            ids = [int(r["id"]) for r in rows if r.get("id") is not None]
            if exclude_user_id is not None:
                ids = [uid for uid in ids if uid != int(exclude_user_id)]
            return ids
    except Exception:
        logger.exception("Lỗi lấy danh sách Admin duyệt đơn")
        return []


def get_approver_user_ids(conn: Any, requester_user_id: int) -> List[int]:
    """
    Trả danh sách người duyệt theo quy tắc hiện có:
    - Người gửi là Admin (tự duyệt): không ai ([]).
    - Người gửi là HR: chỉ các Admin đang hoạt động CÓ hồ sơ nhân viên liên kết.
    - Người gửi là nhân viên thường: các Admin và HR đang hoạt động CÓ hồ sơ nhân viên liên kết.
    Luôn loại bỏ chính requester_user_id và tài khoản không có hồ sơ nhân viên (sysadmin).
    """
    if conn is None:
        return []
    req_uid = int(requester_user_id)
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT u.`role_id`, r.`role_name`
                FROM `users` u
                LEFT JOIN `roles` r ON u.`role_id` = r.`id`
                WHERE u.`id` = %s
                LIMIT 1
                """,
                (req_uid,),
            )
            req_row = cursor.fetchone() or {}
            req_role_id = int(req_row.get("role_id") or 3)
            req_role_name = str(req_row.get("role_name") or "").strip().lower()

            if req_role_id == 1 or req_role_name == "admin":
                return []

            if req_role_id == 2 or req_role_name == "hr":
                cursor.execute(
                    """
                    SELECT DISTINCT u.`id`
                    FROM `users` u
                    INNER JOIN `employees` e ON e.`user_id` = u.`id`
                    LEFT JOIN `roles` r ON u.`role_id` = r.`id`
                    WHERE (u.`role_id` = 1 OR LOWER(TRIM(COALESCE(r.`role_name`, ''))) = 'admin')
                      AND (e.`status` IS NULL OR e.`status` != 'Đã nghỉ việc')
                    ORDER BY u.`id` ASC
                    """
                )
            else:
                cursor.execute(
                    """
                    SELECT DISTINCT u.`id`
                    FROM `users` u
                    INNER JOIN `employees` e ON e.`user_id` = u.`id`
                    LEFT JOIN `roles` r ON u.`role_id` = r.`id`
                    WHERE (u.`role_id` IN (1, 2) OR LOWER(TRIM(COALESCE(r.`role_name`, ''))) IN ('admin', 'hr'))
                      AND (e.`status` IS NULL OR e.`status` != 'Đã nghỉ việc')
                    ORDER BY u.`id` ASC
                    """
                )
            rows = cursor.fetchall() or []
            return [int(r["id"]) for r in rows if r.get("id") is not None and int(r["id"]) != req_uid]
    except Exception:
        logger.exception("Lỗi lấy danh sách người duyệt cho requester_user_id=%s", requester_user_id)
        return []


def get_user_ids_by_department(conn: Any, department: str) -> List[int]:
    """Trả danh sách user_id đang hoạt động thuộc một phòng ban cụ thể."""
    dept = (department or "").strip()
    if conn is None or not dept:
        return []
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT DISTINCT u.`id`
                FROM `users` u
                INNER JOIN `employees` e ON e.`user_id` = u.`id`
                WHERE COALESCE(NULLIF(e.`department`, ''), u.`department`) = %s
                  AND (e.`status` IS NULL OR e.`status` != 'Đã nghỉ việc')
                ORDER BY u.`id` ASC
                """,
                (dept,),
            )
            rows = cursor.fetchall() or []
            return [int(r["id"]) for r in rows if r.get("id") is not None]
    except Exception:
        logger.exception("Lỗi lấy danh sách user theo phòng ban '%s'", dept)
        return []


def get_all_active_user_ids(conn: Any) -> List[int]:
    """Trả tất cả user_id đang hoạt động (gồm cả sysadmin không có hồ sơ NV, loại nhân viên đã nghỉ việc)."""
    if conn is None:
        return []
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT DISTINCT u.`id`
                FROM `users` u
                LEFT JOIN `employees` e ON e.`user_id` = u.`id`
                WHERE e.`id` IS NULL OR e.`status` IS NULL OR e.`status` != 'Đã nghỉ việc'
                ORDER BY u.`id` ASC
                """
            )
            rows = cursor.fetchall() or []
            return [int(r["id"]) for r in rows if r.get("id") is not None]
    except Exception:
        logger.exception("Lỗi lấy toàn bộ danh sách user đang hoạt động")
        return []


def notify(
    conn_or_cursor: Any,
    user_ids: Iterable[Any],
    type: str,
    title: str,
    body: str,
    link_page: Optional[str] = None,
    related_type: Optional[str] = None,
    related_id: Optional[int] = None,
    announcement_id: Optional[int] = None,
    exclude_user_id: Optional[int] = None,
) -> int:
    """
    Gửi thông báo văn bản thuần tới danh sách user_ids (bỏ trùng, bỏ exclude_user_id).
    Lỗi khi tạo thông báo được ghi bằng logger.exception và KHÔNG làm hỏng giao dịch chính.
    Trả về số thông báo đã chèn thành công.
    """
    if conn_or_cursor is None:
        return 0

    try:
        clean_type = (type or "system").strip()
        if clean_type not in VALID_NOTIFICATION_TYPES:
            logger.warning("Loại thông báo không hợp lệ '%s', chuyển về 'system'", clean_type)
            clean_type = "system"

        clean_title = _clean_plain_text(title, MAX_TITLE_LEN)
        clean_body = _clean_plain_text(body, MAX_BODY_LEN)
        if not clean_title or not clean_body:
            return 0

        clean_link = _clean_plain_text(link_page, MAX_LINK_PAGE_LEN) if link_page else None
        clean_rel_type = _clean_plain_text(related_type, 50) if related_type else None
        clean_rel_id = int(related_id) if related_id is not None else None
        clean_ann_id = int(announcement_id) if announcement_id is not None else None
        excl_id = int(exclude_user_id) if exclude_user_id is not None else None

        unique_uids: List[int] = []
        seen = set()
        for raw_uid in (user_ids or []):
            if raw_uid is None:
                continue
            uid = int(raw_uid)
            if uid <= 0 or (excl_id is not None and uid == excl_id) or uid in seen:
                continue
            seen.add(uid)
            unique_uids.append(uid)

        if not unique_uids:
            return 0

        sql = """
            INSERT INTO `notifications`
            (`user_id`, `type`, `title`, `body`, `link_page`, `related_type`, `related_id`, `announcement_id`, `is_read`)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 0)
        """

        is_conn = hasattr(conn_or_cursor, "cursor") and callable(conn_or_cursor.cursor)
        if is_conn:
            ensure_notification_schema(conn_or_cursor)
            with conn_or_cursor.cursor() as cursor:
                for uid in unique_uids:
                    cursor.execute(
                        sql,
                        (uid, clean_type, clean_title, clean_body, clean_link, clean_rel_type, clean_rel_id, clean_ann_id),
                    )
            if hasattr(conn_or_cursor, "commit"):
                conn_or_cursor.commit()
        else:
            for uid in unique_uids:
                conn_or_cursor.execute(
                    sql,
                    (uid, clean_type, clean_title, clean_body, clean_link, clean_rel_type, clean_rel_id, clean_ann_id),
                )

        return len(unique_uids)
    except Exception:
        logger.exception("Lỗi khi tạo thông báo (type=%s, title=%s)", type, title)
        return 0
