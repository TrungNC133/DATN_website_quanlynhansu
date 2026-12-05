"""
Kiểm thử Đợt B (B1 + B2 + B3 + B4):
- B1: Tháng đã chốt lương -> POST /api/attendances, PUT /api/attendances/{id} (cả ngày cũ lẫn ngày mới),
      DELETE /api/attendances/{id}, POST /api/attendances/manual-check-in, POST /api/attendances/manual-check-out
      đều trả 409 kèm thông báo "Tháng MM/YYYY đã chốt lương...".
      Tháng chưa chốt (Nháp) vẫn hoạt động bình thường.
      Tự check-in / check-out của nhân viên hôm nay KHÔNG bị chặn.
- B2: POST /api/demo/seed/{batch_id}/undo trả 409 kèm danh sách tháng nếu lô có dòng thuộc tháng đã chốt lương,
      không xóa bất kỳ dòng nào.
- B3: PUT /api/employees/{id} với salary đồng bộ sang salary_profiles.base_salary trong cùng transaction;
      chưa có hồ sơ lương -> không tự tạo mới, trả salary_profile_synced=False; lương âm/số thực -> 422.
"""
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List

import anyio
import jwt
import pytest
from fastapi import FastAPI

from backend.config import payroll_config
from backend.routers import attendances as att_router
from backend.routers import demo_seed as demo_router
from backend.routers import employees as emp_router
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
            "exp": datetime.now(timezone.utc) + timedelta(hours=2),
        },
        JWT_SECRET,
        algorithm=JWT_ALGORITHM,
    )
    return {"Authorization": f"Bearer {token}"}


ADMIN_HDR = _hdr(1, 1, "Admin", "admin")
HR_HDR = _hdr(2, 2, "HR", "hr")
EMP_HDR = _hdr(10, 3, "Employee", "emp10")


class _FakeAuditBCursor:
    def __init__(self, db: Dict[str, Any]):
        self.db = db
        self._rows: List[Dict[str, Any]] = []
        self.lastrowid = 0

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def execute(self, sql: str, params: Any = None):
        s = " ".join(sql.strip().split())
        low = s.lower()
        p = tuple(params) if isinstance(params, (list, tuple)) else ((params,) if params is not None else ())
        self._rows = []

        if "from `payroll_periods` where `month` = %s and `year` = %s" in low:
            m, y = int(p[0]), int(p[1])
            self._rows = [dict(pp) for pp in self.db["payroll_periods"] if pp["month"] == m and pp["year"] == y]
            return

        # attendances
        if low.startswith("delete from `attendances` where `id` = %s"):
            aid = int(p[0])
            self.db["attendances"] = [a for a in self.db["attendances"] if a["id"] != aid]
            return
        if low.startswith("insert into `attendances`"):
            aid = self.db["next_att_id"]
            self.db["next_att_id"] += 1
            if len(p) == 5:
                uid, d_str, ci, co, st = p
            else:
                uid, d_str, ci, st = p
                co = None
            self.db["attendances"].append(
                {"id": aid, "user_id": int(uid), "date": str(d_str)[:10], "check_in_time": ci, "check_out_time": co, "status": st, "updated_at": "2026-04-30 10:00:00"}
            )
            self.lastrowid = aid
            return
        if low.startswith("update `attendances` set"):
            aid = int(p[-1])
            for a in self.db["attendances"]:
                if a["id"] == aid:
                    if "check_out_time = %s" in low:
                        a["check_out_time"] = p[0]
                    elif "status = %s" in low:
                        a["status"] = p[0]
            return
        if "from `attendances`" in low:
            if "where `id` = %s" in low or "where a.id = %s" in low:
                aid = int(p[0])
                self._rows = [dict(a) for a in self.db["attendances"] if a["id"] == aid]
            elif "where `user_id` = %s and `date` = %s" in low:
                uid, d_str = int(p[0]), str(p[1])[:10]
                self._rows = [dict(a) for a in self.db["attendances"] if a["user_id"] == uid and a["date"] == d_str]
            return

        # demo_seed
        if "from `demo_seed_batches` where `id` = %s" in low:
            bid = int(p[0])
            self._rows = [dict(b) for b in self.db["demo_batches"] if b["id"] == bid]
            return
        if "from `demo_seed_rows` where `batch_id` = %s" in low:
            bid = int(p[0])
            self._rows = [dict(r) for r in self.db["demo_rows"] if r["batch_id"] == bid]
            return
        if low.startswith("update `demo_seed_batches` set `status` = 'đã xóa'"):
            bid = int(p[0])
            for b in self.db["demo_batches"]:
                if b["id"] == bid:
                    b["status"] = "Đã xóa"
            return

        # employees & salary_profiles
        if "from `employees` where `user_id` = %s" in low:
            uid = int(p[0])
            self._rows = [dict(e) for e in self.db["employees"] if e.get("user_id") == uid]
            return
        if "from `employees` where `id` = %s" in low:
            eid = int(p[0])
            self._rows = [dict(e) for e in self.db["employees"] if e["id"] == eid]
            return
        if low.startswith("update employees set"):
            eid = int(p[-1])
            set_part = s.split("SET", 1)[1].split("WHERE", 1)[0]
            cols = [c.strip().split("=")[0].strip() for c in set_part.split(",")]
            for idx, col in enumerate(cols):
                for e in self.db["employees"]:
                    if e["id"] == eid:
                        e[col] = p[idx]
            return
        if "from `salary_profiles` where `employee_id` = %s" in low:
            eid = int(p[0])
            self._rows = [dict(sp) for sp in self.db["salary_profiles"] if sp["employee_id"] == eid]
            return
        if low.startswith("update `salary_profiles` set `base_salary` = %s where `employee_id` = %s"):
            new_sal, eid = int(p[0]), int(p[1])
            for sp in self.db["salary_profiles"]:
                if sp["employee_id"] == eid:
                    sp["base_salary"] = new_sal
            return

    def fetchone(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return list(self._rows)


class _FakeAuditBConn:
    def __init__(self, db: Dict[str, Any]):
        self.db = db

    def cursor(self):
        return _FakeAuditBCursor(self.db)

    def autocommit(self, _flag: bool):
        pass

    def commit(self):
        pass

    def rollback(self):
        pass

    def close(self):
        pass


@pytest.fixture
def audit_b_env(monkeypatch):
    async def _inline_run_sync(func, *args, **kwargs):
        return func(*args)

    today_str = datetime.now().strftime("%Y-%m-%d")
    db = {
        "next_att_id": 10,
        "payroll_periods": [
            {"id": 1, "month": 4, "year": 2026, "status": "Đã chốt"},
            {"id": 2, "month": 5, "year": 2026, "status": "Nháp"},
        ],
        "employees": [
            {"id": 100, "full_name": "NV A", "status": "Đang làm việc", "salary": 15_000_000, "user_id": 10},
            {"id": 101, "full_name": "NV Chưa HS Lương", "status": "Đang làm việc", "salary": 12_000_000, "user_id": 11},
        ],
        "salary_profiles": [
            {"employee_id": 100, "base_salary": 15_000_000, "has_insurance": 1},
        ],
        "attendances": [
            # Tháng 04/2026 (Đã chốt)
            {"id": 1, "user_id": 10, "date": "2026-04-10", "check_in_time": "08:00:00", "check_out_time": "17:30:00", "status": "Đúng giờ", "updated_at": "2026-04-10 17:30:00"},
            # Tháng 05/2026 (Nháp)
            {"id": 2, "user_id": 10, "date": "2026-05-10", "check_in_time": "08:00:00", "check_out_time": None, "status": "Đúng giờ", "updated_at": "2026-05-10 08:00:00"},
        ],
        "demo_batches": [
            {"id": 1, "created_by": 1, "created_at": "2026-04-30 10:00:00", "date_from": "2026-04-01", "date_to": "2026-04-10", "modules": "attendance", "status": "Đã tạo", "summary": "{}"},
        ],
        "demo_rows": [
            {"id": 1, "batch_id": 1, "table_name": "attendances", "row_id": 1, "row_snapshot": "08:00:00|17:30:00|Đúng giờ"},
        ],
        "today_str": today_str,
    }

    monkeypatch.setattr(anyio.to_thread, "run_sync", _inline_run_sync)
    monkeypatch.setattr(payroll_config, "DEMO_TOOLS_ENABLED", True)
    monkeypatch.setattr(att_router, "ensure_attendances_seed", lambda _c: None)
    for mod in (att_router, demo_router, emp_router):
        monkeypatch.setattr(mod, "get_db", lambda: _FakeAuditBConn(db))

    mini_app = FastAPI()
    mini_app.include_router(att_router.router)
    mini_app.include_router(demo_router.router)
    mini_app.include_router(emp_router.router)
    return db, _RbacAsgiClient(mini_app)


def test_b1_b2_finalized_month_blocks_and_draft_works(audit_b_env):
    db, client = audit_b_env

    # Tháng 04/2026 (Đã chốt): mọi đường admin/HR chấm công + undo demo đều trả 409
    r_post = client.post(
        "/api/attendances",
        json={"user_id": 10, "date": "2026-04-12", "check_in_time": "08:00:00", "check_out_time": "17:30:00", "status": "Đúng giờ"},
        headers=HR_HDR,
    )
    assert r_post.status_code == 409
    assert "04/2026" in r_post.json()["detail"]

    # PUT trên bản ghi tháng đã chốt -> 409
    assert client.put("/api/attendances/1", json={"status": "Đi muộn"}, headers=HR_HDR).status_code == 409
    # PUT chuyển bản ghi tháng Nháp sang tháng đã chốt -> 409
    assert client.put("/api/attendances/2", json={"date": "2026-04-15"}, headers=HR_HDR).status_code == 409
    # DELETE trên bản ghi tháng đã chốt -> 409
    assert client.delete("/api/attendances/1", headers=HR_HDR).status_code == 409
    # manual-check-in & manual-check-out tháng đã chốt -> 409
    assert client.post("/api/attendances/manual-check-in", json={"user_id": 10, "date": "2026-04-15", "time_str": "08:05:00"}, headers=HR_HDR).status_code == 409
    assert client.post("/api/attendances/manual-check-out", json={"user_id": 10, "date": "2026-04-10", "time_str": "18:00:00", "allow_override": True}, headers=HR_HDR).status_code == 409

    # B2: undo lô mẫu có dòng tháng 04/2026 đã chốt -> 409, KHÔNG xóa dòng nào
    r_undo = client.post("/api/demo/seed/1/undo", headers=ADMIN_HDR)
    assert r_undo.status_code == 409
    assert "04/2026" in r_undo.json()["detail"]
    assert any(a["id"] == 1 for a in db["attendances"])

    # Tháng 05/2026 (Nháp): vẫn hoạt động bình thường
    assert client.post("/api/attendances", json={"user_id": 10, "date": "2026-05-12", "check_in_time": "08:00:00", "check_out_time": "17:30:00", "status": "Đúng giờ"}, headers=HR_HDR).status_code == 201
    assert client.post("/api/attendances/manual-check-out", json={"user_id": 10, "date": "2026-05-10", "time_str": "17:35:00"}, headers=HR_HDR).status_code == 200

    # Tự check-in hôm nay của nhân viên KHÔNG bị chặn
    r_self_in = client.post("/api/attendances/check-in", json={"time_str": "08:05:00"}, headers=EMP_HDR)
    assert r_self_in.status_code == 200


def test_b3_employee_salary_syncs_to_salary_profile(audit_b_env):
    db, client = audit_b_env

    # NV 100 có hồ sơ lương -> đồng bộ base_salary
    r_ok = client.put("/api/employees/100", json={"salary": 22_000_000}, headers=HR_HDR)
    assert r_ok.status_code == 200
    assert r_ok.json()["salary_profile_synced"] is True
    assert next(sp for sp in db["salary_profiles"] if sp["employee_id"] == 100)["base_salary"] == 22_000_000

    # NV 101 chưa có hồ sơ lương -> KHÔNG tự tạo mới, báo salary_profile_synced=False
    r_no_prof = client.put("/api/employees/101", json={"salary": 18_000_000}, headers=HR_HDR)
    assert r_no_prof.status_code == 200
    assert r_no_prof.json()["salary_profile_synced"] is False
    assert all(sp["employee_id"] != 101 for sp in db["salary_profiles"])

    # Lương âm -> 422
    assert client.put("/api/employees/100", json={"salary": -5000}, headers=HR_HDR).status_code == 422
