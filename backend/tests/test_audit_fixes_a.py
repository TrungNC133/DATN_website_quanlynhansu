"""
Kiểm thử Đợt A (A1 + A2 + A3):
- A1: Nhân viên 'Đã nghỉ việc' có phát sinh trong tháng xuất hiện trong kỳ lương kèm cảnh báo "Nhân viên đã nghỉ việc";
      nhân viên 'Đã nghỉ việc' không có dữ liệu trong tháng không xuất hiện; kỳ đã chốt không đổi.
- A2: Chuyển 'Thử việc' -> 'Đang làm việc' (PUT và PATCH /status) tự bật salary_profiles.has_insurance = 1,
      trả insurance_enabled = True; không tự đổi ngược ở chiều khác.
      Cảnh báo "Chưa đóng bảo hiểm, hãy kiểm tra hồ sơ lương" khi 'Đang làm việc' mà has_insurance = 0.
- A3: Đối chiếu số chính xác (20,000,000, 26/26 công, 0 NPT, 0 phụ cấp):
      has_insurance=0 => BH 0, thuế 225,000, net 19,775,000;
      has_insurance=1 => BH 2,100,000, thuế 120,000, net 17,780,000.
"""
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List
from urllib.parse import quote

import anyio
import jwt
import pytest
from fastapi import FastAPI

from backend.routers import employees as emp_router
from backend.routers import payroll as payroll_router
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


class _FakeAuditACursor:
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

        if low.startswith(("show columns", "create table", "alter table")):
            self._rows = [{"Field": "ok"}]
            return

        # employees
        if "from `employees` where `status` != 'đã nghỉ việc'" in low:
            self._rows = [dict(e) for e in self.db["employees"] if e["status"] != "Đã nghỉ việc"]
            return
        if "from `employees` where `status` = 'đã nghỉ việc'" in low:
            self._rows = [dict(e) for e in self.db["employees"] if e["status"] == "Đã nghỉ việc"]
            return
        if "from `employees` where `id` = %s" in low:
            eid = int(p[0])
            self._rows = [dict(e) for e in self.db["employees"] if e["id"] == eid]
            return
        if low.startswith("update employees set status = %s where id = %s"):
            new_st, eid = str(p[0]), int(p[1])
            for e in self.db["employees"]:
                if e["id"] == eid:
                    e["status"] = new_st
            return
        if low.startswith("update employees set"):
            eid = int(p[-1])
            # Extract status if present
            if "status = %s" in low:
                # Find index of status in SET clause
                set_part = s.split("SET", 1)[1].split("WHERE", 1)[0]
                cols = [c.strip().split("=")[0].strip() for c in set_part.split(",")]
                for idx, col in enumerate(cols):
                    if col == "status":
                        for e in self.db["employees"]:
                            if e["id"] == eid:
                                e["status"] = str(p[idx])
            return

        # salary_profiles
        if "from `salary_profiles` where `employee_id` = %s" in low:
            eid = int(p[0])
            self._rows = [dict(sp) for sp in self.db["salary_profiles"] if sp["employee_id"] == eid]
            return
        if low.startswith("update `salary_profiles` set `has_insurance` = 1 where `employee_id` = %s"):
            eid = int(p[0])
            for sp in self.db["salary_profiles"]:
                if sp["employee_id"] == eid:
                    sp["has_insurance"] = 1
            return

        # payroll_periods
        if "from `payroll_periods` where `id` = %s" in low:
            pid = int(p[0])
            self._rows = [dict(pp) for pp in self.db["payroll_periods"] if pp["id"] == pid]
            return
        if low.startswith("update `payroll_periods` set `status` = 'đã chốt'"):
            pid = int(p[0])
            for pp in self.db["payroll_periods"]:
                if pp["id"] == pid:
                    pp["status"] = "Đã chốt"
            return

        # attendances / holidays / leaves / ot / rewards / performance
        if "from `attendances`" in low:
            y, m = int(p[0]), int(p[1])
            self._rows = [dict(a) for a in self.db["attendances"] if a["date"].startswith(f"{y:04d}-{m:02d}-")]
            return
        if any(t in low for t in ("from `holidays`", "from `leave_requests`", "from `overtime_requests`", "from `reward_discipline_records`", "from `performance_forms`", "from `performance_periods`")):
            if "count(*) as cnt" in low:
                self._rows = [{"cnt": 0}]
            else:
                self._rows = []
            return

        # payroll_records
        if "select count(*) as cnt from `payroll_records` where `period_id` = %s" in low:
            pid = int(p[0])
            self._rows = [{"cnt": sum(1 for r in self.db["payroll_records"] if r["period_id"] == pid)}]
            return
        if "select `employee_id`, `bonus`, `deduction`, `note` from `payroll_records` where `period_id` = %s" in low:
            pid = int(p[0])
            self._rows = [dict(r) for r in self.db["payroll_records"] if r["period_id"] == pid]
            return
        if low.startswith("insert into `payroll_records`"):
            (
                pid, eid, w_days, s_days, base_sal, base_pay,
                allow, ot_h, ot_pay, ot_ex, ot_det,
                bonus, rw_pay, rw_nt, rw_det,
                kpi_pay, kpi_det,
                ded, gross, ins, taxable, tax, net, note,
            ) = p
            existing = next((r for r in self.db["payroll_records"] if r["period_id"] == int(pid) and r["employee_id"] == int(eid)), None)
            rec = {
                "id": existing["id"] if existing else len(self.db["payroll_records"]) + 1,
                "period_id": int(pid),
                "employee_id": int(eid),
                "work_days": int(w_days),
                "standard_days": int(s_days),
                "base_salary": int(base_sal),
                "base_pay": int(base_pay),
                "allowance": int(allow),
                "ot_hours": ot_h,
                "ot_pay": int(ot_pay),
                "ot_exempt": int(ot_ex),
                "ot_detail": ot_det,
                "bonus": int(bonus),
                "reward_pay": int(rw_pay),
                "reward_pay_nontaxable": int(rw_nt),
                "reward_detail": rw_det,
                "kpi_pay": int(kpi_pay),
                "kpi_detail": kpi_det,
                "deduction": int(ded),
                "gross": int(gross),
                "insurance": int(ins),
                "taxable_income": int(taxable),
                "tax": int(tax),
                "net_pay": int(net),
                "note": note,
            }
            if existing:
                existing.update(rec)
            else:
                self.db["payroll_records"].append(rec)
            return
        if "from `payroll_records` r inner join `payroll_periods` p on r.period_id = p.id" in low:
            pid = int(p[0])
            out = []
            for r in self.db["payroll_records"]:
                if r["period_id"] != pid:
                    continue
                pp = next(x for x in self.db["payroll_periods"] if x["id"] == pid)
                emp = next(x for x in self.db["employees"] if x["id"] == r["employee_id"])
                sp = next(x for x in self.db["salary_profiles"] if x["employee_id"] == r["employee_id"])
                merged = dict(r)
                merged.update(
                    month=pp["month"],
                    year=pp["year"],
                    period_status=pp["status"],
                    employee_code=emp["employee_code"],
                    full_name=emp["full_name"],
                    department=emp["department"],
                    position=emp["position"],
                    employee_status=emp["status"],
                    profile_base_salary=sp["base_salary"],
                    dependents_count=sp["dependents_count"],
                    has_insurance=sp["has_insurance"],
                )
                out.append(merged)
            self._rows = out
            return

    def fetchone(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return list(self._rows)


class _FakeAuditAConn:
    def __init__(self, db: Dict[str, Any]):
        self.db = db

    def cursor(self):
        return _FakeAuditACursor(self.db)

    def autocommit(self, _flag: bool):
        pass

    def commit(self):
        pass

    def rollback(self):
        pass

    def close(self):
        pass


@pytest.fixture
def audit_a_env(monkeypatch):
    async def _inline_run_sync(func, *args, **kwargs):
        return func(*args)

    # 26 ngày công tháng 04/2026 (bỏ CN: 5, 12, 19, 26)
    workdays = [f"2026-04-{d:02d}" for d in range(1, 31) if d not in (5, 12, 19, 26)]
    atts = []
    # NV 100 (user 10): Thử việc, 26/26 công
    for d in workdays:
        atts.append({"user_id": 10, "date": d, "check_in_time": "08:00:00", "check_out_time": "17:30:00", "status": "Đúng giờ"})
    # NV 101 (user 11): Đã nghỉ việc nhưng có 10 công trong tháng 04/2026
    for d in workdays[:10]:
        atts.append({"user_id": 11, "date": d, "check_in_time": "08:00:00", "check_out_time": "17:30:00", "status": "Đúng giờ"})
    # NV 102 (user 12): Đã nghỉ việc từ tháng trước, KHÔNG có dữ liệu trong tháng 04/2026
    # NV 103 (user 13): Đang làm việc nhưng has_insurance = 0 (kiểm tra cảnh báo)
    for d in workdays[:5]:
        atts.append({"user_id": 13, "date": d, "check_in_time": "08:00:00", "check_out_time": "17:30:00", "status": "Đúng giờ"})

    db = {
        "employees": [
            {"id": 100, "employee_code": "NV100", "full_name": "NV Thử Việc", "department": "IT", "position": "Dev", "status": "Thử việc", "user_id": 10, "salary": 20_000_000, "hire_date": "2026-01-01"},
            {"id": 101, "employee_code": "NV101", "full_name": "NV Nghỉ Giữa Tháng", "department": "IT", "position": "QA", "status": "Đã nghỉ việc", "user_id": 11, "salary": 26_000_000, "hire_date": "2025-01-01"},
            {"id": 102, "employee_code": "NV102", "full_name": "NV Nghỉ Tháng Trước", "department": "Sale", "position": "Sales", "status": "Đã nghỉ việc", "user_id": 12, "salary": 15_000_000, "hire_date": "2024-01-01"},
            {"id": 103, "employee_code": "NV103", "full_name": "NV Đang Làm Chưa BH", "department": "HR", "position": "HR", "status": "Đang làm việc", "user_id": 13, "salary": 15_000_000, "hire_date": "2025-01-01"},
        ],
        "salary_profiles": [
            {"employee_id": 100, "base_salary": 20_000_000, "allowance": 0, "kpi_bonus_base": 0, "dependents_count": 0, "has_insurance": 0},
            {"employee_id": 101, "base_salary": 26_000_000, "allowance": 0, "kpi_bonus_base": 0, "dependents_count": 0, "has_insurance": 1},
            {"employee_id": 102, "base_salary": 15_000_000, "allowance": 0, "kpi_bonus_base": 0, "dependents_count": 0, "has_insurance": 1},
            {"employee_id": 103, "base_salary": 15_000_000, "allowance": 0, "kpi_bonus_base": 0, "dependents_count": 0, "has_insurance": 0},
        ],
        "attendances": atts,
        "payroll_periods": [
            {"id": 1, "month": 4, "year": 2026, "status": "Nháp"},
        ],
        "payroll_records": [],
    }

    monkeypatch.setattr(anyio.to_thread, "run_sync", _inline_run_sync)
    monkeypatch.setattr(payroll_router, "_SCHEMA_INITIALIZED", True)
    monkeypatch.setattr(payroll_router, "get_db", lambda: _FakeAuditAConn(db))
    monkeypatch.setattr(emp_router, "get_db", lambda: _FakeAuditAConn(db))
    monkeypatch.setattr(payroll_router, "notify", lambda *a, **kw: 0)

    mini_app = FastAPI()
    mini_app.include_router(emp_router.router)
    mini_app.include_router(payroll_router.router)
    return db, _RbacAsgiClient(mini_app)


def test_a1_a2_a3_probation_insurance_and_resigned_payroll(audit_a_env):
    db, client = audit_a_env

    # 1. Tính lương lần 1 khi NV 100 đang Thử việc (has_insurance=0)
    r_c1 = client.post("/api/payroll/periods/1/calculate", headers=ADMIN_HDR)
    assert r_c1.status_code == 200
    recs1 = {r["employee_id"]: r for r in client.get("/api/payroll/periods/1/records", headers=ADMIN_HDR).json()["data"]}

    # NV 100 (Thử việc, has_insurance=0): BH 0, thuế 225,000, thực nhận 19,775,000
    assert recs1[100]["insurance"] == 0
    assert recs1[100]["tax"] == 225_000
    assert recs1[100]["net_pay"] == 19_775_000

    # NV 101 (Đã nghỉ việc, có 10 công): XUẤT HIỆN trong kỳ lương và có cảnh báo "Nhân viên đã nghỉ việc"
    assert 101 in recs1
    assert recs1[101]["work_days"] == 10
    assert "Nhân viên đã nghỉ việc" in recs1[101]["warnings"]

    # NV 102 (Đã nghỉ việc, KHÔNG có dữ liệu trong tháng): KHÔNG xuất hiện
    assert 102 not in recs1

    # NV 103 (Đang làm việc, has_insurance=0): có cảnh báo kiểm tra hồ sơ lương
    assert "Chưa đóng bảo hiểm, hãy kiểm tra hồ sơ lương" in recs1[103]["warnings"]

    # 2. Chuyển NV 100 từ 'Thử việc' -> 'Đang làm việc' qua PATCH /status -> tự bật has_insurance=1
    r_st = client.patch(
        f"/api/employees/100/status?status={quote('Đang làm việc')}",
        headers=HR_HDR,
    )
    assert r_st.status_code == 200
    assert r_st.json()["insurance_enabled"] is True
    assert next(sp for sp in db["salary_profiles"] if sp["employee_id"] == 100)["has_insurance"] == 1

    # Tính lại lương kỳ Nháp -> NV 100 giờ có BH 2,100,000, thuế 120,000, thực nhận 17,780,000
    r_c2 = client.post("/api/payroll/periods/1/calculate", headers=ADMIN_HDR)
    assert r_c2.status_code == 200
    recs2 = {r["employee_id"]: r for r in client.get("/api/payroll/periods/1/records", headers=ADMIN_HDR).json()["data"]}
    assert recs2[100]["insurance"] == 2_100_000
    assert recs2[100]["tax"] == 120_000
    assert recs2[100]["net_pay"] == 17_780_000

    # 3. Chuyển ngược 'Đang làm việc' -> 'Thử việc' qua PUT KHÔNG tự tắt has_insurance
    r_back = client.put("/api/employees/100", json={"status": "Thử việc"}, headers=HR_HDR)
    assert r_back.status_code == 200
    assert r_back.json()["insurance_enabled"] is False
    assert next(sp for sp in db["salary_profiles"] if sp["employee_id"] == 100)["has_insurance"] == 1

    # 4. Chốt lương -> kỳ đã chốt không đổi số tiền
    assert client.post("/api/payroll/periods/1/finalize", headers=ADMIN_HDR).status_code == 200
    recs_final = {r["employee_id"]: r for r in client.get("/api/payroll/periods/1/records", headers=ADMIN_HDR).json()["data"]}
    assert recs_final[100]["net_pay"] == 17_780_000
