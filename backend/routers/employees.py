from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import List, Optional, Dict, Any
from pydantic import BaseModel
from datetime import date
from backend.services.auth_deps import require_admin_only, require_admin_or_hr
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
import json
import logging
import random

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/employees", tags=["Employees"])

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

# Dữ liệu 27 nhân sự mẫu chuẩn
SEED_EMPLOYEES = [
    {
        "id": 1, "employee_code": "68a8", "full_name": "Bùi Hải Trọng",
        "avatar": "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=100&h=100&fit=crop&crop=faces",
        "personal_email": "trong@gmail.com", "company_email": "trong.bui@hrm.vn", "phone": "01837682878",
        "address": "quận 12, TP.HCM", "department": "Developer", "position": "Nhân Viên FE",
        "gender": "Nam", "birth_date": "2000-11-11", "hire_date": "2025-08-12",
        "skills": ["html", "css", "react"], "experience_years": 2, "salary": 10000000.0,
        "work_schedule": "Thứ 2-6: 8:00-17:00", "status": "Đang làm việc"
    },
    {
        "id": 2, "employee_code": "68a5", "full_name": "Ngô Quốc Khiêm",
        "avatar": "https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?w=100&h=100&fit=crop&crop=faces",
        "personal_email": "zxcz76zx7@gmail.com", "company_email": "khiem.ngo@hrm.vn", "phone": "08123812",
        "address": "Bình Thạnh, TP.HCM", "department": "Developer", "position": "Nhân Viên Full-Stack",
        "gender": "Nam", "birth_date": "2000-12-31", "hire_date": "2025-04-08",
        "skills": ["html", "css", "node.js"], "experience_years": 8, "salary": 10000000.0,
        "work_schedule": "Thứ 2-6: 8:00-17:00", "status": "Đang làm việc"
    },
    {
        "id": 3, "employee_code": "68f1", "full_name": "Ngô Thanh Phát",
        "avatar": None, "personal_email": "zxcz123123@gmail.com", "company_email": "phat.ngo@hrm.vn",
        "phone": "01230123123", "address": "Quận 1, TP.HCM", "department": "Developer",
        "position": "Nhân Viên BA", "gender": "Nam", "birth_date": "2000-03-21",
        "hire_date": "2024-03-12", "skills": ["html", "css", "js", "sql"], "experience_years": 4,
        "salary": 14000000.0, "work_schedule": "Thứ 2-6: 8:00-17:00", "status": "Đang làm việc"
    },
    {
        "id": 4, "employee_code": "68f1-3", "full_name": "Tôi là Ai Nè",
        "avatar": None, "personal_email": "zxic817239@gmail.com", "company_email": "ai.toi@hrm.vn",
        "phone": "081273192", "address": "Quận 3, TP.HCM", "department": "Developer",
        "position": "Nhân Viên AI", "gender": "Nam", "birth_date": "1999-12-31",
        "hire_date": "2024-12-31", "skills": ["AI", "CNN", "LLM", "python"], "experience_years": 4,
        "salary": 18000000.0, "work_schedule": "Thứ 2-6: 8:00-17:00", "status": "Đang làm việc"
    },
    {
        "id": 5, "employee_code": "68d1", "full_name": "Lê Minh Quân",
        "avatar": "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100&h=100&fit=crop&crop=faces",
        "personal_email": "quan.le@gmail.com", "company_email": "quan.le@hrm.vn", "phone": "0938112233",
        "address": "Thủ Đức, TP.HCM", "department": "Developer", "position": "Backend Golang",
        "gender": "Nam", "birth_date": "1998-05-14", "hire_date": "2023-01-10",
        "skills": ["golang", "docker", "k8s"], "experience_years": 5, "salary": 22000000.0,
        "work_schedule": "Thứ 2-6: 8:00-17:00", "status": "Đang làm việc"
    },
    {
        "id": 6, "employee_code": "68d2", "full_name": "Trần Đức Nam",
        "avatar": None, "personal_email": "nam.tran@gmail.com", "company_email": "nam.tran@hrm.vn",
        "phone": "0912334455", "address": "Gò Vấp, TP.HCM", "department": "Developer",
        "position": "Frontend VueJS", "gender": "Nam", "birth_date": "2001-08-20",
        "hire_date": "2024-06-01", "skills": ["vuejs", "tailwind", "ts"], "experience_years": 1,
        "salary": 9500000.0, "work_schedule": "Thứ 2-6: 8:00-17:00", "status": "Thử việc"
    },
    {
        "id": 7, "employee_code": "68a6", "full_name": "Ngô Minh Nhựt",
        "avatar": "https://images.unsplash.com/photo-1527980965255-d3b416303d12?w=100&h=100&fit=crop&crop=faces",
        "personal_email": "ciuyciux312321@gmail.com", "company_email": "nhut.ngo@hrm.vn", "phone": "0532434434",
        "address": "Quận 7, TP.HCM", "department": "Design", "position": "Nhân viên UI/UX",
        "gender": "Nam", "birth_date": "2000-08-21", "hire_date": "2025-12-31",
        "skills": ["thiết kế", "canva", "figma"], "experience_years": 2, "salary": 6000000.0,
        "work_schedule": "Thứ 2-6: 8:00-17:00", "status": "Thử việc"
    },
    {
        "id": 8, "employee_code": "68g1", "full_name": "Nguyễn Thị Mai",
        "avatar": "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&h=100&fit=crop&crop=faces",
        "personal_email": "mai.nguyen@gmail.com", "company_email": "mai.nguyen@hrm.vn", "phone": "0987654321",
        "address": "Quận 10, TP.HCM", "department": "Design", "position": "Lead Designer",
        "gender": "Nữ", "birth_date": "1996-04-12", "hire_date": "2022-03-15",
        "skills": ["figma", "photoshop", "illustrator"], "experience_years": 6, "salary": 20000000.0,
        "work_schedule": "Thứ 2-6: 8:00-17:00", "status": "Đang làm việc"
    },
    {
        "id": 9, "employee_code": "68g2", "full_name": "Phan Thanh Hà",
        "avatar": None, "personal_email": "ha.phan@gmail.com", "company_email": "ha.phan@hrm.vn",
        "phone": "0909123456", "address": "Phú Nhuận, TP.HCM", "department": "Design",
        "position": "Graphic Designer", "gender": "Nữ", "birth_date": "2001-10-09",
        "hire_date": "2024-02-15", "skills": ["canva", "premiere", "after effect"], "experience_years": 2,
        "salary": 11000000.0, "work_schedule": "Thứ 2-6: 8:00-17:00", "status": "Đang làm việc"
    },
    {
        "id": 10, "employee_code": "68ee-3", "full_name": "Lê Thị Lu",
        "avatar": None, "personal_email": "zxccasld57@gmail.com", "company_email": "lu.le@hrm.vn",
        "phone": "02937239", "address": "Tân Phú, TP.HCM", "department": "Marketing",
        "position": "Nhân Viên SEO", "gender": "Nữ", "birth_date": "2000-12-31",
        "hire_date": "2025-10-14", "skills": ["marketing", "seo", "content"], "experience_years": 3,
        "salary": 12000000.0, "work_schedule": "Thứ 2-6: 8:00-17:00", "status": "Nghỉ phép"
    },
    {
        "id": 11, "employee_code": "68ef", "full_name": "Nguyễn Văn A",
        "avatar": None, "personal_email": "cccd@example.com", "company_email": "a.nguyen@hrm.vn",
        "phone": "0901999888", "address": "TP HCM", "department": "Marketing",
        "position": "Nhân Viên Content", "gender": "Nam", "birth_date": "1990-01-01",
        "hire_date": "2025-10-15", "skills": ["copywriting", "social media"], "experience_years": 0,
        "salary": 8000000.0, "work_schedule": "Thứ 2-6: 8:00-17:00", "status": "Đang làm việc"
    },
    {
        "id": 12, "employee_code": "68m1", "full_name": "Trần Thị Bích Ngọc",
        "avatar": "https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=100&h=100&fit=crop&crop=faces",
        "personal_email": "ngoc.tran@gmail.com", "company_email": "ngoc.tran@hrm.vn", "phone": "0944556677",
        "address": "Quận 4, TP.HCM", "department": "Marketing", "position": "Trưởng phòng Marketing",
        "gender": "Nữ", "birth_date": "1993-07-25", "hire_date": "2021-05-01",
        "skills": ["digital marketing", "branding"], "experience_years": 7, "salary": 25000000.0,
        "work_schedule": "Thứ 2-6: 8:00-17:00", "status": "Đang làm việc"
    },
    {
        "id": 13, "employee_code": "68b3", "full_name": "Robot Tuyển Dụng",
        "avatar": "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&h=100&fit=crop&crop=faces",
        "personal_email": "robottuyendung@gmail.com", "company_email": "tuyendung@hrm.vn", "phone": "056546456",
        "address": "Quận 1, TP.HCM", "department": "HR", "position": "HR Phòng DEV",
        "gender": "Nam", "birth_date": "2001-12-31", "hire_date": "2022-02-03",
        "skills": ["tuyển dụng", "headhunt", "interview"], "experience_years": 3, "salary": 11000000.0,
        "work_schedule": "Thứ 2-6: 8:00-15:00", "status": "Đang làm việc"
    },
    {
        "id": 14, "employee_code": "68h1", "full_name": "Hoàng Kim Chi",
        "avatar": "https://images.unsplash.com/photo-1517841905240-472988babdf9?w=100&h=100&fit=crop&crop=faces",
        "personal_email": "chi.hoang@gmail.com", "company_email": "chi.hoang@hrm.vn", "phone": "0918273645",
        "address": "Bình Thạnh, TP.HCM", "department": "HR", "position": "Chuyên viên C&B",
        "gender": "Nữ", "birth_date": "1997-09-18", "hire_date": "2023-04-10",
        "skills": ["luật lao động", "bảo hiểm", "chấm công"], "experience_years": 4, "salary": 13500000.0,
        "work_schedule": "Thứ 2-6: 8:00-17:00", "status": "Đang làm việc"
    },
    {
        "id": 15, "employee_code": "68a9", "full_name": "robot Quản Lý",
        "avatar": "https://images.unsplash.com/photo-1580489944761-15a19d654956?w=100&h=100&fit=crop&crop=faces",
        "personal_email": "2200002769@nttu.edu.vn", "company_email": "quanly@hrm.vn", "phone": "0941656050",
        "address": "Quận 5, TP.HCM", "department": "Quản Lý Bộ phận", "position": "Quản lý bộ phận Marketing",
        "gender": "Nam", "birth_date": "2000-12-31", "hire_date": "2025-02-01",
        "skills": ["tư duy hệ thống", "tính toán", "word"], "experience_years": 6, "salary": 11000000.0,
        "work_schedule": "Thứ 2-7: 8h30-17:00", "status": "Đang làm việc"
    },
    {
        "id": 16, "employee_code": "68f1-2", "full_name": "Doctor",
        "avatar": None, "personal_email": "zcxztzxzcx312312321@gmail.com", "company_email": "doctor@hrm.vn",
        "phone": "0128312321", "address": "Quận 8, TP.HCM", "department": "Quản Lý Bộ phận",
        "position": "Quản lý bộ phận DEV", "gender": "Nam", "birth_date": "1992-12-31",
        "hire_date": "2022-12-31", "skills": ["quản lý", "manager", "agile", "scrum"], "experience_years": 8,
        "salary": 28000000.0, "work_schedule": "Thứ 2-6: 8:00-17:00", "status": "Đang làm việc"
    },
    {
        "id": 17, "employee_code": "68k1", "full_name": "Trần Thị Thanh Tâm",
        "avatar": "https://images.unsplash.com/photo-1567532939604-b6b5b0db2604?w=100&h=100&fit=crop&crop=faces",
        "personal_email": "tam.tran@gmail.com", "company_email": "tam.tran@hrm.vn", "phone": "0903124578",
        "address": "Quận 3, TP.HCM", "department": "Kế toán", "position": "Kế toán trưởng",
        "gender": "Nữ", "birth_date": "1989-11-03", "hire_date": "2020-01-15",
        "skills": ["thuế", "báo cáo tài chính", "misa"], "experience_years": 10, "salary": 26000000.0,
        "work_schedule": "Thứ 2-6: 8:00-17:00", "status": "Đang làm việc"
    },
    {
        "id": 18, "employee_code": "68k2", "full_name": "Phạm Minh Thư",
        "avatar": None, "personal_email": "thu.pham@gmail.com", "company_email": "thu.pham@hrm.vn",
        "phone": "0912445566", "address": "Quận 6, TP.HCM", "department": "Kế toán",
        "position": "Kế toán nội bộ", "gender": "Nữ", "birth_date": "2001-03-30",
        "hire_date": "2024-07-01", "skills": ["excel", "hóa đơn", "thu chi"], "experience_years": 1,
        "salary": 8500000.0, "work_schedule": "Thứ 2-6: 8:00-17:00", "status": "Đang làm việc"
    },
    {
        "id": 19, "employee_code": "68c1", "full_name": "Amiya",
        "avatar": "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100&h=100&fit=crop&crop=faces",
        "personal_email": "amiya.ceo@hrm.vn", "company_email": "ceo@hrm.vn", "phone": "0988889999",
        "address": "Landmark 81, TP.HCM", "department": "CEO", "position": "Tổng Điều Hành (CEO)",
        "gender": "Nữ", "birth_date": "1990-10-10", "hire_date": "2018-01-01",
        "skills": ["lãnh đạo", "chiến lược", "quản trị"], "experience_years": 12, "salary": 60000000.0,
        "work_schedule": "Thứ 2-7: 8:00-18:00", "status": "Đang làm việc"
    },
    {
        "id": 20, "employee_code": "68ee-2", "full_name": "Thành Danh",
        "avatar": None, "personal_email": "zczx12312@gmail.com", "company_email": "danh.thanh@hrm.vn",
        "phone": "0129831892", "address": "Quận 2, TP.HCM", "department": "Tổng Giám đốc",
        "position": "Bộ phận lãnh đạo", "gender": "Nam", "birth_date": "1992-12-31",
        "hire_date": "2015-12-31", "skills": ["cầm đầu", "quản trị"], "experience_years": 5,
        "salary": 10000000.0, "work_schedule": "Thứ 2-7: 8h00-17h00", "status": "Đã nghỉ việc"
    },
    {
        "id": 21, "employee_code": "68ee", "full_name": "Thành đôn",
        "avatar": "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100&h=100&fit=crop&crop=faces",
        "personal_email": "znzxc123@gmail.com", "company_email": "thanhdon@hrm.vn", "phone": "012392322",
        "address": "Quận 1, TP.HCM", "department": "KOC/KOL", "position": "Nhân viên Livestream",
        "gender": "Nữ", "birth_date": "2000-12-31", "hire_date": "2022-12-31",
        "skills": ["thuyết trình", "livestream", "tiktok"], "experience_years": 2, "salary": 11000000.0,
        "work_schedule": "Thứ 2-6: 8h00-17h00", "status": "Thử việc"
    },
    {
        "id": 22, "employee_code": "68kol1", "full_name": "Võ Hà Linh",
        "avatar": "https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=100&h=100&fit=crop&crop=faces",
        "personal_email": "halinh.vo@gmail.com", "company_email": "halinh@hrm.vn", "phone": "0933778899",
        "address": "Hà Nội", "department": "KOC/KOL", "position": "KOL Reviewer",
        "gender": "Nữ", "birth_date": "1992-06-22", "hire_date": "2023-08-01",
        "skills": ["review", "truyền thông", "video"], "experience_years": 6, "salary": 35000000.0,
        "work_schedule": "Thoả thuận", "status": "Đang làm việc"
    },
    {
        "id": 23, "employee_code": "68tech1", "full_name": "Đỗ Minh Khang (Tech)",
        "avatar": "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=100&h=100&fit=crop&crop=faces",
        "personal_email": "khang.tech@hrm.vn", "company_email": "khang.tech@hrm.vn", "phone": "0907045787",
        "address": "Bình Thạnh, TP.HCM", "department": "Kỹ thuật", "position": "Kỹ sư hạ tầng IT",
        "gender": "Nam", "birth_date": "1995-02-17", "hire_date": "2022-11-01",
        "skills": ["network", "cisco", "server", "linux"], "experience_years": 6, "salary": 17000000.0,
        "work_schedule": "Thứ 2-6: 8:00-17:00", "status": "Đang làm việc"
    },
    {
        "id": 24, "employee_code": "68tech2", "full_name": "Nguyễn Tuấn Kiệt",
        "avatar": None, "personal_email": "kiet.nguyen@gmail.com", "company_email": "kiet.nguyen@hrm.vn",
        "phone": "0919334455", "address": "Gò Vấp, TP.HCM", "department": "Kỹ thuật",
        "position": "Kỹ thuật viên phần cứng", "gender": "Nam", "birth_date": "2000-09-12",
        "hire_date": "2024-04-15", "skills": ["sửa chữa", "pc", "helpdesk"], "experience_years": 2,
        "salary": 9000000.0, "work_schedule": "Thứ 2-6: 8:00-17:00", "status": "Đang làm việc"
    },
    {
        "id": 25, "employee_code": "68biz1", "full_name": "Phạm Nhật Vượng (Sales)",
        "avatar": "https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?w=100&h=100&fit=crop&crop=faces",
        "personal_email": "vuong.biz@hrm.vn", "company_email": "biz@hrm.vn", "phone": "0908111222",
        "address": "Quận 1, TP.HCM", "department": "Kinh doanh", "position": "Trưởng phòng Kinh doanh",
        "gender": "Nam", "birth_date": "1988-08-08", "hire_date": "2019-09-01",
        "skills": ["đàm phán", "bán hàng", "b2b"], "experience_years": 10, "salary": 32000000.0,
        "work_schedule": "Thứ 2-6: 8:00-17:00", "status": "Đang làm việc"
    },
    {
        "id": 26, "employee_code": "68sale1", "full_name": "Nguyễn Quang Hải",
        "avatar": "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=100&h=100&fit=crop&crop=faces",
        "personal_email": "hai.quang@gmail.com", "company_email": "hai.sale@hrm.vn", "phone": "0977889900",
        "address": "Bình Dương", "department": "Sale", "position": "Chuyên viên tư vấn",
        "gender": "Nam", "birth_date": "1997-04-12", "hire_date": "2023-10-01",
        "skills": ["tele-sales", "chăm sóc khách hàng"], "experience_years": 3, "salary": 10500000.0,
        "work_schedule": "Thứ 2-6: 8:00-17:00", "status": "Đang làm việc"
    },
    {
        "id": 27, "employee_code": "68ns1", "full_name": "Hoàng Thị Loan",
        "avatar": "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=100&h=100&fit=crop&crop=faces",
        "personal_email": "loan.hoang@hrm.vn", "company_email": "loan.ns@hrm.vn", "phone": "0981223344",
        "address": "Quận 3, TP.HCM", "department": "Nhân sự", "position": "Chuyên viên quan hệ lao động",
        "gender": "Nữ", "birth_date": "1996-01-20", "hire_date": "2023-03-01",
        "skills": ["văn hóa doanh nghiệp", "gắn kết nhân viên"], "experience_years": 4, "salary": 12500000.0,
        "work_schedule": "Thứ 2-6: 8:00-17:00", "status": "Đang làm việc"
    }
]

def format_employee_dict(r: Dict[str, Any]) -> Dict[str, Any]:
    skills = r.get("skills")
    if isinstance(skills, str):
        try:
            skills = json.loads(skills)
        except Exception:
            skills = []
    elif not isinstance(skills, list):
        skills = []

    bdate = r.get("birth_date")
    birth_date_str = ""
    if bdate:
        if hasattr(bdate, "strftime"):
            birth_date_str = bdate.strftime("%Y-%m-%d")
        else:
            birth_date_str = str(bdate)[:10]

    hdate = r.get("hire_date")
    hire_date_str = ""
    if hdate:
        if hasattr(hdate, "strftime"):
            hire_date_str = hdate.strftime("%Y-%m-%d")
        else:
            hire_date_str = str(hdate)[:10]

    return {
        "id": r.get("id"),
        "employeeCode": r.get("employee_code") or r.get("employeeCode") or "",
        "fullName": r.get("full_name") or r.get("fullName") or "",
        "avatar": r.get("avatar"),
        "personalEmail": r.get("personal_email") or r.get("personalEmail") or "",
        "companyEmail": r.get("company_email") or r.get("companyEmail") or "",
        "phone": r.get("phone") or "",
        "address": r.get("address") or "",
        "department": r.get("department") or "",
        "position": r.get("position") or "",
        "gender": r.get("gender") or "Nam",
        "birthDate": birth_date_str,
        "hireDate": hire_date_str,
        "skills": skills,
        "experienceYears": int(r.get("experience_years") or r.get("experienceYears") or 0),
        "salary": float(r.get("salary") or 0),
        "workSchedule": r.get("work_schedule") or r.get("workSchedule") or "Thứ 2-6: 8:00-17:00",
        "status": r.get("status") or "Đang làm việc"
    }

def ensure_employees_table_and_seed(conn):
    """
    Tự động kiểm tra bảng employees và nạp dữ liệu mẫu nếu bảng đang trống
    """
    try:
        with conn.cursor() as cursor:
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS `employees` (
                    `id` INT AUTO_INCREMENT PRIMARY KEY,
                    `employee_code` VARCHAR(50) NOT NULL UNIQUE,
                    `full_name` VARCHAR(150) NOT NULL,
                    `avatar` VARCHAR(255) NULL,
                    `personal_email` VARCHAR(150) NULL,
                    `company_email` VARCHAR(150) NULL,
                    `phone` VARCHAR(30) NULL,
                    `address` VARCHAR(255) NULL,
                    `department` VARCHAR(100) NOT NULL,
                    `position` VARCHAR(100) NOT NULL,
                    `gender` ENUM('Nam', 'Nữ', 'Khác') DEFAULT 'Nam',
                    `birth_date` DATE NULL,
                    `hire_date` DATE NULL,
                    `skills` JSON NULL,
                    `experience_years` INT DEFAULT 0,
                    `salary` DECIMAL(15, 2) NULL,
                    `work_schedule` VARCHAR(100) NULL,
                    `status` ENUM('Đang làm việc', 'Thử việc', 'Đã nghỉ việc', 'Nghỉ phép') DEFAULT 'Đang làm việc',
                    `cccd_number` VARCHAR(30) NULL,
                    `ai_extracted` TINYINT(1) DEFAULT 0,
                    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX `idx_emp_code` (`employee_code`),
                    INDEX `idx_dept` (`department`),
                    INDEX `idx_status` (`status`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            """)
            conn.commit()

            cursor.execute("SELECT COUNT(*) as cnt FROM `employees`")
            res = cursor.fetchone()
            if not res or res.get("cnt", 0) == 0:
                # Seed dữ liệu
                for emp in SEED_EMPLOYEES:
                    cursor.execute("""
                        INSERT INTO `employees`
                        (`id`, `employee_code`, `full_name`, `avatar`, `personal_email`, `company_email`, `phone`, `address`, `department`, `position`, `gender`, `birth_date`, `hire_date`, `skills`, `experience_years`, `salary`, `work_schedule`, `status`)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                        ON DUPLICATE KEY UPDATE `full_name`=VALUES(`full_name`)
                    """, (
                        emp["id"], emp["employee_code"], emp["full_name"], emp["avatar"],
                        emp["personal_email"], emp["company_email"], emp["phone"], emp["address"],
                        emp["department"], emp["position"], emp["gender"], emp["birth_date"],
                        emp["hire_date"], json.dumps(emp["skills"], ensure_ascii=False),
                        emp["experience_years"], emp["salary"], emp["work_schedule"], emp["status"]
                    ))
                conn.commit()
    except Exception as e:
        print(f"[Employees Seed Error]: {e}")

class EmployeeCreateSchema(BaseModel):
    employee_code: Optional[str] = None
    full_name: str
    avatar: Optional[str] = None
    personal_email: Optional[str] = None
    company_email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    department: str
    position: str
    gender: str = "Nam"
    birth_date: Optional[str] = None
    hire_date: Optional[str] = None
    skills: List[str] = []
    experience_years: int = 0
    salary: Optional[float] = 10000000.0
    work_schedule: Optional[str] = "Thứ 2-6: 8:00-17:00"
    status: str = "Đang làm việc"

class EmployeeUpdateSchema(BaseModel):
    full_name: Optional[str] = None
    avatar: Optional[str] = None
    personal_email: Optional[str] = None
    company_email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    department: Optional[str] = None
    position: Optional[str] = None
    gender: Optional[str] = None
    birth_date: Optional[str] = None
    hire_date: Optional[str] = None
    skills: Optional[List[str]] = None
    experience_years: Optional[int] = None
    salary: Optional[float] = None
    work_schedule: Optional[str] = None
    status: Optional[str] = None

@router.get("")
def get_employees(
    search: Optional[str] = Query(None, description="Tìm kiếm họ tên, mã NV, email"),
    department: Optional[str] = Query(None, description="Lọc theo phòng ban"),
    position: Optional[str] = Query(None, description="Lọc theo vị trí"),
    status: Optional[str] = Query(None, description="Lọc theo trạng thái làm việc"),
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    API lấy danh sách nhân viên thực tế từ Database MySQL (XAMPP).
    Tự động khởi tạo và nạp dữ liệu chuẩn 13 phòng ban nếu bảng trống.
    """
    conn = get_db()
    # Chuẩn hóa tham số query khi gọi trực tiếp
    search_val = search if isinstance(search, str) else None
    dept_val = department if isinstance(department, str) else None
    pos_val = position if isinstance(position, str) else None
    stat_val = status if isinstance(status, str) else None

    if not conn:
        # Fallback offline
        data = [format_employee_dict(e) for e in SEED_EMPLOYEES]
        if search_val:
            q = search_val.lower()
            data = [e for e in data if q in e["fullName"].lower() or q in e["employeeCode"].lower() or q in e["personalEmail"].lower()]
        if dept_val and dept_val != "Tất cả":
            data = [e for e in data if e["department"].lower() == dept_val.lower()]
        if stat_val and stat_val != "Tất cả":
            data = [e for e in data if e["status"] == stat_val]
        return {
            "success": True,
            "message": "Lấy danh sách nhân sự thành công (fallback)",
            "data": data,
            "total": len(data)
        }

    try:
        ensure_employees_table_and_seed(conn)
        with conn.cursor() as cursor:
            query = "SELECT * FROM employees WHERE 1=1"
            params = []

            if search_val:
                query += " AND (full_name LIKE %s OR employee_code LIKE %s OR personal_email LIKE %s OR phone LIKE %s)"
                pattern = f"%{search_val}%"
                params.extend([pattern, pattern, pattern, pattern])

            if dept_val and dept_val != "Tất cả":
                query += " AND department = %s"
                params.append(dept_val)

            if pos_val:
                query += " AND position LIKE %s"
                params.append(f"%{pos_val}%")

            if stat_val and stat_val != "Tất cả":
                query += " AND status = %s"
                params.append(stat_val)

            query += " ORDER BY id ASC"
            cursor.execute(query, tuple(params))
            rows = cursor.fetchall() or []

            formatted = [format_employee_dict(r) for r in rows]
            return {
                "success": True,
                "message": "Lấy danh sách nhân sự từ Database thành công",
                "data": formatted,
                "total": len(formatted)
            }
    finally:
        conn.close()

@router.post("", status_code=status.HTTP_201_CREATED)
def create_employee(
    emp: EmployeeCreateSchema,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Thêm mới nhân sự vào Database MySQL
    """
    conn = get_db()
    code = emp.employee_code or f"68{random.randint(10, 99)}"
    new_id = random.randint(100, 9999)

    if conn:
        try:
            with conn.cursor() as cursor:
                cursor.execute("""
                    INSERT INTO employees
                    (employee_code, full_name, avatar, personal_email, company_email, phone, address, department, position, gender, birth_date, hire_date, skills, experience_years, salary, work_schedule, status)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """, (
                    code, emp.full_name, emp.avatar, emp.personal_email, emp.company_email,
                    emp.phone, emp.address, emp.department, emp.position, emp.gender,
                    emp.birth_date or None, emp.hire_date or None,
                    json.dumps(emp.skills, ensure_ascii=False), emp.experience_years,
                    emp.salary, emp.work_schedule, emp.status
                ))
                conn.commit()
                new_id = cursor.lastrowid
        finally:
            conn.close()

    created_emp = emp.dict()
    created_emp["id"] = new_id
    created_emp["employeeCode"] = code
    created_emp["fullName"] = emp.full_name
    return {
        "success": True,
        "message": f"Thêm nhân sự {emp.full_name} vào Database thành công",
        "data": created_emp
    }

def _sync_insurance_on_status_change(
    cursor,
    employee_id: int,
    old_status: str,
    new_status: str,
    actor_user: Dict[str, Any],
) -> bool:
    """
    Khi nhân viên chuyển từ 'Thử việc' -> 'Đang làm việc' mà salary_profiles.has_insurance = 0,
    tự động bật has_insurance = 1 trong cùng transaction và ghi log. Không tự đổi ngược.
    """
    if str(old_status or "").strip() != "Thử việc" or str(new_status or "").strip() != "Đang làm việc":
        return False

    cursor.execute(
        "SELECT `has_insurance` FROM `salary_profiles` WHERE `employee_id` = %s LIMIT 1",
        (int(employee_id),),
    )
    prof = cursor.fetchone()
    if not prof or int(prof.get("has_insurance") or 0) != 0:
        return False

    cursor.execute(
        "UPDATE `salary_profiles` SET `has_insurance` = 1 WHERE `employee_id` = %s",
        (int(employee_id),),
    )
    logger.info(
        "[INSURANCE_AUTO_ENABLED] actor_user_id=%s actor=%s employee_id=%s transition=Thử việc->Đang làm việc",
        actor_user.get("user_id"),
        actor_user.get("username"),
        employee_id,
    )
    return True


@router.put("/{employee_id}")
def update_employee(
    employee_id: int,
    emp: EmployeeUpdateSchema,
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Cập nhật thông tin nhân sự trong Database MySQL
    """
    insurance_enabled = False
    salary_profile_synced: Optional[bool] = None
    salary_profile_note: Optional[str] = None

    clean_salary_int: Optional[int] = None
    if emp.salary is not None:
        if emp.salary < 0 or float(emp.salary) != int(emp.salary):
            raise HTTPException(
                status_code=422,
                detail="Lương cơ bản phải là số nguyên không âm (VND).",
            )
        clean_salary_int = int(emp.salary)

    conn = get_db()
    if conn:
        try:
            if hasattr(conn, "autocommit"):
                conn.autocommit(False)
            with conn.cursor() as cursor:
                cursor.execute("SELECT `status` FROM `employees` WHERE `id` = %s LIMIT 1", (employee_id,))
                cur_row = cursor.fetchone()
                old_status = str(cur_row.get("status") or "") if cur_row else ""

                fields = []
                values = []
                if emp.full_name is not None:
                    fields.append("full_name = %s")
                    values.append(emp.full_name)
                if emp.avatar is not None:
                    fields.append("avatar = %s")
                    values.append(emp.avatar)
                if emp.personal_email is not None:
                    fields.append("personal_email = %s")
                    values.append(emp.personal_email)
                if emp.company_email is not None:
                    fields.append("company_email = %s")
                    values.append(emp.company_email)
                if emp.phone is not None:
                    fields.append("phone = %s")
                    values.append(emp.phone)
                if emp.address is not None:
                    fields.append("address = %s")
                    values.append(emp.address)
                if emp.department is not None:
                    fields.append("department = %s")
                    values.append(emp.department)
                if emp.position is not None:
                    fields.append("position = %s")
                    values.append(emp.position)
                if emp.gender is not None:
                    fields.append("gender = %s")
                    values.append(emp.gender)
                if emp.birth_date is not None:
                    fields.append("birth_date = %s")
                    values.append(emp.birth_date or None)
                if emp.hire_date is not None:
                    fields.append("hire_date = %s")
                    values.append(emp.hire_date or None)
                if emp.skills is not None:
                    fields.append("skills = %s")
                    values.append(json.dumps(emp.skills, ensure_ascii=False))
                if emp.experience_years is not None:
                    fields.append("experience_years = %s")
                    values.append(emp.experience_years)
                if emp.salary is not None:
                    fields.append("salary = %s")
                    values.append(clean_salary_int)
                if emp.work_schedule is not None:
                    fields.append("work_schedule = %s")
                    values.append(emp.work_schedule)
                if emp.status is not None:
                    fields.append("status = %s")
                    values.append(emp.status)

                if fields:
                    values.append(employee_id)
                    query = f"UPDATE employees SET {', '.join(fields)} WHERE id = %s"
                    cursor.execute(query, tuple(values))

                if emp.status is not None:
                    insurance_enabled = _sync_insurance_on_status_change(
                        cursor, employee_id, old_status, emp.status, auth_user
                    )

                if clean_salary_int is not None:
                    cursor.execute(
                        "SELECT `employee_id` FROM `salary_profiles` WHERE `employee_id` = %s LIMIT 1",
                        (employee_id,),
                    )
                    sp_row = cursor.fetchone()
                    if sp_row:
                        cursor.execute(
                            "UPDATE `salary_profiles` SET `base_salary` = %s WHERE `employee_id` = %s",
                            (clean_salary_int, employee_id),
                        )
                        salary_profile_synced = True
                        logger.info(
                            "[SALARY_PROFILE_SYNCED] actor_user_id=%s actor=%s employee_id=%s base_salary=%s",
                            auth_user.get("user_id"),
                            auth_user.get("username"),
                            employee_id,
                            clean_salary_int,
                        )
                    else:
                        salary_profile_synced = False
                        salary_profile_note = "Nhân viên chưa có hồ sơ lương, chưa đồng bộ sang salary_profiles"
                conn.commit()
        except HTTPException:
            conn.rollback()
            raise
        except Exception as exc:
            conn.rollback()
            raise HTTPException(status_code=500, detail=f"Lỗi cập nhật nhân sự: {str(exc)}") from exc
        finally:
            conn.close()

    msg = f"Cập nhật thông tin nhân viên #{employee_id} thành công"
    if insurance_enabled:
        msg += " (đã tự động bật đóng bảo hiểm trong hồ sơ lương)"
    resp: Dict[str, Any] = {
        "success": True,
        "message": msg,
        "insurance_enabled": insurance_enabled,
    }
    if salary_profile_synced is not None:
        resp["salary_profile_synced"] = salary_profile_synced
    if salary_profile_note:
        resp["salary_profile_note"] = salary_profile_note
    return resp

@router.patch("/{employee_id}/status")
def update_employee_status(
    employee_id: int,
    new_status: str = Query(..., alias="status"),
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Cập nhật nhanh trạng thái nhân sự (Đang làm việc, Thử việc, Nghỉ việc, Nghỉ phép)
    """
    insurance_enabled = False
    conn = get_db()
    if conn:
        try:
            if hasattr(conn, "autocommit"):
                conn.autocommit(False)
            with conn.cursor() as cursor:
                cursor.execute("SELECT `status` FROM `employees` WHERE `id` = %s LIMIT 1", (employee_id,))
                cur_row = cursor.fetchone()
                old_status = str(cur_row.get("status") or "") if cur_row else ""

                cursor.execute("UPDATE employees SET status = %s WHERE id = %s", (new_status, employee_id))
                insurance_enabled = _sync_insurance_on_status_change(
                    cursor, employee_id, old_status, new_status, auth_user
                )
                conn.commit()
        except HTTPException:
            conn.rollback()
            raise
        except Exception as exc:
            conn.rollback()
            raise HTTPException(status_code=500, detail=f"Lỗi cập nhật trạng thái nhân sự: {str(exc)}") from exc
        finally:
            conn.close()

    msg = f"Đã chuyển trạng thái nhân viên #{employee_id} sang {new_status}"
    if insurance_enabled:
        msg += " (đã tự động bật đóng bảo hiểm trong hồ sơ lương)"
    return {
        "success": True,
        "message": msg,
        "insurance_enabled": insurance_enabled,
    }

@router.delete("/{employee_id}")
def delete_employee(
    employee_id: int,
    _user: Dict[str, Any] = Depends(require_admin_only),
):
    """
    Xóa nhân sự theo ID khỏi Database
    """
    conn = get_db()
    if conn:
        try:
            with conn.cursor() as cursor:
                cursor.execute("DELETE FROM employees WHERE id = %s", (employee_id,))
                conn.commit()
        finally:
            conn.close()

    return {
        "success": True,
        "message": f"Đã xóa nhân viên có ID {employee_id}"
    }
