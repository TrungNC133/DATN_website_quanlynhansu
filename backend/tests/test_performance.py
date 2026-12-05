"""
Kiểm thử Giai đoạn 1 — Nền tảng Đánh giá hiệu suất:
1. compute_attendance_score: 0 muộn 0 vắng = 5.0; 2 muộn 1 vắng = 4.1; 20 vắng = sàn 1.0.
2. compute_total_and_grade: 4,5,3.0,4,3 = 4.00 B; 4,5,4.1,4,3 = 4.22 B; all 5 = 5.00 A; all 1 = 1.00 D;
   biên: 4.50 A, 4.49 B, 3.50 B, 2.50 C, 2.49 D; tổng trọng số cấu hình = 100.
3. is_eligible: mới vào < 30 ngày, đã nghỉ việc, ngoài phạm vi phòng bị loại kèm lý do.
4. assign_evaluator: NV thường phòng có trưởng hợp lệ -> head; phòng chưa có trưởng -> hr; trưởng phòng -> hr;
   HR/Admin -> admin; trưởng phòng mất hiệu lực -> hr.
5. API /api/performance: 401/403, tạo/trùng kỳ (409), chỉ sửa/xóa kỳ Nháp (409), mở chấm kỳ chưa kết thúc (409),
   mở 2 lần idempotent không tạo phiếu thừa, HR không thấy phiếu HR/Admin, sysadmin dùng được bình thường.
"""
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Any, Dict, List

import anyio
import jwt
import pytest
from fastapi import FastAPI

from backend.config import payroll_config
from backend.routers import performance as perf_module
from backend.services import department_scope as scope_module
from backend.services.auth_deps import JWT_ALGORITHM, JWT_SECRET
from backend.services.performance_service import (
    assign_evaluator,
    compute_attendance_score,
    compute_total_and_grade,
    is_eligible,
)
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
EMP_HDR = _hdr(6, 3, "Employee", "emp.user")


class _FakePerfDB:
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
            1: {"id": 1, "username": "admin", "role_id": 1},
            3: {"id": 3, "username": "hr.user", "role_id": 2},
            6: {"id": 6, "username": "head.it", "role_id": 3},
            7: {"id": 7, "username": "emp.it", "role_id": 3},
            8: {"id": 8, "username": "emp.sale", "role_id": 3},
            9: {"id": 9, "username": "head.sale.invalid", "role_id": 3},
            99: {"id": 99, "username": "sysadmin", "role_id": 1},
        }
        self.employees: Dict[int, Dict[str, Any]] = {
            101: {"id": 101, "user_id": 1, "employee_code": "NV001", "full_name": "Admin CEO", "department": "Kỹ thuật", "position": "CEO", "status": "Đang làm việc", "hire_date": "2020-01-01"},
            103: {"id": 103, "user_id": 3, "employee_code": "NV003", "full_name": "Chuyên viên HR", "department": "Nhân sự", "position": "HR", "status": "Đang làm việc", "hire_date": "2021-01-01"},
            106: {"id": 106, "user_id": 6, "employee_code": "NV006", "full_name": "Trưởng phòng IT", "department": "Kỹ thuật", "position": "Lead", "status": "Đang làm việc", "hire_date": "2022-01-01"},
            107: {"id": 107, "user_id": 7, "employee_code": "NV007", "full_name": "NV Kỹ thuật", "department": "Kỹ thuật", "position": "Dev", "status": "Đang làm việc", "hire_date": "2023-01-01"},
            108: {"id": 108, "user_id": 8, "employee_code": "NV008", "full_name": "NV Kinh doanh", "department": "Kinh doanh", "position": "Sale", "status": "Đang làm việc", "hire_date": "2023-06-01"},
            109: {"id": 109, "user_id": 9, "employee_code": "NV009", "full_name": "Trưởng Sale đã nghỉ", "department": "Kinh doanh", "position": "Lead", "status": "Đã nghỉ việc", "hire_date": "2022-01-01"},
            110: {"id": 110, "user_id": None, "employee_code": "NV010", "full_name": "NV Mới vào", "department": "Kỹ thuật", "position": "Intern", "status": "Thử việc", "hire_date": "2026-03-20"},
        }
        # Kỹ thuật có trưởng hợp lệ (106); Kinh doanh có trưởng đã nghỉ việc (109 -> mất hiệu lực); Nhân sự chưa có trưởng
        self.department_heads = [
            {"department": "Kỹ thuật", "employee_id": 106},
            {"department": "Kinh doanh", "employee_id": 109},
        ]
        self.periods: List[Dict[str, Any]] = []
        self.forms: List[Dict[str, Any]] = []
        self.holidays: List[Dict[str, Any]] = []
        self.leave_requests: List[Dict[str, Any]] = []
        self.attendances: List[Dict[str, Any]] = []
        self._next_period_id = 1
        self._next_form_id = 1

    def connect(self):
        return _FakeConn(self)


class _FakeConn:
    def __init__(self, db: _FakePerfDB) -> None:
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
    def __init__(self, db: _FakePerfDB) -> None:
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

        # ---- department_scope & assign_evaluator ----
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

        if "select e.`user_id` as head_user_id from `department_heads`" in sl:
            dept = str(params[0])
            for dh in self.db.department_heads:
                if dh["department"] == dept:
                    emp = self.db.employees.get(dh["employee_id"])
                    if emp:
                        self._rows = [{"head_user_id": emp.get("user_id")}]
                        return
            return

        # ---- departments & employees ----
        if sl.startswith("select `id` from `departments` where `name` = %s"):
            hit = next((d for d in self.db.departments if d["name"] == params[0]), None)
            self._rows = [{"id": hit["id"]}] if hit else []
            return

        if sl.startswith("select `id` from `employees` where `department` = %s"):
            hit = next((e for e in self.db.employees.values() if e["department"] == params[0]), None)
            self._rows = [{"id": hit["id"]}] if hit else []
            return

        if "from `employees` e left join `users` u on e.`user_id` = u.`id`" in sl:
            rows = []
            for e in sorted(self.db.employees.values(), key=lambda x: x["id"]):
                u = self.db.users.get(e["user_id"]) if e.get("user_id") else None
                r = self.db.roles.get(u["role_id"], {}) if u else {}
                rows.append({**e, "role_id": u["role_id"] if u else None, "role_name": r.get("role_name")})
            self._rows = rows
            return

        # ---- attendance stats tables ----
        if "from `holidays`" in sl:
            self._rows = list(self.db.holidays)
            return
        if "from `leave_requests`" in sl:
            self._rows = [lr for lr in self.db.leave_requests if lr["user_id"] == int(params[0])]
            return
        if "from `attendances`" in sl:
            self._rows = [a for a in self.db.attendances if a["user_id"] == int(params[0])]
            return

        # ---- performance_periods ----
        if sl.startswith("select `id` from `performance_periods` where `period_type` = %s"):
            pt, sd, ed, st, sv = params[0], params[1], params[2], params[3], params[4]
            excl = int(params[5]) if len(params) > 5 else None
            hit = next(
                (
                    p for p in self.db.periods
                    if p["period_type"] == pt and p["start_date"] == sd and p["end_date"] == ed
                    and p["scope_type"] == st and p["scope_value"] == sv
                    and (excl is None or p["id"] != excl)
                ),
                None,
            )
            self._rows = [{"id": hit["id"]}] if hit else []
            return

        if sl.startswith("insert into `performance_periods`"):
            pid = self.db._next_period_id
            self.db._next_period_id += 1
            self.db.periods.append({
                "id": pid,
                "name": params[0],
                "period_type": params[1],
                "start_date": params[2],
                "end_date": params[3],
                "deadline": params[4],
                "scope_type": params[5],
                "scope_value": params[6],
                "status": "Nháp",
                "config_snapshot": None,
                "created_by": int(params[7]),
                "opened_at": None,
                "finalized_by": None,
                "finalized_at": None,
                "reopen_note": None,
                "created_at": datetime.now(),
                "updated_at": datetime.now(),
            })
            self.lastrowid = pid
            self.rowcount = 1
            return

        if sl.startswith("select * from `performance_periods` where `id` = %s") or sl.startswith("select `id`, `status` from `performance_periods` where `id` = %s") or sl.startswith("select `id` from `performance_periods` where `id` = %s"):
            hit = next((p for p in self.db.periods if p["id"] == int(params[0])), None)
            self._rows = [dict(hit)] if hit else []
            return

        if sl.startswith("select * from `performance_periods` where 1=1"):
            self._rows = [dict(p) for p in self.db.periods]
            return

        if sl.startswith("update `performance_periods` set `status` = 'mở chấm'"):
            snap, pid = params[0], int(params[1])
            for p in self.db.periods:
                if p["id"] == pid:
                    p["status"] = "Mở chấm"
                    p["config_snapshot"] = snap
                    p["opened_at"] = datetime.now()
                    self.rowcount = 1
            return

        if sl.startswith("update `performance_periods` set `name` = %s"):
            pid = int(params[-1])
            for p in self.db.periods:
                if p["id"] == pid:
                    p["name"] = params[0]
                    p["period_type"] = params[1]
                    p["start_date"] = params[2]
                    p["end_date"] = params[3]
                    p["deadline"] = params[4]
                    p["scope_type"] = params[5]
                    p["scope_value"] = params[6]
                    self.rowcount = 1
            return

        if sl.startswith("delete from `performance_periods` where `id` = %s"):
            pid = int(params[0])
            self.db.periods = [p for p in self.db.periods if p["id"] != pid]
            self.rowcount = 1
            return

        # ---- performance_forms ----
        if sl.startswith("insert into `performance_forms`"):
            fid = self.db._next_form_id
            self.db._next_form_id += 1
            self.db.forms.append({
                "id": fid,
                "period_id": int(params[0]),
                "employee_id": int(params[1]),
                "department": params[2],
                "evaluator_type": params[3],
                "evaluator_user_id": params[4],
                "status": "Chưa chấm",
                "scores": None,
                "attendance_score": Decimal(str(params[5])),
                "attendance_stats": params[6],
                "total_score": None,
                "grade": None,
                "strengths": "",
                "improvements": "",
                "submitted_by": None,
                "submitted_at": None,
                "skip_reason": "",
                "created_at": datetime.now(),
                "updated_at": datetime.now(),
            })
            self.lastrowid = fid
            self.rowcount = 1
            return

        if "from `performance_forms`" in sl and "group by `evaluator_type`" in sl:
            pid = int(params[0])
            counts: Dict[str, int] = {}
            for f in self.db.forms:
                if f["period_id"] == pid:
                    counts[f["evaluator_type"]] = counts.get(f["evaluator_type"], 0) + 1
            self._rows = [{"evaluator_type": k, "cnt": v} for k, v in counts.items()]
            return

        if "from `performance_forms`" in sl and "group by `status`" in sl:
            pid = int(params[0])
            excl_admin = "`evaluator_type` != 'admin'" in sl
            counts: Dict[str, int] = {}
            for f in self.db.forms:
                if f["period_id"] == pid and (not excl_admin or f["evaluator_type"] != "admin"):
                    counts[f["status"]] = counts.get(f["status"], 0) + 1
            self._rows = [{"status": k, "cnt": v} for k, v in counts.items()]
            return

        if "from `performance_forms` f" in sl:
            pid = int(params[0])
            filtered = [f for f in self.db.forms if f["period_id"] == pid]
            if "f.`evaluator_type` != 'admin'" in sl:
                filtered = [f for f in filtered if f["evaluator_type"] != "admin"]
            idx = 1
            if "f.`department` = %s" in sl:
                d = str(params[idx]); idx += 1
                filtered = [f for f in filtered if f["department"] == d]
            if "f.`status` = %s" in sl:
                st = str(params[idx]); idx += 1
                filtered = [f for f in filtered if f["status"] == st]
            if "f.`evaluator_type` = %s" in sl:
                et = str(params[idx]); idx += 1
                filtered = [f for f in filtered if f["evaluator_type"] == et]

            if sl.startswith("select count(*) as cnt"):
                self._rows = [{"cnt": len(filtered)}]
            else:
                limit = int(params[-2])
                offset = int(params[-1])
                enriched = []
                for f in filtered[offset : offset + limit]:
                    emp = self.db.employees.get(f["employee_id"], {})
                    enriched.append({
                        **f,
                        "employee_code": emp.get("employee_code", ""),
                        "full_name": emp.get("full_name", ""),
                        "position": emp.get("position", ""),
                    })
                self._rows = enriched
            return

    def fetchone(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return list(self._rows)


# ---- 1. Pure math & config tests ----
def test_1_config_weights_and_pure_scoring_math():
    # Tổng trọng số cấu hình phải bằng 100
    assert sum(int(c["weight"]) for c in payroll_config.PERFORMANCE_CRITERIA) == 100

    # compute_attendance_score
    assert compute_attendance_score(0, 0) == Decimal("5.0")
    assert compute_attendance_score(2, 1) == Decimal("4.1")
    assert compute_attendance_score(0, 20) == Decimal("1.0")

    # compute_total_and_grade
    t1, g1, _ = compute_total_and_grade({"quality": 4, "goals": 5, "attendance": Decimal("3.0"), "teamwork": 4, "learning": 3})
    assert t1 == Decimal("4.00") and g1 == "B"

    t2, g2, _ = compute_total_and_grade({"quality": 4, "goals": 5, "attendance": Decimal("4.1"), "teamwork": 4, "learning": 3})
    assert t2 == Decimal("4.22") and g2 == "B"

    t_max, g_max, _ = compute_total_and_grade({"quality": 5, "goals": 5, "attendance": 5, "teamwork": 5, "learning": 5})
    assert t_max == Decimal("5.00") and g_max == "A"

    t_min, g_min, _ = compute_total_and_grade({"quality": 1, "goals": 1, "attendance": 1, "teamwork": 1, "learning": 1})
    assert t_min == Decimal("1.00") and g_min == "D"

    # Kiểm tra chính xác các điểm biên
    for val, expected_grade in [
        ("4.50", "A"),
        ("4.49", "B"),
        ("3.50", "B"),
        ("2.50", "C"),
        ("2.49", "D"),
    ]:
        tot, grd, _ = compute_total_and_grade(
            {"quality": Decimal(val), "goals": Decimal(val), "attendance": Decimal(val), "teamwork": Decimal(val), "learning": Decimal(val)}
        )
        assert tot == Decimal(val) and grd == expected_grade


def test_2_eligibility_and_evaluator_assignment(monkeypatch):
    db = _FakePerfDB()
    monkeypatch.setattr(scope_module, "get_db", db.connect)
    conn = db.connect()

    period_q1 = {"start_date": "2026-01-01", "end_date": "2026-03-31", "scope_type": "all", "scope_value": None}
    period_it = {"start_date": "2026-01-01", "end_date": "2026-03-31", "scope_type": "department", "scope_value": "Kỹ thuật"}

    # Mới vào < 30 ngày (2026-03-20 -> 11 ngày) -> loại có lý do
    ok_new, reason_new = is_eligible(db.employees[110], period_q1)
    assert ok_new is False and "30 ngày" in (reason_new or "")

    # Đã nghỉ việc -> loại có lý do
    ok_quit, reason_quit = is_eligible(db.employees[109], period_q1)
    assert ok_quit is False and "Đã nghỉ việc" in (reason_quit or "")

    # Ngoài phạm vi phòng -> loại có lý do
    ok_scope, reason_scope = is_eligible(db.employees[108], period_it)
    assert ok_scope is False and "Kỹ thuật" in (reason_scope or "")

    # Phân người chấm:
    # 1) NV thường phòng có trưởng hợp lệ (Kỹ thuật) -> ('head', 6)
    emp_it = {**db.employees[107], "role_id": 3, "role_name": "Employee"}
    assert assign_evaluator(conn, emp_it) == ("head", 6)

    # 2) Chính trưởng phòng -> ('hr', None)
    head_it = {**db.employees[106], "role_id": 3, "role_name": "Employee"}
    assert assign_evaluator(conn, head_it) == ("hr", None)

    # 3) Phòng chưa có trưởng (Nhân sự) với NV thường -> ('hr', None)
    emp_no_head = {"id": 200, "user_id": 200, "department": "Nhân sự", "role_id": 3, "role_name": "Employee"}
    assert assign_evaluator(conn, emp_no_head) == ("hr", None)

    # 4) Phòng có trưởng đã mất hiệu lực (Kinh doanh, trưởng 109 đã nghỉ việc) -> ('hr', None)
    emp_sale = {**db.employees[108], "role_id": 3, "role_name": "Employee"}
    assert assign_evaluator(conn, emp_sale) == ("hr", None)

    # 5) Nhân viên có role HR hoặc Admin -> ('admin', None)
    emp_hr = {**db.employees[103], "role_id": 2, "role_name": "HR"}
    emp_adm = {**db.employees[101], "role_id": 1, "role_name": "Admin"}
    assert assign_evaluator(conn, emp_hr) == ("admin", None)
    assert assign_evaluator(conn, emp_adm) == ("admin", None)


@pytest.fixture
def perf_env(monkeypatch):
    async def _inline_run_sync(func, *args, **kwargs):
        return func(*args)

    monkeypatch.setattr(anyio.to_thread, "run_sync", _inline_run_sync)
    monkeypatch.setattr(payroll_config, "EVALUATION_REQUIRE_PERIOD_ENDED", True)

    db = _FakePerfDB()
    monkeypatch.setattr(scope_module, "get_db", db.connect)
    monkeypatch.setattr(perf_module, "get_db", db.connect)

    app = FastAPI()
    app.include_router(perf_module.router)
    client = _RbacAsgiClient(app)
    return client, db


def test_3_periods_crud_open_idempotent_rbac_and_sysadmin(perf_env):
    client, db = perf_env

    # Không token -> 401; Nhân viên thường -> 403
    assert client.get("/api/performance/config").status_code == 401
    assert client.get("/api/performance/config", headers=EMP_HDR).status_code == 403
    assert client.post("/api/performance/periods", json={}, headers=EMP_HDR).status_code == 403

    # sysadmin (Admin không có hồ sơ NV) dùng được /config và tạo kỳ bình thường
    cfg = client.get("/api/performance/config", headers=SYSADMIN_HDR)
    assert cfg.status_code == 200
    assert len(cfg.json()["data"]["criteria"]) == 5

    # Tạo kỳ chưa kết thúc (end_date trong tương lai) -> mở chấm bị 409
    future_end = (date.today() + timedelta(days=10)).strftime("%Y-%m-%d")
    future_dl = (date.today() + timedelta(days=20)).strftime("%Y-%m-%d")
    r_fut = client.post(
        "/api/performance/periods",
        json={
            "name": "Đánh giá kỳ tương lai",
            "period_type": "Quý",
            "start_date": "2026-01-01",
            "end_date": future_end,
            "deadline": future_dl,
            "scope_type": "all",
        },
        headers=HR_HDR,
    )
    assert r_fut.status_code == 201, r_fut.json()
    fut_id = r_fut.json()["data"]["id"]
    assert client.post(f"/api/performance/periods/{fut_id}/open", headers=HR_HDR).status_code == 409

    # Trùng kỳ -> 409
    assert client.post(
        "/api/performance/periods",
        json={
            "name": "Trùng kỳ tương lai",
            "period_type": "Quý",
            "start_date": "2026-01-01",
            "end_date": future_end,
            "deadline": future_dl,
            "scope_type": "all",
        },
        headers=ADMIN_HDR,
    ).status_code == 409

    # Sửa và xóa kỳ Nháp thành công
    assert client.put(f"/api/performance/periods/{fut_id}", json={"name": "Đã đổi tên Nháp"}, headers=HR_HDR).status_code == 200
    assert client.delete(f"/api/performance/periods/{fut_id}", headers=HR_HDR).status_code == 200

    # Tạo kỳ đã kết thúc (Q1 2026) -> mở chấm thành công
    r_q1 = client.post(
        "/api/performance/periods",
        json={
            "name": "Đánh giá Quý 1/2026",
            "period_type": "Quý",
            "start_date": "2026-01-01",
            "end_date": "2026-03-31",
            "deadline": "2026-04-15",
            "scope_type": "all",
        },
        headers=SYSADMIN_HDR,
    )
    assert r_q1.status_code == 201, r_q1.json()
    q1_id = r_q1.json()["data"]["id"]

    r_open = client.post(f"/api/performance/periods/{q1_id}/open", headers=SYSADMIN_HDR)
    assert r_open.status_code == 200, r_open.json()
    open_body = r_open.json()
    # 5 nhân viên đủ điều kiện (101 Admin, 103 HR, 106 Head IT, 107 NV IT, 108 NV Sale); 2 bị loại (109 nghỉ, 110 < 30 ngày)
    assert open_body["created_count"] == 5
    assert len(open_body["excluded"]) == 2
    assert open_body["by_evaluator_type"] == {"head": 1, "hr": 2, "admin": 2}

    # Mở chấm lần 2 (idempotent) -> không tạo phiếu thừa
    r_open2 = client.post(f"/api/performance/periods/{q1_id}/open", headers=SYSADMIN_HDR)
    assert r_open2.status_code == 200
    assert r_open2.json()["already_open"] is True
    assert r_open2.json()["created_count"] == 0
    assert len(db.forms) == 5

    # Không sửa/xóa được kỳ sau khi đã mở chấm -> 409
    assert client.put(f"/api/performance/periods/{q1_id}", json={"name": "Cố sửa"}, headers=ADMIN_HDR).status_code == 409
    assert client.delete(f"/api/performance/periods/{q1_id}", headers=ADMIN_HDR).status_code == 409

    # GET /periods/{id}/forms: Admin & sysadmin thấy đủ 5 phiếu; HR CHỈ thấy 3 phiếu (KHÔNG thấy 2 phiếu HR/Admin)
    forms_sys = client.get(f"/api/performance/periods/{q1_id}/forms", headers=SYSADMIN_HDR).json()
    assert forms_sys["total"] == 5
    forms_hr = client.get(f"/api/performance/periods/{q1_id}/forms", headers=HR_HDR).json()
    assert forms_hr["total"] == 3
    assert all(f["evaluator_type"] != "admin" for f in forms_hr["data"])
