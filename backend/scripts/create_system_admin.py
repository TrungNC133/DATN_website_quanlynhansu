"""
Script tạo tài khoản Admin kỹ thuật (không có hồ sơ nhân viên trong bảng employees).
Chạy từ thư mục gốc dự án:
    python backend/scripts/create_system_admin.py
    python backend/scripts/create_system_admin.py --username sysadmin --name "Quản trị hệ thống"

Đặc điểm an toàn:
- Idempotent: nếu username đã tồn tại (không phân biệt hoa/thường) thì bỏ qua, không ghi đè.
- Lấy role_id theo TÊN role 'Admin' từ bảng roles (không hard-code id).
- Sinh mật khẩu tạm ngẫu nhiên 12 ký tự bằng `secrets`, băm bcrypt bằng `hash_password`.
- Đặt `must_change_password = 1`, `department = ""` (giá trị trung tính).
- KHÔNG tạo bản ghi trong employees, leave_balances, salary_profiles hay attendances.
- Chỉ in tên đăng nhập & mật khẩu tạm MỘT lần ra stdout, không ghi mật khẩu vào file/log.
"""
import argparse
import os
import secrets
import string
import sys
from typing import Any, Callable, Dict, Optional

# Đảm bảo import được `backend.*` khi chạy trực tiếp `python backend/scripts/create_system_admin.py`
_PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if _PROJECT_ROOT not in sys.path:
    sys.path.insert(0, _PROJECT_ROOT)

from backend.routers.employees import get_db
from backend.routers.users_roles import hash_password


def generate_secure_temp_password(length: int = 12) -> str:
    """Sinh mật khẩu tạm ngẫu nhiên đủ mạnh (chữ hoa, chữ thường, số, ký tự đặc biệt)."""
    length = max(12, int(length))
    uppers = string.ascii_uppercase
    lowers = string.ascii_lowercase
    digits = string.digits
    specials = "@#$%!&*"
    all_chars = uppers + lowers + digits + specials
    chars = [
        secrets.choice(uppers),
        secrets.choice(lowers),
        secrets.choice(digits),
        secrets.choice(specials),
    ] + [secrets.choice(all_chars) for _ in range(length - 4)]
    secrets.SystemRandom().shuffle(chars)
    return "".join(chars)


def _is_real_mysql_conn(conn) -> bool:
    return (type(conn).__module__ or "").startswith(("MySQLdb", "pymysql"))


def _ensure_must_change_password_column(conn) -> None:
    if not _is_real_mysql_conn(conn):
        return
    with conn.cursor() as cursor:
        cursor.execute(
            """
            SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'must_change_password'
            """
        )
        if int((cursor.fetchone() or {}).get("cnt") or 0) == 0:
            cursor.execute("ALTER TABLE `users` ADD COLUMN `must_change_password` TINYINT(1) NOT NULL DEFAULT 0")
            conn.commit()


def create_system_admin(
    username: str = "sysadmin",
    name: str = "Quản trị hệ thống",
    conn_factory: Callable[[], Any] = get_db,
) -> Dict[str, Any]:
    """
    Tạo đúng 1 dòng trong bảng `users` cho tài khoản Admin kỹ thuật.
    Không tạo `employees`, `leave_balances`, `salary_profiles`, `attendances`.
    """
    clean_username = (username or "").strip()
    clean_name = (name or "Quản trị hệ thống").strip()
    if not clean_username:
        raise ValueError("Tên đăng nhập (username) không được để trống")

    conn = conn_factory()
    if not conn:
        raise RuntimeError("Không thể kết nối cơ sở dữ liệu MySQL qua get_db()")

    try:
        _ensure_must_change_password_column(conn)
        with conn.cursor() as cursor:
            # 1. Kiểm tra username đã tồn tại chưa (không phân biệt hoa/thường)
            cursor.execute(
                "SELECT `id`, `username` FROM `users` WHERE LOWER(`username`) = LOWER(%s) LIMIT 1",
                (clean_username,),
            )
            existing = cursor.fetchone()
            if existing:
                return {
                    "created": False,
                    "user_id": int(existing["id"]),
                    "username": existing.get("username") or clean_username,
                    "message": f"Tài khoản '{clean_username}' đã tồn tại (id={existing['id']}), không ghi đè.",
                }

            # 2. Lấy role_id theo TÊN role 'Admin' từ bảng roles
            cursor.execute(
                "SELECT `id`, `role_name` FROM `roles` WHERE LOWER(TRIM(`role_name`)) = 'admin' LIMIT 1"
            )
            role_row = cursor.fetchone()
            if not role_row or role_row.get("id") is None:
                raise RuntimeError("Không tìm thấy vai trò 'Admin' trong bảng roles")
            admin_role_id = int(role_row["id"])

            # 3. Sinh mật khẩu tạm 12 ký tự và băm bcrypt bằng hàm sẵn có của ứng dụng
            temp_password = generate_secure_temp_password(12)
            hashed_pw = hash_password(temp_password)

            # 4. Tạo đúng 1 dòng trong users (department trống, must_change_password = 1)
            cursor.execute(
                """
                INSERT INTO `users` (`employee_name`, `department`, `username`, `password`, `role_id`, `must_change_password`)
                VALUES (%s, %s, %s, %s, %s, 1)
                """,
                (clean_name, "", clean_username, hashed_pw, admin_role_id),
            )
            conn.commit()
            new_user_id = int(cursor.lastrowid)

            return {
                "created": True,
                "user_id": new_user_id,
                "username": clean_username,
                "employee_name": clean_name,
                "role_id": admin_role_id,
                "must_change_password": 1,
                "temp_password": temp_password,
                "message": f"Đã tạo tài khoản Admin kỹ thuật '{clean_username}' (id={new_user_id}).",
            }
    finally:
        conn.close()


def main(argv: Optional[list] = None) -> int:
    parser = argparse.ArgumentParser(
        description="Tạo tài khoản Admin kỹ thuật (không có hồ sơ nhân viên)."
    )
    parser.add_argument("--username", default="sysadmin", help="Tên đăng nhập (mặc định: sysadmin)")
    parser.add_argument("--name", default="Quản trị hệ thống", help="Tên hiển thị (mặc định: Quản trị hệ thống)")
    args = parser.parse_args(argv)

    result = create_system_admin(username=args.username, name=args.name)
    if not result["created"]:
        print(result["message"])
        return 0

    print("=== TẠO TÀI KHOẢN ADMIN KỸ THUẬT THÀNH CÔNG ===")
    print(f"User ID      : {result['user_id']}")
    print(f"Tên đăng nhập: {result['username']}")
    print(f"Mật khẩu tạm : {result['temp_password']}")
    print("Lưu ý: Mật khẩu tạm chỉ hiển thị MỘT lần và không lưu vào log. Vui lòng đổi mật khẩu sau khi đăng nhập.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
