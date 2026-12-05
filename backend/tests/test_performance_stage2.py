"""
Kiểm thử Giai đoạn 2 — Chấm điểm, phân công lại, bỏ qua, chốt/mở lại kỳ & kết quả cá nhân:
1. Trưởng phòng chỉ chấm được phiếu phòng mình (phòng khác 404); tự chấm phiếu mình 403; NV thường 403;
   HR không xem/chấm phiếu HR/Admin (403); sysadmin chấm được phiếu nhóm 'admin' và 'hr'.
2. Validate điểm: thiếu điểm (422), ngoài 1-5 hoặc số thực 3.5 (422), xếp loại A/D thiếu nhận xét >= 10 ký tự (422), nộp lần 2 (409).
3. Điểm chuyên cần được tính lúc nộp và cố định (thêm chấm công muộn sau khi nộp không làm đổi điểm đã lưu).
4. Trưởng phòng mất hiệu lực không thấy phiếu (nhận notice) và không chấm được (403).
5. Reassign (head/hr, chặn admin), skip/unskip, summary theo phòng ban.
6. Finalize: chỉ Admin (HR 403), còn phiếu chưa xong -> 409 kèm thống kê theo phòng, chốt xong gửi thông báo và khóa sửa (409);
   Reopen chỉ Admin kèm lý do bắt buộc.
7. /api/performance/me/results: chỉ thấy kỳ Đã chốt & phiếu Đã nộp của chính mình (không lộ tên người chấm);
   kỳ chưa chốt -> 404; sysadmin chưa có hồ sơ NV -> 404 (không 500).
"""
from datetime import datetime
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
HEAD_IT_HDR = _hdr(6, 3, "Employee", "head.it")
EMP_IT_HDR = _hdr(7, 3, "Employee", "emp.it")
EMP_SALE_HDR = _hdr(8, 3, "Employee", "emp.sale")


class _FakePerf2DB:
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
            1: {"id": 1, "username": "admin", "employee_name": "Admin CEO", "role_id": 1},
            3: {"id": 3, "username": "hr.user", "employee_name": "HR User", "role_id": 2},
            6: {"id": 6, "username": "head.it", "employee_name": "Trưởng phòng IT", "role_id": 3},
            7: {"id": 7, "username": "emp.it", "employee_name": "NV Kỹ thuật", "role_id": 3},
            8: {"id": 8, "username": "emp.sale", "employee_name": "NV Kinh doanh", "role_id": 3},
            99: {"id": 99, "username": "sysadmin", "employee_name": "SysAdmin", "role_id": 1},
        }
        self.employees: Dict[int, Dict[str, Any]] = {
            101: {"id": 101, "user_id": 1, "employee_code": "NV001", "full_name": "Admin CEO", "department": "Kỹ thuật", "position": "CEO", "status": "Đang làm việc", "hire_date": "2020-01-01"},
            103: {"id": 103, "user_id": 3, "employee_code": "NV003", "full_name": "HR User", "department": "Nhân sự", "position": "HR", "status": "Đang làm việc", "hire_date": "2021-01-01"},
            106: {"id": 106, "user_id": 6, "employee_code": "NV006", "full_name": "Trưởng phòng IT", "department": "Kỹ thuật", "position": "Lead", "status": "Đang làm việc", "hire_date": "2022-01-01"},
            107: {"id": 107, "user_id": 7, "employee_code": "NV007", "full_name": "NV Kỹ thuật", "department": "Kỹ thuật", "position": "Dev", "status": "Đang làm việc", "hire_date": "2023-01-01"},
            108: {"id": 108, "user_id": 8, "employee_code": "NV008", "full_name": "NV Kinh doanh", "department": "Kinh doanh", "position": "Sale", "status": "Đang làm việc", "hire_date": "2023-01-01"},
        }
        self.department_heads = [{"department": "Kỹ thuật", "employee_id": 106}]
        self.periods: List[Dict[str, Any]] = []
        self.forms: List[Dict[str, Any]] = []
        self.holidays: List[Dict[str, Any]] = []
        self.leave_requests: List[Dict[str, Any]] = []
        # Nạp chấm công đủ cho tháng 2026-01 (5 ngày làm việc giả lập 2026-01-05..2026-01-09)
        self.attendances: List[Dict[str, Any]] = [
            {"user_id": 7, "date": "2026-01-05", "check_in_time": "08:00:00", "check_out_time": "17:00:00", "status": "Đúng giờ"},
            {"user_id": 7, "date": "2026-01-06", "check_in_time": "08:00:00", "check_out_time": "17:00:00", "status": "Đúng giờ"},
            {"user_id": 7, "date": "2026-01-07", "check_in_time": "08:00:00", "check_out_time": "17:00:00", "status": "Đúng giờ"},
            {"user_id": 7, "date": "2026-01-08", "check_in_time": "08:00:00", "check_out_time": "17:00:00", "status": "Đúng giờ"},
            {"user_id": 7, "date": "2026-01-09", "check_in_time": "08:00:00", "check_out_time": "17:00:00", "status": "Đúng giờ"},
        ]
        self.department_tasks: List[Dict[str, Any]] = [
            {"assignee_employee_id": 107, "due_date": "2026-01-08", "status": "Hoàn thành", "completed_at": "2026-01-07 15:00:00"},
        ]
        self.notifications: List[Dict[str, Any]] = []
        self._next_period_id = 1
        self._next_form_id = 1

    def connect(self):
        return _FakeConn(self)


class _FakeConn:
    def __init__(self, db: _FakePerf2DB) -> None:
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
    def __init__(self, db: _FakePerf2DB) -> None:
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

        # ---- notifications ----
        if sl.startswith("insert into `notifications`"):
            self.db.notifications.append({
                "user_id": int(params[0]),
                "type": params[1],
                "title": params[2],
                "body": params[3],
                "link_page": params[4],
            })
            self.rowcount = 1
            return

        # ---- active users by role ----
        if "from `users` u left join `employees` e" in sl and "u.`role_id` in" in sl:
            wanted = {int(x) for x in params}
            uids = []
            for uid, u in self.db.users.items():
                if u["role_id"] not in wanted:
                    continue
                emp = next((e for e in self.db.employees.values() if e["user_id"] == uid), None)
                if emp is None or emp.get("status") != "Đã nghỉ việc":
                    uids.append(uid)
            self._rows = [{"id": uid} for uid in sorted(uids)]
            return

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

        # ---- employees ----
        if sl.startswith("select `id` from `employees` where `user_id` = %s"):
            emp = next((e for e in self.db.employees.values() if e.get("user_id") == int(params[0])), None)
            self._rows = [{"id": emp["id"]}] if emp else []
            return

        if "from `employees` e left join `users` u on e.`user_id` = u.`id`" in sl:
            rows = []
            for e in sorted(self.db.employees.values(), key=lambda x: x["id"]):
                u = self.db.users.get(e["user_id"]) if e.get("user_id") else None
                r = self.db.roles.get(u["role_id"], {}) if u else {}
                rows.append({**e, "role_id": u["role_id"] if u else None, "role_name": r.get("role_name")})
            self._rows = rows
            return

        # ---- reference tables ----
        if "from `holidays`" in sl:
            self._rows = list(self.db.holidays)
            return
        if "from `leave_requests`" in sl:
            self._rows = [lr for lr in self.db.leave_requests if lr["user_id"] == int(params[0])]
            return
        if "from `attendances`" in sl:
            uid, s_iso, e_iso = int(params[0]), str(params[1]), str(params[2])
            self._rows = [a for a in self.db.attendances if a["user_id"] == uid and s_iso <= a["date"] <= e_iso]
            return
        if "from `department_tasks`" in sl:
            eid = int(params[0])
            self._rows = [t for t in self.db.department_tasks if t["assignee_employee_id"] == eid]
            return

        # ---- performance_periods ----
        if sl.startswith("select `id` from `performance_periods` where `period_type` = %s"):
            self._rows = []
            return

        if sl.startswith("insert into `performance_periods`"):
            pid = self.db._next_period_id
            self.db._next_period_id += 1
            self.db.periods.append({
                "id": pid, "name": params[0], "period_type": params[1],
                "start_date": params[2], "end_date": params[3], "deadline": params[4],
                "scope_type": params[5], "scope_value": params[6], "status": "Nháp",
                "config_snapshot": None, "created_by": int(params[7]),
                "opened_at": None, "finalized_by": None, "finalized_at": None, "reopen_note": None,
                "created_at": datetime.now(), "updated_at": datetime.now(),
            })
            self.lastrowid = pid
            return

        if "from `performance_periods` where `id` = %s" in sl:
            hit = next((p for p in self.db.periods if p["id"] == int(params[0])), None)
            self._rows = [dict(hit)] if hit else []
            return

        if sl.startswith("update `performance_periods` set `status` = 'mở chấm', `config_snapshot`"):
            for p in self.db.periods:
                if p["id"] == int(params[1]):
                    p["status"] = "Mở chấm"
                    p["config_snapshot"] = params[0]
                    p["opened_at"] = datetime.now()
            return

        if sl.startswith("update `performance_periods` set `status` = 'đã chốt'"):
            for p in self.db.periods:
                if p["id"] == int(params[-1]):
                    p["status"] = "Đã chốt"
                    p["finalized_by"] = int(params[0])
                    p["finalized_at"] = datetime.now()
            return

        if sl.startswith("update `performance_periods` set `status` = 'mở chấm', `reopen_note`"):
            for p in self.db.periods:
                if p["id"] == int(params[1]):
                    p["status"] = "Mở chấm"
                    p["reopen_note"] = params[0]
            return

        # ---- performance_forms ----
        if sl.startswith("insert into `performance_forms`"):
            fid = self.db._next_form_id
            self.db._next_form_id += 1
            self.db.forms.append({
                "id": fid, "period_id": int(params[0]), "employee_id": int(params[1]),
                "department": params[2], "evaluator_type": params[3], "evaluator_user_id": params[4],
                "status": "Chưa chấm", "scores": None, "attendance_score": Decimal(str(params[5])),
                "attendance_stats": params[6], "total_score": None, "grade": None,
                "strengths": "", "improvements": "", "submitted_by": None, "submitted_at": None,
                "skip_reason": "", "created_at": datetime.now(), "updated_at": datetime.now(),
            })
            self.lastrowid = fid
            return

        # /me/results & /me/results/{period_id}
        if "from `performance_forms` f inner join `performance_periods` p" in sl and "f.`employee_id` = %s" in sl:
            eid = int(params[0])
            pid = int(params[1]) if "f.`period_id` = %s" in sl else None
            rows = []
            for f in self.db.forms:
                p = next((x for x in self.db.periods if x["id"] == f["period_id"]), None)
                if not p or p["status"] != "Đã chốt" or f["status"] != "Đã nộp":
                    continue
                if f["employee_id"] != eid:
                    continue
                if pid is not None and f["period_id"] != pid:
                    continue
                rows.append({
                    **f,
                    "period_name": p["name"], "period_type": p["period_type"],
                    "start_date": p["start_date"], "end_date": p["end_date"],
                    "config_snapshot": p["config_snapshot"],
                })
            self._rows = rows
            return

        # /forms/assigned count check for revoked head
        if "select count(*) as cnt from `performance_forms` f inner join `performance_periods` p" in sl:
            uid = int(params[0])
            cnt = 0
            for f in self.db.forms:
                p = next((x for x in self.db.periods if x["id"] == f["period_id"]), None)
                if p and p["status"] == "Mở chấm" and f["evaluator_type"] == "head" and f["evaluator_user_id"] == uid:
                    cnt += 1
            self._rows = [{"cnt": cnt}]
            return

        # /forms/assigned list
        if "p.`name` as period_name, p.`deadline` as period_deadline" in sl:
            rows = []
            for f in self.db.forms:
                p = next((x for x in self.db.periods if x["id"] == f["period_id"]), None)
                if not p or p["status"] != "Mở chấm":
                    continue
                emp = self.db.employees.get(f["employee_id"], {})
                emp_uid = emp.get("user_id")
                if "f.`evaluator_type` = 'head'" in sl:
                    dept, uid = params[0], int(params[1])
                    if f["evaluator_type"] != "head" or f["department"] != dept or emp_uid == uid:
                        continue
                elif "f.`evaluator_type` in ('hr', 'admin')" in sl:
                    uid = int(params[0])
                    if f["evaluator_type"] not in ("hr", "admin") or emp_uid == uid:
                        continue
                elif "f.`evaluator_type` = 'hr'" in sl:
                    uid = int(params[0])
                    if f["evaluator_type"] != "hr" or emp_uid == uid:
                        continue
                rows.append({
                    **f, "employee_code": emp.get("employee_code", ""), "full_name": emp.get("full_name", ""),
                    "position": emp.get("position", ""), "period_name": p["name"], "period_deadline": p["deadline"],
                })
            self._rows = rows
            return

        # single form lookup by id
        if "from `performance_forms`" in sl and ("where f.`id` = %s" in sl or "where `id` = %s" in sl):
            fid = int(params[0])
            f = next((x for x in self.db.forms if x["id"] == fid), None)
            if f:
                emp = self.db.employees.get(f["employee_id"], {})
                self._rows = [{
                    **f,
                    "employee_code": emp.get("employee_code", ""),
                    "full_name": emp.get("full_name", ""),
                    "position": emp.get("position", ""),
                    "hire_date": emp.get("hire_date"),
                    "emp_user_id": emp.get("user_id"),
                }]
            return

        # finalize unfinished check
        if "status` not in ('đã nộp', 'bỏ qua')" in sl:
            pid = int(params[0])
            by_d: Dict[str, int] = {}
            for f in self.db.forms:
                if f["period_id"] == pid and f["status"] not in ("Đã nộp", "Bỏ qua"):
                    by_d[f["department"]] = by_d.get(f["department"], 0) + 1
            self._rows = [{"department": k, "cnt": v} for k, v in by_d.items()]
            return

        # finalize submitted user_ids
        if "select distinct e.`user_id` from `performance_forms` f inner join `employees` e" in sl:
            pid = int(params[0])
            uids = set()
            for f in self.db.forms:
                if f["period_id"] == pid and f["status"] == "Đã nộp":
                    emp = self.db.employees.get(f["employee_id"])
                    if emp and emp.get("user_id") is not None:
                        uids.add(emp["user_id"])
            self._rows = [{"user_id": u} for u in sorted(uids)]
            return

        # summary query
        if sl.startswith("select `department`, `status`, `grade`, `total_score`") and "from `performance_forms`" in sl:
            pid = int(params[0])
            self._rows = [dict(f) for f in self.db.forms if f["period_id"] == pid]
            return

        # updates on performance_forms
        if sl.startswith("update `performance_forms` set"):
            fid = int(params[-1])
            f = next((x for x in self.db.forms if x["id"] == fid), None)
            if not f:
                return
            if "`status` = 'nháp'" in sl:
                f["scores"], f["strengths"], f["improvements"], f["status"] = params[0], params[1], params[2], "Nháp"
            elif "`status` = 'đã nộp'" in sl:
                f["scores"] = params[0]
                f["attendance_score"] = Decimal(str(params[1]))
                f["attendance_stats"] = params[2]
                f["total_score"] = Decimal(str(params[3]))
                f["grade"] = params[4]
                f["strengths"] = params[5]
                f["improvements"] = params[6]
                f["submitted_by"] = int(params[7])
                f["submitted_at"] = datetime.now()
                f["status"] = "Đã nộp"
            elif "`evaluator_type` = %s, `evaluator_user_id` = %s" in sl:
                f["evaluator_type"], f["evaluator_user_id"] = params[0], params[1]
            elif "`status` = 'bỏ qua'" in sl:
                f["status"], f["skip_reason"] = "Bỏ qua", params[0]
            elif "`status` = 'chưa chấm', `skip_reason` = null" in sl:
                f["status"], f["skip_reason"] = "Chưa chấm", ""
            self.rowcount = 1
            return

    def fetchone(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return list(self._rows)


@pytest.fixture
def perf2_env(monkeypatch):
    async def _inline_run_sync(func, *args, **kwargs):
        return func(*args)

    monkeypatch.setattr(anyio.to_thread, "run_sync", _inline_run_sync)
    monkeypatch.setattr(payroll_config, "EVALUATION_REQUIRE_PERIOD_ENDED", True)

    db = _FakePerf2DB()
    monkeypatch.setattr(scope_module, "get_db", db.connect)
    monkeypatch.setattr(perf_module, "get_db", db.connect)

    app = FastAPI()
    app.include_router(perf_module.router)
    client = _RbacAsgiClient(app)

    # Tạo & mở sẵn kỳ đánh giá tuần 2026-01-05..2026-01-09
    r_p = client.post(
        "/api/performance/periods",
        json={
            "name": "Đánh giá Tháng 01/2026",
            "period_type": "Tháng",
            "start_date": "2026-01-05",
            "end_date": "2026-01-09",
            "deadline": "2026-01-20",
            "scope_type": "all",
        },
        headers=ADMIN_HDR,
    )
    pid = r_p.json()["data"]["id"]
    client.post(f"/api/performance/periods/{pid}/open", headers=ADMIN_HDR)
    return client, db, pid


def test_1_grading_rbac_validations_immutable_attendance_and_sysadmin(perf2_env):
    client, db, pid = perf2_env
    # Phiếu đã tạo: 101 (admin), 103 (admin), 106 (hr), 107 (head=6), 108 (hr)
    f_by_emp = {f["employee_id"]: f["id"] for f in db.forms}

    # Thông báo phân công đã gửi khi mở chấm (head user 6 nhận performance_assign)
    assert any(n["user_id"] == 6 and n["type"] == "performance_assign" for n in db.notifications)

    # Nhân viên thường gọi PUT/submit -> 403; Tự chấm phiếu chính mình -> 403
    assert client.put(f"/api/performance/forms/{f_by_emp[107]}", json={"scores": {"quality": 4}}, headers=EMP_IT_HDR).status_code == 403
    assert client.put(f"/api/performance/forms/{f_by_emp[106]}", json={"scores": {"quality": 4}}, headers=HEAD_IT_HDR).status_code == 403
    assert client.put(f"/api/performance/forms/{f_by_emp[103]}", json={"scores": {"quality": 4}}, headers=HR_HDR).status_code == 403

    # Trưởng phòng IT không chấm được phiếu phòng Kinh doanh (404), chỉ chấm được phiếu phòng Kỹ thuật (107)
    assert client.put(f"/api/performance/forms/{f_by_emp[108]}", json={"scores": {"quality": 4}}, headers=HEAD_IT_HDR).status_code == 404

    # HR không xem & không chấm được phiếu của nhân viên HR/Admin (403)
    assert client.get(f"/api/performance/forms/{f_by_emp[101]}", headers=HR_HDR).status_code == 403
    assert client.put(f"/api/performance/forms/{f_by_emp[101]}", json={"scores": {"quality": 4}}, headers=HR_HDR).status_code == 403

    # Chi tiết phiếu 107 kèm dữ liệu tham khảo chấm công + công việc
    det = client.get(f"/api/performance/forms/{f_by_emp[107]}", headers=HEAD_IT_HDR).json()["data"]
    assert det["attendance_stats"]["present_days"] == 5
    assert det["task_reference_stats"]["completed_on_time"] == 1

    # Validate điểm: thiếu điểm -> 422; ngoài 1-5 hoặc số thực 3.5 -> 422
    assert client.put(f"/api/performance/forms/{f_by_emp[107]}", json={"scores": {"quality": 6}}, headers=HEAD_IT_HDR).status_code == 422
    assert client.put(f"/api/performance/forms/{f_by_emp[107]}", json={"scores": {"quality": 3.5}}, headers=HEAD_IT_HDR).status_code == 422
    assert client.post(f"/api/performance/forms/{f_by_emp[107]}/submit", json={"scores": {"quality": 4}}, headers=HEAD_IT_HDR).status_code == 422

    # Xếp loại A thiếu nhận xét >= 10 ký tự -> 422
    assert client.post(
        f"/api/performance/forms/{f_by_emp[107]}/submit",
        json={"scores": {"quality": 5, "goals": 5, "teamwork": 5, "learning": 5}, "strengths": "Tốt"},
        headers=HEAD_IT_HDR,
    ).status_code == 422

    # Nộp hợp lệ (hạng A kèm nhận xét >= 10 ký tự) -> 200; điểm chuyên cần = 5.0 cố định
    r_sub = client.post(
        f"/api/performance/forms/{f_by_emp[107]}/submit",
        json={
            "scores": {"quality": 5, "goals": 5, "teamwork": 5, "learning": 5},
            "strengths": "Hoàn thành xuất sắc mọi nhiệm vụ được giao trong kỳ",
        },
        headers=HEAD_IT_HDR,
    )
    assert r_sub.status_code == 200, r_sub.json()
    assert r_sub.json()["data"]["attendance_score"] == 5.0
    assert r_sub.json()["data"]["grade"] == "A"

    # Nộp lần 2 -> 409
    assert client.post(f"/api/performance/forms/{f_by_emp[107]}/submit", json={}, headers=HEAD_IT_HDR).status_code == 409

    # Thêm chấm công Đi muộn sau khi nộp -> điểm chuyên cần đã lưu KHÔNG thay đổi
    db.attendances[0]["status"] = "Đi muộn"
    det_after = client.get(f"/api/performance/forms/{f_by_emp[107]}", headers=HEAD_IT_HDR).json()["data"]
    assert det_after["attendance_score"] == 5.0

    # sysadmin chấm được cả phiếu nhóm 'admin' (101, 103) và nhóm 'hr' (106)
    for emp_id in (101, 103, 106):
        r_s = client.post(
            f"/api/performance/forms/{f_by_emp[emp_id]}/submit",
            json={"scores": {"quality": 4, "goals": 4, "teamwork": 4, "learning": 4}, "strengths": "Đạt yêu cầu công việc tốt"},
            headers=SYSADMIN_HDR,
        )
        assert r_s.status_code == 200, r_s.json()


def test_2_revoked_head_reassign_skip_finalize_reopen_and_personal_results(perf2_env):
    client, db, pid = perf2_env
    f_by_emp = {f["employee_id"]: f["id"] for f in db.forms}

    # 1. Trưởng phòng IT mất hiệu lực (đổi sang phòng Kinh doanh) -> không thấy phiếu (có notice) & không chấm được (403)
    db.employees[106]["department"] = "Kinh doanh"
    ass = client.get("/api/performance/forms/assigned", headers=HEAD_IT_HDR).json()
    assert ass["data"] == []
    assert "không còn là trưởng phòng" in (ass.get("notice") or "").lower()
    assert client.put(f"/api/performance/forms/{f_by_emp[107]}", json={"scores": {"quality": 4}}, headers=HEAD_IT_HDR).status_code == 403

    # 2. HR phân công lại phiếu 107 sang 'hr' (chặn gán 'admin' -> 422) -> gửi thông báo
    assert client.post(f"/api/performance/forms/{f_by_emp[107]}/reassign", json={"evaluator_type": "admin"}, headers=HR_HDR).status_code == 422
    db.notifications.clear()
    assert client.post(f"/api/performance/forms/{f_by_emp[107]}/reassign", json={"evaluator_type": "hr"}, headers=HR_HDR).status_code == 200
    assert any(n["type"] == "performance_assign" for n in db.notifications)

    # 3. Chốt kỳ khi còn phiếu chưa xong -> 409 kèm unfinished_by_department; HR chốt kỳ -> 403
    assert client.post(f"/api/performance/periods/{pid}/finalize", headers=HR_HDR).status_code == 403
    r_fin_fail = client.post(f"/api/performance/periods/{pid}/finalize", headers=ADMIN_HDR)
    assert r_fin_fail.status_code == 409
    assert "unfinished_by_department" in r_fin_fail.json()["detail"]

    # 4. Nộp phiếu 107 (qua HR), skip 108 (rồi unskip rồi skip lại), sysadmin nộp 101, 103, 106
    assert client.post(
        f"/api/performance/forms/{f_by_emp[107]}/submit",
        json={"scores": {"quality": 4, "goals": 4, "teamwork": 4, "learning": 4}, "strengths": "Làm việc ổn định trong kỳ"},
        headers=HR_HDR,
    ).status_code == 200
    assert client.post(f"/api/performance/forms/{f_by_emp[108]}/skip", json={"skip_reason": "Nghỉ thai sản dài ngày"}, headers=HR_HDR).status_code == 200
    assert client.post(f"/api/performance/forms/{f_by_emp[108]}/unskip", headers=HR_HDR).status_code == 200
    assert client.post(f"/api/performance/forms/{f_by_emp[108]}/skip", json={"skip_reason": "Nghỉ thai sản dài ngày"}, headers=HR_HDR).status_code == 200
    for eid in (101, 103, 106):
        assert client.post(
            f"/api/performance/forms/{f_by_emp[eid]}/submit",
            json={"scores": {"quality": 4, "goals": 4, "teamwork": 4, "learning": 4}, "strengths": "Hoàn thành tốt mục tiêu"},
            headers=SYSADMIN_HDR,
        ).status_code == 200

    # Summary trả đúng tiến độ & phân bố xếp loại
    summ = client.get(f"/api/performance/periods/{pid}/summary", headers=HR_HDR).json()["data"]
    assert summ["progress"]["Đã nộp"] == 4 and summ["progress"]["Bỏ qua"] == 1

    # Trước khi chốt kỳ -> nhân viên chưa thấy kết quả (/me/results rỗng, /me/results/{pid} -> 404)
    assert client.get("/api/performance/me/results", headers=EMP_IT_HDR).json()["total"] == 0
    assert client.get(f"/api/performance/me/results/{pid}", headers=EMP_IT_HDR).status_code == 404

    # 5. Admin chốt kỳ thành công -> gửi performance_result cho các NV có phiếu Đã nộp & khóa sửa (409)
    db.notifications.clear()
    assert client.post(f"/api/performance/periods/{pid}/finalize", headers=ADMIN_HDR).status_code == 200
    assert any(n["user_id"] == 7 and n["type"] == "performance_result" for n in db.notifications)
    assert client.post(f"/api/performance/forms/{f_by_emp[108]}/unskip", headers=ADMIN_HDR).status_code == 409

    # 6. Sau khi chốt: nhân viên 107 thấy kết quả CỦA MÌNH (không lộ tên người chấm), NV 108 bị skip -> 404, sysadmin -> 404 (không 500)
    me_res = client.get(f"/api/performance/me/results/{pid}", headers=EMP_IT_HDR)
    assert me_res.status_code == 200
    me_data = me_res.json()["data"]
    assert me_data["evaluator_role_label"] == "Phòng Nhân sự (HR)"
    assert "submitted_by" not in me_data
    assert client.get(f"/api/performance/me/results/{pid}", headers=EMP_SALE_HDR).status_code == 404
    assert client.get("/api/performance/me/results", headers=SYSADMIN_HDR).status_code == 404

    # 7. Mở lại kỳ: HR bị 403; Admin thiếu lý do -> 422; Admin có lý do -> 200 về 'Mở chấm'
    assert client.post(f"/api/performance/periods/{pid}/reopen", json={"reason": "Sửa"}, headers=HR_HDR).status_code == 403
    assert client.post(f"/api/performance/periods/{pid}/reopen", json={"reason": ""}, headers=ADMIN_HDR).status_code == 422
    assert client.post(f"/api/performance/periods/{pid}/reopen", json={"reason": "Điều chỉnh phiếu bổ sung"}, headers=ADMIN_HDR).status_code == 200
    assert db.periods[0]["status"] == "Mở chấm"
    assert db.periods[0]["reopen_note"] == "Điều chỉnh phiếu bổ sung"
