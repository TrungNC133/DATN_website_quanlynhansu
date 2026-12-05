"""
Cấu hình tập trung các tham số luật Lao động, Bảo hiểm và Thuế TNCN phục vụ tính lương.
Lưu ý:
- Toàn bộ số tiền tính bằng đồng Việt Nam (int VND).
- Tỷ lệ phần trăm dùng Decimal để tránh sai số dấu phẩy động (float).
"""
import os
from decimal import Decimal
from typing import Dict, List, Optional, Tuple

# 1. Số ngày công chuẩn mỗi tháng
STANDARD_WORK_DAYS: int = 26

# 2. Tỷ lệ bảo hiểm bắt buộc người lao động đóng: 10.5% (BHXH 8% + BHYT 1.5% + BHTN 1%)
BHXH_EMPLOYEE_RATE: Decimal = Decimal("0.08")
BHYT_EMPLOYEE_RATE: Decimal = Decimal("0.015")
BHTN_EMPLOYEE_RATE: Decimal = Decimal("0.01")
EMPLOYEE_INSURANCE_RATE: Decimal = (
    BHXH_EMPLOYEE_RATE + BHYT_EMPLOYEE_RATE + BHTN_EMPLOYEE_RATE
)  # Decimal("0.105")

# Trần lương tháng đóng bảo hiểm (cần kiểm tra lại khi quy định nhà nước thay đổi)
INSURANCE_SALARY_CAP: int = 46_800_000  # cần kiểm tra lại

# 3. Mức giảm trừ gia cảnh thuế TNCN (VND/tháng)
PERSONAL_DEDUCTION: int = 15_500_000
DEPENDENT_DEDUCTION: int = 6_200_000

# 4. Biểu thuế TNCN lũy tiến từng phần theo thu nhập tính thuế/tháng:
# Danh sách (ngưỡng_trên_VND_hoặc_None, thuế_suất_Decimal)
TAX_BRACKETS: List[Tuple[Optional[int], Decimal]] = [
    (10_000_000, Decimal("0.05")),   # Đến 10 triệu: 5%
    (30_000_000, Decimal("0.10")),   # Trên 10 đến 30 triệu: 10%
    (60_000_000, Decimal("0.20")),   # Trên 30 đến 60 triệu: 20%
    (100_000_000, Decimal("0.30")),  # Trên 60 đến 100 triệu: 30%
    (None, Decimal("0.35")),         # Trên 100 triệu: 35%
]

# ====================================================================
# 5. CẤU HÌNH TĂNG CA (OVERTIME) — ĐỒNG BỘ CHẤM GIỜ LINH HOẠT (FLEXIBLE TIME)
# ====================================================================
OT_TYPE_WEEKDAY: str = "Ngày thường"
OT_TYPE_WEEKLY_OFF: str = "Ngày nghỉ hằng tuần"
OT_TYPE_HOLIDAY: str = "Ngày lễ"

# Hệ số lương tăng ca theo loại ngày
OT_RATE_BY_TYPE: Dict[str, Decimal] = {
    OT_TYPE_WEEKDAY: Decimal("1.5"),
    OT_TYPE_WEEKLY_OFF: Decimal("2.0"),
    OT_TYPE_HOLIDAY: Decimal("3.0"),
}

# Số giờ làm việc chuẩn mỗi ngày (Flexible Time: làm đủ 8 giờ = 1 công)
STANDARD_HOURS_PER_DAY: int = 8

# Ngày nghỉ hằng tuần (Python weekday: 0=Thứ 2 ... 6=Chủ nhật)
WEEKLY_OFF_WEEKDAY: int = 6

# Khung giờ nghỉ trưa cố định đồng bộ với attendances.py (12:00 - 13:30 = 90 phút)
LUNCH_BREAK_START_MINUTES: int = 12 * 60       # 12:00
LUNCH_BREAK_END_MINUTES: int = 13 * 60 + 30    # 13:30

# Giới hạn số giờ tăng ca tối đa 1 ngày khi nhân viên đăng ký
OT_MAX_HOURS_PER_DAY: Dict[str, Decimal] = {
    OT_TYPE_WEEKDAY: Decimal("4.0"),
    OT_TYPE_WEEKLY_OFF: Decimal("12.0"),
    OT_TYPE_HOLIDAY: Decimal("12.0"),
}

# Giới hạn đăng ký đơn cho ngày quá khứ (tối đa 7 ngày trước hôm nay)
OT_MAX_PAST_DAYS: int = 7

# Ngưỡng cảnh báo tổng giờ tăng ca đã duyệt trong tháng (chỉ cảnh báo, không chặn)
OT_MONTHLY_WARNING_HOURS: Decimal = Decimal("40.0")

# Bước làm tròn giờ tăng ca thực tế (làm tròn xuống theo bội 0.5 giờ)
OT_ROUNDING_STEP_HOURS: Decimal = Decimal("0.5")

# ====================================================================
# 6. LỊCH NGÀY LỄ, TẾT CHÍNH THỨC VIỆT NAM (Điều 112 BLLĐ — 11 ngày/năm)
# ====================================================================
VN_PUBLIC_HOLIDAYS_BY_YEAR: Dict[int, List[Tuple[str, str]]] = {
    2025: [
        ("2025-01-01", "Tết Dương lịch"),
        ("2025-01-28", "Tết Nguyên Đán (29 Tết)"),
        ("2025-01-29", "Tết Nguyên Đán (Mùng 1)"),
        ("2025-01-30", "Tết Nguyên Đán (Mùng 2)"),
        ("2025-01-31", "Tết Nguyên Đán (Mùng 3)"),
        ("2025-02-01", "Tết Nguyên Đán (Mùng 4)"),
        ("2025-04-07", "Giỗ Tổ Hùng Vương (10/03 ÂL)"),
        ("2025-04-30", "Ngày Giải phóng miền Nam"),
        ("2025-05-01", "Ngày Quốc tế Lao động"),
        ("2025-09-01", "Nghỉ lễ Quốc khánh (liền kề)"),
        ("2025-09-02", "Quốc khánh 2/9"),
    ],
    2026: [
        ("2026-01-01", "Tết Dương lịch"),
        ("2026-02-16", "Tết Nguyên Đán (29 Tết)"),
        ("2026-02-17", "Tết Nguyên Đán (Mùng 1)"),
        ("2026-02-18", "Tết Nguyên Đán (Mùng 2)"),
        ("2026-02-19", "Tết Nguyên Đán (Mùng 3)"),
        ("2026-02-20", "Tết Nguyên Đán (Mùng 4)"),
        ("2026-04-26", "Giỗ Tổ Hùng Vương (10/03 ÂL)"),
        ("2026-04-30", "Ngày Giải phóng miền Nam"),
        ("2026-05-01", "Ngày Quốc tế Lao động"),
        ("2026-09-01", "Nghỉ lễ Quốc khánh (liền kề)"),
        ("2026-09-02", "Quốc khánh 2/9"),
    ],
    2027: [
        ("2027-01-01", "Tết Dương lịch"),
        ("2027-02-05", "Tết Nguyên Đán (29 Tết)"),
        ("2027-02-06", "Tết Nguyên Đán (Mùng 1)"),
        ("2027-02-07", "Tết Nguyên Đán (Mùng 2)"),
        ("2027-02-08", "Tết Nguyên Đán (Mùng 3)"),
        ("2027-02-09", "Tết Nguyên Đán (Mùng 4)"),
        ("2027-04-16", "Giỗ Tổ Hùng Vương (10/03 ÂL)"),
        ("2027-04-30", "Ngày Giải phóng miền Nam"),
        ("2027-05-01", "Ngày Quốc tế Lao động"),
        ("2027-09-02", "Quốc khánh 2/9"),
        ("2027-09-03", "Nghỉ lễ Quốc khánh (liền kề)"),
    ],
    2028: [
        ("2028-01-01", "Tết Dương lịch"),
        ("2028-01-25", "Tết Nguyên Đán (29 Tết)"),
        ("2028-01-26", "Tết Nguyên Đán (Mùng 1)"),
        ("2028-01-27", "Tết Nguyên Đán (Mùng 2)"),
        ("2028-01-28", "Tết Nguyên Đán (Mùng 3)"),
        ("2028-01-29", "Tết Nguyên Đán (Mùng 4)"),
        ("2028-04-04", "Giỗ Tổ Hùng Vương (10/03 ÂL)"),
        ("2028-04-30", "Ngày Giải phóng miền Nam"),
        ("2028-05-01", "Ngày Quốc tế Lao động"),
        ("2028-09-01", "Nghỉ lễ Quốc khánh (liền kề)"),
        ("2028-09-02", "Quốc khánh 2/9"),
    ],
}


def get_vn_holidays_for_year(year: int) -> List[Tuple[str, str]]:
    """Trả danh sách ngày lễ Việt Nam theo năm (fallback 5 ngày Dương lịch cố định nếu ngoài bảng)."""
    if year in VN_PUBLIC_HOLIDAYS_BY_YEAR:
        return list(VN_PUBLIC_HOLIDAYS_BY_YEAR[year])
    return [
        (f"{year:04d}-01-01", "Tết Dương lịch"),
        (f"{year:04d}-04-30", "Ngày Giải phóng miền Nam"),
        (f"{year:04d}-05-01", "Ngày Quốc tế Lao động"),
        (f"{year:04d}-09-01", "Nghỉ lễ Quốc khánh (liền kề)"),
        (f"{year:04d}-09-02", "Quốc khánh 2/9"),
    ]


# ====================================================================
# 7. CẤU HÌNH KHEN THƯỞNG & KỶ LUẬT (REWARDS & DISCIPLINES)
# ====================================================================
RECORD_TYPE_REWARD: str = "Khen thưởng"
RECORD_TYPE_DISCIPLINE: str = "Kỷ luật"
REWARD_FORM_CASH: str = "Thưởng tiền"

REWARD_FORMS: Tuple[str, ...] = (
    REWARD_FORM_CASH,
    "Giấy khen",
    "Danh hiệu",
)

DISCIPLINE_FORMS: Tuple[str, ...] = (
    "Khiển trách",
    "Kéo dài thời hạn nâng lương",
    "Cách chức",
    "Sa thải",
)

VALID_FORMS_BY_RECORD_TYPE: Dict[str, Tuple[str, ...]] = {
    RECORD_TYPE_REWARD: REWARD_FORMS,
    RECORD_TYPE_DISCIPLINE: DISCIPLINE_FORMS,
}

# Giới hạn số tiền thưởng tối đa cho 1 khoản để tránh nhập nhầm (VND)
MAX_REWARD_AMOUNT: int = 50_000_000

# ====================================================================
# 8. CẤU HÌNH TUYỂN DỤNG -> THỬ VIỆC (HIRE CANDIDATE)
# ====================================================================
# Thời gian thử việc mặc định (ngày)
PROBATION_DAYS: int = 60

# Lương thử việc mặc định nếu HR không nhập tay (VND, số nguyên)
DEFAULT_PROBATION_SALARY: int = 8_000_000

# Độ dài mật khẩu tạm ngẫu nhiên cấp 1 lần cho nhân viên mới
TEMP_PASSWORD_LENGTH: int = 10

# Số ngày phép năm khởi tạo mặc định cho nhân viên mới
DEFAULT_ANNUAL_LEAVE_DAYS: int = 12

# Các trạng thái ứng viên hợp lệ được phép chuyển sang 'Đã tuyển dụng'
HIRE_ALLOWED_CANDIDATE_STATUSES: Tuple[str, ...] = (
    "Chờ phê duyệt",
    "Ứng viên tiềm năng",
)

# Toàn bộ trạng thái ứng viên hợp lệ
VALID_CANDIDATE_STATUSES: Tuple[str, ...] = (
    "Chờ phê duyệt",
    "Ứng viên tiềm năng",
    "Đã tuyển dụng",
    "Không đạt tiêu chuẩn",
)

# ====================================================================
# 9. CẤU HÌNH DUYỆT ĐƠN CÁ NHÂN CỦA ADMIN (NGHỈ PHÉP & TĂNG CA)
# ====================================================================
# - "AUTO_APPROVE": Đơn nghỉ phép / tăng ca do Admin tự tạo cho chính mình được
#   duyệt ngay (status = 'Approved', review_note = 'Admin tự duyệt').
# - "REQUIRE_OTHER_ADMIN": Giữ trạng thái Pending để Admin khác duyệt.
ADMIN_REQUEST_MODE: str = "AUTO_APPROVE"

# ====================================================================
# 10. CẤU HÌNH THEME GIAO DIỆN HỢP LỆ
# ====================================================================
VALID_THEMES: Tuple[str, ...] = ("modern", "classic", "cyberpunk", "grimdark")
DEFAULT_THEME: str = "modern"

# ====================================================================
# 11. CẤU HÌNH THÔNG BÁO CHUNG (ANNOUNCEMENTS)
# ====================================================================
# False: HR chỉ gửi được theo phòng ban (gửi toàn công ty -> 403).
# True: cho phép HR gửi thông báo toàn công ty.
HR_CAN_ANNOUNCE_ALL: bool = False
ANNOUNCEMENT_MAX_PER_HOUR: int = 10

# ====================================================================
# 12. CẤU HÌNH BẢO VỆ & LƯU TRỮ CV RIÊNG TƯ
# ====================================================================
PRIVATE_CV_DIR: str = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "private_uploads",
    "cvs",
)
CV_MAX_FILE_SIZE_BYTES: int = 5 * 1024 * 1024  # 5MB
CV_PUBLIC_SUBMIT_RATE_LIMIT_PER_HOUR: int = 10

# ====================================================================
# 13. CẤU HÌNH TRƯỞNG PHÒNG BAN (DEPARTMENT HEAD)
# ====================================================================
# Trạng thái nhân viên được phép giữ chỉ định Trưởng phòng ban
HEAD_ALLOWED_STATUSES: Tuple[str, ...] = ("Đang làm việc",)

# ====================================================================
# 14. CẤU HÌNH ĐÁNH GIÁ HIỆU SUẤT (PERFORMANCE EVALUATION)
# ====================================================================
PERFORMANCE_CRITERIA: Tuple[Dict[str, object], ...] = (
    {"key": "quality", "name": "Chất lượng công việc", "weight": 30, "source": "manual"},
    {"key": "goals", "name": "Hoàn thành mục tiêu", "weight": 30, "source": "manual"},
    {"key": "attendance", "name": "Chuyên cần", "weight": 20, "source": "auto"},
    {"key": "teamwork", "name": "Tinh thần hợp tác", "weight": 10, "source": "manual"},
    {"key": "learning", "name": "Chủ động học hỏi", "weight": 10, "source": "manual"},
)

PERFORMANCE_GRADES: Tuple[Dict[str, object], ...] = (
    {"grade": "A", "label": "Xuất sắc", "min_score": Decimal("4.50")},
    {"grade": "B", "label": "Tốt", "min_score": Decimal("3.50")},
    {"grade": "C", "label": "Đạt", "min_score": Decimal("2.50")},
    {"grade": "D", "label": "Cần cải thiện", "min_score": Decimal("0.00")},
)

ATTENDANCE_SCORE_START: Decimal = Decimal("5.0")
ATTENDANCE_LATE_PENALTY: Decimal = Decimal("0.2")
ATTENDANCE_ABSENT_PENALTY: Decimal = Decimal("0.5")
ATTENDANCE_SCORE_MIN: Decimal = Decimal("1.0")

EVALUATION_REQUIRE_PERIOD_ENDED: bool = True
EVALUATION_MIN_TENURE_DAYS: int = 30
EVALUATION_COMMENT_MIN_LENGTH: int = 10
PERIOD_TYPES: Tuple[str, ...] = ("Tháng", "Quý", "Năm")

# Cấu hình AI chấm sơ bộ & duyệt hàng loạt đánh giá hiệu suất
EVALUATION_DEFAULT_SCORE: int = 3
EVALUATION_MIN_TASKS: int = 3
EVALUATION_GOALS_THRESHOLDS: Tuple[Tuple[Decimal, int], ...] = (
    (Decimal("0.90"), 5),
    (Decimal("0.75"), 4),
    (Decimal("0.60"), 3),
    (Decimal("0.40"), 2),
    (Decimal("0.00"), 1),
)
EVALUATION_AI_BATCH_LIMIT: int = 15
EVALUATION_AI_AUTO_SKIP_GRADES: Tuple[str, ...] = ("A", "D")

# Thưởng KPI theo xếp loại đánh giá hiệu suất (Giai đoạn 4)
KPI_GRADE_FACTORS: Dict[str, Decimal] = {
    "A": Decimal("1.0"),
    "B": Decimal("0.8"),
    "C": Decimal("0.5"),
    "D": Decimal("0.0"),
}
KPI_BONUS_TAXABLE: bool = True

# ====================================================================
# 15. CÔNG CỤ TẠO DỮ LIỆU MẪU (DEMO SEED TOOLS — CHỈ DÙNG THỬ NGHIỆM)
# ====================================================================
# Tắt bằng cách đặt biến môi trường HRM_DEMO_TOOLS=0 trước khi chạy backend.
DEMO_TOOLS_ENABLED: bool = os.getenv("HRM_DEMO_TOOLS", "1").strip().lower() not in (
    "0",
    "false",
    "no",
    "off",
)


def is_demo_tools_enabled() -> bool:
    if not DEMO_TOOLS_ENABLED:
        return False
    env_val = os.getenv("HRM_DEMO_TOOLS", "1").strip().lower()
    return env_val not in ("0", "false", "no", "off")
