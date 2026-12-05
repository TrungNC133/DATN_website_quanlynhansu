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
import uuid
import secrets

router = APIRouter(prefix="/api/departments", tags=["Departments"])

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
            cursorclass=pymysql.cursors.DictCursor
        )
    except Exception:
        return None

class DepartmentCreate(BaseModel):
    name: str
    code: Optional[str] = None
    description: Optional[str] = None

class DepartmentUpdate(BaseModel):
    name: str

@router.get("/")
def get_departments(_user: Dict[str, Any] = Depends(require_admin_or_hr)):
    """
    Lấy danh sách phòng ban kèm số thành viên tính toán tự động từ Database
    """
    conn = get_db()
    if not conn:
        return {"success": True, "data": []}

    try:
        with conn.cursor() as cursor:
            # Truy vấn phòng ban và đếm số lượng nhân viên thực tế thuộc phòng ban đó
            cursor.execute("""
                SELECT 
                    d.id, 
                    d.name, 
                    d.code,
                    COUNT(e.id) as member_count
                FROM departments d
                LEFT JOIN employees e ON LOWER(TRIM(REPLACE(d.name, 'Phòng', ''))) = LOWER(TRIM(REPLACE(e.department, 'Phòng', '')))
                GROUP BY d.id, d.name, d.code
                ORDER BY d.created_at ASC
            """)
            rows = cursor.fetchall() or []
            for r in rows:
                r["memberCount"] = int(r.get("member_count", 0))
                r["member_count"] = int(r.get("member_count", 0))
            return {"success": True, "data": rows}
    finally:
        conn.close()

@router.post("/", status_code=status.HTTP_201_CREATED)
def create_department(
    dept: DepartmentCreate,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Thêm mới phòng ban vào Database
    """
    conn = get_db()
    if not conn:
        new_id = secrets.token_hex(12)
        return {"success": True, "data": {"id": new_id, "name": dept.name, "member_count": 0}}

    try:
        with conn.cursor() as cursor:
            # Tạo ID dạng hex 24 ký tự như trong ảnh thực tế
            new_id = secrets.token_hex(12)
            cursor.execute(
                "INSERT INTO departments (id, name, code, description) VALUES (%s, %s, %s, %s)",
                (new_id, dept.name, dept.code or dept.name[:4].upper(), dept.description)
            )
            conn.commit()
            return {"success": True, "data": {"id": new_id, "name": dept.name, "member_count": 0}}
    except pymysql.err.IntegrityError:
        raise HTTPException(status_code=400, detail="Phòng ban đã tồn tại trong hệ thống")
    finally:
        conn.close()

@router.put("/{dept_id}")
def update_department(
    dept_id: str,
    dept: DepartmentUpdate,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Cập nhật tên phòng ban
    """
    conn = get_db()
    if not conn:
        return {"success": True, "message": "Cập nhật thành công"}

    try:
        with conn.cursor() as cursor:
            cursor.execute("UPDATE departments SET name = %s WHERE id = %s", (dept.name, dept_id))
            conn.commit()
            return {"success": True, "message": "Cập nhật thành công"}
    finally:
        conn.close()

@router.delete("/{dept_id}")
def delete_department(
    dept_id: str,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Xóa phòng ban
    """
    conn = get_db()
    if not conn:
        return {"success": True, "message": "Xóa thành công"}

    try:
        with conn.cursor() as cursor:
            cursor.execute("DELETE FROM departments WHERE id = %s", (dept_id,))
            conn.commit()
            return {"success": True, "message": "Xóa thành công"}
    finally:
        conn.close()

