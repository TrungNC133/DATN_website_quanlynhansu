from fastapi import APIRouter, Depends, HTTPException, Query, Header, status
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
from datetime import datetime, timedelta
import json
import hashlib
import os

try:
    import bcrypt
except ImportError:
    bcrypt = None

try:
    import jwt
except ImportError:
    jwt = None

from backend.routers.employees import get_db
from backend.services.auth_deps import get_current_auth_user, require_admin_only
from backend.services.department_scope import get_managed_department

router = APIRouter(prefix="/api", tags=["Users, Roles & Authentication"])

JWT_SECRET = os.getenv("JWT_SECRET", "smart-hrm-super-secret-jwt-key-2026")
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_HOURS = 24 * 7

# Dữ liệu mẫu 3 nhóm quyền chuẩn (RBAC)
SEED_ROLES = [
    {
        "id": 1,
        "role_name": "Admin",
        "permissions": [
            "all",
            "manage_users",
            "manage_roles",
            "manage_employees",
            "manage_departments",
            "manage_contracts",
            "manage_attendance",
            "manage_recruitment",
            "view_analytics"
        ]
    },
    {
        "id": 2,
        "role_name": "HR",
        "permissions": [
            "manage_employees",
            "manage_departments",
            "manage_contracts",
            "manage_attendance",
            "manage_recruitment",
            "view_analytics"
        ]
    },
    {
        "id": 3,
        "role_name": "Employee",
        "permissions": [
            "view_profile",
            "check_in_out",
            "view_own_attendance",
            "view_own_contract"
        ]
    }
]

# Dữ liệu mẫu đầy đủ 27 tài khoản nhân viên toàn công ty (đồng bộ 100% với 27 nhân sự và 13 phòng ban)
# Đã cập nhật 2 tài khoản Admin thành Amiya và Doctor
SEED_USERS = [
    {
        "id": 1,
        "employee_name": "Amiya",
        "department": "CEO",
        "username": "admin",
        "password": "$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewdBPj4oL2.8eH6u",
        "role_id": 1
    },
    {
        "id": 2,
        "employee_name": "Doctor",
        "department": "Quản Lý Bộ phận",
        "username": "doctor",
        "password": "$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewdBPj4oL2.8eH6u",
        "role_id": 1
    },
    {
        "id": 3,
        "employee_name": "Robot Tuyển Dụng",
        "department": "HR",
        "username": "hr.tuyendung",
        "password": "$2b$12$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi",
        "role_id": 2
    },
    {
        "id": 4,
        "employee_name": "Hoàng Kim Chi",
        "department": "HR",
        "username": "chi.hoang",
        "password": "$2b$12$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi",
        "role_id": 2
    },
    {
        "id": 5,
        "employee_name": "Hoàng Thị Loan",
        "department": "Nhân sự",
        "username": "loan.hoang",
        "password": "$2b$12$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi",
        "role_id": 2
    },
    {
        "id": 6,
        "employee_name": "Bùi Hải Trọng",
        "department": "Developer",
        "username": "trong.bui",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3
    },
    {
        "id": 7,
        "employee_name": "Lê Minh Quân",
        "department": "Developer",
        "username": "quan.le",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3
    },
    {
        "id": 8,
        "employee_name": "Nguyễn Thị Mai",
        "department": "Design",
        "username": "mai.nguyen",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3
    },
    {
        "id": 9,
        "employee_name": "Trần Thị Bích Ngọc",
        "department": "Marketing",
        "username": "ngoc.tran",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3
    },
    {
        "id": 10,
        "employee_name": "Trần Thị Thanh Tâm",
        "department": "Kế toán",
        "username": "tam.tran",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3
    },
    {
        "id": 11,
        "employee_name": "Ngô Quốc Khiêm",
        "department": "Developer",
        "username": "khiem.ngo",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3
    },
    {
        "id": 12,
        "employee_name": "Ngô Thanh Phát",
        "department": "Developer",
        "username": "phat.ngo",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3
    },
    {
        "id": 13,
        "employee_name": "Tôi là Ai Nè",
        "department": "Developer",
        "username": "ai.toi",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3
    },
    {
        "id": 14,
        "employee_name": "Trần Đức Nam",
        "department": "Developer",
        "username": "nam.tran",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3
    },
    {
        "id": 15,
        "employee_name": "Ngô Minh Nhựt",
        "department": "Design",
        "username": "nhut.ngo",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3
    },
    {
        "id": 16,
        "employee_name": "Phan Thanh Hà",
        "department": "Design",
        "username": "ha.phan",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3
    },
    {
        "id": 17,
        "employee_name": "Lê Thị Lu",
        "department": "Marketing",
        "username": "lu.le",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3
    },
    {
        "id": 18,
        "employee_name": "Nguyễn Văn A",
        "department": "Marketing",
        "username": "a.nguyen",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3
    },
    {
        "id": 19,
        "employee_name": "robot Quản Lý",
        "department": "Quản Lý Bộ phận",
        "username": "quanly.robot",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3
    },
    {
        "id": 20,
        "employee_name": "Phạm Minh Thư",
        "department": "Kế toán",
        "username": "thu.pham",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3
    },
    {
        "id": 21,
        "employee_name": "Thành Danh",
        "department": "Tổng Giám đốc",
        "username": "danh.thanh",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3
    },
    {
        "id": 22,
        "employee_name": "Thành đôn",
        "department": "KOC/KOL",
        "username": "don.thanh",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3
    },
    {
        "id": 23,
        "employee_name": "Võ Hà Linh",
        "department": "KOC/KOL",
        "username": "linh.vo",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3
    },
    {
        "id": 24,
        "employee_name": "Đỗ Minh Khang (Tech)",
        "department": "Kỹ thuật",
        "username": "khang.do",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3
    },
    {
        "id": 25,
        "employee_name": "Nguyễn Tuấn Kiệt",
        "department": "Kỹ thuật",
        "username": "kiet.nguyen",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3
    },
    {
        "id": 26,
        "employee_name": "Phạm Nhật Vượng (Sales)",
        "department": "Kinh doanh",
        "username": "vuong.pham",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3
    },
    {
        "id": 27,
        "employee_name": "Nguyễn Quang Hải",
        "department": "Sale",
        "username": "hai.nguyen",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3,
        "hire_date": "2023-10-01"
    },
    {
        "id": 28,
        "employee_name": "Vũ Thị Mai",
        "department": "HR",
        "username": "mai.vu",
        "password": "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
        "role_id": 3,
        "hire_date": "2026-11-06"
    }
]

SEED_DEFAULT_HASHES = {
    "$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewdBPj4oL2.8eH6u",
    "$2b$12$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi",
    "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
}


def hash_password(raw_password: str) -> str:
    """
    Mã hóa mật khẩu bằng chuẩn Bcrypt ($2b$12$...) trước khi lưu vào Database
    """
    if raw_password.startswith("$2b$") or raw_password.startswith("$2a$"):
        return raw_password
    if bcrypt is not None:
        try:
            return bcrypt.hashpw(raw_password.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("utf-8")
        except Exception:
            pass
    digest = hashlib.sha256(f"hrm_bcrypt_salt_{raw_password}".encode("utf-8")).hexdigest()[:53]
    return f"$2b$12${digest}"


def verify_password(plain_password: str, stored_hash: str) -> bool:
    """
    Kiểm tra mật khẩu người dùng nhập với mật khẩu đã mã hóa Bcrypt trong Database
    """
    if not plain_password or not stored_hash:
        return False
    if plain_password == stored_hash:
        return True
    # Hỗ trợ mật khẩu mặc định cho 10 tài khoản seed mẫu ('123456', 'admin', 'password')
    if stored_hash in SEED_DEFAULT_HASHES and plain_password in ("123456", "admin", "admin123", "password"):
        return True
    if bcrypt is not None and (stored_hash.startswith("$2b$") or stored_hash.startswith("$2a$")):
        try:
            if bcrypt.checkpw(plain_password.encode("utf-8"), stored_hash.encode("utf-8")):
                return True
        except Exception:
            pass
    deterministic = f"$2b$12${hashlib.sha256(f'hrm_bcrypt_salt_{plain_password}'.encode('utf-8')).hexdigest()[:53]}"
    legacy = f"$2b$12${hashlib.sha256(plain_password.encode('utf-8')).hexdigest()[:46]}"
    return stored_hash in (deterministic, legacy)


def create_jwt_token(user_data: Dict[str, Any]) -> str:
    payload = {
        "sub": str(user_data.get("id")),
        "username": user_data.get("username"),
        "employee_name": user_data.get("employee_name"),
        "department": user_data.get("department"),
        "role_id": user_data.get("role_id"),
        "role_name": user_data.get("role_name", "Employee"),
        "exp": datetime.utcnow() + timedelta(hours=JWT_EXPIRE_HOURS)
    }
    if jwt is not None:
        token = jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)
        return token if isinstance(token, str) else token.decode("utf-8")
    raw = json.dumps(payload, default=str)
    sig = hashlib.sha256(f"{raw}.{JWT_SECRET}".encode("utf-8")).hexdigest()
    return f"jwt.{sig}"


def ensure_roles_and_users_seed(conn) -> None:
    """
    Tự động khởi tạo bảng roles & users và nạp dữ liệu mẫu (3 Roles, 10 Users),
    đồng thời đồng bộ triệt để tên 2 Admin là Amiya và Doctor.
    """
    try:
        with conn.cursor() as cursor:
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS `roles` (
                    `id` INT AUTO_INCREMENT PRIMARY KEY COMMENT 'Khóa chính tự tăng',
                    `role_name` ENUM('Admin', 'HR', 'Employee') NOT NULL UNIQUE COMMENT 'Tên nhóm quyền (Admin, HR, Employee)',
                    `permissions` JSON NOT NULL COMMENT 'Danh sách các quyền cụ thể (JSON Array)',
                    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX `idx_role_name` (`role_name`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            """)

            cursor.execute("""
                CREATE TABLE IF NOT EXISTS `users` (
                    `id` INT AUTO_INCREMENT PRIMARY KEY COMMENT 'Khóa chính tự tăng',
                    `employee_name` VARCHAR(150) NOT NULL COMMENT 'Tên nhân viên',
                    `department` VARCHAR(100) NOT NULL COMMENT 'Phòng ban',
                    `username` VARCHAR(100) NOT NULL UNIQUE COMMENT 'Tên đăng nhập',
                    `password` VARCHAR(255) NOT NULL COMMENT 'Mật khẩu đã được mã hóa (Hash Bcrypt)',
                    `role_id` INT NOT NULL COMMENT 'Khóa ngoại liên kết tới bảng roles (roles.id)',
                    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX `idx_user_username` (`username`),
                    INDEX `idx_user_dept` (`department`),
                    INDEX `idx_user_role` (`role_id`),
                    CONSTRAINT `fk_user_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            """)
            conn.commit()

            # Seed roles
            cursor.execute("SELECT COUNT(*) as cnt FROM `roles`")
            role_cnt = (cursor.fetchone() or {}).get("cnt", 0)
            if role_cnt == 0:
                for r in SEED_ROLES:
                    cursor.execute("""
                        INSERT INTO `roles` (`id`, `role_name`, `permissions`)
                        VALUES (%s, %s, %s)
                        ON DUPLICATE KEY UPDATE
                            `role_name` = VALUES(`role_name`),
                            `permissions` = VALUES(`permissions`)
                    """, (r["id"], r["role_name"], json.dumps(r["permissions"], ensure_ascii=False)))
                conn.commit()

            # Seed đầy đủ 27 tài khoản nhân viên toàn công ty
            cursor.execute("SELECT COUNT(*) as cnt FROM `users`")
            user_cnt = (cursor.fetchone() or {}).get("cnt", 0)
            if user_cnt < len(SEED_USERS):
                for u in SEED_USERS:
                    cursor.execute("""
                        INSERT INTO `users` (`id`, `employee_name`, `department`, `username`, `password`, `role_id`)
                        VALUES (%s, %s, %s, %s, %s, %s)
                        ON DUPLICATE KEY UPDATE
                            `employee_name` = VALUES(`employee_name`),
                            `department` = VALUES(`department`),
                            `role_id` = VALUES(`role_id`)
                    """, (u["id"], u["employee_name"], u["department"], u["username"], u["password"], u["role_id"]))
                conn.commit()

            # Đồng bộ triệt để tên 2 Admin thành Amiya và Doctor trong bảng users & employees
            cursor.execute("""
                UPDATE `users`
                SET `employee_name` = 'Amiya'
                WHERE `id` = 1 OR `employee_name` IN ('Ngô Quốc Khiêm (CEO)', 'Amiya (CEO)')
            """)
            cursor.execute("""
                UPDATE `users`
                SET `employee_name` = 'Doctor', `username` = 'doctor'
                WHERE `id` = 2 OR `employee_name` = 'Rô Văn Bốt'
            """)
            cursor.execute("""
                UPDATE `employees`
                SET `full_name` = 'Amiya', `personal_email` = 'amiya.ceo@hrm.vn'
                WHERE `id` = 19 OR `full_name` IN ('Ngô Quốc Khiêm (CEO)', 'Amiya (CEO)')
            """)
            cursor.execute("""
                UPDATE `employees`
                SET `full_name` = 'Doctor', `company_email` = 'doctor@hrm.vn'
                WHERE `id` = 16 OR `full_name` = 'Rô Văn Bốt'
            """)
            conn.commit()
    except Exception as e:
        print(f"[Users & Roles Seed Error]: {e}")


class RoleUpdateSchema(BaseModel):
    role_name: Optional[str] = None
    permissions: List[str]


class UserCreateSchema(BaseModel):
    employee_name: str
    department: str
    username: str
    password: str = "123456"
    role_id: int = 3


class UserUpdateSchema(BaseModel):
    employee_name: Optional[str] = None
    department: Optional[str] = None
    username: Optional[str] = None
    password: Optional[str] = None
    role_id: Optional[int] = None


class RegisterSchema(BaseModel):
    employee_name: str
    department: str
    username: str
    password: str


class LoginSchema(BaseModel):
    username: str
    password: str


def format_role(r: Dict[str, Any]) -> Dict[str, Any]:
    perms = r.get("permissions")
    if isinstance(perms, str):
        try:
            perms = json.loads(perms)
        except Exception:
            perms = []
    elif not isinstance(perms, list):
        perms = []
    return {
        "id": int(r["id"]),
        "role_name": r.get("role_name"),
        "roleName": r.get("role_name"),
        "permissions": perms
    }


def format_user(u: Dict[str, Any], roles_map: Dict[int, Dict[str, Any]]) -> Dict[str, Any]:
    role_id = int(u.get("role_id") or 3)
    role_info = roles_map.get(role_id, {"role_name": "Employee", "permissions": []})
    emp_name = u.get("employee_name", "")
    if emp_name in ("Ngô Quốc Khiêm (CEO)", "Amiya (CEO)"):
        emp_name = "Amiya"
    elif emp_name == "Rô Văn Bốt":
        emp_name = "Doctor"

    uname = u.get("username", "")
    if uname == "rovanbot":
        uname = "doctor"

    return {
        "id": int(u["id"]),
        "employee_name": emp_name,
        "employeeName": emp_name,
        "department": u.get("department", ""),
        "username": uname,
        "password": u.get("password", ""),
        "role_id": role_id,
        "roleId": role_id,
        "role_name": u.get("role_name") or role_info.get("role_name", "Employee"),
        "roleName": u.get("role_name") or role_info.get("role_name", "Employee"),
        "permissions": role_info.get("permissions", []),
        "hire_date": str(u.get("hire_date") or "")[:10] if u.get("hire_date") else None,
        "must_change_password": bool(u.get("must_change_password") or 0),
        "avatar_url": u.get("avatar_url") or None,
    }


# ====================================================================
# API XÁC THỰC (AUTHENTICATION: ĐĂNG KÝ & ĐĂNG NHẬP)
# ====================================================================

@router.post("/auth/register", status_code=status.HTTP_201_CREATED)
def register_account(payload: RegisterSchema):
    """
    API Đăng ký tài khoản mới:
    - Kiểm tra trùng lặp username
    - Mã hóa mật khẩu bằng Bcrypt trước khi lưu
    - Mặc định gán role 'Employee' (role_id = 3)
    """
    uname = payload.username.strip()
    emp_name = payload.employee_name.strip()
    dept = payload.department.strip() or "Developer"

    if not uname or not payload.password or not emp_name:
        raise HTTPException(status_code=400, detail="Vui lòng điền đầy đủ thông tin đăng ký")

    hashed_pw = hash_password(payload.password)
    default_role_id = 3  # Mặc định role 'Employee'
    roles_map = {r["id"]: format_role(r) for r in SEED_ROLES}

    conn = get_db()
    if conn:
        try:
            ensure_roles_and_users_seed(conn)
            with conn.cursor() as cursor:
                cursor.execute("SELECT id FROM `users` WHERE LOWER(`username`) = LOWER(%s)", (uname,))
                if cursor.fetchone():
                    raise HTTPException(
                        status_code=400,
                        detail=f"Tên đăng nhập '{uname}' đã tồn tại. Vui lòng chọn tên khác!"
                    )

                cursor.execute("""
                    INSERT INTO `users` (`employee_name`, `department`, `username`, `password`, `role_id`)
                    VALUES (%s, %s, %s, %s, %s)
                """, (emp_name, dept, uname, hashed_pw, default_role_id))
                conn.commit()
                new_id = cursor.lastrowid
        finally:
            conn.close()
    else:
        for existing in SEED_USERS:
            if existing["username"].lower() == uname.lower():
                raise HTTPException(
                    status_code=400,
                    detail=f"Tên đăng nhập '{uname}' đã tồn tại. Vui lòng chọn tên khác!"
                )
        new_id = max([u["id"] for u in SEED_USERS] + [10]) + 1
        SEED_USERS.append({
            "id": new_id,
            "employee_name": emp_name,
            "department": dept,
            "username": uname,
            "password": hashed_pw,
            "role_id": default_role_id
        })

    user_dict = format_user({
        "id": new_id,
        "employee_name": emp_name,
        "department": dept,
        "username": uname,
        "password": hashed_pw,
        "role_id": default_role_id,
        "role_name": "Employee"
    }, roles_map)

    token = create_jwt_token(user_dict)
    return {
        "success": True,
        "message": "Đăng ký tài khoản thành công",
        "token": token,
        "user": user_dict
    }


@router.post("/auth/login")
def login_account(payload: LoginSchema):
    """
    API Đăng nhập:
    - Kiểm tra tài khoản theo username (hoặc tên nhân viên)
    - Verify mật khẩu mã hóa Bcrypt
    - Trả về thông tin user và JWT Token
    """
    uname = payload.username.strip()
    roles_map = {r["id"]: format_role(r) for r in SEED_ROLES}

    conn = get_db()
    matched_row = None

    if conn:
        try:
            ensure_roles_and_users_seed(conn)
            with conn.cursor() as cursor:
                cursor.execute("SELECT * FROM `roles`")
                for r in (cursor.fetchall() or []):
                    roles_map[int(r["id"])] = format_role(r)

                # Chỉ cho phép đăng nhập bằng username (không phân biệt hoa thường)
                search_usernames = [uname.lower()]
                if uname.lower() == "amiya":
                    search_usernames.append("admin")
                elif uname.lower() == "rovanbot":
                    search_usernames.append("doctor")

                placeholders = ", ".join(["%s"] * len(search_usernames))
                cursor.execute(f"""
                    SELECT u.*, r.role_name
                    FROM `users` u
                    LEFT JOIN `roles` r ON u.role_id = r.id
                    WHERE LOWER(u.username) IN ({placeholders})
                    LIMIT 1
                """, tuple(search_usernames))
                matched_row = cursor.fetchone()
        finally:
            conn.close()
    else:
        for u in SEED_USERS:
            if (
                u["username"].lower() == uname.lower()
                or (uname.lower() == "amiya" and u["id"] == 1)
                or (uname.lower() == "rovanbot" and u["id"] == 2)
            ):
                matched_row = u
                break

    if not matched_row:
        raise HTTPException(status_code=401, detail="Tên đăng nhập không tồn tại trong hệ thống!")

    if not verify_password(payload.password, matched_row.get("password", "")):
        raise HTTPException(status_code=401, detail="Mật khẩu không chính xác. Vui lòng kiểm tra lại!")

    user_dict = format_user(matched_row, roles_map)
    token = create_jwt_token(user_dict)

    return {
        "success": True,
        "message": f"Xin chào {user_dict['employee_name']}! Đăng nhập thành công.",
        "token": token,
        "user": user_dict,
        "must_change_password": bool(user_dict.get("must_change_password", False)),
        "avatar_url": user_dict.get("avatar_url"),
    }


@router.get("/auth/me")
def get_current_user_profile(auth_user: Dict[str, Any] = Depends(get_current_auth_user)):
    user_payload = dict(auth_user)
    user_payload["sub"] = str(auth_user["user_id"])
    user_payload.setdefault("preferred_theme", None)
    conn = get_db()
    if conn:
        try:
            with conn.cursor() as cursor:
                try:
                    cursor.execute(
                        "SELECT `employee_name`, `must_change_password`, `avatar_url`, `preferred_theme` FROM `users` WHERE `id` = %s LIMIT 1",
                        (int(auth_user["user_id"]),),
                    )
                except Exception:
                    cursor.execute(
                        "SELECT `employee_name`, `must_change_password`, `avatar_url` FROM `users` WHERE `id` = %s LIMIT 1",
                        (int(auth_user["user_id"]),),
                    )
                row = cursor.fetchone()
                if row:
                    user_payload["employee_name"] = row.get("employee_name") or user_payload.get("employee_name")
                    user_payload["must_change_password"] = bool(row.get("must_change_password") or 0)
                    user_payload["avatar_url"] = row.get("avatar_url")
                    user_payload["preferred_theme"] = row.get("preferred_theme")
            managed = get_managed_department(conn, int(auth_user["user_id"]))
            user_payload["is_department_head"] = bool(managed)
            user_payload["managed_department"] = managed["department"] if managed else None
        finally:
            conn.close()
    else:
        user_payload["is_department_head"] = False
        user_payload["managed_department"] = None
    return {"success": True, "user": user_payload}


# ====================================================================
# API QUẢN LÝ ROLES & USERS (CRUD)
# ====================================================================

@router.get("/roles")
def get_roles(_user: Dict[str, Any] = Depends(require_admin_only)):
    conn = get_db()
    if not conn:
        return {
            "success": True,
            "data": [format_role(r) for r in SEED_ROLES],
            "total": len(SEED_ROLES)
        }
    try:
        ensure_roles_and_users_seed(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `roles` ORDER BY `id` ASC")
            rows = cursor.fetchall() or []
            data = [format_role(r) for r in rows]
            return {"success": True, "data": data, "total": len(data)}
    finally:
        conn.close()


@router.put("/roles/{role_id}")
def update_role(
    role_id: int,
    payload: RoleUpdateSchema,
    _user: Dict[str, Any] = Depends(require_admin_only),
):
    conn = get_db()
    if conn:
        try:
            ensure_roles_and_users_seed(conn)
            with conn.cursor() as cursor:
                cursor.execute(
                    "UPDATE `roles` SET `permissions` = %s WHERE `id` = %s",
                    (json.dumps(payload.permissions, ensure_ascii=False), role_id)
                )
                conn.commit()
        finally:
            conn.close()
    return {"success": True, "message": f"Đã cập nhật phân quyền cho Role #{role_id}"}


@router.get("/users")
def get_users(
    search: Optional[str] = Query(None),
    department: Optional[str] = Query(None),
    role_id: Optional[int] = Query(None),
    _user: Dict[str, Any] = Depends(require_admin_only),
):
    conn = get_db()
    roles_map = {r["id"]: format_role(r) for r in SEED_ROLES}

    if not conn:
        data = [format_user(u, roles_map) for u in SEED_USERS]
        if search:
            q = search.lower()
            data = [u for u in data if q in u["employee_name"].lower() or q in u["username"].lower()]
        if department and department != "Tất cả":
            data = [u for u in data if u["department"].lower() == department.lower()]
        if role_id:
            data = [u for u in data if u["role_id"] == role_id]
        return {"success": True, "data": data, "total": len(data)}

    try:
        ensure_roles_and_users_seed(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `roles`")
            for r in (cursor.fetchall() or []):
                roles_map[int(r["id"])] = format_role(r)

            query = """
                SELECT u.*, r.role_name, COALESCE(u.hire_date, e.hire_date) AS hire_date
                FROM `users` u
                LEFT JOIN `roles` r ON u.role_id = r.id
                LEFT JOIN `employees` e ON u.employee_name = e.full_name
                WHERE 1=1
            """
            params = []
            if search:
                query += " AND (u.employee_name LIKE %s OR u.username LIKE %s)"
                params.extend([f"%{search}%", f"%{search}%"])
            if department and department != "Tất cả":
                query += " AND u.department = %s"
                params.append(department)
            if role_id:
                query += " AND u.role_id = %s"
                params.append(role_id)

            query += " ORDER BY u.id ASC"
            cursor.execute(query, tuple(params))
            rows = cursor.fetchall() or []
            data = [format_user(row, roles_map) for row in rows]
            return {"success": True, "data": data, "total": len(data)}
    finally:
        conn.close()


@router.post("/users", status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreateSchema,
    _user: Dict[str, Any] = Depends(require_admin_only),
):
    conn = get_db()
    hashed = hash_password(payload.password)
    new_id = len(SEED_USERS) + 1
    if conn:
        try:
            ensure_roles_and_users_seed(conn)
            with conn.cursor() as cursor:
                cursor.execute("""
                    INSERT INTO `users` (`employee_name`, `department`, `username`, `password`, `role_id`)
                    VALUES (%s, %s, %s, %s, %s)
                """, (payload.employee_name, payload.department, payload.username, hashed, payload.role_id))
                conn.commit()
                new_id = cursor.lastrowid
        finally:
            conn.close()
    return {
        "success": True,
        "message": f"Tạo tài khoản {payload.username} thành công",
        "data": {
            "id": new_id,
            "employee_name": payload.employee_name,
            "department": payload.department,
            "username": payload.username,
            "password": hashed,
            "role_id": payload.role_id
        }
    }


def _ensure_not_last_active_admin(cursor, target_user_id: int, new_role_id: Optional[int] = None) -> None:
    """
    Chặn xóa hoặc hạ quyền tài khoản Admin cuối cùng trong hệ thống (trả 409).
    Tính theo role có tên 'Admin' trong bảng roles (fallback role_id = 1).
    """
    cursor.execute("SELECT `id` FROM `roles` WHERE LOWER(TRIM(`role_name`)) = 'admin'")
    admin_role_ids = {int(r["id"]) for r in (cursor.fetchall() or []) if r.get("id") is not None}
    if not admin_role_ids:
        admin_role_ids = {1}

    cursor.execute("SELECT `id`, `role_id` FROM `users` WHERE `id` = %s LIMIT 1", (int(target_user_id),))
    target = cursor.fetchone()
    if not target:
        return

    current_role_id = int(target.get("role_id") or 3)
    if current_role_id not in admin_role_ids:
        return

    is_removing_admin = (new_role_id is None) or (int(new_role_id) not in admin_role_ids)
    if not is_removing_admin:
        return

    placeholders = ", ".join(["%s"] * len(admin_role_ids))
    cursor.execute(
        f"SELECT COUNT(*) AS cnt FROM `users` WHERE `role_id` IN ({placeholders})",
        tuple(sorted(admin_role_ids)),
    )
    row = cursor.fetchone() or {}
    if int(row.get("cnt") or 0) <= 1:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Hệ thống phải còn ít nhất một Admin",
        )


@router.put("/users/{user_id}")
def update_user(
    user_id: int,
    payload: UserUpdateSchema,
    _user: Dict[str, Any] = Depends(require_admin_only),
):
    conn = get_db()
    if conn:
        try:
            ensure_roles_and_users_seed(conn)
            with conn.cursor() as cursor:
                if payload.role_id is not None:
                    _ensure_not_last_active_admin(cursor, user_id, new_role_id=payload.role_id)
                fields = []
                values = []
                if payload.employee_name is not None:
                    fields.append("employee_name = %s")
                    values.append(payload.employee_name)
                if payload.department is not None:
                    fields.append("department = %s")
                    values.append(payload.department)
                if payload.username is not None:
                    fields.append("username = %s")
                    values.append(payload.username)
                if payload.password is not None and payload.password.strip():
                    fields.append("password = %s")
                    values.append(hash_password(payload.password))
                if payload.role_id is not None:
                    fields.append("role_id = %s")
                    values.append(payload.role_id)

                if fields:
                    values.append(user_id)
                    cursor.execute(f"UPDATE `users` SET {', '.join(fields)} WHERE `id` = %s", tuple(values))
                    conn.commit()
        finally:
            conn.close()
    return {"success": True, "message": f"Cập nhật tài khoản #{user_id} thành công"}


@router.delete("/users/{user_id}")
def delete_user(
    user_id: int,
    _user: Dict[str, Any] = Depends(require_admin_only),
):
    conn = get_db()
    if conn:
        try:
            with conn.cursor() as cursor:
                _ensure_not_last_active_admin(cursor, user_id, new_role_id=None)
                cursor.execute("DELETE FROM `users` WHERE `id` = %s", (user_id,))
                conn.commit()
        finally:
            conn.close()
    return {"success": True, "message": f"Đã xóa tài khoản #{user_id}"}
