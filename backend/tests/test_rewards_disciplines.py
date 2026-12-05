"""
Unit test Giai đoạn 1 cho chức năng Khen thưởng & Kỷ luật (Mục 7.1 - 7.5 + quy tắc nghiệp vụ 7.6 mức hàm).
"""
import pytest

from backend.config.payroll_config import (
    MAX_REWARD_AMOUNT,
    RECORD_TYPE_DISCIPLINE,
    RECORD_TYPE_REWARD,
    REWARD_FORM_CASH,
)
from backend.services.payroll_service import (
    calculate_payroll_item,
    summarize_rewards_for_period,
    validate_reward_discipline_action,
    validate_reward_discipline_record,
)


def test_case_7_1_taxable_cash_reward_2m():
    """7.1: Lương 20tr, 26/26 công, thưởng tiền 2tr chịu thuế Approved -> gross 22tr, BH 2.1tr, TNTT 4.4tr, thuế 220k, thực nhận 19,680,000."""
    summary = summarize_rewards_for_period(
        reward_records=[
            {
                "record_type": RECORD_TYPE_REWARD,
                "form": REWARD_FORM_CASH,
                "title": "Thưởng dự án Q4",
                "record_date": "2026-11-20",
                "effective_month": 11,
                "effective_year": 2026,
                "amount": 2_000_000,
                "is_taxable": True,
                "status": "Approved",
            }
        ],
        year=2026,
        month=11,
    )
    assert summary["reward_pay"] == 2_000_000
    assert summary["reward_pay_nontaxable"] == 0
    assert len(summary["reward_detail"]) == 1

    res = calculate_payroll_item(
        base_salary=20_000_000,
        work_days=26,
        standard_days=26,
        allowance=0,
        reward_pay=summary["reward_pay"],
        reward_pay_nontaxable=summary["reward_pay_nontaxable"],
        dependents_count=0,
        has_insurance=True,
    )
    assert res["gross"] == 22_000_000
    assert res["insurance"] == 2_100_000
    assert res["taxable_income"] == 4_400_000
    assert res["tax"] == 220_000
    assert res["net_pay"] == 19_680_000


def test_case_7_2_nontaxable_cash_reward_1m():
    """7.2: Lương 20tr, 26/26 công, thưởng tiền 1tr không chịu thuế Approved -> gross 21tr, TNTT 2.4tr, thuế 120k, thực nhận 18,780,000."""
    summary = summarize_rewards_for_period(
        reward_records=[
            {
                "record_type": RECORD_TYPE_REWARD,
                "form": REWARD_FORM_CASH,
                "title": "Thưởng sáng kiến miễn thuế",
                "record_date": "2026-11-20",
                "effective_month": 11,
                "effective_year": 2026,
                "amount": 1_000_000,
                "is_taxable": False,
                "status": "Approved",
            }
        ],
        year=2026,
        month=11,
    )
    assert summary["reward_pay"] == 0
    assert summary["reward_pay_nontaxable"] == 1_000_000

    res = calculate_payroll_item(
        base_salary=20_000_000,
        work_days=26,
        standard_days=26,
        allowance=0,
        reward_pay=summary["reward_pay"],
        reward_pay_nontaxable=summary["reward_pay_nontaxable"],
        dependents_count=0,
        has_insurance=True,
    )
    assert res["gross"] == 21_000_000
    assert res["taxable_income"] == 2_400_000
    assert res["tax"] == 120_000
    assert res["net_pay"] == 18_780_000


def test_case_7_3_unapproved_or_other_month_not_counted():
    """7.3: Thưởng tiền Pending/Rejected/Cancelled hoặc khác tháng không được cộng; Pending được đếm để cảnh báo."""
    summary = summarize_rewards_for_period(
        reward_records=[
            {"record_type": RECORD_TYPE_REWARD, "form": REWARD_FORM_CASH, "title": "P", "effective_month": 11, "effective_year": 2026, "amount": 1_000_000, "is_taxable": True, "status": "Pending"},
            {"record_type": RECORD_TYPE_REWARD, "form": REWARD_FORM_CASH, "title": "R", "effective_month": 11, "effective_year": 2026, "amount": 1_000_000, "is_taxable": True, "status": "Rejected"},
            {"record_type": RECORD_TYPE_REWARD, "form": REWARD_FORM_CASH, "title": "C", "effective_month": 11, "effective_year": 2026, "amount": 1_000_000, "is_taxable": True, "status": "Cancelled"},
            {"record_type": RECORD_TYPE_REWARD, "form": REWARD_FORM_CASH, "title": "OtherMonth", "effective_month": 10, "effective_year": 2026, "amount": 2_000_000, "is_taxable": True, "status": "Approved"},
        ],
        year=2026,
        month=11,
    )
    assert summary["reward_pay"] == 0
    assert summary["reward_pay_nontaxable"] == 0
    assert summary["reward_detail"] == []
    assert summary["pending_cash_rewards"] == 1


def test_case_7_4_no_records_matches_baseline_payroll():
    """7.4: Không có bản ghi nào -> kết quả giống hệt test lương cơ bản cũ."""
    baseline = calculate_payroll_item(base_salary=20_000_000, work_days=26, standard_days=26)
    with_zero_rewards = calculate_payroll_item(
        base_salary=20_000_000,
        work_days=26,
        standard_days=26,
        reward_pay=0,
        reward_pay_nontaxable=0,
    )
    assert baseline == with_zero_rewards
    assert baseline["net_pay"] == 17_780_000


def test_case_7_5_approved_discipline_does_not_affect_salary():
    """7.5: Kỷ luật đã duyệt chỉ lưu hồ sơ, tuyệt đối không làm đổi lương."""
    summary = summarize_rewards_for_period(
        reward_records=[
            {
                "record_type": RECORD_TYPE_DISCIPLINE,
                "form": "Khiển trách",
                "title": "Đi muộn nhiều lần",
                "effective_month": 11,
                "effective_year": 2026,
                "amount": 0,
                "status": "Approved",
            }
        ],
        year=2026,
        month=11,
    )
    assert summary["reward_pay"] == 0
    assert summary["reward_pay_nontaxable"] == 0
    res = calculate_payroll_item(
        base_salary=20_000_000,
        work_days=26,
        standard_days=26,
        reward_pay=summary["reward_pay"],
        reward_pay_nontaxable=summary["reward_pay_nontaxable"],
    )
    assert res["net_pay"] == 17_780_000


def test_case_7_6_business_rules_validation():
    """7.6 (mức hàm): Kỷ luật có tiền, thưởng thiếu/vượt tiền, tự tạo/tự duyệt, tháng chốt, từ chối thiếu lý do."""
    # Kỷ luật có amount > 0 -> từ chối
    with pytest.raises(ValueError):
        validate_reward_discipline_record(
            record_type=RECORD_TYPE_DISCIPLINE,
            form="Khiển trách",
            title="Phạt tiền trái luật",
            amount=500_000,
        )

    # Thưởng tiền thiếu amount (= 0) -> từ chối
    with pytest.raises(ValueError):
        validate_reward_discipline_record(
            record_type=RECORD_TYPE_REWARD,
            form=REWARD_FORM_CASH,
            title="Thưởng thiếu tiền",
            amount=0,
            effective_month=11,
            effective_year=2026,
        )

    # Thưởng tiền vượt MAX_REWARD_AMOUNT -> từ chối
    with pytest.raises(ValueError):
        validate_reward_discipline_record(
            record_type=RECORD_TYPE_REWARD,
            form=REWARD_FORM_CASH,
            title="Nhập nhầm số 0",
            amount=MAX_REWARD_AMOUNT + 1,
            effective_month=11,
            effective_year=2026,
        )

    # Giấy khen có amount > 0 -> từ chối
    with pytest.raises(ValueError):
        validate_reward_discipline_record(
            record_type=RECORD_TYPE_REWARD,
            form="Giấy khen",
            title="Giấy khen kèm tiền",
            amount=100_000,
        )

    # Tự tạo cho chính mình -> từ chối
    with pytest.raises(ValueError):
        validate_reward_discipline_record(
            record_type=RECORD_TYPE_REWARD,
            form="Danh hiệu",
            title="Tự thưởng",
            amount=0,
            employee_id=5,
            actor_employee_id=5,
        )

    # Thưởng tiền thuộc tháng đã chốt -> từ chối
    with pytest.raises(ValueError):
        validate_reward_discipline_record(
            record_type=RECORD_TYPE_REWARD,
            form=REWARD_FORM_CASH,
            title="Thưởng tháng chốt",
            amount=1_000_000,
            effective_month=10,
            effective_year=2026,
            is_month_finalized=True,
        )

    # Tự duyệt -> từ chối
    with pytest.raises(ValueError):
        validate_reward_discipline_action(
            action="approve",
            current_status="Pending",
            employee_id=19,
            actor_employee_id=19,
            actor_is_admin=True,
        )

    # Từ chối thiếu lý do -> từ chối
    with pytest.raises(ValueError):
        validate_reward_discipline_action(
            action="reject",
            current_status="Pending",
            employee_id=1,
            actor_employee_id=19,
            actor_is_admin=True,
            review_note="   ",
        )

    # Hủy thưởng tiền đã duyệt trong tháng đã chốt -> từ chối
    with pytest.raises(ValueError):
        validate_reward_discipline_action(
            action="cancel",
            current_status="Approved",
            employee_id=1,
            actor_employee_id=19,
            actor_is_admin=True,
            review_note="Thu hồi",
            is_cash_reward=True,
            is_month_finalized=True,
        )

    # Sửa bonus nhập tay không làm mất reward_pay
    with_both = calculate_payroll_item(
        base_salary=20_000_000,
        work_days=26,
        standard_days=26,
        bonus=500_000,
        reward_pay=2_000_000,
        reward_pay_nontaxable=1_000_000,
    )
    assert with_both["bonus"] == 500_000
    assert with_both["reward_pay"] == 2_000_000
    assert with_both["reward_pay_nontaxable"] == 1_000_000
    assert with_both["gross"] == 23_500_000
