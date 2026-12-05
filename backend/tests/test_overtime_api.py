"""
Integration tests Giai đoạn 2 cho API /api/overtime & tích hợp /api/payroll (Mục 8.11, 8.12, 8.13):
- Validation tạo/sửa đơn tăng ca (giới hạn giờ ngày thường/CN/lễ, bước 0.5h, trùng ngày, quá khứ > 7 ngày, tháng đã chốt).
- Bảo mật JWT & RBAC (401 khi thiếu token, 403 khi nhân viên duyệt/quản lý lễ, cấm tự duyệt đơn của mình, cấm sửa/hủy đơn người khác hoặc đơn đã duyệt).
- Tháng đã chốt từ chối duyệt/từ chối/sửa/hủy đơn; tích hợp tính lương chạy 2 lần giống hệt nhau, không trùng bản ghi.
"""
from datetime import date
from decimal import Decimal
from typing import Any, Dict, List, Optional

import anyio.to_thread
import pytest
from fastapi import FastAPI

from backend.routers import overtime as overtime_module
from backend.routers import payroll as payroll_module
from backend.tests.test_payroll import (
    FakeConnection,
    FakeCursor,
    InMemoryPayrollStore,
    _InProcessAsgiClient,
    _make_jwt,
)


class OvertimeStore(InMemoryPayrollStore):
    def __init__(self) -> None:
        super().__init__()
        # Thêm nhân viên HR (id=13, user_id=3) để test HR gửi đơn -> HR không tự duyệt được, Admin duyệt được
        self.employees[13] = {
            "id": 13,
            "user_id": 3,
            "employee_code": "HR001",
            "full_name": "Robot Tuyển Dụng",
            "department": "HR",
            "position": "HR",
            "salary": 15_000_000,
            "hire_date": "2022-01-01",
            "status": "Đang làm việc",
        }
        self.salary_profiles[13] = {
            "id": 3,
            "employee_id": 13,
            "base_salary": 15_000_000,
            "allowance": 0,
            "dependents_count": 0,
            "has_insurance": 1,
        }
        self.holidays: Dict[int, Dict[str, Any]] = {}
        self.overtime_requests: Dict[int, Dict[str, Any]] = {}
        self._next_holiday_id = 1
        self._next_ot_id = 1

        # Thêm chấm công tăng ca tháng 11/2026 cho emp 1 (user_id=6): ngày 2026-11-24 (Thứ 3) làm 08:00 - 21:00 (OT thực tế 3.5h)
        self.attendances.append(
            {
                "user_id": 6,
                "date": "2026-11-24",
                "check_in_time": "08:00:00",
                "check_out_time": "21:00:00",
                "status": "Đúng giờ",
            }
        )


class OvertimeCursor(FakeCursor):
    def __init__(self, store: OvertimeStore) -> None:
        super().__init__(store)
        self.store: OvertimeStore = store

    def execute(self, sql: str, params: tuple = ()) -> None:
        q = " ".join(sql.split())
        self._one = None
        self._all = []

        # Holidays
        if "SELECT `date` FROM `holidays` WHERE YEAR(`date`) = %s AND MONTH(`date`) = %s" in q:
            y, m = int(params[0]), int(params[1])
            prefix = f"{y:04d}-{m:02d}-"
            self._all = [{"date": h["date"]} for h in self.store.holidays.values() if h["date"].startswith(prefix)]
            return
        if q == "SELECT `date` FROM `holidays`":
            self._all = [{"date": h["date"]} for h in self.store.holidays.values()]
            return
        if "SELECT `id`, `date`, `name` FROM `holidays`" in q:
            rows = list(self.store.holidays.values())
            if "WHERE YEAR(`date`) = %s" in q:
                prefix = f"{int(params[0]):04d}-"
                rows = [h for h in rows if h["date"].startswith(prefix)]
            self._all = sorted(rows, key=lambda x: x["date"])
            return
        if "SELECT `id` FROM `holidays` WHERE `date` = %s" in q:
            for h in self.store.holidays.values():
                if h["date"] == params[0]:
                    self._one = {"id": h["id"]}
                    break
            return
        if "SELECT `id` FROM `holidays` WHERE `id` = %s" in q:
            h = self.store.holidays.get(int(params[0]))
            self._one = {"id": h["id"]} if h else None
            return
        if q.startswith("INSERT INTO `holidays`"):
            hid = self.store._next_holiday_id
            self.store._next_holiday_id += 1
            self.store.holidays[hid] = {"id": hid, "date": params[0], "name": params[1]}
            self.lastrowid = hid
            return
        if q.startswith("DELETE FROM `holidays` WHERE `id` = %s"):
            self.store.holidays.pop(int(params[0]), None)
            return

        # Payroll period finalized check
        if "SELECT `status` FROM `payroll_periods` WHERE `month` = %s AND `year` = %s" in q:
            m, y = int(params[0]), int(params[1])
            for p in self.store.periods.values():
                if p["month"] == m and p["year"] == y:
                    self._one = {"status": p["status"]}
                    break
            return

        # Attendance single day or user lookup
        if "FROM `attendances` WHERE `user_id` = %s AND `date` = %s" in q:
            uid, d_str = int(params[0]), str(params[1])[:10]
            for a in self.store.attendances:
                if a["user_id"] == uid and a["date"] == d_str:
                    self._one = dict(a)
                    break
            return
        if "FROM `attendances` WHERE `user_id` = %s" in q and "AND" not in q:
            uid = int(params[0])
            self._all = [dict(a) for a in self.store.attendances if a["user_id"] == uid]
            return

        # Overtime requests
        if "SELECT `id` FROM `overtime_requests` WHERE `employee_id` = %s AND `work_date` = %s" in q:
            emp_id, wd = int(params[0]), str(params[1])[:10]
            excl = int(params[2]) if len(params) >= 3 else None
            for r in self.store.overtime_requests.values():
                if (
                    r["employee_id"] == emp_id
                    and r["work_date"] == wd
                    and r["status"] in ("Pending", "Approved")
                    and (excl is None or r["id"] != excl)
                ):
                    self._one = {"id": r["id"]}
                    break
            return
        if q.startswith("INSERT INTO `overtime_requests`"):
            emp_id, wd, req_h, ot_type, reason = params
            oid = self.store._next_ot_id
            self.store._next_ot_id += 1
            self.store.overtime_requests[oid] = {
                "id": oid,
                "employee_id": int(emp_id),
                "work_date": str(wd)[:10],
                "requested_hours": Decimal(str(req_h)),
                "approved_hours": None,
                "ot_type": ot_type,
                "reason": reason,
                "status": "Pending",
                "reviewed_by": None,
                "reviewed_at": None,
                "review_note": None,
                "created_at": "2026-11-26 09:00:00",
            }
            self.lastrowid = oid
            return
        if q == "SELECT * FROM `overtime_requests` WHERE `id` = %s":
            r = self.store.overtime_requests.get(int(params[0]))
            self._one = dict(r) if r else None
            return
        if q.startswith("UPDATE `overtime_requests` SET `work_date` = %s"):
            wd, req_h, ot_type, reason, oid = params
            r = self.store.overtime_requests[int(oid)]
            r["work_date"] = str(wd)[:10]
            r["requested_hours"] = Decimal(str(req_h))
            r["ot_type"] = ot_type
            r["reason"] = reason
            return
        if q == "UPDATE `overtime_requests` SET `status` = 'Cancelled' WHERE `id` = %s":
            self.store.overtime_requests[int(params[0])]["status"] = "Cancelled"
            return
        if "UPDATE `overtime_requests` SET `status` = 'Approved'" in q:
            app_h, rev_by, note, oid = params
            r = self.store.overtime_requests[int(oid)]
            r["status"] = "Approved"
            r["approved_hours"] = Decimal(str(app_h))
            r["reviewed_by"] = int(rev_by)
            r["reviewed_at"] = "2026-11-26 09:30:00"
            r["review_note"] = note
            return
        if "UPDATE `overtime_requests` SET `status` = 'Rejected'" in q:
            rev_by, note, oid = params
            r = self.store.overtime_requests[int(oid)]
            r["status"] = "Rejected"
            r["approved_hours"] = None
            r["reviewed_by"] = int(rev_by)
            r["reviewed_at"] = "2026-11-26 09:35:00"
            r["review_note"] = note
            return
        if "SELECT COALESCE(SUM(COALESCE(`approved_hours`, `requested_hours`)), 0) AS total_h FROM `overtime_requests`" in q:
            emp_id, y, m = int(params[0]), int(params[1]), int(params[2])
            prefix = f"{y:04d}-{m:02d}-"
            total = sum(
                (
                    Decimal(str(r["approved_hours"] if r["approved_hours"] is not None else r["requested_hours"]))
                    for r in self.store.overtime_requests.values()
                    if r["employee_id"] == emp_id and r["status"] == "Approved" and r["work_date"].startswith(prefix)
                ),
                Decimal("0"),
            )
            self._one = {"total_h": total}
            return
        if "SELECT COUNT(*) AS cnt FROM `overtime_requests` WHERE `status` = 'Pending'" in q:
            y, m = int(params[0]), int(params[1])
            prefix = f"{y:04d}-{m:02d}-"
            cnt = sum(
                1
                for r in self.store.overtime_requests.values()
                if r["status"] == "Pending" and r["work_date"].startswith(prefix)
            )
            self._one = {"cnt": cnt}
            return
        if "FROM `overtime_requests` WHERE YEAR(`work_date`) = %s AND MONTH(`work_date`) = %s" in q:
            y, m = int(params[0]), int(params[1])
            prefix = f"{y:04d}-{m:02d}-"
            self._all = [
                dict(r) for r in self.store.overtime_requests.values() if r["work_date"].startswith(prefix)
            ]
            return
        if "FROM `overtime_requests` r INNER JOIN `employees` e ON r.employee_id = e.id" in q:
            rows = []
            idx = 0
            f_emp = None
            f_status = None
            f_year = None
            f_month = None
            f_dept = None
            if "WHERE r.employee_id = %s" in q:
                f_emp = int(params[idx]); idx += 1
            if "AND r.status = %s" in q:
                f_status = params[idx]; idx += 1
            if "AND YEAR(r.work_date) = %s" in q:
                f_year = int(params[idx]); idx += 1
            if "AND MONTH(r.work_date) = %s" in q:
                f_month = int(params[idx]); idx += 1
            if "AND e.department = %s" in q:
                f_dept = params[idx]; idx += 1
            if "AND r.employee_id = %s" in q:
                f_emp = int(params[idx]); idx += 1

            for r in self.store.overtime_requests.values():
                e = self.store.employees[r["employee_id"]]
                if f_emp is not None and r["employee_id"] != f_emp:
                    continue
                if f_status is not None and r["status"] != f_status:
                    continue
                if f_year is not None and not r["work_date"].startswith(f"{f_year:04d}-"):
                    continue
                if f_month is not None and int(r["work_date"][5:7]) != f_month:
                    continue
                if f_dept is not None and e["department"] != f_dept:
                    continue
                merged = dict(r)
                merged.update(
                    {
                        "employee_code": e["employee_code"],
                        "full_name": e["full_name"],
                        "department": e["department"],
                        "user_id": e["user_id"],
                        "reviewer_name": self.store.users.get(r["reviewed_by"], {}).get("employee_name", ""),
                    }
                )
                rows.append(merged)
            self._all = sorted(rows, key=lambda x: (x["work_date"], x["id"]), reverse=True)
            return

        super().execute(sql, params)


class OvertimeConnection(FakeConnection):
    def __init__(self, store: OvertimeStore) -> None:
        super().__init__(store)
        self.store: OvertimeStore = store

    def cursor(self):
        return OvertimeCursor(self.store)


@pytest.fixture()
def ot_client(monkeypatch):
    async def _inline_run_sync(func, *args, **kwargs):
        return func(*args)

    monkeypatch.setattr(anyio.to_thread, "run_sync", _inline_run_sync)
    monkeypatch.setattr(overtime_module, "_today", lambda: date(2026, 11, 26))

    store = OvertimeStore()
    monkeypatch.setattr(payroll_module, "_require_db", lambda: OvertimeConnection(store))
    monkeypatch.setattr(overtime_module, "_require_db", lambda: OvertimeConnection(store))

    app = FastAPI()
    app.include_router(payroll_module.router)
    app.include_router(overtime_module.router)
    return _InProcessAsgiClient(app), store


def _headers(user_id: int, username: str, name: str, role_id: int, role_name: str) -> Dict[str, str]:
    return {"Authorization": f"Bearer {_make_jwt(user_id, username, name, role_id, role_name)}"}


def test_case_11_create_request_validation_rules(ot_client):
    """Mục 8.11: ngày thường > 4h, không phải bội 0.5, trùng ngày, quá khứ > 7 ngày, tháng đã chốt -> bị từ chối."""
    client, _ = ot_client
    emp_a = _headers(6, "trong.bui", "Bùi Hải Trọng", 3, "Employee")
    admin = _headers(1, "admin", "Amiya", 1, "Admin")

    # Ngày thường > 4h -> 400
    assert client.post(
        "/api/overtime/requests",
        json={"work_date": "2026-11-26", "requested_hours": 4.5, "reason": "Test"},
        headers=emp_a,
    ).status_code == 400

    # Không phải bội 0.5 -> 400
    assert client.post(
        "/api/overtime/requests",
        json={"work_date": "2026-11-26", "requested_hours": 1.2, "reason": "Test"},
        headers=emp_a,
    ).status_code == 400

    # Quá khứ quá 7 ngày (today = 2026-11-26 -> min = 2026-11-19; 2026-11-18 bị từ chối) -> 400
    assert client.post(
        "/api/overtime/requests",
        json={"work_date": "2026-11-18", "requested_hours": 2.0, "reason": "Quá hạn"},
        headers=emp_a,
    ).status_code == 400

    # Tạo hợp lệ ngày 2026-11-24 -> 201
    ok = client.post(
        "/api/overtime/requests",
        json={"work_date": "2026-11-24", "requested_hours": 3.0, "reason": "Deploy"},
        headers=emp_a,
    )
    assert ok.status_code == 201
    req_id = ok.json()["data"]["id"]

    # Trùng ngày đang Pending -> 400
    assert client.post(
        "/api/overtime/requests",
        json={"work_date": "2026-11-24", "requested_hours": 2.0, "reason": "Trùng"},
        headers=emp_a,
    ).status_code == 400

    # Hủy đơn xong thì được tạo lại cùng ngày -> 201
    assert client.post(f"/api/overtime/requests/{req_id}/cancel", headers=emp_a).status_code == 200
    assert client.post(
        "/api/overtime/requests",
        json={"work_date": "2026-11-24", "requested_hours": 2.5, "reason": "Tạo lại"},
        headers=emp_a,
    ).status_code == 201

    # Chốt lương tháng 11/2026 -> tạo đơn mới trong tháng 11 bị từ chối (400)
    pid = client.post("/api/payroll/periods", json={"month": 11, "year": 2026}, headers=admin).json()["data"]["id"]
    client.post(f"/api/payroll/periods/{pid}/calculate", headers=admin)
    client.post(f"/api/payroll/periods/{pid}/finalize", headers=admin)

    assert client.post(
        "/api/overtime/requests",
        json={"work_date": "2026-11-27", "requested_hours": 2.0, "reason": "Tháng đã chốt"},
        headers=emp_a,
    ).status_code == 400


def test_case_12_security_rbac_and_ownership(ot_client):
    """Mục 8.12: 401 thiếu token, 403 nhân viên duyệt, cấm tự duyệt, cấm sửa/hủy đơn người khác hoặc đơn đã duyệt."""
    client, _ = ot_client
    emp_a = _headers(6, "trong.bui", "Bùi Hải Trọng", 3, "Employee")
    emp_b = _headers(7, "quan.le", "Lê Minh Quân", 3, "Employee")
    hr = _headers(3, "hr.tuyendung", "Robot Tuyển Dụng", 2, "HR")
    admin = _headers(1, "admin", "Amiya", 1, "Admin")

    # Gọi API không token -> 401
    assert client.get("/api/overtime/requests/mine").status_code == 401
    assert client.get("/api/overtime/requests").status_code == 401
    assert client.post("/api/overtime/requests", json={"work_date": "2026-11-26", "requested_hours": 2}).status_code == 401

    # Emp A tạo đơn
    r_a = client.post(
        "/api/overtime/requests",
        json={"work_date": "2026-11-24", "requested_hours": 3.0, "reason": "Fix bug"},
        headers=emp_a,
    ).json()["data"]["id"]

    # Emp B không sửa/hủy được đơn của Emp A (403) và không duyệt được (403)
    assert client.put(
        f"/api/overtime/requests/{r_a}",
        json={"work_date": "2026-11-24", "requested_hours": 2.0, "reason": "Sửa hộ"},
        headers=emp_b,
    ).status_code == 403
    assert client.post(f"/api/overtime/requests/{r_a}/cancel", headers=emp_b).status_code == 403
    assert client.post(f"/api/overtime/requests/{r_a}/approve", json={}, headers=emp_b).status_code == 403
    assert client.get("/api/overtime/requests", headers=emp_b).status_code == 403

    # HR tạo đơn -> HR không được tự duyệt đơn của chính mình (403), Admin duyệt được (200)
    r_hr = client.post(
        "/api/overtime/requests",
        json={"work_date": "2026-11-25", "requested_hours": 2.0, "reason": "Tuyển dụng"},
        headers=hr,
    ).json()["data"]["id"]
    assert client.post(f"/api/overtime/requests/{r_hr}/approve", json={}, headers=hr).status_code == 403
    assert client.post(f"/api/overtime/requests/{r_hr}/approve", json={"approved_hours": 1.5}, headers=admin).status_code == 200

    # HR duyệt đơn của Emp A: không được tăng quá requested_hours (400), giảm giờ thì được (200)
    assert client.post(f"/api/overtime/requests/{r_a}/approve", json={"approved_hours": 4.0}, headers=hr).status_code == 400
    assert client.post(f"/api/overtime/requests/{r_a}/approve", json={"approved_hours": 2.5}, headers=hr).status_code == 200

    # Đơn đã duyệt thì Emp A không sửa/hủy được (400)
    assert client.put(
        f"/api/overtime/requests/{r_a}",
        json={"work_date": "2026-11-24", "requested_hours": 2.0, "reason": "Đổi ý"},
        headers=emp_a,
    ).status_code == 400
    assert client.post(f"/api/overtime/requests/{r_a}/cancel", headers=emp_a).status_code == 400

    # Từ chối thiếu lý do -> 400
    assert client.post(f"/api/overtime/requests/{r_a}/reject", json={"review_note": "   "}, headers=hr).status_code == 400


def test_case_13_finalized_month_lock_and_payroll_ot_integration(ot_client):
    """Mục 8.13: Tích hợp OT vào tính lương, chạy 2 lần không trùng, tháng chốt chặn duyệt/từ chối/sửa."""
    client, _ = ot_client
    emp_a = _headers(6, "trong.bui", "Bùi Hải Trọng", 3, "Employee")
    hr = _headers(3, "hr.tuyendung", "Robot Tuyển Dụng", 2, "HR")
    admin = _headers(1, "admin", "Amiya", 1, "Admin")

    # Admin tạo ngày lễ 2026-11-20 (Thứ 6); HR không tạo được (403)
    assert client.post("/api/overtime/holidays", json={"date": "2026-11-20", "name": "Ngày lễ mẫu"}, headers=hr).status_code == 403
    assert client.post("/api/overtime/holidays", json={"date": "2026-11-20", "name": "Ngày lễ mẫu"}, headers=admin).status_code == 201

    # Emp A gửi 2 đơn tháng 11: ngày 24 (được duyệt 3h, chấm công 08:00-21:00 -> thực tế 3.5h -> tính tiền 3.0h) & ngày 26 (để Pending)
    r_app = client.post(
        "/api/overtime/requests",
        json={"work_date": "2026-11-24", "requested_hours": 3.0, "reason": "Release"},
        headers=emp_a,
    ).json()["data"]["id"]
    r_pend = client.post(
        "/api/overtime/requests",
        json={"work_date": "2026-11-26", "requested_hours": 2.0, "reason": "Chờ duyệt"},
        headers=emp_a,
    ).json()["data"]["id"]
    assert client.post(f"/api/overtime/requests/{r_app}/approve", json={}, headers=hr).status_code == 200

    # HR xem danh sách đơn thấy kèm giờ check-in/out và actual_hours = 3.5
    list_res = client.get("/api/overtime/requests?month=11&year=2026", headers=hr).json()["data"]
    item_24 = next(x for x in list_res if x["id"] == r_app)
    assert item_24["check_in_time"] == "08:00:00"
    assert item_24["check_out_time"] == "21:00:00"
    assert item_24["actual_hours"] == 3.5
    assert item_24["monthly_approved_hours"] == 3.0

    # Tạo kỳ lương 11/2026 và tính lương 2 lần liên tiếp
    pid = client.post("/api/payroll/periods", json={"month": 11, "year": 2026}, headers=hr).json()["data"]["id"]
    c1 = client.post(f"/api/payroll/periods/{pid}/calculate", headers=hr).json()
    assert c1["pending_overtime_count"] == 1
    assert "Còn 1 đơn tăng ca chưa duyệt" in c1["period_warnings"]
    recs1 = client.get(f"/api/payroll/periods/{pid}/records", headers=hr).json()["data"]

    client.post(f"/api/payroll/periods/{pid}/calculate", headers=hr)
    recs2 = client.get(f"/api/payroll/periods/{pid}/records", headers=hr).json()["data"]
    assert recs1 == recs2

    # Kiểm tra dòng lương của Emp A: 1 công thường (24/11) + 1 công nghỉ lễ có lương (20/11) = 2 công; ot_hours = 3.0; ot_pay > 0
    emp_a_rec = next(r for r in recs2 if r["employee_id"] == 1)
    assert emp_a_rec["work_days"] == 2
    assert emp_a_rec["ot_hours"] == 3.0
    assert emp_a_rec["ot_pay"] == 432_692  # round(20_000_000 * 3 * 1.5 / 208)
    assert len(emp_a_rec["ot_detail"]) == 1

    # Admin chốt lương tháng 11/2026 -> mọi thao tác duyệt/từ chối/sửa/hủy đơn tháng 11 đều bị chặn (400)
    assert client.post(f"/api/payroll/periods/{pid}/finalize", headers=admin).status_code == 200
    assert client.post(f"/api/overtime/requests/{r_pend}/approve", json={}, headers=admin).status_code == 400
    assert client.post(f"/api/overtime/requests/{r_pend}/reject", json={"review_note": "Trễ"}, headers=admin).status_code == 400
    assert client.post(f"/api/overtime/requests/{r_app}/reject", json={"review_note": "Hủy duyệt"}, headers=admin).status_code == 400
    assert client.put(
        f"/api/overtime/requests/{r_pend}",
        json={"work_date": "2026-11-26", "requested_hours": 1.0, "reason": "Sửa"},
        headers=emp_a,
    ).status_code == 400
    assert client.post(f"/api/overtime/requests/{r_pend}/cancel", headers=emp_a).status_code == 400
