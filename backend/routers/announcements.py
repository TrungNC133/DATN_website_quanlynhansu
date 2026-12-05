"""
Router Thông báo chung (/api/announcements) — Giai đoạn 3:
- GET  /api/announcements/meta : trả quyền gửi toàn công ty + danh sách phòng ban & số người sẽ nhận.
- POST /api/announcements      : Admin/HR gửi thông báo chung (1 transaction tạo announcements + notifications).
- GET  /api/announcements      : lịch sử thông báo chung (Admin thấy tất cả, HR chỉ thấy của mình) kèm recipient_count, read_count.
- DELETE /api/announcements/{id}: Admin hoặc người tạo xóa thông báo chung + toàn bộ notifications liên quan.
"""
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel

from backend.config import payroll_config
from backend.routers.employees import get_db
from backend.services.auth_deps import require_admin_or_hr
from backend.services.notification_service import (
    ensure_notification_schema,
    get_all_active_user_ids,
    get_user_ids_by_department,
)

router = APIRouter(prefix="/api/announcements", tags=["Announcements"])


class CreateAnnouncementPayload(BaseModel):
    title: str
    body: str
    target_type: str  # 'all' | 'department'
    target_value: Optional[str] = None


def _is_admin(auth_user: Dict[str, Any]) -> bool:
    return auth_user.get("role_name") == "Admin" or int(auth_user.get("role_id") or 3) == 1


def _can_announce_all(auth_user: Dict[str, Any]) -> bool:
    return _is_admin(auth_user) or bool(payroll_config.HR_CAN_ANNOUNCE_ALL)


def _list_existing_departments(cursor) -> List[str]:
    names: List[str] = []
    seen = set()
    try:
        cursor.execute("SELECT `name` FROM `departments` ORDER BY `name` ASC")
        for r in (cursor.fetchall() or []):
            n = str(r.get("name") or "").strip()
            if n and n not in seen:
                seen.add(n)
                names.append(n)
    except Exception:
        pass
    try:
        cursor.execute(
            """
            SELECT DISTINCT `department`
            FROM `employees`
            WHERE `department` IS NOT NULL AND TRIM(`department`) != ''
              AND (`status` IS NULL OR `status` != 'Đã nghỉ việc')
            ORDER BY `department` ASC
            """
        )
        for r in (cursor.fetchall() or []):
            n = str(r.get("department") or "").strip()
            if n and n not in seen:
                seen.add(n)
                names.append(n)
    except Exception:
        pass
    return names


def _department_exists(cursor, dept_name: str) -> bool:
    clean = (dept_name or "").strip()
    if not clean:
        return False
    try:
        cursor.execute("SELECT `id` FROM `departments` WHERE `name` = %s LIMIT 1", (clean,))
        if cursor.fetchone():
            return True
    except Exception:
        pass
    try:
        cursor.execute(
            """
            SELECT `id` FROM `employees`
            WHERE `department` = %s AND (`status` IS NULL OR `status` != 'Đã nghỉ việc')
            LIMIT 1
            """,
            (clean,),
        )
        if cursor.fetchone():
            return True
    except Exception:
        pass
    return False


@router.get("/meta")
def get_announcement_meta(auth_user: Dict[str, Any] = Depends(require_admin_or_hr)):
    """Trả quyền gửi toàn công ty, danh sách phòng ban và số người sẽ nhận (đã loại chính người gửi)."""
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    actor_uid = int(auth_user["user_id"])
    can_all = _can_announce_all(auth_user)
    try:
        ensure_notification_schema(conn)
        with conn.cursor() as cursor:
            dept_names = _list_existing_departments(cursor)

        all_count = 0
        if can_all:
            all_ids = [uid for uid in get_all_active_user_ids(conn) if uid != actor_uid]
            all_count = len(all_ids)

        dept_items = []
        for d_name in dept_names:
            d_ids = [uid for uid in get_user_ids_by_department(conn, d_name) if uid != actor_uid]
            dept_items.append({"name": d_name, "recipient_count": len(d_ids)})

        return {
            "success": True,
            "can_announce_all": can_all,
            "all_recipient_count": all_count,
            "departments": dept_items,
            "max_per_hour": int(payroll_config.ANNOUNCEMENT_MAX_PER_HOUR),
        }
    finally:
        conn.close()


@router.get("")
@router.get("/")
def list_announcements(auth_user: Dict[str, Any] = Depends(require_admin_or_hr)):
    """Lịch sử thông báo chung: Admin thấy tất cả, HR chỉ thấy của mình, kèm số người nhận & số người đã đọc."""
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    actor_uid = int(auth_user["user_id"])
    admin_flag = _is_admin(auth_user)
    try:
        ensure_notification_schema(conn)
        with conn.cursor() as cursor:
            sql = """
                SELECT
                    a.`id`,
                    a.`title`,
                    a.`body`,
                    a.`target_type`,
                    a.`target_value`,
                    a.`created_by`,
                    a.`created_at`,
                    COALESCE(NULLIF(u.`employee_name`, ''), u.`username`, 'Quản trị') AS creator_name,
                    COUNT(n.`id`) AS recipient_count,
                    COALESCE(SUM(CASE WHEN n.`is_read` = 1 THEN 1 ELSE 0 END), 0) AS read_count
                FROM `announcements` a
                LEFT JOIN `users` u ON a.`created_by` = u.`id`
                LEFT JOIN `notifications` n ON n.`announcement_id` = a.`id`
            """
            params: List[Any] = []
            if not admin_flag:
                sql += " WHERE a.`created_by` = %s"
                params.append(actor_uid)
            sql += " GROUP BY a.`id` ORDER BY a.`created_at` DESC, a.`id` DESC"

            cursor.execute(sql, tuple(params))
            rows = cursor.fetchall() or []
            data = []
            for r in rows:
                created_at = r.get("created_at")
                data.append(
                    {
                        "id": int(r["id"]),
                        "title": str(r.get("title") or ""),
                        "body": str(r.get("body") or ""),
                        "target_type": str(r.get("target_type") or "all"),
                        "target_value": r.get("target_value"),
                        "created_by": int(r.get("created_by") or 0),
                        "creator_name": str(r.get("creator_name") or ""),
                        "created_at": (
                            created_at.strftime("%Y-%m-%d %H:%M:%S")
                            if hasattr(created_at, "strftime")
                            else str(created_at or "")[:19]
                        ),
                        "recipient_count": int(r.get("recipient_count") or 0),
                        "read_count": int(r.get("read_count") or 0),
                    }
                )
            return {
                "success": True,
                "data": data,
                "can_announce_all": _can_announce_all(auth_user),
            }
    finally:
        conn.close()


@router.post("", status_code=status.HTTP_201_CREATED)
@router.post("/", status_code=status.HTTP_201_CREATED)
def create_announcement(
    payload: CreateAnnouncementPayload,
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """Tạo thông báo chung và phát cho từng tài khoản đích trong MỘT transaction."""
    actor_uid = int(auth_user["user_id"])
    target_type = (payload.target_type or "").strip().lower()
    if target_type not in ("all", "department"):
        raise HTTPException(
            status_code=400,
            detail="Đối tượng nhận không hợp lệ (chỉ chấp nhận 'all' hoặc 'department')",
        )

    if target_type == "all" and not _can_announce_all(auth_user):
        raise HTTPException(
            status_code=403,
            detail="HR không có quyền gửi thông báo toàn công ty; chỉ được gửi theo phòng ban.",
        )

    clean_title = (payload.title or "").strip()
    clean_body = (payload.body or "").strip()
    if len(clean_title) < 3 or len(clean_title) > 120:
        raise HTTPException(
            status_code=422,
            detail="Tiêu đề thông báo phải từ 3 đến 120 ký tự.",
        )
    if len(clean_body) < 3 or len(clean_body) > 2000:
        raise HTTPException(
            status_code=422,
            detail="Nội dung thông báo phải từ 3 đến 2000 ký tự.",
        )

    clean_target_value: Optional[str] = None
    if target_type == "department":
        clean_target_value = (payload.target_value or "").strip()
        if not clean_target_value:
            raise HTTPException(status_code=422, detail="Vui lòng chọn phòng ban nhận thông báo.")

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        ensure_notification_schema(conn)
        with conn.cursor() as cursor:
            if target_type == "department" and not _department_exists(cursor, clean_target_value or ""):
                raise HTTPException(
                    status_code=400,
                    detail=f"Phòng ban '{clean_target_value}' không tồn tại trong hệ thống.",
                )

            # Giới hạn chống spam: tối đa ANNOUNCEMENT_MAX_PER_HOUR thông báo / người / giờ
            cursor.execute(
                """
                SELECT COUNT(*) AS cnt
                FROM `announcements`
                WHERE `created_by` = %s
                  AND `created_at` >= DATE_SUB(NOW(), INTERVAL 1 HOUR)
                """,
                (actor_uid,),
            )
            recent_cnt = int((cursor.fetchone() or {}).get("cnt") or 0)
            max_per_hour = int(payroll_config.ANNOUNCEMENT_MAX_PER_HOUR)
            if recent_cnt >= max_per_hour:
                raise HTTPException(
                    status_code=429,
                    detail=f"Bạn đã gửi tối đa {max_per_hour} thông báo chung trong 1 giờ. Vui lòng thử lại sau.",
                )

        # Lấy danh sách người nhận (loại bỏ chính người gửi)
        if target_type == "all":
            raw_recipients = get_all_active_user_ids(conn)
        else:
            raw_recipients = get_user_ids_by_department(conn, clean_target_value or "")

        recipients: List[int] = []
        seen = set()
        for uid in raw_recipients:
            if uid != actor_uid and uid not in seen:
                seen.add(uid)
                recipients.append(uid)

        # Thực thi tạo announcements + toàn bộ notifications trong MỘT transaction duy nhất
        conn.autocommit(False)
        try:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    INSERT INTO `announcements` (`title`, `body`, `target_type`, `target_value`, `created_by`)
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    (clean_title, clean_body, target_type, clean_target_value, actor_uid),
                )
                ann_id = int(cursor.lastrowid)

                for uid in recipients:
                    cursor.execute(
                        """
                        INSERT INTO `notifications`
                        (`user_id`, `type`, `title`, `body`, `link_page`, `related_type`, `related_id`, `announcement_id`, `is_read`)
                        VALUES (%s, 'announcement', %s, %s, 'notifications', 'announcement', %s, %s, 0)
                        """,
                        (uid, clean_title, clean_body, ann_id, ann_id),
                    )
            conn.commit()
        except Exception as exc:
            try:
                conn.rollback()
            except Exception:
                pass
            raise HTTPException(status_code=500, detail=f"Lỗi khi gửi thông báo chung: {str(exc)}") from exc

        return {
            "success": True,
            "message": f"Đã gửi thông báo chung tới {len(recipients)} người nhận.",
            "recipient_count": len(recipients),
            "data": {
                "id": ann_id,
                "title": clean_title,
                "body": clean_body,
                "target_type": target_type,
                "target_value": clean_target_value,
                "created_by": actor_uid,
                "recipient_count": len(recipients),
                "read_count": 0,
            },
        }
    finally:
        conn.close()


@router.delete("/{announcement_id}")
def delete_announcement(
    announcement_id: int,
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """Xóa thông báo chung và toàn bộ notifications liên quan (Admin hoặc chính người tạo)."""
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    actor_uid = int(auth_user["user_id"])
    admin_flag = _is_admin(auth_user)
    try:
        ensure_notification_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT `id`, `created_by` FROM `announcements` WHERE `id` = %s LIMIT 1",
                (int(announcement_id),),
            )
            existing = cursor.fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Không tìm thấy thông báo chung")
            if not admin_flag and int(existing.get("created_by") or 0) != actor_uid:
                raise HTTPException(
                    status_code=403,
                    detail="Bạn chỉ có quyền xóa thông báo chung do chính mình tạo",
                )

        conn.autocommit(False)
        try:
            with conn.cursor() as cursor:
                cursor.execute(
                    "DELETE FROM `notifications` WHERE `announcement_id` = %s",
                    (int(announcement_id),),
                )
                deleted_notifs = int(cursor.rowcount or 0)
                cursor.execute(
                    "DELETE FROM `announcements` WHERE `id` = %s",
                    (int(announcement_id),),
                )
            conn.commit()
        except Exception as exc:
            try:
                conn.rollback()
            except Exception:
                pass
            raise HTTPException(status_code=500, detail=f"Lỗi khi xóa thông báo chung: {str(exc)}") from exc

        return {
            "success": True,
            "message": "Đã xóa thông báo chung và các thông báo liên quan.",
            "deleted_notifications": deleted_notifs,
        }
    finally:
        conn.close()
