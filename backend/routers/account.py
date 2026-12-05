"""
Router "Tài khoản của tôi" (/api/account) và Admin đặt lại mật khẩu (/api/users/{id}/reset-password):
- Yêu cầu JWT bắt buộc; user_id luôn lấy từ token.
- GET /api/account/me: trả thông tin chỉ đọc + sửa được, không trả password hash / salary / work_schedule, che CCCD (4 số cuối).
- PUT /api/account/me: whitelist 6 trường, bỏ qua trường ngoài whitelist, đồng bộ họ tên users & employees trong 1 transaction, ghi account_change_logs.
- POST /api/account/me/change-password: giới hạn 5 lần sai/15 phút (429), kiểm tra mật khẩu mạnh, bcrypt, must_change_password=0, không ghi mật khẩu vào log.
- POST /api/account/me/avatar & DELETE /api/account/me/avatar: Pillow xác thực nội dung ảnh thật, crop vuông 256x256, xóa EXIF, lưu webp, đồng bộ users.avatar_url + employees.avatar, xóa file cũ.
- POST /api/users/{id}/reset-password: chỉ Admin, tạo mật khẩu tạm 10 ký tự (secrets), must_change_password=1, cấm tự reset chính mình.
"""
import io
import os
import re
import secrets
import time
from datetime import date, datetime
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Body, Depends, File, HTTPException, Request, UploadFile, status
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel

try:
    import pymysql
except ImportError:
    pymysql = None

from backend.config.payroll_config import TEMP_PASSWORD_LENGTH, VALID_THEMES
from backend.routers.employees import get_db
from backend.services.auth_deps import get_current_auth_user, require_admin_only
from backend.services.department_scope import get_managed_department
from backend.routers.users_roles import hash_password, verify_password
from backend.services.hire_service import generate_temp_password

router = APIRouter(prefix="/api/account", tags=["My Account"])
admin_users_router = APIRouter(prefix="/api/users", tags=["Users Admin"])

AVATAR_UPLOAD_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "uploads", "avatars")
AVATAR_URL_PREFIX = "/uploads/avatars/"
MAX_AVATAR_BYTES = 2 * 1024 * 1024  # 2MB
AVATAR_SIZE = 256
ALLOWED_PIL_FORMATS = {"JPEG", "PNG", "WEBP"}

MIN_PASSWORD_LENGTH = 8
MAX_FAILED_PW_ATTEMPTS = 5
FAILED_PW_WINDOW_SECONDS = 15 * 60
WEAK_PASSWORDS = {
    "123456",
    "1234567",
    "12345678",
    "123456789",
    "1234567890",
    "password",
    "password123",
    "admin",
    "admin123",
    "qwerty",
    "qwerty123",
    "11111111",
    "00000000",
    "abc12345",
    "letmein",
    "welcome1",
}

ALLOWED_UPDATE_FIELDS = {
    "full_name",
    "phone",
    "personal_email",
    "address",
    "birth_date",
    "gender",
}
ALLOWED_GENDERS = {"Nam", "Nữ", "Khác"}

_VN_PHONE_RE = re.compile(r"^(0|\+84)(3|5|7|8|9)\d{8}$")
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

# Bộ đếm số lần nhập sai mật khẩu theo user_id (trong bộ nhớ tiến trình)
_FAILED_PW_ATTEMPTS: Dict[int, List[float]] = {}


def clear_password_rate_limit(user_id: Optional[int] = None) -> None:
    if user_id is None:
        _FAILED_PW_ATTEMPTS.clear()
    else:
        _FAILED_PW_ATTEMPTS.pop(int(user_id), None)


def _prune_failed_attempts(user_id: int, now_ts: float) -> List[float]:
    cutoff = now_ts - FAILED_PW_WINDOW_SECONDS
    recent = [ts for ts in _FAILED_PW_ATTEMPTS.get(user_id, []) if ts >= cutoff]
    _FAILED_PW_ATTEMPTS[user_id] = recent
    return recent


def _ensure_account_schema(conn) -> None:
    conn_mod = type(conn).__module__ or ""
    if not conn_mod.startswith(("MySQLdb", "pymysql")):
        return
    with conn.cursor() as cursor:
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
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'avatar_url'
            """
        )
        if int((cursor.fetchone() or {}).get("cnt") or 0) == 0:
            cursor.execute("ALTER TABLE `users` ADD COLUMN `avatar_url` VARCHAR(255) NULL")

        cursor.execute(
            """
            SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'must_change_password'
            """
        )
        if int((cursor.fetchone() or {}).get("cnt") or 0) == 0:
            cursor.execute("ALTER TABLE `users` ADD COLUMN `must_change_password` TINYINT(1) NOT NULL DEFAULT 0")

        cursor.execute(
            """
            SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'preferred_theme'
            """
        )
        if int((cursor.fetchone() or {}).get("cnt") or 0) == 0:
            cursor.execute("ALTER TABLE `users` ADD COLUMN `preferred_theme` VARCHAR(32) NULL")
        conn.commit()


def _get_client_ip(request: Optional[Request]) -> Optional[str]:
    if request is None:
        return None
    forwarded = request.headers.get("x-forwarded-for") if request.headers else None
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    if request.client and request.client.host:
        return str(request.client.host)[:64]
    return None


def _mask_cccd(raw: Any) -> Optional[str]:
    if raw is None:
        return None
    s = str(raw).strip()
    if not s:
        return None
    if len(s) <= 4:
        return s
    return ("*" * (len(s) - 4)) + s[-4:]


def _fmt_date(val: Any) -> Optional[str]:
    if not val:
        return None
    if isinstance(val, (datetime, date)):
        return val.strftime("%Y-%m-%d")
    s = str(val).strip()
    if not s or s in ("0000-00-00", "None", "null"):
        return None
    return s[:10]


def _log_change(
    cursor,
    user_id: int,
    field: str,
    old_value: Any,
    new_value: Any,
    ip: Optional[str],
) -> None:
    cursor.execute(
        """
        INSERT INTO `account_change_logs` (`user_id`, `field`, `old_value`, `new_value`, `ip`)
        VALUES (%s, %s, %s, %s, %s)
        """,
        (
            int(user_id),
            field,
            None if old_value is None else str(old_value),
            None if new_value is None else str(new_value),
            ip,
        ),
    )


def _delete_old_avatar_file(avatar_url: Optional[str]) -> None:
    if not avatar_url or not str(avatar_url).startswith(AVATAR_URL_PREFIX):
        return
    filename = os.path.basename(str(avatar_url)[len(AVATAR_URL_PREFIX):])
    if not filename:
        return
    full_path = os.path.join(AVATAR_UPLOAD_DIR, filename)
    if os.path.isfile(full_path):
        try:
            os.remove(full_path)
        except OSError:
            pass


def _fetch_account_profile(cursor, user_id: int) -> Dict[str, Any]:
    cursor.execute(
        """
        SELECT u.`id`, u.`employee_name`, u.`department`, u.`username`, u.`role_id`,
               u.`hire_date`, u.`must_change_password`, u.`avatar_url`, u.`preferred_theme`, r.`role_name`
        FROM `users` u
        LEFT JOIN `roles` r ON u.`role_id` = r.`id`
        WHERE u.`id` = %s
        LIMIT 1
        """,
        (int(user_id),),
    )
    user_row = cursor.fetchone()
    if not user_row:
        raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản người dùng")

    cursor.execute(
        """
        SELECT `id`, `employee_code`, `full_name`, `avatar`, `personal_email`, `company_email`,
               `phone`, `address`, `department`, `position`, `gender`, `birth_date`,
               `hire_date`, `status`, `cccd_number`
        FROM `employees`
        WHERE `user_id` = %s
        LIMIT 1
        """,
        (int(user_id),),
    )
    emp_row = cursor.fetchone()

    contract_type = None
    if emp_row and emp_row.get("id") is not None:
        cursor.execute(
            """
            SELECT `contract_type`, `status`
            FROM `contracts`
            WHERE `employee_id` = %s
            ORDER BY `id` DESC
            LIMIT 1
            """,
            (int(emp_row["id"]),),
        )
        c_row = cursor.fetchone()
        if c_row:
            contract_type = c_row.get("contract_type")

    role_name = user_row.get("role_name") or (
        "Admin" if int(user_row.get("role_id") or 3) == 1 else ("HR" if int(user_row.get("role_id") or 3) == 2 else "Employee")
    )
    avatar_url = user_row.get("avatar_url") or (emp_row.get("avatar") if emp_row else None)
    full_name = (emp_row.get("full_name") if emp_row else None) or user_row.get("employee_name") or ""

    raw_theme = user_row.get("preferred_theme")
    preferred_theme = str(raw_theme).strip() if raw_theme and str(raw_theme).strip() in VALID_THEMES else None

    return {
        "user_id": int(user_row["id"]),
        "username": user_row.get("username") or "",
        "role_id": int(user_row.get("role_id") or 3),
        "role_name": role_name,
        "must_change_password": bool(user_row.get("must_change_password") or 0),
        "avatar_url": avatar_url,
        "preferred_theme": preferred_theme,
        "has_employee_profile": bool(emp_row),
        "readonly": {
            "username": user_row.get("username") or "",
            "role_name": role_name,
            "employee_code": emp_row.get("employee_code") if emp_row else None,
            "department": (emp_row.get("department") if emp_row else None) or user_row.get("department") or "",
            "position": emp_row.get("position") if emp_row else None,
            "company_email": emp_row.get("company_email") if emp_row else None,
            "hire_date": _fmt_date((emp_row.get("hire_date") if emp_row else None) or user_row.get("hire_date")),
            "status": emp_row.get("status") if emp_row else None,
            "contract_type": contract_type,
            "cccd_masked": _mask_cccd(emp_row.get("cccd_number")) if emp_row else None,
        },
        "editable": {
            "full_name": full_name,
            "phone": (emp_row.get("phone") or "") if emp_row else "",
            "personal_email": (emp_row.get("personal_email") or "") if emp_row else "",
            "address": (emp_row.get("address") or "") if emp_row else "",
            "birth_date": _fmt_date(emp_row.get("birth_date")) if emp_row else None,
            "gender": emp_row.get("gender") if emp_row else None,
        },
    }


@router.get("/me")
def get_my_account(auth_user: Dict[str, Any] = Depends(get_current_auth_user)):
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")
    try:
        _ensure_account_schema(conn)
        uid = int(auth_user["user_id"])
        with conn.cursor() as cursor:
            data = _fetch_account_profile(cursor, uid)
        managed = get_managed_department(conn, uid)
        data["is_department_head"] = bool(managed)
        data["managed_department"] = managed["department"] if managed else None
        return {"success": True, "data": data}
    finally:
        conn.close()


@router.put("/me")
def update_my_account(
    request: Request,
    payload: Dict[str, Any] = Body(...),
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """
    Cập nhật thông tin cá nhân theo whitelist: full_name, phone, personal_email, address, birth_date, gender.
    Mọi trường ngoài whitelist (role, salary, department, position, username, status, cccd...) bị bỏ qua hoàn toàn.
    """
    if not isinstance(payload, dict):
        raise HTTPException(status_code=422, detail="Dữ liệu gửi lên không hợp lệ")

    filtered: Dict[str, Any] = {k: v for k, v in payload.items() if k in ALLOWED_UPDATE_FIELDS}

    # Validate từng trường trong whitelist
    if "full_name" in filtered:
        raw_name = filtered["full_name"]
        if not isinstance(raw_name, str) or not raw_name.strip():
            raise HTTPException(status_code=422, detail="Họ tên không được để trống")
        clean_name = " ".join(raw_name.strip().split())
        if len(clean_name) < 2 or len(clean_name) > 100:
            raise HTTPException(status_code=422, detail="Họ tên phải từ 2 đến 100 ký tự")
        filtered["full_name"] = clean_name

    if "phone" in filtered:
        raw_phone = filtered["phone"]
        if raw_phone is None or str(raw_phone).strip() == "":
            filtered["phone"] = None
        else:
            compact_phone = re.sub(r"[\s\-.]", "", str(raw_phone).strip())
            if not _VN_PHONE_RE.match(compact_phone):
                raise HTTPException(
                    status_code=422,
                    detail="Số điện thoại không đúng định dạng Việt Nam (VD: 09xxxxxxxx hoặc +849xxxxxxxx)",
                )
            filtered["phone"] = compact_phone

    if "personal_email" in filtered:
        raw_email = filtered["personal_email"]
        if raw_email is None or str(raw_email).strip() == "":
            filtered["personal_email"] = None
        else:
            clean_email = str(raw_email).strip()
            if not _EMAIL_RE.match(clean_email):
                raise HTTPException(status_code=422, detail="Email cá nhân không đúng định dạng")
            filtered["personal_email"] = clean_email

    if "address" in filtered:
        raw_addr = filtered["address"]
        if raw_addr is None or str(raw_addr).strip() == "":
            filtered["address"] = None
        else:
            clean_addr = str(raw_addr).strip()
            if len(clean_addr) > 255:
                raise HTTPException(status_code=422, detail="Địa chỉ không được vượt quá 255 ký tự")
            filtered["address"] = clean_addr

    if "birth_date" in filtered:
        raw_dob = filtered["birth_date"]
        if raw_dob is None or str(raw_dob).strip() == "":
            filtered["birth_date"] = None
        else:
            try:
                dob_obj = datetime.strptime(str(raw_dob).strip()[:10], "%Y-%m-%d").date()
            except ValueError as exc:
                raise HTTPException(
                    status_code=422,
                    detail="Ngày sinh không hợp lệ (định dạng bắt buộc YYYY-MM-DD)",
                ) from exc
            today = date.today()
            if dob_obj > today:
                raise HTTPException(status_code=422, detail="Ngày sinh không được ở tương lai")
            age = today.year - dob_obj.year - ((today.month, today.day) < (dob_obj.month, dob_obj.day))
            if age < 15 or age > 100:
                raise HTTPException(status_code=422, detail="Tuổi phải nằm trong khoảng hợp lý (15 - 100 tuổi)")
            filtered["birth_date"] = dob_obj.strftime("%Y-%m-%d")

    if "gender" in filtered:
        raw_gender = filtered["gender"]
        if raw_gender is None or str(raw_gender).strip() == "":
            filtered["gender"] = None
        else:
            g_str = str(raw_gender).strip()
            if g_str not in ALLOWED_GENDERS:
                raise HTTPException(status_code=422, detail="Giới tính chỉ chấp nhận: Nam, Nữ hoặc Khác")
            filtered["gender"] = g_str

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    user_id = int(auth_user["user_id"])
    client_ip = _get_client_ip(request)

    try:
        _ensure_account_schema(conn)
        if hasattr(conn, "autocommit"):
            conn.autocommit(False)

        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT `id`, `employee_name`, `username` FROM `users` WHERE `id` = %s LIMIT 1",
                (user_id,),
            )
            user_row = cursor.fetchone()
            if not user_row:
                conn.rollback()
                raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản người dùng")

            cursor.execute(
                """
                SELECT `id`, `full_name`, `phone`, `personal_email`, `address`, `birth_date`, `gender`
                FROM `employees`
                WHERE `user_id` = %s
                LIMIT 1
                """,
                (user_id,),
            )
            emp_row = cursor.fetchone()

            # Kiểm tra trùng email cá nhân với nhân viên khác
            if filtered.get("personal_email"):
                emp_id_exclude = int(emp_row["id"]) if emp_row else -1
                cursor.execute(
                    """
                    SELECT `id` FROM `employees`
                    WHERE LOWER(`personal_email`) = LOWER(%s) AND `id` != %s
                    LIMIT 1
                    """,
                    (filtered["personal_email"], emp_id_exclude),
                )
                if cursor.fetchone():
                    conn.rollback()
                    raise HTTPException(status_code=409, detail="Email cá nhân đã được sử dụng bởi nhân viên khác")

            changes: List[tuple] = []

            # Đồng bộ họ tên trên cả users.employee_name và employees.full_name trong 1 transaction
            if "full_name" in filtered:
                old_name = (emp_row.get("full_name") if emp_row else None) or user_row.get("employee_name") or ""
                new_name = filtered["full_name"]
                if new_name != old_name:
                    cursor.execute(
                        "UPDATE `users` SET `employee_name` = %s WHERE `id` = %s",
                        (new_name, user_id),
                    )
                    if emp_row:
                        cursor.execute(
                            "UPDATE `employees` SET `full_name` = %s WHERE `id` = %s",
                            (new_name, int(emp_row["id"])),
                        )
                    changes.append(("full_name", old_name, new_name))

            # Cập nhật các trường cá nhân trên bảng employees (nếu có bản ghi employee)
            if emp_row:
                emp_updates = []
                emp_vals = []
                for field_name in ("phone", "personal_email", "address", "birth_date", "gender"):
                    if field_name in filtered:
                        old_val = _fmt_date(emp_row.get(field_name)) if field_name == "birth_date" else emp_row.get(field_name)
                        new_val = filtered[field_name]
                        if (old_val or None) != (new_val or None):
                            emp_updates.append(f"`{field_name}` = %s")
                            emp_vals.append(new_val)
                            changes.append((field_name, old_val, new_val))
                if emp_updates:
                    emp_vals.append(int(emp_row["id"]))
                    cursor.execute(
                        f"UPDATE `employees` SET {', '.join(emp_updates)} WHERE `id` = %s",
                        tuple(emp_vals),
                    )

            for field_name, old_val, new_val in changes:
                _log_change(cursor, user_id, field_name, old_val, new_val, client_ip)

            data = _fetch_account_profile(cursor, user_id)

        conn.commit()
        return {
            "success": True,
            "message": "Cập nhật thông tin tài khoản thành công",
            "data": data,
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=f"Lỗi khi cập nhật thông tin tài khoản: {exc}") from exc
    finally:
        conn.close()


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str
    confirm_password: str


@router.post("/me/change-password")
def change_my_password(
    request: Request,
    payload: ChangePasswordRequest,
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    user_id = int(auth_user["user_id"])
    now_ts = time.time()
    recent_fails = _prune_failed_attempts(user_id, now_ts)
    if len(recent_fails) >= MAX_FAILED_PW_ATTEMPTS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Bạn đã nhập sai mật khẩu quá 5 lần trong 15 phút. Vui lòng thử lại sau.",
        )

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    client_ip = _get_client_ip(request)
    try:
        _ensure_account_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT `id`, `username`, `password` FROM `users` WHERE `id` = %s LIMIT 1",
                (user_id,),
            )
            user_row = cursor.fetchone()
            if not user_row:
                raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản người dùng")

            stored_hash = str(user_row.get("password") or "")
            username = str(user_row.get("username") or "").strip()

            # 1. Kiểm tra mật khẩu hiện tại
            if not verify_password(payload.current_password, stored_hash):
                recent_fails.append(now_ts)
                _FAILED_PW_ATTEMPTS[user_id] = recent_fails
                if len(recent_fails) >= MAX_FAILED_PW_ATTEMPTS:
                    raise HTTPException(
                        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                        detail="Bạn đã nhập sai mật khẩu 5 lần liên tiếp trong 15 phút. Vui lòng thử lại sau.",
                    )
                raise HTTPException(status_code=400, detail="Mật khẩu hiện tại không chính xác")

            # 2. Kiểm tra mật khẩu mới & xác nhận
            new_pw = payload.new_password or ""
            if new_pw != (payload.confirm_password or ""):
                raise HTTPException(status_code=422, detail="Xác nhận mật khẩu mới không khớp")
            if len(new_pw) < MIN_PASSWORD_LENGTH:
                raise HTTPException(
                    status_code=422,
                    detail=f"Mật khẩu mới phải có tối thiểu {MIN_PASSWORD_LENGTH} ký tự",
                )
            if new_pw.lower() in WEAK_PASSWORDS:
                raise HTTPException(
                    status_code=422,
                    detail="Mật khẩu mới quá yếu hoặc nằm trong danh sách mật khẩu phổ biến",
                )
            if username and username.lower() in new_pw.lower():
                raise HTTPException(
                    status_code=422,
                    detail="Mật khẩu mới không được chứa tên đăng nhập",
                )
            if new_pw == payload.current_password or verify_password(new_pw, stored_hash):
                raise HTTPException(
                    status_code=422,
                    detail="Mật khẩu mới phải khác mật khẩu hiện tại",
                )

            new_hash = hash_password(new_pw)
            if hasattr(conn, "autocommit"):
                conn.autocommit(False)

            cursor.execute(
                "UPDATE `users` SET `password` = %s, `must_change_password` = 0 WHERE `id` = %s",
                (new_hash, user_id),
            )
            # TUYỆT ĐỐI không ghi mật khẩu vào log
            _log_change(cursor, user_id, "password", None, "đã đổi", client_ip)
            conn.commit()

        clear_password_rate_limit(user_id)
        return {
            "success": True,
            "message": "Đổi mật khẩu thành công",
            "must_change_password": False,
        }
    except HTTPException:
        if hasattr(conn, "rollback"):
            conn.rollback()
        raise
    except Exception as exc:
        if hasattr(conn, "rollback"):
            conn.rollback()
        raise HTTPException(status_code=500, detail=f"Lỗi khi đổi mật khẩu: {exc}") from exc
    finally:
        conn.close()


def _process_avatar_bytes(raw_bytes: bytes) -> bytes:
    """Xác thực ảnh thật bằng Pillow, crop vuông giữa, resize 256x256, bỏ EXIF, xuất WEBP."""
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Tệp ảnh rỗng")
    if len(raw_bytes) > MAX_AVATAR_BYTES:
        raise HTTPException(status_code=400, detail="Ảnh đại diện vượt quá dung lượng tối đa 2MB")

    try:
        with Image.open(io.BytesIO(raw_bytes)) as probe:
            img_format = (probe.format or "").upper()
            if img_format not in ALLOWED_PIL_FORMATS:
                raise HTTPException(
                    status_code=400,
                    detail="Định dạng ảnh không hợp lệ. Chỉ chấp nhận JPG, PNG hoặc WEBP.",
                )
            probe.verify()
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise HTTPException(
            status_code=400,
            detail="Tệp tải lên không phải ảnh hợp lệ.",
        ) from exc

    with Image.open(io.BytesIO(raw_bytes)) as img:
        has_alpha = img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info)
        converted = img.convert("RGBA" if has_alpha else "RGB")

        w, h = converted.size
        side = min(w, h)
        left = (w - side) // 2
        top = (h - side) // 2
        cropped = converted.crop((left, top, left + side, top + side))
        resized = cropped.resize((AVATAR_SIZE, AVATAR_SIZE), Image.Resampling.LANCZOS)

        # Tạo ảnh mới không mang theo metadata EXIF
        clean_img = Image.new(resized.mode, resized.size)
        clean_img.paste(resized)

        buf = io.BytesIO()
        clean_img.save(buf, format="WEBP", quality=85)
        return buf.getvalue()


@router.post("/me/avatar")
async def upload_my_avatar(
    request: Request,
    file: UploadFile = File(...),
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    raw_bytes = await file.read(MAX_AVATAR_BYTES + 1)
    webp_bytes = _process_avatar_bytes(raw_bytes)

    user_id = int(auth_user["user_id"])
    client_ip = _get_client_ip(request)
    os.makedirs(AVATAR_UPLOAD_DIR, exist_ok=True)
    server_filename = f"user_{user_id}_{secrets.token_hex(6)}.webp"
    out_path = os.path.join(AVATAR_UPLOAD_DIR, server_filename)
    new_avatar_url = f"{AVATAR_URL_PREFIX}{server_filename}"

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    old_avatar_url = None
    try:
        _ensure_account_schema(conn)
        with open(out_path, "wb") as f:
            f.write(webp_bytes)

        if hasattr(conn, "autocommit"):
            conn.autocommit(False)

        with conn.cursor() as cursor:
            cursor.execute("SELECT `avatar_url` FROM `users` WHERE `id` = %s LIMIT 1", (user_id,))
            u_row = cursor.fetchone()
            if not u_row:
                conn.rollback()
                if os.path.isfile(out_path):
                    os.remove(out_path)
                raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản người dùng")
            old_avatar_url = u_row.get("avatar_url")

            cursor.execute(
                "UPDATE `users` SET `avatar_url` = %s WHERE `id` = %s",
                (new_avatar_url, user_id),
            )
            cursor.execute(
                "UPDATE `employees` SET `avatar` = %s WHERE `user_id` = %s",
                (new_avatar_url, user_id),
            )
            _log_change(cursor, user_id, "avatar_url", old_avatar_url, new_avatar_url, client_ip)

        conn.commit()
        if old_avatar_url and old_avatar_url != new_avatar_url:
            _delete_old_avatar_file(old_avatar_url)

        return {
            "success": True,
            "message": "Cập nhật ảnh đại diện thành công",
            "avatar_url": new_avatar_url,
        }
    except HTTPException:
        if hasattr(conn, "rollback"):
            conn.rollback()
        raise
    except Exception as exc:
        if hasattr(conn, "rollback"):
            conn.rollback()
        if os.path.isfile(out_path):
            try:
                os.remove(out_path)
            except OSError:
                pass
        raise HTTPException(status_code=500, detail=f"Lỗi khi lưu ảnh đại diện: {exc}") from exc
    finally:
        conn.close()


@router.delete("/me/avatar")
def delete_my_avatar(
    request: Request,
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    user_id = int(auth_user["user_id"])
    client_ip = _get_client_ip(request)
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        _ensure_account_schema(conn)
        if hasattr(conn, "autocommit"):
            conn.autocommit(False)

        with conn.cursor() as cursor:
            cursor.execute("SELECT `avatar_url` FROM `users` WHERE `id` = %s LIMIT 1", (user_id,))
            u_row = cursor.fetchone()
            if not u_row:
                conn.rollback()
                raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản người dùng")
            old_avatar_url = u_row.get("avatar_url")

            cursor.execute("UPDATE `users` SET `avatar_url` = NULL WHERE `id` = %s", (user_id,))
            cursor.execute("UPDATE `employees` SET `avatar` = NULL WHERE `user_id` = %s", (user_id,))
            if old_avatar_url:
                _log_change(cursor, user_id, "avatar_url", old_avatar_url, None, client_ip)

        conn.commit()
        _delete_old_avatar_file(old_avatar_url)
        return {
            "success": True,
            "message": "Đã xóa ảnh đại diện",
            "avatar_url": None,
        }
    except HTTPException:
        if hasattr(conn, "rollback"):
            conn.rollback()
        raise
    finally:
        conn.close()


@admin_users_router.post("/{target_user_id}/reset-password")
def admin_reset_user_password(
    target_user_id: int,
    request: Request,
    auth_user: Dict[str, Any] = Depends(require_admin_only),
):
    """
    CHỈ Admin được đặt lại mật khẩu cho tài khoản khác (tạo mật khẩu tạm 10 ký tự, must_change_password=1).
    Không cho tự reset tài khoản của chính mình.
    """
    if int(target_user_id) == int(auth_user["user_id"]):
        raise HTTPException(
            status_code=400,
            detail="Không thể đặt lại mật khẩu của chính mình tại đây. Vui lòng dùng chức năng Đổi mật khẩu.",
        )

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    client_ip = _get_client_ip(request)
    try:
        _ensure_account_schema(conn)
        if hasattr(conn, "autocommit"):
            conn.autocommit(False)

        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT `id`, `username`, `employee_name` FROM `users` WHERE `id` = %s LIMIT 1",
                (int(target_user_id),),
            )
            target = cursor.fetchone()
            if not target:
                conn.rollback()
                raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản cần đặt lại mật khẩu")

            temp_pw = generate_temp_password(TEMP_PASSWORD_LENGTH)
            hashed_pw = hash_password(temp_pw)

            cursor.execute(
                "UPDATE `users` SET `password` = %s, `must_change_password` = 1 WHERE `id` = %s",
                (hashed_pw, int(target_user_id)),
            )
            _log_change(
                cursor,
                int(target_user_id),
                "password_reset",
                None,
                f"đặt lại bởi Admin #{auth_user['user_id']}",
                client_ip,
            )

        conn.commit()
        clear_password_rate_limit(int(target_user_id))
        return {
            "success": True,
            "message": "Đã đặt lại mật khẩu tạm thành công",
            "user_id": int(target_user_id),
            "username": target.get("username") or "",
            "temp_password": temp_pw,
            "must_change_password": True,
        }
    except HTTPException:
        if hasattr(conn, "rollback"):
            conn.rollback()
        raise
    except Exception as exc:
        if hasattr(conn, "rollback"):
            conn.rollback()
        raise HTTPException(status_code=500, detail=f"Lỗi khi đặt lại mật khẩu: {exc}") from exc
    finally:
        conn.close()


class ThemePreferenceSchema(BaseModel):
    preferred_theme: Optional[str] = None


@router.put("/me/theme")
def update_my_theme(
    payload: ThemePreferenceSchema,
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """Lưu theme cá nhân cho tài khoản đang đăng nhập (hoặc null để dùng mặc định công ty)."""
    raw = payload.preferred_theme
    if raw is None or (isinstance(raw, str) and not raw.strip()):
        clean_theme: Optional[str] = None
    else:
        clean_theme = raw.strip()
        if clean_theme not in VALID_THEMES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Theme không hợp lệ. Chỉ chấp nhận: {', '.join(VALID_THEMES)} hoặc null",
            )

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    user_id = int(auth_user["user_id"])
    try:
        _ensure_account_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute(
                "UPDATE `users` SET `preferred_theme` = %s WHERE `id` = %s",
                (clean_theme, user_id),
            )
            conn.commit()
        return {
            "success": True,
            "message": "Đã cập nhật giao diện cá nhân thành công",
            "data": {"preferred_theme": clean_theme},
        }
    finally:
        conn.close()
