"""
Kiểm thử Giai đoạn 1 — Trưởng phòng ban (Department Head):
1. Gán/gỡ trưởng phòng đúng quyền: HR & Admin được (200), Employee bị 403, không token 401; có log & thông báo.
2. Từ chối gán sai: không thuộc phòng (400), không có user_id (400), đã nghỉ việc/thử việc (400),
   không phải role Employee (400), đã là trưởng phòng khác (409).
3. Thay trưởng cũ trong 1 transaction + thông báo cho cả trưởng cũ & mới; gỡ trưởng phòng.
4. Tự mất hiệu lực tại thời điểm đọc: trưởng phòng đổi sang phòng khác -> /api/department/me/* trả 403 (không 500),
   /me trả is_department_head=False, GET /api/department-heads báo is_valid=False.
5. Phân quyền /api/department/me/*: nhân viên thường 403, sysadmin 403, không token 401.
6. Cách ly dữ liệu & trường nhạy cảm: trưởng phòng KHÔNG thấy NV phòng khác; /members KHÔNG chứa salary, cccd_number,
   personal_email, address, birth_date; /attendance và /overview tính đúng số liệu; /api/account/me & /api/auth/me trả cờ đúng.
"""
from datetime import date, datetime
from typing import Any, Dict, List

import anyio
import jwt
import pytest
from fastapi import FastAPI

from backend.routers import (
    account as account_module,
    department_heads as dh_module,
    users_roles as users_roles_module,
)
from backend.services import department_scope as scope_module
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
EMP_IT1_HDR = _hdr(6, 3, "Employee", "it1")
EMP_IT2_HDR = _hdr(7, 3, "Employee", "it2")
EMP_SALE1_HDR = _hdr(8, 3, "Employee", "sale1")


class _FakeDeptHeadDB:
    def __init__(self) -> None:
        self.roles = {
            1: {"id": 1, "role_name": "Admin"},
            2: {"id": 2, "role_name": "HR"},
            3: {"id": 3, "role_name": "Employee"},
        }
        self.departments = [
            {"id": 1, "name": "Kỹ thuật"},
            {"id": 2, "name": "Kinh doanh"},
            {"id": 3, "name": "Nhân sự"},
        ]
        self.users = {
            1: {"id": 1, "username": "admin", "employee_name": "Admin", "role_id": 1, "department": "Kỹ thuật", "must_change_password": 0, "avatar_url": None, "preferred_theme": None},
            3: {"id": 3, "username": "hr.user", "employee_name": "HR User", "role_id": 2, "department": "Nhân sự", "must_change_password": 0, "avatar_url": None, "preferred_theme": None},
            6: {"id": 6, "username": "it1", "employee_name": "Nguyễn IT 1", "role_id": 3, "department": "Kỹ thuật", "must_change_password": 0, "avatar_url": None, "preferred_theme": None},
            7: {"id": 7, "username": "it2", "employee_name": "Trần IT 2", "role_id": 3, "department": "Kỹ thuật", "must_change_password": 0, "avatar_url": None, "preferred_theme": None},
            8: {"id": 8, "username": "sale1", "employee_name": "Lê Sale 1", "role_id": 3, "department": "Kinh doanh", "must_change_password": 0, "avatar_url": None, "preferred_theme": None},
            9: {"id": 9, "username": "it3", "employee_name": "Phạm IT 3", "role_id": 3, "department": "Kỹ thuật", "must_change_password": 0, "avatar_url": None, "preferred_theme": None},
            10: {"id": 10, "username": "it_quit", "employee_name": "NV Nghỉ Việc", "role_id": 3, "department": "Kỹ thuật", "must_change_password": 0, "avatar_url": None, "preferred_theme": None},
            99: {"id": 99, "username": "sysadmin", "employee_name": "System Admin", "role_id": 1, "department": "", "must_change_password": 0, "avatar_url": None, "preferred_theme": None},
        }
        self.employees: Dict[int, Dict[str, Any]] = {
            101: {
                "id": 101, "user_id": 1, "employee_code": "NV001", "full_name": "Admin",
                "department": "Kỹ thuật", "position": "Giám đốc", "avatar": None,
                "status": "Đang làm việc", "company_email": "admin@co.vn", "phone": "0901000001",
                "salary": 50000000, "cccd_number": "012345678901", "personal_email": "admin@gmail.com",
                "address": "123 Bí Mật", "birth_date": "1990-01-01", "hire_date": "2020-01-01", "gender": "Nam",
            },
            106: {
                "id": 106, "user_id": 6, "employee_code": "NV006", "full_name": "Nguyễn IT 1",
                "department": "Kỹ thuật", "position": "Senior Dev", "avatar": "/uploads/avatars/a6.webp",
                "status": "Đang làm việc", "company_email": "it1@co.vn", "phone": "0901000006",
                "salary": 30000000, "cccd_number": "012345678906", "personal_email": "it1_secret@gmail.com",
                "address": "456 Nhà Riêng", "birth_date": "1995-05-05", "hire_date": "2022-01-01", "gender": "Nam",
            },
            107: {
                "id": 107, "user_id": 7, "employee_code": "NV007", "full_name": "Trần IT 2",
                "department": "Kỹ thuật", "position": "Developer", "avatar": None,
                "status": "Đang làm việc", "company_email": "it2@co.vn", "phone": "0901000007",
                "salary": 22000000, "cccd_number": "012345678907", "personal_email": "it2_secret@gmail.com",
                "address": "789 Nhà Riêng", "birth_date": "1997-07-07", "hire_date": "2023-01-01", "gender": "Nữ",
            },
            108: {
                "id": 108, "user_id": 8, "employee_code": "NV008", "full_name": "Lê Sale 1",
                "department": "Kinh doanh", "position": "Sales Lead", "avatar": None,
                "status": "Đang làm việc", "company_email": "sale1@co.vn", "phone": "0901000008",
                "salary": 25000000, "cccd_number": "012345678908", "personal_email": "sale1_secret@gmail.com",
                "address": "111 Sale St", "birth_date": "1994-04-04", "hire_date": "2022-06-01", "gender": "Nam",
            },
            109: {
                "id": 109, "user_id": 9, "employee_code": "NV009", "full_name": "Phạm IT 3",
                "department": "Kỹ thuật", "position": "QA", "avatar": None,
                "status": "Đang làm việc", "company_email": "it3@co.vn", "phone": "0901000009",
                "salary": 18000000, "cccd_number": "012345678909", "personal_email": "it3_secret@gmail.com",
                "address": "222 QA St", "birth_date": "1998-08-08", "hire_date": "2024-01-01", "gender": "Nữ",
            },
            110: {
                "id": 110, "user_id": 10, "employee_code": "NV010", "full_name": "NV Nghỉ Việc",
                "department": "Kỹ thuật", "position": "Dev", "avatar": None,
                "status": "Đã nghỉ việc", "company_email": "quit@co.vn", "phone": "0901000010",
                "salary": 15000000, "cccd_number": "012345678910", "personal_email": "quit@gmail.com",
                "address": "333 Quit St", "birth_date": "1996-06-06", "hire_date": "2021-01-01", "gender": "Nam",
            },
            111: {
                "id": 111, "user_id": None, "employee_code": "NV011", "full_name": "NV Chưa Có TK",
                "department": "Kỹ thuật", "position": "Intern", "avatar": None,
                "status": "Đang làm việc", "company_email": "nouser@co.vn", "phone": "0901000011",
                "salary": 5000000, "cccd_number": "012345678911", "personal_email": "nouser@gmail.com",
                "address": "444 Intern St", "birth_date": "2002-02-02", "hire_date": "2026-01-01", "gender": "Nam",
            },
        }
        self.department_heads: List[Dict[str, Any]] = []
        self.change_logs: List[Dict[str, Any]] = []
        self.notifications: List[Dict[str, Any]] = []
        today = date.today().strftime("%Y-%m-%d")
        self.attendances: List[Dict[str, Any]] = [
            {"user_id": 6, "date": today, "check_in_time": "08:00:00", "check_out_time": None, "status": "Đúng giờ"},
            {"user_id": 7, "date": today, "check_in_time": "08:45:00", "check_out_time": None, "status": "Đi muộn"},
            {"user_id": 1, "date": today, "check_in_time": "08:10:00", "check_out_time": None, "status": "Đúng giờ"},
            {"user_id": 8, "date": today, "check_in_time": "09:00:00", "check_out_time": None, "status": "Đi muộn"},
        ]
        self.leave_requests: List[Dict[str, Any]] = [
            {"id": 1, "user_id": 9, "start_date": today, "end_date": today, "status": "Approved"},
        ]

    def connect(self):
        return _FakeConn(self)


class _FakeConn:
    def __init__(self, db: _FakeDeptHeadDB) -> None:
        self.db = db

    def cursor(self):
        return _FakeCursor(self.db)

    def autocommit(self, _flag: bool):
        pass

    def commit(self):
        pass

    def rollback(self):
        pass

    def close(self):
        pass


class _FakeCursor:
    def __init__(self, db: _FakeDeptHeadDB) -> None:
        self.db = db
        self._rows: List[Dict[str, Any]] = []
        self.lastrowid = 0
        self.rowcount = 0

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def execute(self, sql: str, params: Any = ()):
        s = " ".join(sql.strip().split())
        sl = s.lower()
        self._rows = []
        self.rowcount = 0

        # ---- department_scope.get_managed_department ----
        if "from `department_heads` dh inner join `employees` e" in sl and "where u.`id` = %s" in sl:
            uid = int(params[0])
            for dh in self.db.department_heads:
                emp = self.db.employees.get(dh["employee_id"])
                if emp and emp.get("user_id") == uid:
                    u = self.db.users.get(uid)
                    r = self.db.roles.get(u["role_id"], {}) if u else {}
                    self._rows = [{
                        "dh_department": dh["department"],
                        "employee_id": dh["employee_id"],
                        "emp_department": emp.get("department"),
                        "emp_status": emp.get("status"),
                        "user_id": emp.get("user_id"),
                        "role_id": u.get("role_id") if u else None,
                        "role_name": r.get("role_name") if r else None,
                    }]
                    return
            return

        # ---- list_department_heads ----
        if sl.startswith("select `name` from `departments`"):
            self._rows = [{"name": d["name"]} for d in self.db.departments]
            return

        if sl.startswith("select distinct `department` from `employees`"):
            depts = sorted({e["department"] for e in self.db.employees.values() if e.get("department")})
            self._rows = [{"department": d} for d in depts]
            return

        if "from `department_heads` dh left join `employees` e" in sl and "left join `users` u" in sl:
            rows = []
            for dh in self.db.department_heads:
                emp = self.db.employees.get(dh["employee_id"])
                u = self.db.users.get(emp["user_id"]) if (emp and emp.get("user_id")) else None
                r = self.db.roles.get(u["role_id"], {}) if u else {}
                rows.append({
                    "dh_department": dh["department"],
                    "employee_id": dh["employee_id"],
                    "assigned_by": dh.get("assigned_by"),
                    "assigned_at": dh.get("assigned_at"),
                    "employee_code": emp.get("employee_code") if emp else None,
                    "full_name": emp.get("full_name") if emp else None,
                    "avatar": emp.get("avatar") if emp else None,
                    "emp_department": emp.get("department") if emp else None,
                    "emp_status": emp.get("status") if emp else None,
                    "user_id": emp.get("user_id") if emp else None,
                    "role_id": u.get("role_id") if u else None,
                    "role_name": r.get("role_name") if r else None,
                })
            self._rows = rows
            return

        # ---- department exists ----
        if sl.startswith("select `id` from `departments` where `name` = %s"):
            hit = next((d for d in self.db.departments if d["name"] == params[0]), None)
            self._rows = [{"id": hit["id"]}] if hit else []
            return

        if sl.startswith("select `id` from `employees` where `department` = %s"):
            hit = next((e for e in self.db.employees.values() if e["department"] == params[0]), None)
            self._rows = [{"id": hit["id"]}] if hit else []
            return

        # ---- employee lookup for assign ----
        if "from `employees` e left join `users` u on e.`user_id` = u.`id`" in sl and "where e.`id` = %s" in sl:
            emp = self.db.employees.get(int(params[0]))
            if emp:
                u = self.db.users.get(emp["user_id"]) if emp.get("user_id") else None
                r = self.db.roles.get(u["role_id"], {}) if u else {}
                self._rows = [{
                    **emp,
                    "role_id": u.get("role_id") if u else None,
                    "role_name": r.get("role_name") if r else None,
                }]
            return

        if sl.startswith("select `department` from `department_heads` where `employee_id` = %s and `department` != %s"):
            eid, dept = int(params[0]), str(params[1])
            hit = next((d for d in self.db.department_heads if d["employee_id"] == eid and d["department"] != dept), None)
            self._rows = [{"department": hit["department"]}] if hit else []
            return

        if "from `department_heads` dh left join `employees` e" in sl and "where dh.`department` = %s" in sl:
            dept = str(params[0])
            hit = next((d for d in self.db.department_heads if d["department"] == dept), None)
            if hit:
                emp = self.db.employees.get(hit["employee_id"])
                self._rows = [{
                    "employee_id": hit["employee_id"],
                    "old_user_id": emp.get("user_id") if emp else None,
                    "old_name": emp.get("full_name") if emp else None,
                }]
            return

        if sl.startswith("delete from `department_heads` where `department` = %s"):
            dept = str(params[0])
            before = len(self.db.department_heads)
            self.db.department_heads = [d for d in self.db.department_heads if d["department"] != dept]
            self.rowcount = before - len(self.db.department_heads)
            return

        if sl.startswith("insert into `department_heads`"):
            dept, eid, by = str(params[0]), int(params[1]), int(params[2])
            self.db.department_heads.append({
                "department": dept,
                "employee_id": eid,
                "assigned_by": by,
                "assigned_at": datetime.now(),
            })
            self.rowcount = 1
            return

        if sl.startswith("insert into `account_change_logs`"):
            self.db.change_logs.append({"user_id": params[0], "field": params[1], "old": params[2], "new": params[3]})
            self.rowcount = 1
            return

        if sl.startswith("insert into `notifications`"):
            self.db.notifications.append({"user_id": int(params[0]), "type": params[1], "title": params[2], "body": params[3]})
            self.rowcount = 1
            return

        # ---- /api/department/me/members ----
        if sl.startswith("select `id`, `employee_code`, `full_name`, `position`, `avatar`, `status`, `company_email`, `phone` from `employees`"):
            dept = str(params[0])
            rows = [
                {
                    "id": e["id"],
                    "employee_code": e["employee_code"],
                    "full_name": e["full_name"],
                    "position": e["position"],
                    "avatar": e["avatar"],
                    "status": e["status"],
                    "company_email": e["company_email"],
                    "phone": e["phone"],
                }
                for e in self.db.employees.values()
                if e["department"] == dept and e["status"] != "Đã nghỉ việc"
            ]
            rows.sort(key=lambda x: (x["full_name"], x["id"]))
            self._rows = rows
            return

        # ---- /api/department/me/attendance ----
        if "from `employees` e left join `attendances` a" in sl:
            t_date, dept = str(params[0]), str(params[1])
            rows = []
            for e in self.db.employees.values():
                if e["department"] != dept or e["status"] == "Đã nghỉ việc":
                    continue
                att = next((a for a in self.db.attendances if a["user_id"] == e["user_id"] and a["date"] == t_date), None)
                rows.append({
                    "employee_id": e["id"],
                    "employee_code": e["employee_code"],
                    "full_name": e["full_name"],
                    "check_in_time": att["check_in_time"] if att else None,
                    "check_out_time": att["check_out_time"] if att else None,
                    "attendance_status": att["status"] if att else None,
                })
            rows.sort(key=lambda x: (x["full_name"], x["employee_id"]))
            self._rows = rows
            return

        # ---- /api/department/me/overview ----
        if sl.startswith("select `id`, `user_id` from `employees` where `department` = %s"):
            dept = str(params[0])
            self._rows = [
                {"id": e["id"], "user_id": e["user_id"]}
                for e in self.db.employees.values()
                if e["department"] == dept and e["status"] != "Đã nghỉ việc"
            ]
            return

        if "from `leave_requests` lr inner join `employees` e" in sl:
            dept, d1, d2 = str(params[0]), str(params[1]), str(params[2])
            uids = set()
            for lr in self.db.leave_requests:
                if lr["status"] != "Approved":
                    continue
                if lr["start_date"] <= d1 and lr["end_date"] >= d2:
                    emp = next((e for e in self.db.employees.values() if e["user_id"] == lr["user_id"]), None)
                    if emp and emp["department"] == dept and emp["status"] != "Đã nghỉ việc":
                        uids.add(lr["user_id"])
            self._rows = [{"user_id": uid} for uid in uids]
            return

        if "from `attendances` a inner join `employees` e" in sl:
            dept, t_date = str(params[0]), str(params[1])
            rows = []
            for a in self.db.attendances:
                if a["date"] != t_date:
                    continue
                emp = next((e for e in self.db.employees.values() if e["user_id"] == a["user_id"]), None)
                if emp and emp["department"] == dept and emp["status"] != "Đã nghỉ việc":
                    rows.append({"user_id": a["user_id"], "status": a["status"], "check_in_time": a["check_in_time"]})
            self._rows = rows
            return

        # ---- /api/account/me & /api/auth/me ----
        if "from `users` u left join `roles` r" in sl and "where u.`id` = %s" in sl:
            u = self.db.users.get(int(params[0]))
            if u:
                r = self.db.roles.get(u["role_id"], {})
                self._rows = [{**u, "role_name": r.get("role_name", "Employee")}]
            return

        if "from `employees`" in sl and "where `user_id` = %s" in sl:
            emp = next((e for e in self.db.employees.values() if e["user_id"] == int(params[0])), None)
            self._rows = [dict(emp)] if emp else []
            return

        if "from `contracts`" in sl:
            self._rows = []
            return

        if sl.startswith("select `employee_name`, `must_change_password`") and "from `users`" in sl:
            u = self.db.users.get(int(params[0]))
            self._rows = [dict(u)] if u else []
            return

    def fetchone(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return list(self._rows)


@pytest.fixture
def dh_env(monkeypatch):
    async def _inline_run_sync(func, *args, **kwargs):
        return func(*args)

    monkeypatch.setattr(anyio.to_thread, "run_sync", _inline_run_sync)

    db = _FakeDeptHeadDB()
    monkeypatch.setattr(scope_module, "get_db", db.connect)
    monkeypatch.setattr(dh_module, "get_db", db.connect)
    monkeypatch.setattr(account_module, "get_db", db.connect)
    monkeypatch.setattr(users_roles_module, "get_db", db.connect)

    app = FastAPI()
    app.include_router(dh_module.heads_router)
    app.include_router(dh_module.dept_me_router)
    app.include_router(account_module.router)
    app.include_router(users_roles_module.router)
    client = _RbacAsgiClient(app)
    return client, db


def test_1_assign_and_remove_permissions_log_and_notifications(dh_env):
    client, db = dh_env

    # Không token -> 401; Nhân viên -> 403
    assert client.get("/api/department-heads").status_code == 401
    assert client.put("/api/department-heads/Kỹ thuật", json={"employee_id": 106}).status_code == 401
    assert client.put("/api/department-heads/Kỹ thuật", json={"employee_id": 106}, headers=EMP_IT1_HDR).status_code == 403
    assert client.delete("/api/department-heads/Kỹ thuật", headers=EMP_IT1_HDR).status_code == 403

    # HR gán trưởng phòng Kỹ thuật -> 200 + log + thông báo
    r_assign = client.put("/api/department-heads/Kỹ thuật", json={"employee_id": 106}, headers=HR_HDR)
    assert r_assign.status_code == 200, r_assign.json()
    assert len(db.change_logs) == 1
    assert any(n["user_id"] == 6 for n in db.notifications)

    # Admin gỡ trưởng phòng Kỹ thuật -> 200 + thông báo
    db.notifications.clear()
    r_del = client.delete("/api/department-heads/Kỹ thuật", headers=ADMIN_HDR)
    assert r_del.status_code == 200
    assert any(n["user_id"] == 6 for n in db.notifications)


def test_2_invalid_assignments_rejected_and_replace_old_head(dh_env):
    client, db = dh_env

    # Nhân viên thuộc phòng khác -> 400
    assert client.put("/api/department-heads/Kỹ thuật", json={"employee_id": 108}, headers=ADMIN_HDR).status_code == 400
    # Nhân viên không có user_id -> 400
    assert client.put("/api/department-heads/Kỹ thuật", json={"employee_id": 111}, headers=ADMIN_HDR).status_code == 400
    # Nhân viên đã nghỉ việc -> 400
    assert client.put("/api/department-heads/Kỹ thuật", json={"employee_id": 110}, headers=ADMIN_HDR).status_code == 400
    # Tài khoản Admin (không phải role Employee) -> 400
    assert client.put("/api/department-heads/Kỹ thuật", json={"employee_id": 101}, headers=ADMIN_HDR).status_code == 400

    # Gán 106 làm trưởng Kỹ thuật, rồi thử gán 106 làm trưởng Kinh doanh (sau khi giả lập cùng phòng) -> 409
    assert client.put("/api/department-heads/Kỹ thuật", json={"employee_id": 106}, headers=ADMIN_HDR).status_code == 200
    db.employees[106]["department"] = "Kinh doanh"
    assert client.put("/api/department-heads/Kinh doanh", json={"employee_id": 106}, headers=ADMIN_HDR).status_code == 409
    db.employees[106]["department"] = "Kỹ thuật"

    # Thay trưởng phòng Kỹ thuật từ 106 sang 107 -> 200, cả 106 và 107 đều nhận thông báo
    db.notifications.clear()
    r_rep = client.put("/api/department-heads/Kỹ thuật", json={"employee_id": 107}, headers=HR_HDR)
    assert r_rep.status_code == 200
    assert sorted(n["user_id"] for n in db.notifications) == [6, 7]


def test_3_runtime_revocation_when_head_changes_department(dh_env):
    client, db = dh_env
    assert client.put("/api/department-heads/Kỹ thuật", json={"employee_id": 106}, headers=ADMIN_HDR).status_code == 200

    # Trước khi chuyển phòng -> truy cập được /api/department/me/overview
    assert client.get("/api/department/me/overview", headers=EMP_IT1_HDR).status_code == 200

    # Nhân viên 106 bị chuyển sang phòng Kinh doanh -> lập tức mất hiệu lực (403, không 500)
    db.employees[106]["department"] = "Kinh doanh"
    assert client.get("/api/department/me/overview", headers=EMP_IT1_HDR).status_code == 403
    assert client.get("/api/department/me/members", headers=EMP_IT1_HDR).status_code == 403

    # /api/account/me & /api/auth/me trả is_department_head=False
    acc_me = client.get("/api/account/me", headers=EMP_IT1_HDR).json()["data"]
    assert acc_me["is_department_head"] is False
    assert acc_me["managed_department"] is None

    # GET /api/department-heads báo is_valid=False
    heads = client.get("/api/department-heads", headers=ADMIN_HDR).json()["data"]
    it_head = next(h for h in heads if h["department"] == "Kỹ thuật")
    assert it_head["is_valid"] is False
    assert it_head["invalid_reason"] is not None


def test_4_department_me_rbac_isolation_no_sensitive_fields_and_me_flags(dh_env):
    client, _db = dh_env
    assert client.put("/api/department-heads/Kỹ thuật", json={"employee_id": 106}, headers=ADMIN_HDR).status_code == 200

    # Không token -> 401; Nhân viên thường -> 403; sysadmin -> 403
    assert client.get("/api/department/me/members").status_code == 401
    assert client.get("/api/department/me/members", headers=EMP_IT2_HDR).status_code == 403
    assert client.get("/api/department/me/members", headers=SYSADMIN_HDR).status_code == 403

    # Trưởng phòng gọi /members: chỉ thấy phòng Kỹ thuật (không thấy Sale 108, không thấy NV nghỉ việc 110)
    res_m = client.get("/api/department/me/members", headers=EMP_IT1_HDR)
    assert res_m.status_code == 200
    members = res_m.json()["data"]
    member_ids = {m["id"] for m in members}
    assert 108 not in member_ids  # phòng khác
    assert 110 not in member_ids  # đã nghỉ việc
    assert {101, 106, 107, 109, 111}.issubset(member_ids)

    # Kiểm tra nghiêm ngặt CHỈ 8 trường an toàn, KHÔNG có trường nhạy cảm
    allowed_keys = {"id", "employee_code", "full_name", "position", "avatar", "status", "company_email", "phone"}
    forbidden_keys = {"salary", "cccd_number", "personal_email", "address", "birth_date"}
    for m in members:
        assert set(m.keys()) == allowed_keys
        assert forbidden_keys.isdisjoint(set(m.keys()))

    # /attendance: chỉ thấy phòng Kỹ thuật
    res_a = client.get("/api/department/me/attendance", headers=EMP_IT1_HDR)
    assert res_a.status_code == 200
    att_emp_ids = {r["employee_id"] for r in res_a.json()["data"]}
    assert 108 not in att_emp_ids
    assert 106 in att_emp_ids and 107 in att_emp_ids

    # /overview: member_count=5 (101,106,107,109,111), on_leave_today=1 (user 9), late_today=1 (user 7), absent_today=1 (emp 111 unlinked)
    res_ov = client.get("/api/department/me/overview", headers=EMP_IT1_HDR)
    assert res_ov.status_code == 200
    ov = res_ov.json()["data"]
    assert ov["department"] == "Kỹ thuật"
    assert ov["member_count"] == 5
    assert ov["on_leave_today"] == 1
    assert ov["late_today"] == 1
    assert ov["absent_today"] == 1

    # /api/account/me & /api/auth/me trả cờ đúng cho trưởng phòng và nhân viên thường
    acc_head = client.get("/api/account/me", headers=EMP_IT1_HDR).json()["data"]
    assert acc_head["is_department_head"] is True
    assert acc_head["managed_department"] == "Kỹ thuật"

    auth_head = client.get("/api/auth/me", headers=EMP_IT1_HDR).json()["user"]
    assert auth_head["is_department_head"] is True
    assert auth_head["managed_department"] == "Kỹ thuật"

    acc_normal = client.get("/api/account/me", headers=EMP_IT2_HDR).json()["data"]
    assert acc_normal["is_department_head"] is False
    assert acc_normal["managed_department"] is None
