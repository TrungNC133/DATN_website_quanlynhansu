"""
Test Giai đoạn 4: Thưởng KPI theo xếp loại đánh giá hiệu suất nối vào tính lương.
Bao phủ:
- Công thức tính KPI & lương (A/B/C/D, không phiếu, kỳ chưa chốt, không cộng vào BH).
- Chặn chọn tháng lương đã chốt khi chốt kỳ đánh giá (409).
- Chặn mở lại kỳ đánh giá khi tháng lương áp dụng đã chốt (409).
- Áp dụng sai tháng không cộng; cảnh báo kỳ đánh giá chưa chốt áp dụng vào tháng lương.
- PUT sửa thưởng nhập tay bảo toàn kpi_pay.
- Nhân viên chỉ thấy KPI của chính mình qua /api/payroll/me/payslips.
- Validate kpi_bonus_base trong hồ sơ lương (>= 0 và <= MAX_REWARD_AMOUNT).
"""
import json
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import anyio
import jwt
import pytest
from fastapi import FastAPI

from backend.config.payroll_config import MAX_REWARD_AMOUNT
from backend.routers import payroll as payroll_router
from backend.routers import performance as perf_router
from backend.services.auth_deps import JWT_ALGORITHM, JWT_SECRET
from backend.services.payroll_service import calculate_kpi_for_period, calculate_payroll_item
from backend.tests.test_rbac_all_routers import _RbacAsgiClient


# ====================================================================
# 1. UNIT TESTS CÔNG THỨC KPI & LƯƠNG
# ====================================================================

def test_kpi_grade_b_exact_payroll_numbers():
    """
    Lương CB 20,000,000, 26/26 công, 0 NPT, có BH, thưởng KPI chuẩn 2,000,000, xếp loại B:
    - kpi_pay = 1,600,000
    - gross = 21,600,000
    - insurance = 2,100,000 (10.5% * 20M, KHÔNG cộng KPI)
    - taxable_income = 4,000,000 (21.6M - 2.1M - 15.5M)
    - tax = 200,000 (5% * 4M)
    - net_pay = 19,300,000
    """
    kpi = calculate_kpi_for_period(
        kpi_bonus_base=2_000_000,
        kpi_forms=[{"period_id": 1, "period_name": "Q1/2026", "grade": "B", "status": "Đã nộp"}],
    )
    assert kpi["kpi_pay"] == 1_600_000
    assert len(kpi["kpi_detail"]) == 1
    assert kpi["kpi_detail"][0]["factor"] == 0.8
    assert kpi["kpi_detail"][0]["amount"] == 1_600_000

    res = calculate_payroll_item(
        base_salary=20_000_000,
        work_days=26,
        standard_days=26,
        kpi_pay=kpi["kpi_pay"],
        dependents_count=0,
        has_insurance=True,
    )
    assert res["kpi_pay"] == 1_600_000
    assert res["gross"] == 21_600_000
    assert res["insurance"] == 2_100_000
    assert res["taxable_income"] == 4_000_000
    assert res["tax"] == 200_000
    assert res["net_pay"] == 19_300_000


@pytest.mark.parametrize(
    "grade,expected_kpi",
    [
        ("A", 2_000_000),
        ("B", 1_600_000),
        ("C", 1_000_000),
        ("D", 0),
    ],
)
def test_kpi_grade_factors_a_b_c_d(grade: str, expected_kpi: int):
    kpi = calculate_kpi_for_period(
        kpi_bonus_base=2_000_000,
        kpi_forms=[{"period_id": 10, "period_name": "Q1/2026", "grade": grade, "status": "Đã nộp"}],
    )
    assert kpi["kpi_pay"] == expected_kpi


def test_kpi_no_form_matches_legacy_payroll():
    legacy = calculate_payroll_item(
        base_salary=20_000_000,
        work_days=26,
        standard_days=26,
        dependents_count=0,
        has_insurance=True,
    )
    with_empty_kpi = calculate_payroll_item(
        base_salary=20_000_000,
        work_days=26,
        standard_days=26,
        kpi_pay=calculate_kpi_for_period(2_000_000, [])["kpi_pay"],
        dependents_count=0,
        has_insurance=True,
    )
    assert with_empty_kpi == legacy
    assert with_empty_kpi["kpi_pay"] == 0
    assert with_empty_kpi["gross"] == 20_000_000
    assert with_empty_kpi["net_pay"] == 17_780_000


def test_kpi_deduplicates_same_period_for_employee():
    kpi = calculate_kpi_for_period(
        kpi_bonus_base=2_000_000,
        kpi_forms=[
            {"period_id": 5, "period_name": "Q1/2026", "grade": "A", "status": "Đã nộp"},
            {"period_id": 5, "period_name": "Q1/2026", "grade": "A", "status": "Đã nộp"},
        ],
    )
    assert kpi["kpi_pay"] == 2_000_000
    assert len(kpi["kpi_detail"]) == 1


# ====================================================================
# 2. FAKE DB CHO INTEGRATION TESTS (PERFORMANCE + PAYROLL)
# ====================================================================

class _FakeCursor:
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

        # Schema checks
        if low.startswith("show columns") or low.startswith("create table") or low.startswith("alter table"):
            self._rows = [{"Field": "ok"}]
            return

        # performance_periods SELECT by id
        if "from `performance_periods` where `id` = %s" in low:
            pid = int(p[0])
            self._rows = [dict(r) for r in self.db["performance_periods"] if r["id"] == pid]
            return

        # performance_periods COUNT unfinalized for month/year
        if "count(*) as cnt from `performance_periods` where `status` != 'đã chốt'" in low:
            m, y = int(p[0]), int(p[1])
            cnt = sum(
                1
                for r in self.db["performance_periods"]
                if r["status"] != "Đã chốt"
                and r.get("apply_payroll_month") == m
                and r.get("apply_payroll_year") == y
            )
            self._rows = [{"cnt": cnt}]
            return

        # performance_periods UPDATE finalize
        if low.startswith("update `performance_periods` set `status` = 'đã chốt'"):
            actor_uid, ap_m, ap_y, pid = p
            for r in self.db["performance_periods"]:
                if r["id"] == int(pid):
                    r["status"] = "Đã chốt"
                    r["finalized_by"] = actor_uid
                    r["apply_payroll_month"] = ap_m
                    r["apply_payroll_year"] = ap_y
            return

        # performance_periods UPDATE reopen
        if low.startswith("update `performance_periods` set `status` = 'mở chấm'"):
            reason, pid = p
            for r in self.db["performance_periods"]:
                if r["id"] == int(pid):
                    r["status"] = "Mở chấm"
                    r["reopen_note"] = reason
            return

        # performance_forms unfinished group by department
        if "from `performance_forms` where `period_id` = %s and `status` not in ('đã nộp', 'bỏ qua')" in low:
            pid = int(p[0])
            counts: Dict[str, int] = {}
            for f in self.db["performance_forms"]:
                if f["period_id"] == pid and f["status"] not in ("Đã nộp", "Bỏ qua"):
                    counts[f["department"]] = counts.get(f["department"], 0) + 1
            self._rows = [{"department": d, "cnt": c} for d, c in counts.items()]
            return

        # performance_forms submitted users for notify
        if "select distinct e.`user_id` from `performance_forms`" in low:
            self._rows = []
            return

        # performance_forms joined with performance_periods for KPI payroll calc
        if "from `performance_forms` f inner join `performance_periods` p on f.`period_id` = p.`id`" in low:
            m, y = int(p[0]), int(p[1])
            out = []
            for f in self.db["performance_forms"]:
                per = next((pp for pp in self.db["performance_periods"] if pp["id"] == f["period_id"]), None)
                if (
                    per
                    and per["status"] == "Đã chốt"
                    and per.get("apply_payroll_month") == m
                    and per.get("apply_payroll_year") == y
                    and f["status"] == "Đã nộp"
                ):
                    out.append(
                        {
                            "period_id": f["period_id"],
                            "employee_id": f["employee_id"],
                            "grade": f["grade"],
                            "status": f["status"],
                            "period_name": per["name"],
                        }
                    )
            self._rows = out
            return

        # payroll_periods SELECT by month & year
        if "from `payroll_periods` where `month` = %s and `year` = %s" in low:
            m, y = int(p[0]), int(p[1])
            self._rows = [dict(r) for r in self.db["payroll_periods"] if r["month"] == m and r["year"] == y]
            return

        # payroll_periods SELECT by id
        if "from `payroll_periods` where `id` = %s" in low:
            pid = int(p[0])
            self._rows = [dict(r) for r in self.db["payroll_periods"] if r["id"] == pid]
            return

        # employees SELECT active
        if "from `employees` where `status` != 'đã nghỉ việc'" in low:
            self._rows = [dict(e) for e in self.db["employees"] if e["status"] != "Đã nghỉ việc"]
            return

        if "from `employees` where `id` = %s" in low:
            eid = int(p[0])
            self._rows = [dict(e) for e in self.db["employees"] if e["id"] == eid]
            return

        if "from `employees` where `user_id` = %s" in low:
            uid = int(p[0])
            self._rows = [dict(e) for e in self.db["employees"] if e.get("user_id") == uid]
            return

        # salary_profiles SELECT / UPSERT
        if "from `salary_profiles` where `employee_id` = %s" in low:
            eid = int(p[0])
            self._rows = [dict(sp) for sp in self.db["salary_profiles"] if sp["employee_id"] == eid]
            return

        if low.startswith("insert into `salary_profiles`"):
            eid, base_sal, allow, kpi_base, dep, ins = p
            existing = next((sp for sp in self.db["salary_profiles"] if sp["employee_id"] == int(eid)), None)
            if existing:
                existing.update(
                    base_salary=int(base_sal),
                    allowance=int(allow),
                    kpi_bonus_base=int(kpi_base),
                    dependents_count=int(dep),
                    has_insurance=int(ins),
                )
            else:
                self.db["salary_profiles"].append(
                    {
                        "employee_id": int(eid),
                        "base_salary": int(base_sal),
                        "allowance": int(allow),
                        "kpi_bonus_base": int(kpi_base),
                        "dependents_count": int(dep),
                        "has_insurance": int(ins),
                    }
                )
            return

        if low.startswith("update `employees` set `salary`"):
            return

        # attendances / holidays / overtime / leaves / rewards
        if "from `attendances`" in low:
            y, m = int(p[0]), int(p[1])
            self._rows = [
                dict(a)
                for a in self.db["attendances"]
                if str(a["date"]).startswith(f"{y:04d}-{m:02d}-")
            ]
            return

        if "from `holidays`" in low or "from `overtime_requests`" in low or "from `leave_requests`" in low or "from `reward_discipline_records`" in low:
            if "count(*) as cnt" in low:
                self._rows = [{"cnt": 0}]
            else:
                self._rows = []
            return

        # payroll_records existing adjustments
        if "select `employee_id`, `bonus`, `deduction`, `note` from `payroll_records` where `period_id` = %s" in low:
            pid = int(p[0])
            self._rows = [dict(r) for r in self.db["payroll_records"] if r["period_id"] == pid]
            return

        # payroll_records INSERT / ON DUPLICATE KEY UPDATE
        if low.startswith("insert into `payroll_records`"):
            (
                period_id, emp_id, work_days, std_days, base_sal, base_pay,
                allowance, ot_hours, ot_pay, ot_exempt, ot_detail,
                bonus, reward_pay, reward_nontax, reward_detail,
                kpi_pay, kpi_detail,
                deduction, gross, insurance, taxable_income, tax, net_pay, note,
            ) = p
            existing = next(
                (r for r in self.db["payroll_records"] if r["period_id"] == int(period_id) and r["employee_id"] == int(emp_id)),
                None,
            )
            rec = {
                "id": existing["id"] if existing else len(self.db["payroll_records"]) + 1,
                "period_id": int(period_id),
                "employee_id": int(emp_id),
                "work_days": int(work_days),
                "standard_days": int(std_days),
                "base_salary": int(base_sal),
                "base_pay": int(base_pay),
                "allowance": int(allowance),
                "ot_hours": ot_hours,
                "ot_pay": int(ot_pay),
                "ot_exempt": int(ot_exempt),
                "ot_detail": ot_detail,
                "bonus": int(bonus),
                "reward_pay": int(reward_pay),
                "reward_pay_nontaxable": int(reward_nontax),
                "reward_detail": reward_detail,
                "kpi_pay": int(kpi_pay),
                "kpi_detail": kpi_detail,
                "deduction": int(deduction),
                "gross": int(gross),
                "insurance": int(insurance),
                "taxable_income": int(taxable_income),
                "tax": int(tax),
                "net_pay": int(net_pay),
                "note": note,
            }
            if existing:
                existing.update(rec)
            else:
                self.db["payroll_records"].append(rec)
            return

        # payroll_records UPDATE by record_id (PUT /records/{id})
        if low.startswith("update `payroll_records` set `base_salary`"):
            (base_sal, base_pay, allow, bonus, deduction, gross, ins, taxable, tax, net, note, rec_id) = p
            for r in self.db["payroll_records"]:
                if r["id"] == int(rec_id):
                    r.update(
                        base_salary=int(base_sal),
                        base_pay=int(base_pay),
                        allowance=int(allow),
                        bonus=int(bonus),
                        deduction=int(deduction),
                        gross=int(gross),
                        insurance=int(ins),
                        taxable_income=int(taxable),
                        tax=int(tax),
                        net_pay=int(net),
                        note=note,
                    )
            return

        # payroll_records SELECT joined (by record_id, period_id, or me/payslips)
        if "from `payroll_records` r inner join `payroll_periods` p on r.period_id = p.id" in low:
            out = []
            for r in self.db["payroll_records"]:
                pp = next((x for x in self.db["payroll_periods"] if x["id"] == r["period_id"]), None)
                emp = next((x for x in self.db["employees"] if x["id"] == r["employee_id"]), None)
                sp = next((x for x in self.db["salary_profiles"] if x["employee_id"] == r["employee_id"]), None)
                if not pp:
                    continue
                if "where r.id = %s" in low and r["id"] != int(p[0]):
                    continue
                if "where r.period_id = %s" in low and r["period_id"] != int(p[0]):
                    continue
                if "where r.employee_id = %s and p.status = 'đã chốt'" in low:
                    if r["employee_id"] != int(p[0]) or pp["status"] != "Đã chốt":
                        continue
                merged = dict(r)
                merged["month"] = pp["month"]
                merged["year"] = pp["year"]
                merged["period_status"] = pp["status"]
                if emp:
                    merged["employee_code"] = emp.get("employee_code", "")
                    merged["full_name"] = emp.get("full_name", "")
                    merged["department"] = emp.get("department", "")
                    merged["position"] = emp.get("position", "")
                    merged["employee_status"] = emp.get("status", "")
                if sp:
                    merged["profile_base_salary"] = sp.get("base_salary", 0)
                    merged["dependents_count"] = sp.get("dependents_count", 0)
                    merged["has_insurance"] = sp.get("has_insurance", 1)
                out.append(merged)
            self._rows = out
            return

    def fetchone(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return list(self._rows)


class _FakeConn:
    def __init__(self, db: Dict[str, Any]):
        self.db = db

    def cursor(self):
        return _FakeCursor(self.db)

    def commit(self):
        pass

    def close(self):
        pass


def _make_auth_header(user_id: int, role_id: int, role_name: str, username: str = "u"):
    payload = {
        "sub": str(user_id),
        "user_id": user_id,
        "username": username,
        "role_id": role_id,
        "role_name": role_name,
        "employee_name": username,
        "exp": datetime.now(timezone.utc) + timedelta(hours=2),
    }
    token = jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)
    return {"Authorization": f"Bearer {token}"}


def _build_base_db() -> Dict[str, Any]:
    # 26 working days in 2026-04 (excluding Sundays: 5, 12, 19, 26 -> 26 days in 30-day month!)
    att_rows = []
    for day in range(1, 31):
        if day in (5, 12, 19, 26):
            continue
        for uid in (10, 11):
            att_rows.append(
                {
                    "user_id": uid,
                    "date": f"2026-04-{day:02d}",
                    "check_in_time": "08:00:00",
                    "check_out_time": "17:30:00",
                    "status": "Đúng giờ",
                }
            )

    return {
        "employees": [
            {
                "id": 100,
                "employee_code": "NV100",
                "full_name": "Nguyễn Văn A",
                "department": "Kỹ thuật",
                "position": "Dev",
                "status": "Đang làm việc",
                "user_id": 10,
                "salary": 20_000_000,
                "hire_date": "2024-01-01",
            },
            {
                "id": 101,
                "employee_code": "NV101",
                "full_name": "Trần Thị B",
                "department": "Kỹ thuật",
                "position": "QA",
                "status": "Đang làm việc",
                "user_id": 11,
                "salary": 20_000_000,
                "hire_date": "2024-01-01",
            },
        ],
        "salary_profiles": [
            {
                "employee_id": 100,
                "base_salary": 20_000_000,
                "allowance": 0,
                "kpi_bonus_base": 2_000_000,
                "dependents_count": 0,
                "has_insurance": 1,
            },
            {
                "employee_id": 101,
                "base_salary": 20_000_000,
                "allowance": 0,
                "kpi_bonus_base": 2_000_000,
                "dependents_count": 0,
                "has_insurance": 1,
            },
        ],
        "attendances": att_rows,
        "payroll_periods": [
            {"id": 1, "month": 4, "year": 2026, "status": "Nháp"},
            {"id": 2, "month": 3, "year": 2026, "status": "Đã chốt"},
        ],
        "payroll_records": [],
        "performance_periods": [
            {
                "id": 50,
                "name": "Đánh giá Q1/2026",
                "period_type": "Quý",
                "start_date": "2026-01-01",
                "end_date": "2026-03-31",
                "deadline": "2026-04-10",
                "scope_type": "all",
                "scope_value": None,
                "status": "Mở chấm",
                "apply_payroll_month": None,
                "apply_payroll_year": None,
            }
        ],
        "performance_forms": [
            {
                "id": 500,
                "period_id": 50,
                "employee_id": 100,
                "department": "Kỹ thuật",
                "status": "Đã nộp",
                "grade": "B",
            },
            {
                "id": 501,
                "period_id": 50,
                "employee_id": 101,
                "department": "Kỹ thuật",
                "status": "Đã nộp",
                "grade": "A",
            },
        ],
    }


@pytest.fixture
def kpi_env(monkeypatch):
    async def _inline_run_sync(func, *args, **kwargs):
        return func(*args)

    db = _build_base_db()
    monkeypatch.setattr(anyio.to_thread, "run_sync", _inline_run_sync)
    monkeypatch.setattr(payroll_router, "_SCHEMA_INITIALIZED", True)
    monkeypatch.setattr(payroll_router, "get_db", lambda: _FakeConn(db))
    monkeypatch.setattr(perf_router, "get_db", lambda: _FakeConn(db))
    monkeypatch.setattr(perf_router, "notify", lambda *a, **kw: 0)
    mini_app = FastAPI()
    mini_app.include_router(payroll_router.router)
    mini_app.include_router(perf_router.router)
    return db, _RbacAsgiClient(mini_app)


def test_finalize_blocked_on_finalized_payroll_month(kpi_env):
    _, client = kpi_env
    admin_hdr = _make_auth_header(1, 1, "Admin", "admin")
    # Tháng 03/2026 đã chốt -> 409
    r = client.post(
        "/api/performance/periods/50/finalize",
        json={"apply_payroll_month": 3, "apply_payroll_year": 2026},
        headers=admin_hdr,
    )
    assert r.status_code == 409
    assert "03/2026" in r.json()["detail"]


def test_finalize_and_calculate_payroll_with_kpi_and_put_preserves_kpi(kpi_env):
    db, client = kpi_env
    admin_hdr = _make_auth_header(1, 1, "Admin", "admin")

    # 1. Chốt kỳ đánh giá áp dụng vào tháng 04/2026 (Nháp) -> 200
    r_fin = client.post(
        "/api/performance/periods/50/finalize",
        json={"apply_payroll_month": 4, "apply_payroll_year": 2026},
        headers=admin_hdr,
    )
    assert r_fin.status_code == 200
    assert r_fin.json()["apply_payroll_month"] == 4
    assert r_fin.json()["apply_payroll_year"] == 2026

    # 2. Tính lương tháng 04/2026
    r_calc = client.post("/api/payroll/periods/1/calculate", headers=admin_hdr)
    assert r_calc.status_code == 200

    r_recs = client.get("/api/payroll/periods/1/records", headers=admin_hdr)
    assert r_recs.status_code == 200
    recs_by_emp = {rec["employee_id"]: rec for rec in r_recs.json()["data"]}

    # NV 100 (Grade B): kpi 1,600,000, gross 21,600,000, ins 2,100,000, taxable 4,000,000, tax 200,000, net 19,300,000
    rec100 = recs_by_emp[100]
    assert rec100["kpi_pay"] == 1_600_000
    assert rec100["gross"] == 21_600_000
    assert rec100["insurance"] == 2_100_000
    assert rec100["taxable_income"] == 4_000_000
    assert rec100["tax"] == 200_000
    assert rec100["net_pay"] == 19_300_000
    assert rec100["kpi_detail"][0]["period_name"] == "Đánh giá Q1/2026"
    assert rec100["kpi_detail"][0]["grade"] == "B"

    # NV 101 (Grade A): kpi 2,000,000
    rec101 = recs_by_emp[101]
    assert rec101["kpi_pay"] == 2_000_000

    # 3. PUT sửa thưởng nhập tay (bonus = 500,000) phải BẢO TOÀN kpi_pay = 1,600,000
    r_put = client.put(
        f"/api/payroll/records/{rec100['id']}",
        json={"bonus": 500_000, "deduction": 0, "note": "Thưởng dự án"},
        headers=admin_hdr,
    )
    assert r_put.status_code == 200
    updated = r_put.json()["data"]
    assert updated["kpi_pay"] == 1_600_000
    assert updated["bonus"] == 500_000
    assert updated["gross"] == 22_100_000
    assert updated["insurance"] == 2_100_000


def test_wrong_month_and_unfinalized_warning(kpi_env):
    db, client = kpi_env
    admin_hdr = _make_auth_header(1, 1, "Admin", "admin")

    # Trường hợp 1: Kỳ đánh giá áp dụng vào tháng 05/2026 (khác tháng 04/2026) -> không cộng KPI
    db["performance_periods"][0]["status"] = "Đã chốt"
    db["performance_periods"][0]["apply_payroll_month"] = 5
    db["performance_periods"][0]["apply_payroll_year"] = 2026
    r_calc = client.post("/api/payroll/periods/1/calculate", headers=admin_hdr)
    assert r_calc.status_code == 200
    r_recs = client.get("/api/payroll/periods/1/records", headers=admin_hdr)
    assert all(rec["kpi_pay"] == 0 for rec in r_recs.json()["data"])

    # Trường hợp 2: Kỳ đánh giá CHƯA chốt nhưng gắn apply_payroll_month = 4/2026 -> không cộng + cảnh báo
    db["performance_periods"][0]["status"] = "Mở chấm"
    db["performance_periods"][0]["apply_payroll_month"] = 4
    db["performance_periods"][0]["apply_payroll_year"] = 2026
    r_calc2 = client.post("/api/payroll/periods/1/calculate", headers=admin_hdr)
    assert r_calc2.status_code == 200
    warnings = r_calc2.json()["period_warnings"]
    assert any("Còn 1 kỳ đánh giá chưa chốt áp dụng vào tháng này" in w for w in warnings)


def test_reopen_blocked_when_applied_payroll_finalized(kpi_env):
    db, client = kpi_env
    admin_hdr = _make_auth_header(1, 1, "Admin", "admin")
    db["performance_periods"][0]["status"] = "Đã chốt"
    db["performance_periods"][0]["apply_payroll_month"] = 3
    db["performance_periods"][0]["apply_payroll_year"] = 2026

    r = client.post(
        "/api/performance/periods/50/reopen",
        json={"reason": "Sửa điểm"},
        headers=admin_hdr,
    )
    assert r.status_code == 409
    assert "03/2026" in r.json()["detail"]


def test_employee_only_sees_own_kpi_in_payslips(kpi_env):
    db, client = kpi_env
    admin_hdr = _make_auth_header(1, 1, "Admin", "admin")
    emp100_hdr = _make_auth_header(10, 3, "Employee", "nv100")

    client.post(
        "/api/performance/periods/50/finalize",
        json={"apply_payroll_month": 4, "apply_payroll_year": 2026},
        headers=admin_hdr,
    )
    client.post("/api/payroll/periods/1/calculate", headers=admin_hdr)
    # Chốt kỳ lương 04/2026 để nhân viên xem được
    db["payroll_periods"][0]["status"] = "Đã chốt"

    r = client.get("/api/payroll/me/payslips", headers=emp100_hdr)
    assert r.status_code == 200
    payslips = r.json()["data"]
    assert len(payslips) == 1
    assert payslips[0]["employee_id"] == 100
    assert payslips[0]["kpi_pay"] == 1_600_000


def test_salary_profile_kpi_bonus_base_validation(kpi_env):
    _, client = kpi_env
    hr_hdr = _make_auth_header(2, 2, "HR", "hr")

    # Hợp lệ
    r_ok = client.put(
        "/api/payroll/profiles/100",
        json={
            "base_salary": 20_000_000,
            "allowance": 1_000_000,
            "kpi_bonus_base": 3_000_000,
            "dependents_count": 0,
            "has_insurance": True,
        },
        headers=hr_hdr,
    )
    assert r_ok.status_code == 200
    assert r_ok.json()["data"]["kpi_bonus_base"] == 3_000_000

    # Số âm -> 422
    r_neg = client.put(
        "/api/payroll/profiles/100",
        json={
            "base_salary": 20_000_000,
            "allowance": 0,
            "kpi_bonus_base": -100,
            "dependents_count": 0,
            "has_insurance": True,
        },
        headers=hr_hdr,
    )
    assert r_neg.status_code == 422

    # Vượt MAX_REWARD_AMOUNT -> 422
    r_over = client.put(
        "/api/payroll/profiles/100",
        json={
            "base_salary": 20_000_000,
            "allowance": 0,
            "kpi_bonus_base": MAX_REWARD_AMOUNT + 1,
            "dependents_count": 0,
            "has_insurance": True,
        },
        headers=hr_hdr,
    )
    assert r_over.status_code == 422
