"""
Kiểm thử nhóm tính năng Cổng cá nhân cho Admin & HR:
1. HR tạo đơn nghỉ phép & tăng ca -> Pending; HR tự duyệt / HR duyệt đơn HR -> 403; Admin duyệt -> 200.
2. Admin tạo đơn nghỉ phép & tăng ca (ADMIN_REQUEST_MODE=AUTO_APPROVE) -> Approved ngay,
   trừ quỹ phép, review_note='Admin tự duyệt'; vẫn chặn vượt giờ, quá số dư phép, trùng ngày, tháng đã chốt.
3. HR & Admin gọi endpoint 'của mình' chỉ thấy dữ liệu của chính mình; Employee gọi duyệt -> 403;
   tài khoản chưa liên kết hồ sơ nhân viên gọi endpoint 'của mình' -> 404 (không 500).
4. Phiếu lương của Admin & HR (/api/payroll/me/payslips) chỉ trả kỳ 'Đã chốt'.
"""
from datetime import date, timedelta
from typing import Any, Dict, List, Optional

import jwt
import pytest
from fastapi import FastAPI

from backend.routers import (
    attendances as attendances_module,
    leaves as leaves_module,
    overtime as overtime_module,
    payroll as payroll_module,
    rewards as rewards_module,
)
from backend.services.auth_deps import JWT_ALGORITHM, JWT_SECRET
from backend.tests.test_payroll import _InProcessAsgiClient


def _make_headers(user_id: int, role_id: int, role_name: str, username: str) -> Dict[str, str]:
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


ADMIN_HDR = _make_headers(1, 1, "Admin", "admin")
ADMIN_NO_EMP_HDR = _make_headers(99, 1, "Admin", "admin_no_emp")
HR1_HDR = _make_headers(3, 2, "HR", "hr1")
HR2_HDR = _make_headers(4, 2, "HR", "hr2")
EMP_HDR = _make_headers(6, 3, "Employee", "emp1")


class PortalStore:
    def __init__(self) -> None:
        self.users: Dict[int, Dict[str, Any]] = {
            1: {"id": 1, "username": "admin", "employee_name": "Admin User", "department": "CEO", "role_id": 1, "role_name": "Admin"},
            3: {"id": 3, "username": "hr1", "employee_name": "HR One", "department": "HR", "role_id": 2, "role_name": "HR"},
            4: {"id": 4, "username": "hr2", "employee_name": "HR Two", "department": "HR", "role_id": 2, "role_name": "HR"},
            6: {"id": 6, "username": "emp1", "employee_name": "Emp One", "department": "IT", "role_id": 3, "role_name": "Employee"},
            99: {"id": 99, "username": "admin_no_emp", "employee_name": "System Admin", "department": "CEO", "role_id": 1, "role_name": "Admin"},
        }
        # User #99 KHÔNG có hồ sơ nhân viên trong bảng employees
        self.employees: Dict[int, Dict[str, Any]] = {
            101: {"id": 101, "user_id": 1, "employee_code": "ADM01", "full_name": "Admin User", "department": "CEO", "position": "CEO", "status": "Đang làm việc"},
            103: {"id": 103, "user_id": 3, "employee_code": "HR01", "full_name": "HR One", "department": "HR", "position": "HR", "status": "Đang làm việc"},
            104: {"id": 104, "user_id": 4, "employee_code": "HR02", "full_name": "HR Two", "department": "HR", "position": "HR", "status": "Đang làm việc"},
            106: {"id": 106, "user_id": 6, "employee_code": "EMP01", "full_name": "Emp One", "department": "IT", "position": "Dev", "status": "Đang làm việc"},
        }
        self.leave_types: Dict[int, Dict[str, Any]] = {
            1: {"id": 1, "name": "Phép năm", "is_paid": 1},
            4: {"id": 4, "name": "Không lương", "is_paid": 0},
        }
        self.leave_balances: Dict[tuple, Dict[str, Any]] = {
            (1, 2026): {"user_id": 1, "year": 2026, "total_days": 12.0, "used_days": 2.0},
            (3, 2026): {"user_id": 3, "year": 2026, "total_days": 12.0, "used_days": 1.0},
            (6, 2026): {"user_id": 6, "year": 2026, "total_days": 12.0, "used_days": 0.0},
        }
        self.leave_requests: Dict[int, Dict[str, Any]] = {}
        self.overtime_requests: Dict[int, Dict[str, Any]] = {}
        self.holidays: List[Dict[str, Any]] = []
        # Tháng 10/2026 đã chốt lương, tháng 11/2026 là Nháp
        self.payroll_periods: Dict[int, Dict[str, Any]] = {
            1: {"id": 1, "month": 10, "year": 2026, "status": "Đã chốt"},
            2: {"id": 2, "month": 11, "year": 2026, "status": "Nháp"},
        }
        self.payroll_records: List[Dict[str, Any]] = [
            {"id": 1, "period_id": 1, "employee_id": 101, "base_salary": 30000000, "work_days": 26, "standard_days": 26, "base_pay": 30000000, "allowance": 0, "ot_hours": 0, "ot_pay": 0, "ot_exempt": 0, "reward_pay": 0, "reward_pay_nontaxable": 0, "bonus": 0, "deduction": 0, "gross": 30000000, "insurance": 3150000, "taxable_income": 11350000, "tax": 635000, "net_pay": 26215000},
            {"id": 2, "period_id": 2, "employee_id": 101, "base_salary": 30000000, "work_days": 26, "standard_days": 26, "base_pay": 30000000, "allowance": 0, "ot_hours": 0, "ot_pay": 0, "ot_exempt": 0, "reward_pay": 0, "reward_pay_nontaxable": 0, "bonus": 0, "deduction": 0, "gross": 30000000, "insurance": 3150000, "taxable_income": 11350000, "tax": 635000, "net_pay": 26215000},
            {"id": 3, "period_id": 1, "employee_id": 103, "base_salary": 18000000, "work_days": 26, "standard_days": 26, "base_pay": 18000000, "allowance": 0, "ot_hours": 0, "ot_pay": 0, "ot_exempt": 0, "reward_pay": 0, "reward_pay_nontaxable": 0, "bonus": 0, "deduction": 0, "gross": 18000000, "insurance": 1890000, "taxable_income": 610000, "tax": 30500, "net_pay": 16079500},
            {"id": 4, "period_id": 2, "employee_id": 103, "base_salary": 18000000, "work_days": 26, "standard_days": 26, "base_pay": 18000000, "allowance": 0, "ot_hours": 0, "ot_pay": 0, "ot_exempt": 0, "reward_pay": 0, "reward_pay_nontaxable": 0, "bonus": 0, "deduction": 0, "gross": 18000000, "insurance": 1890000, "taxable_income": 610000, "tax": 30500, "net_pay": 16079500},
        ]
        self.rewards: List[Dict[str, Any]] = [
            {"id": 1, "employee_id": 101, "record_type": "Khen thưởng", "form": "Tiền mặt", "title": "Thưởng Admin", "reason": "KPI", "decision_no": "QD-1", "record_date": "2026-10-15", "effective_month": 10, "effective_year": 2026, "amount": 2000000, "is_taxable": 1, "status": "Approved", "created_by": 1, "reviewed_by": 1, "review_note": ""},
            {"id": 2, "employee_id": 103, "record_type": "Khen thưởng", "form": "Tiền mặt", "title": "Thưởng HR", "reason": "KPI", "decision_no": "QD-2", "record_date": "2026-10-15", "effective_month": 10, "effective_year": 2026, "amount": 1000000, "is_taxable": 1, "status": "Approved", "created_by": 1, "reviewed_by": 1, "review_note": ""},
        ]
        self.attendances: List[Dict[str, Any]] = [
            {"id": 1, "user_id": 1, "date": "2026-11-20", "check_in_time": "08:00:00", "check_out_time": "17:30:00", "status": "Đúng giờ"},
            {"id": 2, "user_id": 3, "date": "2026-11-20", "check_in_time": "08:05:00", "check_out_time": "17:35:00", "status": "Đúng giờ"},
        ]
        self._next_lr_id = 10
        self._next_ot_id = 100


class PortalCursor:
    def __init__(self, store: PortalStore) -> None:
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

        # --- employees lookup by user_id ---
        if "FROM `employees` WHERE `user_id` = %s" in q:
            uid = int(params[0])
            emp = next((e for e in self.store.employees.values() if e["user_id"] == uid), None)
            self._one = dict(emp) if emp else None
            return

        if "FROM `employees` e INNER JOIN `users` u ON e.`user_id` = u.`id`" in q:
            eid = int(params[0])
            emp = self.store.employees.get(eid)
            if emp and emp["user_id"] in self.store.users:
                u = self.store.users[emp["user_id"]]
                self._one = {"role_id": u["role_id"], "role_name": u["role_name"]}
            return

        if "FROM `users` u LEFT JOIN `roles` r ON u.`role_id` = r.`id` WHERE u.`id` = %s" in q:
            uid = int(params[0])
            u = self.store.users.get(uid)
            if u:
                self._one = {"role_id": u["role_id"], "role_name": u["role_name"]}
            return

        # --- payroll_periods ---
        if "FROM `payroll_periods` WHERE `month` = %s AND `year` = %s" in q:
            m, y = int(params[0]), int(params[1])
            p = next((p for p in self.store.payroll_periods.values() if p["month"] == m and p["year"] == y), None)
            self._one = dict(p) if p else None
            return
        if "FROM `payroll_periods` WHERE `year` = %s AND `month` = %s" in q:
            y, m = int(params[0]), int(params[1])
            p = next((p for p in self.store.payroll_periods.values() if p["month"] == m and p["year"] == y), None)
            self._one = dict(p) if p else None
            return

        # --- payroll_records (/me/payslips) ---
        if "FROM `payroll_records` r INNER JOIN `payroll_periods` p" in q and "p.status = 'Đã chốt'" in q:
            eid = int(params[0])
            emp = self.store.employees.get(eid)
            res = []
            for r in self.store.payroll_records:
                if r["employee_id"] != eid:
                    continue
                p = self.store.payroll_periods.get(r["period_id"])
                if not p or p["status"] != "Đã chốt":
                    continue
                row = dict(r)
                row.update({
                    "month": p["month"],
                    "year": p["year"],
                    "period_status": p["status"],
                    "employee_code": emp["employee_code"],
                    "full_name": emp["full_name"],
                    "department": emp["department"],
                    "position": emp["position"],
                    "employee_status": emp["status"],
                    "profile_base_salary": r["base_salary"],
                    "dependents_count": 0,
                    "has_insurance": 1,
                })
                res.append(row)
            self._all = res
            return

        # --- rewards (/mine) ---
        if "FROM `reward_discipline_records` r" in q and "WHERE r.employee_id = %s AND r.status = 'Approved'" in q:
            eid = int(params[0])
            emp = self.store.employees.get(eid)
            res = []
            for r in self.store.rewards:
                if r["employee_id"] == eid and r["status"] == "Approved":
                    row = dict(r)
                    row.update({
                        "employee_code": emp["employee_code"],
                        "full_name": emp["full_name"],
                        "department": emp["department"],
                        "creator_name": "Admin",
                        "reviewer_name": "Admin",
                    })
                    res.append(row)
            self._all = res
            return

        # --- holidays ---
        if "FROM `holidays`" in q:
            self._all = list(self.store.holidays)
            return

        # --- leave_types ---
        if "FROM `leave_types` WHERE `id` = %s" in q:
            lt = self.store.leave_types.get(int(params[0]))
            self._one = dict(lt) if lt else None
            return

        # --- leave_balances ---
        if "FROM `leave_balances` WHERE `user_id` = %s AND `year` = %s" in q:
            key = (int(params[0]), int(params[1]))
            bal = self.store.leave_balances.get(key)
            self._one = dict(bal) if bal else None
            return
        if q.startswith("UPDATE `leave_balances` SET `used_days` = `used_days` + %s"):
            days, uid, yr = float(params[0]), int(params[1]), int(params[2])
            self.store.leave_balances[(uid, yr)]["used_days"] += days
            return
        if q.startswith("INSERT INTO `leave_balances`"):
            uid, yr = int(params[0]), int(params[1])
            used = float(params[2]) if len(params) > 2 else 0.0
            self.store.leave_balances[(uid, yr)] = {"user_id": uid, "year": yr, "total_days": 12.0, "used_days": used}
            return

        # --- leave_requests ---
        if "FROM `leave_requests` WHERE `user_id` = %s AND `status` IN ('Pending', 'Approved') AND `start_date` <= %s AND `end_date` >= %s" in q:
            uid, end_d, start_d = int(params[0]), str(params[1]), str(params[2])
            found = next(
                (r for r in self.store.leave_requests.values()
                 if r["user_id"] == uid and r["status"] in ("Pending", "Approved")
                 and r["start_date"] <= end_d and r["end_date"] >= start_d),
                None,
            )
            self._one = {"id": found["id"]} if found else None
            return
        if q.startswith("INSERT INTO `leave_requests`"):
            rid = self.store._next_lr_id
            self.store._next_lr_id += 1
            if "'Approved'" in q:
                uid, lt_id, s_d, e_d, reason, app_by = params
                self.store.leave_requests[rid] = {
                    "id": rid, "user_id": int(uid), "leave_type_id": int(lt_id),
                    "start_date": s_d, "end_date": e_d, "reason": reason,
                    "status": "Approved", "approved_by": int(app_by), "review_note": "Admin tự duyệt",
                }
            else:
                uid, lt_id, s_d, e_d, reason = params
                self.store.leave_requests[rid] = {
                    "id": rid, "user_id": int(uid), "leave_type_id": int(lt_id),
                    "start_date": s_d, "end_date": e_d, "reason": reason,
                    "status": "Pending", "approved_by": None, "review_note": "",
                }
            self.lastrowid = rid
            return
        if q.startswith("SELECT * FROM `leave_requests` WHERE `id` = %s"):
            r = self.store.leave_requests.get(int(params[0]))
            self._one = dict(r) if r else None
            return
        if q.startswith("UPDATE `leave_requests` SET `status` = 'Approved'"):
            app_by, rid = int(params[0]), int(params[1])
            self.store.leave_requests[rid]["status"] = "Approved"
            self.store.leave_requests[rid]["approved_by"] = app_by
            return
        if "FROM `leave_requests` lr JOIN `users` u" in q and "WHERE lr.user_id = %s" in q:
            uid = int(params[0])
            u = self.store.users[uid]
            res = []
            for r in self.store.leave_requests.values():
                if r["user_id"] == uid:
                    row = dict(r)
                    row.update({
                        "employee_name": u["employee_name"],
                        "department": u["department"],
                        "leave_type_name": self.store.leave_types[r["leave_type_id"]]["name"],
                        "is_paid": self.store.leave_types[r["leave_type_id"]]["is_paid"],
                        "approver_name": self.store.users[r["approved_by"]]["employee_name"] if r["approved_by"] else None,
                        "created_at": "2026-11-20 09:00:00",
                    })
                    res.append(row)
            self._all = res
            return

        # --- overtime_requests ---
        if "FROM `overtime_requests` WHERE `employee_id` = %s AND `work_date` = %s" in q:
            eid, wd = int(params[0]), str(params[1])
            found = next(
                (r for r in self.store.overtime_requests.values()
                 if r["employee_id"] == eid and r["work_date"] == wd and r["status"] in ("Pending", "Approved")),
                None,
            )
            self._one = {"id": found["id"]} if found else None
            return
        if q.startswith("INSERT INTO `overtime_requests`"):
            oid = self.store._next_ot_id
            self.store._next_ot_id += 1
            if "'Approved'" in q:
                eid, wd, req_h, app_h, ot_type, reason, rev_by = params
                self.store.overtime_requests[oid] = {
                    "id": oid, "employee_id": int(eid), "work_date": wd,
                    "requested_hours": float(req_h), "approved_hours": float(app_h),
                    "ot_type": ot_type, "reason": reason, "status": "Approved",
                    "reviewed_by": int(rev_by), "review_note": "Admin tự duyệt",
                }
            else:
                eid, wd, req_h, ot_type, reason = params
                self.store.overtime_requests[oid] = {
                    "id": oid, "employee_id": int(eid), "work_date": wd,
                    "requested_hours": float(req_h), "approved_hours": None,
                    "ot_type": ot_type, "reason": reason, "status": "Pending",
                    "reviewed_by": None, "review_note": "",
                }
            self.lastrowid = oid
            return
        if q.startswith("SELECT * FROM `overtime_requests` WHERE `id` = %s"):
            r = self.store.overtime_requests.get(int(params[0]))
            self._one = dict(r) if r else None
            return
        if q.startswith("UPDATE `overtime_requests` SET `status` = 'Approved'"):
            app_h, rev_by, note, oid = params
            self.store.overtime_requests[int(oid)].update({
                "status": "Approved",
                "approved_hours": float(app_h),
                "reviewed_by": int(rev_by),
                "review_note": note or "",
            })
            return
        if "FROM `overtime_requests` r INNER JOIN `employees` e" in q and "WHERE r.employee_id = %s" in q:
            eid = int(params[0])
            emp = self.store.employees[eid]
            res = []
            for r in self.store.overtime_requests.values():
                if r["employee_id"] == eid:
                    row = dict(r)
                    row.update({
                        "employee_code": emp["employee_code"],
                        "full_name": emp["full_name"],
                        "department": emp["department"],
                        "user_id": emp["user_id"],
                        "reviewer_name": self.store.users[r["reviewed_by"]]["employee_name"] if r["reviewed_by"] else "",
                    })
                    res.append(row)
            self._all = res
            return

        # --- attendances ---
        if "FROM `attendances` a LEFT JOIN `users` u" in q:
            uid = int(params[0]) if params else None
            res = []
            for a in self.store.attendances:
                if uid is None or a["user_id"] == uid:
                    u = self.store.users[a["user_id"]]
                    row = dict(a)
                    row.update({"employee_name": u["employee_name"], "department": u["department"], "username": u["username"]})
                    res.append(row)
            self._all = res
            self._one = res[0] if res else None
            return

    def fetchone(self):
        return self._one

    def fetchall(self):
        return self._all


class PortalConn:
    def __init__(self, store: PortalStore) -> None:
        self.store = store

    def cursor(self):
        return PortalCursor(self.store)

    def autocommit(self, _flag: bool) -> None:
        pass

    def commit(self) -> None:
        pass

    def rollback(self) -> None:
        pass

    def close(self) -> None:
        pass


@pytest.fixture
def portal_env(monkeypatch):
    import anyio

    async def _run_sync_inline(func, *args, **kwargs):
        return func(*args)

    monkeypatch.setattr(anyio.to_thread, "run_sync", _run_sync_inline)

    store = PortalStore()
    app = FastAPI()
    for mod in (leaves_module, overtime_module, payroll_module, rewards_module, attendances_module):
        app.include_router(mod.router)

    monkeypatch.setattr(leaves_module, "get_db", lambda: PortalConn(store))
    monkeypatch.setattr(overtime_module, "_require_db", lambda: PortalConn(store))
    monkeypatch.setattr(payroll_module, "_require_db", lambda: PortalConn(store))
    monkeypatch.setattr(rewards_module, "_require_db", lambda: PortalConn(store))
    monkeypatch.setattr(attendances_module, "get_db", lambda: PortalConn(store))
    monkeypatch.setattr(attendances_module, "ensure_attendances_seed", lambda _c: None)

    return _InProcessAsgiClient(app), store


def _upcoming_weekday_iso(offset_days: int = 1) -> str:
    d = date.today() + timedelta(days=offset_days)
    while d.weekday() == 6:  # Tránh Chủ nhật để kiểm tra giới hạn 4h ngày thường
        d += timedelta(days=1)
    return d.strftime("%Y-%m-%d")


# 1. HR tạo đơn nghỉ phép & tăng ca -> Pending; HR tự duyệt / HR khác duyệt -> 403; Admin duyệt -> 200
def test_1_hr_leave_and_ot_pending_no_self_approve_admin_approves(portal_env):
    client, store = portal_env
    ot_day = _upcoming_weekday_iso(2)

    # HR #3 tạo đơn nghỉ phép -> Pending
    r_lr = client.post(
        "/api/leaves/requests",
        headers=HR1_HDR,
        json={"leave_type_id": 1, "start_date": "2026-11-24", "end_date": "2026-11-25", "reason": "HR nghỉ phép"},
    )
    assert r_lr.status_code == 200
    lr_id = r_lr.json()["id"]
    assert r_lr.json()["status"] == "Pending"
    assert store.leave_requests[lr_id]["status"] == "Pending"

    # HR #3 tạo đơn tăng ca -> Pending
    r_ot = client.post(
        "/api/overtime/requests",
        headers=HR1_HDR,
        json={"work_date": ot_day, "requested_hours": 2.0, "reason": "HR tăng ca"},
    )
    assert r_ot.status_code == 201
    ot_id = r_ot.json()["data"]["id"]
    assert r_ot.json()["data"]["status"] == "Pending"

    # HR #3 tự duyệt đơn của mình -> 403
    assert client.post(f"/api/leaves/requests/{lr_id}/approve", headers=HR1_HDR, json={}).status_code == 403
    assert client.post(f"/api/overtime/requests/{ot_id}/approve", headers=HR1_HDR, json={}).status_code == 403

    # HR #4 duyệt đơn của HR #3 -> 403 (đơn của HR chỉ Admin duyệt)
    assert client.post(f"/api/leaves/requests/{lr_id}/approve", headers=HR2_HDR, json={}).status_code == 403
    assert client.post(f"/api/overtime/requests/{ot_id}/approve", headers=HR2_HDR, json={}).status_code == 403

    # Admin (#1) duyệt đơn nghỉ phép & tăng ca của HR #3 -> 200
    bal_before = store.leave_balances[(3, 2026)]["used_days"]
    assert client.post(f"/api/leaves/requests/{lr_id}/approve", headers=ADMIN_HDR, json={}).status_code == 200
    assert store.leave_requests[lr_id]["status"] == "Approved"
    assert store.leave_balances[(3, 2026)]["used_days"] == bal_before + 2.0

    assert client.post(f"/api/overtime/requests/{ot_id}/approve", headers=ADMIN_HDR, json={}).status_code == 200
    assert store.overtime_requests[ot_id]["status"] == "Approved"


# 2. Admin tạo đơn nghỉ phép & tăng ca -> Approved ngay, trừ quỹ phép, nhãn 'Admin tự duyệt', vẫn kiểm tra đủ luật
def test_2_admin_auto_approve_leave_and_ot_with_validations(portal_env):
    client, store = portal_env
    ot_day_1 = _upcoming_weekday_iso(1)
    ot_day_2 = _upcoming_weekday_iso(3)

    bal_before = store.leave_balances[(1, 2026)]["used_days"]  # 2.0 / 12.0 -> còn 10.0

    # Admin tạo đơn nghỉ phép 2 ngày -> Approved ngay + trừ 2 ngày phép + review_note='Admin tự duyệt'
    r_lr = client.post(
        "/api/leaves/requests",
        headers=ADMIN_HDR,
        json={"leave_type_id": 1, "start_date": "2026-11-10", "end_date": "2026-11-11", "reason": "Admin nghỉ"},
    )
    assert r_lr.status_code == 200
    body = r_lr.json()
    assert body["status"] == "Approved"
    assert body["approved_by"] == 1
    assert body["review_note"] == "Admin tự duyệt"
    assert store.leave_balances[(1, 2026)]["used_days"] == bal_before + 2.0

    # Admin tạo đơn trùng ngày -> 400
    r_dup = client.post(
        "/api/leaves/requests",
        headers=ADMIN_HDR,
        json={"leave_type_id": 1, "start_date": "2026-11-11", "end_date": "2026-11-12", "reason": "Trùng ngày"},
    )
    assert r_dup.status_code == 400

    # Admin tạo đơn vượt số dư phép còn lại (còn 8 ngày, xin 10 ngày) -> 400
    r_over_bal = client.post(
        "/api/leaves/requests",
        headers=ADMIN_HDR,
        json={"leave_type_id": 1, "start_date": "2026-12-01", "end_date": "2026-12-10", "reason": "Quá số phép"},
    )
    assert r_over_bal.status_code == 400

    # Admin tạo đơn nghỉ phép thuộc tháng đã chốt lương (2026-10) -> 400
    r_fin_lr = client.post(
        "/api/leaves/requests",
        headers=ADMIN_HDR,
        json={"leave_type_id": 1, "start_date": "2026-10-05", "end_date": "2026-10-05", "reason": "Tháng đã chốt"},
    )
    assert r_fin_lr.status_code == 400

    # Admin tạo đơn tăng ca hợp lệ (3h ngày thường) -> Approved ngay + review_note='Admin tự duyệt'
    r_ot = client.post(
        "/api/overtime/requests",
        headers=ADMIN_HDR,
        json={"work_date": ot_day_1, "requested_hours": 3.0, "reason": "Admin OT"},
    )
    assert r_ot.status_code == 201
    ot_data = r_ot.json()["data"]
    assert ot_data["status"] == "Approved"
    assert ot_data["approved_hours"] == 3.0
    assert ot_data["reviewed_by"] == 1
    assert ot_data["review_note"] == "Admin tự duyệt"

    # Admin tạo đơn tăng ca vượt giới hạn ngày thường (5h > 4h) -> 400
    r_ot_over = client.post(
        "/api/overtime/requests",
        headers=ADMIN_HDR,
        json={"work_date": ot_day_2, "requested_hours": 5.0, "reason": "Quá giờ"},
    )
    assert r_ot_over.status_code == 400

    # Admin tạo đơn tăng ca tháng đã chốt (2026-10-15) -> 400
    r_ot_fin = client.post(
        "/api/overtime/requests",
        headers=ADMIN_HDR,
        json={"work_date": "2026-10-15", "requested_hours": 2.0, "reason": "Tháng đã chốt"},
    )
    assert r_ot_fin.status_code == 400


# 3. Cách ly dữ liệu cá nhân cho Admin/HR, chặn Employee duyệt, và 404 khi chưa liên kết hồ sơ nhân viên
def test_3_my_endpoints_isolation_and_no_employee_profile_404(portal_env):
    client, _ = portal_env
    ot_day = _upcoming_weekday_iso(4)

    # Admin và HR tạo đơn của riêng mình
    r_lr_hr = client.post(
        "/api/leaves/requests",
        headers=HR1_HDR,
        json={"leave_type_id": 1, "start_date": "2026-11-26", "end_date": "2026-11-26", "reason": "HR"},
    )
    r_lr_adm = client.post(
        "/api/leaves/requests",
        headers=ADMIN_HDR,
        json={"leave_type_id": 1, "start_date": "2026-11-27", "end_date": "2026-11-27", "reason": "ADM"},
    )
    r_ot_hr = client.post(
        "/api/overtime/requests",
        headers=HR1_HDR,
        json={"work_date": ot_day, "requested_hours": 2.0, "reason": "HR OT"},
    )
    assert r_lr_hr.status_code == 200 and r_lr_adm.status_code == 200 and r_ot_hr.status_code == 201

    # Mỗi người gọi endpoint của mình chỉ thấy dữ liệu của chính mình
    hr_leaves = client.get("/api/leaves/my-requests/me", headers=HR1_HDR).json()["data"]
    assert len(hr_leaves) == 1 and all(r["user_id"] == 3 for r in hr_leaves)

    adm_leaves = client.get("/api/leaves/my-requests/me", headers=ADMIN_HDR).json()["data"]
    assert len(adm_leaves) == 1 and all(r["user_id"] == 1 for r in adm_leaves)

    hr_rewards = client.get("/api/rewards/mine", headers=HR1_HDR).json()["data"]
    assert len(hr_rewards) == 1 and hr_rewards[0]["employee_id"] == 103

    adm_rewards = client.get("/api/rewards/mine", headers=ADMIN_HDR).json()["data"]
    assert len(adm_rewards) == 1 and adm_rewards[0]["employee_id"] == 101

    hr_att = client.get("/api/attendances/me", headers=HR1_HDR).json()["data"]
    assert len(hr_att) == 1 and hr_att[0]["user_id"] == 3

    # Employee không gọi được endpoint duyệt
    assert client.post(f"/api/leaves/requests/{r_lr_hr.json()['id']}/approve", headers=EMP_HDR, json={}).status_code == 403
    assert client.post(f"/api/overtime/requests/{r_ot_hr.json()['data']['id']}/approve", headers=EMP_HDR, json={}).status_code == 403

    # Tài khoản KHÔNG liên kết hồ sơ nhân viên (user #99) gọi endpoint 'của mình' -> 404 rõ ràng, không 500
    for method, path, body in (
        ("GET", "/api/leaves/balance/me", None),
        ("GET", "/api/leaves/my-requests/me", None),
        ("POST", "/api/leaves/requests", {"leave_type_id": 1, "start_date": "2026-11-28", "end_date": "2026-11-28", "reason": "No emp"}),
        ("GET", "/api/overtime/requests/mine", None),
        ("POST", "/api/overtime/requests", {"work_date": ot_day, "requested_hours": 2.0, "reason": "No emp"}),
        ("GET", "/api/payroll/me/payslips", None),
        ("GET", "/api/rewards/mine", None),
        ("GET", "/api/attendances/me", None),
        ("GET", "/api/attendances/today/me", None),
        ("POST", "/api/attendances/check-in", {}),
    ):
        resp = client.get(path, headers=ADMIN_NO_EMP_HDR) if method == "GET" else client.post(path, headers=ADMIN_NO_EMP_HDR, json=body)
        assert resp.status_code == 404, f"Expected 404 for {method} {path}, got {resp.status_code}"
        assert "chưa liên kết hồ sơ nhân viên" in resp.json().get("detail", "").lower()


# 4. Phiếu lương của Admin & HR chỉ trả các kỳ Đã chốt
def test_4_admin_and_hr_payslips_only_show_finalized_periods(portal_env):
    client, _ = portal_env

    r_adm = client.get("/api/payroll/me/payslips", headers=ADMIN_HDR)
    assert r_adm.status_code == 200
    adm_slips = r_adm.json()["data"]
    assert len(adm_slips) == 1
    assert adm_slips[0]["employee_id"] == 101
    assert adm_slips[0]["period_status"] == "Đã chốt"
    assert adm_slips[0]["month"] == 10 and adm_slips[0]["year"] == 2026

    r_hr = client.get("/api/payroll/me/payslips", headers=HR1_HDR)
    assert r_hr.status_code == 200
    hr_slips = r_hr.json()["data"]
    assert len(hr_slips) == 1
    assert hr_slips[0]["employee_id"] == 103
    assert hr_slips[0]["period_status"] == "Đã chốt"
    assert hr_slips[0]["month"] == 10 and hr_slips[0]["year"] == 2026
