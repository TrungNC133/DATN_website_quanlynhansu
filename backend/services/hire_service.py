"""
Service dùng chung tuyển dụng ứng viên (1 transaction duy nhất, độc lập localStorage, không except: pass):
Ứng viên -> Tạo tài khoản (users) -> Tạo nhân sự (employees) -> Tạo hợp đồng thử việc (contracts)
-> Tạo hồ sơ lương (salary_profiles, has_insurance=0) -> Tạo quỹ phép (leave_balances) -> Cập nhật candidates.
"""
import json
import re
import secrets
import string
import unicodedata
from datetime import date, datetime, timedelta
from typing import Any, Dict, Optional

from fastapi import HTTPException

from backend.config.payroll_config import (
    DEFAULT_ANNUAL_LEAVE_DAYS,
    DEFAULT_PROBATION_SALARY,
    HIRE_ALLOWED_CANDIDATE_STATUSES,
    PROBATION_DAYS,
    TEMP_PASSWORD_LENGTH,
)
from backend.routers.users_roles import hash_password


def remove_vietnamese_diacritics(text: str) -> str:
    """Bỏ dấu tiếng Việt, chuyển chữ thường, bỏ khoảng trắng và ký tự đặc biệt."""
    if not text:
        return ""
    replaced = text.replace("đ", "d").replace("Đ", "D")
    normalized = unicodedata.normalize("NFD", replaced)
    without_marks = "".join(ch for ch in normalized if unicodedata.category(ch) != "Mn")
    return re.sub(r"[^a-z0-9]", "", without_marks.lower())


def generate_temp_password(length: int = TEMP_PASSWORD_LENGTH) -> str:
    """Sinh mật khẩu tạm ngẫu nhiên an toàn bằng secrets (đủ chữ hoa, chữ thường, chữ số)."""
    if length < 8:
        length = 8
    alphabet = string.ascii_letters + string.digits
    chars = [
        secrets.choice(string.ascii_uppercase),
        secrets.choice(string.ascii_lowercase),
        secrets.choice(string.digits),
    ]
    chars.extend(secrets.choice(alphabet) for _ in range(length - 3))
    secrets.SystemRandom().shuffle(chars)
    return "".join(chars)


def _parse_start_date(raw: Optional[str]) -> date:
    if not raw or not str(raw).strip():
        return date.today()
    s = str(raw).strip()[:10]
    try:
        return datetime.strptime(s, "%Y-%m-%d").date()
    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail="Ngày bắt đầu thử việc không hợp lệ (định dạng bắt buộc YYYY-MM-DD)",
        ) from exc


def _parse_birth_date(raw: Any) -> Optional[str]:
    if not raw:
        return None
    if isinstance(raw, datetime):
        return raw.strftime("%Y-%m-%d")
    if isinstance(raw, date):
        return raw.strftime("%Y-%m-%d")
    s = str(raw).strip()
    if not s or s in ("0000-00-00", "None", "null"):
        return None
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"):
        try:
            return datetime.strptime(s[:10], fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


def _generate_next_code(cursor, table: str, column: str, prefix: str, pad_width: int = 0) -> str:
    """Sinh mã an toàn dựa trên MAX phần số hiện có + 1 trong cùng transaction (không dùng COUNT(*)+1)."""
    cursor.execute(
        f"SELECT `{column}` FROM `{table}` WHERE `{column}` LIKE %s",
        (f"{prefix}%",),
    )
    rows = cursor.fetchall() or []
    max_num = 0
    for r in rows:
        code_val = str(r.get(column) or "")
        suffix = code_val[len(prefix):]
        if suffix.isdigit():
            num = int(suffix)
            if num > max_num:
                max_num = num
    next_num = max_num + 1
    if pad_width > 0:
        return f"{prefix}{next_num:0{pad_width}d}"
    return f"{prefix}{next_num}"


def _generate_unique_username(cursor, full_name: str, fallback_id: int) -> str:
    base = remove_vietnamese_diacritics(full_name)
    if not base:
        base = f"nv{fallback_id}"

    candidate_username = base
    suffix = 2
    while True:
        cursor.execute(
            "SELECT `id` FROM `users` WHERE `username` = %s LIMIT 1",
            (candidate_username,),
        )
        if not cursor.fetchone():
            return candidate_username
        candidate_username = f"{base}{suffix}"
        suffix += 1


def _fetch_existing_hire_result(cursor, emp_id: int) -> Dict[str, Any]:
    cursor.execute("SELECT * FROM `employees` WHERE `id` = %s LIMIT 1", (emp_id,))
    emp = cursor.fetchone() or {}

    cursor.execute(
        "SELECT `id`, `contract_code`, `start_date`, `end_date`, `salary` FROM `contracts` WHERE `employee_id` = %s ORDER BY `id` ASC LIMIT 1",
        (emp_id,),
    )
    contract = cursor.fetchone() or {}

    username = ""
    uid = emp.get("user_id")
    if uid is not None:
        cursor.execute("SELECT `username` FROM `users` WHERE `id` = %s LIMIT 1", (int(uid),))
        u_row = cursor.fetchone() or {}
        username = u_row.get("username") or ""

    return {
        "already_hired": True,
        "employee_id": int(emp.get("id") or emp_id),
        "employee_code": emp.get("employee_code") or "",
        "contract_id": int(contract["id"]) if contract.get("id") is not None else None,
        "contract_code": contract.get("contract_code") or "",
        "username": username,
        "temp_password": None,
    }


def hire_candidate(
    conn,
    candidate_id: int,
    actor: Dict[str, Any],
    options: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Chuyển ứng viên thành nhân sự thử việc trong 1 transaction duy nhất:
    1. Khóa dòng ứng viên bằng SELECT ... FOR UPDATE.
    2. Idempotent: đã có employee_id -> trả thông tin hiện có với already_hired=True.
    3. Kiểm tra trạng thái hợp lệ (chỉ tuyển từ HIRE_ALLOWED_CANDIDATE_STATUSES).
    4. Kiểm tra họ tên bắt buộc & email không trùng nhân viên khác (email rỗng không khớp nhầm).
    5. Tạo users (username bỏ dấu + đuôi số, role 'Employee' từ bảng roles, mật khẩu ngẫu nhiên 10 ký tự bcrypt, must_change_password=1).
    6. Tạo employees (status='Thử việc', user_id đã gán, gender=NULL, mã an toàn).
    7. Tạo đúng 1 contracts thử việc (end_date = start_date + PROBATION_DAYS, mã an toàn).
    8. Tạo salary_profiles (has_insurance=0).
    9. Tạo leave_balances (12 ngày phép năm, lỗi rollback toàn bộ).
    10. Cập nhật candidates (status='Đã tuyển dụng', employee_id).
    """
    opts = options or {}
    start_date_obj = _parse_start_date(opts.get("start_date"))
    start_date_str = start_date_obj.strftime("%Y-%m-%d")
    end_date_str = (start_date_obj + timedelta(days=PROBATION_DAYS)).strftime("%Y-%m-%d")

    raw_salary = opts.get("probation_salary")
    if raw_salary is None:
        probation_salary = DEFAULT_PROBATION_SALARY
    else:
        try:
            probation_salary = int(raw_salary)
        except (TypeError, ValueError) as exc:
            raise HTTPException(status_code=400, detail="Lương thử việc phải là số nguyên VND") from exc
        if probation_salary < 0:
            raise HTTPException(status_code=400, detail="Lương thử việc không được âm")

    if hasattr(conn, "autocommit"):
        conn.autocommit(False)

    try:
        with conn.cursor() as cursor:
            # 1. Khóa dòng ứng viên
            cursor.execute("SELECT * FROM `candidates` WHERE `id` = %s FOR UPDATE", (candidate_id,))
            cand = cursor.fetchone()
            if not cand:
                conn.rollback()
                raise HTTPException(status_code=404, detail="Không tìm thấy hồ sơ ứng viên")

            # 2. Idempotent check
            existing_emp_id = cand.get("employee_id")
            if existing_emp_id is not None:
                res = _fetch_existing_hire_result(cursor, int(existing_emp_id))
                conn.commit()
                return res

            curr_status = str(cand.get("status") or "").strip()
            if curr_status == "Đã tuyển dụng":
                # Dữ liệu cũ đã tuyển dụng nhưng chưa lưu candidates.employee_id
                conn.rollback()
                raise HTTPException(
                    status_code=409,
                    detail="Ứng viên đã ở trạng thái 'Đã tuyển dụng' nhưng chưa liên kết employee_id",
                )

            # 3. Kiểm tra trạng thái hợp lệ
            if curr_status not in HIRE_ALLOWED_CANDIDATE_STATUSES:
                conn.rollback()
                raise HTTPException(
                    status_code=409,
                    detail=(
                        f"Không thể tuyển dụng ứng viên ở trạng thái '{curr_status}'. "
                        f"Chỉ cho phép tuyển từ: {', '.join(HIRE_ALLOWED_CANDIDATE_STATUSES)}"
                    ),
                )

            # 4. Kiểm tra họ tên bắt buộc & trùng email (chỉ khi email không rỗng)
            full_name = str(cand.get("full_name") or "").strip()
            if not full_name:
                conn.rollback()
                raise HTTPException(status_code=400, detail="Hồ sơ ứng viên thiếu họ tên")

            personal_email = str(cand.get("email") or "").strip()
            if personal_email:
                cursor.execute(
                    "SELECT `id` FROM `employees` WHERE LOWER(`personal_email`) = LOWER(%s) LIMIT 1",
                    (personal_email,),
                )
                if cursor.fetchone():
                    conn.rollback()
                    raise HTTPException(status_code=409, detail="Email đã thuộc nhân viên khác")

            # 5. Xác định phòng ban từ candidates.job_id -> job_postings.department
            department = str(cand.get("department") or "").strip()
            applied_position = str(cand.get("applied_position") or "").strip()
            job_id = cand.get("job_id")
            if job_id is not None:
                cursor.execute(
                    "SELECT `department`, `title` FROM `job_postings` WHERE `id` = %s LIMIT 1",
                    (int(job_id),),
                )
                job_row = cursor.fetchone()
                if job_row:
                    if job_row.get("department"):
                        department = str(job_row["department"]).strip()
                    if not applied_position and job_row.get("title"):
                        applied_position = str(job_row["title"]).strip()
            if not department:
                department = "Developer"
            if not applied_position:
                applied_position = "Nhân viên thử việc"

            clean_dept = department.replace("Phòng", "").strip()
            cursor.execute(
                """
                SELECT `id` FROM `departments`
                WHERE `name` = %s OR `name` LIKE %s
                LIMIT 1
                """,
                (department, f"%{clean_dept}%"),
            )
            dept_row = cursor.fetchone()
            department_id = dept_row.get("id") if dept_row else None

            # 6. Lấy role_id theo TÊN role 'Employee' từ bảng roles (không hard-code 3)
            cursor.execute("SELECT `id` FROM `roles` WHERE `role_name` = 'Employee' LIMIT 1")
            role_row = cursor.fetchone()
            if not role_row or role_row.get("id") is None:
                conn.rollback()
                raise HTTPException(status_code=500, detail="Không tìm thấy nhóm quyền 'Employee' trong bảng roles")
            employee_role_id = int(role_row["id"])

            # 7. Tạo tài khoản users với mật khẩu tạm ngẫu nhiên 10 ký tự + must_change_password = 1
            username = _generate_unique_username(cursor, full_name, candidate_id)
            temp_password = generate_temp_password(TEMP_PASSWORD_LENGTH)
            hashed_pw = hash_password(temp_password)

            cursor.execute(
                """
                INSERT INTO `users` (`employee_name`, `department`, `username`, `password`, `must_change_password`, `role_id`, `hire_date`)
                VALUES (%s, %s, %s, %s, 1, %s, %s)
                """,
                (full_name, department, username, hashed_pw, employee_role_id, start_date_str),
            )
            user_id = int(cursor.lastrowid)

            # 8. Tạo bản ghi nhân viên (employees) gắn user_id, status='Thử việc', gender=NULL
            emp_code = _generate_next_code(cursor, "employees", "employee_code", "68td")
            company_email = f"{username}@hrm.vn"
            phone = str(cand.get("phone") or "").strip()
            address = str(cand.get("address") or "").strip() or None
            birth_date_sql = _parse_birth_date(cand.get("birth_date"))
            raw_skills = cand.get("skills")
            skills_json = (
                json.dumps(raw_skills, ensure_ascii=False)
                if isinstance(raw_skills, list)
                else (str(raw_skills) if raw_skills else "[]")
            )
            experience_years = int(cand.get("experience_years") or 0)

            cursor.execute(
                """
                INSERT INTO `employees`
                (`user_id`, `employee_code`, `full_name`, `personal_email`, `company_email`, `phone`, `address`,
                 `department`, `position`, `gender`, `birth_date`, `hire_date`, `skills`, `experience_years`,
                 `salary`, `work_schedule`, `status`)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, NULL, %s, %s, %s, %s, %s, 'Thứ 2-6: 8:00-17:00', 'Thử việc')
                """,
                (
                    user_id,
                    emp_code,
                    full_name,
                    personal_email or None,
                    company_email,
                    phone or None,
                    address,
                    department,
                    applied_position,
                    birth_date_sql,
                    start_date_str,
                    skills_json,
                    experience_years,
                    probation_salary,
                ),
            )
            emp_id = int(cursor.lastrowid)

            # 9. Tạo đúng 1 hợp đồng thử việc (contracts)
            contract_code = _generate_next_code(
                cursor,
                "contracts",
                "contract_code",
                f"HD-{start_date_obj.year}-PROB",
                pad_width=3,
            )
            cursor.execute(
                """
                INSERT INTO `contracts`
                (`contract_code`, `employee_id`, `department_id`, `contract_type`, `term_type`,
                 `start_date`, `end_date`, `status`, `salary`, `note`)
                VALUES (%s, %s, %s, 'Thử việc', 'Xác định thời hạn', %s, %s, 'Chờ phê duyệt', %s, %s)
                """,
                (
                    contract_code,
                    emp_id,
                    department_id,
                    start_date_str,
                    end_date_str,
                    probation_salary,
                    f"Hợp đồng thử việc tự động khởi tạo khi duyệt hồ sơ ứng viên {full_name}.",
                ),
            )
            contract_id = int(cursor.lastrowid)

            # 10. Tạo hồ sơ lương (salary_profiles, has_insurance = 0 vì đang Thử việc)
            cursor.execute(
                """
                INSERT INTO `salary_profiles`
                (`employee_id`, `base_salary`, `allowance`, `dependents_count`, `has_insurance`)
                VALUES (%s, %s, 0, 0, 0)
                """,
                (emp_id, probation_salary),
            )

            # 11. Tạo số dư nghỉ phép (leave_balances) — KHÔNG dùng except: pass
            cursor.execute(
                """
                INSERT INTO `leave_balances` (`user_id`, `year`, `total_days`, `used_days`)
                VALUES (%s, %s, %s, 0)
                """,
                (user_id, start_date_obj.year, DEFAULT_ANNUAL_LEAVE_DAYS),
            )

            # 12. Cập nhật ứng viên -> 'Đã tuyển dụng' + gắn employee_id
            cursor.execute(
                "UPDATE `candidates` SET `status` = 'Đã tuyển dụng', `employee_id` = %s WHERE `id` = %s",
                (emp_id, candidate_id),
            )

        conn.commit()
        return {
            "already_hired": False,
            "employee_id": emp_id,
            "employee_code": emp_code,
            "contract_id": contract_id,
            "contract_code": contract_code,
            "username": username,
            "temp_password": temp_password,
            "start_date": start_date_str,
            "end_date": end_date_str,
            "probation_salary": probation_salary,
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(
            status_code=500,
            detail=f"Lỗi hệ thống khi tuyển dụng ứng viên (đã hoàn tác toàn bộ): {exc}",
        ) from exc
