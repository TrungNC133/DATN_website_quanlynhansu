"""
Kiểm thử sửa lỗi trang Nghỉ phép & bộ lọc quản lý ở backend:
1. Nhân viên, HR và Admin tạo đơn rồi gọi /api/leaves/my-requests/me -> thấy đúng đơn của mình (kể cả lọc theo năm).
2. Danh sách quản lý (/api/leaves/requests) bằng Admin & HR: lọc status, department, month, year, keyword,
   kết hợp nhiều bộ lọc, đơn vắt qua 2 tháng hiện ở cả 2 tháng, phân trang limit/offset; Employee gọi -> 403.
3. Tái hiện lỗi cũ: tạo đơn xong cả danh sách quản lý và danh sách của mình đều chứa đơn; lỗi SQL không bị nuốt âm thầm.
4. Đơn Admin tự duyệt ('Admin tự duyệt') và đơn HR (Pending) hiện đúng trạng thái & nhãn trong danh sách.
"""
from typing import Any, Dict, List, Optional

import anyio
import jwt
import pytest
from fastapi import FastAPI

from backend.routers import leaves as leaves_module
from backend.services.auth_deps import JWT_ALGORITHM, JWT_SECRET
from backend.tests.test_payroll import _InProcessAsgiClient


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
HR_HDR = _hdr(3, 2, "HR", "hr.tuyendung")
EMP_HDR = _hdr(6, 3, "Employee", "dev.an")


class LeaveFilterStore:
    def __init__(self) -> None:
        self.users = {
            1: {"id": 1, "username": "admin", "employee_name": "Amiya Admin", "department": "CEO", "role_id": 1, "role_name": "Admin"},
            3: {"id": 3, "username": "hr.tuyendung", "employee_name": "Hoàng Kim Chi", "department": "HR", "role_id": 2, "role_name": "HR"},
            6: {"id": 6, "username": "dev.an", "employee_name": "Nguyễn Văn An", "department": "Developer", "role_id": 3, "role_name": "Employee"},
        }
        self.employees = {
            19: {"id": 19, "user_id": 1, "full_name": "Amiya Admin", "department": "CEO"},
            13: {"id": 13, "user_id": 3, "full_name": "Hoàng Kim Chi", "department": "HR"},
            26: {"id": 26, "user_id": 6, "full_name": "Nguyễn Văn An", "department": "Developer"},
        }
        self.leave_types = {
            1: {"id": 1, "name": "Phép năm", "is_paid": 1},
            2: {"id": 2, "name": "Nghỉ ốm", "is_paid": 1},
            4: {"id": 4, "name": "Không lương", "is_paid": 0},
        }
        self.leave_balances = {
            (1, 2026): {"user_id": 1, "year": 2026, "total_days": 14.0, "used_days": 0.0},
            (3, 2026): {"user_id": 3, "year": 2026, "total_days": 12.0, "used_days": 0.0},
            (6, 2026): {"user_id": 6, "year": 2026, "total_days": 12.0, "used_days": 0.0},
        }
        self.leave_requests: Dict[int, Dict[str, Any]] = {}
        self._next_id = 100


class LeaveFilterCursor:
    def __init__(self, store: LeaveFilterStore) -> None:
        self.store = store
        self._one: Optional[Dict[str, Any]] = None
        self._all: List[Dict[str, Any]] = []
        self.lastrowid = 0

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def _enrich(self, r: Dict[str, Any]) -> Dict[str, Any]:
        u = self.store.users[r["user_id"]]
        emp = next((e for e in self.store.employees.values() if e["user_id"] == r["user_id"]), {})
        lt = self.store.leave_types[r["leave_type_id"]]
        app = self.store.users.get(r["approved_by"]) if r.get("approved_by") else None
        return {
            **r,
            "employee_name": emp.get("full_name") or u["employee_name"],
            "department": emp.get("department") or u["department"],
            "username": u["username"],
            "owner_role_id": u["role_id"],
            "owner_role_name": u["role_name"],
            "leave_type_name": lt["name"],
            "is_paid": lt["is_paid"],
            "approver_name": app["employee_name"] if app else None,
            "created_at": "2026-11-01 09:00:00",
        }

    def execute(self, sql: str, params=None) -> None:
        q = " ".join(sql.split())
        self._one = None
        self._all = []

        if "SELECT `id` FROM `employees` WHERE `user_id` = %s" in q:
            uid = int(params[0])
            emp = next((e for e in self.store.employees.values() if e["user_id"] == uid), None)
            self._one = {"id": emp["id"]} if emp else None
            return
        if "FROM `payroll_periods`" in q:
            self._one = None
            return
        if "FROM `leave_types` WHERE `id` = %s" in q:
            lt = self.store.leave_types.get(int(params[0]))
            self._one = dict(lt) if lt else None
            return
        if "FROM `leave_balances` WHERE `user_id` = %s AND `year` = %s" in q:
            bal = self.store.leave_balances.get((int(params[0]), int(params[1])))
            self._one = dict(bal) if bal else None
            return
        if q.startswith("UPDATE `leave_balances` SET `used_days` = `used_days` + %s"):
            days, uid, yr = float(params[0]), int(params[1]), int(params[2])
            self.store.leave_balances[(uid, yr)]["used_days"] += days
            return
        if q.startswith("INSERT INTO `leave_balances`"):
            return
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
            rid = self.store._next_id
            self.store._next_id += 1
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
        if "SELECT DISTINCT YEAR(start_date)" in q:
            yrs = set()
            for r in self.store.leave_requests.values():
                yrs.add(int(r["start_date"][:4]))
                yrs.add(int(r["end_date"][:4]))
            self._all = [{"y": y} for y in yrs]
            return
        if "SELECT DISTINCT COALESCE(NULLIF(e.department" in q:
            depts = {self._enrich(r)["department"] for r in self.store.leave_requests.values()}
            self._all = [{"dept": d} for d in depts]
            return
        if "FROM `leave_requests` lr JOIN `users` u" in q:
            rows = [self._enrich(r) for r in sorted(self.store.leave_requests.values(), key=lambda x: x["id"], reverse=True)]
            p_idx = 0
            p_list = list(params) if params else []
            if "WHERE lr.user_id = %s" in q:
                uid = int(p_list[p_idx]); p_idx += 1
                rows = [r for r in rows if r["user_id"] == uid]
            if "AND lr.status = %s" in q:
                st = str(p_list[p_idx]); p_idx += 1
                rows = [r for r in rows if r["status"] == st]
            if "AND COALESCE(NULLIF(e.department, ''), u.department) = %s" in q:
                dp = str(p_list[p_idx]); p_idx += 1
                rows = [r for r in rows if r["department"] == dp]
            if "AND lr.user_id = %s" in q:
                uid = int(p_list[p_idx]); p_idx += 1
                rows = [r for r in rows if r["user_id"] == uid]
            if "AND lr.start_date <= %s AND lr.end_date >= %s" in q:
                range_end = str(p_list[p_idx]); p_idx += 1
                range_start = str(p_list[p_idx]); p_idx += 1
                rows = [r for r in rows if r["start_date"] <= range_end and r["end_date"] >= range_start]
            if "LIKE %s" in q:
                kw = str(p_list[p_idx]).strip("%").lower()
                p_idx += 4
                rows = [
                    r for r in rows
                    if kw in f"{r['employee_name']} {r['username']} {r['reason']} {r['leave_type_name']}".lower()
                ]
            self._all = rows
            return

    def fetchone(self):
        return self._one

    def fetchall(self):
        return self._all


class LeaveFilterConn:
    def __init__(self, store: LeaveFilterStore) -> None:
        self.store = store

    def cursor(self):
        return LeaveFilterCursor(self.store)

    def autocommit(self, _flag: bool) -> None:
        pass

    def commit(self) -> None:
        pass

    def rollback(self) -> None:
        pass

    def close(self) -> None:
        pass


@pytest.fixture
def leaves_env(monkeypatch):
    async def _run_sync_inline(func, *args, **kwargs):
        return func(*args)

    monkeypatch.setattr(anyio.to_thread, "run_sync", _run_sync_inline)

    store = LeaveFilterStore()
    app = FastAPI()
    app.include_router(leaves_module.router)
    monkeypatch.setattr(leaves_module, "get_db", lambda: LeaveFilterConn(store))
    return _InProcessAsgiClient(app), store


# 1 & 3. Nhân viên, HR, Admin tạo đơn -> cả 'của mình' và 'quản lý' đều thấy đơn ngay
def test_1_and_3_create_then_visible_in_my_and_management_lists(leaves_env):
    client, _ = leaves_env

    for hdr, s_d, e_d, reason in (
        (EMP_HDR, "2026-11-05", "2026-11-05", "NV nghỉ việc riêng"),
        (HR_HDR, "2026-11-12", "2026-11-13", "HR nghỉ phép năm"),
        (ADMIN_HDR, "2026-11-18", "2026-11-18", "Admin nghỉ"),
    ):
        r_create = client.post(
            "/api/leaves/requests",
            headers=hdr,
            json={"leave_type_id": 1, "start_date": s_d, "end_date": e_d, "reason": reason},
        )
        assert r_create.status_code == 200
        created_id = r_create.json()["id"]

        # Danh sách 'của mình' chứa đúng đơn vừa tạo
        r_mine = client.get("/api/leaves/my-requests/me?year=2026", headers=hdr)
        assert r_mine.status_code == 200
        mine_ids = [item["id"] for item in r_mine.json()["data"]]
        assert created_id in mine_ids

        # Danh sách quản lý (Admin & HR) đều chứa đơn vừa tạo
        for mgmt_hdr in (ADMIN_HDR, HR_HDR):
            r_all = client.get("/api/leaves/requests", headers=mgmt_hdr)
            assert r_all.status_code == 200
            all_ids = [item["id"] for item in r_all.json()["data"]]
            assert created_id in all_ids

    # Lọc năm khác không có đơn -> danh sách 'của mình' trả rỗng
    r_2025 = client.get("/api/leaves/my-requests/me?year=2025", headers=EMP_HDR)
    assert r_2025.status_code == 200 and r_2025.json()["data"] == []


# 2 & 4. Lọc backend (status, department, month, year, keyword, đơn vắt qua 2 tháng), 403 Employee, nhãn Admin tự duyệt
def test_2_and_4_management_filters_cross_month_rbac_and_labels(leaves_env):
    client, _ = leaves_env

    # Tạo 3 đơn:
    # - Đơn 1 (Emp, Developer, Pending): vắt qua tháng 10 và tháng 11/2026 (2026-10-30 -> 2026-11-02)
    r_emp = client.post(
        "/api/leaves/requests",
        headers=EMP_HDR,
        json={"leave_type_id": 1, "start_date": "2026-10-30", "end_date": "2026-11-02", "reason": "Nghỉ vắt qua 2 tháng"},
    )
    # - Đơn 2 (HR, HR, Pending): tháng 12/2026
    r_hr = client.post(
        "/api/leaves/requests",
        headers=HR_HDR,
        json={"leave_type_id": 2, "start_date": "2026-12-10", "end_date": "2026-12-11", "reason": "HR khám sức khỏe"},
    )
    # - Đơn 3 (Admin, CEO, Approved — Admin tự duyệt): tháng 11/2026
    r_adm = client.post(
        "/api/leaves/requests",
        headers=ADMIN_HDR,
        json={"leave_type_id": 1, "start_date": "2026-11-20", "end_date": "2026-11-20", "reason": "Admin công việc riêng"},
    )
    emp_id, hr_id, adm_id = r_emp.json()["id"], r_hr.json()["id"], r_adm.json()["id"]

    # Employee gọi API quản lý -> 403
    assert client.get("/api/leaves/requests", headers=EMP_HDR).status_code == 403

    # Lọc từng bộ lọc
    assert {r["id"] for r in client.get("/api/leaves/requests?status=Approved", headers=ADMIN_HDR).json()["data"]} == {adm_id}
    assert {r["id"] for r in client.get("/api/leaves/requests?status=Pending", headers=HR_HDR).json()["data"]} == {emp_id, hr_id}
    assert {r["id"] for r in client.get("/api/leaves/requests?department=Developer", headers=ADMIN_HDR).json()["data"]} == {emp_id}
    assert {r["id"] for r in client.get("/api/leaves/requests?keyword=Kim%20Chi", headers=ADMIN_HDR).json()["data"]} == {hr_id}

    # Đơn vắt qua 2 tháng (2026-10-30 -> 2026-11-02) hiện ở CẢ tháng 10 và tháng 11, không hiện ở tháng 12
    oct_ids = {r["id"] for r in client.get("/api/leaves/requests?month=10&year=2026", headers=ADMIN_HDR).json()["data"]}
    nov_ids = {r["id"] for r in client.get("/api/leaves/requests?month=11&year=2026", headers=ADMIN_HDR).json()["data"]}
    dec_ids = {r["id"] for r in client.get("/api/leaves/requests?month=12&year=2026", headers=ADMIN_HDR).json()["data"]}
    assert oct_ids == {emp_id}
    assert nov_ids == {emp_id, adm_id}
    assert dec_ids == {hr_id}

    # Kết hợp nhiều bộ lọc (AND)
    combo = client.get(
        "/api/leaves/requests?status=Pending&department=Developer&month=11&year=2026&keyword=An",
        headers=HR_HDR,
    ).json()
    assert combo["total"] == 1 and combo["data"][0]["id"] == emp_id
    assert combo["stats"]["pending"] == 1 and combo["stats"]["total"] == 1

    # Phân trang (limit/offset): total & stats vẫn giữ tổng theo bộ lọc
    page1 = client.get("/api/leaves/requests?limit=2&offset=0", headers=ADMIN_HDR).json()
    page2 = client.get("/api/leaves/requests?limit=2&offset=2", headers=ADMIN_HDR).json()
    assert page1["total"] == 3 and len(page1["data"]) == 2
    assert page2["total"] == 3 and len(page2["data"]) == 1

    # Kiểm tra nhãn 'Admin tự duyệt' và trạng thái đơn HR
    all_rows = {r["id"]: r for r in client.get("/api/leaves/requests", headers=ADMIN_HDR).json()["data"]}
    assert all_rows[adm_id]["status"] == "Approved"
    assert all_rows[adm_id]["review_note"] == "Admin tự duyệt"
    assert all_rows[hr_id]["status"] == "Pending"
    assert all_rows[hr_id]["owner_role_name"] == "HR"
