"""
Dependencies xác thực JWT & phân quyền RBAC dùng chung cho toàn bộ routers backend.
Không import từ bất kỳ router nào để tránh vòng import (circular import).
"""
import os
from typing import Any, Dict, Optional

from fastapi import Depends, Header, HTTPException, status

try:
    import jwt
except ImportError:
    jwt = None

JWT_SECRET = os.getenv("JWT_SECRET", "smart-hrm-super-secret-jwt-key-2026")
JWT_ALGORITHM = "HS256"


def get_current_auth_user(authorization: Optional[str] = Header(None)) -> Dict[str, Any]:
    """
    Bắt buộc mọi API được bảo vệ phải có Bearer JWT hợp lệ.
    Trả về 401 nếu thiếu hoặc sai token.
    """
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Yêu cầu đăng nhập (thiếu Bearer Token)",
        )
    if jwt is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Máy chủ thiếu thư viện xác thực PyJWT",
        )

    token = authorization.replace("Bearer ", "", 1).strip()
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token xác thực rỗng",
        )

    try:
        decoded = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Phiên đăng nhập không hợp lệ hoặc đã hết hạn",
        ) from exc

    sub = decoded.get("sub")
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token thiếu thông tin định danh người dùng",
        )

    role_id = int(decoded.get("role_id") or 3)
    role_name = str(decoded.get("role_name") or "").strip()
    if not role_name:
        role_name = "Admin" if role_id == 1 else ("HR" if role_id == 2 else "Employee")

    return {
        "user_id": int(sub),
        "username": decoded.get("username") or "",
        "employee_name": decoded.get("employee_name") or "",
        "role_id": role_id,
        "role_name": role_name,
    }


def require_admin_or_hr(user: Dict[str, Any] = Depends(get_current_auth_user)) -> Dict[str, Any]:
    if user["role_name"] not in ("Admin", "HR") and user["role_id"] not in (1, 2):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chỉ Admin hoặc HR mới có quyền thực hiện thao tác này",
        )
    return user


def require_admin_only(user: Dict[str, Any] = Depends(get_current_auth_user)) -> Dict[str, Any]:
    if user["role_name"] != "Admin" and user["role_id"] != 1:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chỉ Admin mới có quyền thực hiện thao tác này",
        )
    return user
