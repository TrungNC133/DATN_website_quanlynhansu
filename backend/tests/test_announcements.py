"""
Kiểm thử Giai đoạn 3 — Thông báo chung (/api/announcements):
1. Không token -> 401; Nhân viên gọi POST/GET -> 403.
2. HR gửi toàn công ty ('all') bị 403 khi HR_CAN_ANNOUNCE_ALL = False; Validate tiêu đề/nội dung/phòng ban.
3. Gửi theo phòng ban chỉ tạo thông báo cho đúng phòng đó (loại người gửi, loại phòng khác & sysadmin).
4. Admin gửi toàn công ty -> sysadmin (không có hồ sơ NV) nhận được; nhân viên đã nghỉ việc không nhận; người gửi không tự nhận.
5. Lịch sử GET /api/announcements: Admin thấy tất cả, HR chỉ thấy của mình, đếm đúng recipient_count & read_count.
6. Xóa thông báo chung: xóa luôn toàn bộ notifications liên quan; HR không xóa được của Admin (403).
7. Giới hạn chống spam: tối đa 10 thông báo/người/giờ -> lần thứ 11 trả 429.
8. Nội dung chứa thẻ HTML được lưu và trả về nguyên dạng văn bản thuần.
"""
from datetime import datetime, timedelta
from typing import Any, Dict, List

import anyio
import jwt
import pytest
from fastapi import FastAPI

from backend.config import payroll_config
from backend.routers import (
    announcements as announcements_module,
    notifications as notifications_module,
)
from backend.services.auth_deps import JWT_ALGORITHM, JWT_SECRET
from backend.tests.test_rbac_all_routers import _RbacAsgiClient


def _hdr(user_id: int, role_id: int, role_name: str, username: str, employee_name: str = "") -> Dict[str, str]:
    token = jwt.encode(
        {
            "sub": str(user_id),
            "user_id": user_id,
            "role_id": role_id,
            "role_name": role_name,
            "username": username,
            "employee_name": employee_name or username,
        },
        JWT_SECRET,
        algorithm=JWT_ALGORITHM,
    )
    return {"Authorization": f"Bearer {token}"}


ADMIN_HDR = _hdr(1, 1, "Admin", "admin", "Giám đốc Admin")
SYSADMIN_HDR = _hdr(99, 1, "Admin", "sysadmin", "System Admin")
HR_HDR = _hdr(3, 2, "HR", "hr.user", "Chuyên viên HR")
EMP_IT_HDR = _hdr(6, 3, "Employee", "emp.it", "Nguyễn Văn IT")
EMP_SALE_HDR = _hdr(7, 3, "Employee", "emp.sale", "Trần Thị Sale")


class _FakeAnnouncementDB:
    def __init__(self) -> None:
        self.users = {
            1: {"id": 1, "username": "admin", "employee_name": "Giám đốc Admin", "role_id": 1, "department": "Ban Giám Đốc"},
            3: {"id": 3, "username": "hr.user", "employee_name": "Chuyên viên HR", "role_id": 2, "department": "Nhân sự"},
            6: {"id": 6, "username": "emp.it", "employee_name": "Nguyễn Văn IT", "role_id": 3, "department": "Kỹ thuật"},
            7: {"id": 7, "username": "emp.sale", "employee_name": "Trần Thị Sale", "role_id": 3, "department": "Kinh doanh"},
            8: {"id": 8, "username": "emp.quit", "employee_name": "NV Đã Nghỉ", "role_id": 3, "department": "Kỹ thuật"},
            99: {"id": 99, "username": "sysadmin", "employee_name": "System Admin", "role_id": 1, "department": ""},
        }
        self.employees = {
            10: {"id": 10, "user_id": 1, "full_name": "Giám đốc Admin", "department": "Ban Giám Đốc", "status": "Đang làm việc"},
            20: {"id": 20, "user_id": 3, "full_name": "Chuyên viên HR", "department": "Nhân sự", "status": "Đang làm việc"},
            30: {"id": 30, "user_id": 6, "full_name": "Nguyễn Văn IT", "department": "Kỹ thuật", "status": "Đang làm việc"},
            31: {"id": 31, "user_id": 7, "full_name": "Trần Thị Sale", "department": "Kinh doanh", "status": "Đang làm việc"},
            32: {"id": 32, "user_id": 8, "full_name": "NV Đã Nghỉ", "department": "Kỹ thuật", "status": "Đã nghỉ việc"},
        }
        self.departments = [
            {"id": 1, "name": "Ban Giám Đốc"},
            {"id": 2, "name": "Nhân sự"},
            {"id": 3, "name": "Kỹ thuật"},
            {"id": 4, "name": "Kinh doanh"},
        ]
        self.announcements: List[Dict[str, Any]] = []
        self.notifications: List[Dict[str, Any]] = []
        self._next_ann_id = 1
        self._next_notif_id = 1

    def connect(self):
        return _FakeConn(self)


class _FakeConn:
    def __init__(self, db: _FakeAnnouncementDB) -> None:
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
    def __init__(self, db: _FakeAnnouncementDB) -> None:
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

        if sl.startswith("select `name` from `departments`"):
            self._rows = [{"name": d["name"]} for d in self.db.departments]
            return

        if sl.startswith("select `id` from `departments` where `name` = %s"):
            hit = next((d for d in self.db.departments if d["name"] == params[0]), None)
            self._rows = [{"id": hit["id"]}] if hit else []
            return

        if sl.startswith("select distinct `department` from `employees`"):
            depts = sorted({
                e["department"] for e in self.db.employees.values()
                if e.get("department") and e.get("status") != "Đã nghỉ việc"
            })
            self._rows = [{"department": d} for d in depts]
            return

        if sl.startswith("select `id` from `employees` where `department` = %s"):
            hit = next(
                (e for e in self.db.employees.values() if e["department"] == params[0] and e.get("status") != "Đã nghỉ việc"),
                None,
            )
            self._rows = [{"id": hit["id"]}] if hit else []
            return

        if "from `users` u left join `employees` e" in sl and "select distinct u.`id`" in sl:
            uids = []
            for uid, u in self.db.users.items():
                emp = next((e for e in self.db.employees.values() if e["user_id"] == uid), None)
                if emp is None or emp.get("status") != "Đã nghỉ việc":
                    uids.append(uid)
            self._rows = [{"id": uid} for uid in sorted(uids)]
            return

        if "from `users` u inner join `employees` e" in sl and "select distinct u.`id`" in sl:
            dept = str(params[0])
            uids = []
            for e in self.db.employees.values():
                if e.get("status") == "Đã nghỉ việc":
                    continue
                u = self.db.users.get(e["user_id"])
                eff_dept = e.get("department") or (u.get("department") if u else "")
                if eff_dept == dept and u:
                    uids.append(u["id"])
            self._rows = [{"id": uid} for uid in sorted(set(uids))]
            return

        if "from `announcements`" in sl and "date_sub(now(), interval 1 hour)" in sl:
            uid = int(params[0])
            cutoff = datetime.now() - timedelta(hours=1)
            cnt = sum(1 for a in self.db.announcements if a["created_by"] == uid and a["created_at"] >= cutoff)
            self._rows = [{"cnt": cnt}]
            return

        if sl.startswith("insert into `announcements`"):
            title, body, target_type, target_value, created_by = params
            aid = self.db._next_ann_id
            self.db._next_ann_id += 1
            self.db.announcements.append({
                "id": aid,
                "title": title,
                "body": body,
                "target_type": target_type,
                "target_value": target_value,
                "created_by": int(created_by),
                "created_at": datetime.now(),
            })
            self.lastrowid = aid
            self.rowcount = 1
            return

        if sl.startswith("insert into `notifications`"):
            uid, title, body, rel_id, ann_id = params
            nid = self.db._next_notif_id
            self.db._next_notif_id += 1
            self.db.notifications.append({
                "id": nid,
                "user_id": int(uid),
                "type": "announcement",
                "title": title,
                "body": body,
                "link_page": "notifications",
                "related_type": "announcement",
                "related_id": int(rel_id),
                "announcement_id": int(ann_id),
                "is_read": 0,
                "created_at": datetime.now(),
                "read_at": None,
            })
            self.lastrowid = nid
            self.rowcount = 1
            return

        if "from `announcements` a" in sl and "group by a.`id`" in sl:
            filter_uid = int(params[0]) if params else None
            rows = []
            for a in self.db.announcements:
                if filter_uid is not None and a["created_by"] != filter_uid:
                    continue
                u = self.db.users.get(a["created_by"], {})
                linked = [n for n in self.db.notifications if n.get("announcement_id") == a["id"]]
                rows.append({
                    **a,
                    "creator_name": u.get("employee_name") or u.get("username") or "",
                    "recipient_count": len(linked),
                    "read_count": sum(1 for n in linked if n["is_read"] == 1),
                })
            rows.sort(key=lambda r: (r["created_at"], r["id"]), reverse=True)
            self._rows = rows
            return

        if sl.startswith("select `id`, `created_by` from `announcements` where `id` = %s"):
            aid = int(params[0])
            hit = next((a for a in self.db.announcements if a["id"] == aid), None)
            self._rows = [{"id": hit["id"], "created_by": hit["created_by"]}] if hit else []
            return

        if sl.startswith("delete from `notifications` where `announcement_id` = %s"):
            aid = int(params[0])
            before = len(self.db.notifications)
            self.db.notifications = [n for n in self.db.notifications if n.get("announcement_id") != aid]
            self.rowcount = before - len(self.db.notifications)
            return

        if sl.startswith("delete from `announcements` where `id` = %s"):
            aid = int(params[0])
            before = len(self.db.announcements)
            self.db.announcements = [a for a in self.db.announcements if a["id"] != aid]
            self.rowcount = before - len(self.db.announcements)
            return

        # Notifications read API support
        if "from `notifications`" in sl and sl.startswith("select count(*) as cnt"):
            uid = int(params[0])
            unread_only = "`is_read` = 0" in sl
            cnt = sum(1 for n in self.db.notifications if n["user_id"] == uid and (not unread_only or n["is_read"] == 0))
            self._rows = [{"cnt": cnt}]
            return

        if "from `notifications`" in sl and sl.startswith("select * from `notifications`"):
            uid = int(params[0])
            matched = [dict(n) for n in self.db.notifications if n["user_id"] == uid]
            self._rows = matched
            return

    def fetchone(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return list(self._rows)


@pytest.fixture
def ann_env(monkeypatch):
    async def _inline_run_sync(func, *args, **kwargs):
        return func(*args)

    monkeypatch.setattr(anyio.to_thread, "run_sync", _inline_run_sync)
    monkeypatch.setattr(payroll_config, "HR_CAN_ANNOUNCE_ALL", False)

    db = _FakeAnnouncementDB()
    monkeypatch.setattr(announcements_module, "get_db", db.connect)
    monkeypatch.setattr(notifications_module, "get_db", db.connect)

    app = FastAPI()
    app.include_router(announcements_module.router)
    app.include_router(notifications_module.router)
    client = _RbacAsgiClient(app)
    return client, db


def test_1_auth_and_hr_all_company_forbidden(ann_env):
    client, _db = ann_env

    # Không token -> 401
    assert client.get("/api/announcements").status_code == 401
    assert client.post(
        "/api/announcements",
        json={"title": "Test", "body": "Nội dung test", "target_type": "all"},
    ).status_code == 401

    # Nhân viên gọi POST/GET -> 403
    assert client.get("/api/announcements", headers=EMP_IT_HDR).status_code == 403
    assert client.post(
        "/api/announcements",
        json={"title": "Test", "body": "Nội dung test", "target_type": "department", "target_value": "Kỹ thuật"},
        headers=EMP_IT_HDR,
    ).status_code == 403

    # HR gửi toàn công ty khi HR_CAN_ANNOUNCE_ALL = False -> 403
    r_hr_all = client.post(
        "/api/announcements",
        json={"title": "Thông báo toàn công ty", "body": "Nội dung toàn công ty", "target_type": "all"},
        headers=HR_HDR,
    )
    assert r_hr_all.status_code == 403

    # Validate tiêu đề / nội dung / phòng ban không tồn tại
    assert client.post(
        "/api/announcements",
        json={"title": "AB", "body": "Nội dung hợp lệ", "target_type": "all"},
        headers=ADMIN_HDR,
    ).status_code == 422
    assert client.post(
        "/api/announcements",
        json={"title": "Hợp lệ", "body": "12", "target_type": "all"},
        headers=ADMIN_HDR,
    ).status_code == 422
    assert client.post(
        "/api/announcements",
        json={"title": "Hợp lệ", "body": "Nội dung hợp lệ", "target_type": "department", "target_value": "Phòng Ảo"},
        headers=HR_HDR,
    ).status_code == 400


def test_2_department_and_all_company_targeting_including_sysadmin(ann_env):
    client, db = ann_env

    # HR gửi cho phòng Kỹ thuật -> chỉ emp.it (6) nhận (emp.quit đã nghỉ việc không nhận, sysadmin & phòng khác không nhận)
    r_dept = client.post(
        "/api/announcements",
        json={
            "title": "Họp kỹ thuật tuần này",
            "body": "Vui lòng tham gia họp sprint lúc 9h sáng mai.",
            "target_type": "department",
            "target_value": "Kỹ thuật",
        },
        headers=HR_HDR,
    )
    assert r_dept.status_code == 201, r_dept.json()
    assert r_dept.json()["recipient_count"] == 1
    assert [n["user_id"] for n in db.notifications] == [6]

    # Admin gửi toàn công ty -> HR (3), emp.it (6), emp.sale (7), sysadmin (99) nhận; Admin (1) không tự nhận; emp.quit (8) không nhận
    db.notifications.clear()
    r_all = client.post(
        "/api/announcements",
        json={
            "title": "Lịch nghỉ lễ toàn công ty",
            "body": "Toàn thể công ty nghỉ lễ theo quy định nhà nước.",
            "target_type": "all",
        },
        headers=ADMIN_HDR,
    )
    assert r_all.status_code == 201, r_all.json()
    assert r_all.json()["recipient_count"] == 4
    assert sorted(n["user_id"] for n in db.notifications) == [3, 6, 7, 99]

    # sysadmin đọc được thông báo toàn công ty qua /api/notifications
    r_sys = client.get("/api/notifications", headers=SYSADMIN_HDR)
    assert r_sys.status_code == 200
    assert r_sys.json()["total"] == 1
    assert r_sys.json()["data"][0]["type"] == "announcement"


def test_3_history_delete_cascade_and_html_plain_text(ann_env):
    client, db = ann_env

    html_title = "<b>Thông báo</b> <script>alert(1)</script>"
    html_body = "<img src=x onerror=alert(1)> Nội dung văn bản thuần"

    r_admin = client.post(
        "/api/announcements",
        json={"title": html_title, "body": html_body, "target_type": "all"},
        headers=ADMIN_HDR,
    )
    assert r_admin.status_code == 201
    admin_ann_id = r_admin.json()["data"]["id"]

    r_hr = client.post(
        "/api/announcements",
        json={"title": "Thông báo HR", "body": "Nội dung phòng Kinh doanh", "target_type": "department", "target_value": "Kinh doanh"},
        headers=HR_HDR,
    )
    assert r_hr.status_code == 201
    hr_ann_id = r_hr.json()["data"]["id"]

    # Đánh dấu 1 thông báo của admin_ann_id là đã đọc để kiểm tra read_count
    for n in db.notifications:
        if n["announcement_id"] == admin_ann_id and n["user_id"] == 6:
            n["is_read"] = 1

    # Admin thấy cả 2; HR chỉ thấy 1 của mình
    hist_admin = client.get("/api/announcements", headers=ADMIN_HDR).json()["data"]
    assert len(hist_admin) == 2
    admin_row = next(a for a in hist_admin if a["id"] == admin_ann_id)
    assert admin_row["recipient_count"] == 4
    assert admin_row["read_count"] == 1
    # Nội dung HTML được lưu và trả nguyên dạng văn bản thuần
    assert admin_row["title"] == html_title
    assert admin_row["body"] == html_body

    hist_hr = client.get("/api/announcements", headers=HR_HDR).json()["data"]
    assert [a["id"] for a in hist_hr] == [hr_ann_id]

    # HR không thể xóa thông báo chung của Admin -> 403
    assert client.delete(f"/api/announcements/{admin_ann_id}", headers=HR_HDR).status_code == 403

    # Admin xóa thông báo chung -> xóa luôn 4 notifications liên quan
    del_res = client.delete(f"/api/announcements/{admin_ann_id}", headers=ADMIN_HDR)
    assert del_res.status_code == 200
    assert del_res.json()["deleted_notifications"] == 4
    assert all(n["announcement_id"] != admin_ann_id for n in db.notifications)
    # Thông báo của HR vẫn nguyên vẹn
    assert any(n["announcement_id"] == hr_ann_id for n in db.notifications)


def test_4_rate_limit_max_10_per_hour(ann_env):
    client, _db = ann_env

    for i in range(10):
        res = client.post(
            "/api/announcements",
            json={
                "title": f"Thông báo số {i + 1}",
                "body": f"Nội dung thông báo số {i + 1}",
                "target_type": "department",
                "target_value": "Kỹ thuật",
            },
            headers=HR_HDR,
        )
        assert res.status_code == 201, res.json()

    # Lần thứ 11 trong cùng 1 giờ -> 429 Too Many Requests
    res_11 = client.post(
        "/api/announcements",
        json={
            "title": "Thông báo thứ 11 vượt giới hạn",
            "body": "Sẽ bị chặn chống spam 429",
            "target_type": "department",
            "target_value": "Kỹ thuật",
        },
        headers=HR_HDR,
    )
    assert res_11.status_code == 429
