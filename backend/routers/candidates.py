import json
import logging
import os
import random
import re
import shutil
from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, BackgroundTasks, Body, Depends, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel

try:
    import pymysql
    import pymysql.cursors
except ImportError:
    try:
        import MySQLdb as pymysql
        import MySQLdb.cursors
    except ImportError:
        pymysql = None

from backend.config.payroll_config import VALID_CANDIDATE_STATUSES
from backend.services.auth_deps import require_admin_or_hr
from backend.services.cv_storage import (
    check_public_cv_rate_limit,
    detect_real_cv_mime_and_ext,
    extract_client_ip,
    resolve_private_cv_path,
    save_private_cv_bytes,
    validate_and_read_cv_upload,
)
from backend.services.gemini_service import ALLOWED_CV_EXTENSIONS, gemini_cv_service
from backend.services.hire_service import hire_candidate
from backend.services.scoring import build_candidate_ai_fields

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/candidates", tags=["Candidates & Recruitment"])

DB_HOST = os.getenv("DB_HOST", "localhost")
DB_USER = os.getenv("DB_USER", "root")
DB_PASS = os.getenv("DB_PASS", "")
DB_NAME = os.getenv("DB_NAME", "smart_hrm")

AI_ERROR_MESSAGE = "Chấm điểm AI thất bại, vui lòng chấm lại"


def get_db():
    if pymysql is None:
        return None
    try:
        return pymysql.connect(
            host=DB_HOST,
            user=DB_USER,
            password=DB_PASS,
            database=DB_NAME,
            cursorclass=pymysql.cursors.DictCursor,
        )
    except Exception:
        return None


def _fetch_job_by_id(conn, job_id: int) -> Optional[Dict[str, Any]]:
    with conn.cursor() as cursor:
        cursor.execute("SELECT * FROM job_postings WHERE id = %s", (job_id,))
        return cursor.fetchone()


def _parse_json_field(val: Any, default: Any):
    if isinstance(val, str):
        try:
            return json.loads(val)
        except Exception:
            return default
    if val is None:
        return default
    return val


class CandidateCreate(BaseModel):
    job_id: int
    full_name: str
    email: str
    phone: Optional[str] = None
    address: Optional[str] = None
    skills: List[str] = []
    experience_years: int = 0
    applied_position: Optional[str] = None
    department: Optional[str] = None
    birth_date: Optional[str] = None
    status: str = "Chờ phê duyệt"
    cv_file_name: Optional[str] = None


class CandidateUpdateManual(BaseModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    skills: Optional[List[str]] = None
    experience_years: Optional[int] = None
    applied_position: Optional[str] = None
    department: Optional[str] = None
    birth_date: Optional[str] = None
    status: Optional[str] = None


class HireCandidateOptions(BaseModel):
    start_date: Optional[str] = None
    probation_salary: Optional[int] = None


def _ensure_hire_schema(conn) -> None:
    """
    Bảo đảm các cột cần thiết cho luồng tuyển dụng tồn tại trên MySQL thực.
    Không dùng except: pass; chỉ chạy khi conn là kết nối MySQL thật.
    """
    if pymysql is None or not hasattr(pymysql, "connections") or not isinstance(conn, pymysql.connections.Connection):
        return
    with conn.cursor() as cursor:
        cursor.execute(
            """
            SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'candidates' AND COLUMN_NAME = 'employee_id'
            """
        )
        if int((cursor.fetchone() or {}).get("cnt") or 0) == 0:
            cursor.execute("ALTER TABLE candidates ADD COLUMN employee_id INT NULL")
            cursor.execute("CREATE INDEX idx_candidates_employee_id ON candidates (employee_id)")

        cursor.execute(
            """
            SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'must_change_password'
            """
        )
        if int((cursor.fetchone() or {}).get("cnt") or 0) == 0:
            cursor.execute("ALTER TABLE users ADD COLUMN must_change_password TINYINT(1) NOT NULL DEFAULT 0")

        cursor.execute(
            """
            SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employees' AND COLUMN_NAME = 'user_id'
            """
        )
        if int((cursor.fetchone() or {}).get("cnt") or 0) == 0:
            cursor.execute("ALTER TABLE employees ADD COLUMN user_id INT NULL")

        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS salary_profiles (
                id INT AUTO_INCREMENT PRIMARY KEY,
                employee_id INT NOT NULL UNIQUE,
                base_salary BIGINT NOT NULL DEFAULT 8000000,
                allowance BIGINT NOT NULL DEFAULT 0,
                dependents_count INT NOT NULL DEFAULT 0,
                has_insurance TINYINT(1) NOT NULL DEFAULT 0,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            )
            """
        )
        conn.commit()


def _mark_candidate_ai_error(candidate_id: int, error_msg: str = AI_ERROR_MESSAGE) -> None:
    conn = get_db()
    if not conn:
        return
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                UPDATE candidates
                SET ai_status = 'Lỗi phân tích',
                    ai_score = NULL,
                    status = 'Chờ phê duyệt',
                    ai_evaluation = %s
                WHERE id = %s
                """,
                (error_msg, candidate_id),
            )
            conn.commit()
    finally:
        conn.close()


def perform_ai_scoring(candidate_id: int) -> bool:
    """
    Chấm điểm CV của ứng viên bằng Gemini AI theo đúng tin tuyển dụng gắn với candidate.job_id.
    Trả về True nếu chấm thành công, False nếu lỗi (và ghi nhận ai_status='Lỗi phân tích', ai_score=NULL).
    Tuyệt đối không dùng fallback chấm điểm rule-based và không đoán tin bằng LIKE.
    """
    conn = get_db()
    if not conn:
        logger.error("Không thể kết nối CSDL khi chấm điểm candidate_id=%s", candidate_id)
        return False

    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM candidates WHERE id = %s", (candidate_id,))
            cand = cursor.fetchone()
            if not cand:
                return False
            job_id = cand.get("job_id")
            if not job_id:
                logger.warning("Ứng viên id=%s chưa liên kết job_id", candidate_id)
                return False
            job = _fetch_job_by_id(conn, int(job_id))
    finally:
        conn.close()

    if not job:
        logger.error("Không tìm thấy tin tuyển dụng job_id=%s cho candidate_id=%s", cand.get("job_id"), candidate_id)
        _mark_candidate_ai_error(candidate_id)
        return False

    cv_url = cand.get("cv_url")
    resolved_cv = resolve_private_cv_path(cv_url)
    if resolved_cv is None or not resolved_cv.is_file():
        logger.error("Không tìm thấy tệp CV hợp lệ trên đĩa cho candidate_id=%s", candidate_id)
        _mark_candidate_ai_error(candidate_id)
        return False

    try:
        evaluation = gemini_cv_service.evaluate_cv(file_path=str(resolved_cv), job=job)
        min_exp = int(job.get("min_experience_years") or 0)
        ai_fields = build_candidate_ai_fields(evaluation, min_exp_years=min_exp)

        conn2 = get_db()
        if conn2:
            try:
                with conn2.cursor() as cursor:
                    cursor.execute(
                        """
                        UPDATE candidates
                        SET ai_score = %s,
                            ai_status = 'Đã chấm xong',
                            status = %s,
                            ai_matched_skills = %s,
                            ai_missing_skills = %s,
                            ai_criteria_scores = %s,
                            ai_strengths = %s,
                            ai_experience_match = %s,
                            ai_evaluation = %s,
                            experience_years = %s,
                            full_name = COALESCE(%s, full_name),
                            birth_date = COALESCE(%s, birth_date),
                            skills = %s
                        WHERE id = %s
                        """,
                        (
                            ai_fields["ai_score"],
                            ai_fields["status"],
                            json.dumps(ai_fields["ai_matched_skills"], ensure_ascii=False),
                            json.dumps(ai_fields["ai_missing_skills"], ensure_ascii=False),
                            json.dumps(ai_fields["ai_criteria_scores"], ensure_ascii=False),
                            json.dumps(ai_fields["ai_strengths"], ensure_ascii=False),
                            ai_fields["ai_experience_match"],
                            ai_fields["ai_evaluation"],
                            ai_fields["experience_years"],
                            ai_fields["full_name"] if ai_fields["full_name"] else None,
                            ai_fields["birth_date"] if ai_fields["birth_date"] else None,
                            json.dumps(ai_fields["skills"], ensure_ascii=False),
                            candidate_id,
                        ),
                    )
                    conn2.commit()
            finally:
                conn2.close()
        return True
    except Exception:
        logger.exception("Lỗi chấm điểm AI cho candidate_id=%s", candidate_id)
        _mark_candidate_ai_error(candidate_id)
        return False


@router.post("/upload-cv-with-ai")
async def upload_cv_with_ai(
    request: Request,
    file: UploadFile = File(...),
    job_id: int = Form(...),
    full_name: str = Form(...),
    email: str = Form(...),
    phone: Optional[str] = Form(None),
    portfolio_url: Optional[str] = Form(None),
):
    """
    Tiếp nhận tệp CV thật (PDF/Ảnh) kèm job_id từ Landing Page,
    xác thực nội dung thật & dung lượng, lưu vào thư mục riêng tư với tên UUID,
    gọi Gemini AI chấm từng mục và backend tính điểm cuối.
    """
    check_public_cv_rate_limit(extract_client_ip(request))

    filename = file.filename or "cv.pdf"
    safe_name = os.path.basename(filename)
    data, real_ext, _real_mime = await validate_and_read_cv_upload(file)

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        job = _fetch_job_by_id(conn, job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Không tìm thấy tin tuyển dụng tương ứng với job_id")
    finally:
        conn.close()

    # 1. Lưu file CV vào thư mục riêng tư (private_uploads/cvs) với tên UUID ngẫu nhiên
    rel_cv_path, full_cv_path = save_private_cv_bytes(data, real_ext)

    job_title = job.get("title") or ""
    department = job.get("department") or ""
    min_exp_years = int(job.get("min_experience_years") or 0)

    # 2. Gọi Gemini AI & tính điểm cuối bằng code backend (KHÔNG fallback tự bịa điểm)
    ai_error = False
    ai_fields: Optional[Dict[str, Any]] = None
    try:
        evaluation = gemini_cv_service.evaluate_cv(file_path=str(full_cv_path), job=job)
        ai_fields = build_candidate_ai_fields(evaluation, min_exp_years=min_exp_years)
    except Exception:
        logger.exception("Chấm CV bằng Gemini AI thất bại cho job_id=%s", job_id)
        ai_error = True

    if ai_fields is not None:
        final_name = ai_fields["full_name"] or full_name
        final_email = ai_fields["email"] or email
        final_phone = ai_fields["phone"] or phone or ""
        final_birth_date = ai_fields["birth_date"] or None
        final_skills = ai_fields["skills"] or []
        final_exp = ai_fields["experience_years"]
        final_score = ai_fields["ai_score"]
        final_status = ai_fields["status"]
        final_ai_status = "Đã chấm xong"
        final_matched = ai_fields["ai_matched_skills"] or []
        final_missing = ai_fields["ai_missing_skills"] or []
        final_criteria = ai_fields["ai_criteria_scores"]
        final_strengths = ai_fields["ai_strengths"] or []
        final_exp_match = ai_fields["ai_experience_match"] or ""
        final_eval = ai_fields["ai_evaluation"]
    else:
        final_name = full_name
        final_email = email
        final_phone = phone or ""
        final_birth_date = None
        final_skills = []
        final_exp = 0
        final_score = None
        final_status = "Chờ phê duyệt"
        final_ai_status = "Lỗi phân tích"
        final_matched = []
        final_missing = []
        final_criteria = None
        final_strengths = []
        final_exp_match = None
        final_eval = AI_ERROR_MESSAGE

    # 3. Lưu ứng viên vào Database (kể cả khi AI lỗi để không mất hồ sơ)
    conn2 = get_db()
    if not conn2:
        raise HTTPException(status_code=503, detail="Không thể lưu hồ sơ ứng viên vào cơ sở dữ liệu")

    try:
        with conn2.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO candidates
                (job_id, full_name, email, phone, address, skills, experience_years,
                 applied_position, department, birth_date, status, ai_status, ai_score,
                 ai_matched_skills, ai_missing_skills, ai_criteria_scores, ai_strengths,
                 ai_experience_match, ai_evaluation, cv_file_name, cv_url)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    job_id,
                    final_name,
                    final_email,
                    final_phone,
                    portfolio_url or "Nộp trực tuyến qua Landing Page",
                    json.dumps(final_skills, ensure_ascii=False),
                    final_exp,
                    job_title,
                    department,
                    final_birth_date,
                    final_status,
                    final_ai_status,
                    final_score,
                    json.dumps(final_matched, ensure_ascii=False),
                    json.dumps(final_missing, ensure_ascii=False),
                    json.dumps(final_criteria, ensure_ascii=False) if final_criteria is not None else None,
                    json.dumps(final_strengths, ensure_ascii=False),
                    final_exp_match,
                    final_eval,
                    safe_name,
                    rel_cv_path,
                ),
            )
            new_id = cursor.lastrowid
            cursor.execute(
                "UPDATE job_postings SET applicant_count = COALESCE(applicant_count, 0) + 1 WHERE id = %s",
                (job_id,),
            )
            conn2.commit()

            cursor.execute("SELECT * FROM candidates WHERE id = %s", (new_id,))
            saved_row = cursor.fetchone()
    finally:
        conn2.close()

    return {
        "success": True,
        "ai_error": ai_error,
        "message": (
            "Nộp hồ sơ thành công! Phân tích AI tạm thời gặp lỗi, bộ phận nhân sự có thể chấm lại sau."
            if ai_error
            else "Nộp hồ sơ thành công!"
        ),
        "candidate": format_candidate_dict(saved_row) if saved_row else {"id": new_id},
    }


@router.post("/submit-with-ai")
def submit_candidate_with_ai(
    request: Request,
    data: CandidateCreate,
    background_tasks: BackgroundTasks,
):
    """
    Tiếp nhận hồ sơ gắn với job_id và kích hoạt chấm điểm AI ngầm.
    """
    check_public_cv_rate_limit(extract_client_ip(request))
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        job = _fetch_job_by_id(conn, data.job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Không tìm thấy tin tuyển dụng tương ứng với job_id")

        with conn.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO candidates
                (job_id, full_name, email, phone, address, skills, experience_years,
                 applied_position, department, birth_date, status, ai_status, ai_score, cv_file_name)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    data.job_id,
                    data.full_name,
                    data.email,
                    data.phone,
                    data.address,
                    json.dumps(data.skills, ensure_ascii=False),
                    data.experience_years,
                    job.get("title") or data.applied_position or "",
                    job.get("department") or data.department or "",
                    data.birth_date,
                    data.status,
                    "Đang chấm",
                    None,
                    data.cv_file_name,
                ),
            )
            conn.commit()
            new_id = cursor.lastrowid
    finally:
        conn.close()

    background_tasks.add_task(perform_ai_scoring, new_id)

    return {
        "success": True,
        "message": "Đã tiếp nhận hồ sơ thành công, hệ thống AI đang chấm điểm ngầm",
        "candidate_id": new_id,
        "ai_status": "Đang chấm",
    }


class CandidateAIBatchPayload(BaseModel):
    force: bool = False
    department: Optional[str] = None
    limit: int = 5


@router.post("/ai-evaluate-batch")
def evaluate_candidates_ai_batch(
    payload: CandidateAIBatchPayload = CandidateAIBatchPayload(),
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Chấm điểm & đánh giá AI (Semantic) hàng loạt theo lô cho ứng viên chưa chấm / lỗi (hoặc chấm lại khi force=True).
    - Dùng đúng pipeline perform_ai_scoring (Gemini + rubric 100 điểm), không tự bịa điểm khi lỗi.
    - Bỏ qua ứng viên 'Đã tuyển dụng' hoặc không có tệp CV / job_id hợp lệ.
    """
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    batch_limit = max(1, min(10, int(payload.limit or 5)))
    dept_filter = (payload.department or "").strip()
    if dept_filter.lower() in ("", "tất cả"):
        dept_filter = ""

    try:
        with conn.cursor() as cursor:
            sql = "SELECT id, job_id, department, status, ai_status, ai_score, cv_url FROM candidates WHERE status != 'Đã tuyển dụng'"
            params: List[Any] = []
            if dept_filter:
                sql += " AND department = %s"
                params.append(dept_filter)
            sql += " ORDER BY id DESC"
            cursor.execute(sql, tuple(params))
            rows = cursor.fetchall() or []
    finally:
        conn.close()

    eligible: List[Dict[str, Any]] = []
    skipped_no_cv = 0

    for row in rows:
        needs_score = (
            payload.force
            or row.get("ai_score") is None
            or str(row.get("ai_status") or "") != "Đã chấm xong"
        )
        if not needs_score:
            continue

        job_id = row.get("job_id")
        resolved_cv = resolve_private_cv_path(row.get("cv_url"))
        if not job_id or resolved_cv is None or not resolved_cv.is_file():
            skipped_no_cv += 1
            continue

        eligible.append(row)

    batch = eligible[:batch_limit]
    remaining = max(0, len(eligible) - len(batch))

    succeeded = 0
    failed = 0
    results: List[Dict[str, Any]] = []

    for row in batch:
        cid = int(row["id"])
        ok = perform_ai_scoring(cid)
        if ok:
            succeeded += 1
            results.append({"candidate_id": cid, "ai_status": "Đã chấm xong"})
        else:
            failed += 1
            results.append({"candidate_id": cid, "ai_status": "Lỗi phân tích"})

    logger.info(
        "AI candidate batch: processed=%d succeeded=%d failed=%d remaining=%d skipped_no_cv=%d",
        len(batch),
        succeeded,
        failed,
        remaining,
        skipped_no_cv,
    )

    return {
        "success": True,
        "data": {
            "processed": len(batch),
            "succeeded": succeeded,
            "failed": failed,
            "remaining": remaining,
            "skipped_no_cv": skipped_no_cv,
            "results": results,
        },
    }


@router.post("/{candidate_id}/re-score")
def rescore_candidate(
    candidate_id: int,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    HR gọi lại API để chấm lại CV bằng AI (hỗ trợ cả ứng viên 'Lỗi phân tích', 'Chờ phân tích', 'Đã chấm xong').
    """
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM candidates WHERE id = %s", (candidate_id,))
            cand = cursor.fetchone()
            if not cand:
                raise HTTPException(status_code=404, detail="Không tìm thấy ứng viên")

            job_id = cand.get("job_id")
            if not job_id:
                raise HTTPException(
                    status_code=422,
                    detail="Ứng viên chưa liên kết tin tuyển dụng",
                )

            job = _fetch_job_by_id(conn, int(job_id))
            if not job:
                raise HTTPException(
                    status_code=422,
                    detail="Tin tuyển dụng liên kết với ứng viên không còn tồn tại",
                )
    finally:
        conn.close()

    cv_url = cand.get("cv_url")
    resolved_cv = resolve_private_cv_path(cv_url)
    if resolved_cv is None or not resolved_cv.is_file():
        _mark_candidate_ai_error(candidate_id, "Không tìm thấy tệp CV gốc trên máy chủ để chấm lại")
        raise HTTPException(
            status_code=422,
            detail="Không tìm thấy tệp CV gốc trên máy chủ để chấm lại",
        )

    ok = perform_ai_scoring(candidate_id)

    conn2 = get_db()
    updated_cand = None
    if conn2:
        try:
            with conn2.cursor() as cursor:
                cursor.execute("SELECT * FROM candidates WHERE id = %s", (candidate_id,))
                updated_cand = cursor.fetchone()
        finally:
            conn2.close()

    return {
        "success": ok,
        "ai_error": not ok,
        "message": "AI đã phân tích & chấm lại thành công!" if ok else AI_ERROR_MESSAGE,
        "candidate": format_candidate_dict(updated_cand) if updated_cand else None,
    }


@router.put("/{candidate_id}")
def update_candidate_manual(
    candidate_id: int,
    update_data: CandidateUpdateManual,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    HR chỉnh sửa cập nhật thông tin ứng viên thủ công.
    Chặn đổi status sang 'Đã tuyển dụng' (phải qua PATCH /status) và chặn đổi status
    khỏi 'Đã tuyển dụng' nếu đã tạo nhân viên (employee_id != NULL).
    """
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT id, status, employee_id FROM candidates WHERE id = %s",
                (candidate_id,),
            )
            current = cursor.fetchone()
            if not current:
                raise HTTPException(status_code=404, detail="Không tìm thấy ứng viên")

            current_status = current.get("status")
            current_employee_id = current.get("employee_id")

            if update_data.status is not None:
                if update_data.status not in VALID_CANDIDATE_STATUSES:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Trạng thái không hợp lệ: {update_data.status}",
                    )
                if update_data.status == "Đã tuyển dụng" and current_status != "Đã tuyển dụng":
                    raise HTTPException(
                        status_code=409,
                        detail="Hãy dùng chức năng Duyệt/Tuyển dụng",
                    )
                if (
                    current_employee_id is not None
                    and current_status == "Đã tuyển dụng"
                    and update_data.status != "Đã tuyển dụng"
                ):
                    raise HTTPException(
                        status_code=409,
                        detail="Không thể đổi trạng thái ứng viên đã tuyển dụng thành nhân viên",
                    )

            fields = []
            values = []
            if update_data.full_name is not None:
                fields.append("full_name = %s")
                values.append(update_data.full_name)
            if update_data.email is not None:
                fields.append("email = %s")
                values.append(update_data.email)
            if update_data.phone is not None:
                fields.append("phone = %s")
                values.append(update_data.phone)
            if update_data.address is not None:
                fields.append("address = %s")
                values.append(update_data.address)
            if update_data.skills is not None:
                fields.append("skills = %s")
                values.append(json.dumps(update_data.skills, ensure_ascii=False))
            if update_data.experience_years is not None:
                fields.append("experience_years = %s")
                values.append(update_data.experience_years)
            if update_data.applied_position is not None:
                fields.append("applied_position = %s")
                values.append(update_data.applied_position)
            if update_data.department is not None:
                fields.append("department = %s")
                values.append(update_data.department)
            if update_data.birth_date is not None:
                fields.append("birth_date = %s")
                values.append(update_data.birth_date)
            if update_data.status is not None:
                fields.append("status = %s")
                values.append(update_data.status)

            if fields:
                values.append(candidate_id)
                query = f"UPDATE candidates SET {', '.join(fields)} WHERE id = %s"
                cursor.execute(query, tuple(values))
                conn.commit()

            return {"success": True, "message": "Cập nhật thông tin ứng viên thành công"}
    finally:
        conn.close()


def format_candidate_dict(r: Dict[str, Any]) -> Dict[str, Any]:
    skills = _parse_json_field(r.get("skills"), [])
    if not isinstance(skills, list):
        skills = []

    matched = _parse_json_field(r.get("ai_matched_skills"), [])
    if not isinstance(matched, list):
        matched = []

    missing = _parse_json_field(r.get("ai_missing_skills"), [])
    if not isinstance(missing, list):
        missing = []

    raw_dob = r.get("birth_date")
    birth_date_str = ""
    if raw_dob and str(raw_dob) not in ["0000-00-00", "None", "null", ""]:
        if hasattr(raw_dob, "strftime"):
            birth_date_str = raw_dob.strftime("%d/%m/%Y")
        else:
            birth_date_str = str(raw_dob)

    ai_score_val = r.get("ai_score")
    if ai_score_val is not None:
        try:
            ai_score_val = float(ai_score_val)
        except Exception:
            ai_score_val = None

    full_name_val = r.get("full_name") or r.get("fullName") or "Ứng viên"
    pos_val = r.get("applied_position") or r.get("appliedPosition") or "Chưa cập nhật"
    dept_val = r.get("department") or ""
    exp_val = int(
        r.get("experience_years")
        if r.get("experience_years") is not None
        else (r.get("experienceYears") or 0)
    )

    criteria_scores = _parse_json_field(r.get("ai_criteria_scores"), None)
    strengths = _parse_json_field(r.get("ai_strengths"), [])
    if not isinstance(strengths, list):
        strengths = []

    status_val = r.get("status") or "Chờ phê duyệt"
    if ai_score_val is not None and ai_score_val < 30:
        status_val = "Không đạt tiêu chuẩn"

    ai_status_val = r.get("ai_status") or r.get("aiStatus") or "Chờ phân tích"

    return {
        "id": r.get("id"),
        "jobId": r.get("job_id"),
        "job_id": r.get("job_id"),
        "employeeId": r.get("employee_id"),
        "employee_id": r.get("employee_id"),
        "fullName": full_name_val,
        "full_name": full_name_val,
        "email": r.get("email") or "",
        "phone": r.get("phone") or "",
        "address": r.get("address") or "Nộp trực tuyến qua Landing Page",
        "skills": skills,
        "experienceYears": exp_val,
        "experience_years": exp_val,
        "appliedPosition": pos_val,
        "applied_position": pos_val,
        "department": dept_val,
        "birthDate": birth_date_str or None,
        "birth_date": birth_date_str or None,
        "status": status_val,
        "aiScore": ai_score_val,
        "ai_score": ai_score_val,
        "aiStatus": ai_status_val,
        "ai_status": ai_status_val,
        "aiMatchedSkills": matched,
        "ai_matched_skills": matched,
        "aiMissingSkills": missing,
        "ai_missing_skills": missing,
        "aiCriteriaScores": criteria_scores,
        "ai_criteria_scores": criteria_scores,
        "aiStrengths": strengths,
        "ai_strengths": strengths,
        "aiExperienceMatch": r.get("ai_experience_match") or "",
        "ai_experience_match": r.get("ai_experience_match") or "",
        "aiEvaluation": r.get("ai_evaluation") or "",
        "ai_evaluation": r.get("ai_evaluation") or "",
        "cvFileName": r.get("cv_file_name") or r.get("cvFileName") or "",
        "cv_file_name": r.get("cv_file_name") or r.get("cvFileName") or "",
        "hasCv": bool(str(r.get("cv_url") or r.get("cvUrl") or "").strip()),
        "has_cv": bool(str(r.get("cv_url") or r.get("cvUrl") or "").strip()),
    }


@router.get("/{candidate_id}/cv")
def get_candidate_cv(
    candidate_id: int,
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Tải/xem tệp CV của ứng viên có kiểm tra quyền (chỉ Admin/HR).
    Không nhận tên file từ client; đọc đường dẫn nội bộ từ DB và kiểm tra nằm trong PRIVATE_CV_DIR.
    """
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT id, cv_url FROM candidates WHERE id = %s LIMIT 1",
                (candidate_id,),
            )
            cand = cursor.fetchone()
    finally:
        conn.close()

    if not cand:
        raise HTTPException(status_code=404, detail="Không tìm thấy ứng viên")

    stored_cv = (cand.get("cv_url") or "").strip()
    if not stored_cv:
        raise HTTPException(status_code=404, detail="Ứng viên chưa có tệp CV")

    resolved_path = resolve_private_cv_path(stored_cv)
    if resolved_path is None or not resolved_path.is_file():
        raise HTTPException(status_code=404, detail="Không tìm thấy tệp CV của ứng viên trên máy chủ")

    try:
        real_ext, media_type = detect_real_cv_mime_and_ext(resolved_path)
    except HTTPException:
        raise HTTPException(status_code=404, detail="Tệp CV không hợp lệ hoặc đã bị hỏng")

    logger.info(
        "CV_ACCESS user_id=%s candidate_id=%s",
        auth_user.get("user_id"),
        candidate_id,
    )
    safe_download_name = f"CV-{candidate_id}{real_ext}"
    return FileResponse(
        path=str(resolved_path),
        media_type=media_type,
        headers={
            "Content-Disposition": f'inline; filename="{safe_download_name}"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )


@router.get("/")
def get_candidates(
    search_name: Optional[str] = Query(None),
    applied_position: Optional[str] = Query(None),
    skill: Optional[str] = Query(None),
    min_exp: Optional[int] = Query(0),
    status: Optional[str] = Query(None),
    hide_rejected: bool = Query(False),
    limit: int = Query(30),
    offset: int = Query(0),
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Lấy danh sách ứng viên từ Database kèm bộ lọc linh hoạt
    """
    conn = get_db()
    if not conn:
        return {"success": True, "data": [], "total": 0}

    try:
        with conn.cursor() as cursor:
            query = "SELECT * FROM candidates WHERE 1=1"
            params = []

            if search_name:
                query += " AND full_name LIKE %s"
                params.append(f"%{search_name}%")
            if applied_position:
                query += " AND applied_position LIKE %s"
                params.append(f"%{applied_position}%")
            if status and status != "Tất cả trạng thái":
                query += " AND status = %s"
                params.append(status)
            if hide_rejected:
                query += " AND status != 'Không đạt tiêu chuẩn'"
            if min_exp and min_exp > 0:
                query += " AND experience_years >= %s"
                params.append(min_exp)

            query += " ORDER BY id DESC"
            cursor.execute(query, params)
            rows = cursor.fetchall() or []

            parsed = [format_candidate_dict(r) for r in rows]

            return {
                "success": True,
                "data": parsed[offset : offset + limit],
                "total": len(parsed),
            }
    finally:
        conn.close()


@router.get("/stats")
def get_recruitment_stats(_user: Dict[str, Any] = Depends(require_admin_or_hr)):
    """
    Tính toán thống kê ứng viên trực tiếp từ Database
    """
    conn = get_db()
    if not conn:
        return {"success": True, "statusStats": [], "skillStats": []}

    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT status, COUNT(*) as count FROM candidates GROUP BY status")
            status_rows = cursor.fetchall() or []

            cursor.execute("SELECT skills FROM candidates WHERE skills IS NOT NULL")
            skill_rows = cursor.fetchall() or []

            skill_counter: Dict[str, int] = {}
            for row in skill_rows:
                s_data = _parse_json_field(row["skills"], [])
                if isinstance(s_data, list):
                    for sk in s_data:
                        normalized = str(sk).strip()
                        if normalized:
                            skill_counter[normalized] = skill_counter.get(normalized, 0) + 1

            sorted_skills = sorted(skill_counter.items(), key=lambda x: x[1], reverse=True)[:8]
            skill_stats = [{"skill": k, "count": v} for k, v in sorted_skills]

            return {
                "success": True,
                "statusStats": status_rows,
                "skillStats": skill_stats,
            }
    finally:
        conn.close()


@router.patch("/{candidate_id}/status")
def update_candidate_status(
    candidate_id: int,
    new_status: str = Query(...),
    start_date: Optional[str] = Query(None),
    probation_salary: Optional[int] = Query(None),
    options: Optional[HireCandidateOptions] = Body(None),
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Cập nhật trạng thái duyệt/từ chối/tuyển dụng của ứng viên (yêu cầu JWT Admin/HR).
    Khi new_status == 'Đã tuyển dụng', ủy quyền toàn bộ cho hire_candidate() trong 1 transaction.
    """
    if new_status not in VALID_CANDIDATE_STATUSES:
        raise HTTPException(status_code=400, detail=f"Trạng thái không hợp lệ: {new_status}")

    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        if new_status == "Đã tuyển dụng":
            _ensure_hire_schema(conn)
            hire_opts: Dict[str, Any] = {
                "start_date": (
                    options.start_date
                    if options is not None and options.start_date is not None
                    else start_date
                ),
                "probation_salary": (
                    options.probation_salary
                    if options is not None and options.probation_salary is not None
                    else probation_salary
                ),
            }
            result = hire_candidate(conn, candidate_id, actor=auth_user, options=hire_opts)
            return {
                "success": True,
                "message": (
                    "Ứng viên này đã được tuyển dụng trước đó."
                    if result.get("already_hired")
                    else "Đã duyệt ứng viên! Ứng viên đã được tạo hồ sơ nhân sự, hợp đồng thử việc và tài khoản đăng nhập."
                ),
                **result,
            }

        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT id, status, employee_id FROM candidates WHERE id = %s",
                (candidate_id,),
            )
            cand = cursor.fetchone()
            if not cand:
                raise HTTPException(status_code=404, detail="Không tìm thấy ứng viên")

            if cand.get("employee_id") is not None or cand.get("status") == "Đã tuyển dụng":
                raise HTTPException(
                    status_code=409,
                    detail="Không thể đổi trạng thái ứng viên đã tuyển dụng thành nhân viên",
                )

            cursor.execute(
                "UPDATE candidates SET status = %s WHERE id = %s",
                (new_status, candidate_id),
            )
            conn.commit()
            return {
                "success": True,
                "message": f"Đã cập nhật trạng thái ứng viên: {new_status}",
            }
    finally:
        conn.close()


@router.delete("/{candidate_id}")
def delete_candidate(
    candidate_id: int,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")
    try:
        with conn.cursor() as cursor:
            cursor.execute("DELETE FROM candidates WHERE id = %s", (candidate_id,))
            conn.commit()
            return {"success": True, "message": "Đã xóa hồ sơ ứng viên"}
    finally:
        conn.close()
