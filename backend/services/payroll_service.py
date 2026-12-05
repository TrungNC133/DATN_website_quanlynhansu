"""
Dịch vụ tính công, tính tăng ca (Overtime) và tính lương (thuần số nguyên VND và Decimal, không dùng float).
"""
from datetime import date, datetime, time, timedelta
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Dict, Iterable, List, Optional, Set, Tuple

from fastapi import HTTPException

from backend.config.payroll_config import (
    DEPENDENT_DEDUCTION,
    EMPLOYEE_INSURANCE_RATE,
    INSURANCE_SALARY_CAP,
    KPI_BONUS_TAXABLE,
    KPI_GRADE_FACTORS,
    LUNCH_BREAK_END_MINUTES,
    LUNCH_BREAK_START_MINUTES,
    MAX_REWARD_AMOUNT,
    OT_MONTHLY_WARNING_HOURS,
    OT_RATE_BY_TYPE,
    OT_ROUNDING_STEP_HOURS,
    OT_TYPE_HOLIDAY,
    OT_TYPE_WEEKDAY,
    OT_TYPE_WEEKLY_OFF,
    PERSONAL_DEDUCTION,
    RECORD_TYPE_DISCIPLINE,
    RECORD_TYPE_REWARD,
    REWARD_FORM_CASH,
    STANDARD_HOURS_PER_DAY,
    STANDARD_WORK_DAYS,
    TAX_BRACKETS,
    VALID_FORMS_BY_RECORD_TYPE,
    WEEKLY_OFF_WEEKDAY,
)

NON_WORKING_STATUSES = {"Vắng mặt", "Nghỉ có phép", "--:--:--"}


def round_vnd(amount: Decimal) -> int:
    """Làm tròn về đồng (số nguyên VND) theo quy tắc ROUND_HALF_UP."""
    return int(amount.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def _parse_date(raw_date: Any) -> Optional[date]:
    if raw_date is None:
        return None
    if isinstance(raw_date, datetime):
        return raw_date.date()
    if isinstance(raw_date, date):
        return raw_date
    d_str = str(raw_date).strip()[:10]
    if not d_str:
        return None
    try:
        return datetime.strptime(d_str, "%Y-%m-%d").date()
    except ValueError:
        return None


def _normalize_holidays(holidays: Optional[Iterable[Any]]) -> Set[str]:
    result: Set[str] = set()
    if not holidays:
        return result
    for item in holidays:
        raw = item.get("date") if isinstance(item, dict) else item
        parsed = _parse_date(raw)
        if parsed is not None:
            result.add(parsed.strftime("%Y-%m-%d"))
    return result


def _time_to_minutes(raw_time: Any) -> Optional[int]:
    if raw_time is None:
        return None
    if isinstance(raw_time, timedelta):
        total_sec = int(raw_time.total_seconds())
        if total_sec < 0:
            return None
        return total_sec // 60
    if isinstance(raw_time, time):
        return raw_time.hour * 60 + raw_time.minute
    t_str = str(raw_time).strip()
    if not t_str:
        return None
    parts = t_str.split(":")
    if len(parts) < 2:
        return None
    try:
        return int(parts[0]) * 60 + int(parts[1])
    except ValueError:
        return None


def determine_ot_type(
    work_date: Any,
    holidays: Optional[Iterable[Any]] = None,
) -> str:
    """
    Tự động xác định loại ngày tăng ca từ work_date:
    - Ưu tiên Ngày lễ (nằm trong danh sách holidays) hơn Chủ nhật.
    - Tiếp theo là Ngày nghỉ hằng tuần (Chủ nhật).
    - Còn lại là Ngày thường.
    """
    parsed = _parse_date(work_date)
    if parsed is None:
        raise ValueError("work_date không hợp lệ (cần định dạng YYYY-MM-DD)")

    holiday_set = _normalize_holidays(holidays)
    d_str = parsed.strftime("%Y-%m-%d")
    if d_str in holiday_set:
        return OT_TYPE_HOLIDAY
    if parsed.weekday() == WEEKLY_OFF_WEEKDAY:
        return OT_TYPE_WEEKLY_OFF
    return OT_TYPE_WEEKDAY


def calculate_actual_overtime_hours(
    ot_type: str,
    check_in_time: Any,
    check_out_time: Any,
) -> Dict[str, Any]:
    """
    Tính giờ tăng ca thực tế từ chấm công theo luật Flexible Time:
    - Thiếu check-in/check-out hoặc check-out <= check-in (kể cả ca qua đêm): 0 giờ + cảnh báo 'Thiếu chấm công'.
    - Giờ làm thực tế = (check_out - check_in) trừ phần giao với khung nghỉ trưa (LUNCH_BREAK_START..END).
    - Ngày thường: giờ tăng ca = max(0, giờ làm thực tế - STANDARD_HOURS_PER_DAY).
    - Ngày nghỉ hằng tuần / Ngày lễ: giờ tăng ca = toàn bộ giờ làm thực tế (đã trừ nghỉ trưa).
    - Làm tròn XUỐNG theo bước OT_ROUNDING_STEP_HOURS (0.5 giờ).
    """
    in_min = _time_to_minutes(check_in_time)
    out_min = _time_to_minutes(check_out_time)
    if in_min is None or out_min is None or out_min <= in_min:
        return {
            "worked_hours": Decimal("0"),
            "actual_hours": Decimal("0"),
            "warning": "Thiếu chấm công",
        }

    lunch_overlap = max(
        0,
        min(out_min, LUNCH_BREAK_END_MINUTES) - max(in_min, LUNCH_BREAK_START_MINUTES),
    )
    worked_minutes = max(0, (out_min - in_min) - lunch_overlap)
    worked_hours = Decimal(worked_minutes) / Decimal("60")

    if ot_type == OT_TYPE_WEEKDAY:
        raw_ot = max(Decimal("0"), worked_hours - Decimal(STANDARD_HOURS_PER_DAY))
    else:
        raw_ot = worked_hours

    step = OT_ROUNDING_STEP_HOURS
    actual_hours = (raw_ot // step) * step if raw_ot > 0 else Decimal("0")

    return {
        "worked_hours": worked_hours,
        "actual_hours": actual_hours,
        "warning": None,
    }


def calculate_overtime_day_pay(
    base_salary: int,
    payable_hours: Decimal,
    ot_type: str,
    standard_days: int = STANDARD_WORK_DAYS,
) -> Dict[str, int]:
    """
    Tính tiền tăng ca và phần miễn thuế cho 1 ngày tăng ca:
    1. ot_pay_ngày = base_salary * giờ * hệ số / (standard_days * STANDARD_HOURS_PER_DAY)
    2. normal_pay_ngày = base_salary * giờ / (standard_days * STANDARD_HOURS_PER_DAY)
    3. ot_exempt_ngày = ot_pay_ngày - normal_pay_ngày
    """
    if standard_days <= 0:
        raise ValueError("standard_days phải lớn hơn 0")
    if ot_type not in OT_RATE_BY_TYPE:
        raise ValueError(f"Loại tăng ca không hợp lệ: {ot_type}")

    hours = Decimal(str(payable_hours))
    clean_base = max(0, int(base_salary))
    if hours <= 0 or clean_base <= 0:
        return {"ot_pay": 0, "normal_pay": 0, "ot_exempt": 0}

    denom = Decimal(int(standard_days) * STANDARD_HOURS_PER_DAY)
    rate = OT_RATE_BY_TYPE[ot_type]

    ot_pay = round_vnd(Decimal(clean_base) * hours * rate / denom)
    normal_pay = round_vnd(Decimal(clean_base) * hours / denom)
    ot_exempt = ot_pay - normal_pay

    return {
        "ot_pay": ot_pay,
        "normal_pay": normal_pay,
        "ot_exempt": ot_exempt,
    }


def summarize_overtime_for_period(
    *,
    base_salary: int,
    overtime_requests: List[Dict[str, Any]],
    attendance_by_date: Dict[str, Dict[str, Any]],
    holidays: Optional[Iterable[Any]] = None,
    standard_days: int = STANDARD_WORK_DAYS,
) -> Dict[str, Any]:
    """
    Tổng hợp toàn bộ tăng ca trong kỳ lương của 1 nhân viên:
    - Chỉ tính tiền những đơn có status == 'Approved'.
    - Giờ tính tiền = min(approved_hours, giờ tăng ca thực tế từ chấm công).
    - Nếu thiếu chấm công/check-out -> giờ thực tế = 0 và gắn cảnh báo 'Thiếu chấm công'.
    - Nếu tổng giờ tăng ca đã duyệt trong tháng > OT_MONTHLY_WARNING_HOURS -> gắn cảnh báo.
    """
    total_approved_hours = Decimal("0")
    total_payable_hours = Decimal("0")
    total_ot_pay = 0
    total_ot_exempt = 0
    ot_detail: List[Dict[str, Any]] = []
    warnings: List[str] = []
    has_missing_att = False

    for req in overtime_requests:
        if str(req.get("status") or "").strip() != "Approved":
            continue

        parsed = _parse_date(req.get("work_date"))
        if parsed is None:
            continue
        d_str = parsed.strftime("%Y-%m-%d")

        ot_type = req.get("ot_type") or determine_ot_type(d_str, holidays)
        raw_approved = (
            req.get("approved_hours")
            if req.get("approved_hours") is not None
            else req.get("requested_hours", 0)
        )
        approved_hours = max(Decimal("0"), Decimal(str(raw_approved or 0)))
        total_approved_hours += approved_hours

        att = attendance_by_date.get(d_str)
        actual_res = calculate_actual_overtime_hours(
            ot_type=ot_type,
            check_in_time=att.get("check_in_time") if att else None,
            check_out_time=att.get("check_out_time") if att else None,
        )
        if actual_res["warning"]:
            has_missing_att = True

        actual_hours: Decimal = actual_res["actual_hours"]
        payable_hours = min(approved_hours, actual_hours)

        pay_res = calculate_overtime_day_pay(
            base_salary=base_salary,
            payable_hours=payable_hours,
            ot_type=ot_type,
            standard_days=standard_days,
        )

        total_payable_hours += payable_hours
        total_ot_pay += pay_res["ot_pay"]
        total_ot_exempt += pay_res["ot_exempt"]

        ot_detail.append(
            {
                "work_date": d_str,
                "ot_type": ot_type,
                "approved_hours": str(approved_hours),
                "actual_hours": str(actual_hours),
                "payable_hours": str(payable_hours),
                "ot_pay": pay_res["ot_pay"],
                "ot_exempt": pay_res["ot_exempt"],
                "warning": actual_res["warning"],
            }
        )

    if has_missing_att:
        warnings.append("Thiếu chấm công")
    if total_approved_hours > OT_MONTHLY_WARNING_HOURS:
        warnings.append(f"Vượt {int(OT_MONTHLY_WARNING_HOURS)} giờ")

    return {
        "ot_hours": total_payable_hours,
        "approved_ot_hours": total_approved_hours,
        "ot_pay": total_ot_pay,
        "ot_exempt": total_ot_exempt,
        "ot_detail": ot_detail,
        "warnings": warnings,
    }


def validate_reward_discipline_record(
    *,
    record_type: str,
    form: str,
    title: str,
    amount: int = 0,
    effective_month: Optional[int] = None,
    effective_year: Optional[int] = None,
    employee_id: Optional[int] = None,
    actor_employee_id: Optional[int] = None,
    is_month_finalized: bool = False,
) -> Dict[str, Any]:
    """
    Kiểm tra quy tắc nghiệp vụ cho bản ghi Khen thưởng / Kỷ luật:
    - Không được tự tạo bản ghi cho chính mình.
    - Loại và hình thức phải nằm trong danh mục hợp lệ trong payroll_config.py.
    - Kỷ luật tuyệt đối không có số tiền (amount phải bằng 0).
    - Thưởng tiền bắt buộc có amount > 0 (<= MAX_REWARD_AMOUNT), effective_month/year hợp lệ và tháng chưa chốt lương.
    - Các hình thức khác (Giấy khen, Danh hiệu) không có amount (phải bằng 0).
    """
    if record_type not in VALID_FORMS_BY_RECORD_TYPE:
        raise ValueError(f"Loại hồ sơ không hợp lệ: {record_type}")

    valid_forms = VALID_FORMS_BY_RECORD_TYPE[record_type]
    if form not in valid_forms:
        raise ValueError(f"Hình thức '{form}' không hợp lệ cho loại '{record_type}'")

    clean_title = (title or "").strip()
    if not clean_title:
        raise ValueError("Nội dung ngắn (title) không được để trống")

    if (
        employee_id is not None
        and actor_employee_id is not None
        and int(employee_id) == int(actor_employee_id)
    ):
        raise ValueError("Không được tự tạo bản ghi khen thưởng/kỷ luật cho chính mình")

    clean_amount = int(amount or 0)
    if clean_amount < 0:
        raise ValueError("Số tiền không được âm")

    if record_type == RECORD_TYPE_DISCIPLINE:
        if clean_amount > 0:
            raise ValueError("Kỷ luật không được phạt tiền hoặc trừ lương (số tiền phải bằng 0)")
        return {
            "amount": 0,
            "effective_month": None,
            "effective_year": None,
            "is_cash_reward": False,
        }

    # Khen thưởng
    if form == REWARD_FORM_CASH:
        if clean_amount <= 0:
            raise ValueError("Hình thức 'Thưởng tiền' bắt buộc có số tiền lớn hơn 0")
        if clean_amount > MAX_REWARD_AMOUNT:
            raise ValueError(
                f"Số tiền thưởng ({clean_amount:,} VND) vượt giới hạn tối đa ({MAX_REWARD_AMOUNT:,} VND)"
            )
        if effective_month is None or effective_year is None:
            raise ValueError("Hình thức 'Thưởng tiền' bắt buộc chọn tháng và năm tính lương")
        m_val = int(effective_month)
        y_val = int(effective_year)
        if not (1 <= m_val <= 12) or not (2020 <= y_val <= 2100):
            raise ValueError("Tháng/năm áp dụng tính lương không hợp lệ")
        if is_month_finalized:
            raise ValueError(
                f"Tháng {m_val:02d}/{y_val} đã chốt lương, không thể tạo hoặc sửa thưởng tiền"
            )
        return {
            "amount": clean_amount,
            "effective_month": m_val,
            "effective_year": y_val,
            "is_cash_reward": True,
        }

    # Khen thưởng phi tiền tệ (Giấy khen, Danh hiệu)
    if clean_amount > 0:
        raise ValueError(f"Hình thức '{form}' không có số tiền (chỉ 'Thưởng tiền' mới nhập số tiền)")
    return {
        "amount": 0,
        "effective_month": None,
        "effective_year": None,
        "is_cash_reward": False,
    }


def validate_reward_discipline_action(
    *,
    action: str,
    current_status: str,
    employee_id: int,
    actor_employee_id: Optional[int],
    actor_is_admin: bool,
    is_creator: bool = False,
    review_note: Optional[str] = None,
    is_cash_reward: bool = False,
    is_month_finalized: bool = False,
) -> None:
    """
    Kiểm tra quy tắc duyệt / từ chối / sửa / hủy bản ghi Khen thưởng & Kỷ luật:
    - Không ai được duyệt/từ chối/hủy bản ghi liên quan đến chính mình.
    - Thưởng tiền thuộc tháng đã chốt lương: cấm duyệt, từ chối, sửa, hủy.
    - Reject bắt buộc có lý do; Admin hủy bản ghi Approved bắt buộc có lý do.
    """
    if actor_employee_id is not None and int(employee_id) == int(actor_employee_id):
        raise ValueError("Không được tự xử lý bản ghi khen thưởng/kỷ luật của chính mình")

    if is_cash_reward and is_month_finalized:
        raise ValueError("Tháng tính lương đã chốt, không thể duyệt, sửa hoặc hủy khoản thưởng tiền này")

    if action == "approve":
        if not actor_is_admin:
            raise ValueError("Chỉ Admin mới có quyền phê duyệt bản ghi khen thưởng/kỷ luật")
        if current_status != "Pending":
            raise ValueError(f"Chỉ được duyệt bản ghi đang Pending (hiện tại: {current_status})")
    elif action == "reject":
        if not actor_is_admin:
            raise ValueError("Chỉ Admin mới có quyền từ chối bản ghi khen thưởng/kỷ luật")
        if current_status != "Pending":
            raise ValueError(f"Chỉ được từ chối bản ghi đang Pending (hiện tại: {current_status})")
        if not (review_note or "").strip():
            raise ValueError("Từ chối bắt buộc nhập lý do")
    elif action == "edit":
        if current_status != "Pending":
            raise ValueError("Chỉ được sửa bản ghi đang ở trạng thái Pending")
        if not (is_creator or actor_is_admin):
            raise ValueError("Chỉ người tạo hoặc Admin mới có quyền sửa bản ghi đang Pending")
    elif action == "cancel":
        if current_status == "Pending":
            if not (is_creator or actor_is_admin):
                raise ValueError("Chỉ người tạo hoặc Admin mới có quyền hủy bản ghi đang Pending")
        elif current_status == "Approved":
            if not actor_is_admin:
                raise ValueError("Bản ghi đã Approved chỉ Admin mới được phép hủy")
            if not (review_note or "").strip():
                raise ValueError("Hủy bản ghi đã duyệt bắt buộc nhập lý do")
        else:
            raise ValueError(f"Không thể hủy bản ghi ở trạng thái '{current_status}'")
    else:
        raise ValueError(f"Hành động không hợp lệ: {action}")


def summarize_rewards_for_period(
    *,
    reward_records: List[Dict[str, Any]],
    year: int,
    month: int,
) -> Dict[str, Any]:
    """
    Tổng hợp thưởng tiền trong kỳ lương (month/year) cho 1 nhân viên:
    - Chỉ lấy: record_type == 'Khen thưởng', form == 'Thưởng tiền', status == 'Approved', đúng effective_month/year.
    - Tách riêng reward_pay (is_taxable = True) và reward_pay_nontaxable (is_taxable = False).
    - Đếm pending_cash_rewards (status == 'Pending', cùng kỳ) để cảnh báo trên bảng lương.
    - Bản ghi Kỷ luật không bao giờ ảnh hưởng đến tiền lương.
    """
    reward_pay = 0
    reward_pay_nontaxable = 0
    reward_detail: List[Dict[str, Any]] = []
    pending_count = 0

    for rec in reward_records:
        if str(rec.get("record_type") or "").strip() != RECORD_TYPE_REWARD:
            continue
        if str(rec.get("form") or "").strip() != REWARD_FORM_CASH:
            continue
        eff_y = rec.get("effective_year")
        eff_m = rec.get("effective_month")
        if eff_y is None or eff_m is None:
            continue
        if int(eff_y) != int(year) or int(eff_m) != int(month):
            continue

        st = str(rec.get("status") or "").strip()
        if st == "Pending":
            pending_count += 1
            continue
        if st != "Approved":
            continue

        amt = max(0, int(rec.get("amount") or 0))
        if amt <= 0:
            continue

        is_taxable = bool(rec.get("is_taxable", True))
        if is_taxable:
            reward_pay += amt
        else:
            reward_pay_nontaxable += amt

        raw_date = rec.get("record_date")
        date_str = (
            raw_date.strftime("%Y-%m-%d")
            if hasattr(raw_date, "strftime")
            else str(raw_date or "")[:10]
        )
        reward_detail.append(
            {
                "record_date": date_str,
                "title": str(rec.get("title") or "").strip(),
                "amount": amt,
                "is_taxable": is_taxable,
            }
        )

    return {
        "reward_pay": reward_pay,
        "reward_pay_nontaxable": reward_pay_nontaxable,
        "reward_detail": reward_detail,
        "pending_cash_rewards": pending_count,
    }


def calculate_employee_insurance(
    base_salary: int,
    has_insurance: bool,
    insurance_cap: int = INSURANCE_SALARY_CAP,
    insurance_rate: Decimal = EMPLOYEE_INSURANCE_RATE,
) -> int:
    """
    Tính bảo hiểm NLĐ đóng trên lương cơ bản hợp đồng (tối đa bằng trần),
    không phụ thuộc số ngày công trong tháng và không cộng tiền tăng ca.
    """
    if not has_insurance or base_salary <= 0:
        return 0
    insurable_base = min(int(base_salary), int(insurance_cap))
    return round_vnd(Decimal(insurable_base) * insurance_rate)


def calculate_progressive_tax(
    taxable_income: int,
    brackets: Optional[List[Any]] = None,
) -> int:
    """
    Tính thuế TNCN lũy tiến từng phần bằng vòng lặp qua danh sách bậc thuế trong config.
    Nếu taxable_income <= 0 thì trả về 0.
    """
    income = int(taxable_income)
    if income <= 0:
        return 0

    schedule = brackets if brackets is not None else TAX_BRACKETS
    total_tax = Decimal("0")
    lower_bound = 0

    for upper_bound, rate in schedule:
        if income <= lower_bound:
            break
        if upper_bound is None:
            taxable_in_bracket = income - lower_bound
        else:
            taxable_in_bracket = min(income, int(upper_bound)) - lower_bound

        if taxable_in_bracket > 0:
            total_tax += Decimal(taxable_in_bracket) * rate

        if upper_bound is None:
            break
        lower_bound = int(upper_bound)

    return round_vnd(total_tax)


def calculate_kpi_for_period(
    kpi_bonus_base: int,
    kpi_forms: List[Dict[str, Any]],
    grade_factors: Optional[Dict[str, Decimal]] = None,
) -> Dict[str, Any]:
    """
    Tính thưởng KPI cho 1 nhân viên trong kỳ lương từ các phiếu đánh giá 'Đã nộp'
    thuộc kỳ đánh giá 'Đã chốt' áp dụng vào tháng lương đó:
    - kpi_pay mỗi kỳ = làm tròn half-up (kpi_bonus_base * hệ số xếp loại).
    - Khử trùng theo period_id để 1 nhân viên không nhận thưởng KPI của cùng 1 kỳ đánh giá 2 lần.
    """
    clean_base = max(0, int(kpi_bonus_base or 0))
    factors = grade_factors if grade_factors is not None else KPI_GRADE_FACTORS
    total_kpi_pay = 0
    kpi_detail: List[Dict[str, Any]] = []
    seen_periods: Set[int] = set()

    for form in (kpi_forms or []):
        if str(form.get("status") or "Đã nộp").strip() != "Đã nộp":
            continue
        p_id_raw = form.get("period_id")
        if p_id_raw is not None:
            p_id = int(p_id_raw)
            if p_id in seen_periods:
                continue
            seen_periods.add(p_id)
        else:
            p_id = None

        grade = str(form.get("grade") or "").strip().upper()
        factor = Decimal(str(factors.get(grade, Decimal("0.0"))))
        amount = round_vnd(Decimal(clean_base) * factor) if clean_base > 0 and factor > 0 else 0
        total_kpi_pay += amount
        kpi_detail.append(
            {
                "period_id": p_id,
                "period_name": str(form.get("period_name") or ""),
                "grade": grade,
                "kpi_bonus_base": clean_base,
                "factor": float(factor),
                "amount": amount,
            }
        )

    return {
        "kpi_pay": total_kpi_pay,
        "kpi_detail": kpi_detail,
    }


def calculate_payroll_item(
    *,
    base_salary: int,
    work_days: int,
    standard_days: int = STANDARD_WORK_DAYS,
    allowance: int = 0,
    ot_pay: int = 0,
    ot_exempt: int = 0,
    bonus: int = 0,
    reward_pay: int = 0,
    reward_pay_nontaxable: int = 0,
    kpi_pay: int = 0,
    deduction: int = 0,
    dependents_count: int = 0,
    has_insurance: bool = True,
) -> Dict[str, int]:
    """
    Công thức tính lương chuẩn (tất cả giá trị tiền là int VND):
    1. base_pay = base_salary * work_days / standard_days (work_days giới hạn trong 0..standard_days)
    2. gross = base_pay + allowance + ot_pay + bonus + reward_pay + reward_pay_nontaxable + kpi_pay - deduction
    3. insurance = min(base_salary, INSURANCE_SALARY_CAP) * EMPLOYEE_INSURANCE_RATE (chỉ tính trên base_salary, KHÔNG cộng kpi_pay)
    4. taxable_income = max(0, gross - ot_exempt - reward_pay_nontaxable - kpi_nontax - insurance - PERSONAL_DEDUCTION - DEPENDENT_DEDUCTION * dependents_count)
    5. tax = lũy tiến từng bậc trên taxable_income (<= 0 thì 0)
    6. net_pay = gross - insurance - tax
    """
    if standard_days <= 0:
        raise ValueError("standard_days phải lớn hơn 0")

    clean_base_salary = max(0, int(base_salary))
    clean_std_days = int(standard_days)
    capped_work_days = min(max(int(work_days), 0), clean_std_days)
    clean_allowance = max(0, int(allowance))
    clean_ot_pay = max(0, int(ot_pay))
    clean_ot_exempt = min(max(0, int(ot_exempt)), clean_ot_pay)
    clean_bonus = max(0, int(bonus))
    clean_reward_pay = max(0, int(reward_pay))
    clean_reward_nontax = max(0, int(reward_pay_nontaxable))
    clean_kpi_pay = max(0, int(kpi_pay))
    clean_deduction = max(0, int(deduction))
    clean_dependents = max(0, int(dependents_count))

    base_pay = round_vnd(
        Decimal(clean_base_salary) * Decimal(capped_work_days) / Decimal(clean_std_days)
    )
    gross = (
        base_pay
        + clean_allowance
        + clean_ot_pay
        + clean_bonus
        + clean_reward_pay
        + clean_reward_nontax
        + clean_kpi_pay
        - clean_deduction
    )
    insurance = calculate_employee_insurance(
        base_salary=clean_base_salary,
        has_insurance=bool(has_insurance),
    )

    kpi_nontax = 0 if KPI_BONUS_TAXABLE else clean_kpi_pay
    raw_taxable = (
        gross
        - clean_ot_exempt
        - clean_reward_nontax
        - kpi_nontax
        - insurance
        - PERSONAL_DEDUCTION
        - (DEPENDENT_DEDUCTION * clean_dependents)
    )
    taxable_income = max(0, raw_taxable)
    tax = calculate_progressive_tax(taxable_income)
    net_pay = gross - insurance - tax

    return {
        "work_days": capped_work_days,
        "standard_days": clean_std_days,
        "base_pay": base_pay,
        "allowance": clean_allowance,
        "ot_pay": clean_ot_pay,
        "ot_exempt": clean_ot_exempt,
        "bonus": clean_bonus,
        "reward_pay": clean_reward_pay,
        "reward_pay_nontaxable": clean_reward_nontax,
        "kpi_pay": clean_kpi_pay,
        "deduction": clean_deduction,
        "gross": gross,
        "insurance": insurance,
        "taxable_income": taxable_income,
        "tax": tax,
        "net_pay": net_pay,
    }


def count_work_days_from_attendances(
    attendance_rows: List[Dict[str, Any]],
    standard_days: int = STANDARD_WORK_DAYS,
    holidays: Optional[Iterable[Any]] = None,
    year: Optional[int] = None,
    month: Optional[int] = None,
    paid_leave_ranges: Optional[Iterable[Dict[str, Any]]] = None,
) -> int:
    """
    Đếm số công thực tế trong tháng từ bảng `attendances` + `holidays` + đơn nghỉ phép có lương đã duyệt:
    - Ngày Chủ nhật và ngày nằm trong `holidays` KHÔNG đếm vào dòng chấm công thường (tránh tính 2 lần với tăng ca).
    - Ngày trong `holidays` rơi vào Thứ 2 - Thứ 7 tự cộng 1 công nghỉ lễ có lương (dù không chấm công).
    - Ngày trong đơn nghỉ phép có lương (`is_paid = 1`, `status = 'Approved'`) rơi vào Thứ 2 - Thứ 7 tự cộng 1 công có lương.
    - Mỗi ngày chỉ tính tối đa 1 lần (không cộng trùng giữa chấm công, lễ, phép) và tổng công không vượt quá `standard_days`.
    """
    holiday_set = _normalize_holidays(holidays)
    worked_dates: Set[str] = set()

    for row in attendance_rows:
        check_in = row.get("check_in_time")
        status = str(row.get("status") or "").strip()
        if not check_in or status in NON_WORKING_STATUSES:
            continue

        parsed = _parse_date(row.get("date"))
        if parsed is None:
            continue
        if year is not None and parsed.year != year:
            continue
        if month is not None and parsed.month != month:
            continue

        d_str = parsed.strftime("%Y-%m-%d")
        # Loại trừ Chủ nhật và ngày lễ khỏi dòng chấm công thường để tránh tính hai lần
        if parsed.weekday() == WEEKLY_OFF_WEEKDAY or d_str in holiday_set:
            continue
        worked_dates.add(d_str)

    # Cộng 1 công nghỉ lễ có lương cho mỗi ngày lễ rơi vào Thứ 2 - Thứ 7
    paid_holiday_dates: Set[str] = set()
    for h_str in holiday_set:
        parsed_h = _parse_date(h_str)
        if parsed_h is None:
            continue
        if year is not None and parsed_h.year != year:
            continue
        if month is not None and parsed_h.month != month:
            continue
        if parsed_h.weekday() != WEEKLY_OFF_WEEKDAY:
            paid_holiday_dates.add(h_str)

    # Cộng 1 công nghỉ phép có lương cho mỗi ngày T2 - T7 thuộc đơn nghỉ phép Approved & is_paid=True
    paid_leave_dates: Set[str] = set()
    if paid_leave_ranges:
        for lv in paid_leave_ranges:
            if not isinstance(lv, dict):
                continue
            if "status" in lv and str(lv.get("status") or "").strip() != "Approved":
                continue
            if "is_paid" in lv and not bool(lv.get("is_paid")):
                continue
            s_date = _parse_date(lv.get("start_date"))
            e_date = _parse_date(lv.get("end_date"))
            if s_date is None or e_date is None or e_date < s_date:
                continue
            curr = s_date
            while curr <= e_date:
                if (
                    (year is None or curr.year == year)
                    and (month is None or curr.month == month)
                    and curr.weekday() != WEEKLY_OFF_WEEKDAY
                ):
                    paid_leave_dates.add(curr.strftime("%Y-%m-%d"))
                curr += timedelta(days=1)

    all_paid_dates = worked_dates | paid_holiday_dates | paid_leave_dates
    return min(len(all_paid_dates), int(standard_days))


def _extract_year_month(date_or_year_month: Any) -> Tuple[Optional[int], Optional[int]]:
    if date_or_year_month is None:
        return None, None
    if isinstance(date_or_year_month, (tuple, list)) and len(date_or_year_month) == 2:
        a, b = int(date_or_year_month[0]), int(date_or_year_month[1])
        # Hỗ trợ cả (year, month) và (month, year) dựa vào giá trị > 12
        if a > 12 and 1 <= b <= 12:
            return a, b
        if b > 12 and 1 <= a <= 12:
            return b, a
        return a, b
    parsed = _parse_date(date_or_year_month)
    if parsed is not None:
        return parsed.year, parsed.month
    return None, None


def is_month_finalized(conn_or_cursor: Any, date_or_year_month: Any) -> Tuple[bool, Optional[int], Optional[int]]:
    """
    Hàm dùng chung kiểm tra tháng/năm đã có kỳ lương trạng thái 'Đã chốt' hay chưa.
    Trả về (is_finalized, year, month).
    """
    year, month = _extract_year_month(date_or_year_month)
    if year is None or month is None or conn_or_cursor is None:
        return False, year, month

    if hasattr(conn_or_cursor, "execute") and hasattr(conn_or_cursor, "fetchone"):
        conn_or_cursor.execute(
            "SELECT `status` FROM `payroll_periods` WHERE `month` = %s AND `year` = %s LIMIT 1",
            (int(month), int(year)),
        )
        row = conn_or_cursor.fetchone()
    else:
        with conn_or_cursor.cursor() as cursor:
            cursor.execute(
                "SELECT `status` FROM `payroll_periods` WHERE `month` = %s AND `year` = %s LIMIT 1",
                (int(month), int(year)),
            )
            row = cursor.fetchone()

    return bool(row and str(row.get("status") or "").strip() == "Đã chốt"), int(year), int(month)


def ensure_month_not_finalized(conn_or_cursor: Any, date_or_year_month: Any) -> None:
    """Chặn thao tác (409) nếu ngày/tháng thuộc kỳ lương đã chốt."""
    finalized, year, month = is_month_finalized(conn_or_cursor, date_or_year_month)
    if finalized and year is not None and month is not None:
        raise HTTPException(
            status_code=409,
            detail=f"Tháng {month:02d}/{year} đã chốt lương, hãy mở lại kỳ lương nếu cần sửa",
        )
