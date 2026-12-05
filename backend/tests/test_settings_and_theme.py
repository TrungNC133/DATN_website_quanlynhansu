"""
Kiểm thử Đợt 1 — Backend Cài đặt chung (/api/settings) và Theme cá nhân (/api/account/me/theme):
1. GET /api/settings/public không cần token và KHÔNG lộ thông tin liên hệ nội bộ.
2. GET/PUT /api/settings: phân quyền (401/403/200), bỏ qua khóa lạ, validate email/phone/theme (422),
   ghi updated_by & log thay đổi, sysadmin (không có hồ sơ nhân viên) sửa được bình thường.
3. POST/DELETE /api/settings/logo: chặn file .exe đổi đuôi .png, chặn .svg, chặn > 2MB;
   ảnh hợp lệ được resize giữ tỉ lệ cạnh dài <= 512px, giữ nền trong suốt (RGBA), xóa logo cũ, DELETE quay về mặc định.
4. PUT /api/account/me/theme: theme không hợp lệ -> 422; hợp lệ lưu & trả ở /api/account/me và /api/auth/me; null -> mặc định.
"""
import io
import os
from typing import Any, Dict, List, Optional

import anyio
import jwt
import pytest
from fastapi import FastAPI
from PIL import Image

from backend.routers import (
    account as account_module,
    settings as settings_module,
    users_roles as users_roles_module,
)
from backend.services.auth_deps import JWT_ALGORITHM, JWT_SECRET
from backend.tests.test_rbac_all_routers import _RbacAsgiClient


def _hdr(user_id: int, role_id: int, role_name: str, username: str) -> Dict[str, str]:
    token = jwt.encode(
        {
            "sub": str(user_id),
            "user_id": user_id,
            "role_id": role_id,
            "role_name": role_name,
            "username": username,
            "employee_name": username,
        },
        JWT_SECRET,
        algorithm=JWT_ALGORITHM,
    )
    return {"Authorization": f"Bearer {token}"}


ADMIN_HDR = _hdr(1, 1, "Admin", "admin")
SYSADMIN_HDR = _hdr(99, 1, "Admin", "sysadmin")
HR_HDR = _hdr(3, 2, "HR", "hr.user")
EMP_HDR = _hdr(6, 3, "Employee", "emp.user")


def _encode_multipart(field_name: str, filename: str, content_type: str, data: bytes):
    boundary = "----TestBoundarySettingsLogo12345"
    body = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="{field_name}"; filename="{filename}"\r\n'
        f"Content-Type: {content_type}\r\n\r\n"
    ).encode("utf-8") + data + f"\r\n--{boundary}--\r\n".encode("utf-8")
    return body, f"multipart/form-data; boundary={boundary}"


def _make_png_bytes(width: int, height: int, mode: str = "RGBA", color=(10, 120, 220, 128)) -> bytes:
    img = Image.new(mode, (width, height), color)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


class SettingsStore:
    def __init__(self) -> None:
        self.app_settings: Dict[str, Dict[str, Any]] = {}
        self.change_logs: List[Dict[str, Any]] = []
        self.users: Dict[int, Dict[str, Any]] = {
            1: {"id": 1, "username": "admin", "employee_name": "Amiya", "department": "CEO", "role_id": 1, "role_name": "Admin", "hire_date": None, "must_change_password": 0, "avatar_url": None, "preferred_theme": None},
            3: {"id": 3, "username": "hr.user", "employee_name": "HR User", "department": "HR", "role_id": 2, "role_name": "HR", "hire_date": None, "must_change_password": 0, "avatar_url": None, "preferred_theme": None},
            6: {"id": 6, "username": "emp.user", "employee_name": "Emp User", "department": "IT", "role_id": 3, "role_name": "Employee", "hire_date": None, "must_change_password": 0, "avatar_url": None, "preferred_theme": None},
            99: {"id": 99, "username": "sysadmin", "employee_name": "Quản trị hệ thống", "department": "", "role_id": 1, "role_name": "Admin", "hire_date": None, "must_change_password": 1, "avatar_url": None, "preferred_theme": None},
        }
        # User 99 (sysadmin) KHÔNG có bản ghi employees
        self.employees: Dict[int, Dict[str, Any]] = {
            19: {"id": 19, "user_id": 1, "employee_code": "ADM01", "full_name": "Amiya", "avatar": None, "personal_email": "", "company_email": "", "phone": "", "address": "", "department": "CEO", "position": "CEO", "gender": None, "birth_date": None, "hire_date": None, "status": "Đang làm việc", "cccd_number": None},
        }


class SettingsCursor:
    def __init__(self, store: SettingsStore) -> None:
        self.store = store
        self._one: Optional[Dict[str, Any]] = None
        self._all: List[Dict[str, Any]] = []
        self.lastrowid = 0

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def execute(self, sql: str, params=None) -> None:
        q = " ".join(sql.split())
        self._one = None
        self._all = []

        if "SELECT `setting_key`, `setting_value` FROM `app_settings`" in q:
            self._all = [{"setting_key": k, "setting_value": v["setting_value"]} for k, v in self.store.app_settings.items()]
            return
        if q.startswith("INSERT INTO `app_settings`"):
            key, val, upd_by = params
            self.store.app_settings[key] = {"setting_key": key, "setting_value": val, "updated_by": int(upd_by)}
            return
        if q.startswith("INSERT INTO `account_change_logs`"):
            uid, field, old_v, new_v, ip = params
            self.store.change_logs.append({"user_id": int(uid), "field": field, "old_value": old_v, "new_value": new_v, "ip": ip})
            return
        if q.startswith("UPDATE `users` SET `preferred_theme` = %s WHERE `id` = %s"):
            theme_val, uid = params
            if int(uid) in self.store.users:
                self.store.users[int(uid)]["preferred_theme"] = theme_val
            return
        if "FROM `users` u LEFT JOIN `roles` r ON u.`role_id` = r.`id` WHERE u.`id` = %s" in q:
            u = self.store.users.get(int(params[0]))
            self._one = dict(u) if u else None
            return
        if "FROM `users` WHERE `id` = %s" in q:
            u = self.store.users.get(int(params[0]))
            self._one = dict(u) if u else None
            return
        if "FROM `employees` WHERE `user_id` = %s" in q:
            uid = int(params[0])
            emp = next((e for e in self.store.employees.values() if e["user_id"] == uid), None)
            self._one = dict(emp) if emp else None
            return
        if "FROM `contracts` WHERE `employee_id` = %s" in q:
            self._one = None
            return

    def fetchone(self):
        return self._one

    def fetchall(self):
        return self._all


class SettingsConn:
    def __init__(self, store: SettingsStore) -> None:
        self.store = store

    def cursor(self):
        return SettingsCursor(self.store)

    def commit(self) -> None:
        pass

    def rollback(self) -> None:
        pass

    def close(self) -> None:
        pass


class _SettingsAsgiClient(_RbacAsgiClient):
    def post_multipart(self, path: str, body: bytes, content_type: str, headers: Optional[Dict[str, str]] = None):
        from backend.tests.test_payroll import _AsgiResponse
        hdrs = dict(headers or {})
        hdrs["Content-Type"] = content_type
        raw_headers = [(k.lower().encode("latin-1"), v.encode("latin-1")) for k, v in hdrs.items()]
        scope = {
            "type": "http",
            "asgi": {"version": "3.0"},
            "http_version": "1.1",
            "method": "POST",
            "scheme": "http",
            "path": path,
            "raw_path": path.encode("ascii"),
            "query_string": b"",
            "headers": raw_headers,
            "client": ("127.0.0.1", 12345),
            "server": ("testserver", 80),
        }
        sent_body = False
        status_code = 500
        resp_body = bytearray()

        async def receive():
            nonlocal sent_body
            if not sent_body:
                sent_body = True
                return {"type": "http.request", "body": body, "more_body": False}
            return {"type": "http.disconnect"}

        async def send(message):
            nonlocal status_code
            if message["type"] == "http.response.start":
                status_code = message["status"]
            elif message["type"] == "http.response.body":
                resp_body.extend(message.get("body", b""))

        coro = self.app(scope, receive, send)
        try:
            coro.send(None)
        except StopIteration:
            pass
        return _AsgiResponse(status_code, bytes(resp_body))


@pytest.fixture
def settings_env(monkeypatch, tmp_path):
    async def _run_sync_inline(func, *args, **kwargs):
        return func(*args)

    monkeypatch.setattr(anyio.to_thread, "run_sync", _run_sync_inline)

    store = SettingsStore()
    app = FastAPI()
    app.include_router(settings_module.router)
    app.include_router(account_module.router)
    app.include_router(users_roles_module.router)

    conn_factory = lambda: SettingsConn(store)
    monkeypatch.setattr(settings_module, "get_db", conn_factory)
    monkeypatch.setattr(account_module, "get_db", conn_factory)
    monkeypatch.setattr(users_roles_module, "get_db", conn_factory)
    monkeypatch.setattr(settings_module, "BRANDING_UPLOAD_DIR", str(tmp_path / "branding"))

    return _SettingsAsgiClient(app), store, tmp_path / "branding"


# 1. GET /api/settings/public không cần token & không lộ khóa nội bộ
def test_1_public_settings_no_token_and_no_internal_leak(settings_env):
    client, store, _ = settings_env
    store.app_settings["company_name"] = {"setting_value": "Công ty ABC", "updated_by": 1}
    store.app_settings["email"] = {"setting_value": "internal@abc.vn", "updated_by": 1}
    store.app_settings["phone"] = {"setting_value": "0901234567", "updated_by": 1}
    store.app_settings["address"] = {"setting_value": "123 Đường Nội Bộ", "updated_by": 1}

    res = client.get("/api/settings/public")
    assert res.status_code == 200
    data = res.json()["data"]
    assert set(data.keys()) == {"company_name", "company_short_name", "tagline", "logo_url", "default_theme"}
    assert data["company_name"] == "Công ty ABC"
    assert data["default_theme"] == "modern"
    for secret_key in ("address", "phone", "email", "website"):
        assert secret_key not in data


# 2. RBAC, whitelist, validate và sysadmin (không có hồ sơ NV) vẫn sửa được
def test_2_settings_rbac_whitelist_validation_and_sysadmin(settings_env):
    client, store, _ = settings_env

    # GET /api/settings: không token -> 401; Employee/HR/Admin -> 200
    assert client.get("/api/settings").status_code == 401
    assert client.get("/api/settings", headers=EMP_HDR).status_code == 200
    assert client.get("/api/settings", headers=HR_HDR).status_code == 200

    # PUT /api/settings: không token -> 401; HR/Employee -> 403
    assert client.put("/api/settings", json={"company_name": "Hack"}).status_code == 401
    assert client.put("/api/settings", headers=HR_HDR, json={"company_name": "Hack"}).status_code == 403
    assert client.put("/api/settings", headers=EMP_HDR, json={"company_name": "Hack"}).status_code == 403

    # Validate sai email / phone / default_theme -> 422
    assert client.put("/api/settings", headers=ADMIN_HDR, json={"email": "not-an-email"}).status_code == 422
    assert client.put("/api/settings", headers=ADMIN_HDR, json={"phone": "abc"}).status_code == 422
    assert client.put("/api/settings", headers=ADMIN_HDR, json={"default_theme": "unknown_theme"}).status_code == 422

    # sysadmin (không có hồ sơ nhân viên) vẫn sửa được cài đặt; khóa lạ bị bỏ qua
    r_sys = client.put(
        "/api/settings",
        headers=SYSADMIN_HDR,
        json={
            "company_name": "Tập đoàn TechVN",
            "company_short_name": "TechVN",
            "email": "contact@techvn.vn",
            "phone": "028-3812-3456",
            "default_theme": "classic",
            "hacker_unknown_key": "evil",
            "logo_url": "/uploads/branding/fake.png",
        },
    )
    assert r_sys.status_code == 200
    saved = r_sys.json()["data"]
    assert saved["company_name"] == "Tập đoàn TechVN"
    assert saved["default_theme"] == "classic"
    assert "hacker_unknown_key" not in saved
    assert "hacker_unknown_key" not in store.app_settings
    assert saved["logo_url"] == ""  # logo_url không sửa trực tiếp qua PUT
    assert store.app_settings["company_name"]["updated_by"] == 99
    assert any(log["field"] == "setting:company_name" and log["user_id"] == 99 for log in store.change_logs)


# 3. Upload & Delete logo: chặn .exe giả .png, chặn .svg, chặn > 2MB, resize giữ tỉ lệ + RGBA, xóa logo cũ
def test_3_logo_upload_security_resize_transparent_cleanup_and_delete(settings_env):
    client, _, branding_dir = settings_env

    # HR/Employee không được upload
    body, ctype = _encode_multipart("file", "logo.png", "image/png", _make_png_bytes(100, 100))
    assert client.post_multipart("/api/settings/logo", body, ctype, headers=HR_HDR).status_code == 403

    # File .exe đổi đuôi .png -> bị từ chối (400)
    exe_body, exe_ctype = _encode_multipart("file", "malware.png", "image/png", b"MZ\x90\x00\x03\x00\x00\x00fake_pe_exe_binary")
    assert client.post_multipart("/api/settings/logo", exe_body, exe_ctype, headers=ADMIN_HDR).status_code == 400

    # File .svg -> bị từ chối (400)
    svg_body, svg_ctype = _encode_multipart("file", "logo.svg", "image/svg+xml", b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
    assert client.post_multipart("/api/settings/logo", svg_body, svg_ctype, headers=ADMIN_HDR).status_code == 400

    # File > 2MB -> bị từ chối (413)
    big_body, big_ctype = _encode_multipart("file", "huge.png", "image/png", b"\x89PNG\r\n\x1a\n" + (b"0" * (2 * 1024 * 1024 + 100)))
    assert client.post_multipart("/api/settings/logo", big_body, big_ctype, headers=ADMIN_HDR).status_code == 413

    # Ảnh hợp lệ 1000x500 có nền trong suốt (RGBA) -> resize giữ tỉ lệ 512x256, giữ RGBA, lưu branding
    png_1000 = _make_png_bytes(1000, 500, mode="RGBA", color=(0, 128, 255, 100))
    ok_body, ok_ctype = _encode_multipart("file", "brand.png", "image/png", png_1000)
    r1 = client.post_multipart("/api/settings/logo", ok_body, ok_ctype, headers=SYSADMIN_HDR)
    assert r1.status_code == 200
    d1 = r1.json()["data"]
    assert d1["logo_url"].startswith("/uploads/branding/logo_")
    assert d1["width"] == 512 and d1["height"] == 256
    file1 = os.path.join(str(branding_dir), os.path.basename(d1["logo_url"]))
    assert os.path.isfile(file1)
    with Image.open(file1) as saved_img:
        assert saved_img.size == (512, 256)
        assert saved_img.mode == "RGBA"

    # Upload logo thứ 2 -> file logo cũ bị xóa
    png_200 = _make_png_bytes(200, 200, mode="RGBA")
    ok2_body, ok2_ctype = _encode_multipart("file", "brand2.png", "image/png", png_200)
    r2 = client.post_multipart("/api/settings/logo", ok2_body, ok2_ctype, headers=ADMIN_HDR)
    assert r2.status_code == 200
    file2 = os.path.join(str(branding_dir), os.path.basename(r2.json()["data"]["logo_url"]))
    assert os.path.isfile(file2)
    assert not os.path.exists(file1)

    # DELETE /api/settings/logo -> xóa file2 và đặt logo_url = ""
    r_del = client.delete("/api/settings/logo", headers=ADMIN_HDR)
    assert r_del.status_code == 200
    assert r_del.json()["data"]["logo_url"] == ""
    assert not os.path.exists(file2)


# 4. Theme cá nhân: PUT /api/account/me/theme & trả về ở /api/account/me, /api/auth/me
def test_4_user_theme_preference_and_me_endpoints(settings_env):
    client, _, _ = settings_env

    # Không token -> 401
    assert client.put("/api/account/me/theme", json={"preferred_theme": "cyberpunk"}).status_code == 401

    # Theme không hợp lệ -> 422
    assert client.put("/api/account/me/theme", headers=EMP_HDR, json={"preferred_theme": "rainbow_999"}).status_code == 422

    # Theme hợp lệ -> 200, hiện ở cả /api/account/me và /api/auth/me
    r_set = client.put("/api/account/me/theme", headers=EMP_HDR, json={"preferred_theme": "cyberpunk"})
    assert r_set.status_code == 200
    assert r_set.json()["data"]["preferred_theme"] == "cyberpunk"

    assert client.get("/api/account/me", headers=EMP_HDR).json()["data"]["preferred_theme"] == "cyberpunk"
    assert client.get("/api/auth/me", headers=EMP_HDR).json()["user"]["preferred_theme"] == "cyberpunk"

    # Truyền null -> quay về mặc định công ty
    r_null = client.put("/api/account/me/theme", headers=EMP_HDR, json={"preferred_theme": None})
    assert r_null.status_code == 200
    assert r_null.json()["data"]["preferred_theme"] is None
    assert client.get("/api/account/me", headers=EMP_HDR).json()["data"]["preferred_theme"] is None
