"""
Tests Giai đoạn 1 cho luồng Ứng viên -> Nhân sự -> Hợp đồng -> Tài khoản -> Quỹ phép:
1. Tuyển ứng viên 'Chờ phê duyệt' / 'Ứng viên tiềm năng' tạo đủ 1 employee, 1 contract, 1 salary_profile, 1 user, 1 leave_balance và gắn candidates.employee_id.
2. Gọi lại lần 2 (idempotent): already_hired=True, temp_password=None, không tạo trùng bất kỳ bản ghi nào.
3. Giả lập lỗi ở bước tạo leave_balances: rollback toàn bộ, không còn employee/contract/user/salary_profile mồ côi, ứng viên giữ nguyên trạng thái cũ.
4. Ứng viên email rỗng không khớp nhầm nhau; ứng viên trùng email nhân viên đang có -> 409.
5. Hai ứng viên trùng họ tên -> username thứ hai có hậu tố số (nguyenthimai, nguyenthimai2), mã NV/HĐ không trùng kể cả khi có khoảng trống mã.
6. Tuyển ứng viên 'Không đạt tiêu chuẩn' -> 409; gọi không token -> 401; Employee gọi -> 403.
7. PUT /api/candidates/{id} đổi status sang 'Đã tuyển dụng' -> 409; đổi ngược sau khi đã tuyển -> 409; mật khẩu tạm 10 ký tự != '123456', lưu bcrypt, must_change_password=1, login trả must_change_password=True.
8. Hợp đồng thử việc có end_date == start_date + PROBATION_DAYS và nhận probation_salary tùy chọn.
"""
import copy
from datetime import date, timedelta
from typing import Any, Dict, List, Optional
from urllib.parse import quote, urlsplit, urlunsplit

import anyio.to_thread
import pytest
from fastapi import FastAPI

from backend.config.payroll_config import DEFAULT_ANNUAL_LEAVE_DAYS, DEFAULT_PROBATION_SALARY, PROBATION_DAYS, TEMP_PASSWORD_LENGTH
from backend.routers import candidates as candidates_module
from backend.routers import users_roles as users_roles_module
from backend.routers.users_roles import verify_password
from backend.tests.test_payroll import _InProcessAsgiClient, _make_jwt


class _HireAsgiClient(_InProcessAsgiClient):
    def patch(self, url: str, *, headers: Optional[Dict[str, str]] = None, json: Any = None):
        parts = urlsplit(url)
        encoded_query = quote(parts.query, safe="=&")
        safe_url = urlunsplit((parts.scheme, parts.netloc, parts.path, encoded_query, parts.fragment))
        return self.request("PATCH", safe_url, headers=headers, json=json)


class HireStore:
    def __init__(self) -> None:
        self.roles: Dict[int, Dict[str, Any]] = {
            1: {"id": 1, "role_name": "Admin", "permissions": "[]"},
            2: {"id": 2, "role_name": "HR", "permissions": "[]"},
            # Dùng role_id=7 cho 'Employee' để chứng minh hire_service truy vấn theo role_name chứ không hard-code 3
            7: {"id": 7, "role_name": "Employee", "permissions": "[]"},
        }
        self.departments: Dict[int, Dict[str, Any]] = {
            1: {"id": 1, "name": "Phòng Kỹ Thuật"},
            2: {"id": 2, "name": "Phòng Nhân Sự"},
        }
        self.job_postings: Dict[int, Dict[str, Any]] = {
            10: {"id": 10, "title": "Backend Engineer", "department": "Phòng Kỹ Thuật"},
        }
        self.candidates: Dict[int, Dict[str, Any]] = {
            1: {
                "id": 1,
                "job_id": 10,
                "full_name": "Nguyễn Thị Mai",
                "email": "mai.nguyen@example.com",
                "phone": "0901234567",
                "address": "Quận 1, TP.HCM",
                "skills": '["Python", "FastAPI"]',
                "experience_years": 2,
                "applied_position": "Backend Engineer",
                "department": "Developer",
                "birth_date": "1999-05-15",
                "status": "Chờ phê duyệt",
                "employee_id": None,
            },
            2: {
                "id": 2,
                "job_id": 10,
                "full_name": "Nguyễn Thị Mai",
                "email": "mai.nguyen.2@example.com",
                "phone": "0909999999",
                "address": "Quận 3, TP.HCM",
                "skills": '["React"]',
                "experience_years": 1,
                "applied_position": "Frontend Engineer",
                "department": "Phòng Kỹ Thuật",
                "birth_date": "2000-01-10",
                "status": "Ứng viên tiềm năng",
                "employee_id": None,
            },
            3: {
                "id": 3,
                "job_id": 10,
                "full_name": "Trần Văn C",
                "email": "c.tran@example.com",
                "phone": "0912345678",
                "address": "Hà Nội",
                "skills": "[]",
                "experience_years": 0,
                "applied_position": "Intern",
                "department": "Phòng Kỹ Thuật",
                "birth_date": None,
                "status": "Không đạt tiêu chuẩn",
                "employee_id": None,
            },
            4: {
                "id": 4,
                "job_id": None,
                "full_name": "Lê Không Email Một",
                "email": "",
                "phone": "",
                "address": "",
                "skills": "[]",
                "experience_years": 1,
                "applied_position": "QA",
                "department": "Phòng Kỹ Thuật",
                "birth_date": None,
                "status": "Chờ phê duyệt",
                "employee_id": None,
            },
            5: {
                "id": 5,
                "job_id": None,
                "full_name": "Phạm Không Email Hai",
                "email": "",
                "phone": "",
                "address": "",
                "skills": "[]",
                "experience_years": 1,
                "applied_position": "QA",
                "department": "Phòng Kỹ Thuật",
                "birth_date": None,
                "status": "Chờ phê duyệt",
                "employee_id": None,
            },
            6: {
                "id": 6,
                "job_id": 10,
                "full_name": "Trùng Email NV",
                "email": "existing.emp@example.com",
                "phone": "",
                "address": "",
                "skills": "[]",
                "experience_years": 3,
                "applied_position": "Dev",
                "department": "Phòng Kỹ Thuật",
                "birth_date": None,
                "status": "Chờ phê duyệt",
                "employee_id": None,
            },
        }
        # Tạo sẵn 1 NV mã 68td5 để kiểm tra sinh mã MAX+1 -> 68td6 (không bị trùng khi có khoảng trống)
        self.employees: Dict[int, Dict[str, Any]] = {
            5: {
                "id": 5,
                "user_id": 1,
                "employee_code": "68td5",
                "full_name": "Nhân Viên Cũ",
                "personal_email": "existing.emp@example.com",
                "company_email": "nvc@hrm.vn",
                "department": "Phòng Kỹ Thuật",
                "position": "Senior Dev",
                "gender": "Nam",
                "status": "Đang làm việc",
            }
        }
        self.contracts: Dict[int, Dict[str, Any]] = {
            5: {
                "id": 5,
                "contract_code": "HD-2026-PROB005",
                "employee_id": 5,
                "department_id": 1,
                "contract_type": "Thử việc",
                "term_type": "Xác định thời hạn",
                "start_date": "2026-01-01",
                "end_date": "2026-03-02",
                "status": "Đang hiệu lực",
                "salary": 10_000_000,
                "note": "Seed",
            }
        }
        self.salary_profiles: Dict[int, Dict[str, Any]] = {}
        self.users: Dict[int, Dict[str, Any]] = {
            1: {
                "id": 1,
                "employee_name": "Nhân Viên Cũ",
                "department": "Phòng Kỹ Thuật",
                "username": "admin",
                "password": "hashed_admin_password",
                "must_change_password": 0,
                "role_id": 1,
                "hire_date": "2025-01-01",
            }
        }
        self.leave_balances: List[Dict[str, Any]] = []

        self._next_emp_id = 6
        self._next_contract_id = 6
        self._next_user_id = 2
        self._next_sp_id = 1
        self.fail_on_leave_balances = False

    def snapshot(self) -> Dict[str, Any]:
        return copy.deepcopy(
            {
                "candidates": self.candidates,
                "employees": self.employees,
                "contracts": self.contracts,
                "salary_profiles": self.salary_profiles,
                "users": self.users,
                "leave_balances": self.leave_balances,
                "_next_emp_id": self._next_emp_id,
                "_next_contract_id": self._next_contract_id,
                "_next_user_id": self._next_user_id,
                "_next_sp_id": self._next_sp_id,
            }
        )

    def restore(self, snap: Dict[str, Any]) -> None:
        self.candidates = snap["candidates"]
        self.employees = snap["employees"]
        self.contracts = snap["contracts"]
        self.salary_profiles = snap["salary_profiles"]
        self.users = snap["users"]
        self.leave_balances = snap["leave_balances"]
        self._next_emp_id = snap["_next_emp_id"]
        self._next_contract_id = snap["_next_contract_id"]
        self._next_user_id = snap["_next_user_id"]
        self._next_sp_id = snap["_next_sp_id"]


class HireCursor:
    def __init__(self, store: HireStore) -> None:
        self.store = store
        self._one: Optional[Dict[str, Any]] = None
        self._all: List[Dict[str, Any]] = []
        self.lastrowid: Optional[int] = None

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def execute(self, sql: str, params: tuple = ()) -> None:
        q = " ".join(sql.split())
        self._one = None
        self._all = []

        # candidates SELECT
        if q.startswith("SELECT * FROM `candidates` WHERE `id` = %s") or q.startswith(
            "SELECT id, status, employee_id FROM candidates WHERE id = %s"
        ):
            cid = int(params[0])
            row = self.store.candidates.get(cid)
            self._one = dict(row) if row else None
            return

        # employees SELECT by id
        if q.startswith("SELECT * FROM `employees` WHERE `id` = %s"):
            eid = int(params[0])
            row = self.store.employees.get(eid)
            self._one = dict(row) if row else None
            return

        # employees SELECT by personal_email (case-insensitive)
        if q.startswith("SELECT `id` FROM `employees` WHERE LOWER(`personal_email`) = LOWER(%s)"):
            email_l = str(params[0]).lower()
            for e in self.store.employees.values():
                pe = e.get("personal_email")
                if pe and str(pe).lower() == email_l:
                    self._one = {"id": e["id"]}
                    return
            return

        # _generate_next_code: employees / contracts LIKE prefix%
        if q.startswith("SELECT `employee_code` FROM `employees` WHERE `employee_code` LIKE %s"):
            prefix = str(params[0]).rstrip("%")
            self._all = [
                {"employee_code": e["employee_code"]}
                for e in self.store.employees.values()
                if str(e.get("employee_code") or "").startswith(prefix)
            ]
            return

        if q.startswith("SELECT `contract_code` FROM `contracts` WHERE `contract_code` LIKE %s"):
            prefix = str(params[0]).rstrip("%")
            self._all = [
                {"contract_code": c["contract_code"]}
                for c in self.store.contracts.values()
                if str(c.get("contract_code") or "").startswith(prefix)
            ]
            return

        # contracts SELECT by employee_id
        if q.startswith("SELECT `id`, `contract_code`, `start_date`, `end_date`, `salary` FROM `contracts` WHERE `employee_id` = %s"):
            eid = int(params[0])
            matches = sorted(
                [c for c in self.store.contracts.values() if int(c["employee_id"]) == eid],
                key=lambda x: x["id"],
            )
            self._one = dict(matches[0]) if matches else None
            return

        # job_postings SELECT
        if q.startswith("SELECT `department`, `title` FROM `job_postings` WHERE `id` = %s"):
            jid = int(params[0])
            row = self.store.job_postings.get(jid)
            self._one = dict(row) if row else None
            return

        # departments SELECT
        if q.startswith("SELECT `id` FROM `departments`"):
            exact_name = str(params[0])
            like_sub = str(params[1]).strip("%").lower()
            for d in self.store.departments.values():
                if d["name"] == exact_name or (like_sub and like_sub in d["name"].lower()):
                    self._one = {"id": d["id"]}
                    return
            return

        # roles SELECT
        if q.startswith("SELECT `id` FROM `roles` WHERE `role_name` = 'Employee'"):
            for r in self.store.roles.values():
                if r["role_name"] == "Employee":
                    self._one = {"id": r["id"]}
                    return
            return

        if q.startswith("SELECT * FROM `roles`"):
            self._all = [dict(r) for r in self.store.roles.values()]
            return

        # users SELECT by username
        if q.startswith("SELECT `id` FROM `users` WHERE `username` = %s"):
            uname = str(params[0])
            for u in self.store.users.values():
                if u["username"] == uname:
                    self._one = {"id": u["id"]}
                    return
            return

        # users SELECT by id
        if q.startswith("SELECT `username` FROM `users` WHERE `id` = %s"):
            uid = int(params[0])
            u = self.store.users.get(uid)
            self._one = {"username": u["username"]} if u else None
            return

        # users SELECT for /auth/login
        if q.startswith("SELECT u.*, r.role_name FROM `users` u LEFT JOIN `roles` r"):
            search_vals = [str(p).lower() for p in params]
            for u in self.store.users.values():
                if u["username"].lower() in search_vals or u["employee_name"].lower() in search_vals:
                    row = dict(u)
                    role = self.store.roles.get(int(u["role_id"]), {})
                    row["role_name"] = role.get("role_name", "Employee")
                    self._one = row
                    return
            return

        # INSERT users
        if q.startswith("INSERT INTO `users`"):
            full_name, dept, uname, pw_hash, role_id, hire_date = params
            uid = self.store._next_user_id
            self.store._next_user_id += 1
            self.store.users[uid] = {
                "id": uid,
                "employee_name": full_name,
                "department": dept,
                "username": uname,
                "password": pw_hash,
                "must_change_password": 1,
                "role_id": int(role_id),
                "hire_date": hire_date,
            }
            self.lastrowid = uid
            return

        # INSERT employees
        if q.startswith("INSERT INTO `employees`"):
            (
                user_id,
                emp_code,
                full_name,
                personal_email,
                company_email,
                phone,
                address,
                dept,
                pos,
                birth_date,
                hire_date,
                skills,
                exp_years,
                salary,
            ) = params
            eid = self.store._next_emp_id
            self.store._next_emp_id += 1
            self.store.employees[eid] = {
                "id": eid,
                "user_id": int(user_id),
                "employee_code": emp_code,
                "full_name": full_name,
                "personal_email": personal_email,
                "company_email": company_email,
                "phone": phone,
                "address": address,
                "department": dept,
                "position": pos,
                "gender": None,
                "birth_date": birth_date,
                "hire_date": hire_date,
                "skills": skills,
                "experience_years": exp_years,
                "salary": salary,
                "work_schedule": "Thứ 2-6: 8:00-17:00",
                "status": "Thử việc",
            }
            self.lastrowid = eid
            return

        # INSERT contracts
        if q.startswith("INSERT INTO `contracts`"):
            contract_code, emp_id, dept_id, start_date, end_date, salary, note = params
            cid = self.store._next_contract_id
            self.store._next_contract_id += 1
            self.store.contracts[cid] = {
                "id": cid,
                "contract_code": contract_code,
                "employee_id": int(emp_id),
                "department_id": dept_id,
                "contract_type": "Thử việc",
                "term_type": "Xác định thời hạn",
                "start_date": start_date,
                "end_date": end_date,
                "status": "Chờ phê duyệt",
                "salary": salary,
                "note": note,
            }
            self.lastrowid = cid
            return

        # INSERT salary_profiles
        if q.startswith("INSERT INTO `salary_profiles`"):
            emp_id, base_salary = params
            sp_id = self.store._next_sp_id
            self.store._next_sp_id += 1
            self.store.salary_profiles[int(emp_id)] = {
                "id": sp_id,
                "employee_id": int(emp_id),
                "base_salary": int(base_salary),
                "allowance": 0,
                "dependents_count": 0,
                "has_insurance": 0,
            }
            self.lastrowid = sp_id
            return

        # INSERT leave_balances
        if q.startswith("INSERT INTO `leave_balances`"):
            if self.store.fail_on_leave_balances:
                raise RuntimeError("Simulated DB failure on leave_balances")
            user_id, year_val, total_days = params
            self.store.leave_balances.append(
                {
                    "user_id": int(user_id),
                    "year": int(year_val),
                    "total_days": int(total_days),
                    "used_days": 0,
                }
            )
            self.lastrowid = len(self.store.leave_balances)
            return

        # UPDATE candidates (hire)
        if q.startswith("UPDATE `candidates` SET `status` = 'Đã tuyển dụng', `employee_id` = %s WHERE `id` = %s"):
            emp_id, cid = params
            self.store.candidates[int(cid)]["status"] = "Đã tuyển dụng"
            self.store.candidates[int(cid)]["employee_id"] = int(emp_id)
            return

        # UPDATE candidates (manual PUT or non-hire PATCH)
        if q.startswith("UPDATE candidates SET "):
            cid = int(params[-1])
            cand = self.store.candidates[cid]
            set_part = q[len("UPDATE candidates SET ") : q.index(" WHERE id = %s")]
            cols = [seg.split("=")[0].strip() for seg in set_part.split(",")]
            for col, val in zip(cols, params[:-1]):
                cand[col] = val
            return

        raise AssertionError(f"Unsupported SQL in HireCursor: {q}")

    def fetchone(self):
        return self._one

    def fetchall(self):
        return list(self._all)


class HireConnection:
    def __init__(self, store: HireStore) -> None:
        self.store = store
        self._snapshot: Optional[Dict[str, Any]] = store.snapshot()

    def autocommit(self, flag: bool) -> None:
        if not flag:
            self._snapshot = self.store.snapshot()

    def cursor(self) -> HireCursor:
        return HireCursor(self.store)

    def commit(self) -> None:
        self._snapshot = self.store.snapshot()

    def rollback(self) -> None:
        if self._snapshot is not None:
            self.store.restore(self._snapshot)

    def close(self) -> None:
        pass


@pytest.fixture
def hire_env(monkeypatch):
    store = HireStore()
    app = FastAPI()
    app.include_router(candidates_module.router)
    app.include_router(users_roles_module.router)

    monkeypatch.setattr(candidates_module, "get_db", lambda: HireConnection(store))
    monkeypatch.setattr(users_roles_module, "get_db", lambda: HireConnection(store))
    monkeypatch.setattr(users_roles_module, "ensure_roles_and_users_seed", lambda conn: None)

    async def _inline_run_sync(func, *args, **kwargs):
        return func(*args)

    monkeypatch.setattr(anyio.to_thread, "run_sync", _inline_run_sync)
    return _HireAsgiClient(app), store


def _hr_headers() -> Dict[str, str]:
    token = _make_jwt(user_id=2, username="hr01", employee_name="HR Manager", role_id=2, role_name="HR")
    return {"Authorization": f"Bearer {token}"}


def _emp_headers() -> Dict[str, str]:
    token = _make_jwt(user_id=10, username="emp01", employee_name="Nhan Vien", role_id=7, role_name="Employee")
    return {"Authorization": f"Bearer {token}"}


# 1. Tuyển ứng viên hợp lệ -> tạo đúng 1 employee, 1 contract, 1 salary_profile, 1 user, 1 leave_balance + gắn candidates.employee_id
def test_1_hire_candidate_full_flow(hire_env):
    client, store = hire_env
    resp = client.patch(
        "/api/candidates/1/status?new_status=Đã tuyển dụng",
        headers=_hr_headers(),
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["success"] is True
    assert body["already_hired"] is False
    assert body["username"] == "nguyenthimai"
    assert body["temp_password"] is not None

    emp_id = body["employee_id"]
    contract_id = body["contract_id"]

    # Kiểm tra employees (status='Thử việc', gender=None, phòng ban từ job_postings, mã 68td6)
    assert len(store.employees) == 2
    emp = store.employees[emp_id]
    assert emp["status"] == "Thử việc"
    assert emp["gender"] is None
    assert emp["department"] == "Phòng Kỹ Thuật"
    assert emp["employee_code"] == "68td6"
    assert emp["user_id"] is not None

    # Kiểm tra contracts (đúng 1 hợp đồng thử việc mới)
    assert len(store.contracts) == 2
    contract = store.contracts[contract_id]
    assert contract["employee_id"] == emp_id
    assert contract["contract_type"] == "Thử việc"
    assert contract["status"] == "Chờ phê duyệt"
    assert contract["salary"] == DEFAULT_PROBATION_SALARY
    assert contract["contract_code"].endswith("PROB006")

    # Kiểm tra salary_profiles (has_insurance = 0)
    assert emp_id in store.salary_profiles
    sp = store.salary_profiles[emp_id]
    assert sp["base_salary"] == DEFAULT_PROBATION_SALARY
    assert sp["has_insurance"] == 0
    assert sp["allowance"] == 0
    assert sp["dependents_count"] == 0

    # Kiểm tra users (role_id lấy từ bảng roles theo tên 'Employee' = 7)
    user = store.users[emp["user_id"]]
    assert user["role_id"] == 7
    assert user["username"] == "nguyenthimai"
    assert user["must_change_password"] == 1

    # Kiểm tra leave_balances
    assert len(store.leave_balances) == 1
    assert store.leave_balances[0]["user_id"] == emp["user_id"]
    assert store.leave_balances[0]["total_days"] == DEFAULT_ANNUAL_LEAVE_DAYS
    assert store.leave_balances[0]["used_days"] == 0

    # Kiểm tra candidates đã gắn employee_id & đổi status
    assert store.candidates[1]["status"] == "Đã tuyển dụng"
    assert store.candidates[1]["employee_id"] == emp_id


# 2. Gọi lại lần 2 (idempotent): already_hired=True, không tạo thêm bản ghi nào
def test_2_hire_candidate_idempotent_second_call(hire_env):
    client, store = hire_env
    first = client.patch(
        "/api/candidates/1/status?new_status=Đã tuyển dụng",
        headers=_hr_headers(),
    )
    assert first.status_code == 200
    first_body = first.json()

    second = client.patch(
        "/api/candidates/1/status?new_status=Đã tuyển dụng",
        headers=_hr_headers(),
    )
    assert second.status_code == 200
    second_body = second.json()
    assert second_body["already_hired"] is True
    assert second_body["temp_password"] is None
    assert second_body["employee_id"] == first_body["employee_id"]
    assert second_body["contract_id"] == first_body["contract_id"]
    assert second_body["username"] == first_body["username"]

    # Không có bản ghi trùng nào được tạo thêm
    assert len(store.employees) == 2
    assert len(store.contracts) == 2
    assert len(store.users) == 2
    assert len(store.salary_profiles) == 1
    assert len(store.leave_balances) == 1


# 3. Lỗi ở bước tạo leave_balances -> rollback toàn bộ
def test_3_rollback_on_leave_balances_failure(hire_env):
    client, store = hire_env
    store.fail_on_leave_balances = True

    resp = client.patch(
        "/api/candidates/1/status?new_status=Đã tuyển dụng",
        headers=_hr_headers(),
    )
    assert resp.status_code == 500
    assert "hoàn tác" in resp.json()["detail"].lower()

    # Toàn bộ DB trở về trạng thái ban đầu, không có dữ liệu mồ côi
    assert len(store.employees) == 1
    assert len(store.contracts) == 1
    assert len(store.users) == 1
    assert len(store.salary_profiles) == 0
    assert len(store.leave_balances) == 0
    assert store.candidates[1]["status"] == "Chờ phê duyệt"
    assert store.candidates[1]["employee_id"] is None


# 4. Email rỗng không khớp nhầm nhau; email trùng nhân viên đang có trả 409
def test_4_empty_email_allowed_and_duplicate_email_409(hire_env):
    client, store = hire_env

    # Hai ứng viên email rỗng đều tuyển được độc lập
    r1 = client.patch("/api/candidates/4/status?new_status=Đã tuyển dụng", headers=_hr_headers())
    r2 = client.patch("/api/candidates/5/status?new_status=Đã tuyển dụng", headers=_hr_headers())
    assert r1.status_code == 200 and r1.json()["already_hired"] is False
    assert r2.status_code == 200 and r2.json()["already_hired"] is False
    assert r1.json()["employee_id"] != r2.json()["employee_id"]

    # Ứng viên trùng email nhân viên cũ -> 409
    r_dup = client.patch("/api/candidates/6/status?new_status=Đã tuyển dụng", headers=_hr_headers())
    assert r_dup.status_code == 409
    assert "Email đã thuộc nhân viên khác" in r_dup.json()["detail"]
    assert store.candidates[6]["status"] == "Chờ phê duyệt"
    assert store.candidates[6]["employee_id"] is None


# 5. Trùng họ tên -> username thứ 2 có hậu tố số, mã NV & HĐ không trùng
def test_5_duplicate_fullname_username_suffix_and_unique_codes(hire_env):
    client, store = hire_env
    r1 = client.patch("/api/candidates/1/status?new_status=Đã tuyển dụng", headers=_hr_headers())
    r2 = client.patch("/api/candidates/2/status?new_status=Đã tuyển dụng", headers=_hr_headers())
    assert r1.status_code == 200
    assert r2.status_code == 200

    b1, b2 = r1.json(), r2.json()
    assert b1["username"] == "nguyenthimai"
    assert b2["username"] == "nguyenthimai2"
    assert b1["employee_code"] == "68td6"
    assert b2["employee_code"] == "68td7"
    assert b1["contract_code"] != b2["contract_code"]


# 6. Ứng viên 'Không đạt tiêu chuẩn' -> 409; không token -> 401; Employee -> 403
def test_6_invalid_status_and_rbac_guards(hire_env):
    client, _ = hire_env

    # Không có token -> 401
    r_no_auth = client.patch("/api/candidates/1/status?new_status=Đã tuyển dụng")
    assert r_no_auth.status_code == 401

    # Employee gọi -> 403
    r_emp = client.patch(
        "/api/candidates/1/status?new_status=Đã tuyển dụng",
        headers=_emp_headers(),
    )
    assert r_emp.status_code == 403

    # HR tuyển ứng viên 'Không đạt tiêu chuẩn' -> 409
    r_rejected = client.patch(
        "/api/candidates/3/status?new_status=Đã tuyển dụng",
        headers=_hr_headers(),
    )
    assert r_rejected.status_code == 409


# 7. PUT chặn đổi status sang 'Đã tuyển dụng' (409), mật khẩu tạm 10 ký tự != '123456', bcrypt + must_change_password=1 + login
def test_7_put_status_guard_and_temp_password_login(hire_env):
    client, store = hire_env

    # PUT đổi status sang 'Đã tuyển dụng' -> 409
    r_put = client.put("/api/candidates/1", json={"status": "Đã tuyển dụng"}, headers=_hr_headers())
    assert r_put.status_code == 409
    assert "Duyệt/Tuyển dụng" in r_put.json()["detail"]

    # Tuyển hợp lệ qua PATCH
    r_hire = client.patch("/api/candidates/1/status?new_status=Đã tuyển dụng", headers=_hr_headers())
    assert r_hire.status_code == 200
    b = r_hire.json()
    temp_pw = b["temp_password"]
    assert isinstance(temp_pw, str)
    assert len(temp_pw) == TEMP_PASSWORD_LENGTH
    assert temp_pw != "123456"

    emp = store.employees[b["employee_id"]]
    user = store.users[emp["user_id"]]
    assert user["password"] != temp_pw
    assert verify_password(temp_pw, user["password"]) is True
    assert user["must_change_password"] == 1

    # Đăng nhập bằng mật khẩu tạm -> trả về must_change_password = True
    r_login = client.post("/api/auth/login", json={"username": b["username"], "password": temp_pw})
    assert r_login.status_code == 200
    login_body = r_login.json()
    assert login_body["must_change_password"] is True
    assert login_body["user"]["must_change_password"] is True

    # PUT đổi status ngược lại sau khi đã tuyển -> 409
    r_put_back = client.put("/api/candidates/1", json={"status": "Chờ phê duyệt"}, headers=_hr_headers())
    assert r_put_back.status_code == 409


# 8. Hợp đồng thử việc có end_date == start_date + PROBATION_DAYS và lương tùy chọn
def test_8_probation_end_date_and_custom_salary(hire_env):
    client, store = hire_env
    start_str = "2026-05-01"
    expected_end = (date(2026, 5, 1) + timedelta(days=PROBATION_DAYS)).strftime("%Y-%m-%d")

    resp = client.patch(
        "/api/candidates/1/status?new_status=Đã tuyển dụng",
        json={"start_date": start_str, "probation_salary": 9_500_000},
        headers=_hr_headers(),
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["start_date"] == start_str
    assert body["end_date"] == expected_end
    assert body["probation_salary"] == 9_500_000

    contract = store.contracts[body["contract_id"]]
    assert contract["start_date"] == start_str
    assert contract["end_date"] == expected_end
    assert contract["salary"] == 9_500_000
    assert store.salary_profiles[body["employee_id"]]["base_salary"] == 9_500_000


# 9. (Giai đoạn 3) Xác nhận ràng buộc UNIQUE(employee_id, contract_type, start_date) từ chối hợp đồng trùng ở tầng CSDL
def test_9_db_unique_constraint_rejects_duplicate_contract():
    import sqlite3

    conn = sqlite3.connect(":memory:")
    try:
        conn.execute(
            """
            CREATE TABLE contracts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                contract_code TEXT NOT NULL,
                employee_id INTEGER NOT NULL,
                contract_type TEXT NOT NULL,
                start_date TEXT NOT NULL,
                UNIQUE (employee_id, contract_type, start_date)
            )
            """
        )
        conn.execute(
            "INSERT INTO contracts (contract_code, employee_id, contract_type, start_date) VALUES (?, ?, ?, ?)",
            ("HD-2026-PROB001", 10, "Thử việc", "2026-05-01"),
        )
        conn.commit()

        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                "INSERT INTO contracts (contract_code, employee_id, contract_type, start_date) VALUES (?, ?, ?, ?)",
                ("HD-2026-PROB002", 10, "Thử việc", "2026-05-01"),
            )
    finally:
        conn.close()
