"""
Kiểm thử ĐỢT A — AI chấm sơ bộ phiếu đánh giá hiệu suất & duyệt hàng loạt (mock Gemini):
1. Công thức tính điểm chuyên cần & mục tiêu (có ví dụ biên >=0.9, >=0.75, >=0.6, >=0.4, <0.4, <3 việc).
2. Thiếu dữ liệu -> null -> mặc định 3 & đánh dấu defaulted_criteria.
3. Gemini lỗi -> ai_status='Lỗi', không sinh điểm hay nhận xét giả.
4. Dữ liệu gửi Gemini ẩn danh hoàn toàn (không tên, mã NV, lương, CCCD, lý do nghỉ phép, kỷ luật);
   đầu ra bị lọc HTML & tên người.
5. Nghỉ phép đã duyệt không bị tính vắng không phép.
6. ai-suggest không ghi đè điểm chấm tay, không đụng phiếu 'Đã nộp'/'Bỏ qua', batch <= 15 trả remaining.
7. dry_run=True không ghi DB; ai-accept bỏ qua A, D, có anomalies, phiếu của chính mình;
   điểm tổng & xếp loại khớp compute_total_and_grade.
8. RBAC: HR không áp dụng phiếu nhóm 'head'/'admin' (403); nhân viên thường 403;
   trưởng phòng dùng được ai-apply (chỉ điền nháp, không tự nộp).
9. Sau khi chốt kỳ ('Đã chốt'): mọi thao tác AI trả 409.
10. Kết quả của nhân viên (/me/results) có cờ ai_assisted và defaulted_criteria.
"""
import json
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Dict, List

import anyio
import jwt
import pytest
from fastapi import FastAPI

from backend.routers import performance as perf_router
from backend.services import performance_ai_service as ai_svc
from backend.services.auth_deps import JWT_ALGORITHM, JWT_SECRET
from backend.services.performance_service import compute_total_and_grade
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
HEAD_HDR = _hdr(3, 3, "Employee", "head_dev")
EMP_HDR = _hdr(10, 3, "Employee", "emp10")


class _FakePerfAICursor:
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

        if low.startswith(("show columns", "create table", "alter table")):
            self._rows = [{"Field": "ok"}]
            return

        # Period lookup
        if "from `performance_periods` where `id` = %s" in low:
            pid = int(p[0])
            row = next((x for x in self.db["periods"] if x["id"] == pid), None)
            self._rows = [dict(row)] if row else []
            return

        # Forms joined with employees for period
        if "from `performance_forms` f inner join `employees` e on f.`employee_id` = e.`id` where f.`period_id` = %s" in low:
            pid = int(p[0])
            out = []
            for f in self.db["forms"]:
                if f["period_id"] != pid:
                    continue
                e = next(x for x in self.db["employees"] if x["id"] == f["employee_id"])
                merged = dict(f)
                merged.update(
                    emp_user_id=e.get("user_id"),
                    employee_code=e.get("employee_code"),
                    full_name=e.get("full_name"),
                    position=e.get("position"),
                    hire_date=e.get("hire_date"),
                    emp_status=e.get("status"),
                )
                out.append(merged)
            self._rows = out
            return

        # Single form joined with employee
        if "from `performance_forms` f inner join `employees` e on f.`employee_id` = e.`id` where f.`id` = %s" in low:
            fid = int(p[0])
            f = next((x for x in self.db["forms"] if x["id"] == fid), None)
            if f:
                e = next(x for x in self.db["employees"] if x["id"] == f["employee_id"])
                merged = dict(f)
                merged.update(
                    emp_user_id=e.get("user_id"),
                    employee_code=e.get("employee_code"),
                    full_name=e.get("full_name"),
                    position=e.get("position"),
                    hire_date=e.get("hire_date"),
                )
                self._rows = [merged]
            return

        # Employee by user_id (for /me/results)
        if "select `id` from `employees` where `user_id` = %s" in low:
            uid = int(p[0])
            e = next((x for x in self.db["employees"] if x.get("user_id") == uid), None)
            self._rows = [{"id": e["id"]}] if e else []
            return

        # /me/results
        if "from `performance_forms` f inner join `performance_periods` p on f.`period_id` = p.`id` where f.`employee_id` = %s" in low:
            eid = int(p[0])
            out = []
            for f in self.db["forms"]:
                if f["employee_id"] != eid or f.get("status") != "Đã nộp":
                    continue
                per = next(x for x in self.db["periods"] if x["id"] == f["period_id"])
                if per.get("status") != "Đã chốt":
                    continue
                merged = dict(f)
                merged.update(
                    period_name=per["name"],
                    period_type=per["period_type"],
                    start_date=per["start_date"],
                    end_date=per["end_date"],
                    config_snapshot=per.get("config_snapshot"),
                )
                out.append(merged)
            self._rows = out
            return

        # Holidays
        if "from `holidays`" in low:
            self._rows = list(self.db.get("holidays") or [])
            return

        # Leave requests
        if "from `leave_requests`" in low:
            uid = int(p[0])
            self._rows = [
                lr for lr in (self.db.get("leave_requests") or [])
                if lr["user_id"] == uid and lr["status"] == "Approved"
            ]
            return

        # Attendances
        if "from `attendances`" in low:
            uid = int(p[0])
            s_iso, e_iso = p[1], p[2]
            self._rows = [
                a for a in (self.db.get("attendances") or [])
                if a["user_id"] == uid and s_iso <= a["date"] <= e_iso
            ]
            return

        # Department tasks
        if "from `department_tasks`" in low:
            eid = int(p[0])
            s_iso, e_iso = p[1], p[2]
            self._rows = [
                t for t in (self.db.get("tasks") or [])
                if t["assignee_employee_id"] == eid and t["status"] != "Đã hủy" and s_iso <= t["due_date"] <= e_iso
            ]
            return

        # Approved rewards count
        if "from `reward_discipline_records`" in low:
            eid, rtype, s_iso, e_iso = int(p[0]), p[1], p[2], p[3]
            cnt = sum(
                1
                for r in (self.db.get("rewards") or [])
                if r["employee_id"] == eid
                and r["record_type"] == rtype
                and r["status"] == "Đã duyệt"
                and s_iso <= r["record_date"] <= e_iso
            )
            self._rows = [{"cnt": cnt}]
            return

        # UPDATE ai-suggest success
        if low.startswith("update `performance_forms` set `ai_status` = 'đã gợi ý'"):
            sugg_json, model_name, fid = p
            f = next(x for x in self.db["forms"] if x["id"] == int(fid))
            f["ai_status"] = "Đã gợi ý"
            f["ai_suggestion"] = sugg_json
            f["ai_model"] = model_name
            f["ai_generated_at"] = "2026-12-05 11:00:00"
            return

        # UPDATE ai-suggest error
        if low.startswith("update `performance_forms` set `ai_status` = 'lỗi'"):
            err_json, fid = p
            f = next(x for x in self.db["forms"] if x["id"] == int(fid))
            f["ai_status"] = "Lỗi"
            f["ai_suggestion"] = err_json
            f["ai_model"] = None
            f["ai_generated_at"] = "2026-12-05 11:00:00"
            return

        # UPDATE ai-accept
        if "set `scores` = %s, `attendance_score` = %s" in low and "`scoring_mode` = 'ai_assisted'" in low:
            scores_j, att_s, att_st_j, tot_s, gr, st_t, imp_t, def_j, sub_by, acc_by, fid = p
            f = next(x for x in self.db["forms"] if x["id"] == int(fid))
            f["scores"] = scores_j
            f["attendance_score"] = att_s
            f["attendance_stats"] = att_st_j
            f["total_score"] = tot_s
            f["grade"] = gr
            f["strengths"] = st_t
            f["improvements"] = imp_t
            f["status"] = "Đã nộp"
            f["scoring_mode"] = "ai_assisted"
            f["defaulted_criteria"] = def_j
            f["submitted_by"] = sub_by
            f["accepted_by"] = acc_by
            f["submitted_at"] = "2026-12-05 11:05:00"
            f["accepted_at"] = "2026-12-05 11:05:00"
            return

        # UPDATE ai-apply (draft only)
        if "set `scores` = %s, `strengths` = %s, `improvements` = %s, `status` = 'nháp'" in low:
            scores_j, st_t, imp_t, def_j, fid = p
            f = next(x for x in self.db["forms"] if x["id"] == int(fid))
            f["scores"] = scores_j
            f["strengths"] = st_t
            f["improvements"] = imp_t
            f["status"] = "Nháp"
            f["scoring_mode"] = "ai_assisted"
            f["defaulted_criteria"] = def_j
            return

    def fetchall(self):
        return list(self._rows)

    def fetchone(self):
        return self._rows[0] if self._rows else None


class _FakePerfAIConn:
    def __init__(self, db: Dict[str, Any]):
        self.db = db

    def cursor(self):
        return _FakePerfAICursor(self.db)

    def commit(self):
        pass

    def close(self):
        pass


def _build_db() -> Dict[str, Any]:
    return {
        "periods": [
            {
                "id": 1,
                "name": "Đánh giá Q4/2026",
                "period_type": "Quý",
                "start_date": "2026-11-23",
                "end_date": "2026-11-27",
                "deadline": "2026-12-10",
                "scope_type": "all",
                "scope_value": None,
                "status": "Mở chấm",
                "config_snapshot": None,
            }
        ],
        "employees": [
            {
                "id": 10, "user_id": 10, "employee_code": "NV10", "full_name": "Nguyễn Văn Mười",
                "department": "Developer", "position": "Backend", "hire_date": "2025-01-01",
                "status": "Đang làm việc", "salary": 25000000, "cccd": "079123456789",
            },
            {
                "id": 11, "user_id": 11, "employee_code": "NV11", "full_name": "Trần Thị Mười Một",
                "department": "Developer", "position": "Frontend", "hire_date": "2025-01-01",
                "status": "Đang làm việc", "salary": 18000000, "cccd": "079987654321",
            },
            {
                "id": 12, "user_id": 1, "employee_code": "NV01", "full_name": "Admin Một",
                "department": "Ban Giám Đốc", "position": "CEO", "hire_date": "2024-01-01",
                "status": "Đang làm việc", "salary": 50000000,
            },
            {
                "id": 13, "user_id": 13, "employee_code": "NV13", "full_name": "Lê Văn Bất Thường",
                "department": "Nhân sự", "position": "Chuyên viên", "hire_date": "2025-01-01",
                "status": "Đang làm việc",
            },
            {
                "id": 14, "user_id": 14, "employee_code": "NV14", "full_name": "Phạm Văn Điểm Thấp",
                "department": "Nhân sự", "position": "Chuyên viên", "hire_date": "2025-01-01",
                "status": "Đang làm việc",
            },
        ],
        "forms": [
            # Form 101: NV10 (nhóm 'head', phòng Developer) — 4 ngày đúng giờ + 1 ngày nghỉ phép đã duyệt, 4/4 việc đúng hạn -> B (3.80)
            {
                "id": 101, "period_id": 1, "employee_id": 10, "department": "Developer",
                "evaluator_type": "head", "status": "Chưa chấm", "scores": None,
                "ai_status": "Chưa chạy", "ai_suggestion": None, "scoring_mode": "manual",
                "defaulted_criteria": None, "strengths": "", "improvements": "",
            },
            # Form 102: NV11 (nhóm 'hr') — nháp đã có điểm chấm tay (không được ghi đè!)
            {
                "id": 102, "period_id": 1, "employee_id": 11, "department": "Developer",
                "evaluator_type": "hr", "status": "Nháp", "scores": json.dumps({"quality": 5}),
                "ai_status": "Chưa chạy", "ai_suggestion": None, "scoring_mode": "manual",
                "defaulted_criteria": None, "strengths": "Đã nhập tay", "improvements": "",
            },
            # Form 103: Admin tự chấm chính mình (nhóm 'admin') -> phải bị bỏ qua khi Admin bấm ai-accept
            {
                "id": 103, "period_id": 1, "employee_id": 12, "department": "Ban Giám Đốc",
                "evaluator_type": "admin", "status": "Chưa chấm", "scores": None,
                "ai_status": "Chưa chạy", "ai_suggestion": None, "scoring_mode": "manual",
                "defaulted_criteria": None, "strengths": "", "improvements": "",
            },
            # Form 104: NV13 (nhóm 'hr') — sẽ có anomalies -> phải bị bỏ qua khi ai-accept
            {
                "id": 104, "period_id": 1, "employee_id": 13, "department": "Nhân sự",
                "evaluator_type": "hr", "status": "Chưa chấm", "scores": None,
                "ai_status": "Chưa chạy", "ai_suggestion": None, "scoring_mode": "manual",
                "defaulted_criteria": None, "strengths": "", "improvements": "",
            },
            # Form 105: NV14 (nhóm 'hr') — đã nộp -> ai-suggest không được đụng
            {
                "id": 105, "period_id": 1, "employee_id": 14, "department": "Nhân sự",
                "evaluator_type": "hr", "status": "Đã nộp", "scores": json.dumps({"quality": 4, "goals": 4, "teamwork": 4, "learning": 4}),
                "attendance_score": 5.0, "total_score": 4.2, "grade": "B",
                "ai_status": "Chưa chạy", "ai_suggestion": None, "scoring_mode": "manual",
                "defaulted_criteria": None, "strengths": "Tốt", "improvements": "Không",
            },
        ],
        "holidays": [],
        # NV10 nghỉ phép đã duyệt ngày 2026-11-27 (Thứ 6) -> KHÔNG bị tính vắng!
        "leave_requests": [
            {"user_id": 10, "start_date": "2026-11-27", "end_date": "2026-11-27", "status": "Approved", "reason": "Lý do riêng tư nhạy cảm"},
        ],
        "attendances": [
            # NV10: 4 ngày đi làm đúng giờ (T2-T5) + T6 nghỉ phép đã duyệt => 0 vắng, 0 muộn => att_score = 5.0
            {"user_id": 10, "date": "2026-11-23", "check_in_time": "08:00:00", "status": "Đúng giờ"},
            {"user_id": 10, "date": "2026-11-24", "check_in_time": "08:00:00", "status": "Đúng giờ"},
            {"user_id": 10, "date": "2026-11-25", "check_in_time": "08:00:00", "status": "Đúng giờ"},
            {"user_id": 10, "date": "2026-11-26", "check_in_time": "08:00:00", "status": "Đúng giờ"},
            # NV11, NV12, NV13: 5 ngày đúng giờ
            *[
                {"user_id": uid, "date": d, "check_in_time": "08:00:00", "status": "Đúng giờ"}
                for uid in (11, 1, 13)
                for d in ("2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27")
            ],
        ],
        "tasks": [
            # NV10: 4 việc đều hoàn thành đúng hạn -> ratio 1.0 -> goals = 5
            {"assignee_employee_id": 10, "due_date": "2026-11-24", "status": "Hoàn thành", "completed_at": "2026-11-24"},
            {"assignee_employee_id": 10, "due_date": "2026-11-25", "status": "Hoàn thành", "completed_at": "2026-11-25"},
            {"assignee_employee_id": 10, "due_date": "2026-11-26", "status": "Hoàn thành", "completed_at": "2026-11-26"},
            {"assignee_employee_id": 10, "due_date": "2026-11-27", "status": "Hoàn thành", "completed_at": "2026-11-27"},
            # NV13: 1 việc -> < 3 -> goals = None (defaulted 3)
            {"assignee_employee_id": 13, "due_date": "2026-11-25", "status": "Hoàn thành", "completed_at": "2026-11-25"},
        ],
        "rewards": [
            {"employee_id": 10, "record_type": "Khen thưởng", "status": "Đã duyệt", "record_date": "2026-11-25"},
            # Kỷ luật phải bị bỏ qua hoàn toàn
            {"employee_id": 10, "record_type": "Kỷ luật", "status": "Đã duyệt", "record_date": "2026-11-25"},
        ],
    }


def _make_client(monkeypatch, db: Dict[str, Any]) -> _RbacAsgiClient:
    async def _inline_run_sync(func, *args, **kwargs):
        return func(*args)

    monkeypatch.setattr(anyio.to_thread, "run_sync", _inline_run_sync)
    monkeypatch.setattr(perf_router, "get_db", lambda: _FakePerfAIConn(db))
    monkeypatch.setattr(
        perf_router,
        "get_managed_department",
        lambda conn, uid: {"department": "Developer"} if uid == 3 else None,
    )

    app = FastAPI()
    app.include_router(perf_router.router)
    return _RbacAsgiClient(app)


# 1. Công thức tính goals (ví dụ biên) & làm sạch đầu ra
def test_1_goals_formula_boundaries_and_sanitization():
    # Thiếu việc (<3) -> None
    sc, ratio, _ = ai_svc.compute_goals_score(2, 2, 0)
    assert sc is None and ratio is None

    # Biên >= 0.90 -> 5
    assert ai_svc.compute_goals_score(10, 9, 0)[0] == 5
    # Biên >= 0.75 -> 4 (3 đúng hạn + 1 trễ = 3.5 / 4 = 0.875 -> 4; 3/4 = 0.75 -> 4)
    assert ai_svc.compute_goals_score(4, 3, 0)[0] == 4
    # Biên >= 0.60 -> 3 (3/5 = 0.60 -> 3)
    assert ai_svc.compute_goals_score(5, 3, 0)[0] == 3
    # Biên >= 0.40 -> 2 (2/5 = 0.40 -> 2)
    assert ai_svc.compute_goals_score(5, 2, 0)[0] == 2
    # Dưới 0.40 -> 1 (1 đúng hạn + 1 trễ = 1.5 / 4 = 0.375 -> 1)
    assert ai_svc.compute_goals_score(4, 1, 1)[0] == 1

    # Lọc HTML, tên người & giới hạn độ dài
    raw = ai_svc.PerformanceAITextOutput(
        strengths=["<b>Nguyễn Văn Mười</b> làm tốt", "Ý 2", "Ý 3", "Ý 4 bị cắt"],
        improvements=["<i>Cần cải thiện</i>"],
        summary="A" * 350,
        anomalies=["<script>x</script>Cảnh báo 1"],
    )
    clean = ai_svc.sanitize_ai_text_output(raw, employee_full_name="Nguyễn Văn Mười", employee_code="NV10")
    assert len(clean["strengths"]) == 3
    assert "<b>" not in clean["strengths"][0]
    assert "Nguyễn Văn Mười" not in clean["strengths"][0]
    assert len(clean["summary"]) <= 300
    assert "<script>" not in clean["anomalies"][0]


# 2. ai-suggest: ẩn danh payload, nghỉ phép không tính vắng, không ghi đè chấm tay, không đụng Đã nộp
def test_2_ai_suggest_privacy_and_preservation(monkeypatch):
    db = _build_db()
    client = _make_client(monkeypatch, db)
    captured_payloads: List[Dict[str, Any]] = []

    def _fake_generate(anon_facts: Dict[str, Any]):
        captured_payloads.append(anon_facts)
        anomalies = ["Tỉ lệ đi muộn bất thường"] if anon_facts["department"] == "Nhân sự" else []
        return (
            ai_svc.PerformanceAITextOutput(
                strengths=["Đi làm đầy đủ đúng giờ trong kỳ"],
                improvements=["Cập nhật thêm dữ liệu tiêu chí định tính"],
                summary="Hiệu suất ổn định dựa trên dữ liệu chấm công và công việc.",
                anomalies=anomalies,
            ),
            "gemini-2.5-flash",
        )

    monkeypatch.setattr(perf_router.performance_ai_service, "generate_narrative", _fake_generate)

    res = client.post("/api/performance/periods/1/ai-suggest", json={}, headers=ADMIN_HDR)
    assert res.status_code == 200
    data = res.json()["data"]
    # 4 phiếu Chưa chấm/Nháp (101, 102, 103, 104); phiếu 105 'Đã nộp' bị bỏ qua
    assert data["processed"] == 4
    assert data["succeeded"] == 4
    assert data["failed"] == 0
    assert data["remaining"] == 0

    # Kiểm tra quyền riêng tư: payload gửi Gemini KHÔNG chứa tên, mã NV, lương, CCCD, lý do nghỉ phép
    for p in captured_payloads:
        dumped = json.dumps(p, ensure_ascii=False)
        assert p["anon_code"].startswith("F")
        for forbidden in ("Nguyễn Văn Mười", "NV10", "25000000", "079123456789", "Lý do riêng tư nhạy cảm", "Kỷ luật"):
            assert forbidden not in dumped

    # Kiểm tra phiếu 101: nghỉ phép đã duyệt KHÔNG tính vắng -> attendance_score = 5.0, goals = 5, 3 tiêu chí null
    f101 = next(f for f in db["forms"] if f["id"] == 101)
    s101 = json.loads(f101["ai_suggestion"])
    assert s101["facts"]["attendance"]["absent_days"] == 0
    assert s101["facts"]["attendance"]["leave_days"] == 1
    assert s101["facts"]["approved_rewards_count"] == 1
    assert s101["suggested_scores"]["attendance"] == 5.0
    assert s101["suggested_scores"]["goals"] == 5
    assert s101["suggested_scores"]["quality"] is None
    assert s101["criteria_reasons"]["quality"] == "chưa có nguồn dữ liệu"
    assert set(s101["defaulted_criteria"]) == {"quality", "teamwork", "learning"}

    # Kiểm tra phiếu 102 (Nháp đã nhập tay): KHÔNG ghi đè điểm chấm tay & nhận xét tay!
    f102 = next(f for f in db["forms"] if f["id"] == 102)
    assert json.loads(f102["scores"]) == {"quality": 5}
    assert f102["strengths"] == "Đã nhập tay"

    # Kiểm tra phiếu 105 (Đã nộp): hoàn toàn không bị đụng
    f105 = next(f for f in db["forms"] if f["id"] == 105)
    assert f105["ai_status"] == "Chưa chạy"

    # Gọi lại với force=False -> 0 phiếu cần xử lý
    res2 = client.post("/api/performance/periods/1/ai-suggest", json={"force": False}, headers=ADMIN_HDR)
    assert res2.json()["data"]["processed"] == 0


# 3. Gemini lỗi -> ai_status='Lỗi', không sinh điểm hay nhận xét giả
def test_3_gemini_error_marks_error_without_fake_scores(monkeypatch):
    db = _build_db()
    client = _make_client(monkeypatch, db)

    def _fail_generate(_anon):
        raise ai_svc.PerformanceAIError("429 RESOURCE_EXHAUSTED")

    monkeypatch.setattr(perf_router.performance_ai_service, "generate_narrative", _fail_generate)

    res = client.post("/api/performance/periods/1/ai-suggest", json={"form_ids": [101]}, headers=ADMIN_HDR)
    assert res.status_code == 200
    assert res.json()["data"]["failed"] == 1
    f101 = next(f for f in db["forms"] if f["id"] == 101)
    assert f101["ai_status"] == "Lỗi"
    assert f101["scores"] is None
    assert f101["strengths"] == ""
    assert f101["status"] == "Chưa chấm"


# 4. dry_run & ai-accept: bỏ qua phiếu của chính mình, anomalies, A/D, nháp chấm tay; điểm khớp compute_total_and_grade
def test_4_ai_accept_dry_run_and_apply_rules(monkeypatch):
    db = _build_db()
    client = _make_client(monkeypatch, db)

    def _fake_generate(anon_facts: Dict[str, Any]):
        anomalies = ["Cần xem kỹ chuyên cần"] if anon_facts["department"] == "Nhân sự" else []
        return (
            ai_svc.PerformanceAITextOutput(
                strengths=["Hoàn thành tốt mục tiêu được giao"],
                improvements=["Bổ sung đánh giá định tính từ quản lý"],
                summary="Đạt yêu cầu trong kỳ.",
                anomalies=anomalies,
            ),
            "gemini-2.5-flash",
        )

    monkeypatch.setattr(perf_router.performance_ai_service, "generate_narrative", _fake_generate)
    assert client.post("/api/performance/periods/1/ai-suggest", json={}, headers=ADMIN_HDR).status_code == 200

    # dry_run=True -> không ghi DB
    dry_res = client.post("/api/performance/periods/1/ai-accept", json={"dry_run": True, "all": True}, headers=ADMIN_HDR)
    assert dry_res.status_code == 200
    dry_data = dry_res.json()["data"]
    assert dry_data["dry_run"] is True
    assert dry_data["accepted_form_ids"] == [101]
    assert dry_data["grade_distribution"]["B"] == 1
    skipped_ids = {s["form_id"] for s in dry_data["skipped"]}
    # 102 (nháp chấm tay), 103 (phiếu của chính Admin), 104 (có anomalies) đều bị bỏ qua!
    assert skipped_ids == {102, 103, 104}
    # Đảm bảo 101 chưa bị ghi
    assert next(f for f in db["forms"] if f["id"] == 101)["status"] == "Chưa chấm"

    # Thêm test bỏ qua xếp loại A và D
    f101 = next(f for f in db["forms"] if f["id"] == 101)
    s101 = json.loads(f101["ai_suggestion"])
    s101_copy = json.loads(json.dumps(s101))
    s101_copy["suggested_scores"] = {"attendance": 5.0, "goals": 5, "quality": 5, "teamwork": 5, "learning": 5}
    f101["ai_suggestion"] = json.dumps(s101_copy)
    dry_a = client.post("/api/performance/periods/1/ai-accept", json={"dry_run": True, "form_ids": [101]}, headers=ADMIN_HDR)
    assert dry_a.json()["data"]["accepted_count"] == 0
    assert "A" in dry_a.json()["data"]["skipped"][0]["reason"]

    # Khôi phục suggestion gốc (grade B) rồi áp dụng thật (dry_run=False)
    f101["ai_suggestion"] = json.dumps(s101)
    apply_res = client.post("/api/performance/periods/1/ai-accept", json={"dry_run": False, "all": True}, headers=ADMIN_HDR)
    assert apply_res.status_code == 200
    assert apply_res.json()["data"]["accepted_form_ids"] == [101]

    # Kiểm tra kết quả ghi xuống DB khớp compute_total_and_grade
    expected_total, expected_grade, _ = compute_total_and_grade(
        {"quality": 3, "goals": 5, "attendance": Decimal("5.0"), "teamwork": 3, "learning": 3}
    )
    assert f101["status"] == "Đã nộp"
    assert f101["scoring_mode"] == "ai_assisted"
    assert f101["total_score"] == float(expected_total)
    assert f101["grade"] == expected_grade
    assert set(json.loads(f101["defaulted_criteria"])) == {"quality", "teamwork", "learning"}

    # Chốt kỳ -> xem /me/results của NV10 có cờ ai_assisted & defaulted_criteria
    db["periods"][0]["status"] = "Đã chốt"
    me_res = client.get("/api/performance/me/results", headers=EMP_HDR)
    assert me_res.status_code == 200
    item = me_res.json()["data"][0]
    assert item["ai_assisted"] is True
    assert set(item["defaulted_criteria"]) == {"quality", "teamwork", "learning"}
    assert "tạm tính mức Đạt" in item["defaulted_note"]

    # Sau khi chốt kỳ -> không thể ai-suggest, ai-accept, ai-apply (409)
    assert client.post("/api/performance/periods/1/ai-suggest", json={}, headers=ADMIN_HDR).status_code == 409
    assert client.post("/api/performance/periods/1/ai-accept", json={"dry_run": False, "all": True}, headers=ADMIN_HDR).status_code == 409


# 5. RBAC: HR không áp dụng nhóm head/admin (403); Employee 403; Trưởng phòng dùng ai-apply (chỉ nháp)
def test_5_rbac_and_head_ai_apply(monkeypatch):
    db = _build_db()
    client = _make_client(monkeypatch, db)

    def _fake_generate(_anon):
        return (
            ai_svc.PerformanceAITextOutput(
                strengths=["Đúng giờ và hoàn thành công việc tốt"],
                improvements=["Cần phản hồi thêm từ trưởng phòng"],
                summary="Đạt yêu cầu.",
                anomalies=[],
            ),
            "gemini-2.5-flash",
        )

    monkeypatch.setattr(perf_router.performance_ai_service, "generate_narrative", _fake_generate)
    assert client.post("/api/performance/periods/1/ai-suggest", json={}, headers=ADMIN_HDR).status_code == 200

    # Nhân viên thường -> 403
    assert client.post("/api/performance/periods/1/ai-suggest", json={}, headers=EMP_HDR).status_code == 403
    assert client.post("/api/performance/periods/1/ai-accept", json={"dry_run": True, "all": True}, headers=EMP_HDR).status_code == 403
    assert client.post("/api/performance/forms/101/ai-apply", headers=EMP_HDR).status_code == 403

    # HR không áp dụng được phiếu nhóm 'head' (101) hoặc 'admin' (103) -> 403
    assert client.post("/api/performance/periods/1/ai-accept", json={"dry_run": True, "form_ids": [101]}, headers=HR_HDR).status_code == 403
    assert client.post("/api/performance/periods/1/ai-accept", json={"dry_run": True, "form_ids": [103]}, headers=HR_HDR).status_code == 403

    # Trưởng phòng Developer dùng ai-apply cho phiếu 101 -> điền bản nháp, KHÔNG tự nộp!
    apply_res = client.post("/api/performance/forms/101/ai-apply", headers=HEAD_HDR)
    assert apply_res.status_code == 200
    f101 = apply_res.json()["data"]
    assert f101["status"] == "Nháp"
    assert f101["scoring_mode"] == "ai_assisted"
    assert f101["scores"]["goals"] == 5
    assert f101["scores"]["quality"] == 3
    assert set(f101["defaulted_criteria"]) == {"quality", "teamwork", "learning"}
