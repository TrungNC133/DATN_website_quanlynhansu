"""
Kiểm thử Giai đoạn 1 — Bảo vệ CV ứng viên (Backend):
1. Sau khi nộp CV, GET /uploads/cvs/<file> và /private_uploads/cvs/<file> không token đều trả 404.
2. GET /api/candidates/{id}/cv: không token 401; Employee 403; HR 200 (đúng Content-Type, Content-Disposition inline
   không lộ tên người, X-Content-Type-Options: nosniff, Cache-Control: private, no-store, ghi logger.info);
   Admin 200; id không tồn tại 404; ứng viên không có CV 404.
3. Path traversal (../, %2e%2e, đường dẫn tuyệt đối trong DB) không đọc được file ngoài PRIVATE_CV_DIR (404).
4. Nộp .exe đổi đuôi .pdf bị từ chối (400); file quá lớn bị 413; tên file trên đĩa là UUID không chứa tên gốc;
   vượt 10 lượt/giờ/IP bị 429.
5. /uploads/avatars/... và /uploads/branding/... vẫn truy cập công khai 200; logo ở /api/settings/public tải được không cần token.
6. Response danh sách/chi tiết ứng viên không chứa cv_url/cvUrl thô, có has_cv (True/False).
7. AI chấm điểm và re-score đọc đúng CV từ thư mục riêng tư (giả lập Gemini).
8. Script migrate_cv_private: --dry-run không đổi gì; --apply chuyển đúng, giữ file gốc, phát hiện file mồ côi & thiếu file, chạy lại idempotent.
"""
import io
import logging
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

import anyio
import jwt
import pytest
from PIL import Image

from backend.config import payroll_config
from backend.main import app as main_app
from backend.routers import candidates as candidates_module
from backend.routers import settings as settings_module
from backend.scripts.migrate_cv_private import migrate_cvs
from backend.services import cv_storage
from backend.services.auth_deps import JWT_ALGORITHM, JWT_SECRET
from backend.services.scoring import CVEvaluation, MustHaveItem, Scores
from backend.tests.test_payroll import _AsgiResponse


class _CvAsgiResponse(_AsgiResponse):
    def __init__(self, status_code: int, body: bytes, headers: Dict[str, str]):
        super().__init__(status_code, body)
        self.headers = headers


class _CvAsgiClient:
    def __init__(self, app):
        self.app = app

    def _call(
        self,
        method: str,
        path: str,
        body: bytes = b"",
        headers: Optional[Dict[str, str]] = None,
    ) -> _CvAsgiResponse:
        raw_path, _, query = path.partition("?")
        raw_headers = [(b"host", b"testserver")]
        for k, v in (headers or {}).items():
            raw_headers.append((k.lower().encode("latin-1"), v.encode("latin-1")))
        scope = {
            "type": "http",
            "asgi": {"version": "3.0"},
            "http_version": "1.1",
            "method": method.upper(),
            "scheme": "http",
            "path": raw_path,
            "raw_path": raw_path.encode("latin-1"),
            "query_string": query.encode("latin-1"),
            "headers": raw_headers,
            "client": ("127.0.0.1", 12345),
            "server": ("testserver", 80),
        }
        sent = False
        status_code = 500
        resp_headers: Dict[str, str] = {}
        resp_body = bytearray()

        async def receive():
            nonlocal sent
            if not sent:
                sent = True
                return {"type": "http.request", "body": body, "more_body": False}
            return {"type": "http.disconnect"}

        async def send(message):
            nonlocal status_code
            if message["type"] == "http.response.start":
                status_code = message["status"]
                for hk, hv in message.get("headers", []):
                    resp_headers[hk.decode("latin-1").lower()] = hv.decode("latin-1")
            elif message["type"] == "http.response.body":
                resp_body.extend(message.get("body", b""))

        coro = self.app(scope, receive, send)
        try:
            coro.send(None)
        except StopIteration:
            pass
        return _CvAsgiResponse(status_code, bytes(resp_body), resp_headers)

    def get(self, path: str, headers: Optional[Dict[str, str]] = None) -> _CvAsgiResponse:
        return self._call("GET", path, b"", headers)

    def post(self, path: str, headers: Optional[Dict[str, str]] = None) -> _CvAsgiResponse:
        return self._call("POST", path, b"", headers)

    def post_multipart(
        self,
        path: str,
        body: bytes,
        content_type: str,
        headers: Optional[Dict[str, str]] = None,
    ) -> _CvAsgiResponse:
        hdrs = dict(headers or {})
        hdrs["content-type"] = content_type
        hdrs["content-length"] = str(len(body))
        return self._call("POST", path, body, hdrs)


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
EMP_HDR = _hdr(6, 3, "Employee", "emp.user")

VALID_PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n"
FAKE_EXE_BYTES = b"MZ\x90\x00\x03\x00\x00\x00This is a fake executable renamed to pdf"


def _make_png_bytes() -> bytes:
    img = Image.new("RGB", (40, 40), (30, 120, 210))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _build_multipart_cv(
    filename: str,
    file_bytes: bytes,
    content_type: str = "application/pdf",
    fields: Optional[Dict[str, str]] = None,
):
    boundary = "----TestBoundaryCVSecurity98765"
    parts: List[bytes] = []
    for k, v in (fields or {}).items():
        parts.append(
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="{k}"\r\n\r\n'
            f"{v}\r\n".encode("utf-8")
        )
    parts.append(
        (
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="file"; filename="{filename}"\r\n'
            f"Content-Type: {content_type}\r\n\r\n"
        ).encode("utf-8")
        + file_bytes
        + f"\r\n--{boundary}--\r\n".encode("utf-8")
    )
    return b"".join(parts), f"multipart/form-data; boundary={boundary}"


class _FakeCvDB:
    def __init__(self) -> None:
        self.jobs: Dict[int, Dict[str, Any]] = {
            1: {
                "id": 1,
                "title": "Backend Python Developer",
                "department": "Kỹ thuật",
                "required_skills": '["Python", "FastAPI"]',
                "min_experience_years": 1,
                "description": "Xây dựng API",
                "applicant_count": 0,
            }
        }
        self.candidates: List[Dict[str, Any]] = []
        self._next_cand_id = 1

    def connect(self):
        return _FakeConn(self)


class _FakeConn:
    def __init__(self, db: _FakeCvDB) -> None:
        self.db = db

    def cursor(self):
        return _FakeCursor(self.db)

    def commit(self):
        pass

    def rollback(self):
        pass

    def close(self):
        pass


class _FakeCursor:
    def __init__(self, db: _FakeCvDB) -> None:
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

        if sl.startswith("select * from job_postings where id = %s"):
            job = self.db.jobs.get(int(params[0]))
            self._rows = [dict(job)] if job else []
            return

        if sl.startswith("update job_postings set applicant_count"):
            job = self.db.jobs.get(int(params[0]))
            if job:
                job["applicant_count"] = int(job.get("applicant_count") or 0) + 1
            return

        if sl.startswith("insert into candidates") and "cv_url" in sl:
            cid = self.db._next_cand_id
            self.db._next_cand_id += 1
            row = {
                "id": cid,
                "job_id": int(params[0]),
                "full_name": params[1],
                "email": params[2],
                "phone": params[3],
                "address": params[4],
                "skills": params[5],
                "experience_years": int(params[6] or 0),
                "applied_position": params[7],
                "department": params[8],
                "birth_date": params[9],
                "status": params[10],
                "ai_status": params[11],
                "ai_score": params[12],
                "ai_matched_skills": params[13],
                "ai_missing_skills": params[14],
                "ai_criteria_scores": params[15],
                "ai_strengths": params[16],
                "ai_experience_match": params[17],
                "ai_evaluation": params[18],
                "cv_file_name": params[19],
                "cv_url": params[20],
                "employee_id": None,
            }
            self.db.candidates.append(row)
            self.lastrowid = cid
            self.rowcount = 1
            return

        if sl.startswith("select id, cv_url from candidates where id = %s"):
            cid = int(params[0])
            hit = next((c for c in self.db.candidates if c["id"] == cid), None)
            self._rows = [{"id": hit["id"], "cv_url": hit.get("cv_url")}] if hit else []
            return

        if sl.startswith("select * from candidates where id = %s"):
            cid = int(params[0])
            hit = next((c for c in self.db.candidates if c["id"] == cid), None)
            self._rows = [dict(hit)] if hit else []
            return

        if sl.startswith("select * from candidates where 1=1"):
            self._rows = [dict(c) for c in sorted(self.db.candidates, key=lambda x: x["id"], reverse=True)]
            return

        if sl.startswith("select id, full_name, cv_url from candidates"):
            self._rows = [
                {"id": c["id"], "full_name": c.get("full_name"), "cv_url": c.get("cv_url")}
                for c in self.db.candidates
                if c.get("cv_url") and str(c.get("cv_url")).strip()
            ]
            return

        if sl.startswith("update candidates set cv_url = %s where id = %s"):
            new_url, cid = str(params[0]), int(params[1])
            for c in self.db.candidates:
                if c["id"] == cid:
                    c["cv_url"] = new_url
                    self.rowcount = 1
            return

        if sl.startswith("update candidates set ai_score = %s"):
            cid = int(params[-1])
            for c in self.db.candidates:
                if c["id"] == cid:
                    c["ai_score"] = params[0]
                    c["ai_status"] = "Đã chấm xong"
                    c["status"] = params[1]
                    c["ai_evaluation"] = params[7]
                    self.rowcount = 1
            return

        if sl.startswith("update candidates set ai_status = 'lỗi phân tích'"):
            err_msg, cid = params[0], int(params[1])
            for c in self.db.candidates:
                if c["id"] == cid:
                    c["ai_status"] = "Lỗi phân tích"
                    c["ai_score"] = None
                    c["ai_evaluation"] = err_msg
                    self.rowcount = 1
            return

    def fetchone(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return list(self._rows)


@pytest.fixture
def cv_env(monkeypatch, tmp_path):
    async def _inline_run_sync(func, *args, **kwargs):
        return func(*args)

    monkeypatch.setattr(anyio.to_thread, "run_sync", _inline_run_sync)
    cv_storage.reset_public_cv_rate_limit()

    priv_dir = tmp_path / "private_cvs"
    priv_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(payroll_config, "PRIVATE_CV_DIR", str(priv_dir))
    monkeypatch.setattr(payroll_config, "CV_MAX_FILE_SIZE_BYTES", 5 * 1024 * 1024)
    monkeypatch.setattr(payroll_config, "CV_PUBLIC_SUBMIT_RATE_LIMIT_PER_HOUR", 10)

    db = _FakeCvDB()
    monkeypatch.setattr(candidates_module, "get_db", db.connect)

    scored_paths: List[str] = []

    def _fake_evaluate_cv(file_path: str, job: Dict[str, Any]):
        scored_paths.append(file_path)
        assert Path(file_path).is_file(), f"CV file missing at {file_path}"
        return CVEvaluation(
            full_name="Nguyễn Văn Test",
            birth_date=None,
            phone="0901234567",
            email="test@example.com",
            skills=["Python", "FastAPI"],
            candidate_field="Backend Engineering",
            field_match="same",
            relevant_experience_years=2.0,
            must_have_check=[MustHaveItem(requirement="Python", found="yes", evidence="2 năm làm Python")],
            scores=Scores(skills=35, experience=25, education=12, projects=8, soft_skills=4),
            strengths=["Nắm vững FastAPI"],
            matched_skills=["Python", "FastAPI"],
            missing_skills=[],
            experience_match="Đạt yêu cầu kinh nghiệm",
            reason="Ứng viên phù hợp.",
        )

    monkeypatch.setattr(candidates_module.gemini_cv_service, "evaluate_cv", _fake_evaluate_cv)

    client = _CvAsgiClient(main_app)
    return client, db, priv_dir, scored_paths


def test_1_and_6_and_7_upload_private_no_static_access_has_cv_and_rescore(cv_env):
    client, db, priv_dir, scored_paths = cv_env

    body, ctype = _build_multipart_cv(
        filename="Nguyen-Van-An-SecretName.pdf",
        file_bytes=VALID_PDF_BYTES,
        content_type="application/pdf",
        fields={
            "job_id": "1",
            "full_name": "Nguyễn Văn An",
            "email": "an@example.com",
            "phone": "0909123456",
        },
    )
    res = client.post_multipart(
        "/api/candidates/upload-cv-with-ai",
        body,
        ctype,
    )
    assert res.status_code == 200, res.json()
    cand_resp = res.json()["candidate"]
    cand_id = cand_resp["id"]

    # 6. Response không trả đường dẫn nội bộ (cv_url / cvUrl), có has_cv = True
    assert "cv_url" not in cand_resp
    assert "cvUrl" not in cand_resp
    assert cand_resp["has_cv"] is True
    assert cand_resp["hasCv"] is True

    # Tên file trên đĩa phải là UUID (32 hex + .pdf), không chứa tên gốc hay tên người
    stored_rel = db.candidates[0]["cv_url"]
    assert re.fullmatch(r"[0-9a-f]{32}\.pdf", stored_rel)
    assert "Nguyen" not in stored_rel and "SecretName" not in stored_rel
    assert (priv_dir / stored_rel).is_file()

    # 1. GET /uploads/cvs/<file> và /private_uploads/cvs/<file> không token đều 404
    assert client.get(f"/uploads/cvs/{stored_rel}").status_code == 404
    assert client.get(f"/private_uploads/cvs/{stored_rel}").status_code == 404

    # 6. GET /api/candidates/ cũng không lộ cv_url, có has_cv
    list_res = client.get("/api/candidates/", headers=HR_HDR)
    assert list_res.status_code == 200
    item = list_res.json()["data"][0]
    assert "cv_url" not in item and "cvUrl" not in item
    assert item["has_cv"] is True

    # 7. AI chấm điểm và re-score đọc đúng CV ở thư mục riêng tư
    assert len(scored_paths) == 1
    assert Path(scored_paths[0]).resolve() == (priv_dir / stored_rel).resolve()

    rescore = client.post(f"/api/candidates/{cand_id}/re-score", headers=HR_HDR)
    assert rescore.status_code == 200, rescore.json()
    assert rescore.json()["success"] is True
    assert len(scored_paths) == 2
    assert "cv_url" not in rescore.json()["candidate"]


def test_2_get_candidate_cv_rbac_headers_audit_log_and_404(cv_env, caplog):
    client, db, priv_dir, _scored = cv_env
    rel_name, _full = cv_storage.save_private_cv_bytes(VALID_PDF_BYTES, ".pdf", base_dir=priv_dir)
    db.candidates.append({"id": 10, "full_name": "Ứng Viên Có CV", "cv_url": rel_name})
    db.candidates.append({"id": 11, "full_name": "Ứng Viên Không CV", "cv_url": ""})

    # Không token -> 401; Nhân viên -> 403
    assert client.get("/api/candidates/10/cv").status_code == 401
    assert client.get("/api/candidates/10/cv", headers=EMP_HDR).status_code == 403

    # HR -> 200 + header bảo mật + audit log
    with caplog.at_level(logging.INFO, logger="backend.routers.candidates"):
        r_hr = client.get("/api/candidates/10/cv", headers=HR_HDR)
    assert r_hr.status_code == 200
    assert r_hr._body == VALID_PDF_BYTES
    hdrs = {k.lower(): v for k, v in r_hr.headers.items()}
    assert hdrs.get("content-type", "").startswith("application/pdf")
    assert 'inline; filename="CV-10.pdf"' in hdrs.get("content-disposition", "")
    assert hdrs.get("x-content-type-options") == "nosniff"
    assert "private" in hdrs.get("cache-control", "") and "no-store" in hdrs.get("cache-control", "")
    assert any("user_id=3" in rec.getMessage() and "candidate_id=10" in rec.getMessage() for rec in caplog.records)

    # Admin -> 200
    r_admin = client.get("/api/candidates/10/cv", headers=ADMIN_HDR)
    assert r_admin.status_code == 200

    # Không tồn tại & chưa có CV -> 404
    assert client.get("/api/candidates/999/cv", headers=ADMIN_HDR).status_code == 404
    assert client.get("/api/candidates/11/cv", headers=ADMIN_HDR).status_code == 404


def test_3_path_traversal_attempts_blocked(cv_env, tmp_path):
    client, db, priv_dir, _scored = cv_env

    # Tạo một file nhạy cảm nằm NGOÀI thư mục private_cvs
    outside_secret = tmp_path / "secret.pdf"
    outside_secret.write_bytes(VALID_PDF_BYTES)

    db.candidates.extend([
        {"id": 21, "full_name": "T1", "cv_url": "../secret.pdf"},
        {"id": 22, "full_name": "T2", "cv_url": "%2e%2e/secret.pdf"},
        {"id": 23, "full_name": "T3", "cv_url": str(outside_secret)},
        {"id": 24, "full_name": "T4", "cv_url": "..\\secret.pdf"},
    ])

    for cid in (21, 22, 23, 24):
        res = client.get(f"/api/candidates/{cid}/cv", headers=ADMIN_HDR)
        assert res.status_code == 404, f"Expected 404 for traversal candidate {cid}, got {res.status_code}"


def test_4_magic_bytes_size_limit_and_rate_limit(cv_env, monkeypatch):
    client, _db, _priv_dir, _scored = cv_env

    # 4a. File .exe đổi đuôi thành .pdf -> bị từ chối 400
    body_exe, ctype_exe = _build_multipart_cv(
        filename="malware.pdf",
        file_bytes=FAKE_EXE_BYTES,
        content_type="application/pdf",
        fields={"job_id": "1", "full_name": "Bad", "email": "bad@example.com"},
    )
    r_exe = client.post_multipart("/api/candidates/upload-cv-with-ai", body_exe, ctype_exe)
    assert r_exe.status_code == 400

    # 4b. File quá giới hạn dung lượng -> 413
    monkeypatch.setattr(payroll_config, "CV_MAX_FILE_SIZE_BYTES", 1024)
    big_pdf = VALID_PDF_BYTES + (b"0" * 2048)
    body_big, ctype_big = _build_multipart_cv(
        filename="too_big.pdf",
        file_bytes=big_pdf,
        content_type="application/pdf",
        fields={"job_id": "1", "full_name": "Big", "email": "big@example.com"},
    )
    r_big = client.post_multipart("/api/candidates/upload-cv-with-ai", body_big, ctype_big)
    assert r_big.status_code == 413

    # 4c. Rate limit 10 lượt/giờ/IP -> lượt thứ 11 trả 429
    monkeypatch.setattr(payroll_config, "CV_MAX_FILE_SIZE_BYTES", 5 * 1024 * 1024)
    cv_storage.reset_public_cv_rate_limit()
    png_bytes = _make_png_bytes()
    for i in range(10):
        b_ok, c_ok = _build_multipart_cv(
            filename=f"cv_{i}.png",
            file_bytes=png_bytes,
            content_type="image/png",
            fields={"job_id": "1", "full_name": f"User {i}", "email": f"u{i}@example.com"},
        )
        r_ok = client.post_multipart(
            "/api/candidates/upload-cv-with-ai",
            b_ok,
            c_ok,
            headers={"X-Forwarded-For": "203.0.113.55"},
        )
        assert r_ok.status_code == 200, r_ok.json()

    b_11, c_11 = _build_multipart_cv(
        filename="cv_11.png",
        file_bytes=png_bytes,
        content_type="image/png",
        fields={"job_id": "1", "full_name": "User 11", "email": "u11@example.com"},
    )
    r_11 = client.post_multipart(
        "/api/candidates/upload-cv-with-ai",
        b_11,
        c_11,
        headers={"X-Forwarded-For": "203.0.113.55"},
    )
    assert r_11.status_code == 429


def test_5_avatars_and_branding_still_public(cv_env, monkeypatch):
    client, _db, _priv_dir, _scored = cv_env

    uploads_root = Path(__file__).resolve().parents[1] / "uploads"
    test_avatar = uploads_root / "avatars" / "_pytest_public_avatar.png"
    test_logo = uploads_root / "branding" / "_pytest_public_logo.png"
    png_bytes = _make_png_bytes()
    test_avatar.write_bytes(png_bytes)
    test_logo.write_bytes(png_bytes)

    class _SettingsCursor:
        def __enter__(self):
            return self
        def __exit__(self, *a):
            return False
        def execute(self, sql, params=()):
            pass
        def fetchall(self):
            return [
                {"setting_key": "company_name", "setting_value": "Test Corp"},
                {"setting_key": "company_short_name", "setting_value": "TC"},
                {"setting_key": "tagline", "setting_value": "Tag"},
                {"setting_key": "logo_url", "setting_value": "/uploads/branding/_pytest_public_logo.png"},
                {"setting_key": "default_theme", "setting_value": "modern"},
            ]

    class _SettingsConn:
        def cursor(self):
            return _SettingsCursor()
        def close(self):
            pass

    monkeypatch.setattr(settings_module, "get_db", lambda: _SettingsConn())

    try:
        assert client.get("/uploads/avatars/_pytest_public_avatar.png").status_code == 200
        pub = client.get("/api/settings/public")
        assert pub.status_code == 200
        logo_url = pub.json()["data"]["logo_url"]
        assert logo_url == "/uploads/branding/_pytest_public_logo.png"
        assert client.get(logo_url).status_code == 200
    finally:
        test_avatar.unlink(missing_ok=True)
        test_logo.unlink(missing_ok=True)


def test_8_migrate_script_dry_run_apply_and_idempotent(tmp_path):
    old_dir = tmp_path / "old_uploads_cvs"
    new_dir = tmp_path / "new_private_cvs"
    old_dir.mkdir()
    new_dir.mkdir()

    # Tạo 2 CV thuộc ứng viên + 1 file mồ côi
    f1 = old_dir / "1234_Nguyen-Van-A.pdf"
    f1.write_bytes(VALID_PDF_BYTES)
    f2 = old_dir / "5678_Tran-Thi-B.png"
    f2.write_bytes(_make_png_bytes())
    orphan = old_dir / "9999_orphan.pdf"
    orphan.write_bytes(VALID_PDF_BYTES)

    db = _FakeCvDB()
    db.candidates = [
        {"id": 1, "full_name": "A", "cv_url": str(f1)},
        {"id": 2, "full_name": "B", "cv_url": f"uploads/cvs/{f2.name}"},
        {"id": 3, "full_name": "Missing", "cv_url": str(old_dir / "khong_ton_tai.pdf")},
    ]

    # 1. --dry-run: KHÔNG sao chép file, KHÔNG sửa DB
    rep_dry = migrate_cvs(db.connect(), old_cvs_dir=old_dir, new_cvs_dir=new_dir, apply=False)
    assert rep_dry["mode"] == "dry-run"
    assert rep_dry["migrated_count"] == 2
    assert rep_dry["missing_files_count"] == 1
    assert rep_dry["orphan_files_count"] == 1
    assert rep_dry["orphan_files"] == ["9999_orphan.pdf"]
    assert list(new_dir.iterdir()) == []
    assert db.candidates[0]["cv_url"] == str(f1)

    # 2. --apply: COPY file sang new_dir với tên UUID, GIỮ NGUYÊN file gốc, cập nhật DB
    rep_apply = migrate_cvs(db.connect(), old_cvs_dir=old_dir, new_cvs_dir=new_dir, apply=True)
    assert rep_apply["migrated_count"] == 2
    assert rep_apply["missing_files_count"] == 1
    assert f1.is_file() and f2.is_file()  # file gốc vẫn còn nguyên!
    assert re.fullmatch(r"[0-9a-f]{32}\.pdf", db.candidates[0]["cv_url"])
    assert re.fullmatch(r"[0-9a-f]{32}\.png", db.candidates[1]["cv_url"])
    assert (new_dir / db.candidates[0]["cv_url"]).is_file()
    assert (new_dir / db.candidates[1]["cv_url"]).is_file()

    # 3. Chạy lại --apply (idempotent): không nhân đôi, bỏ qua 2 bản ghi đã chuyển
    files_before = set(p.name for p in new_dir.iterdir())
    rep_again = migrate_cvs(db.connect(), old_cvs_dir=old_dir, new_cvs_dir=new_dir, apply=True)
    assert rep_again["migrated_count"] == 0
    assert rep_again["skipped_already_private"] == 2
    assert set(p.name for p in new_dir.iterdir()) == files_before
