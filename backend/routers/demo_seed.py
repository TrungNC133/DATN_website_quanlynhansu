"""
Router Công cụ tạo Dữ liệu mẫu (/api/demo) — Đợt A: Chấm công.
- Chỉ Admin (require_admin_only; sysadmin dùng được). HR/Employee -> 403; không token -> 401.
- Công tắc DEMO_TOOLS_ENABLED (biến môi trường HRM_DEMO_TOOLS=0 -> mọi endpoint trả 404).
- Không ghi đè dữ liệu thật; không tạo thông báo; bỏ qua tháng đã chốt lương.
- Apply chạy trong MỘT transaction (lỗi thì rollback toàn bộ); Undo bỏ qua dòng đã bị sửa.
"""
import json
import logging
from datetime import date, datetime
from typing import Any, Dict, List, Optional, Set, Tuple

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from backend.config import payroll_config
from backend.routers.employees import get_db
from backend.services.auth_deps import require_admin_only
from backend.services.demo_seed_service import (
    DEFAULT_DEMO_START_DATE,
    MAX_SEED_RANGE_DAYS,
    build_attendance_seed_plan,
    ensure_demo_seed_schema,
    make_attendance_snapshot,
    parse_iso_date,
)
from backend.services.payroll_service import is_month_finalized

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/demo", tags=["Demo Seed Tools"])

SUPPORTED_MODULES = {"attendance"}


class DemoSeedRequest(BaseModel):
    date_from: Optional[str] = Field(default=None, alias="from")
    date_to: Optional[str] = Field(default=None, alias="to")
    modules: List[str] = Field(default_factory=lambda: ["attendance"])

    model_config = {"populate_by_name": True}


def _require_demo_enabled() -> None:
    if not payroll_config.is_demo_tools_enabled():
        raise HTTPException(status_code=404, detail="Not Found")


def _validate_request(payload: DemoSeedRequest, today_date: date) -> Tuple[date, date, List[str]]:
    raw_from = (payload.date_from or DEFAULT_DEMO_START_DATE).strip()
    raw_to = (payload.date_to or today_date.isoformat()).strip()

    d_from = parse_iso_date(raw_from)
    d_to = parse_iso_date(raw_to)
    if d_from is None or d_to is None:
        raise HTTPException(status_code=422, detail="Ngày bắt đầu/kết thúc phải có định dạng YYYY-MM-DD.")
    if d_from > d_to:
        raise HTTPException(status_code=422, detail="Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.")
    if d_to > today_date:
        raise HTTPException(status_code=422, detail="Không cho phép tạo dữ liệu mẫu cho ngày tương lai.")
    if (d_to - d_from).days + 1 > MAX_SEED_RANGE_DAYS:
        raise HTTPException(
            status_code=422,
            detail=f"Khoảng ngày tạo dữ liệu mẫu tối đa {MAX_SEED_RANGE_DAYS} ngày.",
        )

    clean_modules = [str(m).strip().lower() for m in (payload.modules or ["attendance"]) if str(m).strip()]
    if not clean_modules:
        raise HTTPException(status_code=422, detail="Vui lòng chọn ít nhất một module dữ liệu mẫu.")
    invalid = [m for m in clean_modules if m not in SUPPORTED_MODULES]
    if invalid:
        raise HTTPException(
            status_code=422,
            detail=f"Module không được hỗ trợ: {', '.join(invalid)}.",
        )
    return d_from, d_to, clean_modules


def _load_seed_context(
    conn: Any,
    d_from: date,
    d_to: date,
) -> Dict[str, Any]:
    with conn.cursor() as cursor:
        cursor.execute(
            """
            SELECT `id`, `full_name`, `department`, `status`, `hire_date`, `user_id`
            FROM `employees`
            ORDER BY `id` ASC
            """
        )
        employees = cursor.fetchall() or []

        cursor.execute(
            """
            SELECT `user_id`, DATE_FORMAT(`date`, '%%Y-%%m-%%d') AS d
            FROM `attendances`
            WHERE `date` BETWEEN %s AND %s
            """,
            (d_from.isoformat(), d_to.isoformat()),
        )
        existing_pairs: Set[Tuple[int, str]] = {
            (int(r["user_id"]), str(r["d"])[:10])
            for r in (cursor.fetchall() or [])
            if r.get("user_id") is not None and r.get("d")
        }

        cursor.execute(
            """
            SELECT DATE_FORMAT(`date`, '%%Y-%%m-%%d') AS d
            FROM `holidays`
            WHERE `date` BETWEEN %s AND %s
            """,
            (d_from.isoformat(), d_to.isoformat()),
        )
        holiday_dates: Set[str] = {str(r["d"])[:10] for r in (cursor.fetchall() or []) if r.get("d")}

        cursor.execute(
            "SELECT `month`, `year` FROM `payroll_periods` WHERE `status` = 'Đã chốt'"
        )
        finalized_months: Set[Tuple[int, int]] = {
            (int(r["month"]), int(r["year"]))
            for r in (cursor.fetchall() or [])
            if r.get("month") is not None and r.get("year") is not None
        }

        cursor.execute(
            """
            SELECT `user_id`, `start_date`, `end_date`
            FROM `leave_requests`
            WHERE `status` = 'Approved'
              AND `start_date` <= %s AND `end_date` >= %s
            """,
            (d_to.isoformat(), d_from.isoformat()),
        )
        leave_rows = cursor.fetchall() or []

    approved_leave_pairs: Set[Tuple[int, str]] = set()
    for lr in leave_rows:
        uid = lr.get("user_id")
        sd = parse_iso_date(lr.get("start_date"))
        ed = parse_iso_date(lr.get("end_date"))
        if uid is None or sd is None or ed is None or ed < sd:
            continue
        cur = max(sd, d_from)
        end_c = min(ed, d_to)
        while cur <= end_c:
            approved_leave_pairs.add((int(uid), cur.isoformat()))
            cur = date.fromordinal(cur.toordinal() + 1)

    return {
        "employees": employees,
        "existing_pairs": existing_pairs,
        "holiday_dates": holiday_dates,
        "finalized_months": finalized_months,
        "approved_leave_pairs": approved_leave_pairs,
    }


def _fmt_ts(val: Any) -> Optional[str]:
    if not val:
        return None
    if hasattr(val, "strftime"):
        return val.strftime("%Y-%m-%d %H:%M:%S")
    return str(val)[:19]


def _format_batch(row: Dict[str, Any]) -> Dict[str, Any]:
    raw_sum = row.get("summary")
    summary_obj: Dict[str, Any] = {}
    if isinstance(raw_sum, dict):
        summary_obj = raw_sum
    elif isinstance(raw_sum, str) and raw_sum.strip():
        try:
            summary_obj = json.loads(raw_sum)
        except Exception:
            summary_obj = {}
    return {
        "id": int(row["id"]),
        "created_by": int(row["created_by"]) if row.get("created_by") is not None else None,
        "created_at": _fmt_ts(row.get("created_at")),
        "date_from": str(row.get("date_from") or "")[:10],
        "date_to": str(row.get("date_to") or "")[:10],
        "modules": [m for m in str(row.get("modules") or "").split(",") if m],
        "status": str(row.get("status") or "Đã tạo"),
        "summary": summary_obj,
        "undone_at": _fmt_ts(row.get("undone_at")),
    }


@router.get("/status")
def get_demo_tools_status(
    _admin: Dict[str, Any] = Depends(require_admin_only),
):
    _require_demo_enabled()
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")
    try:
        ensure_demo_seed_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `demo_seed_batches` ORDER BY `id` DESC LIMIT 50")
            rows = cursor.fetchall() or []
        batches = [_format_batch(r) for r in rows]
        active_count = sum(1 for b in batches if b["status"] == "Đã tạo")
        return {
            "success": True,
            "enabled": True,
            "default_from": DEFAULT_DEMO_START_DATE,
            "default_to": date.today().isoformat(),
            "supported_modules": sorted(SUPPORTED_MODULES),
            "active_batches_count": active_count,
            "batches": batches,
        }
    finally:
        conn.close()


@router.post("/seed/preview")
def preview_demo_seed(
    payload: DemoSeedRequest,
    _admin: Dict[str, Any] = Depends(require_admin_only),
):
    _require_demo_enabled()
    now_dt = datetime.now()
    d_from, d_to, clean_modules = _validate_request(payload, now_dt.date())

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")
    try:
        ensure_demo_seed_schema(conn)
        ctx = _load_seed_context(conn, d_from, d_to)
        plan = build_attendance_seed_plan(
            employees=ctx["employees"],
            date_from=d_from,
            date_to=d_to,
            existing_pairs=ctx["existing_pairs"],
            holiday_dates=ctx["holiday_dates"],
            finalized_payroll_months=ctx["finalized_months"],
            approved_leave_pairs=ctx["approved_leave_pairs"],
            now_dt=now_dt,
        )
        return {
            "success": True,
            "date_from": d_from.isoformat(),
            "date_to": d_to.isoformat(),
            "modules": clean_modules,
            "will_insert_count": plan["will_insert_count"],
            "skipped_existing_count": plan["skipped_existing_count"],
            "skipped_finalized_dates": plan["skipped_finalized_dates"],
            "skipped_finalized_months": plan["skipped_finalized_months"],
            "eligible_employee_count": plan["eligible_employee_count"],
            "excluded_count": plan["excluded_count"],
            "excluded_employees": plan["excluded_employees"],
            "status_distribution": plan["status_distribution"],
        }
    finally:
        conn.close()


@router.post("/seed/apply")
def apply_demo_seed(
    payload: DemoSeedRequest,
    admin_user: Dict[str, Any] = Depends(require_admin_only),
):
    _require_demo_enabled()
    now_dt = datetime.now()
    d_from, d_to, clean_modules = _validate_request(payload, now_dt.date())
    actor_uid = int(admin_user["user_id"])

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")
    try:
        ensure_demo_seed_schema(conn)
        ctx = _load_seed_context(conn, d_from, d_to)
        plan = build_attendance_seed_plan(
            employees=ctx["employees"],
            date_from=d_from,
            date_to=d_to,
            existing_pairs=ctx["existing_pairs"],
            holiday_dates=ctx["holiday_dates"],
            finalized_payroll_months=ctx["finalized_months"],
            approved_leave_pairs=ctx["approved_leave_pairs"],
            now_dt=now_dt,
        )
        rows = plan["rows"]
        summary_data = {
            "inserted_count": len(rows),
            "skipped_existing_count": plan["skipped_existing_count"],
            "skipped_finalized_dates": plan["skipped_finalized_dates"],
            "skipped_finalized_months": plan["skipped_finalized_months"],
            "excluded_count": plan["excluded_count"],
            "status_distribution": plan["status_distribution"],
        }

        if hasattr(conn, "autocommit"):
            conn.autocommit(False)
        try:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    INSERT INTO `demo_seed_batches`
                    (`created_by`, `date_from`, `date_to`, `modules`, `status`, `summary`)
                    VALUES (%s, %s, %s, %s, 'Đã tạo', %s)
                    """,
                    (
                        actor_uid,
                        d_from.isoformat(),
                        d_to.isoformat(),
                        ",".join(clean_modules),
                        json.dumps(summary_data, ensure_ascii=False),
                    ),
                )
                batch_id = int(cursor.lastrowid)

                for r in rows:
                    cursor.execute(
                        """
                        INSERT INTO `attendances` (`user_id`, `date`, `check_in_time`, `check_out_time`, `status`)
                        VALUES (%s, %s, %s, %s, %s)
                        """,
                        (
                            r["user_id"],
                            r["date"],
                            r["check_in_time"],
                            r["check_out_time"],
                            r["status"],
                        ),
                    )
                    att_id = int(cursor.lastrowid)
                    cursor.execute(
                        """
                        INSERT INTO `demo_seed_rows` (`batch_id`, `table_name`, `row_id`, `extra`, `row_snapshot`)
                        VALUES (%s, 'attendances', %s, NULL, %s)
                        """,
                        (batch_id, att_id, r["row_snapshot"]),
                    )
            conn.commit()
        except Exception as exc:
            try:
                conn.rollback()
            except Exception as rb_err:
                logger.error("Rollback failed in apply_demo_seed: %s", rb_err)
            raise HTTPException(
                status_code=500,
                detail=f"Lỗi khi tạo dữ liệu mẫu (đã hoàn tác toàn bộ): {str(exc)}",
            ) from exc

        logger.info(
            "[DEMO_SEED_APPLY] user_id=%s username=%s batch_id=%s range=%s..%s inserted=%s skipped_existing=%s",
            actor_uid,
            admin_user.get("username"),
            batch_id,
            d_from.isoformat(),
            d_to.isoformat(),
            len(rows),
            plan["skipped_existing_count"],
        )

        return {
            "success": True,
            "message": f"Đã tạo lô dữ liệu mẫu #{batch_id} với {len(rows)} dòng chấm công.",
            "batch_id": batch_id,
            "date_from": d_from.isoformat(),
            "date_to": d_to.isoformat(),
            "modules": clean_modules,
            "inserted_count": len(rows),
            "skipped_existing_count": plan["skipped_existing_count"],
            "skipped_finalized_dates": plan["skipped_finalized_dates"],
            "skipped_finalized_months": plan["skipped_finalized_months"],
            "excluded_count": plan["excluded_count"],
            "excluded_employees": plan["excluded_employees"],
            "status_distribution": plan["status_distribution"],
        }
    finally:
        conn.close()


@router.get("/seed/batches")
def list_demo_seed_batches(
    _admin: Dict[str, Any] = Depends(require_admin_only),
):
    _require_demo_enabled()
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")
    try:
        ensure_demo_seed_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `demo_seed_batches` ORDER BY `id` DESC LIMIT 100")
            rows = cursor.fetchall() or []
        return {"success": True, "data": [_format_batch(r) for r in rows]}
    finally:
        conn.close()


@router.post("/seed/{batch_id}/undo")
def undo_demo_seed_batch(
    batch_id: int,
    admin_user: Dict[str, Any] = Depends(require_admin_only),
):
    _require_demo_enabled()
    actor_uid = int(admin_user["user_id"])

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")
    try:
        ensure_demo_seed_schema(conn)
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM `demo_seed_batches` WHERE `id` = %s LIMIT 1", (int(batch_id),))
            batch = cursor.fetchone()
            if not batch:
                raise HTTPException(status_code=404, detail="Không tìm thấy lô dữ liệu mẫu.")
            if str(batch.get("status") or "") == "Đã xóa":
                raise HTTPException(status_code=409, detail="Lô dữ liệu mẫu này đã được xóa trước đó.")

            cursor.execute(
                "SELECT * FROM `demo_seed_rows` WHERE `batch_id` = %s ORDER BY `id` DESC",
                (int(batch_id),),
            )
            tracked_rows = cursor.fetchall() or []

            # B2: Chặn (409) nếu bất kỳ dòng nào của lô thuộc tháng đã chốt lương (không xóa gì)
            months_to_check: Set[Tuple[int, int]] = set()
            for tr in tracked_rows:
                if str(tr.get("table_name") or "") != "attendances":
                    continue
                cursor.execute(
                    "SELECT `date` FROM `attendances` WHERE `id` = %s LIMIT 1",
                    (int(tr["row_id"]),),
                )
                r_date_row = cursor.fetchone()
                if r_date_row and r_date_row.get("date"):
                    pd = parse_iso_date(r_date_row.get("date"))
                    if pd is not None:
                        months_to_check.add((pd.year, pd.month))

            finalized_labels: List[str] = []
            for y_val, m_val in sorted(months_to_check):
                is_fin, _, _ = is_month_finalized(cursor, (y_val, m_val))
                if is_fin:
                    finalized_labels.append(f"{m_val:02d}/{y_val}")
            if finalized_labels:
                raise HTTPException(
                    status_code=409,
                    detail=(
                        f"Không thể xóa lô dữ liệu mẫu vì tháng {', '.join(finalized_labels)} "
                        "đã chốt lương, hãy mở lại kỳ lương nếu cần sửa"
                    ),
                )

        deleted_count = 0
        skipped_modified_count = 0
        missing_count = 0
        batch_created_at = batch.get("created_at")

        if hasattr(conn, "autocommit"):
            conn.autocommit(False)
        try:
            with conn.cursor() as cursor:
                for tr in tracked_rows:
                    t_name = str(tr.get("table_name") or "")
                    r_id = int(tr["row_id"])
                    if t_name != "attendances":
                        continue

                    cursor.execute(
                        """
                        SELECT `id`, `check_in_time`, `check_out_time`, `status`, `updated_at`
                        FROM `attendances`
                        WHERE `id` = %s
                        LIMIT 1
                        """,
                        (r_id,),
                    )
                    cur_row = cursor.fetchone()
                    if not cur_row:
                        missing_count += 1
                        continue

                    expected_snap = tr.get("row_snapshot")
                    current_snap = make_attendance_snapshot(
                        cur_row.get("check_in_time"),
                        cur_row.get("check_out_time"),
                        str(cur_row.get("status") or ""),
                    )
                    row_updated_at = cur_row.get("updated_at")
                    modified_by_time = (
                        batch_created_at is not None
                        and row_updated_at is not None
                        and str(row_updated_at) > str(batch_created_at)
                    )
                    modified_by_snap = bool(expected_snap) and current_snap != expected_snap

                    if modified_by_snap or modified_by_time:
                        skipped_modified_count += 1
                        continue

                    cursor.execute("DELETE FROM `attendances` WHERE `id` = %s", (r_id,))
                    deleted_count += 1

                cursor.execute(
                    "UPDATE `demo_seed_batches` SET `status` = 'Đã xóa', `undone_at` = NOW() WHERE `id` = %s",
                    (int(batch_id),),
                )
            conn.commit()
        except Exception as exc:
            try:
                conn.rollback()
            except Exception as rb_err:
                logger.error("Rollback failed in undo_demo_seed_batch: %s", rb_err)
            raise HTTPException(
                status_code=500,
                detail=f"Lỗi khi hoàn tác lô dữ liệu mẫu: {str(exc)}",
            ) from exc

        logger.info(
            "[DEMO_SEED_UNDO] user_id=%s username=%s batch_id=%s deleted=%s skipped_modified=%s missing=%s",
            actor_uid,
            admin_user.get("username"),
            batch_id,
            deleted_count,
            skipped_modified_count,
            missing_count,
        )

        return {
            "success": True,
            "message": f"Đã xóa lô dữ liệu mẫu #{batch_id} ({deleted_count} dòng đã xóa, {skipped_modified_count} dòng đã bị sửa được giữ nguyên).",
            "batch_id": int(batch_id),
            "deleted_count": deleted_count,
            "skipped_modified_count": skipped_modified_count,
            "missing_count": missing_count,
            "status": "Đã xóa",
        }
    finally:
        conn.close()
