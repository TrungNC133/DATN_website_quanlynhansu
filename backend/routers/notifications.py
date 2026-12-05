"""
Router Thông báo cá nhân (/api/notifications):
- Mọi endpoint đều yêu cầu JWT (mọi role, kể cả sysadmin không có hồ sơ nhân viên).
- user_id luôn lấy từ JWT; mỗi người chỉ đọc / đánh dấu đã đọc / xóa thông báo CỦA CHÍNH MÌNH.
- Thông báo của người khác hoặc không tồn tại -> trả 404.
"""
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, Query

from backend.routers.employees import get_db
from backend.services.auth_deps import get_current_auth_user
from backend.services.notification_service import ensure_notification_schema

router = APIRouter(prefix="/api/notifications", tags=["Notifications"])


def _format_notification(row: Dict[str, Any]) -> Dict[str, Any]:
    created_at = row.get("created_at")
    read_at = row.get("read_at")
    return {
        "id": int(row["id"]),
        "user_id": int(row["user_id"]),
        "type": row.get("type") or "system",
        "title": row.get("title") or "",
        "body": row.get("body") or "",
        "link_page": row.get("link_page") or None,
        "related_type": row.get("related_type") or None,
        "related_id": int(row["related_id"]) if row.get("related_id") is not None else None,
        "announcement_id": int(row["announcement_id"]) if row.get("announcement_id") is not None else None,
        "is_read": bool(row.get("is_read") or 0),
        "created_at": created_at.strftime("%Y-%m-%d %H:%M:%S") if hasattr(created_at, "strftime") else str(created_at or "")[:19],
        "read_at": (read_at.strftime("%Y-%m-%d %H:%M:%S") if hasattr(read_at, "strftime") else str(read_at)[:19]) if read_at else None,
    }


@router.get("")
def list_my_notifications(
    unread_only: bool = Query(False),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """Lấy danh sách thông báo của chính người dùng (mới nhất trước), kèm total & unread_count."""
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    uid = int(auth_user["user_id"])
    try:
        ensure_notification_schema(conn)
        with conn.cursor() as cursor:
            where_clause = "WHERE `user_id` = %s" + (" AND `is_read` = 0" if unread_only else "")
            cursor.execute(
                f"SELECT COUNT(*) AS cnt FROM `notifications` {where_clause}",
                (uid,),
            )
            total = int((cursor.fetchone() or {}).get("cnt") or 0)

            cursor.execute(
                "SELECT COUNT(*) AS cnt FROM `notifications` WHERE `user_id` = %s AND `is_read` = 0",
                (uid,),
            )
            unread_count = int((cursor.fetchone() or {}).get("cnt") or 0)

            cursor.execute(
                f"""
                SELECT * FROM `notifications`
                {where_clause}
                ORDER BY `created_at` DESC, `id` DESC
                LIMIT %s OFFSET %s
                """,
                (uid, int(limit), int(offset)),
            )
            rows = cursor.fetchall() or []
            data: List[Dict[str, Any]] = [_format_notification(r) for r in rows]
            return {
                "success": True,
                "data": data,
                "total": total,
                "unread_count": unread_count,
            }
    finally:
        conn.close()


@router.get("/unread-count")
def get_my_unread_count(auth_user: Dict[str, Any] = Depends(get_current_auth_user)):
    """Trả số thông báo chưa đọc của chính mình (nhẹ, dùng cho polling chuông)."""
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    uid = int(auth_user["user_id"])
    try:
        ensure_notification_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT COUNT(*) AS cnt FROM `notifications` WHERE `user_id` = %s AND `is_read` = 0",
                (uid,),
            )
            unread_count = int((cursor.fetchone() or {}).get("cnt") or 0)
            return {"success": True, "unread_count": unread_count}
    finally:
        conn.close()


@router.post("/read-all")
def mark_all_notifications_read(auth_user: Dict[str, Any] = Depends(get_current_auth_user)):
    """Đánh dấu tất cả thông báo chưa đọc của chính mình là đã đọc."""
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    uid = int(auth_user["user_id"])
    try:
        ensure_notification_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute(
                """
                UPDATE `notifications`
                SET `is_read` = 1, `read_at` = NOW()
                WHERE `user_id` = %s AND `is_read` = 0
                """,
                (uid,),
            )
            updated = int(getattr(cursor, "rowcount", 0) or 0)
            conn.commit()
            return {
                "success": True,
                "message": "Đã đánh dấu tất cả thông báo là đã đọc",
                "updated": updated,
            }
    finally:
        conn.close()


@router.post("/{notification_id}/read")
def mark_notification_read(
    notification_id: int,
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """Đánh dấu đã đọc 1 thông báo của chính mình (thông báo của người khác trả 404)."""
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    uid = int(auth_user["user_id"])
    try:
        ensure_notification_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT `id`, `is_read` FROM `notifications` WHERE `id` = %s AND `user_id` = %s LIMIT 1",
                (int(notification_id), uid),
            )
            row = cursor.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Không tìm thấy thông báo")
            if not row.get("is_read"):
                cursor.execute(
                    "UPDATE `notifications` SET `is_read` = 1, `read_at` = NOW() WHERE `id` = %s AND `user_id` = %s",
                    (int(notification_id), uid),
                )
                conn.commit()
            return {"success": True, "message": "Đã đánh dấu đã đọc"}
    finally:
        conn.close()


@router.delete("/{notification_id}")
def delete_notification(
    notification_id: int,
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """Xóa 1 thông báo của chính mình (thông báo của người khác trả 404)."""
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    uid = int(auth_user["user_id"])
    try:
        ensure_notification_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT `id` FROM `notifications` WHERE `id` = %s AND `user_id` = %s LIMIT 1",
                (int(notification_id), uid),
            )
            if not cursor.fetchone():
                raise HTTPException(status_code=404, detail="Không tìm thấy thông báo")
            cursor.execute(
                "DELETE FROM `notifications` WHERE `id` = %s AND `user_id` = %s",
                (int(notification_id), uid),
            )
            conn.commit()
            return {"success": True, "message": "Đã xóa thông báo"}
    finally:
        conn.close()
