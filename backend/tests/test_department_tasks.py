"""
Kiểm thử Giai đoạn 2 — Giao việc trong phòng ban (/api/tasks):
1. Trưởng phòng chỉ giao việc cho nhân viên Đang làm việc CÙNG PHÒNG; từ chối tự giao cho mình,
   người phòng khác, nhân viên đã nghỉ việc, hạn quá khứ.
2. Nhân viên thường gọi API trưởng phòng -> 403; không token -> 401.
3. Nhân viên chỉ thấy & cập nhật việc CỦA MÌNH (việc người khác trả 404); sai luồng trạng thái trả 409;
   đúng luồng Chưa làm -> Đang làm -> Chờ xác nhận gửi thông báo cho trưởng phòng.
4. Trưởng phòng reject (bắt buộc review_note -> Đang làm + thông báo kèm lý do), confirm (chỉ từ Chờ xác nhận -> Hoàn thành),
   PUT đổi hạn (thông báo người nhận), cancel (bắt buộc lý do -> Đã hủy); việc đã đóng không sửa/cập nhật được (409).
5. Trưởng phòng phòng A không thao tác được việc của phòng B (403).
6. Cờ is_overdue tính đúng + GET /api/department/me/overview trả đúng overdue_tasks & pending_confirm_tasks.
7. Khi trưởng phòng đổi hoặc mất hiệu lực: việc không bị mất, Admin/HR vẫn xem qua GET /api/tasks/all (lọc phòng/trạng thái/phân trang),
   nhân viên vẫn xem và cập nhật việc của mình bình thường.
"""
from datetime import date, datetime, timedelta
from typing import Any, Dict, List

import anyio
import jwt
import pytest
from fastapi import FastAPI

from backend.routers import (
    department_heads as dh_module,
    department_tasks as dt_module,
)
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
HR_HDR = _hdr(3, 2, "HR", "hr.user")
HEAD_IT_HDR = _hdr(6, 3, "Employee", "head.it")
EMP_IT2_HDR = _hdr(7, 3, "Employee", "emp.it2")
EMP_IT3_HDR = _hdr(9, 3, "Employee", "emp.it3")
HEAD_SALE_HDR = _hdr(8, 3, "Employee", "head.sale")


class _FakeTasksDB:
    def __init__(self) -> None:
        self.roles = {
            1: {"id": 1, "role_name": "Admin"},
            2: {"id": 2, "role_name": "HR"},
            3: {"id": 3, "role_name": "Employee"},
        }
        self.users = {
            1: {"id": 1, "username": "admin", "employee_name": "Admin", "role_id": 1},
            3: {"id": 3, "username": "hr.user", "employee_name": "HR", "role_id": 2},
            6: {"id": 6, "username": "head.it", "employee_name": "Trưởng phòng IT", "role_id": 3},
            7: {"id": 7, "username": "emp.it2", "employee_name": "Nhân viên IT 2", "role_id": 3},
            8: {"id": 8, "username": "head.sale", "employee_name": "Trưởng phòng Sale", "role_id": 3},
            9: {"id": 9, "username": "emp.it3", "employee_name": "Nhân viên IT 3", "role_id": 3},
            10: {"id": 10, "username": "emp.quit", "employee_name": "NV Nghỉ Việc", "role_id": 3},
        }
        self.employees: Dict[int, Dict[str, Any]] = {
            106: {"id": 106, "user_id": 6, "employee_code": "NV106", "full_name": "Trưởng phòng IT", "department": "Kỹ thuật", "status": "Đang làm việc"},
            107: {"id": 107, "user_id": 7, "employee_code": "NV107", "full_name": "Nhân viên IT 2", "department": "Kỹ thuật", "status": "Đang làm việc"},
            108: {"id": 108, "user_id": 8, "employee_code": "NV108", "full_name": "Trưởng phòng Sale", "department": "Kinh doanh", "status": "Đang làm việc"},
            109: {"id": 109, "user_id": 9, "employee_code": "NV109", "full_name": "Nhân viên IT 3", "department": "Kỹ thuật", "status": "Đang làm việc"},
            110: {"id": 110, "user_id": 10, "employee_code": "NV110", "full_name": "NV Nghỉ Việc", "department": "Kỹ thuật", "status": "Đã nghỉ việc"},
        }
        self.department_heads: List[Dict[str, Any]] = [
            {"department": "Kỹ thuật", "employee_id": 106},
            {"department": "Kinh doanh", "employee_id": 108},
        ]
        self.tasks: List[Dict[str, Any]] = []
        self.notifications: List[Dict[str, Any]] = []
        self._next_task_id = 1

    def connect(self):
        return _FakeConn(self)


class _FakeConn:
    def __init__(self, db: _FakeTasksDB) -> None:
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
    def __init__(self, db: _FakeTasksDB) -> None:
        self.db = db
        self._rows: List[Dict[str, Any]] = []
        self.lastrowid = 0
        self.rowcount = 0

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def _enrich_task(self, t: Dict[str, Any]) -> Dict[str, Any]:
        emp = self.db.employees.get(t["assignee_employee_id"], {})
        u = self.db.users.get(t["created_by_user_id"], {})
        return {
            **t,
            "assignee_name": emp.get("full_name", ""),
            "assignee_code": emp.get("employee_code", ""),
            "creator_name": u.get("employee_name") or u.get("username") or "",
        }

    def execute(self, sql: str, params: Any = ()):
        s = " ".join(sql.strip().split())
        sl = s.lower()
        self._rows = []
        self.rowcount = 0

        # ---- department_scope.get_managed_department & active head by department ----
        if "from `department_heads` dh inner join `employees` e" in sl:
            if "where u.`id` = %s" in sl:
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
            if "where dh.`department` = %s" in sl:
                dept = str(params[0])
                for dh in self.db.department_heads:
                    if dh["department"] == dept:
                        emp = self.db.employees.get(dh["employee_id"])
                        u = self.db.users.get(emp["user_id"]) if (emp and emp.get("user_id")) else None
                        r = self.db.roles.get(u["role_id"], {}) if u else {}
                        self._rows = [{
                            "dh_department": dh["department"],
                            "employee_id": dh["employee_id"],
                            "emp_department": emp.get("department") if emp else None,
                            "emp_status": emp.get("status") if emp else None,
                            "user_id": emp.get("user_id") if emp else None,
                            "role_id": u.get("role_id") if u else None,
                            "role_name": r.get("role_name") if r else None,
                        }]
                        return
                return

        # ---- employees lookups ----
        if sl.startswith("select `id`, `full_name`, `employee_code`, `department`, `status`, `user_id` from `employees` where `id` = %s"):
            emp = self.db.employees.get(int(params[0]))
            self._rows = [dict(emp)] if emp else []
            return

        if sl.startswith("select `id`, `full_name`, `department`, `status`, `user_id` from `employees` where `user_id` = %s"):
            emp = next((e for e in self.db.employees.values() if e.get("user_id") == int(params[0])), None)
            self._rows = [dict(emp)] if emp else []
            return

        if sl.startswith("select `user_id` from `employees` where `id` = %s"):
            emp = self.db.employees.get(int(params[0]))
            self._rows = [{"user_id": emp["user_id"]}] if emp else []
            return

        if sl.startswith("select `id`, `user_id` from `employees` where `department` = %s"):
            dept = str(params[0])
            self._rows = [
                {"id": e["id"], "user_id": e["user_id"]}
                for e in self.db.employees.values()
                if e["department"] == dept and e["status"] != "Đã nghỉ việc"
            ]
            return

        if "from `leave_requests`" in sl or "from `attendances`" in sl:
            self._rows = []
            return

        # ---- notifications insert ----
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

        # ---- department_tasks ----
        if sl.startswith("insert into `department_tasks`"):
            tid = self.db._next_task_id
            self.db._next_task_id += 1
            now = datetime.now()
            self.db.tasks.append({
                "id": tid,
                "department": str(params[0]),
                "title": str(params[1]),
                "description": str(params[2]),
                "assignee_employee_id": int(params[3]),
                "created_by_user_id": int(params[4]),
                "priority": str(params[5]),
                "due_date": str(params[6]),
                "status": "Chưa làm",
                "progress_note": "",
                "review_note": "",
                "completed_at": None,
                "created_at": now,
                "updated_at": now,
            })
            self.lastrowid = tid
            self.rowcount = 1
            return

        if sl.startswith("select * from `department_tasks` where `id` = %s"):
            hit = next((t for t in self.db.tasks if t["id"] == int(params[0])), None)
            self._rows = [dict(hit)] if hit else []
            return

        if "from `department_tasks` t" in sl and "where t.`id` = %s" in sl:
            hit = next((t for t in self.db.tasks if t["id"] == int(params[0])), None)
            self._rows = [self._enrich_task(hit)] if hit else []
            return

        if "as overdue_cnt" in sl and "from `department_tasks`" in sl:
            today_str, dept = str(params[0]), str(params[1])
            overdue_cnt = sum(
                1 for t in self.db.tasks
                if t["department"] == dept and t["due_date"] < today_str and t["status"] not in ("Hoàn thành", "Đã hủy")
            )
            pending_cnt = sum(
                1 for t in self.db.tasks
                if t["department"] == dept and t["status"] == "Chờ xác nhận"
            )
            self._rows = [{"overdue_cnt": overdue_cnt, "pending_cnt": pending_cnt}]
            return

        if "from `department_tasks` t" in sl and " where " in sl:
            filtered = list(self.db.tasks)
            idx = 0
            if "t.`department` = %s" in sl:
                dept = str(params[idx]); idx += 1
                filtered = [t for t in filtered if t["department"] == dept]
            if "t.`assignee_employee_id` = %s" in sl:
                aid = int(params[idx]); idx += 1
                filtered = [t for t in filtered if t["assignee_employee_id"] == aid]
            if "t.`status` = %s" in sl:
                st = str(params[idx]); idx += 1
                filtered = [t for t in filtered if t["status"] == st]
            if "t.`due_date` >= %s" in sl and "or t.`status` in" not in sl:
                df = str(params[idx]); idx += 1
                filtered = [t for t in filtered if t["due_date"] >= df]
            if "t.`due_date` <= %s" in sl:
                dt = str(params[idx]); idx += 1
                filtered = [t for t in filtered if t["due_date"] <= dt]
            if "t.`due_date` < %s and t.`status` not in" in sl:
                td = str(params[idx]); idx += 1
                filtered = [t for t in filtered if t["due_date"] < td and t["status"] not in ("Hoàn thành", "Đã hủy")]
            elif "(t.`due_date` >= %s or t.`status` in" in sl:
                td = str(params[idx]); idx += 1
                filtered = [t for t in filtered if t["due_date"] >= td or t["status"] in ("Hoàn thành", "Đã hủy")]

            if sl.startswith("select count(*) as cnt"):
                self._rows = [{"cnt": len(filtered)}]
            else:
                limit = int(params[-2])
                offset = int(params[-1])
                filtered.sort(key=lambda x: (x["due_date"], -x["id"]))
                self._rows = [self._enrich_task(t) for t in filtered[offset : offset + limit]]
            return

        if sl.startswith("update `department_tasks` set"):
            tid = int(params[-1])
            t = next((x for x in self.db.tasks if x["id"] == tid), None)
            if not t:
                return
            if "`status` = 'hoàn thành'" in sl:
                t["status"] = "Hoàn thành"
                t["review_note"] = params[0] or ""
                t["completed_at"] = datetime.now()
            elif "`status` = 'đang làm', `review_note` = %s" in sl:
                t["status"] = "Đang làm"
                t["review_note"] = params[0]
            elif "`status` = 'đã hủy', `review_note` = %s" in sl:
                t["status"] = "Đã hủy"
                t["review_note"] = params[0]
            elif "`status` = %s, `progress_note` = %s" in sl:
                t["status"] = params[0]
                t["progress_note"] = params[1]
            elif "`status` = %s where" in sl:
                t["status"] = params[0]
            else:
                # Dynamic PUT update
                set_clause = s.split("SET ", 1)[1].split(" WHERE ", 1)[0]
                cols = [c.strip().split("=")[0].strip().strip("`") for c in set_clause.split(",")]
                for col, val in zip(cols, params[:-1]):
                    t[col] = val
            self.rowcount = 1
            return

    def fetchone(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return list(self._rows)


@pytest.fixture
def task_env(monkeypatch):
    async def _inline_run_sync(func, *args, **kwargs):
        return func(*args)

    monkeypatch.setattr(anyio.to_thread, "run_sync", _inline_run_sync)

    db = _FakeTasksDB()
    monkeypatch.setattr(scope_module, "get_db", db.connect)
    monkeypatch.setattr(dt_module, "get_db", db.connect)
    monkeypatch.setattr(dh_module, "get_db", db.connect)

    app = FastAPI()
    app.include_router(dt_module.router)
    app.include_router(dh_module.dept_me_router)
    client = _RbacAsgiClient(app)
    return client, db


def test_1_create_task_validations_rbac_and_notifications(task_env):
    client, db = task_env
    tomorrow = (date.today() + timedelta(days=1)).strftime("%Y-%m-%d")
    yesterday = (date.today() - timedelta(days=1)).strftime("%Y-%m-%d")

    # Không token -> 401; Nhân viên thường gọi API trưởng phòng -> 403
    assert client.post("/api/tasks", json={"title": "Test", "assignee_employee_id": 107, "due_date": tomorrow}).status_code == 401
    assert client.post("/api/tasks", json={"title": "Test", "assignee_employee_id": 107, "due_date": tomorrow}, headers=EMP_IT2_HDR).status_code == 403
    assert client.get("/api/tasks/department", headers=EMP_IT2_HDR).status_code == 403

    # Từ chối tự giao cho chính mình (400), người phòng khác (400), nhân viên nghỉ việc (400), hạn quá khứ (400)
    assert client.post("/api/tasks", json={"title": "Tự giao", "assignee_employee_id": 106, "due_date": tomorrow}, headers=HEAD_IT_HDR).status_code == 400
    assert client.post("/api/tasks", json={"title": "Phòng khác", "assignee_employee_id": 108, "due_date": tomorrow}, headers=HEAD_IT_HDR).status_code == 400
    assert client.post("/api/tasks", json={"title": "Đã nghỉ", "assignee_employee_id": 110, "due_date": tomorrow}, headers=HEAD_IT_HDR).status_code == 400
    assert client.post("/api/tasks", json={"title": "Hạn cũ", "assignee_employee_id": 107, "due_date": yesterday}, headers=HEAD_IT_HDR).status_code == 400

    # Giao hợp lệ cho NV cùng phòng -> 201 + thông báo cho người nhận (user 7)
    r_ok = client.post(
        "/api/tasks",
        json={"title": "Viết API báo cáo", "description": "Xuất Excel", "assignee_employee_id": 107, "priority": "Cao", "due_date": tomorrow},
        headers=HEAD_IT_HDR,
    )
    assert r_ok.status_code == 201, r_ok.json()
    task_data = r_ok.json()["data"]
    assert task_data["department"] == "Kỹ thuật"
    assert task_data["status"] == "Chưa làm"
    assert task_data["is_overdue"] is False
    assert [n["user_id"] for n in db.notifications] == [7]


def test_2_workflow_isolation_reject_confirm_update_cancel(task_env):
    client, db = task_env
    tomorrow = (date.today() + timedelta(days=1)).strftime("%Y-%m-%d")
    next_week = (date.today() + timedelta(days=7)).strftime("%Y-%m-%d")

    tid = client.post(
        "/api/tasks",
        json={"title": "Tối ưu SQL", "assignee_employee_id": 107, "due_date": tomorrow},
        headers=HEAD_IT_HDR,
    ).json()["data"]["id"]

    # NV khác (emp 109) KHÔNG thấy việc của 107 và gọi /progress trả 404
    assert client.get("/api/tasks/mine", headers=EMP_IT3_HDR).json()["total"] == 0
    assert client.post(f"/api/tasks/{tid}/progress", json={"status": "Đang làm"}, headers=EMP_IT3_HDR).status_code == 404

    # Trưởng phòng phòng B (Sale) KHÔNG thao tác được việc phòng A (Kỹ thuật) -> 403
    assert client.put(f"/api/tasks/{tid}", json={"title": "Sửa trộm"}, headers=HEAD_SALE_HDR).status_code == 403
    assert client.post(f"/api/tasks/{tid}/confirm", headers=HEAD_SALE_HDR).status_code == 403
    assert client.post(f"/api/tasks/{tid}/cancel", json={"reason": "Hủy trộm"}, headers=HEAD_SALE_HDR).status_code == 403

    # Sai luồng: Chưa làm -> Chờ xác nhận trả 409; Trưởng phòng confirm khi chưa Chờ xác nhận trả 409
    assert client.post(f"/api/tasks/{tid}/progress", json={"status": "Chờ xác nhận"}, headers=EMP_IT2_HDR).status_code == 409
    assert client.post(f"/api/tasks/{tid}/confirm", headers=HEAD_IT_HDR).status_code == 409

    # PUT đổi hạn -> thông báo cho người nhận (user 7)
    db.notifications.clear()
    assert client.put(f"/api/tasks/{tid}", json={"due_date": next_week}, headers=HEAD_IT_HDR).status_code == 200
    assert [n["user_id"] for n in db.notifications] == [7]

    # Đúng luồng: Chưa làm -> Đang làm -> Chờ xác nhận (thông báo trưởng phòng user 6)
    assert client.post(f"/api/tasks/{tid}/progress", json={"status": "Đang làm", "progress_note": "Đang xử lý"}, headers=EMP_IT2_HDR).status_code == 200
    db.notifications.clear()
    assert client.post(f"/api/tasks/{tid}/progress", json={"status": "Chờ xác nhận", "progress_note": "Đã xong"}, headers=EMP_IT2_HDR).status_code == 200
    assert [n["user_id"] for n in db.notifications] == [6]

    # Trưởng phòng reject (bắt buộc review_note) -> Đang làm + thông báo kèm lý do cho user 7
    assert client.post(f"/api/tasks/{tid}/reject", json={"review_note": ""}, headers=HEAD_IT_HDR).status_code == 422
    db.notifications.clear()
    assert client.post(f"/api/tasks/{tid}/reject", json={"review_note": "Cần thêm index"}, headers=HEAD_IT_HDR).status_code == 200
    assert len(db.notifications) == 1 and db.notifications[0]["user_id"] == 7 and "Cần thêm index" in db.notifications[0]["body"]

    # NV nộp lại -> Trưởng phòng confirm -> Hoàn thành + không thể sửa/cập nhật sau khi Hoàn thành (409)
    assert client.post(f"/api/tasks/{tid}/progress", json={"status": "Chờ xác nhận"}, headers=EMP_IT2_HDR).status_code == 200
    db.notifications.clear()
    assert client.post(f"/api/tasks/{tid}/confirm", headers=HEAD_IT_HDR).status_code == 200
    assert [n["user_id"] for n in db.notifications] == [7]
    assert client.put(f"/api/tasks/{tid}", json={"title": "Sửa sau hoàn thành"}, headers=HEAD_IT_HDR).status_code == 409
    assert client.post(f"/api/tasks/{tid}/progress", json={"status": "Đang làm"}, headers=EMP_IT2_HDR).status_code == 409

    # Tạo việc thứ 2 rồi cancel (bắt buộc lý do) -> Đã hủy + thông báo
    tid2 = client.post(
        "/api/tasks",
        json={"title": "Việc sẽ hủy", "assignee_employee_id": 107, "due_date": tomorrow},
        headers=HEAD_IT_HDR,
    ).json()["data"]["id"]
    assert client.post(f"/api/tasks/{tid2}/cancel", json={"reason": ""}, headers=HEAD_IT_HDR).status_code == 422
    db.notifications.clear()
    assert client.post(f"/api/tasks/{tid2}/cancel", json={"reason": "Đổi kế hoạch"}, headers=HEAD_IT_HDR).status_code == 200
    assert len(db.notifications) == 1 and "Đổi kế hoạch" in db.notifications[0]["body"]


def test_3_overdue_overview_and_continuity_after_head_revocation(task_env):
    client, db = task_env
    yesterday = (date.today() - timedelta(days=1)).strftime("%Y-%m-%d")
    tomorrow = (date.today() + timedelta(days=1)).strftime("%Y-%m-%d")

    # Nạp 2 việc: 1 quá hạn (Đang làm), 1 chờ xác nhận (chưa quá hạn)
    db.tasks.extend([
        {
            "id": 50, "department": "Kỹ thuật", "title": "Việc quá hạn", "description": "",
            "assignee_employee_id": 107, "created_by_user_id": 6, "priority": "Cao",
            "due_date": yesterday, "status": "Đang làm", "progress_note": "", "review_note": "",
            "completed_at": None, "created_at": datetime.now(), "updated_at": datetime.now(),
        },
        {
            "id": 51, "department": "Kỹ thuật", "title": "Việc chờ duyệt", "description": "",
            "assignee_employee_id": 107, "created_by_user_id": 6, "priority": "Trung bình",
            "due_date": tomorrow, "status": "Chờ xác nhận", "progress_note": "", "review_note": "",
            "completed_at": None, "created_at": datetime.now(), "updated_at": datetime.now(),
        },
    ])

    # is_overdue chính xác & overview trả đúng overdue_tasks=1, pending_confirm_tasks=1
    dept_tasks = client.get("/api/tasks/department?overdue=true", headers=HEAD_IT_HDR).json()["data"]
    assert [t["id"] for t in dept_tasks] == [50]
    assert dept_tasks[0]["is_overdue"] is True

    ov = client.get("/api/department/me/overview", headers=HEAD_IT_HDR).json()["data"]
    assert ov["overdue_tasks"] == 1
    assert ov["pending_confirm_tasks"] == 1

    # Khi trưởng phòng 106 mất hiệu lực (đổi sang phòng khác):
    db.employees[106]["department"] = "Kinh doanh"
    assert client.get("/api/tasks/department", headers=HEAD_IT_HDR).status_code == 403

    # 1) Admin/HR vẫn xem được toàn bộ việc qua GET /api/tasks/all (nhân viên gọi bị 403)
    from urllib.parse import quote
    assert client.get("/api/tasks/all", headers=EMP_IT2_HDR).status_code == 403
    all_res = client.get(f"/api/tasks/all?department={quote('Kỹ thuật')}&limit=10&offset=0", headers=HR_HDR)
    assert all_res.status_code == 200
    assert all_res.json()["total"] == 2

    # 2) Nhân viên vẫn xem và cập nhật việc của mình bình thường
    mine_res = client.get("/api/tasks/mine", headers=EMP_IT2_HDR)
    assert mine_res.status_code == 200
    assert mine_res.json()["total"] == 2
    assert client.post("/api/tasks/50/progress", json={"status": "Chờ xác nhận", "progress_note": "Nộp xong"}, headers=EMP_IT2_HDR).status_code == 200
