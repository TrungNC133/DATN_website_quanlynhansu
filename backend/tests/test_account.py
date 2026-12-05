"""
Tests Giai đoạn 1 cho chức năng "Tài khoản của tôi" (/api/account) và Admin đặt lại mật khẩu (/api/users/{id}/reset-password):
1. GET /me không trả password hash, salary, work_schedule; che CCCD (4 số cuối); tài khoản không có employee vẫn trả được.
2. PUT /me bỏ qua trường ngoài whitelist (role, salary, department...); đổi họ tên đồng bộ cả users & employees; email trùng -> 409; SĐT sai -> 422; ghi account_change_logs.
3. POST /me/change-password: sai mật khẩu -> 400, sai 5 lần liên tiếp -> 429; mật khẩu yếu/ngắn/trùng username/trùng cũ -> 422; đổi đúng -> must_change_password=0, login mới OK (chỉ bằng username), login cũ fail, log không chứa mật khẩu.
4. POST/DELETE /me/avatar: .exe đổi tên .png -> 400; > 2MB -> 400; ảnh hợp lệ -> resize 256x256 webp, tên file do server đặt, đồng bộ users.avatar_url & employees.avatar; upload lần 2 xóa file cũ; DELETE xóa cả 2 cột và file.
5. Phân quyền: thiếu token -> 401; nhân viên A không sửa được B; reset-password chỉ Admin (HR/Employee -> 403, tự reset -> 400), mật khẩu tạm 10 ký tự != '123456', must_change_password=1.
"""
import copy
import io
import os
from typing import Any, Dict, List, Optional

import anyio.to_thread
import pytest
from fastapi import FastAPI
from PIL import Image

from backend.config.payroll_config import TEMP_PASSWORD_LENGTH
from backend.routers import account as account_module
from backend.routers import users_roles as users_roles_module
from backend.routers.users_roles import hash_password
from backend.tests.test_payroll import _AsgiResponse, _InProcessAsgiClient, _make_jwt


class _AccountAsgiClient(_InProcessAsgiClient):
    def delete(self, url: str, *, headers: Optional[Dict[str, str]] = None) -> _AsgiResponse:
        return self.request("DELETE", url, headers=headers)

    def post_multipart(
        self,
        url: str,
        *,
        field_name: str,
        filename: str,
        content_type: str,
        content: bytes,
        headers: Optional[Dict[str, str]] = None,
    ) -> _AsgiResponse:
        boundary = "----AntigravityBoundary7MA4YWxkTrZu0gW"
        body = (
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="{field_name}"; filename="{filename}"\r\n'
            f"Content-Type: {content_type}\r\n\r\n"
        ).encode("utf-8") + content + f"\r\n--{boundary}--\r\n".encode("utf-8")

        raw_headers = [
            (b"host", b"testserver"),
            (b"content-type", f"multipart/form-data; boundary={boundary}".encode("utf-8")),
            (b"content-length", str(len(body)).encode("utf-8")),
        ]
        if headers:
            for k, v in headers.items():
                raw_headers.append((k.lower().encode("latin-1"), v.encode("utf-8")))

        scope = {
            "type": "http",
            "asgi": {"version": "3.0"},
            "http_version": "1.1",
            "method": "POST",
            "scheme": "http",
            "path": url,
            "raw_path": url.encode("utf-8"),
            "query_string": b"",
            "headers": raw_headers,
            "client": ("127.0.0.1", 12345),
            "server": ("testserver", 80),
        }

        sent = False
        status_holder = [500]
        chunks: List[bytes] = []

        async def receive():
            nonlocal sent
            if not sent:
                sent = True
                return {"type": "http.request", "body": body, "more_body": False}
            return {"type": "http.disconnect"}

        async def send(message):
            if message["type"] == "http.response.start":
                status_holder[0] = message["status"]
            elif message["type"] == "http.response.body":
                chunks.append(message.get("body", b""))

        coro = self.app(scope, receive, send)
        try:
            while True:
                coro.send(None)
        except StopIteration:
            pass
        return _AsgiResponse(status_holder[0], b"".join(chunks))


class AccountStore:
    def __init__(self) -> None:
        self.roles: Dict[int, Dict[str, Any]] = {
            1: {"id": 1, "role_name": "Admin", "permissions": "[]"},
            2: {"id": 2, "role_name": "HR", "permissions": "[]"},
            3: {"id": 3, "role_name": "Employee", "permissions": "[]"},
        }
        self.users: Dict[int, Dict[str, Any]] = {
            # Admin KHÔNG có bản ghi employees
            1: {
                "id": 1,
                "employee_name": "Super Admin",
                "department": "CEO",
                "username": "admin",
                "password": hash_password("AdminPass123!"),
                "role_id": 1,
                "hire_date": "2020-01-01",
                "must_change_password": 0,
                "avatar_url": None,
            },
            # HR có bản ghi employees
            2: {
                "id": 2,
                "employee_name": "Trần HR",
                "department": "HR",
                "username": "hr01",
                "password": hash_password("HrPass123!"),
                "role_id": 2,
                "hire_date": "2022-05-01",
                "must_change_password": 0,
                "avatar_url": None,
            },
            # Employee A có bản ghi employees + must_change_password=1
            3: {
                "id": 3,
                "employee_name": "Nguyễn Văn A",
                "department": "Developer",
                "username": "nguyenvana",
                "password": hash_password("TempInit99!"),
                "role_id": 3,
                "hire_date": "2024-03-01",
                "must_change_password": 1,
                "avatar_url": None,
            },
        }
        self.employees: Dict[int, Dict[str, Any]] = {
            20: {
                "id": 20,
                "user_id": 2,
                "employee_code": "HR001",
                "full_name": "Trần HR",
                "avatar": None,
                "personal_email": "hr.other@example.com",
                "company_email": "hr@hrm.vn",
                "phone": "0912345678",
                "address": "Hà Nội",
                "department": "HR",
                "position": "Chuyên viên HR",
                "gender": "Nữ",
                "birth_date": "1995-04-10",
                "hire_date": "2022-05-01",
                "salary": 15_000_000,
                "work_schedule": "Thứ 2-6: 8:00-17:00",
                "status": "Đang làm việc",
                "cccd_number": "001095001122",
            },
            30: {
                "id": 30,
                "user_id": 3,
                "employee_code": "DEV001",
                "full_name": "Nguyễn Văn A",
                "avatar": None,
                "personal_email": "vana@example.com",
                "company_email": "vana@hrm.vn",
                "phone": "0987654321",
                "address": "Quận 1, TP.HCM",
                "department": "Developer",
                "position": "Backend Dev",
                "gender": "Nam",
                "birth_date": "1998-06-20",
                "hire_date": "2024-03-01",
                "salary": 20_000_000,
                "work_schedule": "Thứ 2-6: 8:00-17:00",
                "status": "Đang làm việc",
                "cccd_number": "079098004567",
            },
        }
        self.contracts: Dict[int, Dict[str, Any]] = {
            1: {
                "id": 1,
                "employee_id": 30,
                "contract_type": "Chính thức",
                "status": "Có hiệu lực",
            }
        }
        self.change_logs: List[Dict[str, Any]] = []

    def snapshot(self) -> Dict[str, Any]:
        return copy.deepcopy(
            {
                "users": self.users,
                "employees": self.employees,
                "change_logs": self.change_logs,
            }
        )

    def restore(self, snap: Dict[str, Any]) -> None:
        self.users = snap["users"]
        self.employees = snap["employees"]
        self.change_logs = snap["change_logs"]


class AccountCursor:
    def __init__(self, store: AccountStore) -> None:
        self.store = store
        self._one: Optional[Dict[str, Any]] = None
        self._all: List[Dict[str, Any]] = []

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def execute(self, sql: str, params: tuple = ()) -> None:
        q = " ".join(sql.split())
        self._one = None
        self._all = []

        if q.startswith("SELECT * FROM `roles`"):
            self._all = [dict(r) for r in self.store.roles.values()]
            return

        if q.startswith("SELECT u.`id`, u.`employee_name`"):
            uid = int(params[0])
            u = self.store.users.get(uid)
            if u:
                row = dict(u)
                row["role_name"] = self.store.roles.get(int(u["role_id"]), {}).get("role_name", "Employee")
                self._one = row
            return

        if q.startswith("SELECT u.*, r.role_name FROM `users` u LEFT JOIN `roles` r"):
            search_vals = [str(p).lower() for p in params]
            for u in self.store.users.values():
                if u["username"].lower() in search_vals:
                    row = dict(u)
                    row["role_name"] = self.store.roles.get(int(u["role_id"]), {}).get("role_name", "Employee")
                    self._one = row
                    return
            return

        if q.startswith("SELECT `id`, `employee_name`, `username` FROM `users` WHERE `id` = %s"):
            u = self.store.users.get(int(params[0]))
            self._one = dict(u) if u else None
            return

        if q.startswith("SELECT `id`, `username`, `password` FROM `users` WHERE `id` = %s"):
            u = self.store.users.get(int(params[0]))
            self._one = dict(u) if u else None
            return

        if q.startswith("SELECT `id`, `username`, `employee_name` FROM `users` WHERE `id` = %s"):
            u = self.store.users.get(int(params[0]))
            self._one = dict(u) if u else None
            return

        if q.startswith("SELECT `avatar_url` FROM `users` WHERE `id` = %s"):
            u = self.store.users.get(int(params[0]))
            self._one = {"avatar_url": u.get("avatar_url")} if u else None
            return

        if q.startswith("SELECT `employee_name`, `must_change_password`, `avatar_url` FROM `users` WHERE `id` = %s"):
            u = self.store.users.get(int(params[0]))
            self._one = dict(u) if u else None
            return

        if q.startswith("SELECT `id`, `employee_code`, `full_name`") or q.startswith(
            "SELECT `id`, `full_name`, `phone`, `personal_email`"
        ):
            uid = int(params[0])
            for e in self.store.employees.values():
                if e.get("user_id") == uid:
                    self._one = dict(e)
                    return
            return

        if q.startswith("SELECT `id` FROM `employees` WHERE LOWER(`personal_email`) = LOWER(%s) AND `id` != %s"):
            email_l, exclude_id = str(params[0]).lower(), int(params[1])
            for e in self.store.employees.values():
                if int(e["id"]) != exclude_id and str(e.get("personal_email") or "").lower() == email_l:
                    self._one = {"id": e["id"]}
                    return
            return

        if q.startswith("SELECT `contract_type`, `status` FROM `contracts` WHERE `employee_id` = %s"):
            eid = int(params[0])
            matches = sorted(
                [c for c in self.store.contracts.values() if int(c["employee_id"]) == eid],
                key=lambda x: x["id"],
                reverse=True,
            )
            self._one = dict(matches[0]) if matches else None
            return

        if q.startswith("UPDATE `users` SET `employee_name` = %s WHERE `id` = %s"):
            self.store.users[int(params[1])]["employee_name"] = params[0]
            return

        if q.startswith("UPDATE `users` SET `password` = %s, `must_change_password` = 0 WHERE `id` = %s"):
            u = self.store.users[int(params[1])]
            u["password"] = params[0]
            u["must_change_password"] = 0
            return

        if q.startswith("UPDATE `users` SET `password` = %s, `must_change_password` = 1 WHERE `id` = %s"):
            u = self.store.users[int(params[1])]
            u["password"] = params[0]
            u["must_change_password"] = 1
            return

        if q.startswith("UPDATE `users` SET `avatar_url` = %s WHERE `id` = %s"):
            self.store.users[int(params[1])]["avatar_url"] = params[0]
            return

        if q.startswith("UPDATE `users` SET `avatar_url` = NULL WHERE `id` = %s"):
            self.store.users[int(params[0])]["avatar_url"] = None
            return

        if q.startswith("UPDATE `employees` SET `full_name` = %s WHERE `id` = %s"):
            self.store.employees[int(params[1])]["full_name"] = params[0]
            return

        if q.startswith("UPDATE `employees` SET `avatar` = %s WHERE `user_id` = %s"):
            for e in self.store.employees.values():
                if e.get("user_id") == int(params[1]):
                    e["avatar"] = params[0]
            return

        if q.startswith("UPDATE `employees` SET `avatar` = NULL WHERE `user_id` = %s"):
            for e in self.store.employees.values():
                if e.get("user_id") == int(params[0]):
                    e["avatar"] = None
            return

        if q.startswith("UPDATE `employees` SET ") and " WHERE `id` = %s" in q:
            eid = int(params[-1])
            emp = self.store.employees[eid]
            set_part = q[len("UPDATE `employees` SET ") : q.index(" WHERE `id` = %s")]
            cols = [seg.split("=")[0].strip().strip("`") for seg in set_part.split(",")]
            for col, val in zip(cols, params[:-1]):
                emp[col] = val
            return

        if q.startswith("INSERT INTO `account_change_logs`"):
            uid, field, old_v, new_v, ip = params
            self.store.change_logs.append(
                {
                    "user_id": int(uid),
                    "field": field,
                    "old_value": old_v,
                    "new_value": new_v,
                    "ip": ip,
                }
            )
            return

        raise AssertionError(f"Unsupported SQL in AccountCursor: {q}")

    def fetchone(self):
        return self._one

    def fetchall(self):
        return list(self._all)


class AccountConnection:
    def __init__(self, store: AccountStore) -> None:
        self.store = store
        self._snapshot = store.snapshot()

    def autocommit(self, flag: bool) -> None:
        if not flag:
            self._snapshot = self.store.snapshot()

    def cursor(self) -> AccountCursor:
        return AccountCursor(self.store)

    def commit(self) -> None:
        self._snapshot = self.store.snapshot()

    def rollback(self) -> None:
        self.store.restore(self._snapshot)

    def close(self) -> None:
        pass


@pytest.fixture
def account_env(monkeypatch, tmp_path):
    store = AccountStore()
    account_module.clear_password_rate_limit()
    avatar_dir = tmp_path / "avatars"
    avatar_dir.mkdir(parents=True, exist_ok=True)

    app = FastAPI()
    app.include_router(account_module.router)
    app.include_router(account_module.admin_users_router)
    app.include_router(users_roles_module.router)

    monkeypatch.setattr(account_module, "get_db", lambda: AccountConnection(store))
    monkeypatch.setattr(account_module, "AVATAR_UPLOAD_DIR", str(avatar_dir))
    monkeypatch.setattr(users_roles_module, "get_db", lambda: AccountConnection(store))
    monkeypatch.setattr(users_roles_module, "ensure_roles_and_users_seed", lambda conn: None)

    async def _inline_run_sync(func, *args, **kwargs):
        return func(*args)

    monkeypatch.setattr(anyio.to_thread, "run_sync", _inline_run_sync)
    return _AccountAsgiClient(app), store, avatar_dir


def _auth_header(user_id: int, username: str, emp_name: str, role_id: int, role_name: str) -> Dict[str, str]:
    tok = _make_jwt(user_id=user_id, username=username, employee_name=emp_name, role_id=role_id, role_name=role_name)
    return {"Authorization": f"Bearer {tok}"}


# 1. GET /me không trả password hash / salary / work_schedule; che CCCD; Admin không có employee vẫn hoạt động
def test_1_get_me_security_and_no_employee_account(account_env):
    client, _, _ = account_env

    # Employee có bản ghi employees
    r_emp = client.get("/api/account/me", headers=_auth_header(3, "nguyenvana", "Nguyễn Văn A", 3, "Employee"))
    assert r_emp.status_code == 200
    body_str = str(r_emp.json())
    assert "password" not in r_emp.json()["data"]
    assert "salary" not in r_emp.json()["data"]["readonly"]
    assert "work_schedule" not in r_emp.json()["data"]["readonly"]
    assert "079098004567" not in body_str
    assert r_emp.json()["data"]["readonly"]["cccd_masked"] == "********4567"
    assert r_emp.json()["data"]["readonly"]["contract_type"] == "Chính thức"
    assert r_emp.json()["data"]["has_employee_profile"] is True

    # Admin KHÔNG có bản ghi employees
    r_admin = client.get("/api/account/me", headers=_auth_header(1, "admin", "Super Admin", 1, "Admin"))
    assert r_admin.status_code == 200
    adm_data = r_admin.json()["data"]
    assert adm_data["has_employee_profile"] is False
    assert adm_data["username"] == "admin"
    assert adm_data["editable"]["full_name"] == "Super Admin"


# 2. PUT /me whitelist, đồng bộ họ tên 2 bảng, email trùng 409, SĐT sai 422, ghi change log
def test_2_put_me_whitelist_sync_validation_and_logs(account_env):
    client, store, _ = account_env
    headers = _auth_header(3, "nguyenvana", "Nguyễn Văn A", 3, "Employee")

    # Gửi cả trường hợp lệ + trường ngoài whitelist (role_id, salary, department, status, cccd_number)
    resp = client.put(
        "/api/account/me",
        headers=headers,
        json={
            "full_name": "Nguyễn Văn An",
            "phone": "0912345679",
            "address": "Quận 7, TP.HCM",
            "role_id": 1,
            "role_name": "Admin",
            "salary": 999_000_000,
            "department": "CEO",
            "status": "Đã nghỉ việc",
            "cccd_number": "999999999999",
        },
    )
    assert resp.status_code == 200
    # Đồng bộ họ tên cả 2 bảng
    assert store.users[3]["employee_name"] == "Nguyễn Văn An"
    assert store.employees[30]["full_name"] == "Nguyễn Văn An"
    # Trường ngoài whitelist KHÔNG thay đổi
    assert store.users[3]["role_id"] == 3
    assert store.employees[30]["salary"] == 20_000_000
    assert store.employees[30]["department"] == "Developer"
    assert store.employees[30]["status"] == "Đang làm việc"
    assert store.employees[30]["cccd_number"] == "079098004567"
    # Có ghi change log
    logged_fields = {lg["field"] for lg in store.change_logs if lg["user_id"] == 3}
    assert {"full_name", "phone", "address"}.issubset(logged_fields)

    # Email trùng với nhân viên khác -> 409
    r_dup = client.put(
        "/api/account/me",
        headers=headers,
        json={"personal_email": "hr.other@example.com"},
    )
    assert r_dup.status_code == 409

    # SĐT sai định dạng -> 422
    r_phone = client.put(
        "/api/account/me",
        headers=headers,
        json={"phone": "12345"},
    )
    assert r_phone.status_code == 422


# 3. Đổi mật khẩu: sai -> 400, 5 lần -> 429, yếu -> 422, đúng -> must_change_password=0 + login mới OK + log không chứa mật khẩu
def test_3_change_password_rate_limit_strength_and_login(account_env):
    client, store, _ = account_env
    headers = _auth_header(3, "nguyenvana", "Nguyễn Văn A", 3, "Employee")

    # 4 lần sai đầu trả 400, lần thứ 5 trả 429
    for i in range(4):
        r = client.post(
            "/api/account/me/change-password",
            headers=headers,
            json={"current_password": "WrongPassword!", "new_password": "StrongNew#2026", "confirm_password": "StrongNew#2026"},
        )
        assert r.status_code == 400
    r_5th = client.post(
        "/api/account/me/change-password",
        headers=headers,
        json={"current_password": "WrongPassword!", "new_password": "StrongNew#2026", "confirm_password": "StrongNew#2026"},
    )
    assert r_5th.status_code == 429

    # Xóa rate limit để test kiểm tra độ mạnh mật khẩu
    account_module.clear_password_rate_limit(3)
    for bad_pw in ("short1", "12345678", "Mynguyenvana99", "TempInit99!"):
        r_bad = client.post(
            "/api/account/me/change-password",
            headers=headers,
            json={"current_password": "TempInit99!", "new_password": bad_pw, "confirm_password": bad_pw},
        )
        assert r_bad.status_code == 422

    # Đổi mật khẩu hợp lệ
    r_ok = client.post(
        "/api/account/me/change-password",
        headers=headers,
        json={"current_password": "TempInit99!", "new_password": "MySecret#2026!", "confirm_password": "MySecret#2026!"},
    )
    assert r_ok.status_code == 200
    assert store.users[3]["must_change_password"] == 0

    # Log KHÔNG chứa mật khẩu cũ hay mới
    for lg in store.change_logs:
        assert "TempInit99!" not in str(lg)
        assert "MySecret#2026!" not in str(lg)
    assert any(lg["field"] == "password" and lg["new_value"] == "đã đổi" for lg in store.change_logs)

    # Đăng nhập bằng mật khẩu mới OK, mật khẩu cũ fail, và đăng nhập bằng employee_name bị từ chối
    r_login_new = client.post("/api/auth/login", json={"username": "NGUYENVANA", "password": "MySecret#2026!"})
    assert r_login_new.status_code == 200
    assert r_login_new.json()["must_change_password"] is False

    r_login_old = client.post("/api/auth/login", json={"username": "nguyenvana", "password": "TempInit99!"})
    assert r_login_old.status_code == 401

    r_login_name = client.post("/api/auth/login", json={"username": "Nguyễn Văn A", "password": "MySecret#2026!"})
    assert r_login_name.status_code == 401


# 4. Avatar: .exe đổi tên .png -> 400; > 2MB -> 400; ảnh hợp lệ -> 256x256 webp, tên do server đặt, xóa file cũ, DELETE xóa cả 2 cột
def test_4_avatar_upload_validation_resize_webp_and_delete(account_env):
    client, store, avatar_dir = account_env
    headers = _auth_header(3, "nguyenvana", "Nguyễn Văn A", 3, "Employee")

    # Giả mạo .exe đổi tên thành .png -> từ chối
    r_fake = client.post_multipart(
        "/api/account/me/avatar",
        field_name="file",
        filename="malware.png",
        content_type="image/png",
        content=b"MZ\x90\x00fake-exe-binary-content",
        headers=headers,
    )
    assert r_fake.status_code == 400

    # File quá 2MB -> từ chối
    r_big = client.post_multipart(
        "/api/account/me/avatar",
        field_name="file",
        filename="huge.png",
        content_type="image/png",
        content=b"A" * (2 * 1024 * 1024 + 100),
        headers=headers,
    )
    assert r_big.status_code == 400

    # Tạo ảnh PNG hợp lệ kích thước 400x200
    buf = io.BytesIO()
    Image.new("RGB", (400, 200), color=(20, 120, 220)).save(buf, format="PNG")
    png_bytes = buf.getvalue()

    r_up1 = client.post_multipart(
        "/api/account/me/avatar",
        field_name="file",
        filename="../../my_client_name.png",
        content_type="image/png",
        content=png_bytes,
        headers=headers,
    )
    assert r_up1.status_code == 200
    url1 = r_up1.json()["avatar_url"]
    assert url1.startswith("/uploads/avatars/user_3_")
    assert url1.endswith(".webp")
    assert "my_client_name" not in url1
    # Đồng bộ cả users.avatar_url và employees.avatar
    assert store.users[3]["avatar_url"] == url1
    assert store.employees[30]["avatar"] == url1

    file1 = avatar_dir / os.path.basename(url1)
    assert file1.is_file()
    with Image.open(file1) as saved_img:
        assert saved_img.format == "WEBP"
        assert saved_img.size == (256, 256)

    # Upload lần 2 -> xóa file cũ
    r_up2 = client.post_multipart(
        "/api/account/me/avatar",
        field_name="file",
        filename="second.png",
        content_type="image/png",
        content=png_bytes,
        headers=headers,
    )
    assert r_up2.status_code == 200
    url2 = r_up2.json()["avatar_url"]
    file2 = avatar_dir / os.path.basename(url2)
    assert file2.is_file()
    assert not file1.exists()

    # DELETE /me/avatar -> xóa cả file lẫn 2 cột
    r_del = client.delete("/api/account/me/avatar", headers=headers)
    assert r_del.status_code == 200
    assert store.users[3]["avatar_url"] is None
    assert store.employees[30]["avatar"] is None
    assert not file2.exists()


# 5. Phân quyền: thiếu token 401; nhân viên A không sửa được B; reset-password chỉ Admin (HR/Emp 403, tự reset 400)
def test_5_rbac_isolation_and_admin_reset_password(account_env):
    client, store, _ = account_env

    # Không có token -> 401
    assert client.get("/api/account/me").status_code == 401
    assert client.post("/api/users/3/reset-password").status_code == 401

    # Nhân viên A gửi kèm user_id của B trong PUT /me -> chỉ sửa A, B không đổi
    emp_headers = _auth_header(3, "nguyenvana", "Nguyễn Văn A", 3, "Employee")
    r_iso = client.put(
        "/api/account/me",
        headers=emp_headers,
        json={"user_id": 2, "employee_id": 20, "full_name": "Tên Mới Của A"},
    )
    assert r_iso.status_code == 200
    assert store.users[3]["employee_name"] == "Tên Mới Của A"
    assert store.users[2]["employee_name"] == "Trần HR"
    assert store.employees[20]["full_name"] == "Trần HR"

    # HR & Employee gọi reset-password -> 403
    hr_headers = _auth_header(2, "hr01", "Trần HR", 2, "HR")
    assert client.post("/api/users/3/reset-password", headers=hr_headers).status_code == 403
    assert client.post("/api/users/2/reset-password", headers=emp_headers).status_code == 403

    # Admin tự reset chính mình -> 400
    admin_headers = _auth_header(1, "admin", "Super Admin", 1, "Admin")
    assert client.post("/api/users/1/reset-password", headers=admin_headers).status_code == 400

    # Admin reset mật khẩu cho Employee -> 200, mật khẩu tạm 10 ký tự != '123456', must_change_password=1
    store.users[3]["must_change_password"] = 0
    r_reset = client.post("/api/users/3/reset-password", headers=admin_headers)
    assert r_reset.status_code == 200
    temp_pw = r_reset.json()["temp_password"]
    assert len(temp_pw) == TEMP_PASSWORD_LENGTH
    assert temp_pw != "123456"
    assert store.users[3]["must_change_password"] == 1

    # Log không chứa mật khẩu tạm
    for lg in store.change_logs:
        assert temp_pw not in str(lg)

    # Đăng nhập bằng mật khẩu tạm vừa reset -> thành công + must_change_password = True
    r_login = client.post("/api/auth/login", json={"username": "nguyenvana", "password": temp_pw})
    assert r_login.status_code == 200
    assert r_login.json()["must_change_password"] is True
