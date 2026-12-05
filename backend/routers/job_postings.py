from fastapi import APIRouter, Depends, HTTPException, status
from typing import List, Optional, Dict, Any
from pydantic import BaseModel, field_validator
from backend.services.auth_deps import require_admin_or_hr
try:
    import pymysql
    import pymysql.cursors
except ImportError:
    try:
        import MySQLdb as pymysql
        import MySQLdb.cursors
    except ImportError:
        pymysql = None
import json
import os
import re

router = APIRouter(prefix="/api/jobs", tags=["Job Postings"])

DB_HOST = os.getenv("DB_HOST", "localhost")
DB_USER = os.getenv("DB_USER", "root")
DB_PASS = os.getenv("DB_PASS", "")
DB_NAME = os.getenv("DB_NAME", "smart_hrm")


def get_db():
    if pymysql is None:
        return None
    try:
        return pymysql.connect(
            host=DB_HOST,
            user=DB_USER,
            password=DB_PASS,
            database=DB_NAME,
            cursorclass=pymysql.cursors.DictCursor
        )
    except Exception:
        return None


def create_slug(title: str, job_id: Optional[int] = None) -> str:
    slug = re.sub(r'[^\w\s-]', '', title.lower()).strip()
    slug = re.sub(r'[-\s]+', '-', slug)
    if job_id:
        slug = f"{slug}-{job_id}"
    return slug


def _parse_json_str_list(raw: Any) -> List[str]:
    if isinstance(raw, list):
        return [str(x).strip() for x in raw if str(x).strip()]
    if isinstance(raw, str) and raw.strip():
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, list):
                return [str(x).strip() for x in parsed if str(x).strip()]
        except Exception:
            pass
    return []


class JobPostingCreate(BaseModel):
    title: str
    department: str
    employment_type: str = "Toàn thời gian"
    location: str = "Đà Nẵng"
    salary_range: str = "15-22 triệu"
    headcount: int = 3
    deadline: Optional[str] = None
    description: Optional[str] = None
    requirements: Optional[str] = None
    benefits: Optional[str] = None
    must_have: List[str]
    nice_to_have: List[str] = []
    min_experience_years: int = 0
    status: str = "Draft"

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: str) -> str:
        cleaned = (v or "").strip()
        if not cleaned:
            raise ValueError("Tiêu đề vị trí tuyển dụng không được để trống")
        return cleaned

    @field_validator("must_have")
    @classmethod
    def validate_must_have(cls, v: List[str]) -> List[str]:
        if not isinstance(v, list):
            raise ValueError("must_have phải là danh sách chuỗi")
        cleaned = []
        for item in v:
            s = str(item).strip() if item is not None else ""
            if not s:
                raise ValueError("Mỗi mục trong yêu cầu bắt buộc (must_have) không được rỗng")
            cleaned.append(s)
        if len(cleaned) < 3:
            raise ValueError("Yêu cầu bắt buộc (must_have) phải có tối thiểu 3 mục")
        if len(cleaned) > 15:
            raise ValueError("Yêu cầu bắt buộc (must_have) tối đa 15 mục")
        return cleaned

    @field_validator("nice_to_have")
    @classmethod
    def validate_nice_to_have(cls, v: Optional[List[str]]) -> List[str]:
        if not v:
            return []
        return [str(item).strip() for item in v if item is not None and str(item).strip()]

    @field_validator("min_experience_years")
    @classmethod
    def validate_min_exp(cls, v: int) -> int:
        if v < 0:
            raise ValueError("Số năm kinh nghiệm liên quan tối thiểu không được âm")
        return v


def format_job_dict(row: Dict[str, Any]) -> Dict[str, Any]:
    if not row:
        return {}
    must_have = _parse_json_str_list(row.get("must_have"))
    nice_to_have = _parse_json_str_list(row.get("nice_to_have"))
    min_exp = int(row.get("min_experience_years") or 0)
    return {
        "id": row.get("id"),
        "slug": row.get("slug") or f"job-{row.get('id')}",
        "title": row.get("title") or "",
        "department": row.get("department") or "Phòng IT",
        "employmentType": row.get("employment_type") or "Toàn thời gian",
        "employment_type": row.get("employment_type") or "Toàn thời gian",
        "location": row.get("location") or "Đà Nẵng",
        "salaryRange": row.get("salary_range") or "Thỏa thuận",
        "salary_range": row.get("salary_range") or "Thỏa thuận",
        "headcount": row.get("headcount") or 1,
        "deadline": str(row.get("deadline")) if row.get("deadline") else "31/12/2026",
        "applicantCount": row.get("applicant_count") or 0,
        "applicant_count": row.get("applicant_count") or 0,
        "hrInCharge": row.get("hr_in_charge") or "HR",
        "hr_in_charge": row.get("hr_in_charge") or "HR",
        "description": row.get("description") or "",
        "requirements": row.get("requirements") or "",
        "benefits": row.get("benefits") or "",
        "mustHave": must_have,
        "must_have": must_have,
        "niceToHave": nice_to_have,
        "nice_to_have": nice_to_have,
        "minExperienceYears": min_exp,
        "min_experience_years": min_exp,
        "status": row.get("status") or "Draft"
    }


@router.get("/")
def get_job_postings():
    """
    Endpoint công khai: chỉ trả danh sách tin tuyển dụng đang mở (status = 'Active').
    """
    conn = get_db()
    if not conn:
        return {"success": True, "data": []}

    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM job_postings WHERE status = 'Active' ORDER BY id DESC")
            rows = cursor.fetchall() or []
            return {"success": True, "data": [format_job_dict(r) for r in rows]}
    finally:
        conn.close()


@router.get("/all")
def get_all_job_postings_admin(_user: Dict[str, Any] = Depends(require_admin_or_hr)):
    """
    Admin/HR: lấy toàn bộ tin tuyển dụng bao gồm cả bản nháp (Draft).
    """
    conn = get_db()
    if not conn:
        return {"success": True, "data": []}

    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM job_postings ORDER BY id DESC")
            rows = cursor.fetchall() or []
            return {"success": True, "data": [format_job_dict(r) for r in rows]}
    finally:
        conn.close()


@router.get("/{slug_or_id}")
def get_job_detail(slug_or_id: str):
    """
    Endpoint công khai: chỉ trả chi tiết tin tuyển dụng có status = 'Active'
    phục vụ hiển thị Landing Page cho ứng viên.
    """
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        with conn.cursor() as cursor:
            if slug_or_id.isdigit():
                cursor.execute(
                    "SELECT * FROM job_postings WHERE id = %s AND status = 'Active'",
                    (int(slug_or_id),)
                )
            else:
                cursor.execute(
                    "SELECT * FROM job_postings WHERE slug = %s AND status = 'Active'",
                    (slug_or_id,)
                )
            job = cursor.fetchone()
            if not job:
                raise HTTPException(
                    status_code=404,
                    detail="Không tìm thấy tin tuyển dụng đang mở"
                )
            return {"success": True, "data": format_job_dict(job)}
    finally:
        conn.close()


@router.post("/", status_code=status.HTTP_201_CREATED)
def create_job_posting(
    job: JobPostingCreate,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Tạo tin tuyển dụng mới (yêu cầu must_have >= 3 mục)
    """
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        with conn.cursor() as cursor:
            slug = create_slug(job.title)
            cursor.execute("""
                INSERT INTO job_postings
                (slug, title, department, employment_type, location, salary_range, headcount,
                 deadline, description, requirements, benefits, must_have, nice_to_have,
                 min_experience_years, status)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """, (
                slug,
                job.title,
                job.department,
                job.employment_type,
                job.location,
                job.salary_range,
                job.headcount,
                job.deadline,
                job.description,
                job.requirements,
                job.benefits,
                json.dumps(job.must_have, ensure_ascii=False),
                json.dumps(job.nice_to_have, ensure_ascii=False),
                job.min_experience_years,
                job.status
            ))
            conn.commit()
            new_id = cursor.lastrowid
            final_slug = f"{slug}-{new_id}"
            cursor.execute("UPDATE job_postings SET slug = %s WHERE id = %s", (final_slug, new_id))
            conn.commit()
            return {"success": True, "id": new_id, "slug": final_slug}
    finally:
        conn.close()


@router.put("/{job_id}")
def update_job_posting(
    job_id: int,
    job: JobPostingCreate,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Cập nhật thông tin tin tuyển dụng
    """
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        with conn.cursor() as cursor:
            cursor.execute("""
                UPDATE job_postings
                SET title = %s, department = %s, employment_type = %s, location = %s,
                    salary_range = %s, headcount = %s, deadline = %s, description = %s,
                    requirements = %s, benefits = %s, must_have = %s, nice_to_have = %s,
                    min_experience_years = %s, status = %s
                WHERE id = %s
            """, (
                job.title,
                job.department,
                job.employment_type,
                job.location,
                job.salary_range,
                job.headcount,
                job.deadline,
                job.description,
                job.requirements,
                job.benefits,
                json.dumps(job.must_have, ensure_ascii=False),
                json.dumps(job.nice_to_have, ensure_ascii=False),
                job.min_experience_years,
                job.status,
                job_id
            ))
            conn.commit()
            return {"success": True, "message": "Cập nhật tin tuyển dụng thành công"}
    finally:
        conn.close()


@router.patch("/{job_id}/toggle-status")
def toggle_job_status(
    job_id: int,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Bật/tắt công tắc trạng thái tuyển dụng (Draft <-> Active)
    """
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT status, title, slug FROM job_postings WHERE id = %s", (job_id,))
            row = cursor.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Không tìm thấy tin tuyển dụng")

            new_status = "Active" if row["status"] == "Draft" else "Draft"
            cursor.execute("UPDATE job_postings SET status = %s WHERE id = %s", (new_status, job_id))
            conn.commit()
            return {"success": True, "new_status": new_status, "slug": row["slug"]}
    finally:
        conn.close()


@router.delete("/{job_id}")
def delete_job_posting(
    job_id: int,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Xóa tin tuyển dụng
    """
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=503, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        with conn.cursor() as cursor:
            cursor.execute("DELETE FROM job_postings WHERE id = %s", (job_id,))
            conn.commit()
            return {"success": True, "message": "Đã xóa tin tuyển dụng thành công"}
    finally:
        conn.close()
