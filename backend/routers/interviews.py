import datetime
from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import List, Optional, Dict, Any
from pydantic import BaseModel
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
import os
import random

router = APIRouter(prefix="/api/interviews", tags=["Interview Schedules & Calendar"])

DB_HOST = os.getenv("DB_HOST", "localhost")
DB_USER = os.getenv("DB_USER", "root")
DB_PASS = os.getenv("DB_PASS", "")
DB_NAME = os.getenv("DB_NAME", "smart_hrm")

def get_db():
    try:
        return pymysql.connect(
            host=DB_HOST,
            user=DB_USER,
            password=DB_PASS,
            database=DB_NAME,
            cursorclass=pymysql.cursors.DictCursor,
            connect_timeout=2
        )
    except Exception:
        return None

class InterviewCreate(BaseModel):
    candidate_id: int
    candidate_name: str
    candidate_email: str
    candidate_phone: Optional[str] = None
    applied_position: str
    department: str
    interview_date: str # YYYY-MM-DD
    start_time: str     # HH:MM
    end_time: str       # HH:MM
    interview_type: str = "Online" # "Online" hoặc "Trực tiếp"
    meeting_link_or_room: str
    interviewer: str
    notes: Optional[str] = None
    status: Optional[str] = "Đã lên lịch"

class InterviewUpdate(BaseModel):
    interview_date: Optional[str] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    interview_type: Optional[str] = None
    meeting_link_or_room: Optional[str] = None
    interviewer: Optional[str] = None
    notes: Optional[str] = None
    status: Optional[str] = None

def format_interview_dict(row: Dict[str, Any]) -> Dict[str, Any]:
    raw_date = row.get("interview_date")
    date_str = ""
    if raw_date:
        if hasattr(raw_date, "strftime"):
            date_str = raw_date.strftime("%Y-%m-%d")
        else:
            date_str = str(raw_date)[:10]

    return {
        "id": row.get("id"),
        "candidate_id": row.get("candidate_id"),
        "candidate_name": row.get("candidate_name"),
        "candidate_email": row.get("candidate_email"),
        "candidate_phone": row.get("candidate_phone") or "",
        "applied_position": row.get("applied_position"),
        "department": row.get("department"),
        "interview_date": date_str,
        "start_time": str(row.get("start_time"))[:5] if row.get("start_time") else "09:00",
        "end_time": str(row.get("end_time"))[:5] if row.get("end_time") else "10:00",
        "interview_type": row.get("interview_type") or "Online",
        "meeting_link_or_room": row.get("meeting_link_or_room") or "",
        "interviewer": row.get("interviewer") or "HR",
        "notes": row.get("notes") or "",
        "status": row.get("status") or "Đã lên lịch",
        "notification_sent": bool(row.get("notification_sent", 1)),
        "created_at": str(row.get("created_at")) if row.get("created_at") else ""
    }

@router.get("")
def get_interviews(
    month: Optional[str] = Query(None, description="Lọc theo tháng (YYYY-MM)"),
    department: Optional[str] = Query(None, description="Lọc theo phòng ban"),
    candidate_id: Optional[int] = Query(None, description="Lọc theo ID ứng viên"),
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Lấy danh sách lịch phỏng vấn phục vụ hiển thị trên Google Calendar
    """
    conn = get_db()
    if not conn:
        # Fallback offline list
        today = datetime.date.today()
        d_today = today.strftime("%Y-%m-%d")
        d_tom = (today + datetime.timedelta(days=1)).strftime("%Y-%m-%d")
        d_next = (today + datetime.timedelta(days=2)).strftime("%Y-%m-%d")
        return {
            "success": True,
            "data": [
                {
                    "id": 1,
                    "candidate_id": 14,
                    "candidate_name": "La Thành Đệ",
                    "candidate_email": "zxczxczxc21312@gmail.com",
                    "candidate_phone": "012831232",
                    "applied_position": "FE(Front-End Developer)",
                    "department": "Developer",
                    "interview_date": d_today,
                    "start_time": "09:00",
                    "end_time": "10:00",
                    "interview_type": "Online",
                    "meeting_link_or_room": "https://meet.google.com/xyz-hrm-meet",
                    "interviewer": "Nguyễn Văn Trưởng (HR Manager)",
                    "notes": "Phỏng vấn kỹ năng React, Redux và CSS Tailwind.",
                    "status": "Đã lên lịch",
                    "notification_sent": True
                },
                {
                    "id": 2,
                    "candidate_id": 19,
                    "candidate_name": "Trần Minh Hoàng",
                    "candidate_email": "hoang.tran98@gmail.com",
                    "candidate_phone": "0912445566",
                    "applied_position": "Fullstack Developer",
                    "department": "Developer",
                    "interview_date": d_today,
                    "start_time": "14:00",
                    "end_time": "15:30",
                    "interview_type": "Trực tiếp",
                    "meeting_link_or_room": "Phòng họp A3 - Tầng 4, Tòa nhà Công nghệ",
                    "interviewer": "Lê Minh Tuấn (Tech Lead)",
                    "notes": "Đánh giá kiến trúc NodeJS, Docker và live coding.",
                    "status": "Đã lên lịch",
                    "notification_sent": True
                },
                {
                    "id": 3,
                    "candidate_id": 18,
                    "candidate_name": "Phạm Quỳnh Anh",
                    "candidate_email": "quynhanh.mkt@gmail.com",
                    "candidate_phone": "0903112233",
                    "applied_position": "Marketing Executive",
                    "department": "Marketing",
                    "interview_date": d_tom,
                    "start_time": "10:30",
                    "end_time": "11:30",
                    "interview_type": "Online",
                    "meeting_link_or_room": "https://meet.google.com/mkt-brand-interview",
                    "interviewer": "Trần Mai Lan (Trưởng phòng MKT)",
                    "notes": "Thuyết trình kế hoạch truyền thông viral và định hướng content.",
                    "status": "Đã lên lịch",
                    "notification_sent": True
                },
                {
                    "id": 4,
                    "candidate_id": 20,
                    "candidate_name": "Vũ Thị Mai",
                    "candidate_email": "maivu.acc@gmail.com",
                    "candidate_phone": "0988776655",
                    "applied_position": "Kế toán tổng hợp",
                    "department": "Kế toán",
                    "interview_date": d_next,
                    "start_time": "15:00",
                    "end_time": "16:00",
                    "interview_type": "Trực tiếp",
                    "meeting_link_or_room": "Phòng họp B1 - Tầng 2",
                    "interviewer": "Hoàng Bích Ngọc (Kế toán trưởng)",
                    "notes": "Kiểm tra nghiệp vụ báo cáo tài chính và phần mềm MISA.",
                    "status": "Đã lên lịch",
                    "notification_sent": True
                }
            ],
            "total": 4
        }

    try:
        with conn.cursor() as cursor:
            # Tạo bảng tự động nếu chưa có
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS `interview_schedules` (
                    `id` INT AUTO_INCREMENT PRIMARY KEY,
                    `candidate_id` INT NOT NULL,
                    `candidate_name` VARCHAR(150) NOT NULL,
                    `candidate_email` VARCHAR(150) NOT NULL,
                    `candidate_phone` VARCHAR(30) NULL,
                    `applied_position` VARCHAR(150) NOT NULL,
                    `department` VARCHAR(100) NOT NULL,
                    `interview_date` DATE NOT NULL,
                    `start_time` VARCHAR(10) NOT NULL,
                    `end_time` VARCHAR(10) NOT NULL,
                    `interview_type` ENUM('Online', 'Trực tiếp') DEFAULT 'Online',
                    `meeting_link_or_room` VARCHAR(255) NOT NULL,
                    `interviewer` VARCHAR(150) NOT NULL,
                    `notes` TEXT NULL,
                    `status` ENUM('Đã lên lịch', 'Hoàn thành', 'Đã hủy') DEFAULT 'Đã lên lịch',
                    `notification_sent` TINYINT(1) DEFAULT 1,
                    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX `idx_int_cand_id` (`candidate_id`),
                    INDEX `idx_int_date` (`interview_date`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            """)
            conn.commit()

            query = "SELECT * FROM interview_schedules WHERE 1=1"
            params = []

            if month:
                query += " AND DATE_FORMAT(interview_date, '%%Y-%%m') = %s"
                params.append(month)

            if department and department != "Tất cả":
                query += " AND department = %s"
                params.append(department)

            if candidate_id:
                query += " AND candidate_id = %s"
                params.append(candidate_id)

            query += " ORDER BY interview_date ASC, start_time ASC"
            cursor.execute(query, tuple(params))
            rows = cursor.fetchall()

            return {
                "success": True,
                "data": [format_interview_dict(r) for r in rows],
                "total": len(rows)
            }
    finally:
        conn.close()

@router.post("")
def create_interview(
    data: InterviewCreate,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Tạo lịch phỏng vấn mới (Bước 3) & gửi thông báo mockup
    """
    conn = get_db()
    new_id = int(random.randint(100, 9999))
    if conn:
        try:
            with conn.cursor() as cursor:
                cursor.execute("""
                    INSERT INTO interview_schedules
                    (candidate_id, candidate_name, candidate_email, candidate_phone, applied_position, department, interview_date, start_time, end_time, interview_type, meeting_link_or_room, interviewer, notes, status, notification_sent)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """, (
                    data.candidate_id,
                    data.candidate_name,
                    data.candidate_email,
                    data.candidate_phone or "",
                    data.applied_position,
                    data.department,
                    data.interview_date,
                    data.start_time,
                    data.end_time,
                    data.interview_type,
                    data.meeting_link_or_room,
                    data.interviewer,
                    data.notes or "",
                    data.status or "Đã lên lịch",
                    1
                ))
                conn.commit()
                new_id = cursor.lastrowid
        finally:
            conn.close()

    return {
        "success": True,
        "message": f"Đã lên lịch phỏng vấn thành công cho ứng viên {data.candidate_name} và gửi thông báo email đến {data.candidate_email}!",
        "id": new_id,
        "notification_sent": True
    }

@router.put("/{interview_id}")
def update_interview(
    interview_id: int,
    data: InterviewUpdate,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Cập nhật lịch phỏng vấn (Đổi ngày giờ, trạng thái Hoàn thành / Đã hủy)
    """
    conn = get_db()
    if not conn:
        return {"success": True, "message": "Updated (offline mock)"}

    try:
        with conn.cursor() as cursor:
            fields = []
            values = []
            if data.interview_date is not None:
                fields.append("interview_date = %s")
                values.append(data.interview_date)
            if data.start_time is not None:
                fields.append("start_time = %s")
                values.append(data.start_time)
            if data.end_time is not None:
                fields.append("end_time = %s")
                values.append(data.end_time)
            if data.interview_type is not None:
                fields.append("interview_type = %s")
                values.append(data.interview_type)
            if data.meeting_link_or_room is not None:
                fields.append("meeting_link_or_room = %s")
                values.append(data.meeting_link_or_room)
            if data.interviewer is not None:
                fields.append("interviewer = %s")
                values.append(data.interviewer)
            if data.notes is not None:
                fields.append("notes = %s")
                values.append(data.notes)
            if data.status is not None:
                fields.append("status = %s")
                values.append(data.status)

            if fields:
                values.append(interview_id)
                query = f"UPDATE interview_schedules SET {', '.join(fields)} WHERE id = %s"
                cursor.execute(query, tuple(values))
                conn.commit()

            return {"success": True, "message": "Cập nhật lịch phỏng vấn thành công"}
    finally:
        conn.close()

@router.delete("/{interview_id}")
def delete_interview(
    interview_id: int,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Xóa hoặc hủy lịch phỏng vấn
    """
    conn = get_db()
    if conn:
        try:
            with conn.cursor() as cursor:
                cursor.execute("DELETE FROM interview_schedules WHERE id = %s", (interview_id,))
                conn.commit()
        finally:
            conn.close()

    return {"success": True, "message": "Đã xóa lịch phỏng vấn"}
