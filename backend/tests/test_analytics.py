"""
Kiểm thử toàn diện module Analytics (/api/analytics/*):
- Phân quyền: không token -> 401, Nhân viên -> 403, Admin/HR -> 200.
- DB mất kết nối -> 503 (không fallback dữ liệu mẫu SEED_EMPLOYEES).
- Ngày không hợp lệ / date_from > date_to -> 422.
- Khớp 100% với GET /api/employees về tổng NV, theo trạng thái, theo phòng ban (cả khi có/không lọc phòng ban).
- Không đếm sysadmin hoặc tài khoản không có hồ sơ nhân viên (cả nhân sự lẫn chấm công).
- Tỷ lệ đi làm & chấm công theo ngày dùng đúng quy ước chung (loại Chủ nhật, ngày lễ, nghỉ phép đã duyệt).
- Bộ lọc department và date_from/date_to làm thay đổi số liệu chính xác.
- Nhân khẩu học không bịa tuổi 27 hay gán NULL vào nhóm 25-35 tuổi.
"""
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List

import anyio
import jwt
import pytest
from fastapi import FastAPI

from backend.routers import analytics as analytics_router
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


class _FakeAnalyticsCursor:
    def __init__(self, db: Dict[str, Any]):
        self.db = db
        self._rows: List[Dict[str, Any]] = []

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def execute(self, sql: str, params: Any = None):
        s = " ".join(sql.strip().split())
        low = s.lower()
        p = tuple(params) if isinstance(params, (list, tuple)) else ((params,) if params is not None else ())
        self._rows = []

        if "select count(*) as cnt from employees" in low:
            self._rows = [{"cnt": len(self.db["employees"])}]
            return

        if low.startswith(("show columns", "create table", "alter table")):
            self._rows = [{"Field": "ok"}]
            return

        # Distinct departments
        if "select distinct trim(department) as dept" in low:
            depts = sorted({
                str(e.get("department") or "").strip()
                for e in self.db["employees"]
                if str(e.get("department") or "").strip()
            })
            self._rows = [{"dept": d} for d in depts]
            return

        # Employees query (both analytics & GET /api/employees)
        if "from `employees`" in low or "from employees" in low:
            if "inner join `employees`" not in low and "inner join employees" not in low:
                rows = list(self.db["employees"])
                if "and department = %s" in low and p:
                    dept_filter = p[0]
                    rows = [e for e in rows if e.get("department") == dept_filter]
                self._rows = rows
                return

        # Holidays
        if "from `holidays`" in low:
            s_iso, e_iso = p[0], p[1]
            self._rows = [
                h for h in self.db["holidays"]
                if s_iso <= h["date"] <= e_iso
            ]
            return

        # Leave requests joined with employees
        if "from `leave_requests`" in low:
            e_iso, s_iso = p[0], p[1]
            dept_filter = p[2] if len(p) > 2 else None
            emp_by_uid = {e["user_id"]: e for e in self.db["employees"] if e.get("user_id") is not None}
            out = []
            for lr in self.db["leave_requests"]:
                if lr.get("status") != "Approved":
                    continue
                emp = emp_by_uid.get(lr.get("user_id"))
                if not emp:
                    continue
                if dept_filter and emp.get("department") != dept_filter:
                    continue
                if lr["start_date"] <= e_iso and lr["end_date"] >= s_iso:
                    out.append(lr)
            self._rows = out
            return

        # Attendances joined with employees
        if "from `attendances`" in low:
            s_iso, e_iso = p[0], p[1]
            dept_filter = p[2] if len(p) > 2 else None
            emp_by_uid = {e["user_id"]: e for e in self.db["employees"] if e.get("user_id") is not None}
            out = []
            for a in self.db["attendances"]:
                emp = emp_by_uid.get(a.get("user_id"))
                if not emp:
                    # Tài khoản không có hồ sơ nhân viên (như sysadmin) bị loại bởi INNER JOIN employees
                    continue
                if dept_filter and emp.get("department") != dept_filter:
                    continue
                if s_iso <= a["date"] <= e_iso:
                    out.append(a)
            out.sort(key=lambda r: r["date"])
            self._rows = out
            return

    def fetchall(self):
        return list(self._rows)

    def fetchone(self):
        return self._rows[0] if self._rows else None


class _FakeAnalyticsConn:
    def __init__(self, db: Dict[str, Any]):
        self.db = db

    def cursor(self):
        return _FakeAnalyticsCursor(self.db)

    def commit(self):
        pass

    def close(self):
        pass


def _build_sample_db() -> Dict[str, Any]:
    return {
        "employees": [
            {
                "id": 1, "user_id": 101, "employee_code": "NV01", "full_name": "Nguyễn Văn A",
                "department": "Developer", "position": "Backend", "gender": "Nam",
                "birth_date": "1996-05-10", "hire_date": "2026-10-05",
                "experience_years": 4, "status": "Đang làm việc",
            },
            {
                "id": 2, "user_id": 102, "employee_code": "NV02", "full_name": "Trần Thị B",
                "department": "Developer", "position": "Frontend", "gender": "Nữ",
                "birth_date": "2002-08-20", "hire_date": "2026-11-10",
                "experience_years": 1, "status": "Thử việc",
            },
            {
                "id": 3, "user_id": 103, "employee_code": "NV03", "full_name": "Lê Văn C",
                "department": "Nhân sự", "position": "HR", "gender": "Nam",
                "birth_date": None, "hire_date": "2026-11-20",
                "experience_years": None, "status": "Đã nghỉ việc",
            },
        ],
        # Ngày lễ: 2026-11-26 (Thứ 5)
        "holidays": [{"date": "2026-11-26"}],
        # Nghỉ phép đã duyệt: user 102 nghỉ ngày 2026-11-24
        "leave_requests": [
            {"user_id": 102, "start_date": "2026-11-24", "end_date": "2026-11-24", "status": "Approved"},
        ],
        "attendances": [
            # Thứ 2 2026-11-23
            {"user_id": 101, "date": "2026-11-23", "check_in_time": "08:05:00", "check_out_time": "17:05:00", "status": "Đúng giờ"},
            {"user_id": 102, "date": "2026-11-23", "check_in_time": "08:45:00", "check_out_time": "17:05:00", "status": "Đi muộn"},
            {"user_id": 103, "date": "2026-11-23", "check_in_time": None, "check_out_time": None, "status": "Vắng mặt"},
            # Tài khoản sysadmin (user_id=999, KHÔNG có trong employees) -> phải bị loại hoàn toàn!
            {"user_id": 999, "date": "2026-11-23", "check_in_time": None, "check_out_time": None, "status": "Vắng mặt"},
            # Thứ 3 2026-11-24: user 101 về sớm, user 102 nghỉ phép đã duyệt
            {"user_id": 101, "date": "2026-11-24", "check_in_time": "08:00:00", "check_out_time": "16:10:00", "status": "Về sớm"},
            {"user_id": 102, "date": "2026-11-24", "check_in_time": None, "check_out_time": None, "status": "Vắng mặt"},
            # Thứ 5 2026-11-26: NGÀY LỄ -> phải bị bỏ qua
            {"user_id": 101, "date": "2026-11-26", "check_in_time": None, "check_out_time": None, "status": "Vắng mặt"},
            # Chủ nhật 2026-11-29: WEEKLY_OFF_WEEKDAY -> phải bị bỏ qua
            {"user_id": 101, "date": "2026-11-29", "check_in_time": "--:--:--", "check_out_time": "--:--:--", "status": "--:--:--"},
        ],
    }


def _make_client(monkeypatch, db: Dict[str, Any] | None) -> _RbacAsgiClient:
    async def _inline_run_sync(func, *args, **kwargs):
        return func(*args)

    monkeypatch.setattr(anyio.to_thread, "run_sync", _inline_run_sync)

    app = FastAPI()
    app.include_router(analytics_router.router)
    app.include_router(emp_router.router)

    if db is None:
        monkeypatch.setattr(analytics_router, "get_db", lambda: None)
        monkeypatch.setattr(emp_router, "get_db", lambda: None)
    else:
        monkeypatch.setattr(analytics_router, "get_db", lambda: _FakeAnalyticsConn(db))
        monkeypatch.setattr(emp_router, "get_db", lambda: _FakeAnalyticsConn(db))
        monkeypatch.setattr(emp_router, "ensure_employees_table_and_seed", lambda conn: None)

    return _RbacAsgiClient(app)


def test_analytics_rbac_and_validation(monkeypatch):
    client = _make_client(monkeypatch, _build_sample_db())

    # Không token -> 401
    for path in (
        "/api/analytics/overview",
        "/api/analytics/kpi",
        "/api/analytics/departments",
        "/api/analytics/attendance-trend",
        "/api/analytics/demographics",
    ):
        assert client.get(path).status_code == 401

    # Nhân viên -> 403
    assert client.get("/api/analytics/overview", headers=EMP_HDR).status_code == 403
    assert client.get("/api/analytics/kpi", headers=EMP_HDR).status_code == 403

    # HR và Admin -> 200
    assert client.get("/api/analytics/overview", headers=HR_HDR).status_code == 200
    assert client.get("/api/analytics/overview", headers=ADMIN_HDR).status_code == 200

    # Ngày không hợp lệ -> 422
    assert client.get("/api/analytics/overview?date_from=2026-11-30&date_to=2026-11-01", headers=ADMIN_HDR).status_code == 422
    assert client.get("/api/analytics/overview?date_from=invalid-date", headers=ADMIN_HDR).status_code == 422


def test_analytics_db_unavailable_returns_503_no_mock_fallback(monkeypatch):
    client = _make_client(monkeypatch, None)
    res = client.get("/api/analytics/overview", headers=ADMIN_HDR)
    assert res.status_code == 503
    assert client.get("/api/analytics/kpi", headers=ADMIN_HDR).status_code == 503
    assert client.get("/api/analytics/departments", headers=ADMIN_HDR).status_code == 503


def test_analytics_matches_employees_and_excludes_sysadmin(monkeypatch):
    db = _build_sample_db()
    client = _make_client(monkeypatch, db)

    emp_res = client.get("/api/employees", headers=ADMIN_HDR)
    assert emp_res.status_code == 200
    emp_list = emp_res.json()["data"]

    ana_res = client.get(
        "/api/analytics/overview?date_from=2026-11-23&date_to=2026-11-30",
        headers=ADMIN_HDR,
    )
    assert ana_res.status_code == 200
    data = ana_res.json()["data"]

    # Tổng nhân sự khớp GET /api/employees (3 NV, không tính sysadmin)
    assert data["kpi"]["totalEmployees"] == len(emp_list) == 3
    assert data["kpi"]["totalActive"] == 1
    assert data["kpi"]["totalProbation"] == 1
    assert data["kpi"]["totalResigned"] == 1
    assert data["kpi"]["totalDepartments"] == 2

    # Tổng trạng thái == tổng nhân sự
    status_sum = sum(item["count"] for item in data["byStatus"])
    assert status_sum == len(emp_list)

    # Tổng phòng ban == tổng nhân sự
    dept_map = {item["name"]: item["count"] for item in data["byDepartment"]}
    assert dept_map == {"Developer": 2, "Nhân sự": 1}

    # Chấm công:
    # 2026-11-23: 101 Đúng giờ, 102 Đi muộn, 103 Vắng mặt (sysadmin 999 bị loại!)
    # 2026-11-24: 101 Về sớm, 102 Nghỉ phép đã duyệt
    # 2026-11-26: ngày lễ -> bị loại
    # 2026-11-29: Chủ nhật -> bị loại
    att_sum = data["attendanceSummary"]
    assert att_sum["onTime"] == 1
    assert att_sum["late"] == 1
    assert att_sum["earlyLeave"] == 1
    assert att_sum["absent"] == 1
    assert att_sum["leave"] == 1
    # Tỷ lệ đi làm = present(3) / (present(3) + absent(1)) = 75.0%
    assert data["kpi"]["attendanceRatePercent"] == 75.0
    assert [d["date"] for d in data["attendanceDaily"]] == ["2026-11-23", "2026-11-24"]

    # Không có số tăng trưởng giả
    assert "monthlyGrowthPercent" not in data["kpi"]
    assert "attendanceGrowthPercent" not in data["kpi"]


def test_analytics_filters_change_numbers_accurately(monkeypatch):
    db = _build_sample_db()
    client = _make_client(monkeypatch, db)

    # Lọc theo phòng Developer
    res_dev = client.get(
        "/api/analytics/overview?department=Developer&date_from=2026-11-23&date_to=2026-11-30",
        headers=ADMIN_HDR,
    )
    assert res_dev.status_code == 200
    d_dev = res_dev.json()["data"]

    emp_dev = client.get("/api/employees?department=Developer", headers=ADMIN_HDR).json()["data"]
    assert d_dev["kpi"]["totalEmployees"] == len(emp_dev) == 2
    assert d_dev["departmentMode"] == "position"
    # Trong Developer không có NV 103 (Vắng mặt) -> present=3, absent=0 -> 100.0%
    assert d_dev["kpi"]["attendanceRatePercent"] == 100.0
    assert d_dev["attendanceSummary"]["absent"] == 0

    # Lọc khoảng ngày chỉ ngày 2026-11-23 -> chỉ có 1 ngày trong daily
    res_1day = client.get(
        "/api/analytics/overview?date_from=2026-11-23&date_to=2026-11-23",
        headers=ADMIN_HDR,
    )
    assert res_1day.status_code == 200
    d_1day = res_1day.json()["data"]
    assert [d["date"] for d in d_1day["attendanceDaily"]] == ["2026-11-23"]
    assert d_1day["attendanceSummary"]["earlyLeave"] == 0
    # 2026-11-23: present=2 (101, 102), absent=1 (103) -> 66.7%
    assert d_1day["kpi"]["attendanceRatePercent"] == 66.7


def test_analytics_demographics_no_fake_age_or_null_lumping(monkeypatch):
    db = _build_sample_db()
    client = _make_client(monkeypatch, db)

    res = client.get("/api/analytics/overview", headers=ADMIN_HDR)
    assert res.status_code == 200
    demos = {g["key"]: {i["label"]: i["count"] for i in g["items"]} for g in res.json()["data"]["demographics"]}

    # NV03 có birth_date=None -> phải vào 'Chưa cập nhật', KHÔNG nhét vào '25 - 35 tuổi'
    assert demos["age"]["Chưa cập nhật"] == 1
    assert demos["experience"]["Chưa cập nhật"] == 1

    # Nếu tất cả đều thiếu birth_date và experience_years -> averageAge và averageExperienceYears là None (không bịa 27)
    db_null = {
        "employees": [
            {
                "id": 10, "user_id": 200, "employee_code": "NV10", "full_name": "Test Null",
                "department": "QA", "position": "Tester", "gender": "",
                "birth_date": None, "hire_date": None, "experience_years": None, "status": "Đang làm việc",
            }
        ],
        "holidays": [],
        "leave_requests": [],
        "attendances": [],
    }
    client_null = _make_client(monkeypatch, db_null)
    res_null = client_null.get("/api/analytics/overview", headers=ADMIN_HDR)
    assert res_null.status_code == 200
    kpi_null = res_null.json()["data"]["kpi"]
    assert kpi_null["averageAge"] is None
    assert kpi_null["averageExperienceYears"] is None
    assert kpi_null["attendanceRatePercent"] is None
