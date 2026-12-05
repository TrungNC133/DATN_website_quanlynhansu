"""
Bộ kiểm thử tự động cho chức năng Tính lương MVP (Mục 8):
1. Kiểm thử công thức tính lương chuẩn (3 kịch bản mẫu + làm tròn số nguyên VND).
2. Kiểm thử bảo hiểm NLĐ (has_insurance=False, trần lương bảo hiểm).
3. Kiểm thử thuế TNCN lũy tiến từng phần tại các mốc biên & <= 0.
4. Kiểm thử đếm ngày công từ dữ liệu chấm công (attendances).
5. Kiểm thử API /api/payroll:
   - Không có JWT token hoặc sai token -> 401.
   - Tính lương 2 lần liên tiếp cùng kỳ -> không trùng bản ghi, kết quả giống hệt nhau.
   - Chốt lương (chỉ Admin được chốt; kỳ đã chốt từ chối tính lại/chỉnh sửa; đổi base_salary sau khi chốt không làm đổi số liệu kỳ đã chốt).
   - Nhân viên A không xem/sửa được lương của nhân viên B, chỉ xem được các kỳ Đã chốt của chính mình.
"""
import asyncio
import json
from typing import Any, Dict, List, Optional
from urllib.parse import urlsplit

import jwt
import pytest
from fastapi import FastAPI

from backend.config.payroll_config import (
    EMPLOYEE_INSURANCE_RATE,
    INSURANCE_SALARY_CAP,
    STANDARD_WORK_DAYS,
)
from backend.routers import payroll as payroll_module
from backend.routers.users_roles import JWT_ALGORITHM, JWT_SECRET
from backend.services.payroll_service import (
    calculate_employee_insurance,
    calculate_payroll_item,
    calculate_progressive_tax,
    count_work_days_from_attendances,
    round_vnd,
)


# ====================================================================
# 1 - 5. UNIT TESTS CHO HÀM TÍNH LƯƠNG, BẢO HIỂM, THUẾ & NGÀY CÔNG
# ====================================================================

def test_case_1_salary_20m_full_days_no_dependents_with_insurance():
    """
    Mục 8.1: Lương 20,000,000, đủ 26/26 công, phụ cấp 0, 0 người phụ thuộc, có bảo hiểm:
    - bảo hiểm: 2,100,000
    - thu nhập tính thuế: 2,400,000
    - thuế: 120,000
    - thực nhận: 17,780,000
    """
    res = calculate_payroll_item(
        base_salary=20_000_000,
        work_days=26,
        standard_days=26,
        allowance=0,
        bonus=0,
        deduction=0,
        dependents_count=0,
        has_insurance=True,
    )
    assert res["base_pay"] == 20_000_000
    assert res["gross"] == 20_000_000
    assert res["insurance"] == 2_100_000
    assert res["taxable_income"] == 2_400_000
    assert res["tax"] == 120_000
    assert res["net_pay"] == 17_780_000
    for key, val in res.items():
        assert type(val) is int, f"Trường {key} phải là int, không phải {type(val)}"


def test_case_2_salary_30m_one_dependent_full_days():
    """
    Mục 8.2: Lương 30,000,000, 1 người phụ thuộc, đủ công:
    - bảo hiểm: 3,150,000
    - thu nhập tính thuế: 5,150,000
    - thuế: 257,500
    - thực nhận: 26,592,500
    """
    res = calculate_payroll_item(
        base_salary=30_000_000,
        work_days=26,
        standard_days=26,
        allowance=0,
        bonus=0,
        deduction=0,
        dependents_count=1,
        has_insurance=True,
    )
    assert res["base_pay"] == 30_000_000
    assert res["gross"] == 30_000_000
    assert res["insurance"] == 3_150_000
    assert res["taxable_income"] == 5_150_000
    assert res["tax"] == 257_500
    assert res["net_pay"] == 26_592_500


def test_case_3_salary_15m_24_of_26_days():
    """
    Mục 8.3: Lương 15,000,000, đi làm 24/26 công:
    - lương theo công: 13,846,154
    - bảo hiểm: 1,575,000 (tính trên lương cơ bản hợp đồng, không phụ thuộc ngày công)
    - thuế: 0
    - thực nhận: 12,271,154
    """
    res = calculate_payroll_item(
        base_salary=15_000_000,
        work_days=24,
        standard_days=26,
        allowance=0,
        bonus=0,
        deduction=0,
        dependents_count=0,
        has_insurance=True,
    )
    assert res["base_pay"] == 13_846_154
    assert res["insurance"] == 1_575_000
    assert res["taxable_income"] == 0
    assert res["tax"] == 0
    assert res["net_pay"] == 12_271_154


def test_case_4_has_insurance_false_and_insurance_cap():
    """
    Mục 8.4: Nhân viên has_insurance = false -> bảo hiểm = 0.
    Đồng thời kiểm tra trần lương đóng bảo hiểm (INSURANCE_SALARY_CAP).
    """
    res_no_ins = calculate_payroll_item(
        base_salary=25_000_000,
        work_days=26,
        standard_days=26,
        has_insurance=False,
    )
    assert res_no_ins["insurance"] == 0

    capped_ins = calculate_employee_insurance(
        base_salary=INSURANCE_SALARY_CAP + 20_000_000,
        has_insurance=True,
    )
    expected_cap_ins = round_vnd(INSURANCE_SALARY_CAP * EMPLOYEE_INSURANCE_RATE)
    assert capped_ins == expected_cap_ins


@pytest.mark.parametrize(
    "taxable_income,expected_tax",
    [
        (-10_000_000, 0),
        (-1, 0),
        (0, 0),
        (10_000_000, 500_000),
        (30_000_000, 2_500_000),
        (60_000_000, 8_500_000),
        (100_000_000, 20_500_000),
        (120_000_000, 27_500_000),
    ],
)
def test_case_5_progressive_tax_milestones(taxable_income: int, expected_tax: int):
    """
    Mục 8.5: Thu nhập tính thuế đúng ở các mốc:
    10,000,000 -> 500,000; 30,000,000 -> 2,500,000; 60,000,000 -> 8,500,000; <= 0 -> 0.
    """
    assert calculate_progressive_tax(taxable_income) == expected_tax


def test_count_work_days_from_attendances():
    """
    Kiểm tra đếm ngày công từ dữ liệu chấm công hiện có:
    - Đi làm bình thường / Đi muộn / Về sớm (có check_in_time, không phải Chủ nhật) = 1 công.
    - Vắng mặt, Nghỉ có phép, --:--:--, Chủ nhật = 0 công.
    - Không vượt quá STANDARD_WORK_DAYS (26).
    """
    assert count_work_days_from_attendances([]) == 0

    sample_rows = [
        {"date": "2026-11-02", "check_in_time": "08:00:00", "status": "Đúng giờ"},
        {"date": "2026-11-02", "check_in_time": "08:00:00", "status": "Đúng giờ"},  # trùng ngày
        {"date": "2026-11-03", "check_in_time": "09:15:00", "status": "Đi muộn"},
        {"date": "2026-11-04", "check_in_time": "08:00:00", "status": "Về sớm"},
        {"date": "2026-11-05", "check_in_time": None, "status": "Nghỉ có phép"},
        {"date": "2026-11-06", "check_in_time": None, "status": "Vắng mặt"},
        {"date": "2026-11-08", "check_in_time": "08:00:00", "status": "Đúng giờ"},  # Chủ nhật
    ]
    assert count_work_days_from_attendances(sample_rows) == 3

    # Sinh 27 ngày làm việc Thứ 2 - Thứ 7 trong tháng 10/2026 -> bị giới hạn tối đa 26 công chuẩn
    oct_rows = [
        {"date": f"2026-10-{day:02d}", "check_in_time": "08:00:00", "status": "Đúng giờ"}
        for day in range(1, 32)
    ]
    assert count_work_days_from_attendances(oct_rows, standard_days=STANDARD_WORK_DAYS) == STANDARD_WORK_DAYS


# ====================================================================
# 6. INTEGRATION TESTS CHO API, JWT, TÍNH LẠI NHIỀU LẦN & CHỐT LƯƠNG
# ====================================================================

class InMemoryPayrollStore:
    """Kho dữ liệu giả lập MySQL trong bộ nhớ phục vụ kiểm thử toàn trình router /api/payroll."""

    def __init__(self) -> None:
        self.users: Dict[int, Dict[str, Any]] = {
            1: {"id": 1, "employee_name": "Amiya", "username": "admin", "role_id": 1},
            3: {"id": 3, "employee_name": "Robot Tuyển Dụng", "username": "hr.tuyendung", "role_id": 2},
            6: {"id": 6, "employee_name": "Bùi Hải Trọng", "username": "trong.bui", "role_id": 3},
            7: {"id": 7, "employee_name": "Lê Minh Quân", "username": "quan.le", "role_id": 3},
        }
        self.employees: Dict[int, Dict[str, Any]] = {
            1: {
                "id": 1,
                "user_id": 6,
                "employee_code": "EMP001",
                "full_name": "Bùi Hải Trọng",
                "department": "Developer",
                "position": "Nhân Viên FE",
                "salary": 20_000_000,
                "hire_date": "2025-08-12",
                "status": "Đang làm việc",
            },
            5: {
                "id": 5,
                "user_id": 7,
                "employee_code": "EMP005",
                "full_name": "Lê Minh Quân",
                "department": "Developer",
                "position": "Intern Mobile",
                "salary": 15_000_000,
                "hire_date": "2026-01-10",
                "status": "Thử việc",
            },
        }
        self.salary_profiles: Dict[int, Dict[str, Any]] = {
            1: {
                "id": 1,
                "employee_id": 1,
                "base_salary": 20_000_000,
                "allowance": 0,
                "dependents_count": 0,
                "has_insurance": 1,
            },
            5: {
                "id": 2,
                "employee_id": 5,
                "base_salary": 15_000_000,
                "allowance": 500_000,
                "dependents_count": 0,
                "has_insurance": 0,
            },
        }
        # Nhân viên 1 (user_id=6) đủ 26 công trong tháng 10/2026; nhân viên 5 (user_id=7) có 24 công
        all_oct_workdays = [
            f"2026-10-{d:02d}"
            for d in range(1, 32)
            if d not in (4, 11, 18, 25)  # loại Chủ nhật tháng 10/2026
        ]
        self.attendances: List[Dict[str, Any]] = []
        for d_str in all_oct_workdays[:26]:
            self.attendances.append(
                {"user_id": 6, "date": d_str, "check_in_time": "08:00:00", "status": "Đúng giờ"}
            )
        for d_str in all_oct_workdays[:24]:
            self.attendances.append(
                {"user_id": 7, "date": d_str, "check_in_time": "08:05:00", "status": "Đúng giờ"}
            )

        self.periods: Dict[int, Dict[str, Any]] = {}
        self.records: Dict[int, Dict[str, Any]] = {}
        self._next_period_id = 1
        self._next_record_id = 1


class FakeCursor:
    def __init__(self, store: InMemoryPayrollStore) -> None:
        self.store = store
        self._one: Optional[Dict[str, Any]] = None
        self._all: List[Dict[str, Any]] = []
        self.lastrowid: int = 0

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        return False

    def execute(self, sql: str, params: tuple = ()) -> None:
        q = " ".join(sql.split())
        self._one = None
        self._all = []

        if "SELECT * FROM `employees` WHERE `status` != 'Đã nghỉ việc'" in q:
            self._all = [
                dict(e) for e in sorted(self.store.employees.values(), key=lambda x: x["id"])
                if e["status"] != "Đã nghỉ việc"
            ]
        elif "SELECT * FROM `employees` WHERE `id` = %s" in q or "SELECT `id` FROM `employees` WHERE `id` = %s" in q:
            emp = self.store.employees.get(int(params[0]))
            self._one = dict(emp) if emp else None
        elif "SELECT `id` FROM `employees` WHERE `user_id` = %s" in q:
            uid = int(params[0])
            for e in self.store.employees.values():
                if e.get("user_id") == uid:
                    self._one = {"id": e["id"]}
                    break
        elif "SELECT * FROM `salary_profiles` WHERE `employee_id` = %s" in q:
            prof = self.store.salary_profiles.get(int(params[0]))
            self._one = dict(prof) if prof else None
        elif q.startswith("INSERT INTO `salary_profiles`"):
            if len(params) == 3:
                emp_id, base_s, has_ins = int(params[0]), int(params[1]), int(params[2])
                self.store.salary_profiles[emp_id] = {
                    "id": len(self.store.salary_profiles) + 1,
                    "employee_id": emp_id,
                    "base_salary": base_s,
                    "allowance": 0,
                    "dependents_count": 0,
                    "has_insurance": has_ins,
                }
            else:
                emp_id, base_s, allow, deps, has_ins = (
                    int(params[0]),
                    int(params[1]),
                    int(params[2]),
                    int(params[3]),
                    int(params[4]),
                )
                self.store.salary_profiles[emp_id] = {
                    "id": self.store.salary_profiles.get(emp_id, {}).get("id", len(self.store.salary_profiles) + 1),
                    "employee_id": emp_id,
                    "base_salary": base_s,
                    "allowance": allow,
                    "dependents_count": deps,
                    "has_insurance": has_ins,
                }
        elif q.startswith("UPDATE `employees` SET `salary` = %s WHERE `id` = %s"):
            sal, emp_id = int(params[0]), int(params[1])
            if emp_id in self.store.employees:
                self.store.employees[emp_id]["salary"] = sal
        elif "SELECT * FROM `payroll_periods` WHERE `month` = %s AND `year` = %s" in q:
            m, y = int(params[0]), int(params[1])
            for p in self.store.periods.values():
                if p["month"] == m and p["year"] == y:
                    self._one = dict(p)
                    break
        elif q.startswith("INSERT INTO `payroll_periods`"):
            m, y = int(params[0]), int(params[1])
            pid = self.store._next_period_id
            self.store._next_period_id += 1
            self.store.periods[pid] = {
                "id": pid,
                "month": m,
                "year": y,
                "status": "Nháp",
                "created_at": "2026-11-26 08:00:00",
                "updated_at": "2026-11-26 08:00:00",
            }
            self.lastrowid = pid
        elif "FROM `payroll_periods` p LEFT JOIN `payroll_records` r" in q:
            out = []
            for p in sorted(
                self.store.periods.values(),
                key=lambda x: (x["year"], x["month"]),
                reverse=True,
            ):
                recs = [r for r in self.store.records.values() if r["period_id"] == p["id"]]
                row = dict(p)
                row["employee_count"] = len(recs)
                row["total_net_pay"] = sum(r["net_pay"] for r in recs)
                out.append(row)
            self._all = out
        elif "SELECT * FROM `payroll_periods` WHERE `id` = %s" in q:
            p = self.store.periods.get(int(params[0]))
            self._one = dict(p) if p else None
        elif "SELECT `employee_id`, `bonus`, `deduction`, `note` FROM `payroll_records` WHERE `period_id` = %s" in q:
            pid = int(params[0])
            self._all = [
                {
                    "employee_id": r["employee_id"],
                    "bonus": r["bonus"],
                    "deduction": r["deduction"],
                    "note": r["note"],
                }
                for r in self.store.records.values()
                if r["period_id"] == pid
            ]
        elif "FROM `attendances` WHERE YEAR(`date`) = %s AND MONTH(`date`) = %s" in q:
            y, m = int(params[0]), int(params[1])
            prefix = f"{y:04d}-{m:02d}-"
            self._all = [dict(a) for a in self.store.attendances if a["date"].startswith(prefix)]
        elif q.startswith("INSERT INTO `payroll_records`"):
            (
                pid,
                emp_id,
                w_days,
                s_days,
                base_sal,
                base_pay,
                allowance,
                ot_hours,
                ot_pay,
                ot_exempt,
                ot_detail,
                bonus,
                reward_pay,
                reward_pay_nontaxable,
                reward_detail,
                kpi_pay,
                kpi_detail,
                deduction,
                gross,
                insurance,
                taxable_inc,
                tax,
                net_pay,
                note,
            ) = params
            existing_id = None
            for rid, r in self.store.records.items():
                if r["period_id"] == int(pid) and r["employee_id"] == int(emp_id):
                    existing_id = rid
                    break
            if existing_id is None:
                existing_id = self.store._next_record_id
                self.store._next_record_id += 1
            self.store.records[existing_id] = {
                "id": existing_id,
                "period_id": int(pid),
                "employee_id": int(emp_id),
                "work_days": int(w_days),
                "standard_days": int(s_days),
                "base_salary": int(base_sal),
                "kpi_pay": int(kpi_pay),
                "kpi_detail": kpi_detail,
                "base_pay": int(base_pay),
                "allowance": int(allowance),
                "ot_hours": float(ot_hours),
                "ot_pay": int(ot_pay),
                "ot_exempt": int(ot_exempt),
                "ot_detail": ot_detail,
                "bonus": int(bonus),
                "reward_pay": int(reward_pay),
                "reward_pay_nontaxable": int(reward_pay_nontaxable),
                "reward_detail": reward_detail,
                "deduction": int(deduction),
                "gross": int(gross),
                "insurance": int(insurance),
                "taxable_income": int(taxable_inc),
                "tax": int(tax),
                "net_pay": int(net_pay),
                "note": note,
            }
        elif "SELECT COUNT(*) AS cnt FROM `payroll_records` WHERE `period_id` = %s" in q:
            pid = int(params[0])
            cnt = sum(1 for r in self.store.records.values() if r["period_id"] == pid)
            self._one = {"cnt": cnt}
        elif "UPDATE `payroll_periods` SET `status` = 'Đã chốt' WHERE `id` = %s" in q:
            pid = int(params[0])
            if pid in self.store.periods:
                self.store.periods[pid]["status"] = "Đã chốt"
        elif "WHERE r.period_id = %s" in q:
            pid = int(params[0])
            self._all = [
                self._join_record(r)
                for r in self.store.records.values()
                if r["period_id"] == pid
            ]
        elif "FROM `payroll_records` r INNER JOIN `payroll_periods` p ON r.period_id = p.id WHERE r.id = %s" in q:
            rid = int(params[0])
            rec = self.store.records.get(rid)
            if rec:
                p = self.store.periods[rec["period_id"]]
                merged = dict(rec)
                merged["period_status"] = p["status"]
                merged["month"] = p["month"]
                merged["year"] = p["year"]
                self._one = merged
        elif q.startswith("UPDATE `payroll_records` SET `base_salary` = %s"):
            (
                base_sal,
                base_pay,
                allowance,
                bonus,
                deduction,
                gross,
                insurance,
                taxable_inc,
                tax,
                net_pay,
                note,
                rid,
            ) = params
            rec = self.store.records[int(rid)]
            rec.update(
                {
                    "base_salary": int(base_sal),
                    "base_pay": int(base_pay),
                    "allowance": int(allowance),
                    "bonus": int(bonus),
                    "deduction": int(deduction),
                    "gross": int(gross),
                    "insurance": int(insurance),
                    "taxable_income": int(taxable_inc),
                    "tax": int(tax),
                    "net_pay": int(net_pay),
                    "note": note,
                }
            )
        elif "WHERE r.id = %s" in q:
            rid = int(params[0])
            rec = self.store.records.get(rid)
            self._one = self._join_record(rec) if rec else None
        elif "WHERE r.employee_id = %s AND p.status = 'Đã chốt'" in q:
            emp_id = int(params[0])
            self._all = [
                self._join_record(r)
                for r in self.store.records.values()
                if r["employee_id"] == emp_id
                and self.store.periods[r["period_id"]]["status"] == "Đã chốt"
            ]

    def _join_record(self, rec: Dict[str, Any]) -> Dict[str, Any]:
        p = self.store.periods[rec["period_id"]]
        e = self.store.employees[rec["employee_id"]]
        sp = self.store.salary_profiles.get(rec["employee_id"], {})
        merged = dict(rec)
        merged.update(
            {
                "month": p["month"],
                "year": p["year"],
                "period_status": p["status"],
                "employee_code": e["employee_code"],
                "full_name": e["full_name"],
                "department": e["department"],
                "position": e["position"],
                "employee_status": e["status"],
                "profile_base_salary": sp.get("base_salary", 0),
                "dependents_count": sp.get("dependents_count", 0),
                "has_insurance": sp.get("has_insurance", 1),
            }
        )
        return merged

    def fetchone(self):
        return self._one

    def fetchall(self):
        return self._all


class FakeConnection:
    def __init__(self, store: InMemoryPayrollStore) -> None:
        self.store = store

    def cursor(self):
        return FakeCursor(self.store)

    def commit(self) -> None:
        pass

    def close(self) -> None:
        pass


def _make_jwt(user_id: int, username: str, employee_name: str, role_id: int, role_name: str) -> str:
    return jwt.encode(
        {
            "sub": str(user_id),
            "username": username,
            "employee_name": employee_name,
            "role_id": role_id,
            "role_name": role_name,
        },
        JWT_SECRET,
        algorithm=JWT_ALGORITHM,
    )


class _AsgiResponse:
    def __init__(self, status_code: int, body: bytes) -> None:
        self.status_code = status_code
        self._body = body

    def json(self) -> Any:
        return json.loads(self._body.decode("utf-8")) if self._body else None


class _InProcessAsgiClient:
    """Client gọi trực tiếp ASGI FastAPI trong tiến trình (không cần socket loopback)."""

    def __init__(self, app: FastAPI) -> None:
        self.app = app

    def request(
        self,
        method: str,
        url: str,
        *,
        headers: Optional[Dict[str, str]] = None,
        json: Any = None,
    ) -> _AsgiResponse:
        parsed = urlsplit(url)
        body_bytes = b""
        raw_headers = [(b"host", b"testserver")]
        if json is not None:
            import json as _json_mod
            body_bytes = _json_mod.dumps(json).encode("utf-8")
            raw_headers.append((b"content-type", b"application/json"))
        if headers:
            for k, v in headers.items():
                raw_headers.append((k.lower().encode("latin-1"), v.encode("utf-8")))

        scope = {
            "type": "http",
            "asgi": {"version": "3.0"},
            "http_version": "1.1",
            "method": method.upper(),
            "scheme": "http",
            "path": parsed.path,
            "raw_path": parsed.path.encode("utf-8"),
            "query_string": parsed.query.encode("utf-8"),
            "headers": raw_headers,
            "client": ("127.0.0.1", 50000),
            "server": ("testserver", 80),
        }

        sent_request = False
        status_code = 500
        chunks: List[bytes] = []

        async def receive():
            nonlocal sent_request
            if not sent_request:
                sent_request = True
                return {"type": "http.request", "body": body_bytes, "more_body": False}
            return {"type": "http.disconnect"}

        async def send(message: Dict[str, Any]):
            nonlocal status_code
            if message["type"] == "http.response.start":
                status_code = int(message["status"])
            elif message["type"] == "http.response.body":
                chunks.append(message.get("body", b""))

        coro = self.app(scope, receive, send)
        try:
            while True:
                coro.send(None)
        except StopIteration:
            pass

        return _AsgiResponse(status_code=status_code, body=b"".join(chunks))

    def get(self, url: str, **kwargs) -> _AsgiResponse:
        return self.request("GET", url, **kwargs)

    def post(self, url: str, **kwargs) -> _AsgiResponse:
        return self.request("POST", url, **kwargs)

    def put(self, url: str, **kwargs) -> _AsgiResponse:
        return self.request("PUT", url, **kwargs)


@pytest.fixture()
def payroll_client(monkeypatch):
    import anyio.to_thread

    async def _inline_run_sync(func, *args, **kwargs):
        return func(*args)

    monkeypatch.setattr(anyio.to_thread, "run_sync", _inline_run_sync)

    store = InMemoryPayrollStore()
    monkeypatch.setattr(payroll_module, "_require_db", lambda: FakeConnection(store))
    test_app = FastAPI()
    test_app.include_router(payroll_module.router)
    return _InProcessAsgiClient(test_app), store


def test_case_6a_missing_or_invalid_token_returns_401(payroll_client):
    """Mục 8.6: Gọi API không có token hoặc sai token -> trả 401."""
    client, _ = payroll_client

    endpoints = [
        ("GET", "/api/payroll/periods"),
        ("POST", "/api/payroll/periods"),
        ("POST", "/api/payroll/periods/1/calculate"),
        ("POST", "/api/payroll/periods/1/finalize"),
        ("GET", "/api/payroll/periods/1/records"),
        ("PUT", "/api/payroll/records/1"),
        ("GET", "/api/payroll/profiles/1"),
        ("PUT", "/api/payroll/profiles/1"),
        ("GET", "/api/payroll/me/payslips"),
    ]
    for method, url in endpoints:
        res_no_token = client.request(method, url, json={})
        assert res_no_token.status_code == 401, f"{method} {url} thiếu token phải trả 401"

        res_bad_token = client.request(
            method,
            url,
            headers={"Authorization": "Bearer invalid.jwt.token"},
            json={},
        )
        assert res_bad_token.status_code == 401, f"{method} {url} token sai phải trả 401"


def test_case_6b_and_6c_idempotent_calculate_and_finalize_immutability(payroll_client):
    """
    Mục 8.6:
    - Tính lương 2 lần liên tiếp cho cùng kỳ: không trùng bản ghi, kết quả giống nhau.
    - Chỉ Admin chốt được (HR bị 403).
    - Kỳ đã chốt: gọi tính lại hoặc sửa bị từ chối (400).
    - Đổi lương cơ bản sau khi chốt không làm thay đổi bảng lương kỳ đã chốt.
    """
    client, _ = payroll_client
    hr_headers = {
        "Authorization": f"Bearer {_make_jwt(3, 'hr.tuyendung', 'Robot Tuyển Dụng', 2, 'HR')}"
    }
    admin_headers = {
        "Authorization": f"Bearer {_make_jwt(1, 'admin', 'Amiya', 1, 'Admin')}"
    }

    # HR tạo kỳ lương tháng 10/2026
    create_res = client.post(
        "/api/payroll/periods",
        json={"month": 10, "year": 2026},
        headers=hr_headers,
    )
    assert create_res.status_code == 201
    period_id = create_res.json()["data"]["id"]

    # Lần tính lương thứ 1
    calc1 = client.post(f"/api/payroll/periods/{period_id}/calculate", headers=hr_headers)
    assert calc1.status_code == 200
    recs1 = client.get(f"/api/payroll/periods/{period_id}/records", headers=hr_headers).json()["data"]
    assert len(recs1) == 2

    # Lần tính lương thứ 2 liên tiếp
    calc2 = client.post(f"/api/payroll/periods/{period_id}/calculate", headers=hr_headers)
    assert calc2.status_code == 200
    recs2 = client.get(f"/api/payroll/periods/{period_id}/records", headers=hr_headers).json()["data"]
    assert len(recs2) == 2, "Không được sinh bản ghi trùng lặp khi tính lương 2 lần"
    assert recs1 == recs2, "Kết quả 2 lần tính lương liên tiếp phải giống hệt nhau"

    # Kiểm tra kết quả tính lương nhân viên #1 (20tr, 26/26 công, có BH) khớp Mục 8.1
    emp1_rec = next(r for r in recs2 if r["employee_id"] == 1)
    assert emp1_rec["net_pay"] == 17_780_000

    # HR không được phép chốt lương (403)
    hr_fin = client.post(f"/api/payroll/periods/{period_id}/finalize", headers=hr_headers)
    assert hr_fin.status_code == 403

    # Admin chốt lương thành công (200)
    adm_fin = client.post(f"/api/payroll/periods/{period_id}/finalize", headers=admin_headers)
    assert adm_fin.status_code == 200
    assert adm_fin.json()["status"] == "Đã chốt"

    # Gọi tính lại trên kỳ đã chốt -> bị từ chối (400)
    recalc_locked = client.post(f"/api/payroll/periods/{period_id}/calculate", headers=admin_headers)
    assert recalc_locked.status_code == 400

    # Gọi sửa bonus/deduction trên kỳ đã chốt -> bị từ chối (400)
    edit_locked = client.put(
        f"/api/payroll/records/{emp1_rec['id']}",
        json={"bonus": 2_000_000, "deduction": 0, "note": "Thử sửa sau khi chốt"},
        headers=admin_headers,
    )
    assert edit_locked.status_code == 400

    # Đổi lương cơ bản của nhân viên #1 từ 20tr lên 50tr sau khi kỳ 10/2026 đã chốt
    upd_prof = client.put(
        "/api/payroll/profiles/1",
        json={
            "base_salary": 50_000_000,
            "allowance": 1_000_000,
            "dependents_count": 2,
            "has_insurance": True,
        },
        headers=hr_headers,
    )
    assert upd_prof.status_code == 200

    # Số liệu trong kỳ 10/2026 đã chốt phải hoàn toàn bất biến
    locked_recs = client.get(
        f"/api/payroll/periods/{period_id}/records",
        headers=admin_headers,
    ).json()["data"]
    emp1_locked = next(r for r in locked_recs if r["employee_id"] == 1)
    assert emp1_locked["base_salary"] == 20_000_000
    assert emp1_locked["base_pay"] == 20_000_000
    assert emp1_locked["net_pay"] == 17_780_000


def test_case_6d_employee_a_cannot_view_employee_b_salary(payroll_client):
    """
    Mục 8.6: Nhân viên A không xem được lương của nhân viên B;
    nhân viên chỉ xem được phiếu lương các kỳ 'Đã chốt' của chính mình.
    """
    client, _ = payroll_client
    admin_headers = {
        "Authorization": f"Bearer {_make_jwt(1, 'admin', 'Amiya', 1, 'Admin')}"
    }
    emp_a_headers = {
        "Authorization": f"Bearer {_make_jwt(6, 'trong.bui', 'Bùi Hải Trọng', 3, 'Employee')}"
    }

    # Tạo kỳ 10/2026 (chốt) và kỳ 11/2026 (nháp)
    p_oct = client.post("/api/payroll/periods", json={"month": 10, "year": 2026}, headers=admin_headers).json()["data"]["id"]
    client.post(f"/api/payroll/periods/{p_oct}/calculate", headers=admin_headers)
    client.post(f"/api/payroll/periods/{p_oct}/finalize", headers=admin_headers)

    p_nov = client.post("/api/payroll/periods", json={"month": 11, "year": 2026}, headers=admin_headers).json()["data"]["id"]
    client.post(f"/api/payroll/periods/{p_nov}/calculate", headers=admin_headers)

    # Nhân viên A (employee_id=1) cố xem hồ sơ lương hoặc bảng lương của Nhân viên B (employee_id=5) -> 403
    assert client.get("/api/payroll/profiles/5", headers=emp_a_headers).status_code == 403
    assert client.get("/api/payroll/profiles", headers=emp_a_headers).status_code == 403
    assert client.get(f"/api/payroll/periods/{p_oct}/records", headers=emp_a_headers).status_code == 403

    # Nhân viên A gọi /me/payslips (kể cả cố tình truyền ?employee_id=5 trên query string)
    slips_res = client.get("/api/payroll/me/payslips?employee_id=5", headers=emp_a_headers)
    assert slips_res.status_code == 200
    slips = slips_res.json()["data"]

    # Chỉ nhận đúng 1 phiếu đã chốt tháng 10/2026 của chính employee_id = 1 (không lộ kỳ Nháp 11/2026 và không lộ employee_id = 5)
    assert len(slips) == 1
    assert slips[0]["employee_id"] == 1
    assert slips[0]["month"] == 10
    assert slips[0]["year"] == 2026
    assert slips[0]["period_status"] == "Đã chốt"
