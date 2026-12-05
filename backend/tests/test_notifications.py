"""
Kiểm thử Giai đoạn 1 — Hệ thống thông báo toàn hệ thống (Backend):
1. Nhân viên tạo đơn nghỉ phép -> Admin + HR có hồ sơ NV nhận, người tạo KHÔNG nhận, sysadmin (không có hồ sơ NV) KHÔNG nhận.
2. HR tạo đơn nghỉ phép -> CHỈ Admin có hồ sơ NV nhận; Admin tự duyệt -> KHÔNG ai nhận.
3. Duyệt / từ chối nghỉ phép, tăng ca, khen thưởng/kỷ luật -> chủ đơn/người tạo nhận (kèm lý do từ chối);
   kỷ luật đã duyệt gửi cho nhân viên KHÔNG lộ nội dung lý do chi tiết (reason).
4. Chốt kỳ lương -> mỗi nhân viên trong kỳ nhận đúng 1 thông báo; chốt lại lần 2 trả 400 và không gửi trùng.
5. Giả lập lỗi khi chèn thông báo -> không làm hỏng hành động duyệt đơn (trả 200) và có ghi log lỗi (caplog).
6. API /api/notifications: không token -> 401; User A không đọc/đánh dấu/xóa thông báo của User B (404);
   unread-count cập nhật đúng sau read và read-all; phân trang limit/offset & unread_only; sysadmin đọc được thông báo system.
"""
import logging
from datetime import datetime
from typing import Any, Dict, List, Optional

import anyio
import jwt
import pytest
from fastapi import FastAPI

from backend.routers import (
    leaves as leaves_module,
    notifications as notifications_module,
    overtime as overtime_module,
    payroll as payroll_module,
    rewards as rewards_module,
)
from backend.services.auth_deps import JWT_ALGORITHM, JWT_SECRET
from backend.tests.test_rbac_all_routers import _RbacAsgiClient


def _hdr(user_id: int, role_id: int, role_name: str, username: str, employee_name: str = "") -> Dict[str, str]:
    token = jwt.encode(
        {
            "sub": str(user_id),
            "user_id": user_id,
            "role_id": role_id,
            "role_name": role_name,
            "username": username,
            "employee_name": employee_name or username,
        },
        JWT_SECRET,
        algorithm=JWT_ALGORITHM,
    )
    return {"Authorization": f"Bearer {token}"}


ADMIN_HDR = _hdr(1, 1, "Admin", "admin", "Giám đốc Admin")
SYSADMIN_HDR = _hdr(99, 1, "Admin", "sysadmin", "System Admin")
HR_HDR = _hdr(3, 2, "HR", "hr.user", "Chuyên viên HR")
EMP1_HDR = _hdr(6, 3, "Employee", "emp1", "Nguyễn Văn A")
EMP2_HDR = _hdr(7, 3, "Employee", "emp2", "Trần Thị B")


class _FakeNotifDB:
    def __init__(self) -> None:
        self.roles = {
            1: {"id": 1, "role_name": "Admin"},
            2: {"id": 2, "role_name": "HR"},
            3: {"id": 3, "role_name": "Employee"},
        }
        self.users = {
            1: {"id": 1, "username": "admin", "employee_name": "Giám đốc Admin", "role_id": 1, "department": "Ban Giám Đốc"},
            3: {"id": 3, "username": "hr.user", "employee_name": "Chuyên viên HR", "role_id": 2, "department": "Nhân sự"},
            6: {"id": 6, "username": "emp1", "employee_name": "Nguyễn Văn A", "role_id": 3, "department": "Kỹ thuật"},
            7: {"id": 7, "username": "emp2", "employee_name": "Trần Thị B", "role_id": 3, "department": "Kỹ thuật"},
            99: {"id": 99, "username": "sysadmin", "employee_name": "System Admin", "role_id": 1, "department": ""},
        }
        # Lưu ý: user 99 (sysadmin) KHÔNG có hồ sơ employees
        self.employees = {
            10: {"id": 10, "user_id": 1, "employee_code": "NV001", "full_name": "Giám đốc Admin", "department": "Ban Giám Đốc", "status": "Đang làm việc"},
            20: {"id": 20, "user_id": 3, "employee_code": "NV002", "full_name": "Chuyên viên HR", "department": "Nhân sự", "status": "Đang làm việc"},
            30: {"id": 30, "user_id": 6, "employee_code": "NV003", "full_name": "Nguyễn Văn A", "department": "Kỹ thuật", "status": "Đang làm việc"},
            31: {"id": 31, "user_id": 7, "employee_code": "NV004", "full_name": "Trần Thị B", "department": "Kỹ thuật", "status": "Đang làm việc"},
        }
        self.leave_types = {1: {"id": 1, "name": "Phép năm", "is_paid": 1}}
        self.leave_balances: Dict[tuple, Dict[str, Any]] = {
            (6, 2026): {"user_id": 6, "year": 2026, "total_days": 12.0, "used_days": 0.0},
            (3, 2026): {"user_id": 3, "year": 2026, "total_days": 12.0, "used_days": 0.0},
            (1, 2026): {"user_id": 1, "year": 2026, "total_days": 12.0, "used_days": 0.0},
        }
        self.leave_requests: List[Dict[str, Any]] = []
        self.overtime_requests: List[Dict[str, Any]] = []
        self.rewards: List[Dict[str, Any]] = []
        self.payroll_periods: Dict[int, Dict[str, Any]] = {
            1: {"id": 1, "month": 11, "year": 2026, "status": "Nháp"},
        }
        self.payroll_records: List[Dict[str, Any]] = [
            {"id": 1, "period_id": 1, "employee_id": 30},
            {"id": 2, "period_id": 1, "employee_id": 31},
        ]
        self.notifications: List[Dict[str, Any]] = []
        self._next_leave_id = 1
        self._next_ot_id = 1
        self._next_reward_id = 1
        self._next_notif_id = 1
        self.fail_on_notif_insert = False

    def connect(self):
        return _FakeConn(self)


class _FakeConn:
    def __init__(self, db: _FakeNotifDB) -> None:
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
    def __init__(self, db: _FakeNotifDB) -> None:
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

        # ---- NOTIFICATIONS ----
        if sl.startswith("insert into `notifications`"):
            if self.db.fail_on_notif_insert:
                raise RuntimeError("Simulated DB error on INSERT INTO notifications")
            uid, ntype, title, body, link_page, rel_type, rel_id, ann_id = params
            nid = self.db._next_notif_id
            self.db._next_notif_id += 1
            self.db.notifications.append({
                "id": nid,
                "user_id": int(uid),
                "type": ntype,
                "title": title,
                "body": body,
                "link_page": link_page,
                "related_type": rel_type,
                "related_id": rel_id,
                "announcement_id": ann_id,
                "is_read": 0,
                "created_at": datetime(2026, 11, 20, 10, 0, nid % 60),
                "read_at": None,
            })
            self.lastrowid = nid
            self.rowcount = 1
            return

        if "from `notifications`" in sl and sl.startswith("select count(*) as cnt"):
            uid = int(params[0])
            unread_only = "`is_read` = 0" in sl
            cnt = sum(
                1 for n in self.db.notifications
                if n["user_id"] == uid and (not unread_only or n["is_read"] == 0)
            )
            self._rows = [{"cnt": cnt}]
            return

        if "from `notifications`" in sl and sl.startswith("select * from `notifications`"):
            uid = int(params[0])
            limit = int(params[-2])
            offset = int(params[-1])
            unread_only = "`is_read` = 0" in sl
            matched = [
                dict(n) for n in self.db.notifications
                if n["user_id"] == uid and (not unread_only or n["is_read"] == 0)
            ]
            matched.sort(key=lambda r: (r["created_at"], r["id"]), reverse=True)
            self._rows = matched[offset: offset + limit]
            return

        if sl.startswith("update `notifications` set `is_read` = 1") and "where `user_id` = %s and `is_read` = 0" in sl:
            uid = int(params[0])
            updated = 0
            for n in self.db.notifications:
                if n["user_id"] == uid and n["is_read"] == 0:
                    n["is_read"] = 1
                    n["read_at"] = datetime.now()
                    updated += 1
            self.rowcount = updated
            return

        if (
            sl.startswith("select `id`, `is_read` from `notifications` where `id` = %s and `user_id` = %s")
            or sl.startswith("select `id` from `notifications` where `id` = %s and `user_id` = %s")
        ):
            nid, uid = int(params[0]), int(params[1])
            row = next((n for n in self.db.notifications if n["id"] == nid and n["user_id"] == uid), None)
            self._rows = [dict(row)] if row else []
            return

        if sl.startswith("update `notifications` set `is_read` = 1") and "where `id` = %s and `user_id` = %s" in sl:
            nid, uid = int(params[0]), int(params[1])
            for n in self.db.notifications:
                if n["id"] == nid and n["user_id"] == uid:
                    n["is_read"] = 1
                    n["read_at"] = datetime.now()
                    self.rowcount = 1
            return

        if sl.startswith("delete from `notifications` where `id` = %s and `user_id` = %s"):
            nid, uid = int(params[0]), int(params[1])
            before = len(self.db.notifications)
            self.db.notifications = [
                n for n in self.db.notifications if not (n["id"] == nid and n["user_id"] == uid)
            ]
            self.rowcount = before - len(self.db.notifications)
            return

        # ---- NOTIFICATION SERVICE LOOKUPS ----
        if "as display_name from `users` u" in sl:
            uid = int(params[0])
            u = self.db.users.get(uid)
            e = next((emp for emp in self.db.employees.values() if emp["user_id"] == uid), None)
            name = (e["full_name"] if e else None) or (u["employee_name"] if u else "")
            self._rows = [{"display_name": name}] if name else []
            return

        if sl.startswith("select `user_id` from `employees` where `id` = %s"):
            emp = self.db.employees.get(int(params[0]))
            self._rows = [{"user_id": emp["user_id"]}] if emp else []
            return

        if sl.startswith("select distinct u.`id` from `users` u inner join `employees` e"):
            is_admin_and_hr = "in (1, 2)" in sl
            allowed_roles = {1, 2} if is_admin_and_hr else {1}
            uids = []
            for e in self.db.employees.values():
                if e.get("status") == "Đã nghỉ việc":
                    continue
                u = self.db.users.get(e["user_id"])
                if u and u["role_id"] in allowed_roles:
                    uids.append(u["id"])
            self._rows = [{"id": uid} for uid in sorted(set(uids))]
            return

        if sl.startswith("select u.`role_id`, r.`role_name` from `users` u"):
            uid = int(params[0])
            u = self.db.users.get(uid)
            if u:
                r = self.db.roles.get(u["role_id"], {})
                self._rows = [{"role_id": u["role_id"], "role_name": r.get("role_name", "Employee")}]
            return

        # ---- EMPLOYEES LOOKUPS ----
        if sl.startswith("select `id` from `employees` where `user_id` = %s"):
            uid = int(params[0])
            emp = next((e for e in self.db.employees.values() if e["user_id"] == uid), None)
            self._rows = [{"id": emp["id"]}] if emp else []
            return

        if sl.startswith("select `id` from `employees` where `id` = %s"):
            emp = self.db.employees.get(int(params[0]))
            self._rows = [{"id": emp["id"]}] if emp else []
            return

        # ---- PAYROLL PERIODS & RECORDS ----
        if sl.startswith("select `status` from `payroll_periods` where `month` = %s and `year` = %s"):
            m, y = int(params[0]), int(params[1])
            p = next((p for p in self.db.payroll_periods.values() if p["month"] == m and p["year"] == y), None)
            self._rows = [{"status": p["status"]}] if p else []
            return

        if sl.startswith("select * from `payroll_periods` where `id` = %s"):
            p = self.db.payroll_periods.get(int(params[0]))
            self._rows = [dict(p)] if p else []
            return

        if sl.startswith("select count(*) as cnt from `payroll_records` where `period_id` = %s"):
            pid = int(params[0])
            cnt = sum(1 for r in self.db.payroll_records if r["period_id"] == pid)
            self._rows = [{"cnt": cnt}]
            return

        if sl.startswith("update `payroll_periods` set `status` = 'đã chốt' where `id` = %s"):
            p = self.db.payroll_periods.get(int(params[0]))
            if p:
                p["status"] = "Đã chốt"
                self.rowcount = 1
            return

        if "from `payroll_records` r inner join `employees` e" in sl:
            pid = int(params[0])
            uids = []
            for r in self.db.payroll_records:
                if r["period_id"] == pid:
                    emp = self.db.employees.get(r["employee_id"])
                    if emp and emp.get("user_id") is not None:
                        uids.append(emp["user_id"])
            self._rows = [{"user_id": uid} for uid in sorted(set(uids))]
            return

        # ---- LEAVES ----
        if sl.startswith("select `id` from `leave_requests` where `user_id` = %s"):
            uid, end_d, start_d = int(params[0]), str(params[1]), str(params[2])
            hit = next(
                (
                    r for r in self.db.leave_requests
                    if r["user_id"] == uid and r["status"] in ("Pending", "Approved")
                    and r["start_date"] <= end_d and r["end_date"] >= start_d
                ),
                None,
            )
            self._rows = [{"id": hit["id"]}] if hit else []
            return

        if sl.startswith("select `is_paid` from `leave_types` where `id` = %s"):
            lt = self.db.leave_types.get(int(params[0]))
            self._rows = [{"is_paid": lt["is_paid"]}] if lt else []
            return

        if "from `leave_balances` where `user_id` = %s and `year` = %s" in sl:
            bal = self.db.leave_balances.get((int(params[0]), int(params[1])))
            self._rows = [dict(bal)] if bal else []
            return

        if sl.startswith("update `leave_balances`"):
            days, uid, yr = float(params[0]), int(params[1]), int(params[2])
            bal = self.db.leave_balances.get((uid, yr))
            if bal:
                bal["used_days"] += days
            return

        if sl.startswith("insert into `leave_balances`"):
            uid, yr, days = int(params[0]), int(params[1]), float(params[2])
            self.db.leave_balances[(uid, yr)] = {"user_id": uid, "year": yr, "total_days": 12.0, "used_days": days}
            return

        if sl.startswith("insert into `leave_requests`"):
            lid = self.db._next_leave_id
            self.db._next_leave_id += 1
            is_auto = "'approved'" in sl
            self.db.leave_requests.append({
                "id": lid,
                "user_id": int(params[0]),
                "leave_type_id": int(params[1]),
                "start_date": str(params[2]),
                "end_date": str(params[3]),
                "reason": str(params[4]),
                "status": "Approved" if is_auto else "Pending",
                "approved_by": int(params[5]) if is_auto else None,
            })
            self.lastrowid = lid
            self.rowcount = 1
            return

        if sl.startswith("select * from `leave_requests` where `id` = %s") or sl.startswith("select user_id, status, start_date, end_date from `leave_requests` where `id` = %s"):
            lid = int(params[0])
            row = next((r for r in self.db.leave_requests if r["id"] == lid), None)
            self._rows = [dict(row)] if row else []
            return

        if sl.startswith("update `leave_requests` set `status` = 'approved'"):
            approver_id, lid = int(params[0]), int(params[1])
            for r in self.db.leave_requests:
                if r["id"] == lid:
                    r["status"] = "Approved"
                    r["approved_by"] = approver_id
                    self.rowcount = 1
            return

        if sl.startswith("update `leave_requests` set `status` = 'rejected'"):
            approver_id, lid = int(params[0]), int(params[1])
            for r in self.db.leave_requests:
                if r["id"] == lid:
                    r["status"] = "Rejected"
                    r["approved_by"] = approver_id
                    self.rowcount = 1
            return

        # ---- OVERTIME ----
        if sl.startswith("select `id` from `holidays`"):
            self._rows = []
            return

        if sl.startswith("select `id`, `status` from `overtime_requests` where `employee_id` = %s and `work_date` = %s"):
            emp_id, wd = int(params[0]), str(params[1])
            hit = next(
                (r for r in self.db.overtime_requests if r["employee_id"] == emp_id and r["work_date"] == wd and r["status"] in ("Pending", "Approved")),
                None,
            )
            self._rows = [dict(hit)] if hit else []
            return

        if sl.startswith("insert into `overtime_requests`"):
            oid = self.db._next_ot_id
            self.db._next_ot_id += 1
            self.db.overtime_requests.append({
                "id": oid,
                "employee_id": int(params[0]),
                "work_date": str(params[1]),
                "requested_hours": str(params[2]),
                "approved_hours": None,
                "ot_type": str(params[3]),
                "reason": str(params[4]),
                "status": "Pending",
            })
            self.lastrowid = oid
            self.rowcount = 1
            return

        if sl.startswith("select * from `overtime_requests` where `id` = %s"):
            oid = int(params[0])
            row = next((r for r in self.db.overtime_requests if r["id"] == oid), None)
            self._rows = [dict(row)] if row else []
            return

        if sl.startswith("update `overtime_requests` set `status` = 'approved'"):
            app_h, rev_by, note, oid = params
            for r in self.db.overtime_requests:
                if r["id"] == int(oid):
                    r["status"] = "Approved"
                    r["approved_hours"] = app_h
                    r["reviewed_by"] = int(rev_by)
                    r["review_note"] = note
                    self.rowcount = 1
            return

        if sl.startswith("update `overtime_requests` set `status` = 'rejected'"):
            rev_by, note, oid = params
            for r in self.db.overtime_requests:
                if r["id"] == int(oid):
                    r["status"] = "Rejected"
                    r["approved_hours"] = None
                    r["reviewed_by"] = int(rev_by)
                    r["review_note"] = note
                    self.rowcount = 1
            return

        # ---- REWARDS & DISCIPLINES ----
        if sl.startswith("insert into `reward_discipline_records`"):
            rid = self.db._next_reward_id
            self.db._next_reward_id += 1
            self.db.rewards.append({
                "id": rid,
                "employee_id": int(params[0]),
                "record_type": str(params[1]),
                "form": str(params[2]),
                "title": str(params[3]),
                "reason": str(params[4]),
                "decision_no": params[5],
                "record_date": str(params[6]),
                "effective_month": params[7],
                "effective_year": params[8],
                "amount": float(params[9]),
                "is_taxable": int(params[10]),
                "status": str(params[11]),
                "created_by": int(params[12]),
                "reviewed_by": params[13],
            })
            self.lastrowid = rid
            self.rowcount = 1
            return

        if sl.startswith("select * from `reward_discipline_records` where `id` = %s"):
            rid = int(params[0])
            row = next((r for r in self.db.rewards if r["id"] == rid), None)
            self._rows = [dict(row)] if row else []
            return

        if sl.startswith("update `reward_discipline_records` set `status` = 'approved'"):
            rev_by, note, rid = params
            for r in self.db.rewards:
                if r["id"] == int(rid):
                    r["status"] = "Approved"
                    r["reviewed_by"] = int(rev_by)
                    r["review_note"] = note
                    self.rowcount = 1
            return

        if sl.startswith("update `reward_discipline_records` set `status` = 'rejected'"):
            rev_by, note, rid = params
            for r in self.db.rewards:
                if r["id"] == int(rid):
                    r["status"] = "Rejected"
                    r["reviewed_by"] = int(rev_by)
                    r["review_note"] = note
                    self.rowcount = 1
            return

    def fetchone(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return list(self._rows)


@pytest.fixture
def notif_env(monkeypatch):
    async def _inline_run_sync(func, *args, **kwargs):
        return func(*args)

    monkeypatch.setattr(anyio.to_thread, "run_sync", _inline_run_sync)

    db = _FakeNotifDB()
    monkeypatch.setattr(leaves_module, "get_db", db.connect)
    monkeypatch.setattr(overtime_module, "_require_db", db.connect)
    monkeypatch.setattr(rewards_module, "_require_db", db.connect)
    monkeypatch.setattr(payroll_module, "_require_db", db.connect)
    monkeypatch.setattr(notifications_module, "get_db", db.connect)

    app = FastAPI()
    app.include_router(leaves_module.router)
    app.include_router(overtime_module.router)
    app.include_router(rewards_module.router)
    app.include_router(payroll_module.router)
    app.include_router(notifications_module.router)
    client = _RbacAsgiClient(app)
    return client, db


def test_1_employee_leave_notifies_admin_and_hr_not_requester_or_sysadmin(notif_env):
    client, db = notif_env
    res = client.post(
        "/api/leaves/requests",
        json={"leave_type_id": 1, "start_date": "2026-11-25", "end_date": "2026-11-26", "reason": "Việc gia đình"},
        headers=EMP1_HDR,
    )
    assert res.status_code == 200, res.text

    recipients = sorted(n["user_id"] for n in db.notifications)
    # Admin (1) và HR (3) đều có hồ sơ NV -> nhận; emp1 (6) và sysadmin (99, không có hồ sơ NV) KHÔNG nhận
    assert recipients == [1, 3]
    assert all(n["type"] == "leave_request" and n["link_page"] == "leaves" for n in db.notifications)


def test_2_hr_leave_notifies_only_admin_and_admin_auto_approve_notifies_nobody(notif_env):
    client, db = notif_env

    # HR tạo đơn -> chỉ Admin có hồ sơ NV (id=1) nhận; HR không tự nhận; sysadmin (99) không nhận
    res_hr = client.post(
        "/api/leaves/requests",
        json={"leave_type_id": 1, "start_date": "2026-11-27", "end_date": "2026-11-27", "reason": "Nghỉ phép"},
        headers=HR_HDR,
    )
    assert res_hr.status_code == 200, res_hr.text
    assert [n["user_id"] for n in db.notifications] == [1]

    # Admin tạo đơn tự duyệt -> không ai nhận thêm thông báo
    db.notifications.clear()
    res_admin = client.post(
        "/api/leaves/requests",
        json={"leave_type_id": 1, "start_date": "2026-11-28", "end_date": "2026-11-28", "reason": "Công tác"},
        headers=ADMIN_HDR,
    )
    assert res_admin.status_code == 200, res_admin.text
    assert db.notifications == []


def test_3_decisions_for_leave_overtime_and_discipline_privacy(notif_env):
    client, db = notif_env

    # 3a. Nghỉ phép: từ chối kèm lý do -> chủ đơn nhận kèm lý do
    r_create = client.post(
        "/api/leaves/requests",
        json={"leave_type_id": 1, "start_date": "2026-11-21", "end_date": "2026-11-21", "reason": "Bận"},
        headers=EMP1_HDR,
    )
    leave_id = r_create.json()["id"]
    db.notifications.clear()

    r_rej = client.post(
        f"/api/leaves/requests/{leave_id}/reject",
        json={"reason": "Đội đang thiếu người trực"},
        headers=HR_HDR,
    )
    assert r_rej.status_code == 200, r_rej.text
    assert len(db.notifications) == 1
    assert db.notifications[0]["user_id"] == 6
    assert db.notifications[0]["type"] == "leave_decision"
    assert "Đội đang thiếu người trực" in db.notifications[0]["body"]

    # 3b. Tăng ca: duyệt giảm giờ -> nhân viên nhận thông báo đúng số giờ duyệt
    db.notifications.clear()
    ot_create = client.post(
        "/api/overtime/requests",
        json={"work_date": datetime.now().strftime("%Y-%m-%d"), "requested_hours": 3.0, "reason": "Deploy gấp"},
        headers=EMP1_HDR,
    )
    assert ot_create.status_code == 201, ot_create.text
    ot_id = ot_create.json()["data"]["id"]
    assert sorted(n["user_id"] for n in db.notifications) == [1, 3]

    db.notifications.clear()
    ot_app = client.post(
        f"/api/overtime/requests/{ot_id}/approve",
        json={"approved_hours": 2.0, "review_note": "Chỉ tính 2 giờ thực tế"},
        headers=ADMIN_HDR,
    )
    assert ot_app.status_code == 200, ot_app.text
    assert len(db.notifications) == 1
    assert db.notifications[0]["user_id"] == 6
    assert db.notifications[0]["type"] == "overtime_decision"
    assert "2 giờ" in db.notifications[0]["body"]
    assert "Chỉ tính 2 giờ thực tế" in db.notifications[0]["body"]

    # 3c. Kỷ luật do HR tạo -> Admin nhận yêu cầu -> Admin duyệt -> HR nhận kết quả & NV nhận thông báo KHÔNG lộ reason chi tiết
    db.notifications.clear()
    secret_reason = "Vi phạm bảo mật nội bộ nghiêm trọng mã XYZ-999"
    disc_create = client.post(
        "/api/rewards",
        json={
            "employee_id": 30,
            "record_type": "Kỷ luật",
            "form": "Khiển trách",
            "title": "Vi phạm nội quy",
            "reason": secret_reason,
            "record_date": "2026-11-20",
            "effective_month": 11,
            "effective_year": 2026,
            "amount": 0,
            "is_taxable": False,
        },
        headers=HR_HDR,
    )
    assert disc_create.status_code == 201, disc_create.json()
    disc_id = disc_create.json()["data"]["id"]
    assert [n["user_id"] for n in db.notifications] == [1]
    assert db.notifications[0]["type"] == "reward_request"

    db.notifications.clear()
    disc_app = client.post(
        f"/api/rewards/{disc_id}/approve",
        json={"review_note": "Đã xem xét"},
        headers=ADMIN_HDR,
    )
    assert disc_app.status_code == 200, disc_app.text
    by_user = {n["user_id"]: n for n in db.notifications}
    assert set(by_user.keys()) == {3, 6}
    emp_notif = by_user[6]
    assert emp_notif["link_page"] == "my-rewards"
    assert secret_reason not in emp_notif["body"]
    assert secret_reason not in emp_notif["title"]


def test_4_finalize_payroll_notifies_each_employee_once_and_blocks_duplicate(notif_env):
    client, db = notif_env

    r1 = client.post("/api/payroll/periods/1/finalize", headers=ADMIN_HDR)
    assert r1.status_code == 200, r1.text
    assert sorted(n["user_id"] for n in db.notifications) == [6, 7]
    assert all(
        n["type"] == "payroll_finalized" and n["link_page"] == "my-payslips" and "11/2026" in n["title"]
        for n in db.notifications
    )

    # Chốt lại lần 2 -> 400 và không tạo thêm thông báo trùng
    r2 = client.post("/api/payroll/periods/1/finalize", headers=ADMIN_HDR)
    assert r2.status_code == 400
    assert len(db.notifications) == 2


def test_5_notification_insert_failure_does_not_break_main_action_and_logs_error(notif_env, caplog):
    client, db = notif_env
    r_create = client.post(
        "/api/leaves/requests",
        json={"leave_type_id": 1, "start_date": "2026-11-22", "end_date": "2026-11-22", "reason": "Nghỉ"},
        headers=EMP1_HDR,
    )
    leave_id = r_create.json()["id"]

    db.fail_on_notif_insert = True
    with caplog.at_level(logging.ERROR, logger="backend.services.notification_service"):
        r_app = client.post(f"/api/leaves/requests/{leave_id}/approve", headers=ADMIN_HDR)

    # Hành động duyệt đơn vẫn thành công 200 và trạng thái đã cập nhật
    assert r_app.status_code == 200, r_app.text
    assert db.leave_requests[0]["status"] == "Approved"
    # Có ghi log lỗi (không except: pass im lặng)
    assert any("Simulated DB error" in rec.getMessage() or (rec.exc_info and "Simulated DB error" in str(rec.exc_info[1])) for rec in caplog.records)


def test_6_notifications_api_auth_isolation_counts_pagination_and_sysadmin(notif_env):
    client, db = notif_env

    # Không có token -> 401
    assert client.get("/api/notifications").status_code == 401
    assert client.get("/api/notifications/unread-count").status_code == 401

    # Nạp thông báo cho emp1 (6), emp2 (7), sysadmin (99)
    from backend.services.notification_service import notify

    conn = db.connect()
    notify(conn, [6], type="leave_decision", title="TB 1 cho emp1", body="Nội dung 1", link_page="my-leaves")
    notify(conn, [6], type="payroll_finalized", title="TB 2 cho emp1", body="Nội dung 2", link_page="my-payslips")
    notify(conn, [6], type="announcement", title="TB 3 cho emp1", body="Nội dung 3")
    notify(conn, [7], type="leave_decision", title="TB riêng của emp2", body="Bí mật của emp2")
    notify(conn, [99], type="system", title="Cảnh báo hệ thống", body="Sysadmin đọc được")

    # emp1 lấy danh sách: chỉ thấy 3 thông báo của mình, mới nhất trước, phân trang hoạt động
    res_p1 = client.get("/api/notifications?limit=2&offset=0", headers=EMP1_HDR)
    assert res_p1.status_code == 200
    body_p1 = res_p1.json()
    assert body_p1["total"] == 3
    assert body_p1["unread_count"] == 3
    assert len(body_p1["data"]) == 2
    assert body_p1["data"][0]["title"] == "TB 3 cho emp1"

    res_p2 = client.get("/api/notifications?limit=2&offset=2", headers=EMP1_HDR)
    assert len(res_p2.json()["data"]) == 1
    assert res_p2.json()["data"][0]["title"] == "TB 1 cho emp1"

    # emp1 KHÔNG thể đánh dấu đã đọc hay xóa thông báo của emp2 (id=4) -> 404
    emp2_notif_id = next(n["id"] for n in db.notifications if n["user_id"] == 7)
    assert client.post(f"/api/notifications/{emp2_notif_id}/read", headers=EMP1_HDR).status_code == 404
    assert client.delete(f"/api/notifications/{emp2_notif_id}", headers=EMP1_HDR).status_code == 404

    # emp1 đánh dấu 1 thông báo đã đọc -> unread-count giảm còn 2, unread_only=true trả 2
    emp1_first_id = body_p1["data"][0]["id"]
    assert client.post(f"/api/notifications/{emp1_first_id}/read", headers=EMP1_HDR).status_code == 200
    assert client.get("/api/notifications/unread-count", headers=EMP1_HDR).json()["unread_count"] == 2
    assert len(client.get("/api/notifications?unread_only=true", headers=EMP1_HDR).json()["data"]) == 2

    # emp1 đánh dấu tất cả đã đọc -> unread-count = 0
    r_all = client.post("/api/notifications/read-all", headers=EMP1_HDR)
    assert r_all.status_code == 200
    assert r_all.json()["updated"] == 2
    assert client.get("/api/notifications/unread-count", headers=EMP1_HDR).json()["unread_count"] == 0

    # emp1 xóa 1 thông báo của mình -> tổng còn 2
    assert client.delete(f"/api/notifications/{emp1_first_id}", headers=EMP1_HDR).status_code == 200
    assert client.get("/api/notifications", headers=EMP1_HDR).json()["total"] == 2

    # sysadmin (không có hồ sơ NV) vẫn đọc được thông báo system của mình
    res_sys = client.get("/api/notifications", headers=SYSADMIN_HDR)
    assert res_sys.status_code == 200
    assert res_sys.json()["total"] == 1
    assert res_sys.json()["data"][0]["type"] == "system"
