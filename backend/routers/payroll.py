import calendar
import json
import logging
from decimal import Decimal
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel, Field

try:
    import jwt
except ImportError:
    jwt = None

from backend.config.payroll_config import (
    DEPENDENT_DEDUCTION,
    DISCIPLINE_FORMS,
    EMPLOYEE_INSURANCE_RATE,
    INSURANCE_SALARY_CAP,
    KPI_BONUS_TAXABLE,
    KPI_GRADE_FACTORS,
    MAX_REWARD_AMOUNT,
    OT_MAX_HOURS_PER_DAY,
    OT_MAX_PAST_DAYS,
    OT_MONTHLY_WARNING_HOURS,
    OT_RATE_BY_TYPE,
    OT_ROUNDING_STEP_HOURS,
    PERSONAL_DEDUCTION,
    RECORD_TYPE_REWARD,
    REWARD_FORM_CASH,
    REWARD_FORMS,
    STANDARD_HOURS_PER_DAY,
    STANDARD_WORK_DAYS,
)
from backend.routers.employees import get_db
from backend.services.notification_service import notify
from backend.services.auth_deps import (
    JWT_ALGORITHM,
    JWT_SECRET,
    get_current_auth_user,
    require_admin_only,
    require_admin_or_hr,
)
from backend.services.payroll_service import (
    calculate_kpi_for_period,
    calculate_payroll_item,
    count_work_days_from_attendances,
    summarize_overtime_for_period,
    summarize_rewards_for_period,
)
from backend.services.performance_service import ensure_performance_schema

router = APIRouter(prefix="/api/payroll", tags=["Payroll"])

_SCHEMA_INITIALIZED = False


# ====================================================================
# XÁC THỰC JWT & PHÂN QUYỀN (RBAC) — dùng chung từ backend/services/auth_deps.py
# ====================================================================


# ====================================================================
# PYDANTIC SCHEMAS
# ====================================================================

class SalaryProfileUpdateSchema(BaseModel):
    base_salary: int = Field(..., ge=0)
    allowance: int = Field(0, ge=0)
    kpi_bonus_base: int = Field(0, ge=0, le=MAX_REWARD_AMOUNT)
    dependents_count: int = Field(0, ge=0)
    has_insurance: bool = True


class PayrollPeriodCreateSchema(BaseModel):
    month: int = Field(..., ge=1, le=12)
    year: int = Field(..., ge=2020, le=2100)


class PayrollRecordUpdateSchema(BaseModel):
    bonus: int = Field(0, ge=0)
    deduction: int = Field(0, ge=0)
    note: Optional[str] = None


# ====================================================================
# DB HELPERS & AUTO-ENSURE SCHEMA
# ====================================================================

def _ensure_payroll_schema(conn) -> None:
    global _SCHEMA_INITIALIZED
    if _SCHEMA_INITIALIZED:
        return
    with conn.cursor() as cursor:
        cursor.execute("SHOW COLUMNS FROM `employees` LIKE 'user_id'")
        if not cursor.fetchone():
            cursor.execute(
                "ALTER TABLE `employees` ADD COLUMN `user_id` INT NULL UNIQUE COMMENT 'Liên kết 1-1 tới users.id'"
            )
        cursor.execute(
            """
            UPDATE `employees` e
            INNER JOIN `users` u ON e.`full_name` = u.`employee_name`
            SET e.`user_id` = u.`id`
            WHERE e.`user_id` IS NULL
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS `salary_profiles` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `employee_id` INT NOT NULL UNIQUE,
                `base_salary` BIGINT NOT NULL DEFAULT 0,
                `allowance` BIGINT NOT NULL DEFAULT 0,
                `kpi_bonus_base` BIGINT NOT NULL DEFAULT 0,
                `dependents_count` INT NOT NULL DEFAULT 0,
                `has_insurance` TINYINT(1) NOT NULL DEFAULT 1,
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                CONSTRAINT `fk_salary_profile_emp` FOREIGN KEY (`employee_id`) REFERENCES `employees` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            """
        )
        cursor.execute("SHOW COLUMNS FROM `salary_profiles` LIKE 'kpi_bonus_base'")
        if not cursor.fetchone():
            cursor.execute(
                "ALTER TABLE `salary_profiles` ADD COLUMN `kpi_bonus_base` BIGINT NOT NULL DEFAULT 0 AFTER `allowance`"
            )
        cursor.execute(
            """
            INSERT INTO `salary_profiles` (`employee_id`, `base_salary`, `allowance`, `dependents_count`, `has_insurance`)
            SELECT
                e.`id`,
                CAST(ROUND(COALESCE(e.`salary`, 0)) AS SIGNED),
                0,
                0,
                CASE WHEN e.`status` = 'Thử việc' THEN 0 ELSE 1 END
            FROM `employees` e
            ON DUPLICATE KEY UPDATE
                `employee_id` = VALUES(`employee_id`)
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS `payroll_periods` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `month` INT NOT NULL,
                `year` INT NOT NULL,
                `status` ENUM('Nháp', 'Đã chốt') NOT NULL DEFAULT 'Nháp',
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY `uq_payroll_period_month_year` (`month`, `year`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            """
        )
        cursor.execute(
            f"""
            CREATE TABLE IF NOT EXISTS `payroll_records` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `period_id` INT NOT NULL,
                `employee_id` INT NOT NULL,
                `work_days` INT NOT NULL DEFAULT 0,
                `standard_days` INT NOT NULL DEFAULT {STANDARD_WORK_DAYS},
                `base_salary` BIGINT NOT NULL DEFAULT 0,
                `base_pay` BIGINT NOT NULL DEFAULT 0,
                `allowance` BIGINT NOT NULL DEFAULT 0,
                `bonus` BIGINT NOT NULL DEFAULT 0,
                `deduction` BIGINT NOT NULL DEFAULT 0,
                `gross` BIGINT NOT NULL DEFAULT 0,
                `insurance` BIGINT NOT NULL DEFAULT 0,
                `taxable_income` BIGINT NOT NULL DEFAULT 0,
                `tax` BIGINT NOT NULL DEFAULT 0,
                `net_pay` BIGINT NOT NULL DEFAULT 0,
                `note` TEXT NULL,
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY `uq_payroll_period_employee` (`period_id`, `employee_id`),
                CONSTRAINT `fk_payroll_rec_period` FOREIGN KEY (`period_id`) REFERENCES `payroll_periods` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
                CONSTRAINT `fk_payroll_rec_emp` FOREIGN KEY (`employee_id`) REFERENCES `employees` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            """
        )
        cursor.execute("SHOW COLUMNS FROM `payroll_records` LIKE 'base_salary'")
        if not cursor.fetchone():
            cursor.execute(
                "ALTER TABLE `payroll_records` ADD COLUMN `base_salary` BIGINT NOT NULL DEFAULT 0 AFTER `standard_days`"
            )
        for col_name, col_ddl in [
            ("ot_hours", "DECIMAL(5, 1) NOT NULL DEFAULT 0.0 AFTER `allowance`"),
            ("ot_pay", "BIGINT NOT NULL DEFAULT 0 AFTER `ot_hours`"),
            ("ot_exempt", "BIGINT NOT NULL DEFAULT 0 AFTER `ot_pay`"),
            ("ot_detail", "JSON NULL AFTER `ot_exempt`"),
            ("reward_pay", "BIGINT NOT NULL DEFAULT 0 AFTER `bonus`"),
            ("reward_pay_nontaxable", "BIGINT NOT NULL DEFAULT 0 AFTER `reward_pay`"),
            ("reward_detail", "JSON NULL AFTER `reward_pay_nontaxable`"),
            ("kpi_pay", "BIGINT NOT NULL DEFAULT 0 AFTER `reward_detail`"),
            ("kpi_detail", "JSON NULL AFTER `kpi_pay`"),
        ]:
            cursor.execute(f"SHOW COLUMNS FROM `payroll_records` LIKE '{col_name}'")
            if not cursor.fetchone():
                cursor.execute(f"ALTER TABLE `payroll_records` ADD COLUMN `{col_name}` {col_ddl}")

        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS `holidays` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `date` DATE NOT NULL UNIQUE,
                `name` VARCHAR(150) NOT NULL,
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX `idx_holiday_date` (`date`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS `overtime_requests` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `employee_id` INT NOT NULL,
                `work_date` DATE NOT NULL,
                `requested_hours` DECIMAL(4, 1) NOT NULL,
                `approved_hours` DECIMAL(4, 1) NULL,
                `ot_type` ENUM('Ngày thường', 'Ngày nghỉ hằng tuần', 'Ngày lễ') NOT NULL DEFAULT 'Ngày thường',
                `reason` TEXT NULL,
                `status` ENUM('Pending', 'Approved', 'Rejected', 'Cancelled') NOT NULL DEFAULT 'Pending',
                `reviewed_by` INT NULL,
                `reviewed_at` DATETIME NULL,
                `review_note` TEXT NULL,
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX `idx_ot_emp_date` (`employee_id`, `work_date`),
                INDEX `idx_ot_status` (`status`),
                INDEX `idx_ot_work_date` (`work_date`),
                CONSTRAINT `fk_ot_req_emp` FOREIGN KEY (`employee_id`) REFERENCES `employees` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
                CONSTRAINT `fk_ot_req_reviewer` FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS `reward_discipline_records` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `employee_id` INT NOT NULL,
                `record_type` ENUM('Khen thưởng', 'Kỷ luật') NOT NULL,
                `form` VARCHAR(100) NOT NULL,
                `title` VARCHAR(200) NOT NULL,
                `reason` TEXT NULL,
                `decision_no` VARCHAR(100) NULL,
                `record_date` DATE NOT NULL,
                `effective_month` INT NULL,
                `effective_year` INT NULL,
                `amount` BIGINT NOT NULL DEFAULT 0,
                `is_taxable` TINYINT(1) NOT NULL DEFAULT 1,
                `status` ENUM('Pending', 'Approved', 'Rejected', 'Cancelled') NOT NULL DEFAULT 'Pending',
                `created_by` INT NULL,
                `reviewed_by` INT NULL,
                `reviewed_at` DATETIME NULL,
                `review_note` TEXT NULL,
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX `idx_rd_emp_period` (`employee_id`, `effective_year`, `effective_month`),
                INDEX `idx_rd_type_status` (`record_type`, `status`),
                INDEX `idx_rd_record_date` (`record_date`),
                CONSTRAINT `fk_rd_emp` FOREIGN KEY (`employee_id`) REFERENCES `employees` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
                CONSTRAINT `fk_rd_creator` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
                CONSTRAINT `fk_rd_reviewer` FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            """
        )
    conn.commit()
    _SCHEMA_INITIALIZED = True


def _require_db():
    conn = get_db()
    if not conn:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Không thể kết nối cơ sở dữ liệu MySQL",
        )
    try:
        _ensure_payroll_schema(conn)
    except Exception as exc:
        conn.close()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Lỗi khởi tạo cấu trúc bảng lương: {exc}",
        ) from exc
    return conn


def _ensure_salary_profile_for_employee(cursor, emp_row: Dict[str, Any]) -> Dict[str, Any]:
    emp_id = int(emp_row["id"])
    cursor.execute("SELECT * FROM `salary_profiles` WHERE `employee_id` = %s", (emp_id,))
    prof = cursor.fetchone()
    if prof:
        return prof

    default_base = int(round(emp_row.get("salary") or 0))
    default_ins = 0 if emp_row.get("status") == "Thử việc" else 1
    cursor.execute(
        """
        INSERT INTO `salary_profiles` (`employee_id`, `base_salary`, `allowance`, `dependents_count`, `has_insurance`)
        VALUES (%s, %s, 0, 0, %s)
        """,
        (emp_id, max(0, default_base), default_ins),
    )
    cursor.execute("SELECT * FROM `salary_profiles` WHERE `employee_id` = %s", (emp_id,))
    return cursor.fetchone()


def _resolve_user_id_for_employee(cursor, emp_row: Dict[str, Any]) -> Optional[int]:
    if emp_row.get("user_id") is not None:
        return int(emp_row["user_id"])

    full_name = (emp_row.get("full_name") or "").strip()
    if not full_name:
        return None
    cursor.execute(
        "SELECT `id` FROM `users` WHERE `employee_name` = %s LIMIT 1",
        (full_name,),
    )
    u_row = cursor.fetchone()
    if u_row and u_row.get("id") is not None:
        uid = int(u_row["id"])
        try:
            cursor.execute(
                "UPDATE `employees` SET `user_id` = %s WHERE `id` = %s AND `user_id` IS NULL",
                (uid, int(emp_row["id"])),
            )
        except Exception:
            pass
        return uid
    return None


def _resolve_employee_id_for_auth_user(cursor, auth_user: Dict[str, Any]) -> Optional[int]:
    uid = int(auth_user["user_id"])
    cursor.execute("SELECT `id` FROM `employees` WHERE `user_id` = %s LIMIT 1", (uid,))
    row = cursor.fetchone()
    if row:
        return int(row["id"])

    cursor.execute("SELECT `employee_name` FROM `users` WHERE `id` = %s LIMIT 1", (uid,))
    u_row = cursor.fetchone()
    emp_name = (u_row.get("employee_name") if u_row else None) or auth_user.get("employee_name") or ""
    if emp_name:
        cursor.execute("SELECT `id` FROM `employees` WHERE `full_name` = %s LIMIT 1", (emp_name,))
        e_row = cursor.fetchone()
        if e_row:
            return int(e_row["id"])
    return None


def _format_record_row(row: Dict[str, Any]) -> Dict[str, Any]:
    work_days = int(row.get("work_days") or 0)
    base_pay = int(row.get("base_pay") or 0)
    snap_base = int(row.get("base_salary") or 0)
    prof_base = int(row.get("profile_base_salary") or 0)
    # Luôn giữ nguyên snapshot base_salary đã lưu trong payroll_records (chỉ fallback nếu dữ liệu cũ chưa lưu cột base_salary nhưng đã có base_pay > 0)
    effective_base_salary = snap_base if (snap_base > 0 or base_pay == 0) else prof_base

    raw_ot_detail = row.get("ot_detail")
    if isinstance(raw_ot_detail, str):
        try:
            ot_detail = json.loads(raw_ot_detail) or []
        except Exception:
            ot_detail = []
    elif isinstance(raw_ot_detail, list):
        ot_detail = raw_ot_detail
    else:
        ot_detail = []

    raw_reward_detail = row.get("reward_detail")
    if isinstance(raw_reward_detail, str):
        try:
            reward_detail = json.loads(raw_reward_detail) or []
        except Exception:
            reward_detail = []
    elif isinstance(raw_reward_detail, list):
        reward_detail = raw_reward_detail
    else:
        reward_detail = []

    raw_kpi_detail = row.get("kpi_detail")
    if isinstance(raw_kpi_detail, str):
        try:
            kpi_detail = json.loads(raw_kpi_detail) or []
        except Exception:
            kpi_detail = []
    elif isinstance(raw_kpi_detail, list):
        kpi_detail = raw_kpi_detail
    else:
        kpi_detail = []

    employee_status = str(row.get("employee_status") or "").strip()
    has_insurance = bool(row.get("has_insurance")) if row.get("has_insurance") is not None else True

    warnings: List[str] = []
    if employee_status == "Đã nghỉ việc":
        warnings.append("Nhân viên đã nghỉ việc")
    if employee_status == "Đang làm việc" and not has_insurance:
        warnings.append("Chưa đóng bảo hiểm, hãy kiểm tra hồ sơ lương")
    if work_days == 0:
        warnings.append("Chưa có chấm công")
    if effective_base_salary <= 0:
        warnings.append("Chưa có lương cơ bản")
    if any(isinstance(d, dict) and d.get("warning") == "Thiếu chấm công" for d in ot_detail):
        warnings.append("Thiếu chấm công")
    total_approved_ot = sum(
        (Decimal(str(d.get("approved_hours") or 0)) for d in ot_detail if isinstance(d, dict)),
        Decimal("0"),
    )
    if total_approved_ot > OT_MONTHLY_WARNING_HOURS:
        warnings.append(f"Vượt {int(OT_MONTHLY_WARNING_HOURS)} giờ")

    return {
        "id": int(row["id"]),
        "period_id": int(row["period_id"]),
        "month": int(row["month"]) if row.get("month") is not None else None,
        "year": int(row["year"]) if row.get("year") is not None else None,
        "period_status": row.get("period_status"),
        "employee_id": int(row["employee_id"]),
        "employee_code": row.get("employee_code") or "",
        "full_name": row.get("full_name") or "",
        "department": row.get("department") or "",
        "position": row.get("position") or "",
        "employee_status": row.get("employee_status") or "",
        "base_salary": effective_base_salary,
        "dependents_count": int(row.get("dependents_count") or 0),
        "has_insurance": bool(row.get("has_insurance")) if row.get("has_insurance") is not None else True,
        "work_days": work_days,
        "standard_days": int(row.get("standard_days") or STANDARD_WORK_DAYS),
        "base_pay": base_pay,
        "allowance": int(row.get("allowance") or 0),
        "ot_hours": float(Decimal(str(row.get("ot_hours") or 0))),
        "ot_pay": int(row.get("ot_pay") or 0),
        "ot_exempt": int(row.get("ot_exempt") or 0),
        "ot_detail": ot_detail,
        "bonus": int(row.get("bonus") or 0),
        "reward_pay": int(row.get("reward_pay") or 0),
        "reward_pay_nontaxable": int(row.get("reward_pay_nontaxable") or 0),
        "reward_detail": reward_detail,
        "kpi_pay": int(row.get("kpi_pay") or 0),
        "kpi_detail": kpi_detail,
        "deduction": int(row.get("deduction") or 0),
        "gross": int(row.get("gross") or 0),
        "insurance": int(row.get("insurance") or 0),
        "taxable_income": int(row.get("taxable_income") or 0),
        "tax": int(row.get("tax") or 0),
        "net_pay": int(row.get("net_pay") or 0),
        "note": row.get("note") or "",
        "warnings": warnings,
    }


# ====================================================================
# ENDPOINTS
# ====================================================================

@router.get("/config")
def get_payroll_config_info(_user: Dict[str, Any] = Depends(get_current_auth_user)):
    return {
        "success": True,
        "data": {
            "standard_work_days": STANDARD_WORK_DAYS,
            "standard_hours_per_day": STANDARD_HOURS_PER_DAY,
            "employee_insurance_rate_percent": str(EMPLOYEE_INSURANCE_RATE * 100),
            "insurance_salary_cap": INSURANCE_SALARY_CAP,
            "personal_deduction": PERSONAL_DEDUCTION,
            "dependent_deduction": DEPENDENT_DEDUCTION,
            "ot_rates": {k: float(v) for k, v in OT_RATE_BY_TYPE.items()},
            "ot_max_hours_per_day": {k: float(v) for k, v in OT_MAX_HOURS_PER_DAY.items()},
            "ot_monthly_warning_hours": float(OT_MONTHLY_WARNING_HOURS),
            "ot_rounding_step_hours": float(OT_ROUNDING_STEP_HOURS),
            "ot_max_past_days": OT_MAX_PAST_DAYS,
            "reward_forms": list(REWARD_FORMS),
            "discipline_forms": list(DISCIPLINE_FORMS),
            "max_reward_amount": MAX_REWARD_AMOUNT,
            "kpi_grade_factors": {k: float(v) for k, v in KPI_GRADE_FACTORS.items()},
            "kpi_bonus_taxable": KPI_BONUS_TAXABLE,
        },
    }


@router.get("/profiles")
def list_salary_profiles(_user: Dict[str, Any] = Depends(require_admin_or_hr)):
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT e.id AS employee_id,
                       e.employee_code,
                       e.full_name,
                       e.department,
                       e.position,
                       e.status AS employee_status,
                       COALESCE(sp.base_salary, CAST(ROUND(COALESCE(e.salary, 0)) AS SIGNED)) AS base_salary,
                       COALESCE(sp.allowance, 0) AS allowance,
                       COALESCE(sp.kpi_bonus_base, 0) AS kpi_bonus_base,
                       COALESCE(sp.dependents_count, 0) AS dependents_count,
                       COALESCE(sp.has_insurance, CASE WHEN e.status = 'Thử việc' THEN 0 ELSE 1 END) AS has_insurance
                FROM `employees` e
                LEFT JOIN `salary_profiles` sp ON sp.employee_id = e.id
                WHERE e.status != 'Đã nghỉ việc'
                ORDER BY e.department ASC, e.full_name ASC
                """
            )
            rows = cursor.fetchall() or []
            return {
                "success": True,
                "data": [
                    {
                        "employee_id": int(r["employee_id"]),
                        "employee_code": r.get("employee_code") or "",
                        "full_name": r.get("full_name") or "",
                        "department": r.get("department") or "",
                        "position": r.get("position") or "",
                        "employee_status": r.get("employee_status") or "",
                        "base_salary": int(r["base_salary"] or 0),
                        "allowance": int(r["allowance"] or 0),
                        "kpi_bonus_base": int(r.get("kpi_bonus_base") or 0),
                        "dependents_count": int(r["dependents_count"] or 0),
                        "has_insurance": bool(r["has_insurance"]),
                    }
                    for r in rows
                ],
            }
    finally:
        conn.close()


@router.get("/profiles/{employee_id}")
def get_salary_profile(
    employee_id: int,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `employees` WHERE `id` = %s", (employee_id,))
            emp = cursor.fetchone()
            if not emp:
                raise HTTPException(status_code=404, detail="Không tìm thấy nhân viên")

            prof = _ensure_salary_profile_for_employee(cursor, emp)
            conn.commit()
            return {
                "success": True,
                "data": {
                    "employee_id": int(emp["id"]),
                    "employee_code": emp.get("employee_code") or "",
                    "full_name": emp.get("full_name") or "",
                    "department": emp.get("department") or "",
                    "position": emp.get("position") or "",
                    "employee_status": emp.get("status") or "",
                    "base_salary": int(prof["base_salary"]),
                    "allowance": int(prof["allowance"]),
                    "kpi_bonus_base": int(prof.get("kpi_bonus_base") or 0),
                    "dependents_count": int(prof["dependents_count"]),
                    "has_insurance": bool(prof["has_insurance"]),
                },
            }
    finally:
        conn.close()


@router.put("/profiles/{employee_id}")
def update_salary_profile(
    employee_id: int,
    payload: SalaryProfileUpdateSchema,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT `id` FROM `employees` WHERE `id` = %s", (employee_id,))
            if not cursor.fetchone():
                raise HTTPException(status_code=404, detail="Không tìm thấy nhân viên")

            cursor.execute(
                """
                INSERT INTO `salary_profiles` (`employee_id`, `base_salary`, `allowance`, `kpi_bonus_base`, `dependents_count`, `has_insurance`)
                VALUES (%s, %s, %s, %s, %s, %s)
                ON DUPLICATE KEY UPDATE
                    `base_salary` = VALUES(`base_salary`),
                    `allowance` = VALUES(`allowance`),
                    `kpi_bonus_base` = VALUES(`kpi_bonus_base`),
                    `dependents_count` = VALUES(`dependents_count`),
                    `has_insurance` = VALUES(`has_insurance`)
                """,
                (
                    employee_id,
                    int(payload.base_salary),
                    int(payload.allowance),
                    int(payload.kpi_bonus_base),
                    int(payload.dependents_count),
                    1 if payload.has_insurance else 0,
                ),
            )
            cursor.execute(
                "UPDATE `employees` SET `salary` = %s WHERE `id` = %s",
                (int(payload.base_salary), employee_id),
            )
            conn.commit()

            return {
                "success": True,
                "message": "Đã cập nhật hồ sơ lương thành công",
                "data": {
                    "employee_id": employee_id,
                    "base_salary": int(payload.base_salary),
                    "allowance": int(payload.allowance),
                    "kpi_bonus_base": int(payload.kpi_bonus_base),
                    "dependents_count": int(payload.dependents_count),
                    "has_insurance": bool(payload.has_insurance),
                },
            }
    finally:
        conn.close()


@router.get("/periods")
def list_payroll_periods(_user: Dict[str, Any] = Depends(require_admin_or_hr)):
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT p.*,
                       COUNT(r.id) AS employee_count,
                       COALESCE(SUM(r.net_pay), 0) AS total_net_pay
                FROM `payroll_periods` p
                LEFT JOIN `payroll_records` r ON r.period_id = p.id
                GROUP BY p.id
                ORDER BY p.year DESC, p.month DESC
                """
            )
            rows = cursor.fetchall() or []
            data = [
                {
                    "id": int(r["id"]),
                    "month": int(r["month"]),
                    "year": int(r["year"]),
                    "status": r["status"],
                    "employee_count": int(r.get("employee_count") or 0),
                    "total_net_pay": int(r.get("total_net_pay") or 0),
                    "created_at": str(r.get("created_at") or ""),
                    "updated_at": str(r.get("updated_at") or ""),
                }
                for r in rows
            ]
            return {"success": True, "data": data}
    finally:
        conn.close()


@router.post("/periods", status_code=status.HTTP_201_CREATED)
def create_payroll_period(
    payload: PayrollPeriodCreateSchema,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT * FROM `payroll_periods` WHERE `month` = %s AND `year` = %s",
                (payload.month, payload.year),
            )
            existing = cursor.fetchone()
            if existing:
                return {
                    "success": True,
                    "message": f"Kỳ lương tháng {payload.month:02d}/{payload.year} đã tồn tại",
                    "data": {
                        "id": int(existing["id"]),
                        "month": int(existing["month"]),
                        "year": int(existing["year"]),
                        "status": existing["status"],
                    },
                }

            cursor.execute(
                "INSERT INTO `payroll_periods` (`month`, `year`, `status`) VALUES (%s, %s, 'Nháp')",
                (payload.month, payload.year),
            )
            conn.commit()
            new_id = cursor.lastrowid
            return {
                "success": True,
                "message": f"Đã tạo kỳ lương tháng {payload.month:02d}/{payload.year}",
                "data": {
                    "id": int(new_id),
                    "month": payload.month,
                    "year": payload.year,
                    "status": "Nháp",
                },
            }
    finally:
        conn.close()


@router.post("/periods/{period_id}/calculate")
def calculate_payroll_for_period(
    period_id: int,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `payroll_periods` WHERE `id` = %s", (period_id,))
            period = cursor.fetchone()
            if not period:
                raise HTTPException(status_code=404, detail="Không tìm thấy kỳ lương")
            if period["status"] == "Đã chốt":
                raise HTTPException(
                    status_code=400,
                    detail="Kỳ lương đã chốt, không thể tính lại",
                )

            month = int(period["month"])
            year = int(period["year"])

            cursor.execute("SELECT * FROM `employees` WHERE `status` != 'Đã nghỉ việc' ORDER BY `id` ASC")
            active_employees = list(cursor.fetchall() or [])
            cursor.execute("SELECT * FROM `employees` WHERE `status` = 'Đã nghỉ việc' ORDER BY `id` ASC")
            resigned_employees = list(cursor.fetchall() or [])
            employees = active_employees + resigned_employees

            cursor.execute(
                "SELECT `employee_id`, `bonus`, `deduction`, `note` FROM `payroll_records` WHERE `period_id` = %s",
                (period_id,),
            )
            existing_adjustments = {
                int(r["employee_id"]): {
                    "bonus": int(r.get("bonus") or 0),
                    "deduction": int(r.get("deduction") or 0),
                    "note": r.get("note"),
                }
                for r in (cursor.fetchall() or [])
            }

            cursor.execute(
                """
                SELECT `user_id`, `date`, `check_in_time`, `check_out_time`, `status`
                FROM `attendances`
                WHERE YEAR(`date`) = %s AND MONTH(`date`) = %s
                """,
                (year, month),
            )
            att_by_user: Dict[int, List[Dict[str, Any]]] = {}
            for a_row in (cursor.fetchall() or []):
                uid = int(a_row["user_id"])
                att_by_user.setdefault(uid, []).append(a_row)

            cursor.execute(
                "SELECT `date` FROM `holidays` WHERE YEAR(`date`) = %s AND MONTH(`date`) = %s",
                (year, month),
            )
            month_holidays = [r["date"] for r in (cursor.fetchall() or []) if r.get("date")]

            cursor.execute(
                """
                SELECT `id`, `employee_id`, `work_date`, `requested_hours`, `approved_hours`, `ot_type`, `status`
                FROM `overtime_requests`
                WHERE YEAR(`work_date`) = %s AND MONTH(`work_date`) = %s
                ORDER BY `work_date` ASC, `id` ASC
                """,
                (year, month),
            )
            ot_by_emp: Dict[int, List[Dict[str, Any]]] = {}
            pending_overtime_count = 0
            for o_row in (cursor.fetchall() or []):
                if o_row.get("status") == "Pending":
                    pending_overtime_count += 1
                ot_by_emp.setdefault(int(o_row["employee_id"]), []).append(o_row)

            month_last_day = calendar.monthrange(year, month)[1]
            month_start_str = f"{year:04d}-{month:02d}-01"
            month_end_str = f"{year:04d}-{month:02d}-{month_last_day:02d}"
            cursor.execute(
                """
                SELECT lr.`user_id`, lr.`start_date`, lr.`end_date`
                FROM `leave_requests` lr
                INNER JOIN `leave_types` lt ON lr.`leave_type_id` = lt.`id`
                WHERE lr.`status` = 'Approved'
                  AND lt.`is_paid` = 1
                  AND lr.`start_date` <= %s
                  AND lr.`end_date` >= %s
                """,
                (month_end_str, month_start_str),
            )
            paid_leaves_by_user: Dict[int, List[Dict[str, Any]]] = {}
            for lv_row in (cursor.fetchall() or []):
                lv_uid = int(lv_row["user_id"])
                paid_leaves_by_user.setdefault(lv_uid, []).append(lv_row)

            cursor.execute(
                """
                SELECT `id`, `employee_id`, `record_type`, `form`, `title`, `record_date`,
                       `effective_month`, `effective_year`, `amount`, `is_taxable`, `status`
                FROM `reward_discipline_records`
                WHERE `record_type` = %s AND `form` = %s
                  AND `effective_year` = %s AND `effective_month` = %s
                ORDER BY `record_date` ASC, `id` ASC
                """,
                (RECORD_TYPE_REWARD, REWARD_FORM_CASH, year, month),
            )
            rewards_by_emp: Dict[int, List[Dict[str, Any]]] = {}
            pending_rewards_count = 0
            for rw_row in (cursor.fetchall() or []):
                if rw_row.get("status") == "Pending":
                    pending_rewards_count += 1
                rewards_by_emp.setdefault(int(rw_row["employee_id"]), []).append(rw_row)

            # Lấy phiếu đánh giá 'Đã nộp' thuộc kỳ đánh giá 'Đã chốt' áp dụng vào tháng M/Y
            ensure_performance_schema(conn)
            kpi_forms_by_emp: Dict[int, List[Dict[str, Any]]] = {}
            unfinalized_perf_count = 0
            cursor.execute(
                """
                SELECT f.`period_id`, f.`employee_id`, f.`grade`, f.`status`, p.`name` AS period_name
                FROM `performance_forms` f
                INNER JOIN `performance_periods` p ON f.`period_id` = p.`id`
                WHERE p.`status` = 'Đã chốt'
                  AND p.`apply_payroll_month` = %s
                  AND p.`apply_payroll_year` = %s
                  AND f.`status` = 'Đã nộp'
                ORDER BY p.`id` ASC
                """,
                (month, year),
            )
            for kf_row in (cursor.fetchall() or []):
                kpi_forms_by_emp.setdefault(int(kf_row["employee_id"]), []).append(kf_row)

            cursor.execute(
                """
                SELECT COUNT(*) AS cnt
                FROM `performance_periods`
                WHERE `status` != 'Đã chốt'
                  AND `apply_payroll_month` = %s
                  AND `apply_payroll_year` = %s
                """,
                (month, year),
            )
            unfinalized_perf_count = int((cursor.fetchone() or {}).get("cnt") or 0)

            month_end_prefix = f"{year:04d}-{month:02d}-31"
            calculated_count = 0

            for emp in employees:
                hire_d = emp.get("hire_date")
                if hire_d:
                    hire_str = hire_d.strftime("%Y-%m-%d") if hasattr(hire_d, "strftime") else str(hire_d)[:10]
                    if hire_str > month_end_prefix:
                        continue

                emp_id = int(emp["id"])
                uid = _resolve_user_id_for_employee(cursor, emp)

                emp_att_rows = att_by_user.get(uid, []) if uid is not None else []
                emp_paid_leaves = paid_leaves_by_user.get(uid, []) if uid is not None else []
                emp_ot_rows = ot_by_emp.get(emp_id, [])
                emp_rw_rows = rewards_by_emp.get(emp_id, [])

                # Nhân viên 'Đã nghỉ việc' chỉ đưa vào kỳ lương nếu có phát sinh dữ liệu trong tháng
                if str(emp.get("status") or "").strip() == "Đã nghỉ việc":
                    has_att = len(emp_att_rows) > 0
                    has_leave = len(emp_paid_leaves) > 0
                    has_ot = any(str(o.get("status") or "").strip() == "Approved" for o in emp_ot_rows)
                    has_rw = any(str(r.get("status") or "").strip() == "Approved" for r in emp_rw_rows)
                    if not (has_att or has_leave or has_ot or has_rw):
                        continue

                prof = _ensure_salary_profile_for_employee(cursor, emp)
                work_days = count_work_days_from_attendances(
                    emp_att_rows,
                    standard_days=STANDARD_WORK_DAYS,
                    holidays=month_holidays,
                    year=year,
                    month=month,
                    paid_leave_ranges=emp_paid_leaves,
                )

                att_by_date: Dict[str, Dict[str, Any]] = {}
                for a_row in emp_att_rows:
                    d_raw = a_row.get("date")
                    d_key = d_raw.strftime("%Y-%m-%d") if hasattr(d_raw, "strftime") else str(d_raw or "")[:10]
                    if d_key:
                        att_by_date[d_key] = a_row

                base_sal = int(prof["base_salary"])
                ot_summary = summarize_overtime_for_period(
                    base_salary=base_sal,
                    overtime_requests=ot_by_emp.get(emp_id, []),
                    attendance_by_date=att_by_date,
                    holidays=month_holidays,
                    standard_days=STANDARD_WORK_DAYS,
                )

                rw_summary = summarize_rewards_for_period(
                    reward_records=rewards_by_emp.get(emp_id, []),
                    year=year,
                    month=month,
                )

                kpi_summary = calculate_kpi_for_period(
                    kpi_bonus_base=int(prof.get("kpi_bonus_base") or 0),
                    kpi_forms=kpi_forms_by_emp.get(emp_id, []),
                )

                adj = existing_adjustments.get(emp_id, {"bonus": 0, "deduction": 0, "note": None})
                calc = calculate_payroll_item(
                    base_salary=base_sal,
                    work_days=work_days,
                    standard_days=STANDARD_WORK_DAYS,
                    allowance=int(prof["allowance"]),
                    ot_pay=ot_summary["ot_pay"],
                    ot_exempt=ot_summary["ot_exempt"],
                    bonus=adj["bonus"],
                    reward_pay=rw_summary["reward_pay"],
                    reward_pay_nontaxable=rw_summary["reward_pay_nontaxable"],
                    kpi_pay=kpi_summary["kpi_pay"],
                    deduction=adj["deduction"],
                    dependents_count=int(prof["dependents_count"]),
                    has_insurance=bool(prof["has_insurance"]),
                )
                ot_detail_json = json.dumps(ot_summary["ot_detail"], ensure_ascii=False)
                reward_detail_json = json.dumps(rw_summary["reward_detail"], ensure_ascii=False)
                kpi_detail_json = json.dumps(kpi_summary["kpi_detail"], ensure_ascii=False)

                cursor.execute(
                    """
                    INSERT INTO `payroll_records`
                    (`period_id`, `employee_id`, `work_days`, `standard_days`, `base_salary`, `base_pay`,
                     `allowance`, `ot_hours`, `ot_pay`, `ot_exempt`, `ot_detail`,
                     `bonus`, `reward_pay`, `reward_pay_nontaxable`, `reward_detail`,
                     `kpi_pay`, `kpi_detail`,
                     `deduction`, `gross`, `insurance`,
                     `taxable_income`, `tax`, `net_pay`, `note`)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON DUPLICATE KEY UPDATE
                        `work_days` = VALUES(`work_days`),
                        `standard_days` = VALUES(`standard_days`),
                        `base_salary` = VALUES(`base_salary`),
                        `base_pay` = VALUES(`base_pay`),
                        `allowance` = VALUES(`allowance`),
                        `ot_hours` = VALUES(`ot_hours`),
                        `ot_pay` = VALUES(`ot_pay`),
                        `ot_exempt` = VALUES(`ot_exempt`),
                        `ot_detail` = VALUES(`ot_detail`),
                        `bonus` = VALUES(`bonus`),
                        `reward_pay` = VALUES(`reward_pay`),
                        `reward_pay_nontaxable` = VALUES(`reward_pay_nontaxable`),
                        `reward_detail` = VALUES(`reward_detail`),
                        `kpi_pay` = VALUES(`kpi_pay`),
                        `kpi_detail` = VALUES(`kpi_detail`),
                        `deduction` = VALUES(`deduction`),
                        `gross` = VALUES(`gross`),
                        `insurance` = VALUES(`insurance`),
                        `taxable_income` = VALUES(`taxable_income`),
                        `tax` = VALUES(`tax`),
                        `net_pay` = VALUES(`net_pay`),
                        `note` = VALUES(`note`)
                    """,
                    (
                        period_id,
                        emp_id,
                        calc["work_days"],
                        calc["standard_days"],
                        base_sal,
                        calc["base_pay"],
                        calc["allowance"],
                        str(ot_summary["ot_hours"]),
                        calc["ot_pay"],
                        calc["ot_exempt"],
                        ot_detail_json,
                        calc["bonus"],
                        calc["reward_pay"],
                        calc["reward_pay_nontaxable"],
                        reward_detail_json,
                        calc["kpi_pay"],
                        kpi_detail_json,
                        calc["deduction"],
                        calc["gross"],
                        calc["insurance"],
                        calc["taxable_income"],
                        calc["tax"],
                        calc["net_pay"],
                        adj["note"],
                    ),
                )
                calculated_count += 1

            conn.commit()
            period_warnings: List[str] = []
            if pending_overtime_count > 0:
                period_warnings.append(f"Còn {pending_overtime_count} đơn tăng ca chưa duyệt")
            if pending_rewards_count > 0:
                period_warnings.append(f"Còn {pending_rewards_count} khen thưởng chưa duyệt")
            if unfinalized_perf_count > 0:
                period_warnings.append(
                    f"Còn {unfinalized_perf_count} kỳ đánh giá chưa chốt áp dụng vào tháng này"
                )
            return {
                "success": True,
                "message": f"Đã tính lương tháng {month:02d}/{year} cho {calculated_count} nhân viên",
                "calculated_count": calculated_count,
                "pending_overtime_count": pending_overtime_count,
                "pending_rewards_count": pending_rewards_count,
                "unfinalized_performance_count": unfinalized_perf_count,
                "period_warnings": period_warnings,
            }
    finally:
        conn.close()


@router.post("/periods/{period_id}/finalize")
def finalize_payroll_period(
    period_id: int,
    _user: Dict[str, Any] = Depends(require_admin_only),
):
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `payroll_periods` WHERE `id` = %s", (period_id,))
            period = cursor.fetchone()
            if not period:
                raise HTTPException(status_code=404, detail="Không tìm thấy kỳ lương")
            if period["status"] == "Đã chốt":
                raise HTTPException(status_code=400, detail="Kỳ lương này đã được chốt trước đó")

            cursor.execute(
                "SELECT COUNT(*) AS cnt FROM `payroll_records` WHERE `period_id` = %s",
                (period_id,),
            )
            cnt = int((cursor.fetchone() or {}).get("cnt") or 0)
            if cnt == 0:
                raise HTTPException(
                    status_code=400,
                    detail="Chưa có dữ liệu bảng lương trong kỳ. Vui lòng bấm 'Tính lương' trước khi chốt.",
                )

            cursor.execute(
                "UPDATE `payroll_periods` SET `status` = 'Đã chốt' WHERE `id` = %s",
                (period_id,),
            )
            conn.commit()
            try:
                cursor.execute(
                    """
                    SELECT DISTINCT e.`user_id`
                    FROM `payroll_records` r
                    INNER JOIN `employees` e ON r.`employee_id` = e.`id`
                    WHERE r.`period_id` = %s AND e.`user_id` IS NOT NULL
                    """,
                    (period_id,),
                )
                emp_uids = [int(r["user_id"]) for r in (cursor.fetchall() or []) if r.get("user_id") is not None]
                if emp_uids:
                    m_int = int(period["month"])
                    y_int = int(period["year"])
                    notify(
                        conn,
                        emp_uids,
                        type="payroll_finalized",
                        title=f"Phiếu lương tháng {m_int:02d}/{y_int} đã có",
                        body=(
                            f"Bảng lương tháng {m_int:02d}/{y_int} đã được chốt. "
                            "Bạn có thể xem chi tiết tại mục Phiếu lương của tôi."
                        ),
                        link_page="my-payslips",
                        related_type="payroll_period",
                        related_id=period_id,
                        exclude_user_id=int(_user["user_id"]),
                    )
            except Exception:
                logging.getLogger(__name__).exception(
                    "Lỗi gửi thông báo chốt lương cho period_id=%s", period_id
                )
            return {
                "success": True,
                "message": f"Đã chốt bảng lương tháng {int(period['month']):02d}/{int(period['year'])}",
                "status": "Đã chốt",
            }
    finally:
        conn.close()


@router.get("/periods/{period_id}/records")
def get_period_payroll_records(
    period_id: int,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `payroll_periods` WHERE `id` = %s", (period_id,))
            period = cursor.fetchone()
            if not period:
                raise HTTPException(status_code=404, detail="Không tìm thấy kỳ lương")

            cursor.execute(
                """
                SELECT r.*,
                       p.month,
                       p.year,
                       p.status AS period_status,
                       e.employee_code,
                       e.full_name,
                       e.department,
                       e.position,
                       e.status AS employee_status,
                       sp.base_salary AS profile_base_salary,
                       sp.dependents_count,
                       sp.has_insurance
                FROM `payroll_records` r
                INNER JOIN `payroll_periods` p ON r.period_id = p.id
                INNER JOIN `employees` e ON r.employee_id = e.id
                LEFT JOIN `salary_profiles` sp ON sp.employee_id = r.employee_id
                WHERE r.period_id = %s
                ORDER BY e.department ASC, e.full_name ASC
                """,
                (period_id,),
            )
            rows = cursor.fetchall() or []
            records = [_format_record_row(r) for r in rows]
            total_net_pay = sum(item["net_pay"] for item in records)
            total_gross = sum(item["gross"] for item in records)
            total_ot_pay = sum(item["ot_pay"] for item in records)
            total_reward_pay = sum(item["reward_pay"] + item["reward_pay_nontaxable"] for item in records)
            total_kpi_pay = sum(item["kpi_pay"] for item in records)

            cursor.execute(
                """
                SELECT COUNT(*) AS cnt FROM `overtime_requests`
                WHERE `status` = 'Pending' AND YEAR(`work_date`) = %s AND MONTH(`work_date`) = %s
                """,
                (int(period["year"]), int(period["month"])),
            )
            pending_ot_cnt = int((cursor.fetchone() or {}).get("cnt") or 0)

            cursor.execute(
                """
                SELECT COUNT(*) AS cnt FROM `reward_discipline_records`
                WHERE `record_type` = %s AND `form` = %s AND `status` = 'Pending'
                  AND `effective_year` = %s AND `effective_month` = %s
                """,
                (RECORD_TYPE_REWARD, REWARD_FORM_CASH, int(period["year"]), int(period["month"])),
            )
            pending_rw_cnt = int((cursor.fetchone() or {}).get("cnt") or 0)

            ensure_performance_schema(conn)
            cursor.execute(
                """
                SELECT COUNT(*) AS cnt FROM `performance_periods`
                WHERE `status` != 'Đã chốt'
                  AND `apply_payroll_month` = %s AND `apply_payroll_year` = %s
                """,
                (int(period["month"]), int(period["year"])),
            )
            unfinalized_perf_cnt = int((cursor.fetchone() or {}).get("cnt") or 0)

            period_warnings: List[str] = []
            if pending_ot_cnt > 0:
                period_warnings.append(f"Còn {pending_ot_cnt} đơn tăng ca chưa duyệt")
            if pending_rw_cnt > 0:
                period_warnings.append(f"Còn {pending_rw_cnt} khen thưởng chưa duyệt")
            if unfinalized_perf_cnt > 0:
                period_warnings.append(
                    f"Còn {unfinalized_perf_cnt} kỳ đánh giá chưa chốt áp dụng vào tháng này"
                )

            return {
                "success": True,
                "period": {
                    "id": int(period["id"]),
                    "month": int(period["month"]),
                    "year": int(period["year"]),
                    "status": period["status"],
                    "pending_overtime_count": pending_ot_cnt,
                    "pending_rewards_count": pending_rw_cnt,
                    "unfinalized_performance_count": unfinalized_perf_cnt,
                    "warnings": period_warnings,
                },
                "summary": {
                    "employee_count": len(records),
                    "total_gross": total_gross,
                    "total_ot_pay": total_ot_pay,
                    "total_reward_pay": total_reward_pay,
                    "total_kpi_pay": total_kpi_pay,
                    "total_net_pay": total_net_pay,
                },
                "data": records,
            }
    finally:
        conn.close()


@router.put("/records/{record_id}")
def update_payroll_record(
    record_id: int,
    payload: PayrollRecordUpdateSchema,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT r.*, p.status AS period_status, p.month, p.year
                FROM `payroll_records` r
                INNER JOIN `payroll_periods` p ON r.period_id = p.id
                WHERE r.id = %s
                """,
                (record_id,),
            )
            rec = cursor.fetchone()
            if not rec:
                raise HTTPException(status_code=404, detail="Không tìm thấy bản ghi lương")
            if rec["period_status"] == "Đã chốt":
                raise HTTPException(
                    status_code=400,
                    detail="Kỳ lương đã chốt, không thể chỉnh sửa",
                )

            emp_id = int(rec["employee_id"])
            cursor.execute("SELECT * FROM `employees` WHERE `id` = %s", (emp_id,))
            emp = cursor.fetchone()
            if not emp:
                raise HTTPException(status_code=404, detail="Không tìm thấy nhân viên")

            prof = _ensure_salary_profile_for_employee(cursor, emp)
            base_sal = int(prof["base_salary"])
            calc = calculate_payroll_item(
                base_salary=base_sal,
                work_days=int(rec["work_days"]),
                standard_days=int(rec["standard_days"]),
                allowance=int(prof["allowance"]),
                ot_pay=int(rec.get("ot_pay") or 0),
                ot_exempt=int(rec.get("ot_exempt") or 0),
                bonus=int(payload.bonus),
                reward_pay=int(rec.get("reward_pay") or 0),
                reward_pay_nontaxable=int(rec.get("reward_pay_nontaxable") or 0),
                kpi_pay=int(rec.get("kpi_pay") or 0),
                deduction=int(payload.deduction),
                dependents_count=int(prof["dependents_count"]),
                has_insurance=bool(prof["has_insurance"]),
            )

            cursor.execute(
                """
                UPDATE `payroll_records`
                SET `base_salary` = %s,
                    `base_pay` = %s,
                    `allowance` = %s,
                    `bonus` = %s,
                    `deduction` = %s,
                    `gross` = %s,
                    `insurance` = %s,
                    `taxable_income` = %s,
                    `tax` = %s,
                    `net_pay` = %s,
                    `note` = %s
                WHERE `id` = %s
                """,
                (
                    base_sal,
                    calc["base_pay"],
                    calc["allowance"],
                    calc["bonus"],
                    calc["deduction"],
                    calc["gross"],
                    calc["insurance"],
                    calc["taxable_income"],
                    calc["tax"],
                    calc["net_pay"],
                    payload.note,
                    record_id,
                ),
            )
            conn.commit()

            cursor.execute(
                """
                SELECT r.*,
                       p.month,
                       p.year,
                       p.status AS period_status,
                       e.employee_code,
                       e.full_name,
                       e.department,
                       e.position,
                       e.status AS employee_status,
                       sp.base_salary AS profile_base_salary,
                       sp.dependents_count,
                       sp.has_insurance
                FROM `payroll_records` r
                INNER JOIN `payroll_periods` p ON r.period_id = p.id
                INNER JOIN `employees` e ON r.employee_id = e.id
                LEFT JOIN `salary_profiles` sp ON sp.employee_id = r.employee_id
                WHERE r.id = %s
                """,
                (record_id,),
            )
            updated_row = cursor.fetchone()
            return {
                "success": True,
                "message": "Đã cập nhật thưởng/khấu trừ và tính lại lương",
                "data": _format_record_row(updated_row),
            }
    finally:
        conn.close()


@router.get("/me/payslips")
def get_my_payslips(auth_user: Dict[str, Any] = Depends(get_current_auth_user)):
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            emp_id = _resolve_employee_id_for_auth_user(cursor, auth_user)
            if not emp_id:
                raise HTTPException(
                    status_code=404,
                    detail="Tài khoản này chưa liên kết hồ sơ nhân viên",
                )

            cursor.execute(
                """
                SELECT r.*,
                       p.month,
                       p.year,
                       p.status AS period_status,
                       e.employee_code,
                       e.full_name,
                       e.department,
                       e.position,
                       e.status AS employee_status,
                       sp.base_salary AS profile_base_salary,
                       sp.dependents_count,
                       sp.has_insurance
                FROM `payroll_records` r
                INNER JOIN `payroll_periods` p ON r.period_id = p.id
                INNER JOIN `employees` e ON r.employee_id = e.id
                LEFT JOIN `salary_profiles` sp ON sp.employee_id = r.employee_id
                WHERE r.employee_id = %s AND p.status = 'Đã chốt'
                ORDER BY p.year DESC, p.month DESC
                """,
                (emp_id,),
            )
            rows = cursor.fetchall() or []
            return {
                "success": True,
                "data": [_format_record_row(r) for r in rows],
            }
    finally:
        conn.close()
