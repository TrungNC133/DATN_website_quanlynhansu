"""
Integration tests Giai đoạn 2 cho API /api/rewards & tích hợp /api/payroll (Mục 7.6 & 7.7):
- Thiếu token trả 401; Nhân viên gọi API HR/Admin trả 403; Nhân viên A không xem được bản ghi của Nhân viên B.
- HR tạo -> Pending; Admin tạo -> tự động Approved; HR không duyệt được (403); cấm tự tạo / tự duyệt.
- Kỷ luật có amount > 0 bị chặn; tháng đã chốt lương cấm tạo/duyệt/sửa/hủy thưởng tiền.
- Tích hợp tính lương: tạo thưởng -> duyệt -> calculate cộng đúng reward_pay & reward_pay_nontaxable, cảnh báo Pending, PUT /records/{id} bảo toàn thưởng.
"""
from typing import Any, Dict, List

import anyio.to_thread
import pytest
from fastapi import FastAPI

from backend.routers import payroll as payroll_module
from backend.routers import rewards as rewards_module
from backend.tests.test_overtime_api import OvertimeConnection, OvertimeCursor, OvertimeStore
from backend.tests.test_payroll import _InProcessAsgiClient, _make_jwt


class RewardsStore(OvertimeStore):
    def __init__(self) -> None:
        super().__init__()
        self.employees[19] = {
            "id": 19,
            "user_id": 1,
            "employee_code": "CEO01",
            "full_name": "Amiya",
            "department": "CEO",
            "position": "CEO",
            "salary": 60_000_000,
            "hire_date": "2018-01-01",
            "status": "Đang làm việc",
        }
        self.salary_profiles[19] = {
            "id": 4,
            "employee_id": 19,
            "base_salary": 60_000_000,
            "allowance": 0,
            "dependents_count": 0,
            "has_insurance": 1,
        }
        self.rewards: Dict[int, Dict[str, Any]] = {}
        self._next_rw_id = 1


class RewardsCursor(OvertimeCursor):
    def __init__(self, store: RewardsStore) -> None:
        super().__init__(store)
        self.store: RewardsStore = store

    def execute(self, sql: str, params: tuple = ()) -> None:
        q = " ".join(sql.split())
        self._one = None
        self._all = []

        if q.startswith("INSERT INTO `reward_discipline_records`"):
            (
                emp_id,
                rec_type,
                form,
                title,
                reason,
                dec_no,
                rec_date,
                eff_m,
                eff_y,
                amount,
                is_tax,
                st,
                created_by,
                reviewed_by,
                reviewed_at,
            ) = params
            rid = self.store._next_rw_id
            self.store._next_rw_id += 1
            self.store.rewards[rid] = {
                "id": rid,
                "employee_id": int(emp_id),
                "record_type": rec_type,
                "form": form,
                "title": title,
                "reason": reason,
                "decision_no": dec_no,
                "record_date": str(rec_date)[:10],
                "effective_month": int(eff_m) if eff_m is not None else None,
                "effective_year": int(eff_y) if eff_y is not None else None,
                "amount": int(amount),
                "is_taxable": int(is_tax),
                "status": st,
                "created_by": int(created_by) if created_by is not None else None,
                "reviewed_by": int(reviewed_by) if reviewed_by is not None else None,
                "reviewed_at": reviewed_at,
                "review_note": None,
                "created_at": "2026-11-26 12:00:00",
            }
            self.lastrowid = rid
            return

        if q == "SELECT * FROM `reward_discipline_records` WHERE `id` = %s":
            r = self.store.rewards.get(int(params[0]))
            self._one = dict(r) if r else None
            return

        if q.startswith("UPDATE `reward_discipline_records` SET `record_type` = %s"):
            (rec_type, form, title, reason, dec_no, rec_date, eff_m, eff_y, amount, is_tax, rid) = params
            r = self.store.rewards[int(rid)]
            r.update(
                {
                    "record_type": rec_type,
                    "form": form,
                    "title": title,
                    "reason": reason,
                    "decision_no": dec_no,
                    "record_date": str(rec_date)[:10],
                    "effective_month": int(eff_m) if eff_m is not None else None,
                    "effective_year": int(eff_y) if eff_y is not None else None,
                    "amount": int(amount),
                    "is_taxable": int(is_tax),
                }
            )
            return

        if "UPDATE `reward_discipline_records` SET `status` = " in q:
            new_st = "Approved" if "'Approved'" in q else ("Rejected" if "'Rejected'" in q else "Cancelled")
            rev_by, note, rid = params
            r = self.store.rewards[int(rid)]
            r["status"] = new_st
            r["reviewed_by"] = int(rev_by)
            r["reviewed_at"] = "2026-11-26 12:10:00"
            r["review_note"] = note
            return

        if "SELECT COUNT(*) AS cnt FROM `reward_discipline_records`" in q:
            rec_type, form, y, m = params
            cnt = sum(
                1
                for r in self.store.rewards.values()
                if r["record_type"] == rec_type
                and r["form"] == form
                and r["status"] == "Pending"
                and r["effective_year"] == int(y)
                and r["effective_month"] == int(m)
            )
            self._one = {"cnt": cnt}
            return

        if "FROM `reward_discipline_records` WHERE `record_type` = %s AND `form` = %s" in q:
            rec_type, form, y, m = params
            self._all = [
                dict(r)
                for r in self.store.rewards.values()
                if r["record_type"] == rec_type
                and r["form"] == form
                and r["effective_year"] == int(y)
                and r["effective_month"] == int(m)
            ]
            return

        if "FROM `reward_discipline_records` r INNER JOIN `employees` e ON r.employee_id = e.id" in q:
            rows: List[Dict[str, Any]] = []
            if "WHERE r.employee_id = %s AND r.status = 'Approved'" in q:
                emp_id = int(params[0])
                for r in self.store.rewards.values():
                    if r["employee_id"] == emp_id and r["status"] == "Approved":
                        rows.append(self._join_rw(r))
            else:
                for r in self.store.rewards.values():
                    rows.append(self._join_rw(r))
            self._all = sorted(rows, key=lambda x: (x["record_date"], x["id"]), reverse=True)
            return

        super().execute(sql, params)

    def _join_rw(self, r: Dict[str, Any]) -> Dict[str, Any]:
        e = self.store.employees[r["employee_id"]]
        merged = dict(r)
        merged.update(
            {
                "employee_code": e["employee_code"],
                "full_name": e["full_name"],
                "department": e["department"],
                "creator_name": self.store.users.get(r["created_by"], {}).get("employee_name", ""),
                "reviewer_name": self.store.users.get(r["reviewed_by"], {}).get("employee_name", ""),
            }
        )
        return merged


class RewardsConnection(OvertimeConnection):
    def __init__(self, store: RewardsStore) -> None:
        super().__init__(store)
        self.store: RewardsStore = store

    def cursor(self):
        return RewardsCursor(self.store)


@pytest.fixture()
def rw_client(monkeypatch):
    async def _inline_run_sync(func, *args, **kwargs):
        return func(*args)

    monkeypatch.setattr(anyio.to_thread, "run_sync", _inline_run_sync)
    store = RewardsStore()
    monkeypatch.setattr(payroll_module, "_require_db", lambda: RewardsConnection(store))
    monkeypatch.setattr(rewards_module, "_require_db", lambda: RewardsConnection(store))

    app = FastAPI()
    app.include_router(payroll_module.router)
    app.include_router(rewards_module.router)
    return _InProcessAsgiClient(app), store


def _hdr(uid: int, un: str, name: str, rid: int, rname: str) -> Dict[str, str]:
    return {"Authorization": f"Bearer {_make_jwt(uid, un, name, rid, rname)}"}


def test_rewards_auth_rbac_and_isolation(rw_client):
    """Mục 7.7: 401 thiếu token; nhân viên gọi API HR/Admin -> 403; nhân viên A chỉ thấy bản ghi Approved của chính mình."""
    client, _ = rw_client
    emp_a = _hdr(6, "trong.bui", "Bùi Hải Trọng", 3, "Employee")
    hr = _hdr(3, "hr.tuyendung", "Robot Tuyển Dụng", 2, "HR")
    admin = _hdr(1, "admin", "Amiya", 1, "Admin")

    # 401 không token
    assert client.get("/api/rewards/mine").status_code == 401
    assert client.get("/api/rewards").status_code == 401
    assert client.post("/api/rewards", json={}).status_code == 401

    # Nhân viên gọi API HR/Admin -> 403
    assert client.get("/api/rewards", headers=emp_a).status_code == 403
    assert client.post(
        "/api/rewards",
        json={"employee_id": 5, "record_type": "Khen thưởng", "form": "Giấy khen", "title": "Test", "record_date": "2026-11-20"},
        headers=emp_a,
    ).status_code == 403

    # Admin tạo thưởng cho Emp A (tự Approved) & Emp B (tự Approved); HR tạo Pending cho Emp A
    r1 = client.post(
        "/api/rewards",
        json={"employee_id": 1, "record_type": "Khen thưởng", "form": "Giấy khen", "title": "Nhân viên xuất sắc", "record_date": "2026-11-20"},
        headers=admin,
    )
    assert r1.status_code == 201 and r1.json()["data"]["status"] == "Approved"

    r_b = client.post(
        "/api/rewards",
        json={"employee_id": 5, "record_type": "Kỷ luật", "form": "Khiển trách", "title": "Đi muộn", "record_date": "2026-11-20"},
        headers=admin,
    )
    assert r_b.status_code == 201

    r_pend = client.post(
        "/api/rewards",
        json={"employee_id": 1, "record_type": "Khen thưởng", "form": "Thưởng tiền", "title": "Chờ duyệt", "record_date": "2026-11-20", "effective_month": 11, "effective_year": 2026, "amount": 500_000},
        headers=hr,
    )
    assert r_pend.status_code == 201 and r_pend.json()["data"]["status"] == "Pending"

    # Emp A gọi /mine -> chỉ thấy đúng 1 bản ghi Approved của Emp A (không thấy Pending, không thấy Emp B)
    mine = client.get("/api/rewards/mine", headers=emp_a).json()["data"]
    assert len(mine) == 1
    assert mine[0]["employee_id"] == 1
    assert mine[0]["status"] == "Approved"


def test_rewards_rules_finalized_lock_and_payroll_integration(rw_client):
    """Mục 7.6 & tích hợp tính lương: tạo thưởng -> duyệt -> calculate cộng đúng, bảo toàn khi sửa bonus, tháng chốt chặn thao tác."""
    client, _ = rw_client
    hr = _hdr(3, "hr.tuyendung", "Robot Tuyển Dụng", 2, "HR")
    admin = _hdr(1, "admin", "Amiya", 1, "Admin")

    # Kỷ luật có tiền -> 400
    assert client.post(
        "/api/rewards",
        json={"employee_id": 1, "record_type": "Kỷ luật", "form": "Khiển trách", "title": "Phạt tiền", "record_date": "2026-10-20", "amount": 200_000},
        headers=hr,
    ).status_code == 400

    # Tự tạo cho chính mình -> 400
    assert client.post(
        "/api/rewards",
        json={"employee_id": 13, "record_type": "Khen thưởng", "form": "Giấy khen", "title": "Tự thưởng", "record_date": "2026-10-20"},
        headers=hr,
    ).status_code == 400

    # HR tạo 3 khoản thưởng tháng 10/2026 cho Emp 1 (lương 20tr, 26/26 công): 2tr chịu thuế, 1tr miễn thuế, và 1 khoản Pending
    rw_tax = client.post(
        "/api/rewards",
        json={"employee_id": 1, "record_type": "Khen thưởng", "form": "Thưởng tiền", "title": "Thưởng dự án", "record_date": "2026-10-20", "effective_month": 10, "effective_year": 2026, "amount": 2_000_000, "is_taxable": True},
        headers=hr,
    ).json()["data"]["id"]
    rw_nontax = client.post(
        "/api/rewards",
        json={"employee_id": 1, "record_type": "Khen thưởng", "form": "Thưởng tiền", "title": "Thưởng sáng kiến", "record_date": "2026-10-21", "effective_month": 10, "effective_year": 2026, "amount": 1_000_000, "is_taxable": False},
        headers=hr,
    ).json()["data"]["id"]
    rw_pend = client.post(
        "/api/rewards",
        json={"employee_id": 1, "record_type": "Khen thưởng", "form": "Thưởng tiền", "title": "Thưởng chờ duyệt", "record_date": "2026-10-22", "effective_month": 10, "effective_year": 2026, "amount": 500_000, "is_taxable": True},
        headers=hr,
    ).json()["data"]["id"]

    # HR không được duyệt (403); Admin duyệt 2 khoản đầu (200)
    assert client.post(f"/api/rewards/{rw_tax}/approve", json={}, headers=hr).status_code == 403
    assert client.post(f"/api/rewards/{rw_tax}/approve", json={}, headers=admin).status_code == 200
    assert client.post(f"/api/rewards/{rw_nontax}/approve", json={}, headers=admin).status_code == 200

    # Tính lương tháng 10/2026 -> cộng đúng 2tr chịu thuế + 1tr miễn thuế, cảnh báo 1 khen thưởng chưa duyệt
    pid = client.post("/api/payroll/periods", json={"month": 10, "year": 2026}, headers=admin).json()["data"]["id"]
    calc = client.post(f"/api/payroll/periods/{pid}/calculate", headers=admin).json()
    assert calc["pending_rewards_count"] == 1
    assert "Còn 1 khen thưởng chưa duyệt" in calc["period_warnings"]

    recs = client.get(f"/api/payroll/periods/{pid}/records", headers=admin).json()["data"]
    emp1 = next(r for r in recs if r["employee_id"] == 1)
    assert emp1["reward_pay"] == 2_000_000
    assert emp1["reward_pay_nontaxable"] == 1_000_000
    assert emp1["gross"] == 23_000_000
    assert emp1["taxable_income"] == 4_400_000  # 23tr - 1tr(nontax) - 2.1tr(BH) - 15.5tr
    assert emp1["net_pay"] == 20_680_000       # 23tr - 2.1tr - 220k
    assert len(emp1["reward_detail"]) == 2

    # Sửa bonus nhập tay trên dòng lương -> phải bảo toàn reward_pay và reward_pay_nontaxable
    upd = client.put(
        f"/api/payroll/records/{emp1['id']}",
        json={"bonus": 500_000, "deduction": 0, "note": "Thưởng tay thêm"},
        headers=hr,
    ).json()["data"]
    assert upd["bonus"] == 500_000
    assert upd["reward_pay"] == 2_000_000
    assert upd["reward_pay_nontaxable"] == 1_000_000
    assert upd["gross"] == 23_500_000

    # Chốt lương tháng 10/2026 -> tạo/duyệt/sửa/hủy thưởng tiền tháng 10 đều bị từ chối (400)
    assert client.post(f"/api/payroll/periods/{pid}/finalize", headers=admin).status_code == 200
    assert client.post(
        "/api/rewards",
        json={"employee_id": 1, "record_type": "Khen thưởng", "form": "Thưởng tiền", "title": "Sau chốt", "record_date": "2026-10-25", "effective_month": 10, "effective_year": 2026, "amount": 500_000},
        headers=admin,
    ).status_code == 400
    assert client.post(f"/api/rewards/{rw_pend}/approve", json={}, headers=admin).status_code == 400
    assert client.put(
        f"/api/rewards/{rw_pend}",
        json={"record_type": "Khen thưởng", "form": "Thưởng tiền", "title": "Sửa sau chốt", "record_date": "2026-10-22", "effective_month": 10, "effective_year": 2026, "amount": 600_000},
        headers=hr,
    ).status_code == 400
    assert client.post(f"/api/rewards/{rw_tax}/cancel", json={"review_note": "Hủy sau chốt"}, headers=admin).status_code == 400
