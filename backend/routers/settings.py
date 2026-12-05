"""
Router Cài đặt chung (/api/settings):
- GET /api/settings/public (CÔNG KHAI): chỉ trả company_name, company_short_name, tagline, logo_url, default_theme.
- GET /api/settings (đăng nhập): trả toàn bộ cài đặt + danh sách theme hợp lệ.
- PUT /api/settings (CHỈ Admin): cập nhật theo whitelist, validate độ dài/email/SĐT/website/theme, ghi updated_by & log.
- POST /api/settings/logo (CHỈ Admin): chỉ nhận JPG/PNG/WEBP (chặn SVG), <= 2MB, kiểm tra nội dung thật bằng Pillow,
  giữ tỉ lệ cạnh dài <= 512px, giữ nền trong suốt (PNG), xóa metadata/EXIF, lưu uploads/branding, xóa logo cũ.
- DELETE /api/settings/logo (CHỈ Admin): xóa file logo cũ và đặt logo_url về rỗng (logo mặc định).
"""
import io
import os
import re
import secrets
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Body, Depends, File, HTTPException, Request, UploadFile, status
from PIL import Image, UnidentifiedImageError

from backend.config.payroll_config import DEFAULT_THEME, VALID_THEMES
from backend.routers.employees import get_db
from backend.services.auth_deps import get_current_auth_user, require_admin_only

router = APIRouter(prefix="/api/settings", tags=["App Settings"])

BRANDING_UPLOAD_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "uploads", "branding")
BRANDING_URL_PREFIX = "/uploads/branding/"
MAX_LOGO_BYTES = 2 * 1024 * 1024  # 2MB
MAX_LOGO_EDGE = 512
ALLOWED_LOGO_PIL_FORMATS = {"JPEG", "PNG", "WEBP"}
ALLOWED_LOGO_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}

DEFAULT_SETTINGS: Dict[str, str] = {
    "company_name": "HRM System",
    "company_short_name": "HRM",
    "tagline": "Hệ thống Quản lý Nhân sự & Phân quyền",
    "logo_url": "",
    "address": "",
    "phone": "",
    "email": "",
    "website": "",
    "default_theme": DEFAULT_THEME,
}

PUBLIC_SETTING_KEYS = (
    "company_name",
    "company_short_name",
    "tagline",
    "logo_url",
    "default_theme",
)

EDITABLE_SETTING_KEYS = {
    "company_name",
    "company_short_name",
    "tagline",
    "address",
    "phone",
    "email",
    "website",
    "default_theme",
}

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_PHONE_RE = re.compile(r"^[0-9+\-\s().]{8,20}$")
_WEBSITE_RE = re.compile(r"^(https?://)?[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(/.*)?$")

_SCHEMA_ENSURED = False


def _is_real_mysql_conn(conn) -> bool:
    return (type(conn).__module__ or "").startswith(("MySQLdb", "pymysql"))


def _ensure_settings_schema(conn) -> None:
    global _SCHEMA_ENSURED
    if _SCHEMA_ENSURED or not _is_real_mysql_conn(conn):
        return
    with conn.cursor() as cursor:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS `app_settings` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `setting_key` VARCHAR(100) NOT NULL UNIQUE,
                `setting_value` TEXT NULL,
                `updated_by` INT NULL,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS `account_change_logs` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `user_id` INT NOT NULL,
                `field` VARCHAR(64) NOT NULL,
                `old_value` TEXT NULL,
                `new_value` TEXT NULL,
                `changed_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `ip` VARCHAR(64) NULL,
                INDEX `idx_acl_user_changed` (`user_id`, `changed_at`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            """
        )
        cursor.execute(
            """
            SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'preferred_theme'
            """
        )
        if int((cursor.fetchone() or {}).get("cnt") or 0) == 0:
            cursor.execute("ALTER TABLE `users` ADD COLUMN `preferred_theme` VARCHAR(32) NULL")
        conn.commit()
    _SCHEMA_ENSURED = True


def _get_client_ip(request: Optional[Request]) -> Optional[str]:
    if request is None:
        return None
    forwarded = request.headers.get("x-forwarded-for") if request.headers else None
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    if request.client and request.client.host:
        return str(request.client.host)[:64]
    return None


def _load_all_settings(cursor) -> Dict[str, str]:
    merged = dict(DEFAULT_SETTINGS)
    cursor.execute("SELECT `setting_key`, `setting_value` FROM `app_settings`")
    rows = cursor.fetchall() or []
    for r in rows:
        k = r.get("setting_key")
        if k in merged:
            val = r.get("setting_value")
            merged[k] = "" if val is None else str(val)
    if merged["default_theme"] not in VALID_THEMES:
        merged["default_theme"] = DEFAULT_THEME
    return merged


def _upsert_setting(cursor, key: str, value: str, updated_by: int) -> None:
    cursor.execute(
        """
        INSERT INTO `app_settings` (`setting_key`, `setting_value`, `updated_by`)
        VALUES (%s, %s, %s)
        ON DUPLICATE KEY UPDATE
            `setting_value` = VALUES(`setting_value`),
            `updated_by` = VALUES(`updated_by`),
            `updated_at` = CURRENT_TIMESTAMP
        """,
        (key, value, int(updated_by)),
    )


def _log_setting_change(cursor, user_id: int, key: str, old_val: str, new_val: str, ip: Optional[str]) -> None:
    cursor.execute(
        """
        INSERT INTO `account_change_logs` (`user_id`, `field`, `old_value`, `new_value`, `ip`)
        VALUES (%s, %s, %s, %s, %s)
        """,
        (int(user_id), f"setting:{key}"[:64], old_val, new_val, ip),
    )


def _delete_logo_file(logo_url: Optional[str]) -> None:
    if not logo_url or not str(logo_url).startswith(BRANDING_URL_PREFIX):
        return
    filename = os.path.basename(str(logo_url)[len(BRANDING_URL_PREFIX):])
    if not filename:
        return
    full_path = os.path.join(BRANDING_UPLOAD_DIR, filename)
    if os.path.isfile(full_path):
        try:
            os.remove(full_path)
        except OSError:
            pass


def _validate_setting_value(key: str, raw_val: Any) -> str:
    val = "" if raw_val is None else str(raw_val).strip()

    if key == "company_name":
        if not val or len(val) > 150:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Tên công ty không được để trống và tối đa 150 ký tự",
            )
    elif key == "company_short_name":
        if not val or len(val) > 30:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Tên viết tắt công ty không được để trống và tối đa 30 ký tự",
            )
    elif key == "tagline":
        if len(val) > 255:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Khẩu hiệu tối đa 255 ký tự",
            )
    elif key == "address":
        if len(val) > 255:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Địa chỉ tối đa 255 ký tự",
            )
    elif key == "email":
        if val and (len(val) > 150 or not _EMAIL_RE.match(val)):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Email liên hệ không đúng định dạng",
            )
    elif key == "phone":
        if val and not _PHONE_RE.match(val):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Số điện thoại liên hệ không hợp lệ (8–20 ký tự số/dấu cơ bản)",
            )
    elif key == "website":
        if val:
            if len(val) > 255 or val.lower().startswith("javascript:") or not _WEBSITE_RE.match(val):
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Địa chỉ website không hợp lệ",
                )
    elif key == "default_theme":
        if val not in VALID_THEMES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Theme mặc định không hợp lệ. Chỉ chấp nhận: {', '.join(VALID_THEMES)}",
            )

    return val


@router.get("/public")
def get_public_settings():
    """
    Endpoint CÔNG KHAI (không cần JWT): chỉ trả các trường hiển thị thương hiệu & theme mặc định.
    Không lộ thông tin liên hệ nội bộ (address, phone, email, website).
    """
    conn = get_db()
    if not conn:
        return {
            "success": True,
            "data": {k: DEFAULT_SETTINGS[k] for k in PUBLIC_SETTING_KEYS},
        }
    try:
        _ensure_settings_schema(conn)
        with conn.cursor() as cursor:
            all_settings = _load_all_settings(cursor)
            return {
                "success": True,
                "data": {k: all_settings[k] for k in PUBLIC_SETTING_KEYS},
            }
    except Exception as e:
        print(f"[Settings get_public_settings Warning]: {e}")
        return {
            "success": True,
            "data": {k: DEFAULT_SETTINGS[k] for k in PUBLIC_SETTING_KEYS},
        }
    finally:
        conn.close()


@router.get("")
def get_all_settings(_user: Dict[str, Any] = Depends(get_current_auth_user)):
    """Trả toàn bộ cài đặt chung cho người dùng đã đăng nhập (mọi role)."""
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")
    try:
        _ensure_settings_schema(conn)
        with conn.cursor() as cursor:
            all_settings = _load_all_settings(cursor)
            return {
                "success": True,
                "data": all_settings,
                "valid_themes": list(VALID_THEMES),
            }
    finally:
        conn.close()


@router.put("")
def update_settings(
    request: Request,
    payload: Dict[str, Any] = Body(...),
    auth_user: Dict[str, Any] = Depends(require_admin_only),
):
    """CHỈ Admin: cập nhật cài đặt chung theo whitelist khóa; bỏ qua khóa lạ; ghi log thay đổi."""
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Dữ liệu cài đặt không hợp lệ")

    cleaned: Dict[str, str] = {}
    for k, v in payload.items():
        if k in EDITABLE_SETTING_KEYS:
            cleaned[k] = _validate_setting_value(k, v)

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    admin_id = int(auth_user["user_id"])
    client_ip = _get_client_ip(request)
    try:
        _ensure_settings_schema(conn)
        with conn.cursor() as cursor:
            current = _load_all_settings(cursor)
            changed_keys: List[str] = []
            for key, new_val in cleaned.items():
                old_val = current.get(key, "")
                if new_val != old_val:
                    _upsert_setting(cursor, key, new_val, admin_id)
                    _log_setting_change(cursor, admin_id, key, old_val, new_val, client_ip)
                    changed_keys.append(key)
            conn.commit()
            updated = _load_all_settings(cursor)
            return {
                "success": True,
                "message": "Đã lưu cài đặt chung thành công",
                "changed_keys": changed_keys,
                "data": updated,
                "valid_themes": list(VALID_THEMES),
            }
    except HTTPException:
        raise
    except Exception as e:
        try:
            conn.rollback()
        except Exception:
            pass
        raise HTTPException(status_code=500, detail=f"Lỗi lưu cài đặt chung: {str(e)}")
    finally:
        conn.close()


@router.post("/logo")
async def upload_company_logo(
    request: Request,
    file: UploadFile = File(...),
    auth_user: Dict[str, Any] = Depends(require_admin_only),
):
    """
    CHỈ Admin: tải logo công ty.
    Chỉ nhận JPG/PNG/WEBP (chặn SVG), <= 2MB, xác thực bằng Pillow, giữ tỉ lệ cạnh dài <= 512px,
    giữ nền trong suốt (lưu PNG sạch metadata/EXIF), lưu uploads/branding, xóa logo cũ.
    """
    filename_raw = (file.filename or "").strip()
    ext = os.path.splitext(filename_raw)[1].lower()
    ctype = (file.content_type or "").lower()

    if ext == ".svg" or "svg" in ctype:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Không hỗ trợ định dạng SVG. Chỉ chấp nhận ảnh JPG, PNG hoặc WEBP.",
        )
    if ext and ext not in ALLOWED_LOGO_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Định dạng tệp không hợp lệ. Chỉ chấp nhận JPG, PNG hoặc WEBP.",
        )

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Tệp ảnh rỗng")
    if len(raw_bytes) > MAX_LOGO_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Kích thước logo vượt quá giới hạn 2MB",
        )

    # Xác thực nội dung ảnh thật bằng Pillow
    try:
        with Image.open(io.BytesIO(raw_bytes)) as img_check:
            img_format = (img_check.format or "").upper()
            if img_format not in ALLOWED_LOGO_PIL_FORMATS:
                raise HTTPException(
                    status_code=400,
                    detail="Nội dung tệp không phải ảnh JPG, PNG hoặc WEBP hợp lệ",
                )
            img_check.verify()
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, ValueError):
        raise HTTPException(
            status_code=400,
            detail="Tệp tải lên không phải ảnh hợp lệ hoặc đã bị hỏng",
        )

    # Mở lại, giữ tỉ lệ (cạnh dài tối đa 512px), giữ kênh alpha (nền trong suốt), xóa EXIF/metadata
    with Image.open(io.BytesIO(raw_bytes)) as src_img:
        has_alpha = src_img.mode in ("RGBA", "LA") or (
            src_img.mode == "P" and "transparency" in src_img.info
        )
        converted = src_img.convert("RGBA" if has_alpha else "RGB")
        if max(converted.size) > MAX_LOGO_EDGE:
            converted.thumbnail((MAX_LOGO_EDGE, MAX_LOGO_EDGE), Image.Resampling.LANCZOS)

        # Tạo ảnh mới chỉ gồm pixel để loại bỏ hoàn toàn EXIF / metadata
        clean_img = Image.new(converted.mode, converted.size)
        clean_img.putdata(list(converted.getdata()))

        out_buf = io.BytesIO()
        clean_img.save(out_buf, format="PNG", optimize=True)
        out_bytes = out_buf.getvalue()
        final_width, final_height = clean_img.size

    os.makedirs(BRANDING_UPLOAD_DIR, exist_ok=True)
    new_filename = f"logo_{secrets.token_hex(12)}.png"
    new_full_path = os.path.join(BRANDING_UPLOAD_DIR, new_filename)
    new_logo_url = f"{BRANDING_URL_PREFIX}{new_filename}"

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    admin_id = int(auth_user["user_id"])
    client_ip = _get_client_ip(request)
    old_logo_url = ""
    try:
        _ensure_settings_schema(conn)
        with open(new_full_path, "wb") as f:
            f.write(out_bytes)

        with conn.cursor() as cursor:
            current = _load_all_settings(cursor)
            old_logo_url = current.get("logo_url", "")
            _upsert_setting(cursor, "logo_url", new_logo_url, admin_id)
            _log_setting_change(cursor, admin_id, "logo_url", old_logo_url, new_logo_url, client_ip)
            conn.commit()

        if old_logo_url and old_logo_url != new_logo_url:
            _delete_logo_file(old_logo_url)

        return {
            "success": True,
            "message": "Đã cập nhật logo công ty thành công",
            "data": {
                "logo_url": new_logo_url,
                "width": final_width,
                "height": final_height,
            },
        }
    except HTTPException:
        if os.path.isfile(new_full_path):
            try:
                os.remove(new_full_path)
            except OSError:
                pass
        raise
    except Exception as e:
        if os.path.isfile(new_full_path):
            try:
                os.remove(new_full_path)
            except OSError:
                pass
        try:
            conn.rollback()
        except Exception:
            pass
        raise HTTPException(status_code=500, detail=f"Lỗi lưu logo công ty: {str(e)}")
    finally:
        conn.close()


@router.delete("/logo")
def delete_company_logo(
    request: Request,
    auth_user: Dict[str, Any] = Depends(require_admin_only),
):
    """CHỈ Admin: xóa logo hiện tại và quay về logo mặc định (chữ cái đầu tên công ty)."""
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    admin_id = int(auth_user["user_id"])
    client_ip = _get_client_ip(request)
    try:
        _ensure_settings_schema(conn)
        with conn.cursor() as cursor:
            current = _load_all_settings(cursor)
            old_logo_url = current.get("logo_url", "")
            _upsert_setting(cursor, "logo_url", "", admin_id)
            if old_logo_url:
                _log_setting_change(cursor, admin_id, "logo_url", old_logo_url, "", client_ip)
            conn.commit()

        if old_logo_url:
            _delete_logo_file(old_logo_url)

        return {
            "success": True,
            "message": "Đã xóa logo và quay về logo mặc định",
            "data": {"logo_url": ""},
        }
    finally:
        conn.close()
