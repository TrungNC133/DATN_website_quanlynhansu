"""
Tests Giai đoạn 2 (Đợt A & Đợt B) — Siết phân quyền RBAC toàn hệ thống:
1. Thiếu token trả 401 trên mọi endpoint bảo vệ.
2. Nhân viên gọi endpoint Admin/HR trả 403.
3. HR gọi được endpoint admin_or_hr nhưng bị 403 ở endpoint admin_only (xóa NV, xóa HĐ, quản lý users/roles); Admin gọi được.
4. Endpoint công khai (GET /api/jobs/ chỉ trả Active, GET /api/jobs/{slug}, POST /api/auth/register ép role Employee không tạo được Admin/HR, POST /api/candidates/submit-with-ai) không yêu cầu token.
5. Cách ly dữ liệu cá nhân & chống giả mạo user_id:
   - Chấm công: gửi user_id người khác vẫn chỉ chấm & xem cho chính mình.
   - Nghỉ phép: gửi user_id người khác vẫn chỉ tạo/xem của mình; hủy đơn người khác -> 403; cấm tự duyệt; đơn của HR chỉ Admin duyệt.
"""
import copy
from typing import Any, Dict, List, Optional

import anyio.to_thread
import pytest
from fastapi import FastAPI

from backend.routers import (
    analytics as analytics_module,
    attendances as attendances_module,
    candidates as candidates_module,
    contracts as contracts_module,
    departments as departments_module,
    employees as employees_module,
    interviews as interviews_module,
    job_postings as jobs_module,
    leaves as leaves_module,
    users_roles as users_roles_module,
)
from backend.tests.test_payroll import _InProcessAsgiClient, _make_jwt


class _RbacAsgiClient(_InProcessAsgiClient):
    def delete(self, url: str, *, headers: Optional[Dict[str, str]] = None):
        return self.request("DELETE", url, headers=headers)

    def patch(self, url: str, *, headers: Optional[Dict[str, str]] = None, json: Any = None):
        return self.request("PATCH", url, headers=headers, json=json)


class _SimpleCursor:
    def __init__(self, store: "RbacStore") -> None:
        self.store = store
        self._one: Optional[Dict[str, Any]] = None
        self._all: List[Dict[str, Any]] = []
        self.lastrowid: int = 0

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def execute(self, sql: str, params: tuple = ()) -> None:
        q = " ".join(sql.split())
        self._one = None
        self._all = []

        # job_postings
        if "FROM job_postings WHERE status = 'Active'" in q:
            self._all = [dict(j) for j in self.store.jobs if j["status"] == "Active"]
            return
        if "FROM job_postings ORDER BY id DESC" in q:
            self._all = [dict(j) for j in self.store.jobs]
            return
        if "FROM job_postings WHERE slug = %s AND status = 'Active'" in q:
            slug = params[0]
            found = next((j for j in self.store.jobs if j["slug"] == slug and j["status"] == "Active"), None)
            self._one = dict(found) if found else None
            return
        if "FROM job_postings WHERE id = %s" in q:
            jid = int(params[0])
            found = next((j for j in self.store.jobs if j["id"] == jid), None)
            self._one = dict(found) if found else None
            return

        # candidates
        if "FROM candidates WHERE 1=1" in q:
            self._all = []
            return
        if q.startswith("INSERT INTO candidates"):
            self.lastrowid = 99
            return

        # contracts
        if q.startswith("DELETE FROM contracts WHERE id = %s"):
            return
        if "FROM contracts" in q:
            self._all = []
            return

        # leaves
        if "SELECT `id` FROM `employees` WHERE `user_id` = %s" in q:
            uid = int(params[0])
            self._one = {"id": uid + 100} if uid in self.store.users else None
            return
        if "FROM `payroll_periods` WHERE `month` = %s AND `year` = %s" in q:
            self._one = None
            return
        if q.startswith("SELECT * FROM `leave_requests` WHERE `id` = %s") or q.startswith(
            "SELECT user_id, status, start_date, end_date FROM `leave_requests` WHERE `id` = %s"
        ) or q.startswith("SELECT id, user_id, status, start_date, end_date FROM `leave_requests` WHERE `id` = %s"):
            rid = int(params[0])
            row = self.store.leave_requests.get(rid)
            self._one = dict(row) if row else None
            return
        if "FROM `users` u LEFT JOIN `roles` r ON u.`role_id` = r.`id` WHERE u.`id` = %s" in q:
            uid = int(params[0])
            u = self.store.users.get(uid)
            if u:
                rname = {1: "Admin", 2: "HR", 3: "Employee"}.get(u["role_id"], "Employee")
                self._one = {"role_id": u["role_id"], "role_name": rname}
            return
        if q.startswith("UPDATE `leave_requests` SET `status` = 'Approved'"):
            approver_id, rid = params
            self.store.leave_requests[int(rid)]["status"] = "Approved"
            self.store.leave_requests[int(rid)]["approved_by"] = int(approver_id)
            return
        if q.startswith("UPDATE `leave_requests` SET `status` = 'Rejected'"):
            approver_id, rid = params
            self.store.leave_requests[int(rid)]["status"] = "Rejected"
            self.store.leave_requests[int(rid)]["approved_by"] = int(approver_id)
            return
        if q.startswith("SELECT * FROM `leave_balances` WHERE `user_id` = %s AND `year` = %s"):
            self._one = {"user_id": int(params[0]), "year": int(params[1]), "total_days": 12.0, "used_days": 0.0}
            return
        if q.startswith("UPDATE `leave_balances`") or q.startswith("INSERT INTO `leave_balances`"):
            return
        if q.startswith("INSERT INTO `leave_requests`"):
            uid, lt_id, s_date, e_date, reason = params
            rid = self.store._next_leave_id
            self.store._next_leave_id += 1
            self.store.leave_requests[rid] = {
                "id": rid,
                "user_id": int(uid),
                "leave_type_id": int(lt_id),
                "start_date": s_date,
                "end_date": e_date,
                "reason": reason,
                "status": "Pending",
                "approved_by": None,
            }
            self.lastrowid = rid
            return
        if q.startswith("DELETE FROM `leave_requests` WHERE `id` = %s"):
            self.store.leave_requests.pop(int(params[0]), None)
            return
        if "FROM `leave_requests` lr JOIN `users` u" in q:
            if "WHERE lr.user_id = %s" in q:
                uid = int(params[0])
                self._all = [dict(r) for r in self.store.leave_requests.values() if r["user_id"] == uid]
            else:
                self._all = [dict(r) for r in self.store.leave_requests.values()]
            return

    def fetchone(self):
        return self._one

    def fetchall(self):
        return list(self._all)


class _SimpleConn:
    def __init__(self, store: "RbacStore") -> None:
        self.store = store

    def autocommit(self, flag: bool) -> None:
        pass

    def cursor(self):
        return _SimpleCursor(self.store)

    def commit(self) -> None:
        pass

    def rollback(self) -> None:
        pass

    def close(self) -> None:
        pass


class RbacStore:
    def __init__(self) -> None:
        self.jobs = [
            {
                "id": 1,
                "slug": "backend-dev-1",
                "title": "Backend Dev",
                "department": "Developer",
                "status": "Active",
                "must_have": '["Python", "SQL", "FastAPI"]',
                "nice_to_have": "[]",
                "min_experience_years": 1,
            },
            {
                "id": 2,
                "slug": "secret-draft-2",
                "title": "Draft Job",
                "department": "HR",
                "status": "Draft",
                "must_have": '["A", "B", "C"]',
                "nice_to_have": "[]",
                "min_experience_years": 0,
            },
        ]
        self.users = {
            1: {"id": 1, "role_id": 1, "username": "admin"},
            3: {"id": 3, "role_id": 2, "username": "hr01"},
            4: {"id": 4, "role_id": 2, "username": "hr02"},
            6: {"id": 6, "role_id": 3, "username": "emp_a"},
            7: {"id": 7, "role_id": 3, "username": "emp_b"},
        }
        self.leave_requests: Dict[int, Dict[str, Any]] = {
            10: {
                "id": 10,
                "user_id": 3,  # Đơn của HR #3
                "leave_type_id": 1,
                "start_date": "2026-12-01",
                "end_date": "2026-12-01",
                "reason": "HR nghỉ phép",
                "status": "Pending",
                "approved_by": None,
            },
            11: {
                "id": 11,
                "user_id": 4,  # Đơn của HR #4
                "leave_type_id": 1,
                "start_date": "2026-12-02",
                "end_date": "2026-12-02",
                "reason": "HR 2 nghỉ phép",
                "status": "Pending",
                "approved_by": None,
            },
            12: {
                "id": 12,
                "user_id": 7,  # Đơn của Employee B (#7)
                "leave_type_id": 1,
                "start_date": "2026-12-03",
                "end_date": "2026-12-03",
                "reason": "Emp B nghỉ",
                "status": "Pending",
                "approved_by": None,
            },
        }
        self._next_leave_id = 20


@pytest.fixture
def rbac_env(monkeypatch):
    store = RbacStore()
    app = FastAPI()
    for mod in (
        attendances_module,
        leaves_module,
        employees_module,
        contracts_module,
        users_roles_module,
        departments_module,
        interviews_module,
        analytics_module,
        jobs_module,
        candidates_module,
    ):
        app.include_router(mod.router)

    # Dùng in-memory / fake DB để test không cần MySQL thật
    orig_seed_att = copy.deepcopy(attendances_module.SEED_ATTENDANCES)
    orig_seed_users = copy.deepcopy(users_roles_module.SEED_USERS)
    monkeypatch.setattr(attendances_module, "SEED_ATTENDANCES", orig_seed_att)
    monkeypatch.setattr(users_roles_module, "SEED_USERS", orig_seed_users)

    monkeypatch.setattr(attendances_module, "get_db", lambda: None)
    monkeypatch.setattr(employees_module, "get_db", lambda: None)
    monkeypatch.setattr(contracts_module, "get_db", lambda: _SimpleConn(store))
    monkeypatch.setattr(contracts_module, "ensure_contracts_table_and_seed", lambda conn: None)
    monkeypatch.setattr(users_roles_module, "get_db", lambda: None)
    monkeypatch.setattr(departments_module, "get_db", lambda: None)
    monkeypatch.setattr(interviews_module, "get_db", lambda: None)
    monkeypatch.setattr(analytics_module, "get_db", lambda: _SimpleConn(store))
    monkeypatch.setattr(leaves_module, "get_db", lambda: _SimpleConn(store))
    monkeypatch.setattr(jobs_module, "get_db", lambda: _SimpleConn(store))
    monkeypatch.setattr(candidates_module, "get_db", lambda: _SimpleConn(store))

    async def _inline_run_sync(func, *args, **kwargs):
        return func(*args)

    monkeypatch.setattr(anyio.to_thread, "run_sync", _inline_run_sync)
    return _RbacAsgiClient(app), store


def _hdr(uid: int, uname: str, role_id: int, role_name: str) -> Dict[str, str]:
    tok = _make_jwt(user_id=uid, username=uname, employee_name=uname, role_id=role_id, role_name=role_name)
    return {"Authorization": f"Bearer {tok}"}


ADMIN_HDR = _hdr(1, "admin", 1, "Admin")
HR_HDR = _hdr(3, "hr01", 2, "HR")
EMP_A_HDR = _hdr(6, "emp_a", 3, "Employee")
EMP_B_HDR = _hdr(7, "emp_b", 3, "Employee")


# 1. Thiếu token trả 401; Nhân viên gọi endpoint Admin/HR trả 403
def test_1_unauthenticated_401_and_employee_403(rbac_env):
    client, _ = rbac_env

    admin_or_hr_endpoints = [
        ("GET", "/api/employees"),
        ("GET", "/api/contracts"),
        ("GET", "/api/contracts/stats"),
        ("GET", "/api/departments/"),
        ("GET", "/api/interviews"),
        ("GET", "/api/analytics/kpi"),
        ("GET", "/api/jobs/all"),
        ("GET", "/api/candidates/"),
        ("GET", "/api/leaves/requests"),
        ("GET", "/api/attendances/monthly-report"),
    ]
    for method, url in admin_or_hr_endpoints:
        assert client.request(method, url).status_code == 401, f"Missing token should 401 on {url}"
        assert client.request(method, url, headers=EMP_A_HDR).status_code == 403, f"Employee should 403 on {url}"

    # Các endpoint cá nhân không có token -> 401
    assert client.get("/api/attendances/today/me").status_code == 401
    assert client.post("/api/attendances/check-in", json={}).status_code == 401
    assert client.get("/api/leaves/my-requests/me").status_code == 401


# 2. HR gọi được admin_or_hr nhưng bị 403 ở admin_only; Admin gọi được admin_only
def test_2_hr_allowed_admin_or_hr_but_403_on_admin_only(rbac_env):
    client, _ = rbac_env

    # HR được phép trên admin_or_hr
    assert client.get("/api/employees", headers=HR_HDR).status_code == 200
    assert client.get("/api/contracts", headers=HR_HDR).status_code == 200
    assert client.get("/api/departments/", headers=HR_HDR).status_code == 200
    assert client.get("/api/interviews", headers=HR_HDR).status_code == 200
    assert client.get("/api/analytics/kpi", headers=HR_HDR).status_code == 200
    assert client.get("/api/jobs/all", headers=HR_HDR).status_code == 200
    assert client.get("/api/candidates/", headers=HR_HDR).status_code == 200

    # HR bị 403 trên admin_only
    admin_only_calls = [
        ("DELETE", "/api/employees/1"),
        ("DELETE", "/api/contracts/1"),
        ("GET", "/api/users"),
        ("GET", "/api/roles"),
        ("DELETE", "/api/users/6"),
    ]
    for method, url in admin_only_calls:
        assert client.request(method, url, headers=HR_HDR).status_code == 403, f"HR must 403 on {method} {url}"
        assert client.request(method, url, headers=ADMIN_HDR).status_code == 200, f"Admin must 200 on {method} {url}"


# 3. Endpoint công khai hoạt động không cần token + register luôn ép role Employee
def test_3_public_endpoints_and_register_forces_employee_role(rbac_env):
    client, _ = rbac_env

    # GET /api/jobs/ công khai chỉ trả tin Active (ẩn Draft)
    r_jobs = client.get("/api/jobs/")
    assert r_jobs.status_code == 200
    titles = [j["title"] for j in r_jobs.json()["data"]]
    assert "Backend Dev" in titles
    assert "Draft Job" not in titles

    # GET /api/jobs/{slug} công khai hoạt động
    r_detail = client.get("/api/jobs/backend-dev-1")
    assert r_detail.status_code == 200
    assert r_detail.json()["data"]["status"] == "Active"

    # POST /api/candidates/submit-with-ai công khai (không trả 401)
    r_sub = client.post(
        "/api/candidates/submit-with-ai",
        json={"job_id": 1, "full_name": "Ứng viên Public", "email": "pub@example.com"},
    )
    assert r_sub.status_code == 200

    # POST /api/auth/register không cho người chưa đăng nhập tạo Admin/HR dù gửi kèm role_id=1
    r_reg = client.post(
        "/api/auth/register",
        json={
            "username": "hacker_new",
            "password": "StrongPassword1!",
            "employee_name": "Hacker",
            "department": "CEO",
            "role_id": 1,
            "role_name": "Admin",
        },
    )
    assert r_reg.status_code == 201
    created_user = r_reg.json()["user"]
    assert created_user["role_id"] == 3
    assert created_user["role_name"] == "Employee"


# 4. Chấm công: gửi user_id người khác vẫn chỉ chấm & xem cho chính mình
def test_4_attendance_ignores_client_user_id(rbac_env):
    client, _ = rbac_env

    # Employee A (#6) gửi user_id=7 (Employee B) -> vẫn chỉ chấm cho #6
    r_in = client.post(
        "/api/attendances/check-in",
        headers=EMP_A_HDR,
        json={"user_id": 7, "date": "2026-12-20", "time_str": "08:05:00", "allow_override": True},
    )
    assert r_in.status_code == 200
    assert r_in.json()["data"]["user_id"] == 6

    # Check-out với user_id=7 -> vẫn check-out cho #6
    r_out = client.post(
        "/api/attendances/check-out",
        headers=EMP_A_HDR,
        json={"user_id": 7, "date": "2026-12-20", "time_str": "17:40:00"},
    )
    assert r_out.status_code == 200
    assert r_out.json()["data"]["user_id"] == 6

    # GET /today/7 bằng token A -> chỉ trả dữ liệu của A (#6)
    r_today = client.get("/api/attendances/today/7?target_date=2026-12-20", headers=EMP_A_HDR)
    assert r_today.status_code == 200
    assert r_today.json()["data"]["user_id"] == 6

    # GET /api/attendances?user_id=7 bằng token A -> chỉ trả bản ghi của #6
    r_list = client.get("/api/attendances?user_id=7", headers=EMP_A_HDR)
    assert r_list.status_code == 200
    assert all(item["user_id"] == 6 for item in r_list.json()["data"])

    # Nhân viên gọi manual-check-in -> 403
    assert client.post(
        "/api/attendances/manual-check-in",
        headers=EMP_A_HDR,
        json={"user_id": 7, "date": "2026-12-21", "time_str": "08:00:00"},
    ).status_code == 403


# 5. Nghỉ phép: cách ly dữ liệu cá nhân, cấm tự duyệt, đơn của HR chỉ Admin duyệt
def test_5_leaves_isolation_no_self_approve_and_hr_admin_only(rbac_env):
    client, store = rbac_env

    # Employee A (#6) tạo đơn gửi user_id=7 -> vẫn gán user_id=6
    r_create = client.post(
        "/api/leaves/requests",
        headers=EMP_A_HDR,
        json={"user_id": 7, "leave_type_id": 1, "start_date": "2026-12-10", "end_date": "2026-12-10", "reason": "Test"},
    )
    assert r_create.status_code == 200
    assert r_create.json()["user_id"] == 6

    # Employee A xem /my-requests/7 -> chỉ thấy đơn của #6 (không thấy đơn #12 của B)
    r_mine = client.get("/api/leaves/my-requests/7", headers=EMP_A_HDR)
    assert r_mine.status_code == 200
    assert all(r["user_id"] == 6 for r in r_mine.json()["data"])

    # Employee A hủy đơn #12 của B -> 403
    assert client.delete("/api/leaves/requests/12", headers=EMP_A_HDR).status_code == 403

    # HR #3 tự duyệt đơn của chính mình (#10) -> 403
    assert client.post("/api/leaves/requests/10/approve", headers=HR_HDR, json={}).status_code == 403

    # HR #3 duyệt đơn của HR khác (#11) -> 403 (chỉ Admin được duyệt đơn của HR)
    assert client.post("/api/leaves/requests/11/approve", headers=HR_HDR, json={}).status_code == 403

    # Admin (#1) duyệt đơn của HR (#11) -> 200
    r_adm = client.post("/api/leaves/requests/11/approve", headers=ADMIN_HDR, json={})
    assert r_adm.status_code == 200
    assert store.leave_requests[11]["status"] == "Approved"
    assert store.leave_requests[11]["approved_by"] == 1


# 6. (Giai đoạn 3) HR gọi danh sách chấm công theo ngày (GET /api/attendances/daily) trả 200 đủ tên & phòng ban; Employee -> 403
def test_6_daily_attendances_for_hr_200_and_employee_403(rbac_env):
    client, _ = rbac_env

    assert client.get("/api/attendances/daily?target_date=2026-11-26").status_code == 401
    assert client.get("/api/attendances/daily?target_date=2026-11-26", headers=EMP_A_HDR).status_code == 403

    r_hr = client.get("/api/attendances/daily?target_date=2026-11-26", headers=HR_HDR)
    assert r_hr.status_code == 200
    rows = r_hr.json()["data"]
    assert len(rows) > 0
    assert all(r.get("employee_name") and r.get("department") and r.get("status") for r in rows)

    r_admin = client.get("/api/attendances/daily?target_date=2026-11-26", headers=ADMIN_HDR)
    assert r_admin.status_code == 200
