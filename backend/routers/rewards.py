from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from backend.config.payroll_config import RECORD_TYPE_REWARD, REWARD_FORM_CASH
from backend.routers.payroll import (
    _require_db,
    _resolve_employee_id_for_auth_user,
)
from backend.services.auth_deps import (
    get_current_auth_user,
    require_admin_or_hr,
)
from backend.services.payroll_service import (
    validate_reward_discipline_action,
    validate_reward_discipline_record,
)
from backend.services.notification_service import (
    get_admin_approver_user_ids,
    get_display_name,
    get_user_id_by_employee_id,
    notify,
)

router = APIRouter(prefix="/api/rewards", tags=["Rewards & Disciplines"])


# ====================================================================
# PYDANTIC SCHEMAS
# ====================================================================

class RewardDisciplineCreateSchema(BaseModel):
    employee_id: int
    record_type: str
    form: str
    title: str = Field(..., min_length=1, max_length=200)
    reason: Optional[str] = ""
    decision_no: Optional[str] = None
    record_date: str = Field(..., min_length=10, max_length=10)
    effective_month: Optional[int] = None
    effective_year: Optional[int] = None
    amount: int = 0
    is_taxable: bool = True


class RewardDisciplineUpdateSchema(BaseModel):
    record_type: str
    form: str
    title: str = Field(..., min_length=1, max_length=200)
    reason: Optional[str] = ""
    decision_no: Optional[str] = None
    record_date: str = Field(..., min_length=10, max_length=10)
    effective_month: Optional[int] = None
    effective_year: Optional[int] = None
    amount: int = 0
    is_taxable: bool = True


class RewardReviewSchema(BaseModel):
    review_note: Optional[str] = None


# ====================================================================
# HELPERS
# ====================================================================

def _is_admin(auth_user: Dict[str, Any]) -> bool:
    return auth_user.get("role_name") == "Admin" or int(auth_user.get("role_id") or 0) == 1


def _parse_iso_date(raw: str) -> str:
    try:
        return datetime.strptime(str(raw).strip()[:10], "%Y-%m-%d").strftime("%Y-%m-%d")
    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail="Ngày quyết định không hợp lệ (định dạng bắt buộc YYYY-MM-DD)",
        ) from exc


def _is_month_finalized(cursor, year: Optional[int], month: Optional[int]) -> bool:
    if not year or not month:
        return False
    cursor.execute(
        "SELECT `status` FROM `payroll_periods` WHERE `month` = %s AND `year` = %s LIMIT 1",
        (int(month), int(year)),
    )
    row = cursor.fetchone()
    return bool(row and row.get("status") == "Đã chốt")


def _format_row(row: Dict[str, Any], is_period_finalized: bool = False) -> Dict[str, Any]:
    raw_d = row.get("record_date")
    d_str = raw_d.strftime("%Y-%m-%d") if hasattr(raw_d, "strftime") else str(raw_d or "")[:10]
    return {
        "id": int(row["id"]),
        "employee_id": int(row["employee_id"]),
        "employee_code": row.get("employee_code") or "",
        "full_name": row.get("full_name") or "",
        "department": row.get("department") or "",
        "record_type": row["record_type"],
        "form": row["form"],
        "title": row["title"],
        "reason": row.get("reason") or "",
        "decision_no": row.get("decision_no") or "",
        "record_date": d_str,
        "effective_month": int(row["effective_month"]) if row.get("effective_month") is not None else None,
        "effective_year": int(row["effective_year"]) if row.get("effective_year") is not None else None,
        "amount": int(row.get("amount") or 0),
        "is_taxable": bool(row.get("is_taxable", 1)),
        "status": row["status"],
        "created_by": int(row["created_by"]) if row.get("created_by") is not None else None,
        "creator_name": row.get("creator_name") or "",
        "reviewed_by": int(row["reviewed_by"]) if row.get("reviewed_by") is not None else None,
        "reviewer_name": row.get("reviewer_name") or "",
        "reviewed_at": str(row.get("reviewed_at") or "") if row.get("reviewed_at") else None,
        "review_note": row.get("review_note") or "",
        "created_at": str(row.get("created_at") or ""),
        "is_period_finalized": is_period_finalized,
    }


def _is_cash_reward_row(row: Dict[str, Any]) -> bool:
    return row.get("record_type") == RECORD_TYPE_REWARD and row.get("form") == REWARD_FORM_CASH


# ====================================================================
# EMPLOYEE ENDPOINT
# ====================================================================

@router.get("/mine")
def get_my_rewards_disciplines(
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """Nhân viên xem các bản ghi Khen thưởng & Kỷ luật ĐÃ DUYỆT của chính mình."""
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
                       e.employee_code, e.full_name, e.department,
                       cr.employee_name AS creator_name,
                       rv.employee_name AS reviewer_name
                FROM `reward_discipline_records` r
                INNER JOIN `employees` e ON r.employee_id = e.id
                LEFT JOIN `users` cr ON r.created_by = cr.id
                LEFT JOIN `users` rv ON r.reviewed_by = rv.id
                WHERE r.employee_id = %s AND r.status = 'Approved'
                ORDER BY r.record_date DESC, r.id DESC
                """,
                (emp_id,),
            )
            rows = cursor.fetchall() or []
            return {"success": True, "data": [_format_row(r) for r in rows]}
    finally:
        conn.close()


# ====================================================================
# HR / ADMIN ENDPOINTS
# ====================================================================

@router.get("")
def list_rewards_disciplines(
    record_type: Optional[str] = Query(None),
    req_status: Optional[str] = Query(None, alias="status"),
    month: Optional[int] = Query(None, ge=1, le=12),
    year: Optional[int] = Query(None, ge=2020, le=2100),
    department: Optional[str] = Query(None),
    employee_id: Optional[int] = Query(None),
    search: Optional[str] = Query(None),
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            sql = """
                SELECT r.*,
                       e.employee_code, e.full_name, e.department,
                       cr.employee_name AS creator_name,
                       rv.employee_name AS reviewer_name
                FROM `reward_discipline_records` r
                INNER JOIN `employees` e ON r.employee_id = e.id
                LEFT JOIN `users` cr ON r.created_by = cr.id
                LEFT JOIN `users` rv ON r.reviewed_by = rv.id
                WHERE 1=1
            """
            params: List[Any] = []
            if record_type and record_type != "Tất cả":
                sql += " AND r.record_type = %s"
                params.append(record_type)
            if req_status and req_status != "Tất cả":
                sql += " AND r.status = %s"
                params.append(req_status)
            if year is not None:
                sql += " AND (r.effective_year = %s OR (r.effective_year IS NULL AND YEAR(r.record_date) = %s))"
                params.extend([year, year])
            if month is not None:
                sql += " AND (r.effective_month = %s OR (r.effective_month IS NULL AND MONTH(r.record_date) = %s))"
                params.extend([month, month])
            if department and department != "Tất cả":
                sql += " AND e.department = %s"
                params.append(department)
            if employee_id is not None:
                sql += " AND r.employee_id = %s"
                params.append(employee_id)
            sql += " ORDER BY r.record_date DESC, r.id DESC"

            cursor.execute(sql, tuple(params) if params else None)
            rows = cursor.fetchall() or []

            kw = (search or "").strip().lower()
            finalized_cache: Dict[tuple, bool] = {}
            data: List[Dict[str, Any]] = []
            for r in rows:
                if kw:
                    hay = f"{r.get('full_name', '')} {r.get('employee_code', '')} {r.get('title', '')} {r.get('decision_no', '')}".lower()
                    if kw not in hay:
                        continue
                is_fin = False
                if _is_cash_reward_row(r) and r.get("effective_year") and r.get("effective_month"):
                    ym = (int(r["effective_year"]), int(r["effective_month"]))
                    if ym not in finalized_cache:
                        finalized_cache[ym] = _is_month_finalized(cursor, ym[0], ym[1])
                    is_fin = finalized_cache[ym]
                data.append(_format_row(r, is_period_finalized=is_fin))
            return {"success": True, "data": data, "total": len(data)}
    finally:
        conn.close()


@router.post("", status_code=status.HTTP_201_CREATED)
def create_reward_discipline(
    payload: RewardDisciplineCreateSchema,
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    record_date_str = _parse_iso_date(payload.record_date)
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT `id` FROM `employees` WHERE `id` = %s LIMIT 1", (payload.employee_id,))
            if not cursor.fetchone():
                raise HTTPException(status_code=404, detail="Không tìm thấy nhân viên")

            actor_emp_id = _resolve_employee_id_for_auth_user(cursor, auth_user)
            is_fin = _is_month_finalized(cursor, payload.effective_year, payload.effective_month)
            try:
                norm = validate_reward_discipline_record(
                    record_type=payload.record_type,
                    form=payload.form,
                    title=payload.title,
                    amount=payload.amount,
                    effective_month=payload.effective_month,
                    effective_year=payload.effective_year,
                    employee_id=payload.employee_id,
                    actor_employee_id=actor_emp_id,
                    is_month_finalized=is_fin,
                )
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc

            admin_flag = _is_admin(auth_user)
            init_status = "Approved" if admin_flag else "Pending"
            reviewed_by = int(auth_user["user_id"]) if admin_flag else None

            cursor.execute(
                """
                INSERT INTO `reward_discipline_records`
                (`employee_id`, `record_type`, `form`, `title`, `reason`, `decision_no`,
                 `record_date`, `effective_month`, `effective_year`, `amount`, `is_taxable`,
                 `status`, `created_by`, `reviewed_by`, `reviewed_at`)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    payload.employee_id,
                    payload.record_type,
                    payload.form,
                    payload.title.strip(),
                    (payload.reason or "").strip(),
                    (payload.decision_no or "").strip() or None,
                    record_date_str,
                    norm["effective_month"],
                    norm["effective_year"],
                    norm["amount"],
                    1 if (norm["is_cash_reward"] and payload.is_taxable) else (0 if norm["is_cash_reward"] else 1),
                    init_status,
                    int(auth_user["user_id"]),
                    reviewed_by,
                    datetime.now().strftime("%Y-%m-%d %H:%M:%S") if admin_flag else None,
                ),
            )
            conn.commit()
            new_id = int(cursor.lastrowid)
            actor_uid = int(auth_user["user_id"])
            is_reward = payload.record_type == RECORD_TYPE_REWARD
            if init_status == "Pending":
                admin_ids = get_admin_approver_user_ids(conn, exclude_user_id=actor_uid)
                if admin_ids:
                    creator_name = get_display_name(
                        conn,
                        actor_uid,
                        fallback=auth_user.get("employee_name") or "HR",
                    )
                    notify(
                        conn,
                        admin_ids,
                        type="reward_request",
                        title=f"Đề xuất {'khen thưởng' if is_reward else 'kỷ luật'} mới chờ duyệt",
                        body=f"{creator_name} vừa tạo đề xuất {payload.record_type.lower()} ({payload.form}) đang chờ Admin phê duyệt.",
                        link_page="rewards",
                        related_type="reward_discipline",
                        related_id=new_id,
                        exclude_user_id=actor_uid,
                    )
            else:
                target_uid = get_user_id_by_employee_id(conn, payload.employee_id)
                if target_uid:
                    if is_reward:
                        emp_title = "Bạn nhận được quyết định khen thưởng mới"
                        emp_body = (
                            f"Bạn vừa được khen thưởng ({payload.form}: {payload.title.strip()}). "
                            "Xem chi tiết tại mục Khen thưởng & Kỷ luật của tôi."
                        )
                    else:
                        emp_title = "Bạn có một quyết định kỷ luật mới"
                        emp_body = (
                            f"Bạn có một quyết định kỷ luật ({payload.form}). "
                            "Vui lòng xem chi tiết tại mục Khen thưởng & Kỷ luật của tôi."
                        )
                    notify(
                        conn,
                        [target_uid],
                        type="reward_decision",
                        title=emp_title,
                        body=emp_body,
                        link_page="my-rewards",
                        related_type="reward_discipline",
                        related_id=new_id,
                        exclude_user_id=actor_uid,
                    )
            return {
                "success": True,
                "message": (
                    "Đã tạo và tự động phê duyệt bản ghi"
                    if admin_flag
                    else "Đã tạo bản ghi thành công (Chờ Admin duyệt)"
                ),
                "data": {
                    "id": new_id,
                    "employee_id": payload.employee_id,
                    "record_type": payload.record_type,
                    "form": payload.form,
                    "amount": norm["amount"],
                    "status": init_status,
                },
            }
    finally:
        conn.close()


@router.put("/{record_id}")
def update_reward_discipline(
    record_id: int,
    payload: RewardDisciplineUpdateSchema,
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    record_date_str = _parse_iso_date(payload.record_date)
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `reward_discipline_records` WHERE `id` = %s", (record_id,))
            existing = cursor.fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Không tìm thấy bản ghi")

            actor_emp_id = _resolve_employee_id_for_auth_user(cursor, auth_user)
            old_fin = _is_month_finalized(cursor, existing.get("effective_year"), existing.get("effective_month"))
            new_fin = _is_month_finalized(cursor, payload.effective_year, payload.effective_month)
            try:
                validate_reward_discipline_action(
                    action="edit",
                    current_status=existing["status"],
                    employee_id=int(existing["employee_id"]),
                    actor_employee_id=actor_emp_id,
                    actor_is_admin=_is_admin(auth_user),
                    is_creator=(existing.get("created_by") == int(auth_user["user_id"])),
                    is_cash_reward=_is_cash_reward_row(existing),
                    is_month_finalized=old_fin,
                )
                norm = validate_reward_discipline_record(
                    record_type=payload.record_type,
                    form=payload.form,
                    title=payload.title,
                    amount=payload.amount,
                    effective_month=payload.effective_month,
                    effective_year=payload.effective_year,
                    employee_id=int(existing["employee_id"]),
                    actor_employee_id=actor_emp_id,
                    is_month_finalized=new_fin,
                )
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc

            cursor.execute(
                """
                UPDATE `reward_discipline_records`
                SET `record_type` = %s, `form` = %s, `title` = %s, `reason` = %s,
                    `decision_no` = %s, `record_date` = %s, `effective_month` = %s,
                    `effective_year` = %s, `amount` = %s, `is_taxable` = %s
                WHERE `id` = %s
                """,
                (
                    payload.record_type,
                    payload.form,
                    payload.title.strip(),
                    (payload.reason or "").strip(),
                    (payload.decision_no or "").strip() or None,
                    record_date_str,
                    norm["effective_month"],
                    norm["effective_year"],
                    norm["amount"],
                    1 if (norm["is_cash_reward"] and payload.is_taxable) else (0 if norm["is_cash_reward"] else 1),
                    record_id,
                ),
            )
            conn.commit()
            return {"success": True, "message": "Đã cập nhật bản ghi thành công"}
    finally:
        conn.close()


@router.post("/{record_id}/approve")
def approve_reward_discipline(
    record_id: int,
    payload: RewardReviewSchema = RewardReviewSchema(),
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    if not _is_admin(auth_user):
        raise HTTPException(status_code=403, detail="Chỉ Admin mới có quyền phê duyệt bản ghi")

    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `reward_discipline_records` WHERE `id` = %s", (record_id,))
            existing = cursor.fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Không tìm thấy bản ghi")

            actor_emp_id = _resolve_employee_id_for_auth_user(cursor, auth_user)
            is_fin = _is_month_finalized(cursor, existing.get("effective_year"), existing.get("effective_month"))
            try:
                validate_reward_discipline_action(
                    action="approve",
                    current_status=existing["status"],
                    employee_id=int(existing["employee_id"]),
                    actor_employee_id=actor_emp_id,
                    actor_is_admin=True,
                    is_cash_reward=_is_cash_reward_row(existing),
                    is_month_finalized=is_fin,
                )
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc

            cursor.execute(
                """
                UPDATE `reward_discipline_records`
                SET `status` = 'Approved',
                    `reviewed_by` = %s,
                    `reviewed_at` = NOW(),
                    `review_note` = %s
                WHERE `id` = %s
                """,
                (int(auth_user["user_id"]), (payload.review_note or "").strip() or None, record_id),
            )
            conn.commit()
            admin_uid = int(auth_user["user_id"])
            is_reward = existing.get("record_type") == RECORD_TYPE_REWARD
            rec_label = "khen thưởng" if is_reward else "kỷ luật"
            creator_uid = existing.get("created_by")
            if creator_uid:
                notify(
                    conn,
                    [int(creator_uid)],
                    type="reward_decision",
                    title=f"Đề xuất {rec_label} đã được phê duyệt",
                    body=f"Đề xuất {rec_label} ({existing.get('form') or ''}) bạn tạo đã được Admin phê duyệt.",
                    link_page="rewards",
                    related_type="reward_discipline",
                    related_id=record_id,
                    exclude_user_id=admin_uid,
                )
            target_uid = get_user_id_by_employee_id(conn, int(existing["employee_id"]))
            if target_uid:
                if is_reward:
                    emp_title = "Bạn nhận được quyết định khen thưởng mới"
                    emp_body = (
                        f"Bạn vừa được khen thưởng ({existing.get('form') or ''}: {existing.get('title') or ''}). "
                        "Xem chi tiết tại mục Khen thưởng & Kỷ luật của tôi."
                    )
                else:
                    emp_title = "Bạn có một quyết định kỷ luật mới"
                    emp_body = (
                        f"Bạn có một quyết định kỷ luật ({existing.get('form') or ''}). "
                        "Vui lòng xem chi tiết tại mục Khen thưởng & Kỷ luật của tôi."
                    )
                notify(
                    conn,
                    [target_uid],
                    type="reward_decision",
                    title=emp_title,
                    body=emp_body,
                    link_page="my-rewards",
                    related_type="reward_discipline",
                    related_id=record_id,
                    exclude_user_id=admin_uid,
                )
            return {"success": True, "message": "Đã phê duyệt bản ghi thành công", "status": "Approved"}
    finally:
        conn.close()


@router.post("/{record_id}/reject")
def reject_reward_discipline(
    record_id: int,
    payload: RewardReviewSchema,
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    if not _is_admin(auth_user):
        raise HTTPException(status_code=403, detail="Chỉ Admin mới có quyền từ chối bản ghi")

    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `reward_discipline_records` WHERE `id` = %s", (record_id,))
            existing = cursor.fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Không tìm thấy bản ghi")

            actor_emp_id = _resolve_employee_id_for_auth_user(cursor, auth_user)
            is_fin = _is_month_finalized(cursor, existing.get("effective_year"), existing.get("effective_month"))
            try:
                validate_reward_discipline_action(
                    action="reject",
                    current_status=existing["status"],
                    employee_id=int(existing["employee_id"]),
                    actor_employee_id=actor_emp_id,
                    actor_is_admin=True,
                    review_note=payload.review_note,
                    is_cash_reward=_is_cash_reward_row(existing),
                    is_month_finalized=is_fin,
                )
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc

            cursor.execute(
                """
                UPDATE `reward_discipline_records`
                SET `status` = 'Rejected',
                    `reviewed_by` = %s,
                    `reviewed_at` = NOW(),
                    `review_note` = %s
                WHERE `id` = %s
                """,
                (int(auth_user["user_id"]), (payload.review_note or "").strip(), record_id),
            )
            conn.commit()
            creator_uid = existing.get("created_by")
            if creator_uid:
                is_reward = existing.get("record_type") == RECORD_TYPE_REWARD
                rec_label = "khen thưởng" if is_reward else "kỷ luật"
                reject_note = (payload.review_note or "").strip()
                notify(
                    conn,
                    [int(creator_uid)],
                    type="reward_decision",
                    title=f"Đề xuất {rec_label} bị từ chối",
                    body=f"Đề xuất {rec_label} ({existing.get('form') or ''}) bạn tạo đã bị từ chối. Lý do: {reject_note}",
                    link_page="rewards",
                    related_type="reward_discipline",
                    related_id=record_id,
                    exclude_user_id=int(auth_user["user_id"]),
                )
            return {"success": True, "message": "Đã từ chối bản ghi", "status": "Rejected"}
    finally:
        conn.close()


@router.post("/{record_id}/cancel")
def cancel_reward_discipline(
    record_id: int,
    payload: RewardReviewSchema = RewardReviewSchema(),
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    conn = _require_db()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `reward_discipline_records` WHERE `id` = %s", (record_id,))
            existing = cursor.fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Không tìm thấy bản ghi")

            actor_emp_id = _resolve_employee_id_for_auth_user(cursor, auth_user)
            is_fin = _is_month_finalized(cursor, existing.get("effective_year"), existing.get("effective_month"))
            try:
                validate_reward_discipline_action(
                    action="cancel",
                    current_status=existing["status"],
                    employee_id=int(existing["employee_id"]),
                    actor_employee_id=actor_emp_id,
                    actor_is_admin=_is_admin(auth_user),
                    is_creator=(existing.get("created_by") == int(auth_user["user_id"])),
                    review_note=payload.review_note,
                    is_cash_reward=_is_cash_reward_row(existing),
                    is_month_finalized=is_fin,
                )
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc

            cursor.execute(
                """
                UPDATE `reward_discipline_records`
                SET `status` = 'Cancelled',
                    `reviewed_by` = %s,
                    `reviewed_at` = NOW(),
                    `review_note` = %s
                WHERE `id` = %s
                """,
                (int(auth_user["user_id"]), (payload.review_note or "").strip() or None, record_id),
            )
            conn.commit()
            if existing.get("status") == "Approved":
                target_uid = get_user_id_by_employee_id(conn, int(existing["employee_id"]))
                if target_uid:
                    is_reward = existing.get("record_type") == RECORD_TYPE_REWARD
                    rec_label = "khen thưởng" if is_reward else "kỷ luật"
                    notify(
                        conn,
                        [target_uid],
                        type="reward_decision",
                        title=f"Quyết định {rec_label} đã bị hủy",
                        body=(
                            f"Quyết định {rec_label} ({existing.get('form') or ''}) của bạn đã bị hủy. "
                            "Vui lòng xem chi tiết tại mục Khen thưởng & Kỷ luật của tôi."
                        ),
                        link_page="my-rewards",
                        related_type="reward_discipline",
                        related_id=record_id,
                        exclude_user_id=int(auth_user["user_id"]),
                    )
            return {"success": True, "message": "Đã hủy bản ghi thành công", "status": "Cancelled"}
    finally:
        conn.close()
