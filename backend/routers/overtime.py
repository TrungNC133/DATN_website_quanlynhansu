from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from typing import Any, Dict, List, Optional, Set

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from backend.config import payroll_config
from backend.config.payroll_config import (
    OT_MAX_HOURS_PER_DAY,
    OT_MAX_PAST_DAYS,
    OT_MONTHLY_WARNING_HOURS,
    OT_ROUNDING_STEP_HOURS,
    get_vn_holidays_for_year,
)
from backend.routers.payroll import (
    _require_db,
    _resolve_employee_id_for_auth_user,
    _resolve_user_id_for_employee,
)
from backend.services.auth_deps import (
    get_current_auth_user,
    require_admin_only,
    require_admin_or_hr,
)
from backend.services.payroll_service import (
    calculate_actual_overtime_hours,
    determine_ot_type,
)
from backend.services.notification_service import (
    get_approver_user_ids,
    get_display_name,
    get_user_id_by_employee_id,
    notify,
)

router = APIRouter(prefix="/api/overtime", tags=["Overtime"])


# ====================================================================
# PYDANTIC SCHEMAS
# ====================================================================

class OvertimeRequestCreateSchema(BaseModel):
    work_date: str = Field(..., min_length=10, max_length=10)
    requested_hours: Decimal
    reason: Optional[str] = ""


class OvertimeRequestUpdateSchema(BaseModel):
    work_date: str = Field(..., min_length=10, max_length=10)
    requested_hours: Decimal
    reason: Optional[str] = ""


class OvertimeApproveSchema(BaseModel):
    approved_hours: Optional[Decimal] = None
    review_note: Optional[str] = None


class OvertimeRejectSchema(BaseModel):
    review_note: str = Field(..., min_length=1)


class HolidayCreateSchema(BaseModel):
    date: str = Field(..., min_length=10, max_length=10)
    name: str = Field(..., min_length=1, max_length=150)


class HolidaySeedVnSchema(BaseModel):
    year: int = Field(..., ge=2020, le=2100)


# ====================================================================
# HELPERS
# ====================================================================

def _today() -> date:
    return date.today()


def _parse_iso_date(raw: str) -> date:
    try:
        return datetime.strptime(str(raw).strip()[:10], "%Y-%m-%d").date()
    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail="Ngày không hợp lệ (định dạng bắt buộc YYYY-MM-DD)",
        ) from exc


def _parse_hours(val: Any) -> Decimal:
    try:
        d = Decimal(str(val))
    except (InvalidOperation, ValueError) as exc:
        raise HTTPException(status_code=400, detail="Số giờ tăng ca không hợp lệ") from exc
    if d <= 0:
        raise HTTPException(status_code=400, detail="Số giờ tăng ca phải lớn hơn 0")
    if d % OT_ROUNDING_STEP_HOURS != 0:
        raise HTTPException(
            status_code=400,
            detail=f"Số giờ tăng ca phải là bội số của {OT_ROUNDING_STEP_HOURS} giờ",
        )
    return d


def _is_month_finalized(cursor, year: int, month: int) -> bool:
    cursor.execute(
        "SELECT `status` FROM `payroll_periods` WHERE `month` = %s AND `year` = %s LIMIT 1",
        (month, year),
    )
    row = cursor.fetchone()
    return bool(row and row.get("status") == "Đã chốt")


def _get_holiday_dates(cursor) -> Set[str]:
    cursor.execute("SELECT `date` FROM `holidays`")
    rows = cursor.fetchall() or []
    out: Set[str] = set()
    for r in rows:
        raw = r.get("date")
        if hasattr(raw, "strftime"):
            out.add(raw.strftime("%Y-%m-%d"))
        elif raw:
            out.add(str(raw)[:10])
    return out


def _fmt_time(val: Any) -> Optional[str]:
    if val is None:
        return None
    if isinstance(val, timedelta):
        total_sec = int(val.total_seconds())
        h = (total_sec // 3600) % 24
        m = (total_sec % 3600) // 60
        s = total_sec % 60
        return f"{h:02d}:{m:02d}:{s:02d}"
    return str(val)[:8]


def _validate_request_payload(
    cursor,
    *,
    employee_id: int,
    work_date_str: str,
    requested_hours: Decimal,
    exclude_request_id: Optional[int] = None,
) -> str:
    parsed_date = _parse_iso_date(work_date_str)
    hours = _parse_hours(requested_hours)

    min_allowed_date = _today() - timedelta(days=OT_MAX_PAST_DAYS)
    if parsed_date < min_allowed_date:
        raise HTTPException(
            status_code=400,
            detail=f"Chỉ được đăng ký tăng ca cho ngày tương lai hoặc quá khứ không quá {OT_MAX_PAST_DAYS} ngày",
        )

    if _is_month_finalized(cursor, parsed_date.year, parsed_date.month):
        raise HTTPException(
            status_code=400,
            detail=f"Tháng {parsed_date.month:02d}/{parsed_date.year} đã chốt lương, không thể tạo hoặc sửa đơn tăng ca",
        )

    holidays = _get_holiday_dates(cursor)
    ot_type = determine_ot_type(parsed_date, holidays)
    max_hours = OT_MAX_HOURS_PER_DAY[ot_type]
    if hours > max_hours:
        raise HTTPException(
            status_code=400,
            detail=f"Tăng ca {ot_type} tối đa {max_hours} giờ/ngày",
        )

    iso_str = parsed_date.strftime("%Y-%m-%d")
    if exclude_request_id is not None:
        cursor.execute(
            """
            SELECT `id` FROM `overtime_requests`
            WHERE `employee_id` = %s AND `work_date` = %s
              AND `status` IN ('Pending', 'Approved')
              AND `id` != %s
            LIMIT 1
            """,
            (employee_id, iso_str, exclude_request_id),
        )
    else:
        cursor.execute(
            """
            SELECT `id` FROM `overtime_requests`
            WHERE `employee_id` = %s AND `work_date` = %s
              AND `status` IN ('Pending', 'Approved')
            LIMIT 1
            """,
            (employee_id, iso_str),
        )
    if cursor.fetchone():
        raise HTTPException(
            status_code=400,
            detail=f"Bạn đã có đơn tăng ca còn hiệu lực (Chờ duyệt/Đã duyệt) cho ngày {iso_str}",
        )

    return ot_type


def _format_ot_row(
    row: Dict[str, Any],
    *,
    attendance_row: Optional[Dict[str, Any]] = None,
    monthly_approved_hours: Optional[Decimal] = None,
    is_period_finalized: bool = False,
) -> Dict[str, Any]:
    raw_wd = row.get("work_date")
    wd_str = raw_wd.strftime("%Y-%m-%d") if hasattr(raw_wd, "strftime") else str(raw_wd or "")[:10]
    ot_type = row.get("ot_type") or "Ngày thường"
    req_h = Decimal(str(row.get("requested_hours") or 0))
    app_h = Decimal(str(row["approved_hours"])) if row.get("approved_hours") is not None else None

    cin = _fmt_time(attendance_row.get("check_in_time")) if attendance_row else None
    cout = _fmt_time(attendance_row.get("check_out_time")) if attendance_row else None
    actual_res = calculate_actual_overtime_hours(ot_type, cin, cout)

    item: Dict[str, Any] = {
        "id": int(row["id"]),
        "employee_id": int(row["employee_id"]),
        "owner_user_id": int(row["user_id"]) if row.get("user_id") is not None else None,
        "owner_role_id": int(row["owner_role_id"]) if row.get("owner_role_id") is not None else None,
        "owner_role_name": row.get("owner_role_name") or "",
        "employee_code": row.get("employee_code") or "",
        "full_name": row.get("full_name") or "",
        "department": row.get("department") or "",
        "work_date": wd_str,
        "requested_hours": float(req_h),
        "approved_hours": float(app_h) if app_h is not None else None,
        "ot_type": ot_type,
        "reason": row.get("reason") or "",
        "status": row.get("status") or "Pending",
        "reviewed_by": int(row["reviewed_by"]) if row.get("reviewed_by") is not None else None,
        "reviewer_name": row.get("reviewer_name") or "",
        "reviewed_at": str(row.get("reviewed_at") or "") if row.get("reviewed_at") else None,
        "review_note": row.get("review_note") or "",
        "created_at": str(row.get("created_at") or ""),
        "check_in_time": cin,
        "check_out_time": cout,
        "actual_hours": float(actual_res["actual_hours"]),
        "attendance_warning": actual_res["warning"],
        "is_period_finalized": is_period_finalized,
    }
    if monthly_approved_hours is not None:
        item["monthly_approved_hours"] = float(monthly_approved_hours)
        item["over_monthly_limit"] = monthly_approved_hours > OT_MONTHLY_WARNING_HOURS
    return item


# ====================================================================
# EMPLOYEE ENDPOINTS
# ====================================================================

@router.post("/requests", status_code=status.HTTP_201_CREATED)
def create_overtime_request(
    payload: OvertimeRequestCreateSchema,
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            emp_id = _resolve_employee_id_for_auth_user(cursor, auth_user)
            if not emp_id:
                raise HTTPException(
                    status_code=404,
                    detail="Tài khoản này chưa liên kết hồ sơ nhân viên",
                )

            ot_type = _validate_request_payload(
                cursor,
                employee_id=emp_id,
                work_date_str=payload.work_date,
                requested_hours=payload.requested_hours,
            )
            parsed_date = _parse_iso_date(payload.work_date)
            hours = _parse_hours(payload.requested_hours)

            is_admin = auth_user.get("role_name") == "Admin" or int(auth_user.get("role_id") or 3) == 1
            auto_approve = is_admin and payroll_config.ADMIN_REQUEST_MODE == "AUTO_APPROVE"

            if auto_approve:
                admin_uid = int(auth_user["user_id"])
                cursor.execute(
                    """
                    INSERT INTO `overtime_requests`
                    (`employee_id`, `work_date`, `requested_hours`, `approved_hours`, `ot_type`, `reason`,
                     `status`, `reviewed_by`, `reviewed_at`, `review_note`)
                    VALUES (%s, %s, %s, %s, %s, %s, 'Approved', %s, NOW(), 'Admin tự duyệt')
                    """,
                    (
                        emp_id,
                        parsed_date.strftime("%Y-%m-%d"),
                        str(hours),
                        str(hours),
                        ot_type,
                        (payload.reason or "").strip(),
                        admin_uid,
                    ),
                )
                conn.commit()
                new_id = cursor.lastrowid
                return {
                    "success": True,
                    "message": f"Đã tạo và tự động phê duyệt đơn tăng ca ({hours} giờ — Admin tự duyệt)",
                    "data": {
                        "id": int(new_id),
                        "employee_id": emp_id,
                        "work_date": parsed_date.strftime("%Y-%m-%d"),
                        "requested_hours": float(hours),
                        "approved_hours": float(hours),
                        "ot_type": ot_type,
                        "status": "Approved",
                        "reviewed_by": admin_uid,
                        "review_note": "Admin tự duyệt",
                    },
                }

            cursor.execute(
                """
                INSERT INTO `overtime_requests`
                (`employee_id`, `work_date`, `requested_hours`, `approved_hours`, `ot_type`, `reason`, `status`)
                VALUES (%s, %s, %s, NULL, %s, %s, 'Pending')
                """,
                (emp_id, parsed_date.strftime("%Y-%m-%d"), str(hours), ot_type, (payload.reason or "").strip()),
            )
            conn.commit()
            new_id = cursor.lastrowid
            requester_uid = int(auth_user["user_id"])
            approvers = get_approver_user_ids(conn, requester_uid)
            if approvers:
                sender_name = get_display_name(
                    conn,
                    requester_uid,
                    fallback=auth_user.get("employee_name") or "Nhân viên",
                )
                notify(
                    conn,
                    approvers,
                    type="overtime_request",
                    title="Đơn đăng ký tăng ca mới chờ duyệt",
                    body=f"{sender_name} đăng ký tăng ca ngày {parsed_date.strftime('%Y-%m-%d')} ({float(hours):g} giờ).",
                    link_page="overtime",
                    related_type="overtime_request",
                    related_id=int(new_id),
                    exclude_user_id=requester_uid,
                )
            return {
                "success": True,
                "message": "Đã gửi đơn đăng ký tăng ca thành công (Chờ duyệt)",
                "data": {
                    "id": int(new_id),
                    "employee_id": emp_id,
                    "work_date": parsed_date.strftime("%Y-%m-%d"),
                    "requested_hours": float(hours),
                    "ot_type": ot_type,
                    "status": "Pending",
                },
            }
    finally:
        conn.close()


@router.get("/requests/mine")
def get_my_overtime_requests(
    month: Optional[int] = Query(None, ge=1, le=12),
    year: Optional[int] = Query(None, ge=2020, le=2100),
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            emp_id = _resolve_employee_id_for_auth_user(cursor, auth_user)
            if not emp_id:
                raise HTTPException(
                    status_code=404,
                    detail="Tài khoản này chưa liên kết hồ sơ nhân viên",
                )

            sql = """
                SELECT r.*,
                       e.employee_code, e.full_name, e.department, e.user_id,
                       rev.employee_name AS reviewer_name
                FROM `overtime_requests` r
                INNER JOIN `employees` e ON r.employee_id = e.id
                LEFT JOIN `users` rev ON r.reviewed_by = rev.id
                WHERE r.employee_id = %s
            """
            params: List[Any] = [emp_id]
            if year is not None:
                sql += " AND YEAR(r.work_date) = %s"
                params.append(year)
            if month is not None:
                sql += " AND MONTH(r.work_date) = %s"
                params.append(month)
            sql += " ORDER BY r.work_date DESC, r.id DESC"

            cursor.execute(sql, tuple(params))
            rows = cursor.fetchall() or []

            uid = int(auth_user["user_id"])
            att_map: Dict[str, Dict[str, Any]] = {}
            if rows:
                cursor.execute(
                    "SELECT `date`, `check_in_time`, `check_out_time`, `status` FROM `attendances` WHERE `user_id` = %s",
                    (uid,),
                )
                for a in (cursor.fetchall() or []):
                    d = a.get("date")
                    d_str = d.strftime("%Y-%m-%d") if hasattr(d, "strftime") else str(d or "")[:10]
                    att_map[d_str] = a

            finalized_cache: Dict[tuple, bool] = {}
            data = []
            for r in rows:
                raw_wd = r.get("work_date")
                wd_str = raw_wd.strftime("%Y-%m-%d") if hasattr(raw_wd, "strftime") else str(raw_wd or "")[:10]
                ym = (int(wd_str[:4]), int(wd_str[5:7])) if len(wd_str) >= 7 else (0, 0)
                if ym not in finalized_cache and ym[0] > 0:
                    finalized_cache[ym] = _is_month_finalized(cursor, ym[0], ym[1])
                data.append(
                    _format_ot_row(
                        r,
                        attendance_row=att_map.get(wd_str),
                        is_period_finalized=finalized_cache.get(ym, False),
                    )
                )
            return {"success": True, "data": data}
    finally:
        conn.close()


@router.put("/requests/{request_id}")
def update_my_overtime_request(
    request_id: int,
    payload: OvertimeRequestUpdateSchema,
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            emp_id = _resolve_employee_id_for_auth_user(cursor, auth_user)
            if not emp_id:
                raise HTTPException(status_code=404, detail="Không tìm thấy hồ sơ nhân viên")

            cursor.execute("SELECT * FROM `overtime_requests` WHERE `id` = %s", (request_id,))
            existing = cursor.fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Không tìm thấy đơn tăng ca")
            if int(existing["employee_id"]) != emp_id:
                raise HTTPException(status_code=403, detail="Bạn chỉ có quyền sửa đơn tăng ca của chính mình")
            if existing["status"] != "Pending":
                raise HTTPException(status_code=400, detail="Chỉ được sửa đơn đang ở trạng thái Chờ duyệt (Pending)")

            old_wd = _parse_iso_date(str(existing["work_date"]))
            if _is_month_finalized(cursor, old_wd.year, old_wd.month):
                raise HTTPException(status_code=400, detail="Tháng của đơn đã chốt lương, không thể sửa")

            ot_type = _validate_request_payload(
                cursor,
                employee_id=emp_id,
                work_date_str=payload.work_date,
                requested_hours=payload.requested_hours,
                exclude_request_id=request_id,
            )
            parsed_date = _parse_iso_date(payload.work_date)
            hours = _parse_hours(payload.requested_hours)

            cursor.execute(
                """
                UPDATE `overtime_requests`
                SET `work_date` = %s, `requested_hours` = %s, `ot_type` = %s, `reason` = %s
                WHERE `id` = %s
                """,
                (parsed_date.strftime("%Y-%m-%d"), str(hours), ot_type, (payload.reason or "").strip(), request_id),
            )
            conn.commit()
            return {
                "success": True,
                "message": "Đã cập nhật đơn tăng ca thành công",
                "data": {
                    "id": request_id,
                    "work_date": parsed_date.strftime("%Y-%m-%d"),
                    "requested_hours": float(hours),
                    "ot_type": ot_type,
                    "status": "Pending",
                },
            }
    finally:
        conn.close()


@router.post("/requests/{request_id}/cancel")
def cancel_my_overtime_request(
    request_id: int,
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            emp_id = _resolve_employee_id_for_auth_user(cursor, auth_user)
            if not emp_id:
                raise HTTPException(status_code=404, detail="Không tìm thấy hồ sơ nhân viên")

            cursor.execute("SELECT * FROM `overtime_requests` WHERE `id` = %s", (request_id,))
            existing = cursor.fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Không tìm thấy đơn tăng ca")
            if int(existing["employee_id"]) != emp_id:
                raise HTTPException(status_code=403, detail="Bạn chỉ có quyền hủy đơn tăng ca của chính mình")
            if existing["status"] != "Pending":
                raise HTTPException(status_code=400, detail="Chỉ được hủy đơn đang ở trạng thái Chờ duyệt (Pending)")

            old_wd = _parse_iso_date(str(existing["work_date"]))
            if _is_month_finalized(cursor, old_wd.year, old_wd.month):
                raise HTTPException(status_code=400, detail="Tháng của đơn đã chốt lương, không thể hủy")

            cursor.execute(
                "UPDATE `overtime_requests` SET `status` = 'Cancelled' WHERE `id` = %s",
                (request_id,),
            )
            conn.commit()
            return {"success": True, "message": "Đã hủy đơn đăng ký tăng ca"}
    finally:
        conn.close()


# ====================================================================
# HR / ADMIN ENDPOINTS
# ====================================================================

@router.get("/requests")
def list_overtime_requests(
    req_status: Optional[str] = Query(None, alias="status"),
    month: Optional[int] = Query(None, ge=1, le=12),
    year: Optional[int] = Query(None, ge=2020, le=2100),
    department: Optional[str] = Query(None),
    employee_id: Optional[int] = Query(None),
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            sql = """
                SELECT r.*,
                       e.employee_code, e.full_name, e.department, e.user_id,
                       owner_u.role_id AS owner_role_id,
                       owner_r.role_name AS owner_role_name,
                       rev.employee_name AS reviewer_name
                FROM `overtime_requests` r
                INNER JOIN `employees` e ON r.employee_id = e.id
                LEFT JOIN `users` owner_u ON e.user_id = owner_u.id
                LEFT JOIN `roles` owner_r ON owner_u.role_id = owner_r.id
                LEFT JOIN `users` rev ON r.reviewed_by = rev.id
                WHERE 1=1
            """
            params: List[Any] = []
            if req_status and req_status != "Tất cả":
                sql += " AND r.status = %s"
                params.append(req_status)
            if year is not None:
                sql += " AND YEAR(r.work_date) = %s"
                params.append(year)
            if month is not None:
                sql += " AND MONTH(r.work_date) = %s"
                params.append(month)
            if department and department != "Tất cả":
                sql += " AND e.department = %s"
                params.append(department)
            if employee_id is not None:
                sql += " AND r.employee_id = %s"
                params.append(employee_id)
            sql += " ORDER BY r.work_date DESC, r.id DESC"

            cursor.execute(sql, tuple(params))
            rows = cursor.fetchall() or []

            # Nạp chấm công và tổng giờ duyệt trong tháng cho từng (employee_id, year, month)
            att_cache: Dict[tuple, Optional[Dict[str, Any]]] = {}
            monthly_cache: Dict[tuple, Decimal] = {}
            finalized_cache: Dict[tuple, bool] = {}

            data = []
            for r in rows:
                emp_id = int(r["employee_id"])
                uid = _resolve_user_id_for_employee(cursor, {"id": emp_id, "user_id": r.get("user_id"), "full_name": r.get("full_name")})
                raw_wd = r.get("work_date")
                wd_str = raw_wd.strftime("%Y-%m-%d") if hasattr(raw_wd, "strftime") else str(raw_wd or "")[:10]
                y_val, m_val = (int(wd_str[:4]), int(wd_str[5:7])) if len(wd_str) >= 7 else (0, 0)

                att_key = (uid, wd_str)
                if att_key not in att_cache:
                    if uid is not None and wd_str:
                        cursor.execute(
                            "SELECT `date`, `check_in_time`, `check_out_time`, `status` FROM `attendances` WHERE `user_id` = %s AND `date` = %s LIMIT 1",
                            (uid, wd_str),
                        )
                        att_cache[att_key] = cursor.fetchone()
                    else:
                        att_cache[att_key] = None

                m_key = (emp_id, y_val, m_val)
                if m_key not in monthly_cache:
                    cursor.execute(
                        """
                        SELECT COALESCE(SUM(COALESCE(`approved_hours`, `requested_hours`)), 0) AS total_h
                        FROM `overtime_requests`
                        WHERE `employee_id` = %s AND `status` = 'Approved'
                          AND YEAR(`work_date`) = %s AND MONTH(`work_date`) = %s
                        """,
                        (emp_id, y_val, m_val),
                    )
                    m_row = cursor.fetchone()
                    monthly_cache[m_key] = Decimal(str((m_row or {}).get("total_h") or 0))

                ym_key = (y_val, m_val)
                if ym_key not in finalized_cache and y_val > 0:
                    finalized_cache[ym_key] = _is_month_finalized(cursor, y_val, m_val)

                data.append(
                    _format_ot_row(
                        r,
                        attendance_row=att_cache[att_key],
                        monthly_approved_hours=monthly_cache[m_key],
                        is_period_finalized=finalized_cache.get(ym_key, False),
                    )
                )

            return {"success": True, "data": data, "total": len(data)}
    finally:
        conn.close()


def _check_ot_review_permission(cursor, owner_employee_id: int, auth_user: Dict[str, Any], action_label: str) -> None:
    """Cấm tự duyệt/từ chối đơn của chính mình; đơn của HR/Admin chỉ Admin mới được duyệt/từ chối."""
    reviewer_emp_id = _resolve_employee_id_for_auth_user(cursor, auth_user)
    if reviewer_emp_id is not None and int(owner_employee_id) == int(reviewer_emp_id):
        raise HTTPException(
            status_code=403,
            detail=f"Không được tự {action_label} đơn tăng ca của chính mình",
        )
    actor_is_admin = auth_user.get("role_name") == "Admin" or int(auth_user.get("role_id") or 3) == 1
    if not actor_is_admin:
        cursor.execute(
            """
            SELECT u.`role_id`, r.`role_name`
            FROM `employees` e
            INNER JOIN `users` u ON e.`user_id` = u.`id`
            LEFT JOIN `roles` r ON u.`role_id` = r.`id`
            WHERE e.`id` = %s
            LIMIT 1
            """,
            (int(owner_employee_id),),
        )
        owner_row = cursor.fetchone()
        if owner_row:
            owner_role_id = int(owner_row.get("role_id") or 3)
            owner_role_name = str(owner_row.get("role_name") or "").strip()
            if owner_role_id in (1, 2) or owner_role_name in ("Admin", "HR"):
                raise HTTPException(
                    status_code=403,
                    detail="Đơn tăng ca của HR/Admin chỉ Admin mới có quyền duyệt hoặc từ chối",
                )


@router.post("/requests/{request_id}/approve")
def approve_overtime_request(
    request_id: int,
    payload: OvertimeApproveSchema = OvertimeApproveSchema(),
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `overtime_requests` WHERE `id` = %s", (request_id,))
            existing = cursor.fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Không tìm thấy đơn tăng ca")
            if existing["status"] != "Pending":
                raise HTTPException(
                    status_code=400,
                    detail=f"Chỉ được duyệt đơn đang Chờ duyệt (trạng thái hiện tại: {existing['status']})",
                )

            _check_ot_review_permission(cursor, int(existing["employee_id"]), auth_user, "duyệt")

            wd = _parse_iso_date(str(existing["work_date"]))
            if _is_month_finalized(cursor, wd.year, wd.month):
                raise HTTPException(
                    status_code=400,
                    detail=f"Tháng {wd.month:02d}/{wd.year} đã chốt lương, không thể duyệt đơn tăng ca",
                )

            req_hours = Decimal(str(existing["requested_hours"]))
            if payload.approved_hours is not None:
                app_hours = _parse_hours(payload.approved_hours)
                if app_hours > req_hours:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Số giờ duyệt ({app_hours}) không được vượt quá số giờ nhân viên đăng ký ({req_hours})",
                    )
            else:
                app_hours = req_hours

            cursor.execute(
                """
                UPDATE `overtime_requests`
                SET `status` = 'Approved',
                    `approved_hours` = %s,
                    `reviewed_by` = %s,
                    `reviewed_at` = NOW(),
                    `review_note` = %s
                WHERE `id` = %s
                """,
                (str(app_hours), int(auth_user["user_id"]), (payload.review_note or "").strip() or None, request_id),
            )
            conn.commit()
            owner_uid = get_user_id_by_employee_id(conn, int(existing["employee_id"]))
            if owner_uid:
                wd_str = str(existing.get("work_date") or "")[:10]
                note_str = (payload.review_note or "").strip()
                if app_hours < req_hours:
                    body_msg = (
                        f"Đơn tăng ca ngày {wd_str} được duyệt {float(app_hours):g} giờ "
                        f"(giảm từ {float(req_hours):g} giờ đăng ký)."
                    )
                else:
                    body_msg = f"Đơn tăng ca ngày {wd_str} đã được phê duyệt ({float(app_hours):g} giờ)."
                if note_str:
                    body_msg += f" Ghi chú: {note_str}"
                notify(
                    conn,
                    [owner_uid],
                    type="overtime_decision",
                    title="Đơn tăng ca đã được phê duyệt",
                    body=body_msg,
                    link_page="my-overtime",
                    related_type="overtime_request",
                    related_id=request_id,
                    exclude_user_id=int(auth_user["user_id"]),
                )
            return {
                "success": True,
                "message": f"Đã phê duyệt đơn tăng ca ({app_hours} giờ)",
                "data": {"id": request_id, "status": "Approved", "approved_hours": float(app_hours)},
            }
    finally:
        conn.close()


@router.post("/requests/{request_id}/reject")
def reject_overtime_request(
    request_id: int,
    payload: OvertimeRejectSchema,
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    note = (payload.review_note or "").strip()
    if not note:
        raise HTTPException(status_code=400, detail="Vui lòng nhập lý do từ chối đơn tăng ca")

    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `overtime_requests` WHERE `id` = %s", (request_id,))
            existing = cursor.fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Không tìm thấy đơn tăng ca")
            if existing["status"] not in ("Pending", "Approved"):
                raise HTTPException(
                    status_code=400,
                    detail=f"Không thể từ chối đơn ở trạng thái '{existing['status']}'",
                )

            _check_ot_review_permission(cursor, int(existing["employee_id"]), auth_user, "từ chối")

            wd = _parse_iso_date(str(existing["work_date"]))
            if _is_month_finalized(cursor, wd.year, wd.month):
                raise HTTPException(
                    status_code=400,
                    detail=f"Tháng {wd.month:02d}/{wd.year} đã chốt lương, không thể từ chối đơn tăng ca",
                )

            cursor.execute(
                """
                UPDATE `overtime_requests`
                SET `status` = 'Rejected',
                    `approved_hours` = NULL,
                    `reviewed_by` = %s,
                    `reviewed_at` = NOW(),
                    `review_note` = %s
                WHERE `id` = %s
                """,
                (int(auth_user["user_id"]), note, request_id),
            )
            conn.commit()
            owner_uid = get_user_id_by_employee_id(conn, int(existing["employee_id"]))
            if owner_uid:
                wd_str = str(existing.get("work_date") or "")[:10]
                was_approved = existing.get("status") == "Approved"
                notif_title = "Đơn tăng ca đã duyệt bị hủy" if was_approved else "Đơn tăng ca bị từ chối"
                notif_body = (
                    f"Đơn tăng ca ngày {wd_str} (đã duyệt trước đó) đã bị hủy. Lý do: {note}"
                    if was_approved
                    else f"Đơn tăng ca ngày {wd_str} của bạn đã bị từ chối. Lý do: {note}"
                )
                notify(
                    conn,
                    [owner_uid],
                    type="overtime_decision",
                    title=notif_title,
                    body=notif_body,
                    link_page="my-overtime",
                    related_type="overtime_request",
                    related_id=request_id,
                    exclude_user_id=int(auth_user["user_id"]),
                )
            return {
                "success": True,
                "message": "Đã từ chối đơn tăng ca",
                "data": {"id": request_id, "status": "Rejected", "review_note": note},
            }
    finally:
        conn.close()


# ====================================================================
# HOLIDAYS MANAGEMENT (GET: all authenticated; POST/DELETE: Admin only)
# ====================================================================

@router.get("/holidays")
def list_holidays(
    year: Optional[int] = Query(None, ge=2020, le=2100),
    _user: Dict[str, Any] = Depends(get_current_auth_user),
):
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            if year is not None:
                cursor.execute(
                    "SELECT `id`, `date`, `name` FROM `holidays` WHERE YEAR(`date`) = %s ORDER BY `date` ASC",
                    (year,),
                )
            else:
                cursor.execute("SELECT `id`, `date`, `name` FROM `holidays` ORDER BY `date` ASC")
            rows = cursor.fetchall() or []
            return {
                "success": True,
                "data": [
                    {
                        "id": int(r["id"]),
                        "date": r["date"].strftime("%Y-%m-%d") if hasattr(r["date"], "strftime") else str(r["date"])[:10],
                        "name": r["name"],
                    }
                    for r in rows
                ],
            }
    finally:
        conn.close()


@router.post("/holidays", status_code=status.HTTP_201_CREATED)
def create_holiday(
    payload: HolidayCreateSchema,
    _user: Dict[str, Any] = Depends(require_admin_only),
):
    parsed = _parse_iso_date(payload.date)
    iso_str = parsed.strftime("%Y-%m-%d")
    clean_name = payload.name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Tên ngày lễ không được để trống")

    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT `id` FROM `holidays` WHERE `date` = %s LIMIT 1", (iso_str,))
            if cursor.fetchone():
                raise HTTPException(status_code=400, detail=f"Ngày lễ {iso_str} đã tồn tại")

            cursor.execute(
                "INSERT INTO `holidays` (`date`, `name`) VALUES (%s, %s)",
                (iso_str, clean_name),
            )
            conn.commit()
            return {
                "success": True,
                "message": f"Đã thêm ngày lễ {clean_name} ({iso_str})",
                "data": {"id": int(cursor.lastrowid), "date": iso_str, "name": clean_name},
            }
    finally:
        conn.close()


@router.delete("/holidays/{holiday_id}")
def delete_holiday(
    holiday_id: int,
    _user: Dict[str, Any] = Depends(require_admin_only),
):
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT `id` FROM `holidays` WHERE `id` = %s LIMIT 1", (holiday_id,))
            if not cursor.fetchone():
                raise HTTPException(status_code=404, detail="Không tìm thấy ngày lễ")
            cursor.execute("DELETE FROM `holidays` WHERE `id` = %s", (holiday_id,))
            conn.commit()
            return {"success": True, "message": "Đã xóa ngày lễ thành công"}
    finally:
        conn.close()


@router.post("/holidays/seed-vn")
def seed_vietnam_holidays(
    payload: HolidaySeedVnSchema,
    _user: Dict[str, Any] = Depends(require_admin_only),
):
    """Tạo nhanh danh sách ngày lễ, Tết chính thức Việt Nam cho năm được chọn (bỏ qua ngày đã có)."""
    items = get_vn_holidays_for_year(payload.year)
    conn = _require_db()
    try:
        added = 0
        skipped = 0
        with conn.cursor() as cursor:
            for iso_date, name in items:
                cursor.execute("SELECT `id` FROM `holidays` WHERE `date` = %s LIMIT 1", (iso_date,))
                if cursor.fetchone():
                    skipped += 1
                    continue
                cursor.execute(
                    "INSERT INTO `holidays` (`date`, `name`) VALUES (%s, %s)",
                    (iso_date, name),
                )
                added += 1
            conn.commit()
        return {
            "success": True,
            "message": f"Đã nạp {added} ngày lễ Việt Nam năm {payload.year} (bỏ qua {skipped} ngày đã có)",
            "added_count": added,
            "skipped_count": skipped,
        }
    finally:
        conn.close()
