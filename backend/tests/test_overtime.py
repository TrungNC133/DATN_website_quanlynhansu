"""
Unit test Giai đoạn 1 cho chức năng Tăng ca (Overtime) theo luật Giờ linh hoạt (Flexible Time):
- Nghỉ trưa cố định: 12:00 - 13:30 (90 phút) cho mọi loại ngày.
- Giờ làm chuẩn: 8 giờ/ngày.
- Tránh tính 2 lần công Chủ nhật & Ngày lễ; tự cộng 1 công nghỉ lễ có lương cho lễ T2-T7.
"""
from decimal import Decimal

from backend.config.payroll_config import (
    OT_TYPE_HOLIDAY,
    OT_TYPE_WEEKDAY,
    OT_TYPE_WEEKLY_OFF,
    STANDARD_WORK_DAYS,
)
from backend.services.payroll_service import (
    calculate_actual_overtime_hours,
    calculate_overtime_day_pay,
    calculate_payroll_item,
    count_work_days_from_attendances,
    determine_ot_type,
    summarize_overtime_for_period,
)


def test_weekday_flexible_0800_to_1945_approved_3h():
    """Ngày thường, duyệt 3h, 08:00-19:45 -> giờ làm 10.25, OT thực tế 2.0, tính tiền 2.0."""
    res = calculate_actual_overtime_hours(OT_TYPE_WEEKDAY, "08:00:00", "19:45:00")
    assert res["worked_hours"] == Decimal("10.25")
    assert res["actual_hours"] == Decimal("2.0")
    assert res["warning"] is None

    summary = summarize_overtime_for_period(
        base_salary=20_000_000,
        overtime_requests=[
            {"work_date": "2026-11-10", "approved_hours": Decimal("3.0"), "status": "Approved"}
        ],
        attendance_by_date={
            "2026-11-10": {"check_in_time": "08:00:00", "check_out_time": "19:45:00"}
        },
    )
    assert summary["ot_hours"] == Decimal("2.0")


def test_weekday_flexible_0800_to_2100_capped_by_approved_3h():
    """Ngày thường, duyệt 3h, 08:00-21:00 -> giờ làm 11.5, OT thực tế 3.5, tính tiền 3.0."""
    res = calculate_actual_overtime_hours(OT_TYPE_WEEKDAY, "08:00:00", "21:00:00")
    assert res["worked_hours"] == Decimal("11.5")
    assert res["actual_hours"] == Decimal("3.5")

    summary = summarize_overtime_for_period(
        base_salary=20_000_000,
        overtime_requests=[
            {"work_date": "2026-11-11", "approved_hours": Decimal("3.0"), "status": "Approved"}
        ],
        attendance_by_date={
            "2026-11-11": {"check_in_time": "08:00:00", "check_out_time": "21:00:00"}
        },
    )
    assert summary["ot_hours"] == Decimal("3.0")


def test_weekday_flexible_0900_to_1830_zero_overtime_even_if_approved():
    """Ngày thường 09:00-18:30 -> giờ làm 8.0, tăng ca 0, tính tiền 0 dù có đơn Approved."""
    res = calculate_actual_overtime_hours(OT_TYPE_WEEKDAY, "09:00:00", "18:30:00")
    assert res["worked_hours"] == Decimal("8.0")
    assert res["actual_hours"] == Decimal("0")

    summary = summarize_overtime_for_period(
        base_salary=20_000_000,
        overtime_requests=[
            {"work_date": "2026-11-12", "approved_hours": Decimal("2.0"), "status": "Approved"}
        ],
        attendance_by_date={
            "2026-11-12": {"check_in_time": "09:00:00", "check_out_time": "18:30:00"}
        },
    )
    assert summary["ot_hours"] == Decimal("0")
    assert summary["ot_pay"] == 0


def test_sunday_0800_to_1700_minus_lunch_1200_1330_equals_7_5h():
    """Chủ nhật, duyệt 8h, 08:00-17:00 (trừ 1.5h nghỉ trưa 12:00-13:30) -> giờ làm 7.5, tính tiền 7.5."""
    # 2026-11-15 là Chủ nhật
    assert determine_ot_type("2026-11-15") == OT_TYPE_WEEKLY_OFF

    res = calculate_actual_overtime_hours(OT_TYPE_WEEKLY_OFF, "08:00:00", "17:00:00")
    assert res["worked_hours"] == Decimal("7.5")
    assert res["actual_hours"] == Decimal("7.5")

    summary = summarize_overtime_for_period(
        base_salary=20_000_000,
        overtime_requests=[
            {"work_date": "2026-11-15", "approved_hours": Decimal("8.0"), "status": "Approved"}
        ],
        attendance_by_date={
            "2026-11-15": {"check_in_time": "08:00:00", "check_out_time": "17:00:00"}
        },
    )
    assert summary["ot_hours"] == Decimal("7.5")


def test_missing_checkout_or_no_attendance_gives_zero_and_warning():
    """Thiếu check-out, không có chấm công hoặc ca qua đêm -> 0 giờ + cảnh báo 'Thiếu chấm công'."""
    for cin, cout in [(None, None), ("08:00:00", None), ("22:00:00", "02:00:00")]:
        res = calculate_actual_overtime_hours(OT_TYPE_WEEKDAY, cin, cout)
        assert res["actual_hours"] == Decimal("0")
        assert res["warning"] == "Thiếu chấm công"

    summary = summarize_overtime_for_period(
        base_salary=20_000_000,
        overtime_requests=[
            {"work_date": "2026-11-10", "approved_hours": Decimal("3.0"), "status": "Approved"}
        ],
        attendance_by_date={},
    )
    assert summary["ot_hours"] == Decimal("0")
    assert summary["ot_pay"] == 0
    assert "Thiếu chấm công" in summary["warnings"]


def test_unapproved_or_no_request_gives_zero_pay():
    """Chấm công về muộn nhưng đơn Pending/Rejected/Cancelled hoặc không có đơn -> tính tiền 0."""
    att = {"2026-11-10": {"check_in_time": "08:00:00", "check_out_time": "21:00:00"}}

    for reqs in [
        [],
        [{"work_date": "2026-11-10", "approved_hours": Decimal("3.0"), "status": "Pending"}],
        [{"work_date": "2026-11-10", "approved_hours": Decimal("3.0"), "status": "Rejected"}],
        [{"work_date": "2026-11-10", "approved_hours": Decimal("3.0"), "status": "Cancelled"}],
    ]:
        summary = summarize_overtime_for_period(
            base_salary=20_000_000,
            overtime_requests=reqs,
            attendance_by_date=att,
        )
        assert summary["ot_hours"] == Decimal("0")
        assert summary["ot_pay"] == 0


def test_holiday_on_sunday_prioritizes_holiday():
    """Ngày nằm trong bảng holidays rơi vào Chủ nhật -> loại 'Ngày lễ'."""
    # 2026-11-15 là Chủ nhật
    assert determine_ot_type("2026-11-15", holidays=["2026-11-15"]) == OT_TYPE_HOLIDAY
    assert determine_ot_type("2026-11-16", holidays=["2026-11-15"]) == OT_TYPE_WEEKDAY


def test_overtime_pay_amounts_weekday_weekly_off_holiday():
    """Kiểm tra tiền tăng ca & miễn thuế (lương cơ bản 20,000,000, 26 công, 8 giờ/ngày)."""
    wd = calculate_overtime_day_pay(20_000_000, Decimal("10.0"), OT_TYPE_WEEKDAY)
    assert wd["ot_pay"] == 1_442_308
    assert wd["ot_exempt"] == 480_770

    wo = calculate_overtime_day_pay(20_000_000, Decimal("8.0"), OT_TYPE_WEEKLY_OFF)
    assert wo["ot_pay"] == 1_538_462

    hl = calculate_overtime_day_pay(20_000_000, Decimal("8.0"), OT_TYPE_HOLIDAY)
    assert hl["ot_pay"] == 2_307_692


def test_payroll_item_with_weekday_10h_overtime():
    """
    Lương 20tr, đủ 26/26 công, phụ cấp 0, 0 NPT, có BH, tăng ca ngày thường 10h:
    gross 21,442,308; BH 2,100,000; TNTT 3,361,538; thuế 168,077; thực nhận 19,174,231.
    """
    ot = calculate_overtime_day_pay(20_000_000, Decimal("10.0"), OT_TYPE_WEEKDAY)
    res = calculate_payroll_item(
        base_salary=20_000_000,
        work_days=26,
        standard_days=26,
        allowance=0,
        ot_pay=ot["ot_pay"],
        ot_exempt=ot["ot_exempt"],
        dependents_count=0,
        has_insurance=True,
    )
    assert res["gross"] == 21_442_308
    assert res["insurance"] == 2_100_000
    assert res["taxable_income"] == 3_361_538
    assert res["tax"] == 168_077
    assert res["net_pay"] == 19_174_231


def test_avoid_double_counting_and_paid_holidays():
    """
    - Chủ nhật và ngày lễ KHÔNG đếm vào dòng chấm công thường.
    - Ngày lễ rơi vào Thứ 2 - Thứ 7 tự cộng 1 công có lương dù không chấm công;
      có chấm công vẫn chỉ cộng tối đa 1 công (không thành 2).
    - Ngày lễ rơi vào Chủ nhật không cộng công thường.
    - Tổng công không vượt công chuẩn (26).
    """
    # 2026-09-02 là Thứ 4 (Quốc khánh); 2026-09-06 là Chủ nhật
    holidays = ["2026-09-02", "2026-09-06"]

    # 1. Không đi làm ngày lễ T4 (02/09), chỉ chấm 2 ngày thường (01/09, 03/09) + 1 Chủ nhật (06/09)
    rows_absent_on_holiday = [
        {"date": "2026-09-01", "check_in_time": "08:00:00", "status": "Đúng giờ"},
        {"date": "2026-09-03", "check_in_time": "08:00:00", "status": "Đúng giờ"},
        {"date": "2026-09-06", "check_in_time": "08:00:00", "status": "Đúng giờ"},  # Chủ nhật (cũng là lễ) -> 0 công thường
    ]
    assert (
        count_work_days_from_attendances(
            rows_absent_on_holiday, holidays=holidays, year=2026, month=9
        )
        == 3  # 2 ngày thường + 1 công nghỉ lễ có lương (02/09)
    )

    # 2. Có đi làm ngày lễ T4 (02/09) -> vẫn chỉ 1 công cho ngày 02/09 (không bị tính 2 lần)
    rows_worked_on_holiday = rows_absent_on_holiday + [
        {"date": "2026-09-02", "check_in_time": "08:00:00", "status": "Đúng giờ"},
    ]
    assert (
        count_work_days_from_attendances(
            rows_worked_on_holiday, holidays=holidays, year=2026, month=9
        )
        == 3
    )

    # 3. Tổng công + ngày lễ có lương không bao giờ vượt quá STANDARD_WORK_DAYS (26)
    all_oct_days = [
        {"date": f"2026-10-{d:02d}", "check_in_time": "08:00:00", "status": "Đúng giờ"}
        for d in range(1, 32)
    ]
    assert (
        count_work_days_from_attendances(
            all_oct_days,
            standard_days=STANDARD_WORK_DAYS,
            holidays=["2026-10-20"],
            year=2026,
            month=10,
        )
        == STANDARD_WORK_DAYS
    )


def test_paid_leaves_sync_into_work_days_without_double_counting():
    """
    - Đơn nghỉ phép có lương (is_paid=True, Approved) rơi vào T2-T7 tự cộng +1 công/ngày.
    - Đơn nghỉ không lương (is_paid=False) hoặc chưa duyệt (Pending/Rejected) không cộng công.
    - Không cộng trùng nếu trùng ngày lễ, Chủ nhật, hoặc ngày đã chấm công; đơn vắt qua 2 tháng chỉ tính ngày thuộc tháng đang xét.
    """
    att_rows = [
        {"date": "2026-11-02", "check_in_time": "08:00:00", "status": "Đúng giờ"},
        {"date": "2026-11-03", "check_in_time": None, "status": "Nghỉ có phép"},
    ]
    # 03/11 (T3) & 04/11 (T4) nghỉ phép năm; 08/11 là Chủ nhật (không tính); 30/10 thuộc tháng 10 (không tính cho T11)
    paid_leaves = [
        {"start_date": "2026-10-30", "end_date": "2026-11-04", "is_paid": True, "status": "Approved"},  # T11 có 02/11 (trùng chấm công), 03/11, 04/11 (01/11 là CN)
        {"start_date": "2026-11-08", "end_date": "2026-11-08", "is_paid": True, "status": "Approved"},  # Chủ nhật -> 0
        {"start_date": "2026-11-05", "end_date": "2026-11-05", "is_paid": False, "status": "Approved"},  # Không lương -> 0
        {"start_date": "2026-11-06", "end_date": "2026-11-06", "is_paid": True, "status": "Pending"},    # Chưa duyệt -> 0
    ]
    assert (
        count_work_days_from_attendances(
            att_rows,
            year=2026,
            month=11,
            paid_leave_ranges=paid_leaves,
        )
        == 3  # 02/11 (đi làm) + 03/11 (phép năm) + 04/11 (phép năm)
    )
