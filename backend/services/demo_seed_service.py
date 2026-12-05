"""
Service tạo & hoàn tác (undo) dữ liệu mẫu (Đợt A: Chấm công).
- Thuần Python + random.Random có hạt giống cố định (tự nhiên, giống người thật).
- Không ghi đè dữ liệu thật; không tạo thông báo; bỏ qua Chủ nhật, ngày lễ, tháng lương đã chốt.
- Mọi trạng thái tính từ compute_attendance_status, không gán cứng.
"""
import hashlib
import random
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional, Set, Tuple

from backend.routers.attendances import (
    compute_attendance_status,
    compute_worked_minutes,
    format_time_str,
)

ELIGIBLE_ATTENDANCE_STATUSES: Tuple[str, ...] = ("Đang làm việc", "Thử việc")
DEFAULT_DEMO_START_DATE = "2026-11-21"
MAX_SEED_RANGE_DAYS = 120
MAX_FORGOT_CHECKOUT_PER_BATCH = 3

_DEMO_SCHEMA_ENSURED = False


def _is_real_mysql_conn(conn: Any) -> bool:
    return (type(conn).__module__ or "").startswith(("MySQLdb", "pymysql"))


def ensure_demo_seed_schema(conn: Any) -> None:
    """Tạo bảng demo_seed_batches & demo_seed_rows nếu chưa có (idempotent)."""
    global _DEMO_SCHEMA_ENSURED
    if _DEMO_SCHEMA_ENSURED or conn is None or not _is_real_mysql_conn(conn):
        return
    with conn.cursor() as cursor:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS `demo_seed_batches` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `created_by` INT NOT NULL,
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `date_from` DATE NOT NULL,
                `date_to` DATE NOT NULL,
                `modules` VARCHAR(100) NOT NULL DEFAULT 'attendance',
                `status` VARCHAR(20) NOT NULL DEFAULT 'Đã tạo',
                `summary` TEXT NULL,
                `undone_at` TIMESTAMP NULL,
                INDEX `idx_demo_batch_status` (`status`, `created_at`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS `demo_seed_rows` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `batch_id` INT NOT NULL,
                `table_name` VARCHAR(64) NOT NULL,
                `row_id` INT NOT NULL,
                `extra` TEXT NULL,
                `row_snapshot` VARCHAR(255) NULL,
                INDEX `idx_demo_rows_batch_table` (`batch_id`, `table_name`),
                CONSTRAINT `fk_demo_rows_batch` FOREIGN KEY (`batch_id`) REFERENCES `demo_seed_batches` (`id`) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            """
        )
        conn.commit()
    _DEMO_SCHEMA_ENSURED = True


def parse_iso_date(val: Any) -> Optional[date]:
    if val is None:
        return None
    if isinstance(val, datetime):
        return val.date()
    if isinstance(val, date):
        return val
    s = str(val).strip()[:10]
    if not s:
        return None
    try:
        return datetime.strptime(s, "%Y-%m-%d").date()
    except ValueError:
        return None


def make_attendance_snapshot(
    check_in_time: Optional[str],
    check_out_time: Optional[str],
    status_val: str,
) -> str:
    ci = format_time_str(check_in_time) or ""
    co = format_time_str(check_out_time) or ""
    return f"{ci}|{co}|{str(status_val or '').strip()}"


def _fmt_hms(total_minutes: int, sec: int) -> str:
    clamped = max(0, min(23 * 60 + 59, int(total_minutes)))
    h = clamped // 60
    m = clamped % 60
    return f"{h:02d}:{m:02d}:{sec:02d}"


def _stable_seed_int(text: str) -> int:
    digest = hashlib.sha256(text.encode("utf-8")).digest()
    return int.from_bytes(digest[:8], "big")


def _assign_personality(seed_key: str, user_id: int) -> str:
    rng = random.Random(_stable_seed_int(f"{seed_key}:persona:{user_id}"))
    r = rng.random()
    if r < 0.50:
        return "on_time"
    if r < 0.75:
        return "slightly_late"
    if r < 0.90:
        return "early_bird"
    return "often_late"


def build_attendance_seed_plan(
    *,
    employees: List[Dict[str, Any]],
    date_from: date,
    date_to: date,
    existing_pairs: Set[Tuple[int, str]],
    holiday_dates: Set[str],
    finalized_payroll_months: Set[Tuple[int, int]],
    approved_leave_pairs: Optional[Set[Tuple[int, str]]] = None,
    now_dt: Optional[datetime] = None,
    seed_key: Optional[str] = None,
) -> Dict[str, Any]:
    """Sinh kế hoạch chèn dữ liệu chấm công tự nhiên (dùng chung cho preview & apply)."""
    current_dt = now_dt or datetime.now()
    today_date = current_dt.date()
    now_hms = current_dt.strftime("%H:%M:%S")
    batch_seed = seed_key or f"demo:{date_from.isoformat()}:{date_to.isoformat()}"
    leave_pairs = approved_leave_pairs or set()

    eligible_emps: List[Dict[str, Any]] = []
    excluded_employees: List[Dict[str, Any]] = []
    seen_uids: Set[int] = set()

    for emp in employees:
        emp_id = emp.get("id")
        full_name = str(emp.get("full_name") or "")
        dept = str(emp.get("department") or "")
        emp_status = str(emp.get("status") or "").strip()
        uid_raw = emp.get("user_id")

        if uid_raw is None:
            excluded_employees.append(
                {
                    "employee_id": emp_id,
                    "full_name": full_name,
                    "department": dept,
                    "reason": "Chưa liên kết tài khoản (user_id trống)",
                }
            )
            continue
        if emp_status not in ELIGIBLE_ATTENDANCE_STATUSES:
            excluded_employees.append(
                {
                    "employee_id": emp_id,
                    "full_name": full_name,
                    "department": dept,
                    "reason": f"Trạng thái '{emp_status}' không thuộc diện chấm công mẫu",
                }
            )
            continue

        uid = int(uid_raw)
        if uid in seen_uids:
            continue
        seen_uids.add(uid)
        eligible_emps.append(
            {
                "employee_id": emp_id,
                "user_id": uid,
                "full_name": full_name,
                "department": dept,
                "hire_date": parse_iso_date(emp.get("hire_date")),
                "personality": _assign_personality(batch_seed, uid),
            }
        )

    rows_to_insert: List[Dict[str, Any]] = []
    skipped_existing_count = 0
    skipped_finalized_dates: List[str] = []
    skipped_finalized_months_set: Set[str] = set()
    status_distribution: Dict[str, int] = {}
    forgot_checkout_count = 0

    curr = date_from
    while curr <= date_to:
        d_str = curr.isoformat()
        if curr > today_date:
            curr += timedelta(days=1)
            continue
        if curr.weekday() == 6 or d_str in holiday_dates:
            curr += timedelta(days=1)
            continue
        if (curr.month, curr.year) in finalized_payroll_months:
            skipped_finalized_dates.append(d_str)
            skipped_finalized_months_set.add(f"{curr.month:02d}/{curr.year}")
            curr += timedelta(days=1)
            continue

        is_today = curr == today_date
        if is_today and current_dt.hour < 8:
            curr += timedelta(days=1)
            continue

        is_monday = curr.weekday() == 0
        is_friday = curr.weekday() == 4

        for emp in eligible_emps:
            uid = emp["user_id"]
            hire_d = emp["hire_date"]
            if hire_d is not None and curr < hire_d:
                continue
            if (uid, d_str) in existing_pairs:
                skipped_existing_count += 1
                continue
            if (uid, d_str) in leave_pairs:
                continue

            rng = random.Random(_stable_seed_int(f"{batch_seed}:{uid}:{d_str}"))
            persona = emp["personality"]

            if not is_today and rng.random() < 0.025:
                st = compute_attendance_status(None, None)
                rows_to_insert.append(
                    {
                        "user_id": uid,
                        "date": d_str,
                        "check_in_time": None,
                        "check_out_time": None,
                        "status": st,
                        "row_snapshot": make_attendance_snapshot(None, None, st),
                    }
                )
                status_distribution[st] = status_distribution.get(st, 0) + 1
                continue

            is_late_day = False
            if persona == "early_bird":
                in_min = rng.randint(7 * 60 + 30, 7 * 60 + 55)
            elif persona == "on_time":
                if rng.random() < 0.025:
                    is_late_day = True
                    in_min = rng.randint(9 * 60 + 1, 9 * 60 + 15)
                else:
                    in_min = rng.randint(7 * 60 + 45, 8 * 60 + 20)
            elif persona == "slightly_late":
                if rng.random() < 0.20:
                    is_late_day = True
                    in_min = rng.randint(9 * 60 + 1, 9 * 60 + 24)
                else:
                    in_min = rng.randint(8 * 60 + 15, 8 * 60 + 58)
            else:
                if rng.random() < 0.36:
                    is_late_day = True
                    in_min = rng.randint(9 * 60 + 1, 9 * 60 + 42)
                else:
                    in_min = rng.randint(8 * 60 + 15, 8 * 60 + 55)

            if is_monday:
                shift = rng.randint(3, 10)
                if is_late_day:
                    in_min = min(9 * 60 + 55, in_min + shift)
                else:
                    in_min = min(8 * 60 + 58, in_min + shift)

            in_sec = rng.randint(0, 59)
            check_in_str = _fmt_hms(in_min, in_sec)

            forgot_co = False
            out_min: Optional[int] = None

            if not is_today and forgot_checkout_count < MAX_FORGOT_CHECKOUT_PER_BATCH and rng.random() < 0.008:
                forgot_co = True
                forgot_checkout_count += 1
            else:
                outcome_roll = rng.random()
                if not is_late_day and outcome_roll < 0.042:
                    out_min = rng.randint(16 * 60, 16 * 60 + 48)
                    if out_min <= in_min:
                        out_min = in_min + 120
                    tmp_out = _fmt_hms(out_min, 0)
                    wm = compute_worked_minutes(check_in_str, tmp_out)
                    if wm is not None and wm >= 480:
                        out_min = max(in_min + 60, out_min - (wm - 455))
                elif outcome_roll < 0.112:
                    out_min = rng.randint(19 * 60, 21 * 60)
                else:
                    extra = rng.randint(0, 45)
                    if is_friday:
                        extra = max(0, extra - rng.randint(5, 15))
                    out_min = in_min + 570 + extra
                    tmp_out = _fmt_hms(out_min, 0)
                    wm = compute_worked_minutes(check_in_str, tmp_out)
                    if wm is not None and wm < 480:
                        out_min += 480 - wm + 2

            check_out_str: Optional[str] = None
            if not forgot_co and out_min is not None:
                if out_min <= in_min:
                    out_min = in_min + 570
                out_sec = rng.randint(0, 59)
                check_out_str = _fmt_hms(out_min, out_sec)
                if check_out_str <= check_in_str:
                    check_out_str = _fmt_hms(in_min + 570, out_sec)

            if is_today:
                if check_in_str > now_hms:
                    continue
                if check_out_str is not None and check_out_str > now_hms:
                    check_out_str = None

            st = compute_attendance_status(check_in_str, check_out_str)
            rows_to_insert.append(
                {
                    "user_id": uid,
                    "date": d_str,
                    "check_in_time": check_in_str,
                    "check_out_time": check_out_str,
                    "status": st,
                    "row_snapshot": make_attendance_snapshot(check_in_str, check_out_str, st),
                }
            )
            status_distribution[st] = status_distribution.get(st, 0) + 1

        curr += timedelta(days=1)

    return {
        "rows": rows_to_insert,
        "will_insert_count": len(rows_to_insert),
        "skipped_existing_count": skipped_existing_count,
        "skipped_finalized_dates": skipped_finalized_dates,
        "skipped_finalized_months": sorted(skipped_finalized_months_set),
        "eligible_employee_count": len(eligible_emps),
        "excluded_employees": excluded_employees,
        "excluded_count": len(excluded_employees),
        "status_distribution": status_distribution,
    }
