"""
Kiểm thử tài khoản Admin kỹ thuật (không có hồ sơ nhân viên):
1. Script create_system_admin tạo đúng 1 dòng users (role Admin theo tên, must_change_password=1,
   mật khẩu ngẫu nhiên != 123456, department trống), 0 dòng employees; chạy lần 2 không ghi đè.
2. Tài khoản Admin không có hồ sơ nhân viên KHÔNG xuất hiện trong: chấm công ngày, báo cáo tháng,
   hồ sơ lương, KPI phân tích nhân sự, danh sách nhân viên; tài khoản Admin có hồ sơ vẫn xuất hiện;
   trang /api/users vẫn liệt kê cả sysadmin.
3. Các endpoint cá nhân ('của mình') gọi bằng sysadmin trả 404 rõ ràng, không 500; /api/account/me trả has_employee_profile=False.
4. Xóa hoặc hạ quyền Admin cuối cùng trả 409 'Hệ thống phải còn ít nhất một Admin'.
"""
from typing import Any, Dict, List, Optional

import anyio
import jwt
import pytest
from fastapi import FastAPI

from backend.routers import (
    account as account_module,
    analytics as analytics_module,
    attendances as attendances_module,
    employees as employees_module,
    leaves as leaves_module,
    overtime as overtime_module,
    payroll as payroll_module,
    rewards as rewards_module,
    users_roles as users_roles_module,
)
from backend.scripts.create_system_admin import create_system_admin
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


class SysAdminStore:
    def __init__(self) -> None:
        self.roles: Dict[int, Dict[str, Any]] = {
            1: {"id": 1, "role_name": "Admin", "permissions": "[]"},
            2: {"id": 2, "role_name": "HR", "permissions": "[]"},
            3: {"id": 3, "role_name": "Employee", "permissions": "[]"},
        }
        self.users: Dict[int, Dict[str, Any]] = {
            1: {
                "id": 1,
                "employee_name": "Amiya CEO",
                "department": "CEO",
                "username": "admin",
                "password": users_roles_module.hash_password("Admin@123456"),
                "role_id": 1,
                "must_change_password": 0,
                "hire_date": "2024-01-01",
                "avatar_url": None,
            },
            3: {
                "id": 3,
                "employee_name": "Hoàng Kim Chi",
                "department": "HR",
                "username": "chi.hoang",
                "password": users_roles_module.hash_password("Hr@12345678"),
                "role_id": 2,
                "must_change_password": 0,
                "hire_date": "2024-06-01",
                "avatar_url": None,
            },
        }
        # Nhân sự thật: CEO (có user_id=1), HR (có user_id=3), và 1 nhân viên cũ chưa có user_id
        self.employees: Dict[int, Dict[str, Any]] = {
            19: {
                "id": 19,
                "user_id": 1,
                "employee_code": "CEO01",
                "full_name": "Amiya CEO",
                "department": "CEO",
                "position": "CEO",
                "status": "Đang làm việc",
                "hire_date": "2024-01-01",
                "salary": 40000000,
                "experience_years": 6,
                "birth_date": "1995-01-01",
            },
            14: {
                "id": 14,
                "user_id": 3,
                "employee_code": "HR01",
                "full_name": "Hoàng Kim Chi",
                "department": "HR",
                "position": "HR",
                "status": "Đang làm việc",
                "hire_date": "2024-06-01",
                "salary": 18000000,
                "experience_years": 3,
                "birth_date": "1997-05-01",
            },
            25: {
                "id": 25,
                "user_id": None,
                "employee_code": "OLD01",
                "full_name": "Nhân Viên Cũ",
                "department": "Kỹ thuật",
                "position": "Kỹ sư",
                "status": "Đang làm việc",
                "hire_date": "2023-03-01",
                "salary": 15000000,
                "experience_years": 4,
                "birth_date": "1996-02-01",
            },
        }
        self.attendances: List[Dict[str, Any]] = [
            {"id": 1, "user_id": 1, "date": "2026-11-26", "check_in_time": "08:00:00", "check_out_time": "17:30:00", "status": "Đúng giờ"},
        ]
        self.leave_balances: List[Dict[str, Any]] = []
        self.salary_profiles: List[Dict[str, Any]] = []
        self._next_user_id = 50


class SysAdminCursor:
    def __init__(self, store: SysAdminStore) -> None:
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

        # --- roles ---
        if "FROM `roles` WHERE LOWER(TRIM(`role_name`)) = 'admin'" in q:
            rows = [dict(r) for r in self.store.roles.values() if r["role_name"].strip().lower() == "admin"]
            self._all = rows
            self._one = rows[0] if rows else None
            return
        if "SELECT * FROM `roles`" in q:
            self._all = [dict(r) for r in self.store.roles.values()]
            return

        # --- users lookup / insert / update / delete / count ---
        if "FROM `users` WHERE LOWER(`username`) = LOWER(%s)" in q:
            uname = str(params[0]).lower()
            found = next((u for u in self.store.users.values() if u["username"].lower() == uname), None)
            self._one = dict(found) if found else None
            return
        if q.startswith("INSERT INTO `users` (`employee_name`, `department`, `username`, `password`, `role_id`, `must_change_password`)"):
            emp_name, dept, uname, pw, rid = params
            uid = self.store._next_user_id
            self.store._next_user_id += 1
            self.store.users[uid] = {
                "id": uid,
                "employee_name": emp_name,
                "department": dept,
                "username": uname,
                "password": pw,
                "role_id": int(rid),
                "must_change_password": 1,
                "hire_date": None,
                "avatar_url": None,
            }
            self.lastrowid = uid
            return
        if "SELECT `id`, `role_id` FROM `users` WHERE `id` = %s" in q:
            u = self.store.users.get(int(params[0]))
            self._one = {"id": u["id"], "role_id": u["role_id"]} if u else None
            return
        if "SELECT COUNT(*) AS cnt FROM `users` WHERE `role_id` IN" in q:
            rids = {int(x) for x in params}
            self._one = {"cnt": sum(1 for u in self.store.users.values() if u["role_id"] in rids)}
            return
        if q.startswith("DELETE FROM `users` WHERE `id` = %s"):
            self.store.users.pop(int(params[0]), None)
            return
        if q.startswith("UPDATE `users` SET"):
            uid = int(params[-1])
            u = self.store.users.get(uid)
            if u:
                set_clause = q.split("SET ", 1)[1].split(" WHERE", 1)[0]
                cols = [c.split("=")[0].strip().strip("`") for c in set_clause.split(",")]
                for col, val in zip(cols, params[:-1]):
                    u[col] = int(val) if col == "role_id" else val
            return
        if "FROM `users` u LEFT JOIN `roles` r ON u.`role_id` = r.`id` WHERE u.`id` = %s" in q:
            u = self.store.users.get(int(params[0]))
            if u:
                r = self.store.roles.get(u["role_id"], {})
                self._one = {**u, "role_name": r.get("role_name", "Employee")}
            return
        if "FROM `users` u LEFT JOIN `roles` r ON u.role_id = r.id" in q:
            res = []
            for u in sorted(self.store.users.values(), key=lambda x: x["id"]):
                r = self.store.roles.get(u["role_id"], {})
                res.append({**u, "role_name": r.get("role_name", "Employee")})
            self._all = res
            return

        # --- employees ---
        if "FROM `employees` WHERE `user_id` = %s" in q:
            uid = int(params[0])
            emp = next((e for e in self.store.employees.values() if e.get("user_id") == uid), None)
            self._one = dict(emp) if emp else None
            return
        if "FROM `employees` e LEFT JOIN `users` u ON e.user_id = u.id" in q:
            res = []
            for e in self.store.employees.values():
                if e.get("status") == "Đã nghỉ việc":
                    continue
                u = self.store.users.get(e["user_id"]) if e.get("user_id") is not None else None
                res.append({
                    "id": u["id"] if u else -e["id"],
                    "employee_name": e["full_name"],
                    "department": e["department"],
                    "username": u["username"] if u else e["employee_code"],
                    "hire_date": e["hire_date"],
                })
            self._all = res
            return
        if "FROM `employees` e LEFT JOIN `salary_profiles` sp" in q:
            res = []
            for e in self.store.employees.values():
                if e.get("status") == "Đã nghỉ việc":
                    continue
                res.append({
                    "employee_id": e["id"],
                    "employee_code": e["employee_code"],
                    "full_name": e["full_name"],
                    "department": e["department"],
                    "position": e["position"],
                    "employee_status": e["status"],
                    "base_salary": e["salary"],
                    "allowance": 0,
                    "dependents_count": 0,
                    "has_insurance": 1,
                })
            self._all = res
            return
        if "SELECT COUNT(*) as total" in q and "FROM employees" in q:
            emps = list(self.store.employees.values())
            self._one = {
                "total": len(emps),
                "active_count": sum(1 for e in emps if e["status"] == "Đang làm việc"),
                "avg_exp": sum(e["experience_years"] for e in emps) / len(emps) if emps else 0,
                "avg_age": 29,
            }
            return
        if "SELECT COUNT(DISTINCT department) as total_dept FROM employees" in q:
            self._one = {"total_dept": len({e["department"] for e in self.store.employees.values()})}
            return
        if q.startswith("SELECT * FROM employees") or "FROM `employees` WHERE 1=1" in q:
            self._all = [dict(e) for e in self.store.employees.values()]
            return
        if "SELECT DISTINCT TRIM(department) AS dept" in q:
            self._all = [{"dept": d} for d in sorted({e["department"] for e in self.store.employees.values() if e.get("department")})]
            return

        # --- attendances ---
        if "SELECT COUNT(*) as total_att" in q and "FROM `attendances`" in q:
            linked_uids = {e["user_id"] for e in self.store.employees.values() if e.get("user_id") is not None}
            valid = [a for a in self.store.attendances if a["user_id"] in linked_uids]
            self._one = {"total_att": len(valid), "present_att": len(valid)}
            return
        if "FROM `attendances` WHERE `date` = %s" in q:
            d = str(params[0])
            self._all = [dict(a) for a in self.store.attendances if a["date"] == d]
            return
        if "FROM `attendances` a INNER JOIN `employees` e" in q:
            self._all = [dict(a) for a in self.store.attendances]
            return
        if "FROM `leave_requests`" in q:
            self._all = []
            return

    def fetchone(self):
        return self._one

    def fetchall(self):
        return self._all


class SysAdminConn:
    def __init__(self, store: SysAdminStore) -> None:
        self.store = store

    def cursor(self):
        return SysAdminCursor(self.store)

    def autocommit(self, _flag: bool) -> None:
        pass

    def commit(self) -> None:
        pass

    def rollback(self) -> None:
        pass

    def close(self) -> None:
        pass


@pytest.fixture
def sysadmin_env(monkeypatch):
    async def _run_sync_inline(func, *args, **kwargs):
        return func(*args)

    monkeypatch.setattr(anyio.to_thread, "run_sync", _run_sync_inline)

    store = SysAdminStore()
    app = FastAPI()
    for mod in (
        users_roles_module,
        account_module,
        employees_module,
        attendances_module,
        analytics_module,
        payroll_module,
        leaves_module,
        overtime_module,
        rewards_module,
    ):
        app.include_router(mod.router)

    conn_factory = lambda: SysAdminConn(store)
    for mod in (users_roles_module, account_module, employees_module, attendances_module, analytics_module, leaves_module):
        monkeypatch.setattr(mod, "get_db", conn_factory)
    for mod in (payroll_module, overtime_module, rewards_module):
        monkeypatch.setattr(mod, "_require_db", conn_factory)
    monkeypatch.setattr(users_roles_module, "ensure_roles_and_users_seed", lambda _c: None)
    monkeypatch.setattr(attendances_module, "ensure_attendances_seed", lambda _c: None)
    monkeypatch.setattr(analytics_module, "ensure_attendances_seed", lambda _c: None)
    monkeypatch.setattr(employees_module, "ensure_schema_and_seed", lambda _c: None, raising=False)

    return _RbacAsgiClient(app), store, conn_factory


# 1. Script tạo tài khoản sysadmin an toàn, idempotent, không tạo employees
def test_1_create_system_admin_script_idempotent_and_no_employee(sysadmin_env):
    _, store, conn_factory = sysadmin_env
    emp_count_before = len(store.employees)

    res1 = create_system_admin(username="sysadmin", name="Quản trị hệ thống", conn_factory=conn_factory)
    assert res1["created"] is True
    assert res1["role_id"] == 1
    assert res1["must_change_password"] == 1
    assert len(res1["temp_password"]) >= 12
    assert res1["temp_password"] != "123456"

    uid = res1["user_id"]
    u = store.users[uid]
    assert u["username"] == "sysadmin"
    assert u["department"] == ""
    assert u["must_change_password"] == 1
    assert users_roles_module.verify_password(res1["temp_password"], u["password"]) is True
    assert len(store.employees) == emp_count_before  # 0 dòng employees mới

    # Chạy lần 2 -> không tạo thêm, không ghi đè mật khẩu
    pw_hash_before = u["password"]
    res2 = create_system_admin(username="sysadmin", name="Quản trị hệ thống", conn_factory=conn_factory)
    assert res2["created"] is False
    assert res2["user_id"] == uid
    assert store.users[uid]["password"] == pw_hash_before


# 2. Tài khoản sysadmin không lọt vào danh sách nhân sự, còn Admin có hồ sơ & NV cũ vẫn xuất hiện
def test_2_sysadmin_excluded_from_hr_lists_while_employee_admin_included(sysadmin_env):
    client, store, conn_factory = sysadmin_env
    res = create_system_admin(username="sysadmin", name="Quản trị hệ thống", conn_factory=conn_factory)
    sys_hdr = _hdr(res["user_id"], 1, "Admin", "sysadmin")

    # Chấm công theo ngày
    daily = client.get("/api/attendances/daily?target_date=2026-11-26", headers=sys_hdr).json()["data"]
    daily_unames = {r["username"] for r in daily}
    assert "sysadmin" not in daily_unames
    assert "admin" in daily_unames  # Admin CEO có hồ sơ vẫn hiện
    assert "OLD01" in daily_unames  # Nhân viên cũ chưa có user_id vẫn hiện

    # Báo cáo chấm công tháng
    rep = client.get("/api/attendances/monthly-report?month=11&year=2026", headers=sys_hdr).json()["data"]
    rep_unames = {r["username"] for r in rep}
    assert "sysadmin" not in rep_unames
    assert "admin" in rep_unames
    assert "OLD01" in rep_unames

    # Hồ sơ lương (Tính lương)
    profs = client.get("/api/payroll/profiles", headers=sys_hdr).json()["data"]
    assert all(p["full_name"] != "Quản trị hệ thống" for p in profs)
    assert any(p["full_name"] == "Amiya CEO" for p in profs)

    # Phân tích nhân sự (KPI)
    kpi = client.get("/api/analytics/kpi", headers=sys_hdr).json()["data"]
    assert kpi["totalEmployees"] == len(store.employees)  # 3 nhân sự, không đếm sysadmin

    # Danh sách chọn nhân viên (/api/employees)
    emps = client.get("/api/employees", headers=sys_hdr).json()["data"]
    assert len(emps) == len(store.employees)
    assert all((e.get("fullName") or e.get("full_name")) != "Quản trị hệ thống" for e in emps)

    # Ngoại lệ có chủ đích: /api/users VẪN liệt kê sysadmin
    users_list = client.get("/api/users", headers=sys_hdr).json()["data"]
    assert any(u["username"] == "sysadmin" for u in users_list)


# 3. Các endpoint 'của mình' gọi bằng sysadmin trả 404 rõ ràng, không 500; /api/account/me hoạt động bình thường
def test_3_sysadmin_personal_endpoints_404_never_500(sysadmin_env):
    client, _, conn_factory = sysadmin_env
    res = create_system_admin(username="sysadmin", name="Quản trị hệ thống", conn_factory=conn_factory)
    sys_hdr = _hdr(res["user_id"], 1, "Admin", "sysadmin")

    me_res = client.get("/api/account/me", headers=sys_hdr)
    assert me_res.status_code == 200
    assert me_res.json()["data"]["has_employee_profile"] is False

    for method, path, body in (
        ("GET", "/api/attendances/me", None),
        ("GET", "/api/attendances/today/me", None),
        ("POST", "/api/attendances/check-in", {}),
        ("GET", "/api/leaves/balance/me", None),
        ("GET", "/api/leaves/my-requests/me", None),
        ("POST", "/api/leaves/requests", {"leave_type_id": 1, "start_date": "2026-12-01", "end_date": "2026-12-01", "reason": "test"}),
        ("GET", "/api/overtime/requests/mine", None),
        ("POST", "/api/overtime/requests", {"work_date": "2026-12-05", "requested_hours": 2.0, "reason": "test"}),
        ("GET", "/api/payroll/me/payslips", None),
        ("GET", "/api/rewards/mine", None),
    ):
        resp = client.get(path, headers=sys_hdr) if method == "GET" else client.post(path, headers=sys_hdr, json=body)
        assert resp.status_code in (404, 409), f"Expected 404/409 for {method} {path}, got {resp.status_code}"
        assert "chưa liên kết hồ sơ nhân viên" in resp.json().get("detail", "").lower()


# 4. Chặn xóa hoặc hạ quyền Admin cuối cùng -> 409 'Hệ thống phải còn ít nhất một Admin'
def test_4_block_delete_or_demote_last_active_admin_409(sysadmin_env):
    client, _, conn_factory = sysadmin_env
    adm_hdr = _hdr(1, 1, "Admin", "admin")

    # Hiện chỉ có 1 Admin (id=1) -> xóa hoặc hạ quyền đều phải bị 409
    r_del = client.delete("/api/users/1", headers=adm_hdr)
    assert r_del.status_code == 409
    assert "ít nhất một admin" in r_del.json()["detail"].lower()

    r_demote = client.put("/api/users/1", headers=adm_hdr, json={"role_id": 2})
    assert r_demote.status_code == 409
    assert "ít nhất một admin" in r_demote.json()["detail"].lower()

    # Giữ nguyên role Admin khi sửa tên vẫn được 200
    r_ok = client.put("/api/users/1", headers=adm_hdr, json={"employee_name": "Amiya CEO", "role_id": 1})
    assert r_ok.status_code == 200

    # Tạo thêm sysadmin (2 Admin) -> xóa sysadmin thành công (200), rồi lại chặn xóa Admin cuối cùng (409)
    res = create_system_admin(username="sysadmin", name="Quản trị hệ thống", conn_factory=conn_factory)
    assert client.delete(f"/api/users/{res['user_id']}", headers=adm_hdr).status_code == 200
    assert client.delete("/api/users/1", headers=adm_hdr).status_code == 409
