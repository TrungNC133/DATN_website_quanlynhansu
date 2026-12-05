"""
Test tích hợp toàn luồng nhân sự (End-to-End HR Flow Audit — dùng FakeDB, KHÔNG đụng DB thật):
1. Tuyển 1 ứng viên thành nhân viên (PATCH /api/candidates/{id}/status?new_status=Đã tuyển dụng).
2. 10 ngày chấm công trong tháng 04/2026 (8 đúng giờ, 1 đi muộn, 1 vắng mặt),
   1 đơn nghỉ phép có lương Approved (1 ngày khác),
   1 đơn tăng ca ngày thường Approved (2.0 giờ, có chấm công 08:00-19:30),
   1 khen thưởng tiền 2,000,000 Approved áp dụng tháng 04/2026.
3. Tính lương tháng 04/2026 và đối chiếu từng dòng với số tự tính tay.
4. Chốt lương tháng 04/2026.
5. Kiểm tra khóa tháng đã chốt lương qua mọi đường ghi dữ liệu (mục 2b).
"""
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List
from urllib.parse import quote

import anyio
import jwt
import pytest
from fastapi import FastAPI

from backend.config import payroll_config
from backend.routers import attendances as att_router
from backend.routers import candidates as cand_router
from backend.routers import demo_seed as demo_router
from backend.routers import leaves as leaves_router
from backend.routers import overtime as ot_router
from backend.routers import payroll as payroll_router
from backend.routers import rewards as rewards_router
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


class _E2ECursor:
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

        if low.startswith(("show columns", "create table", "alter table")) or "information_schema.columns" in low:
            self._rows = [{"Field": "ok", "cnt": 1}]
            return

        # --- candidates ---
        if "from candidates where id = %s" in low or "from `candidates` where `id` = %s" in low:
            cid = int(p[0])
            self._rows = [dict(c) for c in self.db["candidates"] if c["id"] == cid]
            return
        if low.startswith("update candidates set status = 'đã tuyển dụng'") or low.startswith("update `candidates` set `status` = 'đã tuyển dụng'"):
            emp_id, cid = int(p[0]), int(p[1])
            for c in self.db["candidates"]:
                if c["id"] == cid:
                    c["status"] = "Đã tuyển dụng"
                    c["employee_id"] = emp_id
            return

        # --- roles ---
        if "from `roles`" in low or "from roles" in low:
            self._rows = [{"id": 3, "role_name": "Employee"}]
            return

        # --- users ---
        if "from `users` where `username`" in low or "from users where username" in low:
            uname = str(p[0])
            self._rows = [dict(u) for u in self.db["users"] if u["username"] == uname]
            return
        if "from `users` where `id` = %s" in low:
            uid = int(p[0])
            self._rows = [dict(u) for u in self.db["users"] if u["id"] == uid]
            return
        if low.startswith("insert into `users`") or low.startswith("insert into users"):
            uid = self.db["next_id"]["users"]
            self.db["next_id"]["users"] += 1
            self.db["users"].append(
                {
                    "id": uid,
                    "employee_name": str(p[0]),
                    "department": str(p[1]),
                    "username": str(p[2]),
                    "password_hash": str(p[3]),
                    "role_id": int(p[4]),
                }
            )
            self.lastrowid = uid
            return

        # --- employees ---
        if "from `employees` where `status` != 'đã nghỉ việc'" in low:
            self._rows = [dict(e) for e in self.db["employees"] if e["status"] != "Đã nghỉ việc"]
            return
        if "from `employees` where `id` = %s" in low or "from employees where id = %s" in low:
            eid = int(p[0])
            self._rows = [dict(e) for e in self.db["employees"] if e["id"] == eid]
            return
        if "from `employees` where `user_id` = %s" in low:
            uid = int(p[0])
            self._rows = [dict(e) for e in self.db["employees"] if e.get("user_id") == uid]
            return
        if "from `employees` where `employee_code`" in low or "from employees where employee_code" in low:
            code = str(p[0])
            self._rows = [dict(e) for e in self.db["employees"] if e.get("employee_code") == code]
            return
        if low.startswith("insert into `employees`") or low.startswith("insert into employees"):
            eid = self.db["next_id"]["employees"]
            self.db["next_id"]["employees"] += 1
            self.db["employees"].append(
                {
                    "id": eid,
                    "user_id": int(p[0]),
                    "employee_code": str(p[1]),
                    "full_name": str(p[2]),
                    "personal_email": p[3],
                    "company_email": p[4],
                    "phone": p[5],
                    "address": p[6],
                    "department": p[7],
                    "position": p[8],
                    "birth_date": p[9],
                    "hire_date": str(p[10])[:10] if p[10] else "2026-04-01",
                    "skills": p[11],
                    "experience_years": p[12],
                    "salary": float(p[13] or 0),
                    "work_schedule": "Thứ 2-6: 8:00-17:00",
                    "status": "Thử việc",
                }
            )
            self.lastrowid = eid
            return
        if low.startswith("update `employees` set `salary`"):
            sal, eid = int(p[0]), int(p[1])
            for e in self.db["employees"]:
                if e["id"] == eid:
                    e["salary"] = sal
            return

        # --- contracts ---
        if low.startswith("insert into `contracts`") or low.startswith("insert into contracts"):
            cid = self.db["next_id"]["contracts"]
            self.db["next_id"]["contracts"] += 1
            self.lastrowid = cid
            return

        # --- salary_profiles ---
        if "from `salary_profiles` where `employee_id` = %s" in low:
            eid = int(p[0])
            self._rows = [dict(sp) for sp in self.db["salary_profiles"] if sp["employee_id"] == eid]
            return
        if low.startswith("insert into `salary_profiles`"):
            eid = int(p[0])
            if len(p) == 6:
                _, base_sal, allow, kpi_base, dep, ins = p
            elif len(p) == 5:
                _, base_sal, allow, dep, ins = p
                kpi_base = 0
            else:
                base_sal = int(p[1]) if len(p) > 1 else 0
                allow, kpi_base, dep = 0, 0, 0
                ins = int(p[2]) if len(p) > 2 else 0
            existing = next((sp for sp in self.db["salary_profiles"] if sp["employee_id"] == eid), None)
            row = {
                "employee_id": eid,
                "base_salary": int(base_sal),
                "allowance": int(allow),
                "kpi_bonus_base": int(kpi_base),
                "dependents_count": int(dep),
                "has_insurance": int(ins),
            }
            if existing:
                existing.update(row)
            else:
                self.db["salary_profiles"].append(row)
            return

        # --- payroll_periods ---
        if "from `payroll_periods` where `month` = %s and `year` = %s" in low:
            m, y = int(p[0]), int(p[1])
            self._rows = [dict(pp) for pp in self.db["payroll_periods"] if pp["month"] == m and pp["year"] == y]
            return
        if "from `payroll_periods` where `year` = %s and `month` = %s" in low:
            y, m = int(p[0]), int(p[1])
            self._rows = [dict(pp) for pp in self.db["payroll_periods"] if pp["month"] == m and pp["year"] == y]
            return
        if "from `payroll_periods` where `id` = %s" in low:
            pid = int(p[0])
            self._rows = [dict(pp) for pp in self.db["payroll_periods"] if pp["id"] == pid]
            return
        if "from `payroll_periods` where `status` = 'đã chốt'" in low:
            self._rows = [dict(pp) for pp in self.db["payroll_periods"] if pp["status"] == "Đã chốt"]
            return
        if low.startswith("insert into `payroll_periods`"):
            m, y = int(p[0]), int(p[1])
            pid = self.db["next_id"]["payroll_periods"]
            self.db["next_id"]["payroll_periods"] += 1
            self.db["payroll_periods"].append({"id": pid, "month": m, "year": y, "status": "Nháp"})
            self.lastrowid = pid
            return
        if low.startswith("update `payroll_periods` set `status` = 'đã chốt'"):
            pid = int(p[0])
            for pp in self.db["payroll_periods"]:
                if pp["id"] == pid:
                    pp["status"] = "Đã chốt"
            return

        # --- attendances ---
        if low.startswith("delete from `attendances` where `id` = %s"):
            aid = int(p[0])
            self.db["attendances"] = [a for a in self.db["attendances"] if a["id"] != aid]
            return
        if low.startswith("insert into `attendances`"):
            aid = self.db["next_id"]["attendances"]
            self.db["next_id"]["attendances"] += 1
            if len(p) == 5:
                uid, d_str, ci, co, st = p
            else:
                uid, d_str, ci, st = p
                co = None
            self.db["attendances"].append(
                {
                    "id": aid,
                    "user_id": int(uid),
                    "date": str(d_str)[:10],
                    "check_in_time": ci,
                    "check_out_time": co,
                    "status": st,
                    "updated_at": "2026-04-30 10:00:00",
                }
            )
            self.lastrowid = aid
            return
        if low.startswith("update `attendances` set"):
            aid = int(p[-1])
            for a in self.db["attendances"]:
                if a["id"] == aid:
                    a["status"] = p[-2] if len(p) >= 2 else a["status"]
            return
        if "from `attendances`" in low:
            if "where `id` = %s" in low or "where a.id = %s" in low:
                aid = int(p[0])
                self._rows = [dict(a) for a in self.db["attendances"] if a["id"] == aid]
            elif "where `user_id` = %s and `date` = %s" in low:
                uid, d_str = int(p[0]), str(p[1])[:10]
                self._rows = [dict(a) for a in self.db["attendances"] if a["user_id"] == uid and a["date"] == d_str]
            elif "where year(`date`) = %s and month(`date`) = %s" in low:
                y, m = int(p[0]), int(p[1])
                self._rows = [dict(a) for a in self.db["attendances"] if a["date"].startswith(f"{y:04d}-{m:02d}-")]
            else:
                self._rows = [dict(a) for a in self.db["attendances"]]
            return

        # --- holidays ---
        if "from `holidays`" in low:
            self._rows = []
            return

        # --- leave_requests & leave_types ---
        if "from `leave_requests` lr inner join `leave_types`" in low:
            self._rows = [
                {"user_id": lr["user_id"], "start_date": lr["start_date"], "end_date": lr["end_date"]}
                for lr in self.db["leave_requests"]
                if lr["status"] == "Approved" and lr.get("is_paid", True)
            ]
            return
        if "from `leave_requests`" in low:
            self._rows = []
            return

        # --- overtime_requests ---
        if "from `overtime_requests`" in low:
            if "count(*) as cnt" in low:
                self._rows = [{"cnt": sum(1 for o in self.db["overtime_requests"] if o["status"] == "Pending")}]
            else:
                self._rows = [dict(o) for o in self.db["overtime_requests"]]
            return

        # --- reward_discipline_records ---
        if "from `reward_discipline_records`" in low:
            if "count(*) as cnt" in low:
                self._rows = [{"cnt": sum(1 for r in self.db["rewards"] if r["status"] == "Pending")}]
            else:
                self._rows = [dict(r) for r in self.db["rewards"]]
            return

        # --- performance_forms / performance_periods ---
        if "from `performance_forms`" in low or "from `performance_periods`" in low:
            if "count(*) as cnt" in low:
                self._rows = [{"cnt": 0}]
            else:
                self._rows = []
            return

        # --- demo_seed ---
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

        # --- payroll_records ---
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
                "id": existing["id"] if existing else self.db["next_id"]["payroll_records"],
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
                self.db["next_id"]["payroll_records"] += 1
                self.db["payroll_records"].append(rec)
            return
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
                merged = dict(r)
                merged["month"] = pp["month"]
                merged["year"] = pp["year"]
                merged["period_status"] = pp["status"]
                if emp:
                    merged["employee_code"] = emp["employee_code"]
                    merged["full_name"] = emp["full_name"]
                    merged["department"] = emp["department"]
                    merged["position"] = emp["position"]
                    merged["employee_status"] = emp["status"]
                if sp:
                    merged["profile_base_salary"] = sp["base_salary"]
                    merged["dependents_count"] = sp["dependents_count"]
                    merged["has_insurance"] = sp["has_insurance"]
                out.append(merged)
            self._rows = out
            return

    def fetchone(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return list(self._rows)


class _E2EConn:
    def __init__(self, db: Dict[str, Any]):
        self.db = db

    def cursor(self):
        return _E2ECursor(self.db)

    def autocommit(self, _flag: bool):
        pass

    def commit(self):
        pass

    def rollback(self):
        pass

    def close(self):
        pass


@pytest.fixture
def e2e_env(monkeypatch):
    async def _inline_run_sync(func, *args, **kwargs):
        return func(*args)

    db: Dict[str, Any] = {
        "next_id": {
            "users": 10,
            "employees": 100,
            "contracts": 1,
            "payroll_periods": 1,
            "payroll_records": 1,
            "attendances": 1,
        },
        "candidates": [
            {
                "id": 1,
                "full_name": "Nguyễn Văn Test",
                "email": "test.nv@gmail.com",
                "phone": "0909123456",
                "address": "TP.HCM",
                "applied_position": "Backend Dev",
                "department": "Kỹ thuật",
                "birth_date": "1998-05-01",
                "skills": '["python"]',
                "experience_years": 3,
                "status": "Chờ phê duyệt",
                "employee_id": None,
            }
        ],
        "users": [
            {"id": 1, "username": "admin", "employee_name": "Admin", "department": "Ban GD", "role_id": 1},
        ],
        "employees": [],
        "salary_profiles": [],
        "attendances": [],
        "leave_requests": [],
        "overtime_requests": [],
        "rewards": [],
        "payroll_periods": [],
        "payroll_records": [],
        "demo_batches": [],
        "demo_rows": [],
    }

    monkeypatch.setattr(anyio.to_thread, "run_sync", _inline_run_sync)
    monkeypatch.setattr(payroll_config, "DEMO_TOOLS_ENABLED", True)
    monkeypatch.setattr(payroll_router, "_SCHEMA_INITIALIZED", True)
    monkeypatch.setattr(att_router, "ensure_attendances_seed", lambda _c: None)
    monkeypatch.setattr(cand_router, "_ensure_hire_schema", lambda _c: None)
    monkeypatch.setattr(leaves_router, "_LEAVE_SCHEMA_CHECKED", True)

    for mod in (cand_router, att_router, leaves_router, ot_router, rewards_router, payroll_router, demo_router):
        if hasattr(mod, "get_db"):
            monkeypatch.setattr(mod, "get_db", lambda: _E2EConn(db))
    for mod in (leaves_router, ot_router, rewards_router, payroll_router):
        if hasattr(mod, "notify"):
            monkeypatch.setattr(mod, "notify", lambda *a, **kw: 0)

    # Cố định _today() của overtime = 2026-04-20 để test đơn OT ngày 2026-04-15 không bị lỗi >7 ngày quá khứ
    monkeypatch.setattr(ot_router, "_today", lambda: date(2026, 4, 20))

    mini_app = FastAPI()
    for r in (
        cand_router.router,
        att_router.router,
        leaves_router.router,
        ot_router.router,
        rewards_router.router,
        payroll_router.router,
        demo_router.router,
    ):
        mini_app.include_router(r)
    return db, _RbacAsgiClient(mini_app)


def test_end_to_end_hire_attendance_leave_ot_reward_payroll_and_finalized_locks(e2e_env):
    db, client = e2e_env

    # 1. Tuyển 1 ứng viên thành nhân viên (lương 26,000,000 -> 1,000,000/công)
    r_hire = client.patch(
        f"/api/candidates/1/status?new_status={quote('Đã tuyển dụng')}",
        json={"start_date": "2026-04-01", "probation_salary": 26_000_000},
        headers=ADMIN_HDR,
    )
    assert r_hire.status_code == 200, r_hire.json()
    hire_data = r_hire.json()
    emp_id = hire_data["employee_id"]
    hired_emp = next(e for e in db["employees"] if e["id"] == emp_id)
    user_id = hired_emp["user_id"]
    assert emp_id is not None and user_id is not None

    # Cập nhật hồ sơ lương: 26,000,000, phụ cấp 0, 0 NPT, có bảo hiểm
    r_prof = client.put(
        f"/api/payroll/profiles/{emp_id}",
        json={"base_salary": 26_000_000, "allowance": 0, "kpi_bonus_base": 0, "dependents_count": 0, "has_insurance": True},
        headers=ADMIN_HDR,
    )
    assert r_prof.status_code == 200

    # 2. Chèn 10 ngày chấm công tháng 04/2026 (T2-T7, không CN):
    # - 8 ngày đúng giờ (01, 02, 03, 04, 06, 07, 08, 09/04) — riêng ngày 09/04 ở lại tới 19:30 để tăng ca 2h
    # - 1 ngày đi muộn (10/04: vào 09:15)
    # - 1 ngày vắng mặt (11/04: NULL/NULL)
    att_days = [
        ("2026-04-01", "08:00:00", "17:30:00", "Đúng giờ"),
        ("2026-04-02", "08:05:00", "17:35:00", "Đúng giờ"),
        ("2026-04-03", "07:55:00", "17:30:00", "Đúng giờ"),
        ("2026-04-04", "08:00:00", "17:30:00", "Đúng giờ"),
        ("2026-04-06", "08:00:00", "17:30:00", "Đúng giờ"),
        ("2026-04-07", "08:00:00", "17:30:00", "Đúng giờ"),
        ("2026-04-08", "08:00:00", "17:30:00", "Đúng giờ"),
        ("2026-04-09", "08:00:00", "19:30:00", "Đúng giờ"),  # làm 10h -> 2.0h OT
        ("2026-04-10", "09:15:00", "18:45:00", "Đi muộn"),
        ("2026-04-11", None, None, "Vắng mặt"),
    ]
    for d_str, ci, co, st in att_days:
        aid = db["next_id"]["attendances"]
        db["next_id"]["attendances"] += 1
        db["attendances"].append(
            {"id": aid, "user_id": user_id, "date": d_str, "check_in_time": ci, "check_out_time": co, "status": st, "updated_at": "2026-04-30 10:00:00"}
        )

    # Ghi nhận 1 lô demo_seed gắn dòng id=1 để kiểm tra undo sau khi chốt lương
    db["demo_batches"].append({"id": 1, "created_by": 1, "created_at": "2026-04-30 10:00:00", "date_from": "2026-04-01", "date_to": "2026-04-11", "modules": "attendance", "status": "Đã tạo", "summary": "{}"})
    db["demo_rows"].append({"id": 1, "batch_id": 1, "table_name": "attendances", "row_id": 1, "row_snapshot": "08:00:00|17:30:00|Đúng giờ"})

    # 3. 1 đơn nghỉ phép có lương Approved (ngày 13/04 - Thứ 2 -> +1 công)
    db["leave_requests"].append(
        {"id": 1, "user_id": user_id, "start_date": "2026-04-13", "end_date": "2026-04-13", "status": "Approved", "is_paid": True}
    )

    # 4. 1 đơn tăng ca ngày thường Approved (2.0 giờ ngày 09/04)
    db["overtime_requests"].append(
        {"id": 1, "employee_id": emp_id, "work_date": "2026-04-09", "requested_hours": "2.0", "approved_hours": "2.0", "ot_type": "Ngày thường", "status": "Approved"}
    )

    # 5. 1 khen thưởng tiền 2,000,000 chịu thuế Approved tháng 04/2026
    db["rewards"].append(
        {
            "id": 1,
            "employee_id": emp_id,
            "record_type": "Khen thưởng",
            "form": "Thưởng tiền",
            "title": "Thưởng hoàn thành sprint",
            "record_date": "2026-04-15",
            "effective_month": 4,
            "effective_year": 2026,
            "amount": 2_000_000,
            "is_taxable": 1,
            "status": "Approved",
        }
    )

    # 6. Tạo kỳ lương & tính lương tháng 04/2026
    r_p = client.post("/api/payroll/periods", json={"month": 4, "year": 2026}, headers=ADMIN_HDR)
    assert r_p.status_code == 201
    period_id = r_p.json()["data"]["id"]

    r_calc = client.post(f"/api/payroll/periods/{period_id}/calculate", headers=ADMIN_HDR)
    assert r_calc.status_code == 200

    r_recs = client.get(f"/api/payroll/periods/{period_id}/records", headers=ADMIN_HDR)
    assert r_recs.status_code == 200
    rec = r_recs.json()["data"][0]

    # Đối chiếu số tự tính tay:
    # - Công: 8 đúng giờ + 1 đi muộn + 1 nghỉ phép có lương = 10/26 công => base_pay = 10,000,000
    # - OT 2h ngày thường (x1.5): 26,000,000 * 2 * 1.5 / (26 * 8) = 375,000; ot_exempt = 125,000
    # - Khen thưởng tiền: 2,000,000
    # - Gross = 10,000,000 + 375,000 + 2,000,000 = 12,375,000
    # - Bảo hiểm (10.5% * 26,000,000) = 2,730,000
    # - TNTT = max(0, 12,375,000 - 125,000 - 2,730,000 - 15,500,000) = 0 => tax = 0
    # - Thực nhận = 12,375,000 - 2,730,000 = 9,645,000
    assert rec["work_days"] == 10
    assert rec["base_pay"] == 10_000_000
    assert rec["ot_pay"] == 375_000
    assert rec["ot_exempt"] == 125_000
    assert rec["reward_pay"] == 2_000_000
    assert rec["gross"] == 12_375_000
    assert rec["insurance"] == 2_730_000
    assert rec["taxable_income"] == 0
    assert rec["tax"] == 0
    assert rec["net_pay"] == 9_645_000

    # 7. Chốt kỳ lương tháng 04/2026
    r_fin = client.post(f"/api/payroll/periods/{period_id}/finalize", headers=ADMIN_HDR)
    assert r_fin.status_code == 200

    # 8. Thử thay đổi dữ liệu tháng 04/2026 sau khi chốt qua MỌI đường ở mục 2b
    emp_hdr = _hdr(user_id, 3, "Employee", "test.nv")

    # Các đường ĐÃ bị chặn:
    assert client.post(f"/api/payroll/periods/{period_id}/calculate", headers=ADMIN_HDR).status_code in (400, 409)
    assert client.put(f"/api/payroll/records/{rec['id']}", json={"bonus": 100_000, "deduction": 0}, headers=ADMIN_HDR).status_code in (400, 409)
    assert client.post("/api/leaves/requests", json={"leave_type_id": 1, "start_date": "2026-04-16", "end_date": "2026-04-16", "reason": "Test"}, headers=emp_hdr).status_code in (400, 409)
    assert client.post("/api/overtime/requests", json={"work_date": "2026-04-16", "requested_hours": 2.0, "reason": "Test"}, headers=emp_hdr).status_code in (400, 409)
    assert client.post("/api/rewards", json={"employee_id": emp_id, "record_type": "Khen thưởng", "form": "Thưởng tiền", "title": "T", "record_date": "2026-04-16", "effective_month": 4, "effective_year": 2026, "amount": 500_000}, headers=ADMIN_HDR).status_code in (400, 409)

    # Các đường CÒN LỌT (assert kỳ vọng bị chặn -> sẽ báo FAIL để ghi nhận lỗ hổng thật):
    leaked_paths = []
    if client.post("/api/attendances", json={"user_id": user_id, "date": "2026-04-17", "check_in_time": "08:00:00", "check_out_time": "17:30:00", "status": "Đúng giờ"}, headers=ADMIN_HDR).status_code not in (400, 409):
        leaked_paths.append("POST /api/attendances")
    if client.put("/api/attendances/1", json={"status": "Đi muộn"}, headers=ADMIN_HDR).status_code not in (400, 409):
        leaked_paths.append("PUT /api/attendances/{id}")
    if client.post("/api/attendances/manual-check-in", json={"user_id": user_id, "date": "2026-04-18", "time_str": "08:10:00"}, headers=ADMIN_HDR).status_code not in (400, 409):
        leaked_paths.append("POST /api/attendances/manual-check-in")
    if client.post("/api/demo/seed/1/undo", headers=ADMIN_HDR).status_code not in (400, 409):
        leaked_paths.append("POST /api/demo/seed/{batch_id}/undo")

    assert leaked_paths == [], f"Các đường ghi dữ liệu tháng đã chốt lương CÒN LỌT chưa chặn: {leaked_paths}"
