"""
Kiểm thử Đợt A — Công cụ tạo dữ liệu mẫu chấm công (/api/demo):
- RBAC (không token 401, HR/Employee 403, sysadmin 200) & công tắc tắt -> 404.
- Preview không ghi DB; Apply chỉ chèn ô trống, không ghi đè dữ liệu thật; chạy lại 0 dòng mới.
- Loại trừ Chủ nhật, ngày lễ, ngày trước hire_date, ngày tương lai, tháng lương đã chốt, NV nghỉ việc / không user_id.
- Khớp compute_attendance_status; kiểm tra thống kê lô lớn (60 NV x 10 ngày):
  tỉ lệ muộn 5-15%, về sớm 2-6%, >= 30 phút vào khác nhau, mọi giờ ra > giờ vào, NULL giờ ra <= 3.
- Quy tắc ngày hôm nay (trước 08:00 không tạo; sau 08:00 không có giờ vào > hiện tại).
- Undo xóa đúng dòng của lô, bỏ qua dòng đã bị sửa, không đụng dữ liệu thật, undo lần 2 -> 409.
"""
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List

import anyio
import jwt
import pytest
from fastapi import FastAPI

from backend.config import payroll_config
from backend.routers import demo_seed as demo_router
from backend.routers.attendances import compute_attendance_status
from backend.services.auth_deps import JWT_ALGORITHM, JWT_SECRET
from backend.services.demo_seed_service import build_attendance_seed_plan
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
SYSADMIN_HDR = _hdr(99, 1, "Admin", "sysadmin")
HR_HDR = _hdr(2, 2, "HR", "hr")
EMP_HDR = _hdr(10, 3, "Employee", "emp10")


# ====================================================================
# 1. TEST THỐNG KÊ LÔ LỚN (60 NV x 10 NGÀY) & QUY TẮC HÔM NAY
# ====================================================================

def test_large_batch_statistical_realism_and_invariants():
    emps = [
        {
            "id": i,
            "full_name": f"Nhân viên {i}",
            "department": "Kỹ thuật",
            "status": "Đang làm việc" if i % 5 != 0 else "Thử việc",
            "hire_date": "2024-01-01",
            "user_id": 100 + i,
        }
        for i in range(1, 61)
    ]
    # 2026-11-02 (T2) -> 2026-11-12 (T5): 10 ngày làm việc (bỏ CN 08/11)
    plan = build_attendance_seed_plan(
        employees=emps,
        date_from=date(2026, 11, 2),
        date_to=date(2026, 11, 12),
        existing_pairs=set(),
        holiday_dates=set(),
        finalized_payroll_months=set(),
        now_dt=datetime(2026, 12, 4, 15, 0, 0),
        seed_key="test-large-60x10",
    )
    rows = plan["rows"]
    assert len(rows) == 60 * 10

    late_cnt = 0
    early_cnt = 0
    null_checkout_non_absent = 0
    distinct_in_minutes = set()

    for r in rows:
        # Không bao giờ có Chủ nhật
        assert date.fromisoformat(r["date"]).weekday() != 6
        # Trạng thái khớp tuyệt đối compute_attendance_status
        expected_st = compute_attendance_status(r["check_in_time"], r["check_out_time"])
        assert r["status"] == expected_st

        if r["status"] == "Đi muộn":
            late_cnt += 1
        elif r["status"] == "Về sớm":
            early_cnt += 1

        if r["check_in_time"] is not None:
            distinct_in_minutes.add(r["check_in_time"][:5])
            if r["check_out_time"] is None:
                null_checkout_non_absent += 1
            else:
                assert r["check_out_time"] > r["check_in_time"]

    total = len(rows)
    late_rate = late_cnt / total
    early_rate = early_cnt / total
    assert 0.05 <= late_rate <= 0.15, f"Tỉ lệ đi muộn ngoài 5-15%: {late_rate:.3f}"
    assert 0.02 <= early_rate <= 0.06, f"Tỉ lệ về sớm ngoài 2-6%: {early_rate:.3f}"
    assert len(distinct_in_minutes) >= 30, f"Quá ít giá trị phút vào: {len(distinct_in_minutes)}"
    assert null_checkout_non_absent <= 3, f"Quá 3 dòng quên check-out: {null_checkout_non_absent}"


def test_today_rules_before_and_after_8am():
    emps = [
        {"id": i, "full_name": f"NV {i}", "department": "IT", "status": "Đang làm việc", "hire_date": "2024-01-01", "user_id": i}
        for i in range(1, 31)
    ]
    today_d = date(2026, 12, 4)

    # Trước 08:00 -> không tạo dòng nào cho hôm nay
    plan_early = build_attendance_seed_plan(
        employees=emps,
        date_from=today_d,
        date_to=today_d,
        existing_pairs=set(),
        holiday_dates=set(),
        finalized_payroll_months=set(),
        now_dt=datetime(2026, 12, 4, 7, 45, 0),
        seed_key="today-early",
    )
    assert plan_early["will_insert_count"] == 0

    # Lúc 08:30 -> chỉ tạo cho người có giờ vào <= 08:30:00, và giờ ra đều NULL (chưa tới giờ ra)
    plan_mid = build_attendance_seed_plan(
        employees=emps,
        date_from=today_d,
        date_to=today_d,
        existing_pairs=set(),
        holiday_dates=set(),
        finalized_payroll_months=set(),
        now_dt=datetime(2026, 12, 4, 8, 30, 0),
        seed_key="today-mid",
    )
    assert plan_mid["will_insert_count"] > 0
    for r in plan_mid["rows"]:
        assert r["check_in_time"] is not None
        assert r["check_in_time"] <= "08:30:00"
        assert r["check_out_time"] is None


# ====================================================================
# 2. FAKE DB CHO INTEGRATION TESTS ENDPOINT /api/demo
# ====================================================================

class _FakeDemoCursor:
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

        if "from `employees`" in low:
            self._rows = [dict(e) for e in self.db["employees"]]
            return

        if "from `attendances` where `date` between" in low:
            d1, d2 = str(p[0]), str(p[1])
            self._rows = [
                {"user_id": a["user_id"], "d": a["date"]}
                for a in self.db["attendances"]
                if d1 <= a["date"] <= d2
            ]
            return

        if "from `holidays` where `date` between" in low:
            d1, d2 = str(p[0]), str(p[1])
            self._rows = [{"d": h} for h in self.db["holidays"] if d1 <= h <= d2]
            return

        if "from `payroll_periods` where `status` = 'đã chốt'" in low:
            self._rows = [dict(pp) for pp in self.db["payroll_periods"] if pp["status"] == "Đã chốt"]
            return

        if "from `leave_requests`" in low:
            self._rows = []
            return

        if low.startswith("insert into `demo_seed_batches`"):
            created_by, d_from, d_to, modules, summary = p
            bid = len(self.db["batches"]) + 1
            self.db["batches"].append(
                {
                    "id": bid,
                    "created_by": int(created_by),
                    "created_at": "2026-12-04 10:00:00",
                    "date_from": d_from,
                    "date_to": d_to,
                    "modules": modules,
                    "status": "Đã tạo",
                    "summary": summary,
                    "undone_at": None,
                }
            )
            self.lastrowid = bid
            return

        if low.startswith("insert into `attendances`"):
            uid, d_str, ci, co, st = p
            aid = self.db["next_att_id"]
            self.db["next_att_id"] += 1
            self.db["attendances"].append(
                {
                    "id": aid,
                    "user_id": int(uid),
                    "date": d_str,
                    "check_in_time": ci,
                    "check_out_time": co,
                    "status": st,
                    "updated_at": "2026-12-04 10:00:00",
                }
            )
            self.lastrowid = aid
            return

        if low.startswith("insert into `demo_seed_rows`"):
            bid, row_id, snap = p
            self.db["seed_rows"].append(
                {
                    "id": len(self.db["seed_rows"]) + 1,
                    "batch_id": int(bid),
                    "table_name": "attendances",
                    "row_id": int(row_id),
                    "extra": None,
                    "row_snapshot": snap,
                }
            )
            return

        if "from `demo_seed_batches` where `id` = %s" in low:
            bid = int(p[0])
            self._rows = [dict(b) for b in self.db["batches"] if b["id"] == bid]
            return

        if "from `demo_seed_batches` order by" in low:
            self._rows = [dict(b) for b in reversed(self.db["batches"])]
            return

        if "from `demo_seed_rows` where `batch_id` = %s" in low:
            bid = int(p[0])
            self._rows = [dict(r) for r in reversed(self.db["seed_rows"]) if r["batch_id"] == bid]
            return

        if low.startswith("delete from `attendances` where `id` = %s"):
            aid = int(p[0])
            self.db["attendances"] = [a for a in self.db["attendances"] if a["id"] != aid]
            return

        if "from `attendances` where `id` = %s" in low:
            aid = int(p[0])
            self._rows = [dict(a) for a in self.db["attendances"] if a["id"] == aid]
            return

        if low.startswith("update `demo_seed_batches` set `status` = 'đã xóa'"):
            bid = int(p[0])
            for b in self.db["batches"]:
                if b["id"] == bid:
                    b["status"] = "Đã xóa"
                    b["undone_at"] = "2026-12-04 10:05:00"
            return

    def fetchone(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return list(self._rows)


class _FakeDemoConn:
    def __init__(self, db: Dict[str, Any]):
        self.db = db

    def cursor(self):
        return _FakeDemoCursor(self.db)

    def autocommit(self, _flag: bool):
        pass

    def commit(self):
        pass

    def rollback(self):
        pass

    def close(self):
        pass


@pytest.fixture
def demo_env(monkeypatch):
    async def _inline_run_sync(func, *args, **kwargs):
        return func(*args)

    db = {
        "next_att_id": 10,
        "employees": [
            {"id": 1, "full_name": "Nguyễn A", "department": "IT", "status": "Đang làm việc", "hire_date": "2025-01-01", "user_id": 10},
            {"id": 2, "full_name": "Trần B (mới)", "department": "IT", "status": "Thử việc", "hire_date": "2026-11-26", "user_id": 11},
            {"id": 3, "full_name": "Lê C (nghỉ việc)", "department": "Sale", "status": "Đã nghỉ việc", "hire_date": "2024-01-01", "user_id": 12},
            {"id": 4, "full_name": "Phạm D (chưa TK)", "department": "Sale", "status": "Đang làm việc", "hire_date": "2024-01-01", "user_id": None},
        ],
        "attendances": [
            # Dòng dữ liệu THẬT có sẵn cho user 10 ngày 2026-11-24
            {
                "id": 1,
                "user_id": 10,
                "date": "2026-11-24",
                "check_in_time": "08:01:00",
                "check_out_time": "17:35:00",
                "status": "Đúng giờ",
                "updated_at": "2026-11-24 17:35:00",
            }
        ],
        "holidays": ["2026-11-27"],
        "payroll_periods": [
            {"id": 1, "month": 10, "year": 2026, "status": "Đã chốt"},
        ],
        "batches": [],
        "seed_rows": [],
    }

    monkeypatch.setattr(anyio.to_thread, "run_sync", _inline_run_sync)
    monkeypatch.setattr(payroll_config, "DEMO_TOOLS_ENABLED", True)
    monkeypatch.setattr(demo_router, "get_db", lambda: _FakeDemoConn(db))

    mini_app = FastAPI()
    mini_app.include_router(demo_router.router)
    return db, _RbacAsgiClient(mini_app)


def test_rbac_and_toggle_switch(demo_env, monkeypatch):
    _, client = demo_env

    # Không token -> 401
    assert client.get("/api/demo/status").status_code == 401
    # HR & Employee -> 403
    assert client.get("/api/demo/status", headers=HR_HDR).status_code == 403
    assert client.get("/api/demo/status", headers=EMP_HDR).status_code == 403
    assert client.post("/api/demo/seed/preview", json={}, headers=HR_HDR).status_code == 403
    # Admin & sysadmin -> 200
    assert client.get("/api/demo/status", headers=ADMIN_HDR).status_code == 200
    assert client.get("/api/demo/status", headers=SYSADMIN_HDR).status_code == 200

    # Tắt công tắc -> 404 trên tất cả endpoint
    monkeypatch.setattr(payroll_config, "DEMO_TOOLS_ENABLED", False)
    assert client.get("/api/demo/status", headers=ADMIN_HDR).status_code == 404
    assert client.post("/api/demo/seed/preview", json={}, headers=ADMIN_HDR).status_code == 404
    assert client.post("/api/demo/seed/apply", json={}, headers=ADMIN_HDR).status_code == 404
    assert client.get("/api/demo/seed/batches", headers=ADMIN_HDR).status_code == 404
    assert client.post("/api/demo/seed/1/undo", headers=ADMIN_HDR).status_code == 404


def test_preview_apply_idempotent_exclusions_and_undo(demo_env):
    db, client = demo_env
    # Khoảng 2026-10-30..2026-11-30:
    # - 30/10, 31/10 thuộc tháng 10/2026 đã chốt lương -> bỏ qua
    # - CN (01, 08, 15, 22, 29/11) -> bỏ qua
    # - Lễ 2026-11-27 -> bỏ qua
    # - NV 2 (user 11) hire_date 2026-11-26 -> không có dòng trước 26/11
    # - NV 3 (Đã nghỉ việc) & NV 4 (user_id=None) -> bị loại
    # - User 10 ngày 2026-11-24 đã có dòng thật -> không ghi đè
    body = {"from": "2026-10-30", "to": "2026-11-30", "modules": ["attendance"]}

    # 1. Preview KHÔNG ghi gì vào DB
    r_prev = client.post("/api/demo/seed/preview", json=body, headers=SYSADMIN_HDR)
    assert r_prev.status_code == 200
    p_data = r_prev.json()
    assert len(db["attendances"]) == 1
    assert len(db["batches"]) == 0
    assert p_data["excluded_count"] == 2
    assert p_data["skipped_existing_count"] == 1
    assert "10/2026" in p_data["skipped_finalized_months"]
    assert p_data["will_insert_count"] > 0

    # 2. Apply -> chèn đúng số dòng preview, giữ nguyên dòng thật id=1
    r_app = client.post("/api/demo/seed/apply", json=body, headers=SYSADMIN_HDR)
    assert r_app.status_code == 200
    a_data = r_app.json()
    batch_id = a_data["batch_id"]
    assert a_data["inserted_count"] == p_data["will_insert_count"]

    # Kiểm tra dòng thật không bị đụng
    real_row = next(a for a in db["attendances"] if a["id"] == 1)
    assert real_row["check_in_time"] == "08:01:00"
    assert real_row["check_out_time"] == "17:35:00"

    # Kiểm tra không có dòng ngày lễ, Chủ nhật, trước hire_date của user 11, hoặc tháng 10 đã chốt
    for a in db["attendances"]:
        if a["id"] == 1:
            continue
        d = date.fromisoformat(a["date"])
        assert d.weekday() != 6
        assert a["date"] != "2026-11-27"
        assert not a["date"].startswith("2026-10-")
        assert a["user_id"] in (10, 11)
        if a["user_id"] == 11:
            assert a["date"] >= "2026-11-26"

    # 3. Chạy lại cùng khoảng -> chèn thêm 0 dòng
    r_app2 = client.post("/api/demo/seed/apply", json=body, headers=ADMIN_HDR)
    assert r_app2.status_code == 200
    assert r_app2.json()["inserted_count"] == 0

    # 4. Giả lập HR chấm bù/sửa 1 dòng mẫu -> undo phải BỎ QUA dòng đó và xóa sạch các dòng còn lại
    seeded_row = next(a for a in db["attendances"] if a["id"] != 1)
    seeded_row["check_out_time"] = "18:05:00"
    seeded_row["updated_at"] = "2026-12-04 11:00:00"
    modified_id = seeded_row["id"]

    r_undo = client.post(f"/api/demo/seed/{batch_id}/undo", headers=ADMIN_HDR)
    assert r_undo.status_code == 200
    u_data = r_undo.json()
    assert u_data["skipped_modified_count"] == 1
    assert u_data["deleted_count"] == a_data["inserted_count"] - 1

    # Dòng thật (id=1) và dòng đã bị HR sửa (modified_id) vẫn còn nguyên!
    remaining_ids = {a["id"] for a in db["attendances"]}
    assert remaining_ids == {1, modified_id}

    # 5. Undo lần 2 -> 409
    r_undo2 = client.post(f"/api/demo/seed/{batch_id}/undo", headers=ADMIN_HDR)
    assert r_undo2.status_code == 409


def test_future_date_rejected(demo_env):
    _, client = demo_env
    future = (date.today() + timedelta(days=5)).isoformat()
    r = client.post(
        "/api/demo/seed/preview",
        json={"from": "2026-11-21", "to": future, "modules": ["attendance"]},
        headers=ADMIN_HDR,
    )
    assert r.status_code == 422
