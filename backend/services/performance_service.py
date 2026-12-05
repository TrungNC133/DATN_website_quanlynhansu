"""
Service Đánh giá hiệu suất (Giai đoạn 1 — Nền tảng):
- Các hàm thuần dùng Decimal & ROUND_HALF_UP: compute_attendance_score, compute_total_and_grade, is_eligible.
- compute_attendance_stats(conn, employee, start_date, end_date): tính late_days, absent_days, present_days, leave_days
  (không tính ngày trước hire_date, Chủ nhật, ngày lễ, ngày nghỉ phép đã duyệt).
- assign_evaluator(conn, employee): phân người chấm theo đúng thứ tự ưu tiên đã chốt (admin -> head -> hr).
- ensure_performance_schema(conn): tự tạo bảng performance_periods & performance_forms (tương thích MySQLdb/pymysql).
"""
import logging
from datetime import date, datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Dict, Iterable, List, Optional, Set, Tuple

from backend.config import payroll_config
from backend.services.department_scope import get_managed_department

logger = logging.getLogger(__name__)

_PERF_SCHEMA_ENSURED = False

ELIGIBLE_EMPLOYEE_STATUSES: Tuple[str, ...] = ("Đang làm việc", "Thử việc")


def _is_real_mysql_conn(conn: Any) -> bool:
    return (type(conn).__module__ or "").startswith(("MySQLdb", "pymysql"))


def ensure_performance_schema(conn: Any) -> None:
    """Tạo bảng performance_periods & performance_forms nếu chưa có (tương thích MySQLdb/pymysql)."""
    global _PERF_SCHEMA_ENSURED
    if _PERF_SCHEMA_ENSURED or conn is None or not _is_real_mysql_conn(conn):
        return
    with conn.cursor() as cursor:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS `performance_periods` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `name` VARCHAR(100) NOT NULL,
                `period_type` VARCHAR(20) NOT NULL,
                `start_date` DATE NOT NULL,
                `end_date` DATE NOT NULL,
                `deadline` DATE NOT NULL,
                `scope_type` VARCHAR(20) NOT NULL DEFAULT 'all',
                `scope_value` VARCHAR(120) NULL,
                `status` VARCHAR(20) NOT NULL DEFAULT 'Nháp',
                `config_snapshot` TEXT NULL,
                `created_by` INT NOT NULL,
                `opened_at` TIMESTAMP NULL,
                `finalized_by` INT NULL,
                `finalized_at` TIMESTAMP NULL,
                `reopen_note` TEXT NULL,
                `apply_payroll_month` INT NULL,
                `apply_payroll_year` INT NULL,
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY `uq_perf_period_scope` (`period_type`, `start_date`, `end_date`, `scope_type`, `scope_value`),
                INDEX `idx_perf_period_status` (`status`, `start_date`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            """
        )
        for col_name, col_ddl in [
            ("apply_payroll_month", "INT NULL AFTER `reopen_note`"),
            ("apply_payroll_year", "INT NULL AFTER `apply_payroll_month`"),
        ]:
            cursor.execute(f"SHOW COLUMNS FROM `performance_periods` LIKE '{col_name}'")
            if not cursor.fetchone():
                cursor.execute(f"ALTER TABLE `performance_periods` ADD COLUMN `{col_name}` {col_ddl}")
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS `performance_forms` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `period_id` INT NOT NULL,
                `employee_id` INT NOT NULL,
                `department` VARCHAR(120) NOT NULL,
                `evaluator_type` VARCHAR(20) NOT NULL,
                `evaluator_user_id` INT NULL,
                `status` VARCHAR(20) NOT NULL DEFAULT 'Chưa chấm',
                `scores` TEXT NULL,
                `attendance_score` DECIMAL(3,1) NULL,
                `attendance_stats` TEXT NULL,
                `total_score` DECIMAL(4,2) NULL,
                `grade` CHAR(1) NULL,
                `strengths` TEXT NULL,
                `improvements` TEXT NULL,
                `submitted_by` INT NULL,
                `submitted_at` TIMESTAMP NULL,
                `skip_reason` TEXT NULL,
                `ai_status` VARCHAR(20) NOT NULL DEFAULT 'Chưa chạy',
                `ai_suggestion` TEXT NULL,
                `ai_generated_at` TIMESTAMP NULL,
                `ai_model` VARCHAR(80) NULL,
                `scoring_mode` VARCHAR(20) NOT NULL DEFAULT 'manual',
                `defaulted_criteria` TEXT NULL,
                `accepted_by` INT NULL,
                `accepted_at` TIMESTAMP NULL,
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY `uq_perf_form_period_emp` (`period_id`, `employee_id`),
                INDEX `idx_perf_form_eval` (`period_id`, `evaluator_type`, `status`),
                INDEX `idx_perf_form_dept` (`period_id`, `department`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            """
        )
        for col_name, col_ddl in [
            ("ai_status", "VARCHAR(20) NOT NULL DEFAULT 'Chưa chạy' AFTER `skip_reason`"),
            ("ai_suggestion", "TEXT NULL AFTER `ai_status`"),
            ("ai_generated_at", "TIMESTAMP NULL AFTER `ai_suggestion`"),
            ("ai_model", "VARCHAR(80) NULL AFTER `ai_generated_at`"),
            ("scoring_mode", "VARCHAR(20) NOT NULL DEFAULT 'manual' AFTER `ai_model`"),
            ("defaulted_criteria", "TEXT NULL AFTER `scoring_mode`"),
            ("accepted_by", "INT NULL AFTER `defaulted_criteria`"),
            ("accepted_at", "TIMESTAMP NULL AFTER `accepted_by`"),
        ]:
            cursor.execute(f"SHOW COLUMNS FROM `performance_forms` LIKE '{col_name}'")
            if not cursor.fetchone():
                cursor.execute(f"ALTER TABLE `performance_forms` ADD COLUMN `{col_name}` {col_ddl}")
        conn.commit()
    _PERF_SCHEMA_ENSURED = True


def _to_date(raw: Any) -> Optional[date]:
    if raw is None:
        return None
    if isinstance(raw, datetime):
        return raw.date()
    if isinstance(raw, date):
        return raw
    s = str(raw).strip()[:10]
    if not s or s in ("0000-00-00", "None", "null"):
        return None
    try:
        return datetime.strptime(s, "%Y-%m-%d").date()
    except ValueError:
        return None


def _to_decimal(val: Any) -> Decimal:
    if isinstance(val, Decimal):
        return val
    return Decimal(str(val))


def build_config_snapshot() -> Dict[str, Any]:
    """Tạo bản chụp cấu hình đánh giá hiệu suất (JSON-serializable) khi mở kỳ chấm."""
    return {
        "criteria": [
            {
                "key": str(c["key"]),
                "name": str(c["name"]),
                "weight": int(c["weight"]),
                "source": str(c["source"]),
            }
            for c in payroll_config.PERFORMANCE_CRITERIA
        ],
        "grades": [
            {
                "grade": str(g["grade"]),
                "label": str(g["label"]),
                "min_score": str(g["min_score"]),
            }
            for g in payroll_config.PERFORMANCE_GRADES
        ],
        "attendance": {
            "score_start": str(payroll_config.ATTENDANCE_SCORE_START),
            "late_penalty": str(payroll_config.ATTENDANCE_LATE_PENALTY),
            "absent_penalty": str(payroll_config.ATTENDANCE_ABSENT_PENALTY),
            "score_min": str(payroll_config.ATTENDANCE_SCORE_MIN),
        },
        "min_tenure_days": int(payroll_config.EVALUATION_MIN_TENURE_DAYS),
        "comment_min_length": int(payroll_config.EVALUATION_COMMENT_MIN_LENGTH),
        "require_period_ended": bool(payroll_config.EVALUATION_REQUIRE_PERIOD_ENDED),
    }


def compute_attendance_score(
    late_days: int,
    absent_days: int,
    score_start: Optional[Decimal] = None,
    late_penalty: Optional[Decimal] = None,
    absent_penalty: Optional[Decimal] = None,
    score_min: Optional[Decimal] = None,
) -> Decimal:
    """
    Hàm thuần tính điểm Chuyên cần bằng Decimal, làm tròn 1 chữ số thập phân (ROUND_HALF_UP):
    max(MIN, START - late_days * LATE_PENALTY - absent_days * ABSENT_PENALTY).
    """
    start = _to_decimal(score_start if score_start is not None else payroll_config.ATTENDANCE_SCORE_START)
    l_pen = _to_decimal(late_penalty if late_penalty is not None else payroll_config.ATTENDANCE_LATE_PENALTY)
    a_pen = _to_decimal(absent_penalty if absent_penalty is not None else payroll_config.ATTENDANCE_ABSENT_PENALTY)
    floor = _to_decimal(score_min if score_min is not None else payroll_config.ATTENDANCE_SCORE_MIN)

    late = max(0, int(late_days))
    absent = max(0, int(absent_days))
    raw = start - (Decimal(late) * l_pen) - (Decimal(absent) * a_pen)
    clamped = raw if raw >= floor else floor
    return clamped.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)


def compute_total_and_grade(
    scores: Dict[str, Any],
    weights: Optional[Dict[str, int]] = None,
    thresholds: Optional[Iterable[Dict[str, Any]]] = None,
) -> Tuple[Decimal, str, str]:
    """
    Hàm thuần tính điểm tổng có trọng số (làm tròn 2 chữ số ROUND_HALF_UP) và xếp loại A/B/C/D.
    Trả về (total_score: Decimal, grade: str, label: str).
    """
    if weights is None:
        weight_map = {str(c["key"]): int(c["weight"]) for c in payroll_config.PERFORMANCE_CRITERIA}
    else:
        weight_map = {str(k): int(v) for k, v in weights.items()}

    weighted_sum = Decimal("0")
    for key, w in weight_map.items():
        if key not in scores or scores[key] is None:
            raise ValueError(f"Thiếu điểm cho tiêu chí '{key}'")
        val = _to_decimal(scores[key])
        weighted_sum += val * Decimal(w)

    total = (weighted_sum / Decimal("100")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    grade_rules = list(thresholds) if thresholds is not None else list(payroll_config.PERFORMANCE_GRADES)
    # Sắp xếp ngưỡng giảm dần theo min_score để khớp đúng biên (>=)
    grade_rules.sort(key=lambda g: _to_decimal(g["min_score"]), reverse=True)
    for g in grade_rules:
        if total >= _to_decimal(g["min_score"]):
            return total, str(g["grade"]), str(g.get("label") or "")

    last = grade_rules[-1]
    return total, str(last["grade"]), str(last.get("label") or "")


def compute_attendance_stats(
    conn: Any,
    employee: Dict[str, Any],
    start_date: Any,
    end_date: Any,
    today: Optional[date] = None,
) -> Dict[str, int]:
    """
    Tính thống kê chuyên cần trong kỳ [start_date, end_date]:
    - Không tính ngày trước hire_date, Chủ nhật (WEEKLY_OFF_WEEKDAY), ngày lễ (holidays), ngày nghỉ phép đã duyệt.
    - late_days: số ngày làm việc có attendances.status IN ('Đi muộn', 'Về sớm').
    - absent_days: số ngày làm việc không có dòng chấm công hoặc status IN ('Vắng mặt', '--:--:--') (không có giờ vào hợp lệ).
    - present_days: số ngày làm việc có mặt ('Đúng giờ', 'Đi muộn', 'Về sớm' hoặc có check_in_time hợp lệ).
    - leave_days: số ngày làm việc nghỉ phép đã duyệt hoặc status == 'Nghỉ có phép'.
    """
    s_date = _to_date(start_date)
    e_date = _to_date(end_date)
    if s_date is None or e_date is None or e_date < s_date:
        return {"late_days": 0, "absent_days": 0, "present_days": 0, "leave_days": 0}

    ref_today = today or date.today()
    eff_end = min(e_date, ref_today)
    hire_d = _to_date(employee.get("hire_date"))
    eff_start = max(s_date, hire_d) if hire_d is not None else s_date

    if eff_end < eff_start:
        return {"late_days": 0, "absent_days": 0, "present_days": 0, "leave_days": 0}

    user_id = employee.get("user_id")
    s_iso = eff_start.strftime("%Y-%m-%d")
    e_iso = eff_end.strftime("%Y-%m-%d")

    holiday_dates: Set[date] = set()
    approved_leave_dates: Set[date] = set()
    att_by_date: Dict[date, Dict[str, Any]] = {}

    if conn is not None:
        with conn.cursor() as cursor:
            try:
                cursor.execute(
                    "SELECT `date` FROM `holidays` WHERE `date` BETWEEN %s AND %s",
                    (s_iso, e_iso),
                )
                for r in (cursor.fetchall() or []):
                    hd = _to_date(r.get("date"))
                    if hd is not None:
                        holiday_dates.add(hd)
            except Exception:
                logger.exception("Lỗi đọc bảng holidays khi tính chuyên cần")

            if user_id is not None:
                try:
                    cursor.execute(
                        """
                        SELECT `start_date`, `end_date`
                        FROM `leave_requests`
                        WHERE `user_id` = %s
                          AND `status` = 'Approved'
                          AND `start_date` <= %s
                          AND `end_date` >= %s
                        """,
                        (int(user_id), e_iso, s_iso),
                    )
                    for lr in (cursor.fetchall() or []):
                        ls = _to_date(lr.get("start_date"))
                        le = _to_date(lr.get("end_date"))
                        if ls and le:
                            cur = max(ls, eff_start)
                            stop = min(le, eff_end)
                            while cur <= stop:
                                approved_leave_dates.add(cur)
                                cur += timedelta(days=1)
                except Exception:
                    logger.exception("Lỗi đọc leave_requests khi tính chuyên cần cho user_id=%s", user_id)

                try:
                    cursor.execute(
                        """
                        SELECT `date`, `check_in_time`, `check_out_time`, `status`
                        FROM `attendances`
                        WHERE `user_id` = %s AND `date` BETWEEN %s AND %s
                        """,
                        (int(user_id), s_iso, e_iso),
                    )
                    for a in (cursor.fetchall() or []):
                        ad = _to_date(a.get("date"))
                        if ad is not None:
                            att_by_date[ad] = a
                except Exception:
                    logger.exception("Lỗi đọc attendances khi tính chuyên cần cho user_id=%s", user_id)

    late_days = 0
    absent_days = 0
    present_days = 0
    leave_days = 0

    cur = eff_start
    while cur <= eff_end:
        if cur.weekday() == payroll_config.WEEKLY_OFF_WEEKDAY or cur in holiday_dates:
            cur += timedelta(days=1)
            continue

        if cur in approved_leave_dates:
            leave_days += 1
            cur += timedelta(days=1)
            continue

        att = att_by_date.get(cur)
        if not att:
            absent_days += 1
            cur += timedelta(days=1)
            continue

        st = str(att.get("status") or "").strip()
        cin = str(att.get("check_in_time") or "").strip()
        has_valid_cin = bool(cin) and cin != "--:--:--"

        if st == "Nghỉ có phép":
            leave_days += 1
        elif st in ("Đi muộn", "Về sớm"):
            late_days += 1
            present_days += 1
        elif st == "Đúng giờ":
            present_days += 1
        elif st in ("Vắng mặt", "--:--:--"):
            if has_valid_cin and st == "--:--:--":
                present_days += 1
            else:
                absent_days += 1
        else:
            if has_valid_cin:
                present_days += 1
            else:
                absent_days += 1

        cur += timedelta(days=1)

    return {
        "late_days": late_days,
        "absent_days": absent_days,
        "present_days": present_days,
        "leave_days": leave_days,
    }


def is_eligible(
    employee: Dict[str, Any],
    period: Dict[str, Any],
    min_tenure_days: Optional[int] = None,
) -> Tuple[bool, Optional[str]]:
    """
    Kiểm tra nhân viên có đủ điều kiện đánh giá trong kỳ không:
    1) Trạng thái nằm trong ('Đang làm việc', 'Thử việc').
    2) Thuộc phạm vi phòng ban của kỳ (nếu scope_type == 'department').
    3) Đã vào làm ít nhất EVALUATION_MIN_TENURE_DAYS ngày tính đến period.end_date.
    """
    emp_status = str(employee.get("status") or "").strip()
    if emp_status not in ELIGIBLE_EMPLOYEE_STATUSES:
        return False, f"Trạng thái không đủ điều kiện ({emp_status or 'Chưa rõ'})"

    scope_type = str(period.get("scope_type") or "all").strip().lower()
    scope_value = str(period.get("scope_value") or "").strip()
    emp_dept = str(employee.get("department") or "").strip()
    if scope_type == "department" and emp_dept != scope_value:
        return False, f"Không thuộc phòng ban '{scope_value}'"

    min_days = int(
        min_tenure_days if min_tenure_days is not None else payroll_config.EVALUATION_MIN_TENURE_DAYS
    )
    end_d = _to_date(period.get("end_date"))
    hire_d = _to_date(employee.get("hire_date"))
    if end_d is not None and hire_d is not None:
        tenure = (end_d - hire_d).days
        if tenure < min_days:
            return False, f"Thâm niên chưa đủ {min_days} ngày tính đến cuối kỳ ({max(0, tenure)} ngày)"

    return True, None


def _is_hr_or_admin_employee(employee: Dict[str, Any]) -> bool:
    role_id = employee.get("role_id")
    role_name = str(employee.get("role_name") or "").strip().lower()
    try:
        rid = int(role_id) if role_id is not None else 0
    except Exception:
        rid = 0
    return rid in (1, 2) or role_name in ("admin", "hr")


def assign_evaluator(
    conn: Any,
    employee: Dict[str, Any],
    dept_head_user_by_dept: Optional[Dict[str, Optional[int]]] = None,
) -> Tuple[str, Optional[int]]:
    """
    Phân người chấm theo đúng thứ tự ưu tiên đã chốt:
    (1) Nhân viên có role HR hoặc Admin -> ('admin', None) (chỉ Admin khác chấm).
    (2) Phòng có trưởng phòng hợp lệ (xác thực qua get_managed_department) và trưởng phòng
        KHÔNG phải chính nhân viên này -> ('head', head_user_id).
    (3) Còn lại (gồm cả trưởng phòng, phòng không có trưởng hợp lệ, trưởng phòng đã mất hiệu lực) -> ('hr', None).
    """
    # 1. Nhân viên có role HR hoặc Admin -> nhóm 'admin'
    if _is_hr_or_admin_employee(employee):
        return "admin", None

    emp_dept = str(employee.get("department") or "").strip()
    emp_uid = int(employee["user_id"]) if employee.get("user_id") is not None else None
    emp_id = int(employee["id"]) if employee.get("id") is not None else None

    if not emp_dept:
        return "hr", None

    # 2. Tìm trưởng phòng hợp lệ của emp_dept (dùng cache dept_head_user_by_dept nếu có, hoặc tra DB qua get_managed_department)
    head_uid: Optional[int] = None
    if dept_head_user_by_dept is not None and emp_dept in dept_head_user_by_dept:
        head_uid = dept_head_user_by_dept[emp_dept]
    elif conn is not None:
        try:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT e.`user_id` AS head_user_id
                    FROM `department_heads` dh
                    INNER JOIN `employees` e ON dh.`employee_id` = e.`id`
                    WHERE dh.`department` = %s
                    LIMIT 1
                    """,
                    (emp_dept,),
                )
                row = cursor.fetchone()
                if row and row.get("head_user_id") is not None:
                    cand_uid = int(row["head_user_id"])
                    managed = get_managed_department(conn, cand_uid)
                    if managed and managed.get("department") == emp_dept:
                        head_uid = cand_uid
        except Exception:
            logger.exception("Lỗi tra trưởng phòng hợp lệ cho phòng '%s'", emp_dept)
            head_uid = None

        if dept_head_user_by_dept is not None:
            dept_head_user_by_dept[emp_dept] = head_uid

    if head_uid is not None and (emp_uid is None or head_uid != emp_uid):
        # Đảm bảo không phải chính employee này nếu kiểm tra thêm employee_id
        if emp_id is not None and conn is not None:
            managed_check = get_managed_department(conn, head_uid)
            if managed_check and int(managed_check.get("employee_id") or 0) == emp_id:
                return "hr", None
        return "head", head_uid

    # 3. Còn lại (gồm chính trưởng phòng, phòng chưa có trưởng, trưởng đã mất hiệu lực) -> 'hr'
    return "hr", None


def compute_task_reference_stats(
    conn: Any,
    employee_id: int,
    start_date: Any,
    end_date: Any,
    today: Optional[date] = None,
) -> Dict[str, int]:
    """
    Thống kê công việc đã giao cho nhân viên trong kỳ [start_date, end_date] từ bảng department_tasks.
    CHỈ DÙNG THAM KHẢO cho tiêu chí 'Hoàn thành mục tiêu', KHÔNG tự động tính điểm.
    """
    s_date = _to_date(start_date)
    e_date = _to_date(end_date)
    empty = {
        "total_assigned": 0,
        "completed_on_time": 0,
        "completed_late": 0,
        "overdue_incomplete": 0,
    }
    if conn is None or not employee_id or s_date is None or e_date is None:
        return empty

    ref_today = today or date.today()
    s_iso = s_date.strftime("%Y-%m-%d")
    e_iso = e_date.strftime("%Y-%m-%d")

    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT `due_date`, `status`, `completed_at`
                FROM `department_tasks`
                WHERE `assignee_employee_id` = %s
                  AND `status` != 'Đã hủy'
                  AND `due_date` BETWEEN %s AND %s
                """,
                (int(employee_id), s_iso, e_iso),
            )
            rows = cursor.fetchall() or []
    except Exception:
        logger.exception("Lỗi đọc department_tasks tham khảo cho employee_id=%s", employee_id)
        return empty

    total_assigned = len(rows)
    completed_on_time = 0
    completed_late = 0
    overdue_incomplete = 0
    for r in rows:
        due_d = _to_date(r.get("due_date"))
        st = str(r.get("status") or "").strip()
        if st == "Hoàn thành":
            comp_d = _to_date(r.get("completed_at"))
            if due_d and comp_d and comp_d > due_d:
                completed_late += 1
            else:
                completed_on_time += 1
        else:
            if due_d and due_d < ref_today:
                overdue_incomplete += 1

    return {
        "total_assigned": total_assigned,
        "completed_on_time": completed_on_time,
        "completed_late": completed_late,
        "overdue_incomplete": overdue_incomplete,
    }


def get_evaluator_role_label(evaluator_type: str) -> str:
    et = str(evaluator_type or "").strip().lower()
    if et == "head":
        return "Trưởng phòng ban"
    if et == "admin":
        return "Ban Giám đốc (Admin)"
    return "Phòng Nhân sự (HR)"


def get_grade_label(grade: Optional[str], snapshot: Optional[Dict[str, Any]] = None) -> str:
    if not grade:
        return ""
    g_upper = str(grade).strip().upper()
    rules = (snapshot or {}).get("grades") if isinstance(snapshot, dict) else None
    if not isinstance(rules, list) or not rules:
        rules = list(payroll_config.PERFORMANCE_GRADES)
    for r in rules:
        if str(r.get("grade") or "").strip().upper() == g_upper:
            return str(r.get("label") or "")
    return ""
