"""
Router Đánh giá hiệu suất (/api/performance) — Giai đoạn 1:
- GET    /api/performance/config             : cấu hình tiêu chí, trọng số, ngưỡng xếp loại, hằng số.
- GET    /api/performance/periods            : danh sách kỳ đánh giá (lọc status, year).
- POST   /api/performance/periods            : tạo kỳ đánh giá ở trạng thái 'Nháp' (validate tên, loại, ngày, phòng, không trùng).
- GET    /api/performance/periods/{id}       : chi tiết kỳ kèm thống kê số phiếu theo trạng thái.
- PUT    /api/performance/periods/{id}       : sửa kỳ (chỉ khi 'Nháp').
- DELETE /api/performance/periods/{id}       : xóa kỳ (chỉ khi 'Nháp').
- POST   /api/performance/periods/{id}/open  : mở chấm trong 1 transaction (lưu config_snapshot, tạo phiếu, idempotent).
- GET    /api/performance/periods/{id}/forms : danh sách phiếu của kỳ (lọc phòng, trạng thái, nhóm người chấm, phân trang; HR không thấy phiếu HR/Admin).
"""
import json
import logging
from datetime import date, datetime
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel

from backend.config import payroll_config
from backend.routers.employees import get_db
from backend.services.auth_deps import (
    get_current_auth_user,
    require_admin_only,
    require_admin_or_hr,
)
from backend.services.department_scope import get_managed_department
from backend.services.notification_service import notify
from backend.services.performance_ai_service import (
    PerformanceAIError,
    build_anonymous_facts_payload,
    compute_department_averages,
    compute_employee_facts,
    compute_formula_scores_and_preview,
    performance_ai_service,
    sanitize_ai_text_output,
)
from backend.services.performance_service import (
    assign_evaluator,
    build_config_snapshot,
    compute_attendance_score,
    compute_attendance_stats,
    compute_task_reference_stats,
    compute_total_and_grade,
    ensure_performance_schema,
    get_evaluator_role_label,
    get_grade_label,
    is_eligible,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/performance", tags=["Performance Evaluation"])


class PeriodCreatePayload(BaseModel):
    name: str
    period_type: str = "Quý"
    start_date: str
    end_date: str
    deadline: str
    scope_type: str = "all"  # 'all' | 'department'
    scope_value: Optional[str] = None


class PeriodUpdatePayload(BaseModel):
    name: Optional[str] = None
    period_type: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    deadline: Optional[str] = None
    scope_type: Optional[str] = None
    scope_value: Optional[str] = None


class FormSaveDraftPayload(BaseModel):
    scores: Optional[Dict[str, Any]] = None
    strengths: Optional[str] = None
    improvements: Optional[str] = None


class FormSubmitPayload(BaseModel):
    scores: Optional[Dict[str, Any]] = None
    strengths: Optional[str] = None
    improvements: Optional[str] = None


class FormReassignPayload(BaseModel):
    evaluator_type: str  # 'hr' | 'head'


class FormSkipPayload(BaseModel):
    skip_reason: str


class PeriodReopenPayload(BaseModel):
    reason: str


class PeriodFinalizePayload(BaseModel):
    apply_payroll_month: Optional[int] = None
    apply_payroll_year: Optional[int] = None


class AISuggestPayload(BaseModel):
    force: bool = False
    form_ids: Optional[List[int]] = None


class AIAcceptPayload(BaseModel):
    dry_run: bool = True
    form_ids: Optional[List[int]] = None
    all: bool = False


def _is_hr(auth_user: Dict[str, Any]) -> bool:
    return auth_user.get("role_name") == "HR" or int(auth_user.get("role_id") or 3) == 2


def _get_active_role_user_ids(conn: Any, roles_wanted: tuple) -> List[int]:
    """Lấy danh sách user_id đang hoạt động theo role_id (gồm cả sysadmin khi role_id=1)."""
    try:
        with conn.cursor() as cursor:
            placeholders = ", ".join(["%s"] * len(roles_wanted))
            cursor.execute(
                f"""
                SELECT DISTINCT u.`id`
                FROM `users` u
                LEFT JOIN `employees` e ON e.`user_id` = u.`id`
                WHERE u.`role_id` IN ({placeholders})
                  AND (e.`id` IS NULL OR e.`status` IS NULL OR e.`status` != 'Đã nghỉ việc')
                ORDER BY u.`id` ASC
                """,
                tuple(roles_wanted),
            )
            return [int(r["id"]) for r in (cursor.fetchall() or []) if r.get("id") is not None]
    except Exception:
        logger.exception("Lỗi lấy danh sách user theo role %s", roles_wanted)
        return []


def _extract_snapshot_rules(period: Dict[str, Any]) -> Dict[str, Any]:
    snap = _parse_json_safe(period.get("config_snapshot"))
    if isinstance(snap, dict) and snap.get("criteria"):
        return snap
    return build_config_snapshot()


def _validate_manual_scores(
    raw_scores: Dict[str, Any],
    criteria: List[Dict[str, Any]],
    require_all: bool,
) -> Dict[str, int]:
    manual_keys = [str(c["key"]) for c in criteria if str(c.get("source")) == "manual"]
    cleaned: Dict[str, int] = {}
    for k, v in raw_scores.items():
        if k not in manual_keys:
            continue
        if v is None:
            continue
        # Bắt buộc số nguyên 1..5 (loại bool, float, string)
        if isinstance(v, bool) or not isinstance(v, int) or v < 1 or v > 5:
            raise HTTPException(
                status_code=422,
                detail=f"Điểm tiêu chí '{k}' phải là số nguyên từ 1 đến 5.",
            )
        cleaned[k] = v

    if require_all:
        missing = [k for k in manual_keys if k not in cleaned]
        if missing:
            raise HTTPException(
                status_code=422,
                detail=f"Vui lòng chấm đủ điểm cho tất cả tiêu chí bắt buộc (còn thiếu: {', '.join(missing)}).",
            )
    return cleaned


def _authorize_grading(
    conn: Any,
    form: Dict[str, Any],
    emp_user_id: Optional[int],
    auth_user: Dict[str, Any],
) -> None:
    """
    Kiểm tra quyền chấm điểm (PUT / submit):
    - Tự chấm phiếu của chính mình -> 403.
    - Nhân viên thường hoặc trưởng phòng đã mất hiệu lực -> 403.
    - HR không được chấm phiếu nhóm 'admin' -> 403.
    - Người chấm hợp lệ nhưng phiếu không thuộc phạm vi phân công của mình -> 404.
    """
    actor_uid = int(auth_user["user_id"])
    if emp_user_id is not None and int(emp_user_id) == actor_uid:
        raise HTTPException(status_code=403, detail="Không thể tự chấm điểm phiếu đánh giá của chính mình.")

    eval_type = str(form.get("evaluator_type") or "")
    admin_flag = _is_admin(auth_user)
    hr_flag = _is_hr(auth_user)

    if admin_flag:
        if eval_type in ("admin", "hr"):
            return
        raise HTTPException(status_code=404, detail="Phiếu đánh giá này không thuộc nhóm bạn phụ trách chấm.")

    if hr_flag:
        if eval_type == "admin":
            raise HTTPException(status_code=403, detail="HR không có quyền truy cập hoặc chấm phiếu của nhân viên HR/Admin.")
        if eval_type == "hr":
            return
        raise HTTPException(status_code=404, detail="Phiếu đánh giá này không thuộc nhóm HR phụ trách chấm.")

    # Tài khoản Employee: phải là Trưởng phòng hợp lệ tại thời điểm gọi
    managed = get_managed_department(conn, actor_uid)
    if not managed:
        raise HTTPException(
            status_code=403,
            detail="Bạn không có quyền chấm điểm (không phải Trưởng phòng ban hợp lệ).",
        )
    if eval_type != "head" or str(form.get("department") or "").strip() != managed["department"]:
        raise HTTPException(status_code=404, detail="Không tìm thấy phiếu đánh giá thuộc phòng ban bạn quản lý.")


def _is_admin(auth_user: Dict[str, Any]) -> bool:
    return auth_user.get("role_name") == "Admin" or int(auth_user.get("role_id") or 3) == 1


def _parse_iso_date(val: str, field: str) -> date:
    try:
        return datetime.strptime(str(val or "").strip()[:10], "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=422, detail=f"Trường {field} phải có định dạng YYYY-MM-DD.")


def _fmt_date(val: Any) -> str:
    if not val:
        return ""
    if hasattr(val, "strftime"):
        return val.strftime("%Y-%m-%d")
    return str(val)[:10]


def _fmt_ts(val: Any) -> Optional[str]:
    if not val:
        return None
    if hasattr(val, "strftime"):
        return val.strftime("%Y-%m-%d %H:%M:%S")
    return str(val)[:19]


def _parse_json_safe(raw: Any) -> Any:
    if raw is None:
        return None
    if isinstance(raw, (dict, list)):
        return raw
    try:
        return json.loads(str(raw))
    except Exception:
        return None


def _department_exists(cursor, dept_name: str) -> bool:
    clean = (dept_name or "").strip()
    if not clean:
        return False
    try:
        cursor.execute("SELECT `id` FROM `departments` WHERE `name` = %s LIMIT 1", (clean,))
        if cursor.fetchone():
            return True
    except Exception:
        pass
    try:
        cursor.execute("SELECT `id` FROM `employees` WHERE `department` = %s LIMIT 1", (clean,))
        if cursor.fetchone():
            return True
    except Exception:
        pass
    return False


def _period_duplicate_exists(
    cursor,
    period_type: str,
    start_iso: str,
    end_iso: str,
    scope_type: str,
    scope_value: Optional[str],
    exclude_id: Optional[int] = None,
) -> bool:
    sql = """
        SELECT `id` FROM `performance_periods`
        WHERE `period_type` = %s
          AND `start_date` = %s
          AND `end_date` = %s
          AND `scope_type` = %s
          AND (`scope_value` <=> %s)
    """
    params: List[Any] = [period_type, start_iso, end_iso, scope_type, scope_value]
    if exclude_id is not None:
        sql += " AND `id` != %s"
        params.append(int(exclude_id))
    sql += " LIMIT 1"
    cursor.execute(sql, tuple(params))
    return cursor.fetchone() is not None


def _format_period(row: Dict[str, Any], form_counts: Optional[Dict[str, int]] = None) -> Dict[str, Any]:
    out = {
        "id": int(row["id"]),
        "name": str(row.get("name") or ""),
        "period_type": str(row.get("period_type") or ""),
        "start_date": _fmt_date(row.get("start_date")),
        "end_date": _fmt_date(row.get("end_date")),
        "deadline": _fmt_date(row.get("deadline")),
        "scope_type": str(row.get("scope_type") or "all"),
        "scope_value": row.get("scope_value"),
        "status": str(row.get("status") or "Nháp"),
        "config_snapshot": _parse_json_safe(row.get("config_snapshot")),
        "created_by": int(row["created_by"]) if row.get("created_by") is not None else None,
        "opened_at": _fmt_ts(row.get("opened_at")),
        "finalized_by": int(row["finalized_by"]) if row.get("finalized_by") is not None else None,
        "finalized_at": _fmt_ts(row.get("finalized_at")),
        "reopen_note": row.get("reopen_note"),
        "apply_payroll_month": int(row["apply_payroll_month"]) if row.get("apply_payroll_month") is not None else None,
        "apply_payroll_year": int(row["apply_payroll_year"]) if row.get("apply_payroll_year") is not None else None,
        "created_at": _fmt_ts(row.get("created_at")),
        "updated_at": _fmt_ts(row.get("updated_at")),
    }
    if form_counts is not None:
        out["form_counts"] = form_counts
    return out


def _format_form(row: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": int(row["id"]),
        "period_id": int(row["period_id"]),
        "employee_id": int(row["employee_id"]),
        "employee_code": row.get("employee_code") or "",
        "full_name": row.get("full_name") or "",
        "position": row.get("position") or "",
        "department": str(row.get("department") or ""),
        "evaluator_type": str(row.get("evaluator_type") or ""),
        "evaluator_user_id": int(row["evaluator_user_id"]) if row.get("evaluator_user_id") is not None else None,
        "status": str(row.get("status") or "Chưa chấm"),
        "scores": _parse_json_safe(row.get("scores")),
        "attendance_score": float(row["attendance_score"]) if row.get("attendance_score") is not None else None,
        "attendance_stats": _parse_json_safe(row.get("attendance_stats")),
        "total_score": float(row["total_score"]) if row.get("total_score") is not None else None,
        "grade": row.get("grade"),
        "strengths": row.get("strengths") or "",
        "improvements": row.get("improvements") or "",
        "submitted_by": int(row["submitted_by"]) if row.get("submitted_by") is not None else None,
        "submitted_at": _fmt_ts(row.get("submitted_at")),
        "skip_reason": row.get("skip_reason") or "",
        "ai_status": str(row.get("ai_status") or "Chưa chạy"),
        "ai_suggestion": _parse_json_safe(row.get("ai_suggestion")),
        "ai_generated_at": _fmt_ts(row.get("ai_generated_at")),
        "ai_model": row.get("ai_model"),
        "scoring_mode": str(row.get("scoring_mode") or "manual"),
        "defaulted_criteria": _parse_json_safe(row.get("defaulted_criteria")) or [],
        "accepted_by": int(row["accepted_by"]) if row.get("accepted_by") is not None else None,
        "accepted_at": _fmt_ts(row.get("accepted_at")),
        "created_at": _fmt_ts(row.get("created_at")),
        "updated_at": _fmt_ts(row.get("updated_at")),
    }


def _validate_period_fields(
    cursor,
    name: str,
    period_type: str,
    start_date_str: str,
    end_date_str: str,
    deadline_str: str,
    scope_type: str,
    scope_value: Optional[str],
    exclude_id: Optional[int] = None,
) -> Dict[str, Any]:
    clean_name = (name or "").strip()
    if len(clean_name) < 3 or len(clean_name) > 100:
        raise HTTPException(status_code=422, detail="Tên kỳ đánh giá phải từ 3 đến 100 ký tự.")

    if period_type not in payroll_config.PERIOD_TYPES:
        raise HTTPException(
            status_code=422,
            detail=f"Loại kỳ không hợp lệ (chỉ chấp nhận: {', '.join(payroll_config.PERIOD_TYPES)}).",
        )

    s_date = _parse_iso_date(start_date_str, "start_date")
    e_date = _parse_iso_date(end_date_str, "end_date")
    dl_date = _parse_iso_date(deadline_str, "deadline")

    if e_date < s_date:
        raise HTTPException(status_code=422, detail="Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.")
    if dl_date < e_date:
        raise HTTPException(status_code=422, detail="Hạn nộp đánh giá (deadline) phải lớn hơn hoặc bằng ngày kết thúc kỳ.")

    clean_scope_type = (scope_type or "all").strip().lower()
    if clean_scope_type not in ("all", "department"):
        raise HTTPException(status_code=422, detail="Phạm vi kỳ chỉ chấp nhận 'all' hoặc 'department'.")

    clean_scope_value: Optional[str] = None
    if clean_scope_type == "department":
        clean_scope_value = (scope_value or "").strip()
        if not clean_scope_value:
            raise HTTPException(status_code=422, detail="Vui lòng chọn phòng ban cho kỳ đánh giá theo phòng.")
        if not _department_exists(cursor, clean_scope_value):
            raise HTTPException(status_code=400, detail=f"Phòng ban '{clean_scope_value}' không tồn tại.")

    s_iso = s_date.strftime("%Y-%m-%d")
    e_iso = e_date.strftime("%Y-%m-%d")
    dl_iso = dl_date.strftime("%Y-%m-%d")

    if _period_duplicate_exists(cursor, period_type, s_iso, e_iso, clean_scope_type, clean_scope_value, exclude_id=exclude_id):
        raise HTTPException(
            status_code=409,
            detail="Đã tồn tại kỳ đánh giá trùng loại kỳ, khoảng thời gian và phạm vi.",
        )

    return {
        "name": clean_name,
        "period_type": period_type,
        "start_date": s_iso,
        "end_date": e_iso,
        "deadline": dl_iso,
        "scope_type": clean_scope_type,
        "scope_value": clean_scope_value,
    }


@router.get("/config")
def get_performance_config(_user: Dict[str, Any] = Depends(require_admin_or_hr)):
    """Trả cấu hình tiêu chí, trọng số, ngưỡng xếp loại và các hằng số đánh giá hiệu suất."""
    snap = build_config_snapshot()
    return {
        "success": True,
        "data": {
            **snap,
            "period_types": list(payroll_config.PERIOD_TYPES),
        },
    }


@router.get("/periods")
def list_performance_periods(
    period_status: Optional[str] = Query(None, alias="status"),
    year: Optional[int] = Query(None, ge=2000, le=2100),
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        ensure_performance_schema(conn)
        with conn.cursor() as cursor:
            where = ["1=1"]
            params: List[Any] = []
            if period_status:
                where.append("`status` = %s")
                params.append(period_status)
            if year is not None:
                where.append("YEAR(`start_date`) = %s")
                params.append(int(year))
            cursor.execute(
                f"SELECT * FROM `performance_periods` WHERE {' AND '.join(where)} ORDER BY `start_date` DESC, `id` DESC",
                tuple(params),
            )
            rows = cursor.fetchall() or []
            return {"success": True, "data": [_format_period(r) for r in rows], "total": len(rows)}
    finally:
        conn.close()


@router.post("/periods", status_code=status.HTTP_201_CREATED)
def create_performance_period(
    payload: PeriodCreatePayload,
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    actor_uid = int(auth_user["user_id"])
    try:
        ensure_performance_schema(conn)
        with conn.cursor() as cursor:
            clean = _validate_period_fields(
                cursor,
                name=payload.name,
                period_type=payload.period_type,
                start_date_str=payload.start_date,
                end_date_str=payload.end_date,
                deadline_str=payload.deadline,
                scope_type=payload.scope_type,
                scope_value=payload.scope_value,
            )
            cursor.execute(
                """
                INSERT INTO `performance_periods`
                (`name`, `period_type`, `start_date`, `end_date`, `deadline`, `scope_type`, `scope_value`, `status`, `created_by`)
                VALUES (%s, %s, %s, %s, %s, %s, %s, 'Nháp', %s)
                """,
                (
                    clean["name"],
                    clean["period_type"],
                    clean["start_date"],
                    clean["end_date"],
                    clean["deadline"],
                    clean["scope_type"],
                    clean["scope_value"],
                    actor_uid,
                ),
            )
            new_id = int(cursor.lastrowid)
            conn.commit()
            cursor.execute("SELECT * FROM `performance_periods` WHERE `id` = %s LIMIT 1", (new_id,))
            saved = cursor.fetchone()
            return {
                "success": True,
                "message": "Đã tạo kỳ đánh giá hiệu suất (Nháp).",
                "data": _format_period(saved) if saved else {"id": new_id},
            }
    finally:
        conn.close()


@router.get("/periods/{period_id}")
def get_performance_period_detail(
    period_id: int,
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    admin_flag = _is_admin(auth_user)
    try:
        ensure_performance_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `performance_periods` WHERE `id` = %s LIMIT 1", (int(period_id),))
            period = cursor.fetchone()
            if not period:
                raise HTTPException(status_code=404, detail="Không tìm thấy kỳ đánh giá.")

            sql = "SELECT `status`, COUNT(*) AS cnt FROM `performance_forms` WHERE `period_id` = %s"
            params: List[Any] = [int(period_id)]
            if not admin_flag:
                sql += " AND `evaluator_type` != 'admin'"
            sql += " GROUP BY `status`"
            cursor.execute(sql, tuple(params))
            counts = {"Chưa chấm": 0, "Nháp": 0, "Đã nộp": 0, "Bỏ qua": 0, "total": 0}
            for r in (cursor.fetchall() or []):
                st = str(r.get("status") or "")
                c = int(r.get("cnt") or 0)
                if st in counts:
                    counts[st] = c
                counts["total"] += c

            return {"success": True, "data": _format_period(period, form_counts=counts)}
    finally:
        conn.close()


@router.put("/periods/{period_id}")
def update_performance_period(
    period_id: int,
    payload: PeriodUpdatePayload,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        ensure_performance_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `performance_periods` WHERE `id` = %s LIMIT 1", (int(period_id),))
            existing = cursor.fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Không tìm thấy kỳ đánh giá.")
            if existing.get("status") != "Nháp":
                raise HTTPException(status_code=409, detail="Chỉ được chỉnh sửa kỳ đánh giá ở trạng thái 'Nháp'.")

            clean = _validate_period_fields(
                cursor,
                name=payload.name if payload.name is not None else str(existing.get("name") or ""),
                period_type=payload.period_type if payload.period_type is not None else str(existing.get("period_type") or ""),
                start_date_str=payload.start_date if payload.start_date is not None else _fmt_date(existing.get("start_date")),
                end_date_str=payload.end_date if payload.end_date is not None else _fmt_date(existing.get("end_date")),
                deadline_str=payload.deadline if payload.deadline is not None else _fmt_date(existing.get("deadline")),
                scope_type=payload.scope_type if payload.scope_type is not None else str(existing.get("scope_type") or "all"),
                scope_value=payload.scope_value if payload.scope_value is not None else existing.get("scope_value"),
                exclude_id=int(period_id),
            )
            cursor.execute(
                """
                UPDATE `performance_periods`
                SET `name` = %s, `period_type` = %s, `start_date` = %s, `end_date` = %s,
                    `deadline` = %s, `scope_type` = %s, `scope_value` = %s
                WHERE `id` = %s
                """,
                (
                    clean["name"],
                    clean["period_type"],
                    clean["start_date"],
                    clean["end_date"],
                    clean["deadline"],
                    clean["scope_type"],
                    clean["scope_value"],
                    int(period_id),
                ),
            )
            conn.commit()
            cursor.execute("SELECT * FROM `performance_periods` WHERE `id` = %s LIMIT 1", (int(period_id),))
            updated = cursor.fetchone()
            return {"success": True, "message": "Đã cập nhật kỳ đánh giá.", "data": _format_period(updated)}
    finally:
        conn.close()


@router.delete("/periods/{period_id}")
def delete_performance_period(
    period_id: int,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        ensure_performance_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT `id`, `status` FROM `performance_periods` WHERE `id` = %s LIMIT 1", (int(period_id),))
            existing = cursor.fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Không tìm thấy kỳ đánh giá.")
            if existing.get("status") != "Nháp":
                raise HTTPException(status_code=409, detail="Chỉ được xóa kỳ đánh giá ở trạng thái 'Nháp'.")

            cursor.execute("DELETE FROM `performance_periods` WHERE `id` = %s", (int(period_id),))
            conn.commit()
            return {"success": True, "message": "Đã xóa kỳ đánh giá."}
    finally:
        conn.close()


@router.post("/periods/{period_id}/open")
def open_performance_period(
    period_id: int,
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Mở chấm kỳ đánh giá trong MỘT transaction (idempotent):
    - Kiểm tra EVALUATION_REQUIRE_PERIOD_ENDED (hôm nay phải > end_date, sai -> 409).
    - Lưu config_snapshot JSON vào kỳ.
    - Tạo phiếu 'Chưa chấm' cho từng nhân viên đủ điều kiện (chụp phòng ban, người chấm, điểm/thống kê chuyên cần).
    - Không có nhân viên đủ điều kiện -> 409.
    """
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        ensure_performance_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `performance_periods` WHERE `id` = %s LIMIT 1", (int(period_id),))
            period = cursor.fetchone()
            if not period:
                raise HTTPException(status_code=404, detail="Không tìm thấy kỳ đánh giá.")

            curr_status = str(period.get("status") or "")
            if curr_status == "Đã chốt":
                raise HTTPException(status_code=409, detail="Kỳ đánh giá đã được chốt, không thể mở lại từ đây.")

            # Idempotent: nếu kỳ đã ở trạng thái 'Mở chấm' -> không tạo phiếu thừa
            if curr_status == "Mở chấm":
                cursor.execute(
                    "SELECT `evaluator_type`, COUNT(*) AS cnt FROM `performance_forms` WHERE `period_id` = %s GROUP BY `evaluator_type`",
                    (int(period_id),),
                )
                by_eval = {"head": 0, "hr": 0, "admin": 0}
                total_existing = 0
                for r in (cursor.fetchall() or []):
                    et = str(r.get("evaluator_type") or "")
                    c = int(r.get("cnt") or 0)
                    if et in by_eval:
                        by_eval[et] = c
                    total_existing += c
                return {
                    "success": True,
                    "already_open": True,
                    "message": "Kỳ đánh giá đã được mở chấm trước đó.",
                    "created_count": 0,
                    "existing_forms_count": total_existing,
                    "excluded": [],
                    "by_evaluator_type": by_eval,
                }

            end_d = _parse_iso_date(_fmt_date(period.get("end_date")), "end_date")
            if payroll_config.EVALUATION_REQUIRE_PERIOD_ENDED and date.today() <= end_d:
                raise HTTPException(
                    status_code=409,
                    detail=f"Kỳ đánh giá chưa kết thúc (ngày kết thúc: {end_d.strftime('%Y-%m-%d')}). Chỉ được mở chấm sau khi kết thúc kỳ.",
                )

            # Lấy toàn bộ nhân viên kèm role_id, role_name
            cursor.execute(
                """
                SELECT
                    e.`id`, e.`employee_code`, e.`full_name`, e.`department`, e.`position`,
                    e.`status`, e.`hire_date`, e.`user_id`,
                    u.`role_id`, r.`role_name`
                FROM `employees` e
                LEFT JOIN `users` u ON e.`user_id` = u.`id`
                LEFT JOIN `roles` r ON u.`role_id` = r.`id`
                ORDER BY e.`id` ASC
                """
            )
            all_emps = cursor.fetchall() or []

        eligible_rows: List[Dict[str, Any]] = []
        excluded: List[Dict[str, Any]] = []
        for emp in all_emps:
            ok, reason = is_eligible(emp, period)
            if ok:
                eligible_rows.append(emp)
            else:
                excluded.append(
                    {
                        "employee_id": int(emp["id"]),
                        "full_name": str(emp.get("full_name") or ""),
                        "department": str(emp.get("department") or ""),
                        "reason": reason or "Không đủ điều kiện",
                    }
                )

        if not eligible_rows:
            raise HTTPException(
                status_code=409,
                detail="Không có nhân viên nào đủ điều kiện để mở chấm trong kỳ này.",
            )

        # Chuẩn bị phân công người chấm & điểm chuyên cần trước khi ghi transaction
        snapshot = build_config_snapshot()
        snapshot_json = json.dumps(snapshot, ensure_ascii=False)
        head_cache: Dict[str, Optional[int]] = {}
        prepared_forms: List[Dict[str, Any]] = []
        by_eval = {"head": 0, "hr": 0, "admin": 0}

        for emp in eligible_rows:
            eval_type, eval_uid = assign_evaluator(conn, emp, dept_head_user_by_dept=head_cache)
            att_stats = compute_attendance_stats(conn, emp, period.get("start_date"), period.get("end_date"))
            att_score = compute_attendance_score(att_stats["late_days"], att_stats["absent_days"])
            by_eval[eval_type] = by_eval.get(eval_type, 0) + 1
            prepared_forms.append(
                {
                    "employee_id": int(emp["id"]),
                    "department": str(emp.get("department") or "").strip(),
                    "evaluator_type": eval_type,
                    "evaluator_user_id": eval_uid,
                    "attendance_score": str(att_score),
                    "attendance_stats": json.dumps(att_stats, ensure_ascii=False),
                }
            )

        # Lưu snapshot + tạo toàn bộ phiếu + đổi trạng thái kỳ trong MỘT transaction
        conn.autocommit(False)
        try:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    UPDATE `performance_periods`
                    SET `status` = 'Mở chấm', `config_snapshot` = %s, `opened_at` = NOW()
                    WHERE `id` = %s
                    """,
                    (snapshot_json, int(period_id)),
                )
                for f in prepared_forms:
                    cursor.execute(
                        """
                        INSERT INTO `performance_forms`
                        (`period_id`, `employee_id`, `department`, `evaluator_type`, `evaluator_user_id`,
                         `status`, `attendance_score`, `attendance_stats`)
                        VALUES (%s, %s, %s, %s, %s, 'Chưa chấm', %s, %s)
                        """,
                        (
                            int(period_id),
                            f["employee_id"],
                            f["department"],
                            f["evaluator_type"],
                            f["evaluator_user_id"],
                            f["attendance_score"],
                            f["attendance_stats"],
                        ),
                    )
            conn.commit()
        except Exception as exc:
            try:
                conn.rollback()
            except Exception:
                pass
            raise HTTPException(status_code=500, detail=f"Lỗi khi mở chấm kỳ đánh giá: {str(exc)}") from exc

        # Gửi thông báo phân công chấm điểm sau commit (lỗi thông báo không làm hỏng mở kỳ)
        actor_uid = int(auth_user["user_id"])
        dl_str = _fmt_date(period.get("deadline"))
        head_counts: Dict[int, int] = {}
        for f in prepared_forms:
            if f["evaluator_type"] == "head" and f["evaluator_user_id"] is not None:
                h_uid = int(f["evaluator_user_id"])
                head_counts[h_uid] = head_counts.get(h_uid, 0) + 1
        for h_uid, cnt in head_counts.items():
            notify(
                conn,
                [h_uid],
                type="performance_assign",
                title=f"Bạn có {cnt} phiếu đánh giá cần chấm, hạn {dl_str}",
                body=f"Kỳ '{period.get('name')}' đã mở chấm. Vui lòng hoàn thành {cnt} phiếu đánh giá phòng bạn trước ngày {dl_str}.",
                link_page="department-evaluations",
                related_type="performance_period",
                related_id=int(period_id),
                exclude_user_id=actor_uid,
            )
        if by_eval.get("hr", 0) > 0:
            hr_admin_uids = _get_active_role_user_ids(conn, (1, 2))
            if hr_admin_uids:
                notify(
                    conn,
                    hr_admin_uids,
                    type="performance_assign",
                    title=f"Bạn có {by_eval['hr']} phiếu đánh giá cần chấm, hạn {dl_str}",
                    body=f"Kỳ '{period.get('name')}' có {by_eval['hr']} phiếu nhóm HR cần đánh giá trước ngày {dl_str}.",
                    link_page="performance",
                    related_type="performance_period",
                    related_id=int(period_id),
                    exclude_user_id=actor_uid,
                )
        if by_eval.get("admin", 0) > 0:
            admin_uids = _get_active_role_user_ids(conn, (1,))
            if admin_uids:
                notify(
                    conn,
                    admin_uids,
                    type="performance_assign",
                    title=f"Bạn có {by_eval['admin']} phiếu đánh giá cần chấm, hạn {dl_str}",
                    body=f"Kỳ '{period.get('name')}' có {by_eval['admin']} phiếu nhóm Admin cần đánh giá trước ngày {dl_str}.",
                    link_page="performance",
                    related_type="performance_period",
                    related_id=int(period_id),
                    exclude_user_id=actor_uid,
                )

        return {
            "success": True,
            "already_open": False,
            "message": f"Đã mở chấm kỳ đánh giá với {len(prepared_forms)} phiếu.",
            "created_count": len(prepared_forms),
            "excluded": excluded,
            "by_evaluator_type": by_eval,
        }
    finally:
        conn.close()


@router.get("/periods/{period_id}/forms")
def list_period_forms(
    period_id: int,
    department: Optional[str] = Query(None),
    form_status: Optional[str] = Query(None, alias="status"),
    evaluator_type: Optional[str] = Query(None),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Danh sách phiếu đánh giá của kỳ (Admin thấy tất cả; HR KHÔNG thấy phiếu của nhân viên có role HR/Admin).
    """
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    admin_flag = _is_admin(auth_user)
    try:
        ensure_performance_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT `id` FROM `performance_periods` WHERE `id` = %s LIMIT 1", (int(period_id),))
            if not cursor.fetchone():
                raise HTTPException(status_code=404, detail="Không tìm thấy kỳ đánh giá.")

            where = ["f.`period_id` = %s"]
            params: List[Any] = [int(period_id)]

            # HR tuyệt đối không thấy phiếu của nhân viên có role HR/Admin (evaluator_type = 'admin')
            if not admin_flag:
                where.append("f.`evaluator_type` != 'admin'")

            if department and department.strip():
                where.append("f.`department` = %s")
                params.append(department.strip())
            if form_status and form_status.strip():
                where.append("f.`status` = %s")
                params.append(form_status.strip())
            if evaluator_type and evaluator_type.strip():
                where.append("f.`evaluator_type` = %s")
                params.append(evaluator_type.strip())

            where_sql = " AND ".join(where)
            cursor.execute(
                f"SELECT COUNT(*) AS cnt FROM `performance_forms` f WHERE {where_sql}",
                tuple(params),
            )
            total = int((cursor.fetchone() or {}).get("cnt") or 0)

            cursor.execute(
                f"""
                SELECT f.*, e.`employee_code`, e.`full_name`, e.`position`
                FROM `performance_forms` f
                LEFT JOIN `employees` e ON f.`employee_id` = e.`id`
                WHERE {where_sql}
                ORDER BY f.`department` ASC, f.`id` ASC
                LIMIT %s OFFSET %s
                """,
                tuple(params + [int(limit), int(offset)]),
            )
            rows = cursor.fetchall() or []
            return {"success": True, "data": [_format_form(r) for r in rows], "total": total}
    finally:
        conn.close()


# ====================================================================
# GIAI ĐOẠN 2: CHẤM ĐIỂM, PHÂN CÔNG LẠI, BỎ QUA, CHỐT/MỞ LẠI KỲ, KẾT QUẢ CÁ NHÂN
# ====================================================================

@router.get("/forms/assigned")
def get_assigned_forms(
    form_status: Optional[str] = Query(None, alias="status"),
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """
    Trả danh sách phiếu đánh giá được giao cho người gọi trong các kỳ đang 'Mở chấm':
    - Nhóm 'head': chỉ khi còn là trưởng phòng hợp lệ tại thời điểm gọi; nếu mất hiệu lực trả rỗng kèm notice.
    - Nhóm 'hr': HR hoặc Admin thấy mọi phiếu nhóm 'hr' không phải của chính mình.
    - Nhóm 'admin': chỉ Admin khác chính chủ.
    """
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    actor_uid = int(auth_user["user_id"])
    admin_flag = _is_admin(auth_user)
    hr_flag = _is_hr(auth_user)

    try:
        ensure_performance_schema(conn)
        if not admin_flag and not hr_flag:
            managed = get_managed_department(conn, actor_uid)
            if not managed:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        SELECT COUNT(*) AS cnt
                        FROM `performance_forms` f
                        INNER JOIN `performance_periods` p ON f.`period_id` = p.`id`
                        WHERE p.`status` = 'Mở chấm'
                          AND f.`evaluator_type` = 'head'
                          AND f.`evaluator_user_id` = %s
                        """,
                        (actor_uid,),
                    )
                    had_head_forms = int((cursor.fetchone() or {}).get("cnt") or 0) > 0
                return {
                    "success": True,
                    "data": [],
                    "total": 0,
                    "notice": (
                        "Bạn không còn là trưởng phòng, liên hệ HR để phân công lại"
                        if had_head_forms
                        else None
                    ),
                }

            where = [
                "p.`status` = 'Mở chấm'",
                "f.`evaluator_type` = 'head'",
                "f.`department` = %s",
                "(e.`user_id` IS NULL OR e.`user_id` != %s)",
            ]
            params: List[Any] = [managed["department"], actor_uid]
        elif admin_flag:
            where = [
                "p.`status` = 'Mở chấm'",
                "f.`evaluator_type` IN ('hr', 'admin')",
                "(e.`user_id` IS NULL OR e.`user_id` != %s)",
            ]
            params = [actor_uid]
        else:
            # HR: chỉ thấy phiếu nhóm 'hr' và không phải của chính mình
            where = [
                "p.`status` = 'Mở chấm'",
                "f.`evaluator_type` = 'hr'",
                "(e.`user_id` IS NULL OR e.`user_id` != %s)",
            ]
            params = [actor_uid]

        if form_status and form_status.strip():
            where.append("f.`status` = %s")
            params.append(form_status.strip())

        with conn.cursor() as cursor:
            cursor.execute(
                f"""
                SELECT f.*, e.`employee_code`, e.`full_name`, e.`position`,
                       p.`name` AS period_name, p.`deadline` AS period_deadline
                FROM `performance_forms` f
                INNER JOIN `performance_periods` p ON f.`period_id` = p.`id`
                LEFT JOIN `employees` e ON f.`employee_id` = e.`id`
                WHERE {' AND '.join(where)}
                ORDER BY p.`deadline` ASC, f.`id` ASC
                """,
                tuple(params),
            )
            rows = cursor.fetchall() or []
            data = []
            for r in rows:
                item = _format_form(r)
                item["period_name"] = str(r.get("period_name") or "")
                item["period_deadline"] = _fmt_date(r.get("period_deadline"))
                data.append(item)
            return {"success": True, "data": data, "total": len(data)}
    finally:
        conn.close()


@router.get("/forms/{form_id}")
def get_performance_form_detail(
    form_id: int,
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """Chi tiết phiếu đánh giá kèm dữ liệu tham khảo (chấm công & công việc trong kỳ)."""
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    actor_uid = int(auth_user["user_id"])
    admin_flag = _is_admin(auth_user)
    hr_flag = _is_hr(auth_user)

    try:
        ensure_performance_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT f.*, e.`employee_code`, e.`full_name`, e.`position`, e.`hire_date`, e.`user_id` AS emp_user_id
                FROM `performance_forms` f
                LEFT JOIN `employees` e ON f.`employee_id` = e.`id`
                WHERE f.`id` = %s
                LIMIT 1
                """,
                (int(form_id),),
            )
            form = cursor.fetchone()
            if not form:
                raise HTTPException(status_code=404, detail="Không tìm thấy phiếu đánh giá.")

            cursor.execute("SELECT * FROM `performance_periods` WHERE `id` = %s LIMIT 1", (int(form["period_id"]),))
            period = cursor.fetchone()
            if not period:
                raise HTTPException(status_code=404, detail="Không tìm thấy kỳ đánh giá.")

        eval_type = str(form.get("evaluator_type") or "")
        emp_uid = int(form["emp_user_id"]) if form.get("emp_user_id") is not None else None

        if admin_flag:
            pass
        elif hr_flag:
            if eval_type == "admin":
                raise HTTPException(status_code=403, detail="HR không có quyền xem chi tiết phiếu của nhân viên HR/Admin.")
        else:
            managed = get_managed_department(conn, actor_uid)
            if not managed:
                raise HTTPException(status_code=403, detail="Bạn không có quyền xem phiếu đánh giá này.")
            if eval_type != "head" or str(form.get("department") or "").strip() != managed["department"] or emp_uid == actor_uid:
                raise HTTPException(status_code=404, detail="Không tìm thấy phiếu đánh giá thuộc phạm vi của bạn.")

        snap = _extract_snapshot_rules(period)
        att_cfg = snap.get("attendance") or {}
        if form.get("status") == "Đã nộp":
            att_stats = _parse_json_safe(form.get("attendance_stats")) or {}
            att_score = float(form["attendance_score"]) if form.get("attendance_score") is not None else None
        else:
            emp_stub = {"id": form["employee_id"], "user_id": emp_uid, "hire_date": form.get("hire_date")}
            att_stats = compute_attendance_stats(conn, emp_stub, period.get("start_date"), period.get("end_date"))
            att_score = float(
                compute_attendance_score(
                    att_stats["late_days"],
                    att_stats["absent_days"],
                    score_start=att_cfg.get("score_start"),
                    late_penalty=att_cfg.get("late_penalty"),
                    absent_penalty=att_cfg.get("absent_penalty"),
                    score_min=att_cfg.get("score_min"),
                )
            )

        task_stats = compute_task_reference_stats(
            conn,
            int(form["employee_id"]),
            period.get("start_date"),
            period.get("end_date"),
        )

        out = _format_form(form)
        out["attendance_score"] = att_score
        out["attendance_stats"] = att_stats
        out["task_reference_stats"] = task_stats
        out["period"] = {
            "id": int(period["id"]),
            "name": str(period.get("name") or ""),
            "period_type": str(period.get("period_type") or ""),
            "start_date": _fmt_date(period.get("start_date")),
            "end_date": _fmt_date(period.get("end_date")),
            "deadline": _fmt_date(period.get("deadline")),
            "status": str(period.get("status") or ""),
        }
        out["config"] = snap
        return {"success": True, "data": out}
    finally:
        conn.close()


@router.put("/forms/{form_id}")
def save_performance_form_draft(
    form_id: int,
    payload: FormSaveDraftPayload,
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """Lưu nháp phiếu đánh giá (điểm từng tiêu chí chấm tay là số nguyên 1-5, nhận xét)."""
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        ensure_performance_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT f.*, e.`user_id` AS emp_user_id
                FROM `performance_forms` f
                LEFT JOIN `employees` e ON f.`employee_id` = e.`id`
                WHERE f.`id` = %s
                LIMIT 1
                """,
                (int(form_id),),
            )
            form = cursor.fetchone()
            if not form:
                raise HTTPException(status_code=404, detail="Không tìm thấy phiếu đánh giá.")

            cursor.execute("SELECT * FROM `performance_periods` WHERE `id` = %s LIMIT 1", (int(form["period_id"]),))
            period = cursor.fetchone()
            if not period:
                raise HTTPException(status_code=404, detail="Không tìm thấy kỳ đánh giá.")

        emp_uid = int(form["emp_user_id"]) if form.get("emp_user_id") is not None else None
        _authorize_grading(conn, form, emp_uid, auth_user)

        if period.get("status") != "Mở chấm":
            raise HTTPException(status_code=409, detail="Kỳ đánh giá không ở trạng thái 'Mở chấm', không thể lưu nháp.")
        if form.get("status") in ("Đã nộp", "Bỏ qua"):
            raise HTTPException(status_code=409, detail=f"Phiếu đã ở trạng thái '{form.get('status')}', không thể sửa.")

        snap = _extract_snapshot_rules(period)
        existing_scores = _parse_json_safe(form.get("scores")) or {}
        if payload.scores is not None:
            validated_new = _validate_manual_scores(payload.scores, snap["criteria"], require_all=False)
            merged_scores = {**existing_scores, **validated_new}
        else:
            merged_scores = existing_scores

        strengths = payload.strengths.strip() if payload.strengths is not None else (form.get("strengths") or "")
        improvements = payload.improvements.strip() if payload.improvements is not None else (form.get("improvements") or "")

        with conn.cursor() as cursor:
            cursor.execute(
                """
                UPDATE `performance_forms`
                SET `scores` = %s, `strengths` = %s, `improvements` = %s, `status` = 'Nháp'
                WHERE `id` = %s
                """,
                (json.dumps(merged_scores, ensure_ascii=False), strengths, improvements, int(form_id)),
            )
            conn.commit()

        return {"success": True, "message": "Đã lưu nháp phiếu đánh giá.", "status": "Nháp", "scores": merged_scores}
    finally:
        conn.close()


@router.post("/forms/{form_id}/submit")
def submit_performance_form(
    form_id: int,
    payload: Optional[FormSubmitPayload] = None,
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """
    Nộp phiếu đánh giá:
    - Bắt buộc đủ điểm các tiêu chí chấm tay (số nguyên 1-5).
    - Tính điểm chuyên cần từ chấm công TẠI THỜI ĐIỂM NỘP và lưu cố định (kèm attendance_stats).
    - Tính total_score & grade bằng config_snapshot của kỳ.
    - Xếp loại A hoặc D bắt buộc nhận xét tối thiểu EVALUATION_COMMENT_MIN_LENGTH ký tự.
    - Nộp lần hai hoặc khi kỳ đã chốt -> 409.
    """
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    actor_uid = int(auth_user["user_id"])
    try:
        ensure_performance_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT f.*, e.`user_id` AS emp_user_id, e.`hire_date`
                FROM `performance_forms` f
                LEFT JOIN `employees` e ON f.`employee_id` = e.`id`
                WHERE f.`id` = %s
                LIMIT 1
                """,
                (int(form_id),),
            )
            form = cursor.fetchone()
            if not form:
                raise HTTPException(status_code=404, detail="Không tìm thấy phiếu đánh giá.")

            cursor.execute("SELECT * FROM `performance_periods` WHERE `id` = %s LIMIT 1", (int(form["period_id"]),))
            period = cursor.fetchone()
            if not period:
                raise HTTPException(status_code=404, detail="Không tìm thấy kỳ đánh giá.")

        emp_uid = int(form["emp_user_id"]) if form.get("emp_user_id") is not None else None
        _authorize_grading(conn, form, emp_uid, auth_user)

        if period.get("status") != "Mở chấm":
            raise HTTPException(status_code=409, detail="Kỳ đánh giá không ở trạng thái 'Mở chấm', không thể nộp phiếu.")
        if form.get("status") == "Đã nộp":
            raise HTTPException(status_code=409, detail="Phiếu đánh giá này đã được nộp trước đó.")
        if form.get("status") == "Bỏ qua":
            raise HTTPException(status_code=409, detail="Phiếu đang ở trạng thái 'Bỏ qua', cần bỏ qua ngược lại trước khi nộp.")

        snap = _extract_snapshot_rules(period)
        existing_scores = _parse_json_safe(form.get("scores")) or {}
        incoming_scores = payload.scores if (payload is not None and payload.scores is not None) else {}
        combined_raw = {**existing_scores, **incoming_scores}
        manual_scores = _validate_manual_scores(combined_raw, snap["criteria"], require_all=True)

        strengths = (
            payload.strengths.strip()
            if (payload is not None and payload.strengths is not None)
            else str(form.get("strengths") or "").strip()
        )
        improvements = (
            payload.improvements.strip()
            if (payload is not None and payload.improvements is not None)
            else str(form.get("improvements") or "").strip()
        )

        # Tính điểm chuyên cần TẠI THỜI ĐIỂM NỘP rồi lưu cố định
        emp_stub = {"id": form["employee_id"], "user_id": emp_uid, "hire_date": form.get("hire_date")}
        att_stats = compute_attendance_stats(conn, emp_stub, period.get("start_date"), period.get("end_date"))
        att_cfg = snap.get("attendance") or {}
        att_score = compute_attendance_score(
            att_stats["late_days"],
            att_stats["absent_days"],
            score_start=att_cfg.get("score_start"),
            late_penalty=att_cfg.get("late_penalty"),
            absent_penalty=att_cfg.get("absent_penalty"),
            score_min=att_cfg.get("score_min"),
        )

        full_scores_for_total = {**manual_scores, "attendance": att_score}
        weights_map = {str(c["key"]): int(c["weight"]) for c in snap["criteria"]}
        total_score, grade, grade_label = compute_total_and_grade(
            full_scores_for_total,
            weights=weights_map,
            thresholds=snap.get("grades"),
        )

        # Xếp loại A hoặc D bắt buộc có nhận xét tối thiểu EVALUATION_COMMENT_MIN_LENGTH ký tự
        min_comment_len = int(snap.get("comment_min_length") or payroll_config.EVALUATION_COMMENT_MIN_LENGTH)
        if grade in ("A", "D") and len(strengths) < min_comment_len and len(improvements) < min_comment_len:
            raise HTTPException(
                status_code=422,
                detail=f"Xếp loại {grade} bắt buộc phải có nhận xét (điểm mạnh hoặc điểm cần cải thiện) tối thiểu {min_comment_len} ký tự.",
            )

        with conn.cursor() as cursor:
            cursor.execute(
                """
                UPDATE `performance_forms`
                SET `scores` = %s,
                    `attendance_score` = %s,
                    `attendance_stats` = %s,
                    `total_score` = %s,
                    `grade` = %s,
                    `strengths` = %s,
                    `improvements` = %s,
                    `status` = 'Đã nộp',
                    `submitted_by` = %s,
                    `submitted_at` = NOW()
                WHERE `id` = %s
                """,
                (
                    json.dumps(manual_scores, ensure_ascii=False),
                    str(att_score),
                    json.dumps(att_stats, ensure_ascii=False),
                    str(total_score),
                    grade,
                    strengths,
                    improvements,
                    actor_uid,
                    int(form_id),
                ),
            )
            conn.commit()

        return {
            "success": True,
            "message": "Đã nộp phiếu đánh giá thành công.",
            "data": {
                "id": int(form_id),
                "status": "Đã nộp",
                "attendance_score": float(att_score),
                "attendance_stats": att_stats,
                "total_score": float(total_score),
                "grade": grade,
                "grade_label": grade_label,
            },
        }
    finally:
        conn.close()


@router.post("/forms/{form_id}/reassign")
def reassign_performance_form(
    form_id: int,
    payload: FormReassignPayload,
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """HR/Admin phân công lại người chấm ('hr' hoặc 'head', không gán 'admin', không đổi phiếu đã nộp)."""
    target_eval = (payload.evaluator_type or "").strip().lower()
    if target_eval not in ("hr", "head"):
        raise HTTPException(status_code=422, detail="Chỉ cho phép phân công lại sang 'hr' hoặc 'head'.")

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    actor_uid = int(auth_user["user_id"])
    admin_flag = _is_admin(auth_user)
    try:
        ensure_performance_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT f.*, e.`user_id` AS emp_user_id, e.`full_name`
                FROM `performance_forms` f
                LEFT JOIN `employees` e ON f.`employee_id` = e.`id`
                WHERE f.`id` = %s
                LIMIT 1
                """,
                (int(form_id),),
            )
            form = cursor.fetchone()
            if not form:
                raise HTTPException(status_code=404, detail="Không tìm thấy phiếu đánh giá.")
            if not admin_flag and form.get("evaluator_type") == "admin":
                raise HTTPException(status_code=403, detail="HR không có quyền phân công lại phiếu của nhân viên HR/Admin.")

            cursor.execute("SELECT * FROM `performance_periods` WHERE `id` = %s LIMIT 1", (int(form["period_id"]),))
            period = cursor.fetchone()
            if not period or period.get("status") != "Mở chấm":
                raise HTTPException(status_code=409, detail="Chỉ được phân công lại khi kỳ đang ở trạng thái 'Mở chấm'.")
            if form.get("status") == "Đã nộp":
                raise HTTPException(status_code=409, detail="Không thể phân công lại phiếu đã nộp.")

            new_eval_uid: Optional[int] = None
            if target_eval == "head":
                dept = str(form.get("department") or "").strip()
                cursor.execute(
                    """
                    SELECT e.`user_id` AS head_user_id
                    FROM `department_heads` dh
                    INNER JOIN `employees` e ON dh.`employee_id` = e.`id`
                    WHERE dh.`department` = %s
                    LIMIT 1
                    """,
                    (dept,),
                )
                hr_row = cursor.fetchone()
                cand_uid = int(hr_row["head_user_id"]) if (hr_row and hr_row.get("head_user_id") is not None) else None
                managed = get_managed_department(conn, cand_uid) if cand_uid is not None else None
                if not managed or managed.get("department") != dept:
                    raise HTTPException(status_code=400, detail=f"Phòng '{dept}' hiện không có trưởng phòng hợp lệ.")
                emp_uid = int(form["emp_user_id"]) if form.get("emp_user_id") is not None else None
                if emp_uid is not None and cand_uid == emp_uid:
                    raise HTTPException(status_code=400, detail="Không thể phân công trưởng phòng tự đánh giá chính mình.")
                new_eval_uid = cand_uid

            cursor.execute(
                "UPDATE `performance_forms` SET `evaluator_type` = %s, `evaluator_user_id` = %s WHERE `id` = %s",
                (target_eval, new_eval_uid, int(form_id)),
            )
            conn.commit()

        # Thông báo cho người nhận phân công mới
        dl_str = _fmt_date(period.get("deadline"))
        if target_eval == "head" and new_eval_uid is not None:
            notify(
                conn,
                [new_eval_uid],
                type="performance_assign",
                title=f"Bạn được phân công chấm phiếu đánh giá, hạn {dl_str}",
                body=f"Bạn được phân công chấm phiếu của {form.get('full_name') or 'nhân viên'} trong kỳ '{period.get('name')}'.",
                link_page="department-evaluations",
                related_type="performance_form",
                related_id=int(form_id),
                exclude_user_id=actor_uid,
            )
        elif target_eval == "hr":
            hr_admin_uids = _get_active_role_user_ids(conn, (1, 2))
            if hr_admin_uids:
                notify(
                    conn,
                    hr_admin_uids,
                    type="performance_assign",
                    title=f"Phiếu đánh giá được chuyển về nhóm HR, hạn {dl_str}",
                    body=f"Phiếu của {form.get('full_name') or 'nhân viên'} (phòng {form.get('department')}) đã được chuyển về nhóm HR chấm.",
                    link_page="performance",
                    related_type="performance_form",
                    related_id=int(form_id),
                    exclude_user_id=actor_uid,
                )

        return {"success": True, "message": "Đã phân công lại người chấm thành công.", "evaluator_type": target_eval, "evaluator_user_id": new_eval_uid}
    finally:
        conn.close()


@router.post("/forms/{form_id}/skip")
def skip_performance_form(
    form_id: int,
    payload: FormSkipPayload,
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    reason = (payload.skip_reason or "").strip()
    if not reason:
        raise HTTPException(status_code=422, detail="Vui lòng nhập lý do bỏ qua phiếu đánh giá.")

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    admin_flag = _is_admin(auth_user)
    try:
        ensure_performance_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `performance_forms` WHERE `id` = %s LIMIT 1", (int(form_id),))
            form = cursor.fetchone()
            if not form:
                raise HTTPException(status_code=404, detail="Không tìm thấy phiếu đánh giá.")
            if not admin_flag and form.get("evaluator_type") == "admin":
                raise HTTPException(status_code=403, detail="HR không có quyền thao tác phiếu của nhân viên HR/Admin.")

            cursor.execute("SELECT `status` FROM `performance_periods` WHERE `id` = %s LIMIT 1", (int(form["period_id"]),))
            period = cursor.fetchone()
            if not period or period.get("status") != "Mở chấm":
                raise HTTPException(status_code=409, detail="Chỉ được bỏ qua phiếu khi kỳ đang ở trạng thái 'Mở chấm'.")
            if form.get("status") == "Đã nộp":
                raise HTTPException(status_code=409, detail="Không thể bỏ qua phiếu đã nộp.")

            cursor.execute(
                "UPDATE `performance_forms` SET `status` = 'Bỏ qua', `skip_reason` = %s WHERE `id` = %s",
                (reason, int(form_id)),
            )
            conn.commit()
            return {"success": True, "message": "Đã đánh dấu bỏ qua phiếu đánh giá.", "status": "Bỏ qua"}
    finally:
        conn.close()


@router.post("/forms/{form_id}/unskip")
def unskip_performance_form(
    form_id: int,
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    admin_flag = _is_admin(auth_user)
    try:
        ensure_performance_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `performance_forms` WHERE `id` = %s LIMIT 1", (int(form_id),))
            form = cursor.fetchone()
            if not form:
                raise HTTPException(status_code=404, detail="Không tìm thấy phiếu đánh giá.")
            if not admin_flag and form.get("evaluator_type") == "admin":
                raise HTTPException(status_code=403, detail="HR không có quyền thao tác phiếu của nhân viên HR/Admin.")

            cursor.execute("SELECT `status` FROM `performance_periods` WHERE `id` = %s LIMIT 1", (int(form["period_id"]),))
            period = cursor.fetchone()
            if not period or period.get("status") != "Mở chấm":
                raise HTTPException(status_code=409, detail="Chỉ được khôi phục phiếu khi kỳ đang ở trạng thái 'Mở chấm'.")
            if form.get("status") != "Bỏ qua":
                raise HTTPException(status_code=409, detail="Phiếu không ở trạng thái 'Bỏ qua'.")

            cursor.execute(
                "UPDATE `performance_forms` SET `status` = 'Chưa chấm', `skip_reason` = NULL WHERE `id` = %s",
                (int(form_id),),
            )
            conn.commit()
            return {"success": True, "message": "Đã khôi phục phiếu về trạng thái 'Chưa chấm'.", "status": "Chưa chấm"}
    finally:
        conn.close()


@router.get("/periods/{period_id}/summary")
def get_period_summary(
    period_id: int,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """Tiến độ chấm theo phòng ban, phân bố xếp loại A/B/C/D và điểm trung bình (chỉ số liệu tổng hợp)."""
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        ensure_performance_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `performance_periods` WHERE `id` = %s LIMIT 1", (int(period_id),))
            period = cursor.fetchone()
            if not period:
                raise HTTPException(status_code=404, detail="Không tìm thấy kỳ đánh giá.")

            cursor.execute(
                "SELECT `department`, `status`, `grade`, `total_score`, `ai_status`, `scoring_mode` FROM `performance_forms` WHERE `period_id` = %s",
                (int(period_id),),
            )
            rows = cursor.fetchall() or []

        overall_progress = {"Chưa chấm": 0, "Nháp": 0, "Đã nộp": 0, "Bỏ qua": 0, "total": 0}
        ai_progress = {"Chưa chạy": 0, "Đã gợi ý": 0, "Lỗi": 0}
        scoring_modes = {"manual": 0, "ai_assisted": 0}
        overall_grades = {"A": 0, "B": 0, "C": 0, "D": 0}
        overall_scores: List[float] = []
        by_dept: Dict[str, Dict[str, Any]] = {}

        for r in rows:
            dept = str(r.get("department") or "Chưa phân phòng")
            st = str(r.get("status") or "Chưa chấm")
            if dept not in by_dept:
                by_dept[dept] = {
                    "department": dept,
                    "Chưa chấm": 0,
                    "Nháp": 0,
                    "Đã nộp": 0,
                    "Bỏ qua": 0,
                    "total": 0,
                    "grades": {"A": 0, "B": 0, "C": 0, "D": 0},
                    "_scores": [],
                }
            if st in overall_progress:
                overall_progress[st] += 1
                by_dept[dept][st] += 1
            overall_progress["total"] += 1
            by_dept[dept]["total"] += 1

            ai_st = str(r.get("ai_status") or "Chưa chạy")
            if ai_st in ai_progress:
                ai_progress[ai_st] += 1
            sc_mode = str(r.get("scoring_mode") or "manual")
            if sc_mode in scoring_modes:
                scoring_modes[sc_mode] += 1

            if st == "Đã nộp":
                g = str(r.get("grade") or "").upper()
                if g in overall_grades:
                    overall_grades[g] += 1
                    by_dept[dept]["grades"][g] += 1
                if r.get("total_score") is not None:
                    sc = float(r["total_score"])
                    overall_scores.append(sc)
                    by_dept[dept]["_scores"].append(sc)

        dept_list = []
        for dept_name in sorted(by_dept.keys()):
            d = by_dept[dept_name]
            sc_list = d.pop("_scores")
            d["avg_score"] = round(sum(sc_list) / len(sc_list), 2) if sc_list else None
            dept_list.append(d)

        return {
            "success": True,
            "data": {
                "period_id": int(period_id),
                "period_status": str(period.get("status") or ""),
                "progress": overall_progress,
                "ai_progress": ai_progress,
                "scoring_modes": scoring_modes,
                "grades": overall_grades,
                "avg_score": round(sum(overall_scores) / len(overall_scores), 2) if overall_scores else None,
                "by_department": dept_list,
            },
        }
    finally:
        conn.close()


@router.post("/periods/{period_id}/finalize")
def finalize_performance_period(
    period_id: int,
    payload: Optional[PeriodFinalizePayload] = None,
    auth_user: Dict[str, Any] = Depends(require_admin_only),
):
    """CHỈ Admin: chốt kỳ đánh giá (mọi phiếu phải 'Đã nộp' hoặc 'Bỏ qua'), khóa toàn bộ & gửi thông báo."""
    apply_month = payload.apply_payroll_month if payload is not None else None
    apply_year = payload.apply_payroll_year if payload is not None else None
    if (apply_month is None) != (apply_year is None):
        raise HTTPException(
            status_code=422,
            detail="Phải chọn đồng thời cả tháng và năm áp dụng lương, hoặc để trống cả hai.",
        )
    if apply_month is not None and apply_year is not None:
        if int(apply_month) < 1 or int(apply_month) > 12:
            raise HTTPException(status_code=422, detail="Tháng áp dụng lương phải từ 1 đến 12.")
        if int(apply_year) < 2020 or int(apply_year) > 2100:
            raise HTTPException(status_code=422, detail="Năm áp dụng lương không hợp lệ.")
        apply_month = int(apply_month)
        apply_year = int(apply_year)

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    actor_uid = int(auth_user["user_id"])
    try:
        ensure_performance_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `performance_periods` WHERE `id` = %s LIMIT 1", (int(period_id),))
            period = cursor.fetchone()
            if not period:
                raise HTTPException(status_code=404, detail="Không tìm thấy kỳ đánh giá.")
            if period.get("status") != "Mở chấm":
                raise HTTPException(status_code=409, detail="Chỉ có thể chốt kỳ đánh giá đang ở trạng thái 'Mở chấm'.")

            if apply_month is not None and apply_year is not None:
                cursor.execute(
                    "SELECT `id`, `status` FROM `payroll_periods` WHERE `month` = %s AND `year` = %s LIMIT 1",
                    (apply_month, apply_year),
                )
                pp = cursor.fetchone()
                if pp and str(pp.get("status") or "") == "Đã chốt":
                    raise HTTPException(
                        status_code=409,
                        detail=f"Kỳ lương tháng {apply_month:02d}/{apply_year} đã chốt, không thể áp dụng thưởng KPI vào tháng này.",
                    )

            cursor.execute(
                """
                SELECT `department`, COUNT(*) AS cnt
                FROM `performance_forms`
                WHERE `period_id` = %s AND `status` NOT IN ('Đã nộp', 'Bỏ qua')
                GROUP BY `department`
                """,
                (int(period_id),),
            )
            unfinished = cursor.fetchall() or []
            if unfinished:
                summary_parts = [f"{r['department']}: {int(r['cnt'])} phiếu" for r in unfinished]
                raise HTTPException(
                    status_code=409,
                    detail={
                        "message": f"Còn phiếu chưa hoàn thành đánh giá ({', '.join(summary_parts)}).",
                        "unfinished_by_department": [
                            {"department": str(r["department"]), "count": int(r["cnt"])} for r in unfinished
                        ],
                    },
                )

            cursor.execute(
                """
                UPDATE `performance_periods`
                SET `status` = 'Đã chốt',
                    `finalized_by` = %s,
                    `finalized_at` = NOW(),
                    `apply_payroll_month` = %s,
                    `apply_payroll_year` = %s
                WHERE `id` = %s
                """,
                (actor_uid, apply_month, apply_year, int(period_id)),
            )
            conn.commit()

            cursor.execute(
                """
                SELECT DISTINCT e.`user_id`
                FROM `performance_forms` f
                INNER JOIN `employees` e ON f.`employee_id` = e.`id`
                WHERE f.`period_id` = %s AND f.`status` = 'Đã nộp' AND e.`user_id` IS NOT NULL
                """,
                (int(period_id),),
            )
            emp_uids = [int(r["user_id"]) for r in (cursor.fetchall() or []) if r.get("user_id") is not None]

        if emp_uids:
            notify(
                conn,
                emp_uids,
                type="performance_result",
                title=f"Kết quả đánh giá {period.get('name')} đã có",
                body=f"Kỳ đánh giá hiệu suất '{period.get('name')}' đã được chốt. Bạn có thể xem chi tiết kết quả đánh giá của mình.",
                link_page="my-performance",
                related_type="performance_period",
                related_id=int(period_id),
                exclude_user_id=actor_uid,
            )

        return {
            "success": True,
            "message": f"Đã chốt kỳ đánh giá '{period.get('name')}'.",
            "status": "Đã chốt",
            "apply_payroll_month": apply_month,
            "apply_payroll_year": apply_year,
        }
    finally:
        conn.close()


@router.post("/periods/{period_id}/reopen")
def reopen_performance_period(
    period_id: int,
    payload: PeriodReopenPayload,
    _user: Dict[str, Any] = Depends(require_admin_only),
):
    """CHỈ Admin: mở lại kỳ từ 'Đã chốt' về 'Mở chấm' (bắt buộc lý do, chặn 409 nếu tháng lương áp dụng đã chốt)."""
    reason = (payload.reason or "").strip()
    if not reason:
        raise HTTPException(status_code=422, detail="Vui lòng nhập lý do mở lại kỳ đánh giá.")

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        ensure_performance_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT `id`, `status`, `apply_payroll_month`, `apply_payroll_year` FROM `performance_periods` WHERE `id` = %s LIMIT 1",
                (int(period_id),),
            )
            period = cursor.fetchone()
            if not period:
                raise HTTPException(status_code=404, detail="Không tìm thấy kỳ đánh giá.")
            if period.get("status") != "Đã chốt":
                raise HTTPException(status_code=409, detail="Chỉ có thể mở lại kỳ đang ở trạng thái 'Đã chốt'.")

            ap_m = period.get("apply_payroll_month")
            ap_y = period.get("apply_payroll_year")
            if ap_m is not None and ap_y is not None:
                cursor.execute(
                    "SELECT `status` FROM `payroll_periods` WHERE `month` = %s AND `year` = %s LIMIT 1",
                    (int(ap_m), int(ap_y)),
                )
                pp = cursor.fetchone()
                if pp and str(pp.get("status") or "") == "Đã chốt":
                    raise HTTPException(
                        status_code=409,
                        detail=f"Không thể mở lại kỳ đánh giá vì kỳ lương tháng {int(ap_m):02d}/{int(ap_y)} áp dụng đã được chốt.",
                    )

            cursor.execute(
                "UPDATE `performance_periods` SET `status` = 'Mở chấm', `reopen_note` = %s WHERE `id` = %s",
                (reason, int(period_id)),
            )
            conn.commit()
            return {"success": True, "message": "Đã mở lại kỳ đánh giá về trạng thái 'Mở chấm'.", "status": "Mở chấm"}
    finally:
        conn.close()


def _format_personal_result(row: Dict[str, Any]) -> Dict[str, Any]:
    snap = _extract_snapshot_rules(row)
    raw_scores = _parse_json_safe(row.get("scores")) or {}
    defaulted_list = _parse_json_safe(row.get("defaulted_criteria"))
    if not isinstance(defaulted_list, list):
        defaulted_list = []
    defaulted_set = {str(x) for x in defaulted_list}
    att_score = float(row["attendance_score"]) if row.get("attendance_score") is not None else None
    criteria_scores = []
    for c in snap.get("criteria") or []:
        k = str(c["key"])
        sc = att_score if str(c.get("source")) == "auto" else raw_scores.get(k)
        criteria_scores.append(
            {
                "key": k,
                "name": str(c["name"]),
                "weight": int(c["weight"]),
                "source": str(c.get("source") or "manual"),
                "score": sc,
                "is_defaulted": k in defaulted_set,
            }
        )
    grade = row.get("grade")
    ai_assisted = str(row.get("scoring_mode") or "manual") == "ai_assisted"
    return {
        "period_id": int(row["period_id"]),
        "period_name": str(row.get("period_name") or ""),
        "period_type": str(row.get("period_type") or ""),
        "start_date": _fmt_date(row.get("start_date")),
        "end_date": _fmt_date(row.get("end_date")),
        "criteria_scores": criteria_scores,
        "attendance_score": att_score,
        "attendance_stats": _parse_json_safe(row.get("attendance_stats")),
        "total_score": float(row["total_score"]) if row.get("total_score") is not None else None,
        "grade": grade,
        "grade_label": get_grade_label(grade, snap),
        "strengths": row.get("strengths") or "",
        "improvements": row.get("improvements") or "",
        "evaluator_role_label": get_evaluator_role_label(str(row.get("evaluator_type") or "")),
        "ai_assisted": ai_assisted,
        "scoring_mode": str(row.get("scoring_mode") or "manual"),
        "defaulted_criteria": list(defaulted_list),
        "defaulted_note": (
            "Chưa có dữ liệu đánh giá, tạm tính mức Đạt" if defaulted_list else ""
        ),
    }


@router.get("/me/results")
def get_my_performance_results(
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """Nhân viên xem danh sách kết quả đánh giá CỦA MÌNH (chỉ các kỳ 'Đã chốt' và phiếu 'Đã nộp', không lộ tên người chấm)."""
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    actor_uid = int(auth_user["user_id"])
    try:
        ensure_performance_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT `id` FROM `employees` WHERE `user_id` = %s LIMIT 1", (actor_uid,))
            emp = cursor.fetchone()
            if not emp:
                raise HTTPException(status_code=404, detail="Tài khoản chưa liên kết hồ sơ nhân viên.")

            cursor.execute(
                """
                SELECT f.*, p.`name` AS period_name, p.`period_type`, p.`start_date`, p.`end_date`, p.`config_snapshot`
                FROM `performance_forms` f
                INNER JOIN `performance_periods` p ON f.`period_id` = p.`id`
                WHERE f.`employee_id` = %s
                  AND p.`status` = 'Đã chốt'
                  AND f.`status` = 'Đã nộp'
                ORDER BY p.`end_date` DESC, f.`id` DESC
                """,
                (int(emp["id"]),),
            )
            rows = cursor.fetchall() or []
            return {"success": True, "data": [_format_personal_result(r) for r in rows], "total": len(rows)}
    finally:
        conn.close()


@router.get("/me/results/{period_id}")
def get_my_performance_result_by_period(
    period_id: int,
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """Nhân viên xem kết quả đánh giá của mình cho 1 kỳ cụ thể (chỉ khi kỳ 'Đã chốt' và phiếu 'Đã nộp')."""
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    actor_uid = int(auth_user["user_id"])
    try:
        ensure_performance_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT `id` FROM `employees` WHERE `user_id` = %s LIMIT 1", (actor_uid,))
            emp = cursor.fetchone()
            if not emp:
                raise HTTPException(status_code=404, detail="Tài khoản chưa liên kết hồ sơ nhân viên.")

            cursor.execute(
                """
                SELECT f.*, p.`name` AS period_name, p.`period_type`, p.`start_date`, p.`end_date`, p.`config_snapshot`
                FROM `performance_forms` f
                INNER JOIN `performance_periods` p ON f.`period_id` = p.`id`
                WHERE f.`employee_id` = %s
                  AND f.`period_id` = %s
                  AND p.`status` = 'Đã chốt'
                  AND f.`status` = 'Đã nộp'
                LIMIT 1
                """,
                (int(emp["id"]), int(period_id)),
            )
            row = cursor.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Chưa có kết quả đánh giá đã chốt cho kỳ này.")
            return {"success": True, "data": _format_personal_result(row)}
    finally:
        conn.close()


# ====================================================================
# AI CHẤM SƠ BỘ & DUYỆT HÀNG LOẠT (ĐỢT A)
# ====================================================================

def _has_manual_scores_entered(raw_scores: Any, criteria: List[Dict[str, Any]]) -> bool:
    parsed = _parse_json_safe(raw_scores)
    if not isinstance(parsed, dict):
        return False
    manual_keys = {str(c["key"]) for c in criteria if str(c.get("source")) == "manual"}
    for k in manual_keys:
        val = parsed.get(k)
        if val is not None and not isinstance(val, bool):
            return True
    return False


def _build_narrative_texts(suggestion: Dict[str, Any]) -> tuple:
    narrative = suggestion.get("narrative") if isinstance(suggestion, dict) else {}
    if not isinstance(narrative, dict):
        narrative = {}
    strengths_list = [str(x).strip() for x in (narrative.get("strengths") or []) if str(x).strip()]
    improvements_list = [str(x).strip() for x in (narrative.get("improvements") or []) if str(x).strip()]
    summary = str(narrative.get("summary") or "").strip()

    strengths_text = "; ".join(strengths_list) if strengths_list else (
        summary or "Hoàn thành các yêu cầu công việc theo tiêu chuẩn trong kỳ đánh giá."
    )
    improvements_text = "; ".join(improvements_list) if improvements_list else (
        "Tiếp tục duy trì kết quả hiện tại và chủ động nâng cao hiệu suất."
    )
    return strengths_text, improvements_text


def _resolve_scores_from_suggestion(
    suggestion: Dict[str, Any],
    snapshot: Dict[str, Any],
) -> tuple:
    """
    Trả về (manual_scores_dict, full_scores_for_total, defaulted_criteria, att_score_float).
    Mọi tiêu chí manual đang null được điền EVALUATION_DEFAULT_SCORE (3) và ghi vào defaulted_criteria.
    """
    suggested_scores = suggestion.get("suggested_scores") if isinstance(suggestion, dict) else {}
    if not isinstance(suggested_scores, dict):
        suggested_scores = {}

    criteria = snapshot.get("criteria") or []
    att_score = suggested_scores.get("attendance")
    if att_score is None:
        att_score = suggestion.get("attendance_score")

    manual_scores: Dict[str, int] = {}
    full_scores: Dict[str, Any] = {}
    defaulted: List[str] = []

    for c in criteria:
        k = str(c["key"])
        if str(c.get("source")) == "auto":
            full_scores[k] = att_score
        else:
            val = suggested_scores.get(k)
            if val is None:
                manual_scores[k] = int(payroll_config.EVALUATION_DEFAULT_SCORE)
                full_scores[k] = int(payroll_config.EVALUATION_DEFAULT_SCORE)
                defaulted.append(k)
            else:
                manual_scores[k] = int(val)
                full_scores[k] = int(val)

    return manual_scores, full_scores, defaulted, att_score


@router.post("/periods/{period_id}/ai-suggest")
def run_ai_suggest_for_period(
    period_id: int,
    payload: AISuggestPayload = AISuggestPayload(),
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Chạy AI chấm sơ bộ theo lô (tối đa 15 phiếu/lần) cho kỳ đang 'Mở chấm'.
    - Chỉ xử lý phiếu 'Chưa chấm' hoặc 'Nháp'; không đụng 'Đã nộp'/'Bỏ qua'; không ghi đè điểm chấm tay.
    - Chỉ chạy lại cho phiếu đã 'Đã gợi ý' khi force=True.
    - HR không được chạy trên phiếu nhóm 'admin'.
    """
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    actor_uid = int(auth_user["user_id"])
    hr_flag = _is_hr(auth_user) and not _is_admin(auth_user)

    try:
        ensure_performance_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `performance_periods` WHERE `id` = %s LIMIT 1", (int(period_id),))
            period = cursor.fetchone()
            if not period:
                raise HTTPException(status_code=404, detail="Không tìm thấy kỳ đánh giá.")
            if str(period.get("status") or "") != "Mở chấm":
                raise HTTPException(
                    status_code=409,
                    detail="Chỉ có thể chạy AI chấm sơ bộ khi kỳ đánh giá đang ở trạng thái 'Mở chấm'.",
                )

            cursor.execute(
                """
                SELECT f.*, e.`user_id` AS emp_user_id, e.`employee_code`, e.`full_name`,
                       e.`position`, e.`hire_date`, e.`status` AS emp_status
                FROM `performance_forms` f
                INNER JOIN `employees` e ON f.`employee_id` = e.`id`
                WHERE f.`period_id` = %s
                ORDER BY f.`id` ASC
                """,
                (int(period_id),),
            )
            all_forms = cursor.fetchall() or []

        snap = _extract_snapshot_rules(period)
        s_iso = _fmt_date(period.get("start_date"))
        e_iso = _fmt_date(period.get("end_date"))

        # Tính facts cho toàn bộ nhân sự trong kỳ để có trung bình phòng chính xác
        facts_by_emp_id: Dict[int, Dict[str, Any]] = {}
        emp_dept_by_id: Dict[int, str] = {}
        for row in all_forms:
            emp_id = int(row["employee_id"])
            emp_dict = {
                "id": emp_id,
                "user_id": row.get("emp_user_id"),
                "hire_date": row.get("hire_date"),
                "department": row.get("department"),
            }
            facts_by_emp_id[emp_id] = compute_employee_facts(conn, emp_dict, s_iso, e_iso)
            emp_dept_by_id[emp_id] = str(row.get("department") or "")

        dept_avgs = compute_department_averages(facts_by_emp_id, emp_dept_by_id)

        requested_ids = {int(fid) for fid in (payload.form_ids or [])} if payload.form_ids else None
        candidates: List[Dict[str, Any]] = []
        for row in all_forms:
            fid = int(row["id"])
            if requested_ids is not None and fid not in requested_ids:
                continue
            if hr_flag and str(row.get("evaluator_type") or "") == "admin":
                continue
            st = str(row.get("status") or "Chưa chấm")
            if st not in ("Chưa chấm", "Nháp"):
                continue
            ai_st = str(row.get("ai_status") or "Chưa chạy")
            if not payload.force and ai_st == "Đã gợi ý":
                continue
            candidates.append(row)

        batch_limit = int(payroll_config.EVALUATION_AI_BATCH_LIMIT)
        batch = candidates[:batch_limit]
        remaining = max(0, len(candidates) - len(batch))

        succeeded = 0
        failed = 0
        results: List[Dict[str, Any]] = []

        with conn.cursor() as cursor:
            for idx, row in enumerate(batch, start=1):
                fid = int(row["id"])
                emp_id = int(row["employee_id"])
                dept = str(row.get("department") or "")
                facts = facts_by_emp_id[emp_id]
                dept_avg = dept_avgs.get(dept, {"avg_late_rate": None, "avg_task_completion_rate": None})
                formula_res = compute_formula_scores_and_preview(facts, snap)

                anon_code = f"F{idx:02d}"
                anon_payload = build_anonymous_facts_payload(
                    anon_code=anon_code,
                    department=dept,
                    position=str(row.get("position") or ""),
                    period=period,
                    facts=facts,
                    dept_avg=dept_avg,
                    formula_result=formula_res,
                )

                try:
                    raw_narrative, model_name = performance_ai_service.generate_narrative(anon_payload)
                    clean_narrative = sanitize_ai_text_output(
                        raw_narrative,
                        employee_full_name=str(row.get("full_name") or ""),
                        employee_code=str(row.get("employee_code") or ""),
                    )
                    suggestion_obj = {
                        "facts": {
                            "attendance": facts["attendance"],
                            "tasks": facts["tasks"],
                            "approved_rewards_count": facts["approved_rewards_count"],
                        },
                        "department_average": dept_avg,
                        "attendance_score": formula_res["attendance_score"],
                        "suggested_scores": formula_res["suggested_scores"],
                        "criteria_reasons": formula_res["criteria_reasons"],
                        "defaulted_criteria": formula_res["defaulted_criteria"],
                        "preview_total_score": formula_res["preview_total_score"],
                        "preview_grade": formula_res["preview_grade"],
                        "preview_grade_label": formula_res["preview_grade_label"],
                        "narrative": clean_narrative,
                    }
                    cursor.execute(
                        """
                        UPDATE `performance_forms`
                        SET `ai_status` = 'Đã gợi ý',
                            `ai_suggestion` = %s,
                            `ai_generated_at` = NOW(),
                            `ai_model` = %s
                        WHERE `id` = %s
                        """,
                        (json.dumps(suggestion_obj, ensure_ascii=False), model_name, fid),
                    )
                    succeeded += 1
                    results.append({
                        "form_id": fid,
                        "ai_status": "Đã gợi ý",
                        "preview_grade": formula_res["preview_grade"],
                        "preview_total_score": formula_res["preview_total_score"],
                        "anomalies_count": len(clean_narrative.get("anomalies") or []),
                        "model": model_name,
                    })
                except (PerformanceAIError, Exception) as exc:
                    logger.warning("AI chấm sơ bộ lỗi cho form_id=%s: %s", fid, exc)
                    err_obj = {"error": str(exc)}
                    cursor.execute(
                        """
                        UPDATE `performance_forms`
                        SET `ai_status` = 'Lỗi',
                            `ai_suggestion` = %s,
                            `ai_generated_at` = NOW(),
                            `ai_model` = NULL
                        WHERE `id` = %s
                        """,
                        (json.dumps(err_obj, ensure_ascii=False), fid),
                    )
                    failed += 1
                    results.append({
                        "form_id": fid,
                        "ai_status": "Lỗi",
                        "error": str(exc),
                    })
            conn.commit()

        logger.info(
            "AI suggest period_id=%s actor_user_id=%s processed=%d succeeded=%d failed=%d remaining=%d",
            period_id,
            actor_uid,
            len(batch),
            succeeded,
            failed,
            remaining,
        )
        return {
            "success": True,
            "data": {
                "period_id": int(period_id),
                "processed": len(batch),
                "succeeded": succeeded,
                "failed": failed,
                "remaining": remaining,
                "results": results,
            },
        }
    finally:
        conn.close()


@router.post("/periods/{period_id}/ai-accept")
def accept_ai_suggestions_bulk(
    period_id: int,
    payload: AIAcceptPayload = AIAcceptPayload(),
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Xem trước (dry_run=True) hoặc duyệt & nộp hàng loạt (dry_run=False) các phiếu đã có gợi ý AI.
    - Admin: mọi phiếu trừ phiếu của chính mình.
    - HR: chỉ phiếu nhóm 'hr' trừ phiếu của chính mình (truyền form_ids nhóm 'head'/'admin' -> 403).
    - Tự động bỏ qua: xếp loại dự kiến A hoặc D, có anomalies, ai_status != 'Đã gợi ý',
      phiếu của chính người bấm, hoặc phiếu nháp đã có điểm chấm tay.
    """
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    actor_uid = int(auth_user["user_id"])
    admin_flag = _is_admin(auth_user)
    hr_flag = _is_hr(auth_user) and not admin_flag

    if not payload.all and not payload.form_ids:
        raise HTTPException(
            status_code=422,
            detail="Vui lòng truyền danh sách form_ids hoặc bật all=true.",
        )

    try:
        ensure_performance_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `performance_periods` WHERE `id` = %s LIMIT 1", (int(period_id),))
            period = cursor.fetchone()
            if not period:
                raise HTTPException(status_code=404, detail="Không tìm thấy kỳ đánh giá.")
            if str(period.get("status") or "") != "Mở chấm":
                raise HTTPException(
                    status_code=409,
                    detail="Chỉ có thể duyệt gợi ý AI khi kỳ đánh giá đang ở trạng thái 'Mở chấm'.",
                )

            cursor.execute(
                """
                SELECT f.*, e.`user_id` AS emp_user_id, e.`employee_code`, e.`full_name`,
                       e.`hire_date`
                FROM `performance_forms` f
                INNER JOIN `employees` e ON f.`employee_id` = e.`id`
                WHERE f.`period_id` = %s
                ORDER BY f.`id` ASC
                """,
                (int(period_id),),
            )
            all_forms = cursor.fetchall() or []

        snap = _extract_snapshot_rules(period)
        criteria = snap.get("criteria") or []
        weights = {str(c["key"]): int(c["weight"]) for c in criteria}
        grades_cfg = snap.get("grades") or None
        s_iso = _fmt_date(period.get("start_date"))
        e_iso = _fmt_date(period.get("end_date"))
        att_cfg = snap.get("attendance") or {}

        requested_ids = {int(fid) for fid in (payload.form_ids or [])} if payload.form_ids else None
        target_forms: List[Dict[str, Any]] = []

        for row in all_forms:
            fid = int(row["id"])
            eval_type = str(row.get("evaluator_type") or "")
            if requested_ids is not None:
                if fid not in requested_ids:
                    continue
                if hr_flag and eval_type != "hr":
                    raise HTTPException(
                        status_code=403,
                        detail=f"HR không có quyền áp dụng gợi ý AI cho phiếu nhóm '{eval_type}'.",
                    )
                target_forms.append(row)
            else:
                # payload.all == True
                if hr_flag and eval_type != "hr":
                    continue
                if str(row.get("status") or "Chưa chấm") not in ("Chưa chấm", "Nháp"):
                    continue
                target_forms.append(row)

        grade_distribution = {"A": 0, "B": 0, "C": 0, "D": 0}
        accepted_form_ids: List[int] = []
        skipped: List[Dict[str, Any]] = []

        def _add_skip(r: Dict[str, Any], reason: str) -> None:
            skipped.append({
                "form_id": int(r["id"]),
                "employee_id": int(r["employee_id"]),
                "employee_code": r.get("employee_code") or "",
                "full_name": r.get("full_name") or "",
                "department": str(r.get("department") or ""),
                "reason": reason,
            })

        to_apply_updates: List[Dict[str, Any]] = []

        for row in target_forms:
            fid = int(row["id"])
            emp_uid = row.get("emp_user_id")
            st = str(row.get("status") or "Chưa chấm")

            if st not in ("Chưa chấm", "Nháp"):
                _add_skip(row, f"Phiếu đang ở trạng thái '{st}'")
                continue

            if emp_uid is not None and int(emp_uid) == actor_uid:
                _add_skip(row, "Không thể tự duyệt phiếu đánh giá của chính mình")
                continue

            ai_st = str(row.get("ai_status") or "Chưa chạy")
            suggestion = _parse_json_safe(row.get("ai_suggestion"))
            if ai_st != "Đã gợi ý" or not isinstance(suggestion, dict) or not suggestion.get("suggested_scores"):
                _add_skip(row, f"Phiếu chưa có gợi ý AI hợp lệ (trạng thái AI: {ai_st})")
                continue

            if _has_manual_scores_entered(row.get("scores"), criteria):
                _add_skip(row, "Phiếu nháp đã có điểm chấm tay, cần xem và nộp thủ công")
                continue

            narrative = suggestion.get("narrative") if isinstance(suggestion.get("narrative"), dict) else {}
            anomalies = [str(a).strip() for a in (narrative.get("anomalies") or []) if str(a).strip()]
            if anomalies:
                _add_skip(row, f"Có dấu hiệu bất thường cần xem tay: {'; '.join(anomalies)}")
                continue

            # Tính lại điểm chuyên cần + điểm tổng + xếp loại bằng code để đảm bảo nhất quán tuyệt đối
            emp_dict = {
                "id": int(row["employee_id"]),
                "user_id": emp_uid,
                "hire_date": row.get("hire_date"),
                "department": row.get("department"),
            }
            att_stats = compute_attendance_stats(conn, emp_dict, s_iso, e_iso)
            att_score_dec = compute_attendance_score(
                att_stats["late_days"],
                att_stats["absent_days"],
                score_start=att_cfg.get("score_start"),
                late_penalty=att_cfg.get("late_penalty"),
                absent_penalty=att_cfg.get("absent_penalty"),
                score_min=att_cfg.get("score_min"),
            )

            manual_scores, full_scores, defaulted, _ = _resolve_scores_from_suggestion(suggestion, snap)
            full_scores["attendance"] = att_score_dec
            total_dec, grade, _ = compute_total_and_grade(
                full_scores, weights=weights, thresholds=grades_cfg
            )

            if grade in payroll_config.EVALUATION_AI_AUTO_SKIP_GRADES:
                _add_skip(row, f"Xếp loại dự kiến là {grade} (cần xem và duyệt thủ công)")
                continue

            strengths_text, improvements_text = _build_narrative_texts(suggestion)
            grade_distribution[grade] = grade_distribution.get(grade, 0) + 1
            accepted_form_ids.append(fid)

            to_apply_updates.append({
                "form_id": fid,
                "scores_json": json.dumps(manual_scores, ensure_ascii=False),
                "attendance_score": float(att_score_dec),
                "attendance_stats_json": json.dumps(att_stats, ensure_ascii=False),
                "total_score": float(total_dec),
                "grade": grade,
                "strengths": strengths_text,
                "improvements": improvements_text,
                "defaulted_json": json.dumps(defaulted, ensure_ascii=False),
            })

        if not payload.dry_run and to_apply_updates:
            with conn.cursor() as cursor:
                for u in to_apply_updates:
                    cursor.execute(
                        """
                        UPDATE `performance_forms`
                        SET `scores` = %s,
                            `attendance_score` = %s,
                            `attendance_stats` = %s,
                            `total_score` = %s,
                            `grade` = %s,
                            `strengths` = %s,
                            `improvements` = %s,
                            `status` = 'Đã nộp',
                            `scoring_mode` = 'ai_assisted',
                            `defaulted_criteria` = %s,
                            `submitted_by` = %s,
                            `submitted_at` = NOW(),
                            `accepted_by` = %s,
                            `accepted_at` = NOW()
                        WHERE `id` = %s
                        """,
                        (
                            u["scores_json"],
                            u["attendance_score"],
                            u["attendance_stats_json"],
                            u["total_score"],
                            u["grade"],
                            u["strengths"],
                            u["improvements"],
                            u["defaulted_json"],
                            actor_uid,
                            actor_uid,
                            u["form_id"],
                        ),
                    )
            conn.commit()
            logger.info(
                "AI accept period_id=%s actor_user_id=%s accepted=%d skipped=%d",
                period_id,
                actor_uid,
                len(to_apply_updates),
                len(skipped),
            )

        return {
            "success": True,
            "data": {
                "period_id": int(period_id),
                "dry_run": bool(payload.dry_run),
                "accepted_count": len(accepted_form_ids),
                "accepted_form_ids": accepted_form_ids,
                "grade_distribution": grade_distribution,
                "skipped_count": len(skipped),
                "skipped": skipped,
            },
        }
    finally:
        conn.close()


@router.post("/forms/{form_id}/ai-apply")
def apply_ai_suggestion_to_draft(
    form_id: int,
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """
    Người chấm hợp lệ (Trưởng phòng của phòng đó, HR, Admin) áp dụng gợi ý AI vào bản nháp
    để chỉnh sửa rồi tự nộp — KHÔNG tự nộp phiếu.
    """
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        ensure_performance_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT f.*, e.`user_id` AS emp_user_id, e.`employee_code`, e.`full_name`,
                       e.`position`, e.`hire_date`
                FROM `performance_forms` f
                INNER JOIN `employees` e ON f.`employee_id` = e.`id`
                WHERE f.`id` = %s
                LIMIT 1
                """,
                (int(form_id),),
            )
            form = cursor.fetchone()
            if not form:
                raise HTTPException(status_code=404, detail="Không tìm thấy phiếu đánh giá.")

            _authorize_grading(conn, form, form.get("emp_user_id"), auth_user)

            cursor.execute(
                "SELECT * FROM `performance_periods` WHERE `id` = %s LIMIT 1",
                (int(form["period_id"]),),
            )
            period = cursor.fetchone()
            if not period or str(period.get("status") or "") != "Mở chấm":
                raise HTTPException(
                    status_code=409,
                    detail="Chỉ có thể dùng gợi ý AI khi kỳ đánh giá đang ở trạng thái 'Mở chấm'.",
                )

            if str(form.get("status") or "") not in ("Chưa chấm", "Nháp"):
                raise HTTPException(
                    status_code=409,
                    detail="Phiếu đã nộp hoặc đã bỏ qua, không thể áp dụng gợi ý AI.",
                )

            ai_st = str(form.get("ai_status") or "Chưa chạy")
            suggestion = _parse_json_safe(form.get("ai_suggestion"))
            if ai_st != "Đã gợi ý" or not isinstance(suggestion, dict) or not suggestion.get("suggested_scores"):
                raise HTTPException(
                    status_code=400,
                    detail="Phiếu này chưa có gợi ý AI hợp lệ để áp dụng.",
                )

            snap = _extract_snapshot_rules(period)
            manual_scores, _, defaulted, _ = _resolve_scores_from_suggestion(suggestion, snap)
            strengths_text, improvements_text = _build_narrative_texts(suggestion)

            cursor.execute(
                """
                UPDATE `performance_forms`
                SET `scores` = %s,
                    `strengths` = %s,
                    `improvements` = %s,
                    `status` = 'Nháp',
                    `scoring_mode` = 'ai_assisted',
                    `defaulted_criteria` = %s
                WHERE `id` = %s
                """,
                (
                    json.dumps(manual_scores, ensure_ascii=False),
                    strengths_text,
                    improvements_text,
                    json.dumps(defaulted, ensure_ascii=False),
                    int(form_id),
                ),
            )
            conn.commit()

            cursor.execute(
                """
                SELECT f.*, e.`employee_code`, e.`full_name`, e.`position`
                FROM `performance_forms` f
                INNER JOIN `employees` e ON f.`employee_id` = e.`id`
                WHERE f.`id` = %s
                LIMIT 1
                """,
                (int(form_id),),
            )
            updated = cursor.fetchone()
            return {
                "success": True,
                "message": "Đã điền gợi ý AI vào bản nháp. Vui lòng xem lại, chỉnh sửa nếu cần và bấm Nộp phiếu.",
                "data": _format_form(updated),
            }
    finally:
        conn.close()

