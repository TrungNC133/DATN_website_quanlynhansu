import logging
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional, Set, Tuple

from fastapi import APIRouter, Depends, HTTPException, Query

from backend.config import payroll_config
from backend.routers.attendances import ensure_attendances_seed  # noqa: F401
from backend.routers.employees import get_db
from backend.services.auth_deps import require_admin_or_hr

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/analytics", tags=["Analytics"])

CHART_COLORS = [
    "#0ea5e9", "#10b981", "#8b5cf6", "#f59e0b", "#ec4899",
    "#06b6d4", "#6366f1", "#ef4444", "#14b8a6", "#f97316",
    "#84cc16", "#a855f7", "#3b82f6",
]

STANDARD_STATUS_ORDER = [
    "Đang làm việc",
    "Thử việc",
    "Nghỉ phép",
    "Đã nghỉ việc",
]


def _normalize_department(department: Optional[str]) -> Optional[str]:
    if not isinstance(department, str):
        return None
    val = department.strip()
    if not val or val.lower() == "tất cả":
        return None
    return val


def _to_date(val: Any) -> Optional[date]:
    if val is None:
        return None
    if isinstance(val, datetime):
        return val.date()
    if isinstance(val, date):
        return val
    s = str(val).strip()
    if not s:
        return None
    try:
        return datetime.strptime(s[:10], "%Y-%m-%d").date()
    except ValueError:
        return None


def _resolve_date_range(
    date_from: Optional[str],
    date_to: Optional[str],
    today: Optional[date] = None,
) -> Tuple[date, date]:
    ref_today = today or date.today()
    df_str = date_from.strip() if isinstance(date_from, str) and date_from.strip() else None
    dt_str = date_to.strip() if isinstance(date_to, str) and date_to.strip() else None

    if df_str:
        start_d = _to_date(df_str)
        if start_d is None:
            raise HTTPException(status_code=422, detail="Ngày bắt đầu không hợp lệ (định dạng YYYY-MM-DD).")
    else:
        start_d = None

    if dt_str:
        end_d = _to_date(dt_str)
        if end_d is None:
            raise HTTPException(status_code=422, detail="Ngày kết thúc không hợp lệ (định dạng YYYY-MM-DD).")
    else:
        end_d = None

    if start_d is None and end_d is None:
        end_d = ref_today
        start_d = end_d - timedelta(days=29)
    elif start_d is None and end_d is not None:
        start_d = end_d - timedelta(days=29)
    elif start_d is not None and end_d is None:
        end_d = ref_today if ref_today >= start_d else start_d

    if start_d > end_d:
        raise HTTPException(status_code=422, detail="Ngày bắt đầu không được lớn hơn ngày kết thúc.")
    if (end_d - start_d).days > 366:
        raise HTTPException(status_code=422, detail="Khoảng thời gian phân tích tối đa 366 ngày.")

    return start_d, end_d


def _calculate_age(birth_date_val: Any, ref_date: date) -> Optional[int]:
    bd = _to_date(birth_date_val)
    if bd is None:
        return None
    age = ref_date.year - bd.year - ((ref_date.month, ref_date.day) < (bd.month, bd.day))
    if 15 <= age <= 90:
        return age
    return None


def _month_keys_for_window(start_d: date, end_d: date) -> List[Tuple[int, int, str]]:
    """
    Trả về danh sách các tháng (year, month, 'MM/YYYY') cho biểu đồ nhân sự mới:
    tối thiểu 6 tháng gần nhất tính đến end_d, mở rộng nếu khoảng chọn dài hơn (tối đa 12 tháng).
    """
    months: List[Tuple[int, int]] = []
    y, m = end_d.year, end_d.month
    span_months = (end_d.year - start_d.year) * 12 + (end_d.month - start_d.month) + 1
    count = max(6, min(12, span_months))
    for _ in range(count):
        months.append((y, m))
        m -= 1
        if m == 0:
            m = 12
            y -= 1
    months.reverse()
    return [(yy, mm, f"{mm:02d}/{yy}") for yy, mm in months]


def _classify_attendance_row(
    att: Dict[str, Any],
    is_approved_leave: bool,
) -> str:
    """
    Phân loại 1 dòng chấm công theo đúng quy ước dùng chung với performance_service.compute_attendance_stats:
    Trả về một trong: 'on_time', 'late', 'early_leave', 'absent', 'leave'.
    """
    if is_approved_leave:
        return "leave"

    st = str(att.get("status") or "").strip()
    cin = str(att.get("check_in_time") or "").strip()
    has_valid_cin = bool(cin) and cin != "--:--:--"

    if st == "Nghỉ có phép":
        return "leave"
    if st == "Đi muộn":
        return "late"
    if st == "Về sớm":
        return "early_leave"
    if st == "Đúng giờ":
        return "on_time"
    if st in ("Vắng mặt", "--:--:--"):
        if has_valid_cin and st == "--:--:--":
            return "on_time"
        return "absent"
    return "on_time" if has_valid_cin else "absent"


def _compute_employee_metrics(
    employees: List[Dict[str, Any]],
    dept_val: Optional[str],
    start_d: date,
    end_d: date,
    ref_today: date,
) -> Dict[str, Any]:
    total = len(employees)

    # 1. Trạng thái làm việc (khớp format_employee_dict: mặc định 'Đang làm việc')
    status_counts: Dict[str, int] = {s: 0 for s in STANDARD_STATUS_ORDER}
    for e in employees:
        st = str(e.get("status") or "").strip() or "Đang làm việc"
        status_counts[st] = status_counts.get(st, 0) + 1

    by_status = []
    for st in STANDARD_STATUS_ORDER:
        cnt = status_counts.get(st, 0)
        by_status.append({
            "status": st,
            "count": cnt,
            "percentage": round((cnt / total) * 100, 1) if total > 0 else 0.0,
        })
    for st, cnt in sorted(status_counts.items()):
        if st not in STANDARD_STATUS_ORDER and cnt > 0:
            by_status.append({
                "status": st,
                "count": cnt,
                "percentage": round((cnt / total) * 100, 1) if total > 0 else 0.0,
            })

    # 2. Phân bố phòng ban (hoặc chức danh nếu đang lọc 1 phòng ban)
    group_counts: Dict[str, int] = {}
    distinct_depts: Set[str] = set()
    for e in employees:
        d_name = str(e.get("department") or "").strip()
        if d_name:
            distinct_depts.add(d_name)
        if dept_val:
            key = str(e.get("position") or "").strip() or "Chưa phân bổ"
        else:
            key = d_name or "Chưa phân bổ"
        group_counts[key] = group_counts.get(key, 0) + 1

    sorted_groups = sorted(group_counts.items(), key=lambda x: (-x[1], x[0]))
    by_department = [
        {
            "name": name,
            "count": cnt,
            "percentage": round((cnt / total) * 100, 1) if total > 0 else 0.0,
            "color": CHART_COLORS[idx % len(CHART_COLORS)],
        }
        for idx, (name, cnt) in enumerate(sorted_groups)
    ]

    # 3. Kinh nghiệm TB & Độ tuổi TB (không fallback số giả 27)
    exp_vals: List[float] = []
    ages: List[int] = []
    for e in employees:
        raw_exp = e.get("experience_years")
        if raw_exp is not None and str(raw_exp).strip() != "":
            try:
                exp_vals.append(float(raw_exp))
            except (TypeError, ValueError):
                pass
        age = _calculate_age(e.get("birth_date"), ref_today)
        if age is not None:
            ages.append(age)

    avg_exp = round(sum(exp_vals) / len(exp_vals), 1) if exp_vals else None
    avg_age = round(sum(ages) / len(ages), 1) if ages else None

    # 4. Nhân sự mới theo tháng (từ employees.hire_date)
    month_window = _month_keys_for_window(start_d, end_d)
    month_counts: Dict[Tuple[int, int], int] = {(y, m): 0 for y, m, _ in month_window}
    new_hires_in_range = 0
    for e in employees:
        hd = _to_date(e.get("hire_date"))
        if hd is None:
            continue
        if start_d <= hd <= end_d:
            new_hires_in_range += 1
        key = (hd.year, hd.month)
        if key in month_counts:
            month_counts[key] += 1

    new_hires_by_month = [
        {"month": label, "count": month_counts[(y, m)]}
        for y, m, label in month_window
    ]

    # 5. Nhân khẩu học thật (Giới tính, Độ tuổi, Kinh nghiệm) — tách rõ 'Chưa cập nhật'
    gender_counts = {"Nam": 0, "Nữ": 0, "Khác": 0, "Chưa cập nhật": 0}
    age_counts = {"< 25 tuổi": 0, "25 - 35 tuổi": 0, "36 - 45 tuổi": 0, "> 45 tuổi": 0, "Chưa cập nhật": 0}
    exp_counts = {"< 2 năm": 0, "2 - 5 năm": 0, "> 5 năm": 0, "Chưa cập nhật": 0}

    for e in employees:
        g_raw = str(e.get("gender") or "").strip().lower()
        if g_raw in ("nam", "male", "m"):
            gender_counts["Nam"] += 1
        elif g_raw in ("nữ", "nu", "female", "f"):
            gender_counts["Nữ"] += 1
        elif g_raw:
            gender_counts["Khác"] += 1
        else:
            gender_counts["Chưa cập nhật"] += 1

        age = _calculate_age(e.get("birth_date"), ref_today)
        if age is None:
            age_counts["Chưa cập nhật"] += 1
        elif age < 25:
            age_counts["< 25 tuổi"] += 1
        elif age <= 35:
            age_counts["25 - 35 tuổi"] += 1
        elif age <= 45:
            age_counts["36 - 45 tuổi"] += 1
        else:
            age_counts["> 45 tuổi"] += 1

        raw_exp = e.get("experience_years")
        if raw_exp is None or str(raw_exp).strip() == "":
            exp_counts["Chưa cập nhật"] += 1
        else:
            try:
                ev = float(raw_exp)
                if ev < 2:
                    exp_counts["< 2 năm"] += 1
                elif ev <= 5:
                    exp_counts["2 - 5 năm"] += 1
                else:
                    exp_counts["> 5 năm"] += 1
            except (TypeError, ValueError):
                exp_counts["Chưa cập nhật"] += 1

    def _build_demo_items(counts_dict: Dict[str, int], optional_keys: Set[str]) -> List[Dict[str, Any]]:
        items = []
        for label, cnt in counts_dict.items():
            if label in optional_keys and cnt == 0:
                continue
            items.append({
                "label": label,
                "count": cnt,
                "percentage": round((cnt / total) * 100, 1) if total > 0 else 0.0,
            })
        return items

    demographics = []
    if total > 0:
        demographics = [
            {
                "key": "gender",
                "title": "Giới tính",
                "items": _build_demo_items(gender_counts, {"Khác", "Chưa cập nhật"}),
            },
            {
                "key": "age",
                "title": "Độ tuổi",
                "items": _build_demo_items(age_counts, {"Chưa cập nhật"}),
            },
            {
                "key": "experience",
                "title": "Kinh nghiệm",
                "items": _build_demo_items(exp_counts, {"Chưa cập nhật"}),
            },
        ]

    return {
        "totalEmployees": total,
        "totalActive": status_counts.get("Đang làm việc", 0),
        "totalProbation": status_counts.get("Thử việc", 0),
        "totalOnLeave": status_counts.get("Nghỉ phép", 0),
        "totalResigned": status_counts.get("Đã nghỉ việc", 0),
        "totalDepartments": len(distinct_depts),
        "averageExperienceYears": avg_exp,
        "averageAge": avg_age,
        "newHiresInRange": new_hires_in_range,
        "byStatus": by_status,
        "byDepartment": by_department,
        "departmentMode": "position" if dept_val else "department",
        "newHiresByMonth": new_hires_by_month,
        "demographics": demographics,
    }


def _compute_attendance_metrics(
    conn: Any,
    dept_val: Optional[str],
    start_d: date,
    end_d: date,
) -> Dict[str, Any]:
    s_iso = start_d.strftime("%Y-%m-%d")
    e_iso = end_d.strftime("%Y-%m-%d")

    holiday_dates: Set[date] = set()
    approved_leave_pairs: Set[Tuple[int, date]] = set()
    att_rows: List[Dict[str, Any]] = []

    with conn.cursor() as cursor:
        cursor.execute(
            "SELECT `date` FROM `holidays` WHERE `date` BETWEEN %s AND %s",
            (s_iso, e_iso),
        )
        for r in (cursor.fetchall() or []):
            hd = _to_date(r.get("date"))
            if hd is not None:
                holiday_dates.add(hd)

        lr_sql = """
            SELECT lr.user_id, lr.start_date, lr.end_date
            FROM `leave_requests` lr
            INNER JOIN `employees` e ON e.user_id = lr.user_id
            WHERE lr.status = 'Approved'
              AND lr.start_date <= %s
              AND lr.end_date >= %s
        """
        lr_params: List[Any] = [e_iso, s_iso]
        if dept_val:
            lr_sql += " AND e.department = %s"
            lr_params.append(dept_val)

        cursor.execute(lr_sql, tuple(lr_params))
        for lr in (cursor.fetchall() or []):
            uid = lr.get("user_id")
            ls = _to_date(lr.get("start_date"))
            le = _to_date(lr.get("end_date"))
            if uid is None or ls is None or le is None:
                continue
            cur = max(ls, start_d)
            stop = min(le, end_d)
            while cur <= stop:
                approved_leave_pairs.add((int(uid), cur))
                cur += timedelta(days=1)

        att_sql = """
            SELECT a.user_id, a.date, a.check_in_time, a.check_out_time, a.status
            FROM `attendances` a
            INNER JOIN `employees` e ON e.user_id = a.user_id
            WHERE a.date BETWEEN %s AND %s
        """
        att_params: List[Any] = [s_iso, e_iso]
        if dept_val:
            att_sql += " AND e.department = %s"
            att_params.append(dept_val)
        att_sql += " ORDER BY a.date ASC"

        cursor.execute(att_sql, tuple(att_params))
        att_rows = cursor.fetchall() or []

    daily_map: Dict[date, Dict[str, int]] = {}
    seen_pairs: Set[Tuple[int, date]] = set()

    def _bucket(d: date) -> Dict[str, int]:
        if d not in daily_map:
            daily_map[d] = {"on_time": 0, "late": 0, "early_leave": 0, "absent": 0, "leave": 0}
        return daily_map[d]

    for row in att_rows:
        ad = _to_date(row.get("date"))
        uid = row.get("user_id")
        if ad is None or uid is None:
            continue
        if ad.weekday() == payroll_config.WEEKLY_OFF_WEEKDAY or ad in holiday_dates:
            continue

        pair = (int(uid), ad)
        if pair in seen_pairs:
            continue
        seen_pairs.add(pair)

        category = _classify_attendance_row(row, pair in approved_leave_pairs)
        _bucket(ad)[category] += 1

    # Bổ sung ngày nghỉ phép đã duyệt chưa có dòng chấm công tương ứng
    for uid, ld in approved_leave_pairs:
        if ld.weekday() == payroll_config.WEEKLY_OFF_WEEKDAY or ld in holiday_dates:
            continue
        if (uid, ld) not in seen_pairs:
            seen_pairs.add((uid, ld))
            _bucket(ld)["leave"] += 1

    daily_series = []
    tot_on_time = 0
    tot_late = 0
    tot_early_leave = 0
    tot_absent = 0
    tot_leave = 0

    for d in sorted(daily_map.keys()):
        b = daily_map[d]
        tot_on_time += b["on_time"]
        tot_late += b["late"]
        tot_early_leave += b["early_leave"]
        tot_absent += b["absent"]
        tot_leave += b["leave"]
        daily_series.append({
            "date": d.strftime("%Y-%m-%d"),
            "label": d.strftime("%d/%m"),
            "onTime": b["on_time"],
            "late": b["late"],
            "earlyLeave": b["early_leave"],
            "absent": b["absent"],
            "leave": b["leave"],
        })

    present_total = tot_on_time + tot_late + tot_early_leave
    denom = present_total + tot_absent
    attendance_rate = round((present_total / denom) * 100, 1) if denom > 0 else None

    return {
        "attendanceRatePercent": attendance_rate,
        "summary": {
            "onTime": tot_on_time,
            "late": tot_late,
            "earlyLeave": tot_early_leave,
            "absent": tot_absent,
            "leave": tot_leave,
            "present": present_total,
            "totalWorkRecords": denom,
        },
        "daily": daily_series,
    }


def _fetch_overview(
    department: Optional[str],
    date_from: Optional[str],
    date_to: Optional[str],
) -> Dict[str, Any]:
    dept_val = _normalize_department(department)
    start_d, end_d = _resolve_date_range(date_from, date_to)
    ref_today = date.today()

    conn = get_db()
    if not conn:
        raise HTTPException(
            status_code=503,
            detail="Không thể kết nối cơ sở dữ liệu để tải dữ liệu phân tích.",
        )

    try:
        with conn.cursor() as cursor:
            # Danh sách tất cả phòng ban thật trong DB cho dropdown bộ lọc
            cursor.execute(
                """
                SELECT DISTINCT TRIM(department) AS dept
                FROM `employees`
                WHERE department IS NOT NULL AND TRIM(department) != ''
                ORDER BY dept ASC
                """
            )
            available_departments = [
                str(r["dept"]) for r in (cursor.fetchall() or []) if r.get("dept")
            ]

            emp_sql = """
                SELECT id, user_id, department, position, gender, birth_date,
                       hire_date, experience_years, status
                FROM `employees`
                WHERE 1=1
            """
            emp_params: List[Any] = []
            if dept_val:
                emp_sql += " AND department = %s"
                emp_params.append(dept_val)
            cursor.execute(emp_sql, tuple(emp_params))
            employees = cursor.fetchall() or []

        emp_metrics = _compute_employee_metrics(employees, dept_val, start_d, end_d, ref_today)
        att_metrics = _compute_attendance_metrics(conn, dept_val, start_d, end_d)

        return {
            "filters": {
                "department": dept_val or "",
                "dateFrom": start_d.strftime("%Y-%m-%d"),
                "dateTo": end_d.strftime("%Y-%m-%d"),
            },
            "availableDepartments": available_departments,
            "kpi": {
                "totalEmployees": emp_metrics["totalEmployees"],
                "totalActive": emp_metrics["totalActive"],
                "totalProbation": emp_metrics["totalProbation"],
                "totalOnLeave": emp_metrics["totalOnLeave"],
                "totalResigned": emp_metrics["totalResigned"],
                "totalDepartments": emp_metrics["totalDepartments"],
                "attendanceRatePercent": att_metrics["attendanceRatePercent"],
                "attendanceWorkRecords": att_metrics["summary"]["totalWorkRecords"],
                "averageExperienceYears": emp_metrics["averageExperienceYears"],
                "averageAge": emp_metrics["averageAge"],
                "newHiresInRange": emp_metrics["newHiresInRange"],
            },
            "byDepartment": emp_metrics["byDepartment"],
            "departmentMode": emp_metrics["departmentMode"],
            "byStatus": emp_metrics["byStatus"],
            "attendanceDaily": att_metrics["daily"],
            "attendanceSummary": att_metrics["summary"],
            "newHiresByMonth": emp_metrics["newHiresByMonth"],
            "demographics": emp_metrics["demographics"],
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Lỗi tải dữ liệu phân tích nhân sự")
        raise HTTPException(status_code=500, detail=f"Lỗi tải dữ liệu phân tích: {str(e)}")
    finally:
        conn.close()


@router.get("/overview")
def get_analytics_overview(
    department: Optional[str] = Query(None, description="Lọc theo phòng ban"),
    date_from: Optional[str] = Query(None, description="Ngày bắt đầu (YYYY-MM-DD)"),
    date_to: Optional[str] = Query(None, description="Ngày kết thúc (YYYY-MM-DD)"),
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    data = _fetch_overview(department, date_from, date_to)
    return {"success": True, "data": data}


@router.get("/kpi")
def get_kpi_summary(
    department: Optional[str] = Query(None, description="Lọc theo phòng ban"),
    date_from: Optional[str] = Query(None, description="Ngày bắt đầu (YYYY-MM-DD)"),
    date_to: Optional[str] = Query(None, description="Ngày kết thúc (YYYY-MM-DD)"),
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    overview = _fetch_overview(department, date_from, date_to)
    return {"success": True, "data": overview["kpi"]}


@router.get("/departments")
def get_department_distribution(
    department: Optional[str] = Query(None, description="Lọc theo phòng ban"),
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    overview = _fetch_overview(department, None, None)
    return {"success": True, "data": overview["byDepartment"]}


@router.get("/demographics")
def get_demographics(
    department: Optional[str] = Query(None, description="Lọc theo phòng ban"),
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    overview = _fetch_overview(department, None, None)
    return {"success": True, "data": overview["demographics"]}


@router.get("/attendance-trend")
def get_attendance_trend(
    department: Optional[str] = Query(None, description="Lọc theo phòng ban"),
    date_from: Optional[str] = Query(None, description="Ngày bắt đầu (YYYY-MM-DD)"),
    date_to: Optional[str] = Query(None, description="Ngày kết thúc (YYYY-MM-DD)"),
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    overview = _fetch_overview(department, date_from, date_to)
    return {"success": True, "data": overview["attendanceDaily"]}
