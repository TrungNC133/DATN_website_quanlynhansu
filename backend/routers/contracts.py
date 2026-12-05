from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from typing import List, Dict, Any, Optional
from datetime import datetime, date
import json

try:
    import pymysql
    import pymysql.cursors
except ImportError:
    try:
        import MySQLdb as pymysql
        import MySQLdb.cursors
    except ImportError:
        pymysql = None

from backend.routers.employees import get_db
from backend.services.auth_deps import require_admin_only, require_admin_or_hr

router = APIRouter(prefix="/api/contracts", tags=["Contracts"])

# Dữ liệu 27 hợp đồng mẫu đồng bộ 100% với 27 nhân sự cốt lõi và 13 phòng ban
SEED_CONTRACTS = [
    {
        "id": 1,
        "contract_code": "HD-2026-DEV001",
        "employee_id": 1,
        "employee_name": "Bùi Hải Trọng",
        "emp_code": "68a8",
        "department_id": "689b619da866f56b166ee349",
        "department_name": "Developer",
        "position": "Nhân Viên FE",
        "contract_type": "Chính thức",
        "term_type": "Xác định thời hạn",
        "start_date": "2026-09-01",
        "end_date": "2027-09-01",
        "status": "Có hiệu lực",
        "salary": 10000000.0,
        "note": "Hợp đồng lao động chính thức Frontend Developer (Bùi Hải Trọng - Mã NV 68a8)."
    },
    {
        "id": 2,
        "contract_code": "HD-2026-DEV002",
        "employee_id": 2,
        "employee_name": "Ngô Quốc Khiêm",
        "emp_code": "68a5",
        "department_id": "689b619da866f56b166ee349",
        "department_name": "Developer",
        "position": "Nhân Viên Full-Stack",
        "contract_type": "Chính thức",
        "term_type": "Xác định thời hạn",
        "start_date": "2026-09-01",
        "end_date": "2028-09-01",
        "status": "Có hiệu lực",
        "salary": 10000000.0,
        "note": "Hợp đồng lao động chính thức Full-Stack Developer (Ngô Quốc Khiêm - Mã NV 68a5)."
    },
    {
        "id": 3,
        "contract_code": "HD-2026-DEV003",
        "employee_id": 3,
        "employee_name": "Ngô Thanh Phát",
        "emp_code": "68f1",
        "department_id": "689b619da866f56b166ee349",
        "department_name": "Developer",
        "position": "Nhân Viên BA",
        "contract_type": "Chính thức",
        "term_type": "Không xác định thời hạn",
        "start_date": "2026-09-05",
        "end_date": None,
        "status": "Có hiệu lực",
        "salary": 14000000.0,
        "note": "Hợp đồng không thời hạn Business Analyst (Ngô Thanh Phát - Mã NV 68f1)."
    },
    {
        "id": 4,
        "contract_code": "HD-2026-DEV004",
        "employee_id": 4,
        "employee_name": "Tôi là Ai Nè",
        "emp_code": "68f1-3",
        "department_id": "689b619da866f56b166ee349",
        "department_name": "Developer",
        "position": "Nhân Viên AI",
        "contract_type": "Chính thức",
        "term_type": "Xác định thời hạn",
        "start_date": "2026-09-01",
        "end_date": "2027-09-01",
        "status": "Có hiệu lực",
        "salary": 18000000.0,
        "note": "Hợp đồng lao động chính thức Kỹ sư AI (Tôi là Ai Nè - Mã NV 68f1-3)."
    },
    {
        "id": 5,
        "contract_code": "HD-2026-DEV005",
        "employee_id": 5,
        "employee_name": "Lê Minh Quân",
        "emp_code": "68d1",
        "department_id": "689b619da866f56b166ee349",
        "department_name": "Developer",
        "position": "Backend Golang",
        "contract_type": "Chính thức",
        "term_type": "Không xác định thời hạn",
        "start_date": "2026-09-10",
        "end_date": None,
        "status": "Có hiệu lực",
        "salary": 22000000.0,
        "note": "Hợp đồng không thời hạn Backend Golang (Lê Minh Quân - Mã NV 68d1)."
    },
    {
        "id": 6,
        "contract_code": "HD-2026-DEV006",
        "employee_id": 6,
        "employee_name": "Trần Đức Nam",
        "emp_code": "68d2",
        "department_id": "689b619da866f56b166ee349",
        "department_name": "Developer",
        "position": "Frontend VueJS",
        "contract_type": "Thử việc",
        "term_type": "Xác định thời hạn",
        "start_date": "2026-09-15",
        "end_date": "2027-03-15",
        "status": "Có hiệu lực",
        "salary": 9500000.0,
        "note": "Hợp đồng thử việc Frontend VueJS (Trần Đức Nam - Mã NV 68d2)."
    },
    {
        "id": 7,
        "contract_code": "HD-2026-DSG001",
        "employee_id": 7,
        "employee_name": "Ngô Minh Nhựt",
        "emp_code": "68a6",
        "department_id": "689b61a2a866f56b166ee34a",
        "department_name": "Design",
        "position": "Nhân viên UI/UX",
        "contract_type": "Thử việc",
        "term_type": "Xác định thời hạn",
        "start_date": "2026-09-01",
        "end_date": "2027-03-01",
        "status": "Chờ phê duyệt",
        "salary": 6000000.0,
        "note": "Hợp đồng thử việc UI/UX Designer (Ngô Minh Nhựt - Mã NV 68a6)."
    },
    {
        "id": 8,
        "contract_code": "HD-2026-DSG002",
        "employee_id": 8,
        "employee_name": "Nguyễn Thị Mai",
        "emp_code": "68g1",
        "department_id": "689b61a2a866f56b166ee34a",
        "department_name": "Design",
        "position": "Lead Designer",
        "contract_type": "Chính thức",
        "term_type": "Không xác định thời hạn",
        "start_date": "2026-09-01",
        "end_date": None,
        "status": "Có hiệu lực",
        "salary": 20000000.0,
        "note": "Hợp đồng không thời hạn Lead Designer (Nguyễn Thị Mai - Mã NV 68g1)."
    },
    {
        "id": 9,
        "contract_code": "HD-2026-DSG003",
        "employee_id": 9,
        "employee_name": "Phan Thanh Hà",
        "emp_code": "68g2",
        "department_id": "689b61a2a866f56b166ee34a",
        "department_name": "Design",
        "position": "Graphic Designer",
        "contract_type": "Chính thức",
        "term_type": "Xác định thời hạn",
        "start_date": "2026-09-12",
        "end_date": "2027-09-12",
        "status": "Có hiệu lực",
        "salary": 11000000.0,
        "note": "Hợp đồng lao động chính thức Graphic Designer (Phan Thanh Hà - Mã NV 68g2)."
    },
    {
        "id": 10,
        "contract_code": "HD-2026-MKT001",
        "employee_id": 10,
        "employee_name": "Lê Thị Lu",
        "emp_code": "68ee-3",
        "department_id": "689b6178a866f56b166ee345",
        "department_name": "Marketing",
        "position": "Nhân Viên SEO",
        "contract_type": "Chính thức",
        "term_type": "Xác định thời hạn",
        "start_date": "2026-09-01",
        "end_date": "2027-09-01",
        "status": "Tạm hoãn",
        "salary": 12000000.0,
        "note": "Hợp đồng nhân viên SEO Marketing (Lê Thị Lu - Mã NV 68ee-3)."
    },
    {
        "id": 11,
        "contract_code": "HD-2026-MKT002",
        "employee_id": 11,
        "employee_name": "Nguyễn Văn A",
        "emp_code": "68ef",
        "department_id": "689b6178a866f56b166ee345",
        "department_name": "Marketing",
        "position": "Nhân Viên Content",
        "contract_type": "Thực tập",
        "term_type": "Xác định thời hạn",
        "start_date": "2026-09-15",
        "end_date": "2027-03-15",
        "status": "Có hiệu lực",
        "salary": 8000000.0,
        "note": "Hợp đồng thực tập Content Marketing (Nguyễn Văn A - Mã NV 68ef)."
    },
    {
        "id": 12,
        "contract_code": "HD-2026-MKT003",
        "employee_id": 12,
        "employee_name": "Trần Thị Bích Ngọc",
        "emp_code": "68m1",
        "department_id": "689b6178a866f56b166ee345",
        "department_name": "Marketing",
        "position": "Trưởng phòng Marketing",
        "contract_type": "Chính thức",
        "term_type": "Không xác định thời hạn",
        "start_date": "2026-09-01",
        "end_date": None,
        "status": "Có hiệu lực",
        "salary": 25000000.0,
        "note": "Hợp đồng quản lý cấp cao Trưởng phòng Marketing (Trần Thị Bích Ngọc - Mã NV 68m1)."
    },
    {
        "id": 13,
        "contract_code": "HD-2026-HR001",
        "employee_id": 13,
        "employee_name": "Robot Tuyển Dụng",
        "emp_code": "68b3",
        "department_id": "68b328a6a476427c9ad17284",
        "department_name": "HR",
        "position": "HR Phòng DEV",
        "contract_type": "Chính thức",
        "term_type": "Xác định thời hạn",
        "start_date": "2026-09-01",
        "end_date": "2027-09-01",
        "status": "Có hiệu lực",
        "salary": 11000000.0,
        "note": "Hợp đồng lao động chính thức HR Tuyển dụng (Robot Tuyển Dụng - Mã NV 68b3)."
    },
    {
        "id": 14,
        "contract_code": "HD-2026-HR002",
        "employee_id": 14,
        "employee_name": "Hoàng Kim Chi",
        "emp_code": "68h1",
        "department_id": "68b328a6a476427c9ad17284",
        "department_name": "HR",
        "position": "Chuyên viên C&B",
        "contract_type": "Chính thức",
        "term_type": "Không xác định thời hạn",
        "start_date": "2026-09-01",
        "end_date": None,
        "status": "Có hiệu lực",
        "salary": 13500000.0,
        "note": "Hợp đồng không thời hạn Chuyên viên C&B (Hoàng Kim Chi - Mã NV 68h1)."
    },
    {
        "id": 15,
        "contract_code": "HD-2026-QL001",
        "employee_id": 15,
        "employee_name": "robot Quản Lý",
        "emp_code": "68a9",
        "department_id": "68b328b2a476427c9ad17285",
        "department_name": "Quản Lý Bộ phận",
        "position": "Quản lý bộ phận Marketing",
        "contract_type": "Chính thức",
        "term_type": "Xác định thời hạn",
        "start_date": "2026-09-01",
        "end_date": "2027-09-01",
        "status": "Có hiệu lực",
        "salary": 11000000.0,
        "note": "Hợp đồng Quản lý bộ phận Marketing (robot Quản Lý - Mã NV 68a9)."
    },
    {
        "id": 16,
        "contract_code": "HD-2026-QL002",
        "employee_id": 16,
        "employee_name": "Doctor",
        "emp_code": "68f1-2",
        "department_id": "68b328b2a476427c9ad17285",
        "department_name": "Quản Lý Bộ phận",
        "position": "Quản lý bộ phận DEV",
        "contract_type": "Chính thức",
        "term_type": "Không xác định thời hạn",
        "start_date": "2026-09-01",
        "end_date": None,
        "status": "Có hiệu lực",
        "salary": 28000000.0,
        "note": "Hợp đồng không thời hạn Quản lý bộ phận DEV (Doctor - Mã NV 68f1-2)."
    },
    {
        "id": 17,
        "contract_code": "HD-2026-KT001",
        "employee_id": 17,
        "employee_name": "Trần Thị Thanh Tâm",
        "emp_code": "68k1",
        "department_id": "689b617ca866f56b166ee346",
        "department_name": "Kế toán",
        "position": "Kế toán trưởng",
        "contract_type": "Chính thức",
        "term_type": "Không xác định thời hạn",
        "start_date": "2026-09-01",
        "end_date": None,
        "status": "Có hiệu lực",
        "salary": 26000000.0,
        "note": "Hợp đồng không thời hạn Kế toán trưởng (Trần Thị Thanh Tâm - Mã NV 68k1)."
    },
    {
        "id": 18,
        "contract_code": "HD-2026-KT002",
        "employee_id": 18,
        "employee_name": "Phạm Minh Thư",
        "emp_code": "68k2",
        "department_id": "689b617ca866f56b166ee346",
        "department_name": "Kế toán",
        "position": "Kế toán nội bộ",
        "contract_type": "Chính thức",
        "term_type": "Xác định thời hạn",
        "start_date": "2026-09-10",
        "end_date": "2027-09-10",
        "status": "Có hiệu lực",
        "salary": 8500000.0,
        "note": "Hợp đồng lao động chính thức Kế toán nội bộ (Phạm Minh Thư - Mã NV 68k2)."
    },
    {
        "id": 19,
        "contract_code": "HD-2026-CEO001",
        "employee_id": 19,
        "employee_name": "Amiya",
        "emp_code": "68c1",
        "department_id": "68c29752ad87a3c469f701c8",
        "department_name": "CEO",
        "position": "Tổng Điều Hành (CEO)",
        "contract_type": "Chính thức",
        "term_type": "Không xác định thời hạn",
        "start_date": "2026-09-01",
        "end_date": None,
        "status": "Có hiệu lực",
        "salary": 60000000.0,
        "note": "Hợp đồng điều hành Tổng Điều Hành CEO (Amiya - Mã NV 68c1)."
    },
    {
        "id": 20,
        "contract_code": "HD-2026-TGD001",
        "employee_id": 20,
        "employee_name": "Thành Danh",
        "emp_code": "68ee-2",
        "department_id": "68e625bd7e8ecfdb596c6ecc",
        "department_name": "Tổng Giám đốc",
        "position": "Bộ phận lãnh đạo",
        "contract_type": "Chính thức",
        "term_type": "Xác định thời hạn",
        "start_date": "2026-09-01",
        "end_date": "2027-09-01",
        "status": "Đã chấm dứt",
        "salary": 10000000.0,
        "note": "Hợp đồng lãnh đạo bộ phận (Thành Danh - Mã NV 68ee-2)."
    },
    {
        "id": 21,
        "contract_code": "HD-2026-KOC001",
        "employee_id": 21,
        "employee_name": "Thành đôn",
        "emp_code": "68ee",
        "department_id": "68e625887e8ecfdb596c6ecb",
        "department_name": "KOC/KOL",
        "position": "Nhân viên Livestream",
        "contract_type": "Thử việc",
        "term_type": "Xác định thời hạn",
        "start_date": "2026-09-01",
        "end_date": "2027-03-01",
        "status": "Có hiệu lực",
        "salary": 11000000.0,
        "note": "Hợp đồng thử việc Livestream KOC (Thành đôn - Mã NV 68ee)."
    },
    {
        "id": 22,
        "contract_code": "HD-2026-KOC002",
        "employee_id": 22,
        "employee_name": "Võ Hà Linh",
        "emp_code": "68kol1",
        "department_id": "68e625887e8ecfdb596c6ecb",
        "department_name": "KOC/KOL",
        "position": "KOL Reviewer",
        "contract_type": "Cộng tác viên",
        "term_type": "Xác định thời hạn",
        "start_date": "2026-09-01",
        "end_date": "2027-12-31",
        "status": "Gia hạn",
        "salary": 35000000.0,
        "note": "Hợp đồng đối tác KOC/KOL phát triển thương hiệu (Võ Hà Linh - Mã NV 68kol1)."
    },
    {
        "id": 23,
        "contract_code": "HD-2026-TECH001",
        "employee_id": 23,
        "employee_name": "Đỗ Minh Khang (Tech)",
        "emp_code": "68tech1",
        "department_id": "690e1b8c8893db3b2786a6d8",
        "department_name": "Kỹ thuật",
        "position": "Kỹ sư hạ tầng IT",
        "contract_type": "Chính thức",
        "term_type": "Không xác định thời hạn",
        "start_date": "2026-09-01",
        "end_date": None,
        "status": "Có hiệu lực",
        "salary": 17000000.0,
        "note": "Hợp đồng không thời hạn Kỹ sư hạ tầng IT (Đỗ Minh Khang - Mã NV 68tech1)."
    },
    {
        "id": 24,
        "contract_code": "HD-2026-TECH002",
        "employee_id": 24,
        "employee_name": "Nguyễn Tuấn Kiệt",
        "emp_code": "68tech2",
        "department_id": "690e1b8c8893db3b2786a6d8",
        "department_name": "Kỹ thuật",
        "position": "Kỹ thuật viên phần cứng",
        "contract_type": "Chính thức",
        "term_type": "Xác định thời hạn",
        "start_date": "2026-09-15",
        "end_date": "2027-09-15",
        "status": "Có hiệu lực",
        "salary": 9000000.0,
        "note": "Hợp đồng lao động Kỹ thuật viên phần cứng (Nguyễn Tuấn Kiệt - Mã NV 68tech2)."
    },
    {
        "id": 25,
        "contract_code": "HD-2026-KD001",
        "employee_id": 25,
        "employee_name": "Phạm Nhật Vượng (Sales)",
        "emp_code": "68biz1",
        "department_id": "690e1b9d8893db3b2786a6d9",
        "department_name": "Kinh doanh",
        "position": "Trưởng phòng Kinh doanh",
        "contract_type": "Chính thức",
        "term_type": "Không xác định thời hạn",
        "start_date": "2026-09-01",
        "end_date": None,
        "status": "Có hiệu lực",
        "salary": 32000000.0,
        "note": "Hợp đồng không thời hạn Trưởng phòng Kinh doanh (Phạm Nhật Vượng - Mã NV 68biz1)."
    },
    {
        "id": 26,
        "contract_code": "HD-2026-SALE001",
        "employee_id": 26,
        "employee_name": "Nguyễn Quang Hải",
        "emp_code": "68sale1",
        "department_id": "690e1b9d8893db3b2786a6db",
        "department_name": "Sale",
        "position": "Chuyên viên tư vấn",
        "contract_type": "Chính thức",
        "term_type": "Xác định thời hạn",
        "start_date": "2026-09-01",
        "end_date": "2027-09-01",
        "status": "Có hiệu lực",
        "salary": 10500000.0,
        "note": "Hợp đồng lao động chính thức Chuyên viên tư vấn Sale (Nguyễn Quang Hải - Mã NV 68sale1)."
    },
    {
        "id": 27,
        "contract_code": "HD-2026-NS001",
        "employee_id": 27,
        "employee_name": "Hoàng Thị Loan",
        "emp_code": "68ns1",
        "department_id": "690e1b9d8893db3b2786a6da",
        "department_name": "Nhân sự",
        "position": "Chuyên viên quan hệ lao động",
        "contract_type": "Chính thức",
        "term_type": "Không xác định thời hạn",
        "start_date": "2026-09-01",
        "end_date": None,
        "status": "Có hiệu lực",
        "salary": 12500000.0,
        "note": "Hợp đồng không thời hạn Chuyên viên quan hệ lao động (Hoàng Thị Loan - Mã NV 68ns1)."
    }
]

def format_contract_dict(r: Dict[str, Any]) -> Dict[str, Any]:
    sdate = r.get("start_date")
    start_date_str = ""
    if sdate:
        start_date_str = sdate.strftime("%Y-%m-%d") if hasattr(sdate, "strftime") else str(sdate)[:10]

    edate = r.get("end_date")
    end_date_str = None
    if edate:
        end_date_str = edate.strftime("%Y-%m-%d") if hasattr(edate, "strftime") else str(edate)[:10]

    term_type = r.get("term_type") or r.get("termType")
    if not term_type:
        term_type = "Không xác định thời hạn" if not end_date_str else "Xác định thời hạn"

    return {
        "id": r.get("id"),
        "contractCode": r.get("contract_code") or r.get("contractCode") or "",
        "employeeId": r.get("employee_id") or r.get("employeeId"),
        "employeeName": r.get("employee_name") or r.get("employeeName") or "",
        "employeeCode": r.get("emp_code") or r.get("employeeCode") or "",
        "departmentId": r.get("department_id") or r.get("departmentId") or "",
        "departmentName": r.get("department_name") or r.get("departmentName") or "",
        "position": r.get("position") or "",
        "contractType": r.get("contract_type") or r.get("contractType") or "Chính thức",
        "termType": term_type,
        "startDate": start_date_str,
        "endDate": end_date_str,
        "status": r.get("status") or "Có hiệu lực",
        "salary": float(r.get("salary") or 0),
        "note": r.get("note") or "",
        "fileUrl": r.get("file_url") or r.get("fileUrl") or None
    }

def ensure_contracts_table_and_seed(conn):
    """
    Tự động khởi tạo bảng contracts và nạp 27 hợp đồng mẫu vào MySQL XAMPP nếu bảng chưa có
    """
    try:
        with conn.cursor() as cursor:
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS `contracts` (
                    `id` INT AUTO_INCREMENT PRIMARY KEY,
                    `contract_code` VARCHAR(50) NOT NULL UNIQUE,
                    `employee_id` INT NOT NULL,
                    `department_id` VARCHAR(50) NULL,
                    `contract_type` ENUM(
                        'Thử việc',
                        'Chính thức',
                        'Thời vụ',
                        'Cộng tác viên',
                        'Học việc',
                        'Bán thời gian',
                        'Khoán việc',
                        'Thực tập'
                    ) NOT NULL DEFAULT 'Chính thức',
                    `term_type` ENUM(
                        'Xác định thời hạn',
                        'Không xác định thời hạn'
                    ) NOT NULL DEFAULT 'Xác định thời hạn',
                    `start_date` DATE NOT NULL,
                    `end_date` DATE NULL,
                    `status` ENUM(
                        'Nháp',
                        'Chờ phê duyệt',
                        'Có hiệu lực',
                        'Hết hạn',
                        'Đã chấm dứt',
                        'Đã hoàn thành',
                        'Gia hạn',
                        'Tạm hoãn'
                    ) NOT NULL DEFAULT 'Có hiệu lực',
                    `salary` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
                    `note` TEXT NULL,
                    `file_url` VARCHAR(255) NULL,
                    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX `idx_contract_emp` (`employee_id`),
                    INDEX `idx_contract_dept` (`department_id`),
                    INDEX `idx_contract_status` (`status`),
                    INDEX `idx_contract_type` (`contract_type`),
                    INDEX `idx_contract_term` (`term_type`),
                    INDEX `idx_contract_dates` (`start_date`, `end_date`),
                    CONSTRAINT `fk_contract_employee` FOREIGN KEY (`employee_id`) REFERENCES `employees` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
                    CONSTRAINT `fk_contract_department` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            """)
            conn.commit()

            # Đảm bảo cột term_type đã tồn tại nếu bảng được tạo từ trước
            try:
                cursor.execute("""
                    ALTER TABLE `contracts`
                    ADD COLUMN `term_type` ENUM('Xác định thời hạn', 'Không xác định thời hạn') NOT NULL DEFAULT 'Xác định thời hạn' AFTER `contract_type`;
                """)
                conn.commit()
            except Exception:
                pass

            cursor.execute("SELECT COUNT(*) as cnt FROM `contracts`")
            res = cursor.fetchone()
            if not res or res.get("cnt", 0) < 27:
                for c in SEED_CONTRACTS:
                    cursor.execute("""
                        INSERT INTO `contracts`
                        (`id`, `contract_code`, `employee_id`, `department_id`, `contract_type`, `term_type`, `start_date`, `end_date`, `status`, `salary`, `note`)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                        ON DUPLICATE KEY UPDATE 
                            `contract_code`=VALUES(`contract_code`),
                            `contract_type`=VALUES(`contract_type`),
                            `term_type`=VALUES(`term_type`),
                            `start_date`=VALUES(`start_date`),
                            `end_date`=VALUES(`end_date`),
                            `status`=VALUES(`status`),
                            `salary`=VALUES(`salary`),
                            `note`=VALUES(`note`);
                    """, (
                        c["id"], c["contract_code"], c["employee_id"], c["department_id"],
                        c["contract_type"], c["term_type"], c["start_date"], c["end_date"], c["status"],
                        c["salary"], c["note"]
                    ))
                conn.commit()
    except Exception as e:
        print(f"[Contracts Seed Warning]: {e}")

class ContractCreateSchema(BaseModel):
    contract_code: Optional[str] = None
    employee_id: int
    department_id: Optional[str] = None
    contract_type: str = "Chính thức"
    term_type: str = "Xác định thời hạn"
    start_date: str
    end_date: Optional[str] = None
    status: str = "Có hiệu lực"
    salary: float = 0.0
    note: Optional[str] = None

class ContractUpdateSchema(BaseModel):
    contract_code: Optional[str] = None
    employee_id: Optional[int] = None
    department_id: Optional[str] = None
    contract_type: Optional[str] = None
    term_type: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    status: Optional[str] = None
    salary: Optional[float] = None
    note: Optional[str] = None

@router.get("")
def get_contracts(
    search: Optional[str] = Query(None, description="Tìm kiếm mã HĐ hoặc tên nhân viên"),
    status: Optional[str] = Query(None, description="Lọc theo trạng thái hợp đồng"),
    contract_type: Optional[str] = Query(None, description="Lọc theo loại hợp đồng"),
    term_type: Optional[str] = Query(None, description="Lọc theo thời hạn hợp đồng"),
    department: Optional[str] = Query(None, description="Lọc theo phòng ban"),
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Lấy danh sách hợp đồng kèm thông tin nhân viên và phòng ban từ MySQL
    """
    conn = get_db()
    search_val = search if isinstance(search, str) and search.strip() else None
    stat_val = status if isinstance(status, str) and status.strip() and status != "Tất cả" else None
    type_val = contract_type if isinstance(contract_type, str) and contract_type.strip() and contract_type != "Tất cả" else None
    term_val = term_type if isinstance(term_type, str) and term_type.strip() and term_type != "Tất cả" else None
    dept_val = department if isinstance(department, str) and department.strip() and department != "Tất cả" else None

    if not conn:
        # Fallback offline
        data = [format_contract_dict(c) for c in SEED_CONTRACTS]
        if search_val:
            s = search_val.lower()
            data = [c for c in data if s in (c.get("employeeName", "") or "").lower() or s in (c.get("contractCode", "") or "").lower()]
        if stat_val:
            data = [c for c in data if c.get("status") == stat_val]
        if type_val:
            data = [c for c in data if c.get("contractType") == type_val]
        if term_val:
            data = [c for c in data if c.get("termType") == term_val]
        if dept_val:
            clean_d = dept_val.replace("Phòng", "").strip().lower()
            data = [c for c in data if clean_d in (c.get("departmentName", "") or "").lower() or (c.get("departmentName", "") or "").lower() in clean_d]
        return {
            "success": True,
            "message": "Lấy danh sách hợp đồng (fallback)",
            "data": data,
            "total": len(data)
        }

    try:
        ensure_contracts_table_and_seed(conn)
        with conn.cursor() as cursor:
            query = """
                SELECT 
                    c.*,
                    e.full_name as employee_name,
                    e.employee_code as emp_code,
                    e.department as department_name,
                    e.position as position
                FROM contracts c
                LEFT JOIN employees e ON c.employee_id = e.id
                LEFT JOIN departments d ON c.department_id = d.id
                WHERE 1=1
            """
            params = []

            if search_val:
                query += " AND (c.contract_code LIKE %s OR e.full_name LIKE %s OR e.employee_code LIKE %s)"
                pattern = f"%{search_val}%"
                params.extend([pattern, pattern, pattern])

            if stat_val:
                query += " AND c.status = %s"
                params.append(stat_val)

            if type_val:
                query += " AND c.contract_type = %s"
                params.append(type_val)

            if term_val:
                query += " AND c.term_type = %s"
                params.append(term_val)

            if dept_val:
                clean_dept = dept_val.replace("Phòng", "").strip()
                query += " AND (e.department = %s OR d.name = %s OR e.department LIKE %s OR d.name LIKE %s)"
                params.extend([dept_val, dept_val, f"%{clean_dept}%", f"%{clean_dept}%"])

            query += " ORDER BY c.id ASC"
            cursor.execute(query, tuple(params))
            rows = cursor.fetchall() or []

            formatted = [format_contract_dict(r) for r in rows]
            return {
                "success": True,
                "message": "Lấy danh sách hợp đồng thành công",
                "data": formatted,
                "total": len(formatted)
            }
    finally:
        conn.close()

@router.get("/stats")
def get_contract_stats(_user: Dict[str, Any] = Depends(require_admin_or_hr)):
    """
    Thống kê tổng quan hợp đồng
    """
    conn = get_db()
    if not conn:
        active_cnt = sum(1 for c in SEED_CONTRACTS if c["status"] == "Có hiệu lực")
        pending_cnt = sum(1 for c in SEED_CONTRACTS if c["status"] == "Chờ phê duyệt")
        expired_cnt = sum(1 for c in SEED_CONTRACTS if c["status"] == "Hết hạn")
        return {
            "success": True,
            "data": {
                "total": len(SEED_CONTRACTS),
                "active": active_cnt,
                "pending": pending_cnt,
                "expired": expired_cnt
            }
        }
    try:
        ensure_contracts_table_and_seed(conn)
        with conn.cursor() as cursor:
            cursor.execute("""
                SELECT 
                    COUNT(*) as total,
                    SUM(CASE WHEN status = 'Có hiệu lực' THEN 1 ELSE 0 END) as active,
                    SUM(CASE WHEN status = 'Chờ phê duyệt' THEN 1 ELSE 0 END) as pending,
                    SUM(CASE WHEN status = 'Hết hạn' THEN 1 ELSE 0 END) as expired
                FROM contracts
            """)
            stats = cursor.fetchone() or {}
            return {
                "success": True,
                "data": {
                    "total": stats.get("total", 0),
                    "active": int(stats.get("active", 0) or 0),
                    "pending": int(stats.get("pending", 0) or 0),
                    "expired": int(stats.get("expired", 0) or 0)
                }
            }
    finally:
        conn.close()

@router.post("", status_code=status.HTTP_201_CREATED)
def create_contract(
    data: ContractCreateSchema,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Tạo mới một hợp đồng lao động
    """
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=500, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        ensure_contracts_table_and_seed(conn)
        with conn.cursor() as cursor:
            code = data.contract_code
            if not code:
                now_str = datetime.now().strftime("%Y")
                cursor.execute("SELECT COUNT(*) as cnt FROM contracts")
                cnt = (cursor.fetchone() or {}).get("cnt", 0) + 1
                code = f"HD-{now_str}-{cnt:03d}"

            cursor.execute("""
                INSERT INTO contracts 
                (contract_code, employee_id, department_id, contract_type, term_type, start_date, end_date, status, salary, note)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """, (
                code, data.employee_id, data.department_id, data.contract_type, data.term_type,
                data.start_date, data.end_date, data.status, data.salary, data.note
            ))
            conn.commit()
            new_id = cursor.lastrowid
            return {
                "success": True,
                "message": "Tạo hợp đồng thành công",
                "id": new_id,
                "contractCode": code
            }
    finally:
        conn.close()

@router.put("/{id}")
def update_contract(
    id: int,
    data: Dict[str, Any],
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Cập nhật thông tin một hợp đồng lao động
    """
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=500, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        ensure_contracts_table_and_seed(conn)
        with conn.cursor() as cursor:
            fields = []
            values = []

            mapping = {
                "contractCode": "contract_code",
                "contract_code": "contract_code",
                "employeeId": "employee_id",
                "employee_id": "employee_id",
                "departmentId": "department_id",
                "department_id": "department_id",
                "contractType": "contract_type",
                "contract_type": "contract_type",
                "termType": "term_type",
                "term_type": "term_type",
                "startDate": "start_date",
                "start_date": "start_date",
                "endDate": "end_date",
                "end_date": "end_date",
                "status": "status",
                "salary": "salary",
                "note": "note"
            }

            for k, col in mapping.items():
                if k in data:
                    fields.append(f"{col} = %s")
                    values.append(data[k])

            if fields:
                values.append(id)
                query = f"UPDATE contracts SET {', '.join(fields)} WHERE id = %s"
                cursor.execute(query, tuple(values))
                conn.commit()

            return {"success": True, "message": "Cập nhật hợp đồng thành công"}
    finally:
        conn.close()

@router.delete("/{id}")
def delete_contract(
    id: int,
    _user: Dict[str, Any] = Depends(require_admin_only),
):
    """
    Xóa một hợp đồng
    """
    conn = get_db()
    if not conn:
        raise HTTPException(status_code=500, detail="Không thể kết nối cơ sở dữ liệu")

    try:
        with conn.cursor() as cursor:
            cursor.execute("DELETE FROM contracts WHERE id = %s", (id,))
            conn.commit()
            return {"success": True, "message": "Đã xóa hợp đồng thành công"}
    finally:
        conn.close()
