"""
Kiểm thử endpoint POST /api/candidates/ai-evaluate-batch (mock perform_ai_scoring):
- RBAC: không token -> 401, Nhân viên -> 403, Admin/HR -> 200.
- Xử lý đúng lô theo limit, trả remaining, bỏ qua ứng viên 'Đã tuyển dụng' và ứng viên thiếu CV/job_id.
- Khi perform_ai_scoring trả False (lỗi Gemini) -> ghi nhận failed, không tạo điểm giả.
"""
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List

import anyio
import jwt
from fastapi import FastAPI

from backend.routers import candidates as cand_router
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


class _FakeCandCursor:
    def __init__(self, rows: List[Dict[str, Any]]):
        self._all = rows
        self._rows: List[Dict[str, Any]] = []

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def execute(self, sql: str, params: Any = None):
        p = tuple(params) if isinstance(params, (list, tuple)) else ((params,) if params is not None else ())
        out = [r for r in self._all if r.get("status") != "Đã tuyển dụng"]
        if "and department = %s" in sql.lower() and p:
            out = [r for r in out if r.get("department") == p[0]]
        self._rows = sorted(out, key=lambda r: -int(r["id"]))

    def fetchall(self):
        return list(self._rows)


class _FakeCandConn:
    def __init__(self, rows: List[Dict[str, Any]]):
        self._rows = rows

    def cursor(self):
        return _FakeCandCursor(self._rows)

    def close(self):
        pass


def test_candidates_ai_evaluate_batch(monkeypatch, tmp_path: Path):
    async def _inline_run_sync(func, *args, **kwargs):
        return func(*args)

    monkeypatch.setattr(anyio.to_thread, "run_sync", _inline_run_sync)

    fake_cv = tmp_path / "cv_test.pdf"
    fake_cv.write_bytes(b"%PDF-1.4 test")

    rows = [
        {"id": 1, "job_id": 10, "department": "IT", "status": "Chờ phê duyệt", "ai_status": "Chờ phân tích", "ai_score": None, "cv_url": "ok.pdf"},
        {"id": 2, "job_id": 10, "department": "IT", "status": "Chờ phê duyệt", "ai_status": "Lỗi phân tích", "ai_score": None, "cv_url": "ok.pdf"},
        {"id": 3, "job_id": 10, "department": "IT", "status": "Chờ phê duyệt", "ai_status": "Chờ phân tích", "ai_score": None, "cv_url": "ok.pdf"},
        {"id": 4, "job_id": 10, "department": "IT", "status": "Chờ phê duyệt", "ai_status": "Đã chấm xong", "ai_score": 82, "cv_url": "ok.pdf"},
        {"id": 5, "job_id": None, "department": "IT", "status": "Chờ phê duyệt", "ai_status": "Chờ phân tích", "ai_score": None, "cv_url": None},
        {"id": 6, "job_id": 10, "department": "IT", "status": "Đã tuyển dụng", "ai_status": "Chờ phân tích", "ai_score": None, "cv_url": "ok.pdf"},
    ]

    monkeypatch.setattr(cand_router, "get_db", lambda: _FakeCandConn(rows))
    monkeypatch.setattr(
        cand_router,
        "resolve_private_cv_path",
        lambda url: fake_cv if url == "ok.pdf" else None,
    )

    # Mock: id=2 lỗi Gemini -> False; id=3 và id=1 -> True
    scored_ids: List[int] = []

    def _fake_score(cid: int) -> bool:
        scored_ids.append(cid)
        return cid != 2

    monkeypatch.setattr(cand_router, "perform_ai_scoring", _fake_score)

    app = FastAPI()
    app.include_router(cand_router.router)
    client = _RbacAsgiClient(app)

    # RBAC
    assert client.post("/api/candidates/ai-evaluate-batch", json={}).status_code == 401
    assert client.post("/api/candidates/ai-evaluate-batch", json={}, headers=EMP_HDR).status_code == 403

    # HR chạy lô limit=2 trên 3 ứng viên hợp lệ (id 3, 2, 1; id 4 đã chấm, id 5 thiếu CV/job, id 6 đã tuyển)
    res = client.post("/api/candidates/ai-evaluate-batch", json={"limit": 2}, headers=HR_HDR)
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["processed"] == 2
    assert data["succeeded"] == 1
    assert data["failed"] == 1
    assert data["remaining"] == 1
    assert data["skipped_no_cv"] == 1
    assert scored_ids == [3, 2]
