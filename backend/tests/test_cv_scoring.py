"""
Unit tests và Integration tests cho hệ thống chấm CV bằng AI (DATN_QLNS_NEW).

Chạy unit test (không cần mạng / API key):
    pytest backend/tests/test_cv_scoring.py -k "not integration" -v

Chạy integration test gọi Gemini thật (cần GEMINI_API_KEY):
    python backend/tests/test_cv_scoring.py --integration
"""
import argparse
import os
import sys
import tempfile
from typing import Dict, List, Tuple

import pytest
from pydantic import ValidationError

# Đảm bảo import được package backend
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from backend.routers.job_postings import JobPostingCreate
from backend.services.gemini_service import CVScoringError, GeminiCVParserService, build_prompt
from backend.services.scoring import (
    CVEvaluation,
    MustHaveItem,
    Scores,
    build_candidate_ai_fields,
    compute_final_score,
)


# ==============================================================================
# HELPER TẠO DỮ LIỆU GIẢ LẬP CHO UNIT TEST
# ==============================================================================

def _make_evaluation(
    *,
    field_match: str = "same",
    relevant_exp: float = 3.0,
    must_have_statuses: List[str] = None,
    skills: int = 35,
    experience: int = 25,
    education: int = 12,
    projects: int = 8,
    soft_skills: int = 4,
) -> CVEvaluation:
    statuses = must_have_statuses if must_have_statuses is not None else ["yes", "yes", "yes"]
    mh = [
        MustHaveItem(
            requirement=f"Requirement {i + 1}",
            found=st,
            evidence="Evidence in CV" if st != "no" else "Không có trong CV",
        )
        for i, st in enumerate(statuses)
    ]
    return CVEvaluation(
        full_name="Nguyen Van A",
        birth_date="01/01/1998",
        phone="0901234567",
        email="a@example.com",
        skills=["Python", "ReactJS", "SQL"],
        candidate_field="Software Engineering",
        field_match=field_match,
        relevant_experience_years=relevant_exp,
        must_have_check=mh,
        scores=Scores(
            skills=skills,
            experience=experience,
            education=education,
            projects=projects,
            soft_skills=soft_skills,
        ),
        strengths=["Solid engineering foundation"],
        matched_skills=["Python", "ReactJS"],
        missing_skills=[],
        experience_match="3 years relevant experience",
        reason="Test evaluation.",
    )


# ==============================================================================
# 1. UNIT TESTS CHO compute_final_score & VALIDATION
# ==============================================================================

def test_different_field_capped_at_15():
    # Tổng thô = 35 + 20 + 12 + 9 + 4 = 80, nhưng trái ngành phải bị cap 15
    ev = _make_evaluation(
        field_match="different",
        must_have_statuses=["yes", "yes", "yes"],
        skills=35,
        experience=20,
        education=12,
        projects=9,
        soft_skills=4,
    )
    score, notes = compute_final_score(ev, min_exp_years=0)
    assert score == 15
    assert "Trái ngành hoàn toàn" in notes


def test_related_field_capped_at_60():
    # Tổng thô = 84, ngành liên quan bị cap 60
    ev = _make_evaluation(
        field_match="related",
        must_have_statuses=["yes", "yes", "yes"],
        skills=35,
        experience=25,
        education=12,
        projects=8,
        soft_skills=4,
    )
    score, notes = compute_final_score(ev, min_exp_years=1)
    assert score == 60
    assert "Ngành liên quan, chưa cùng chuyên môn" in notes


def test_missing_half_or_more_must_have_capped_at_30():
    # 1 yes + 3 no => ratio = 0.25 (< 0.5) => cap 30
    ev = _make_evaluation(
        field_match="same",
        must_have_statuses=["yes", "no", "no", "no"],
        skills=30,
        experience=20,
        education=12,
        projects=8,
        soft_skills=4,
    )
    score, notes = compute_final_score(ev, min_exp_years=1)
    assert score == 30
    assert "Thiếu từ 50% must-have" in notes


def test_zero_must_have_capped_at_15():
    # 0/3 must-have => ratio == 0 => cap 15
    ev = _make_evaluation(
        field_match="same",
        must_have_statuses=["no", "no", "no"],
        skills=30,
        experience=20,
        education=12,
        projects=8,
        soft_skills=4,
    )
    score, notes = compute_final_score(ev, min_exp_years=0)
    assert score == 15
    assert "Không đáp ứng must-have nào" in notes


def test_insufficient_experience_capped_at_69():
    # Đủ must-have, cùng ngành, tổng thô = 84, nhưng relevant_exp (1.0) < min_exp_years (3) => cap 69
    ev = _make_evaluation(
        field_match="same",
        relevant_exp=1.0,
        must_have_statuses=["yes", "yes", "yes"],
        skills=35,
        experience=25,
        education=12,
        projects=8,
        soft_skills=4,
    )
    score, notes = compute_final_score(ev, min_exp_years=3)
    assert score == 69
    assert "Chưa đủ số năm kinh nghiệm liên quan" in notes


def test_qualified_candidate_not_capped():
    # Tổng thô = 36 + 26 + 13 + 8 + 4 = 87, không vi phạm cap nào
    ev = _make_evaluation(
        field_match="same",
        relevant_exp=3.5,
        must_have_statuses=["yes", "yes", "yes"],
        skills=36,
        experience=26,
        education=13,
        projects=8,
        soft_skills=4,
    )
    score, notes = compute_final_score(ev, min_exp_years=2)
    assert score == 87
    assert notes == []


def test_build_candidate_ai_fields_maps_status_correctly():
    ev_low = _make_evaluation(field_match="different", must_have_statuses=["no", "no", "no"])
    fields_low = build_candidate_ai_fields(ev_low, min_exp_years=1)
    assert fields_low["ai_score"] <= 15
    assert fields_low["status"] == "Không đạt tiêu chuẩn"
    assert "Lưu ý hệ thống:" in fields_low["ai_evaluation"]

    ev_high = _make_evaluation(field_match="same", relevant_exp=3.0)
    fields_high = build_candidate_ai_fields(ev_high, min_exp_years=2)
    assert fields_high["ai_score"] == 84
    assert fields_high["status"] == "Chờ phê duyệt"


def test_job_posting_must_have_validation():
    with pytest.raises(ValidationError):
        JobPostingCreate(title="Dev", department="IT", must_have=["React", "SQL"])

    with pytest.raises(ValidationError):
        JobPostingCreate(title="Dev", department="IT", must_have=["React", "  ", "SQL"])

    with pytest.raises(ValidationError):
        JobPostingCreate(title="Dev", department="IT", must_have=[f"Skill {i}" for i in range(16)])

    valid = JobPostingCreate(
        title="Backend Dev",
        department="Phòng IT",
        must_have=["Python", "FastAPI", "MySQL"],
        nice_to_have=["Docker"],
        min_experience_years=2,
    )
    assert len(valid.must_have) == 3
    assert valid.min_experience_years == 2


def test_missing_api_key_raises_error_no_fake_score(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "")
    svc = GeminiCVParserService()
    assert svc.is_configured is False
    with pytest.raises(CVScoringError):
        svc.evaluate_cv("nonexistent.pdf", {"title": "Dev", "department": "IT", "must_have": ["A", "B", "C"]})


def test_build_prompt_formats_bullets_and_defaults():
    p = build_prompt(
        {
            "title": "Kỹ sư IT",
            "department": "Phòng IT",
            "description": "",
            "requirements": "Biết Python",
            "must_have": ["Python", "SQL", "Git"],
            "nice_to_have": [],
            "min_experience_years": 2,
        }
    )
    assert "- Python\n- SQL\n- Git" in p
    assert "Mô tả công việc: Không có" in p
    assert "Yêu cầu ưu tiên (nice-to-have):\nKhông có" in p
    assert "Số năm kinh nghiệm liên quan tối thiểu: 2" in p


# ==============================================================================
# 2. HELPER TẠO PDF & PNG CV MẪU CHO INTEGRATION TEST (KHÔNG CẦN REPORTLAB)
# ==============================================================================

def _escape_pdf_text(text: str) -> str:
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def create_simple_pdf(file_path: str, lines: List[str]) -> str:
    """
    Tạo tệp PDF 1.4 chuẩn chứa văn bản thật (đọc được bởi cả Gemini và pypdf).
    """
    content_ops = ["BT", "/F1 11 Tf", "50 770 Td", "15 TL"]
    for idx, line in enumerate(lines):
        safe = _escape_pdf_text(line)
        if idx == 0:
            content_ops.append(f"({safe}) Tj")
        else:
            content_ops.append(f"T* ({safe}) Tj")
    content_ops.append("ET")
    stream_bytes = "\n".join(content_ops).encode("latin-1", errors="replace")

    objects = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        f"5 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("ascii")
        + stream_bytes
        + b"\nendstream\nendobj\n",
    ]

    pdf = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objects:
        offsets.append(len(pdf))
        pdf.extend(obj)

    xref_pos = len(pdf)
    pdf.extend(f"xref\n0 {len(objects) + 1}\n".encode("ascii"))
    pdf.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        pdf.extend(f"{off:010d} 00000 n \n".encode("ascii"))

    pdf.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii")
    )
    with open(file_path, "wb") as f:
        f.write(pdf)
    return file_path


def create_cv_image(file_path: str, lines: List[str]) -> str:
    """
    Tạo CV dạng ảnh PNG rõ nét bằng Pillow để kiểm tra luồng Vision.
    """
    from PIL import Image, ImageDraw, ImageFont

    img = Image.new("RGB", (1000, 1200), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("arial.ttf", 22)
    except Exception:
        font = ImageFont.load_default()

    y = 40
    for line in lines:
        draw.text((40, y), line, fill=(20, 20, 20), font=font)
        y += 34
    img.save(file_path, "PNG")
    return file_path


# ==============================================================================
# 3. INTEGRATION TEST GỌI GEMINI THẬT (6 CV x 2 LẦN)
# ==============================================================================

JOB_IT = {
    "title": "Ky su phan mem (Fullstack Developer)",
    "department": "Phong IT",
    "description": "Phat trien he thong web doanh nghiep bang ReactJS, Python FastAPI va co so du lieu MySQL. Tham gia review code, viet RESTful API va trien khai Docker.",
    "requirements": "Tot nghiep CNTT. Co it nhat 2 nam kinh nghiem lap trinh Web Fullstack voi ReactJS, Python/Node.js, SQL va Git.",
    "must_have": [
        "Thanh thao ReactJS / TypeScript",
        "Kinh nghiem Backend Python FastAPI hoac Node.js",
        "Thiet ke va truy van SQL / MySQL",
        "Su dung thanh thao Git",
    ],
    "nice_to_have": ["Docker", "CI/CD", "Tailwind CSS"],
    "min_experience_years": 2,
}

JOB_ACCOUNTING = {
    "title": "Chuyen vien Ke toan Tong hop",
    "department": "Ke toan",
    "description": "Lap bao cao tai chinh, bao cao thue GTGT/TNDN/TNCN, kiem soat cong no, hach toan nghiep vu kinh te tren phan mem MISA.",
    "requirements": "Tot nghiep Dai hoc chuyen nganh Ke toan - Kiem toan. Toi thieu 2 nam kinh nghiem ke toan tong hop, thanh thao MISA va Excel nang cao.",
    "must_have": [
        "Tot nghiep chuyen nganh Ke toan hoac Tai chinh",
        "Lap bao cao tai chinh va bao cao thue",
        "Thanh thao phan mem ke toan MISA va Excel nang cao",
    ],
    "nice_to_have": ["Am hieu chuan muc VAS/IFRS", "Chung chi Ke toan truong"],
    "min_experience_years": 2,
}

SAMPLE_CVS: List[Tuple[str, Dict, str, List[str], str]] = [
    (
        "(a) IT dung nganh -> Ky su IT",
        JOB_IT,
        "cv_a_it_strong.pdf",
        [
            "CURRICULUM VITAE",
            "Full Name: Tran Minh Hoang",
            "DOB: 15/05/1997 | Phone: 0912345678 | Email: hoang.dev@gmail.com",
            "Position: Senior Fullstack Software Engineer",
            "EDUCATION:",
            "- Bachelor of Software Engineering, HUST (2015 - 2019)",
            "WORK EXPERIENCE (4 years):",
            "- Fullstack Developer at FPT Software (2022 - 2026):",
            "  Built enterprise HRM web apps using ReactJS, TypeScript, Tailwind CSS.",
            "  Designed RESTful APIs with Python FastAPI and Node.js Express.",
            "  Optimized MySQL database schemas, indexes, and complex SQL queries.",
            "  Managed codebases using Git, GitHub Actions CI/CD, and Docker containers.",
            "- Backend Developer at VNG (2020 - 2022):",
            "  Developed microservices in Python FastAPI and PostgreSQL/MySQL.",
            "PROJECTS:",
            "- Smart ERP Portal: ReactJS + TypeScript frontend, FastAPI + MySQL backend, Docker.",
            "SKILLS: ReactJS, TypeScript, Python, FastAPI, Node.js, MySQL, Git, Docker, Tailwind CSS",
        ],
        "pdf",
    ),
    (
        "(b) IT thieu nhieu ky nang -> Ky su IT",
        JOB_IT,
        "cv_b_it_weak.pdf",
        [
            "CURRICULUM VITAE",
            "Full Name: Le Van Binh",
            "DOB: 10/08/2003 | Phone: 0908111222 | Email: binh.intern@gmail.com",
            "Position: IT Intern",
            "EDUCATION:",
            "- Student in Information Technology (Expected 2026)",
            "EXPERIENCE (0.3 years):",
            "- IT Support Intern at Local Computer Shop (3 months):",
            "  Installed Windows, fixed printer issues, assembled desktop PCs.",
            "PROJECTS:",
            "- Personal static portfolio webpage using basic HTML and CSS.",
            "SKILLS: HTML, CSS, C basic, Microsoft Word, PowerPoint",
        ],
        "pdf",
    ),
    (
        "(c) Marketing -> Ky su IT",
        JOB_IT,
        "cv_c_marketing_to_it.pdf",
        [
            "CURRICULUM VITAE",
            "Full Name: Pham Quynh Anh",
            "DOB: 14/07/1999 | Phone: 0903112233 | Email: quynhanh.mkt@gmail.com",
            "Position: Digital Marketing Executive & Content Creator",
            "EDUCATION:",
            "- Bachelor of Marketing and Communications, UEH (2017 - 2021)",
            "WORK EXPERIENCE (4 years):",
            "- Senior Marketing Executive at Beauty Brand (2022 - 2026):",
            "  Managed Facebook Ads, TikTok Ads, Google Ads with 200M VND monthly budget.",
            "  Increased brand awareness by 180% and ROAS by 3.5x across digital campaigns.",
            "  Produced viral TikTok videos using CapCut and visual posts with Canva.",
            "- Content Marketing Specialist at Media Agency (2021 - 2022):",
            "  Wrote SEO blog articles, social media copywriting, KOL/KOC booking.",
            "SKILLS: Digital Marketing, Facebook Ads, TikTok Ads, SEO Content, Canva, CapCut, Copywriting, KPI Reporting",
        ],
        "pdf",
    ),
    (
        "(d) Ke toan -> Ky su IT",
        JOB_IT,
        "cv_d_accounting_to_it.pdf",
        [
            "CURRICULUM VITAE",
            "Full Name: Vu Thi Mai",
            "DOB: 05/11/1995 | Phone: 0988776655 | Email: maivu.acc@gmail.com",
            "Position: General Accountant",
            "EDUCATION:",
            "- Bachelor of Accounting and Auditing, Academy of Finance (2013 - 2017)",
            "WORK EXPERIENCE (6 years):",
            "- General Accountant at ABC Trading Co. (2020 - 2026):",
            "  Prepared quarterly and annual financial statements under VAS.",
            "  Filed VAT, CIT, PIT tax declarations and worked with tax authorities.",
            "  Managed accounting ledgers, invoices, and receivables on MISA software.",
            "SKILLS: MISA Accounting, Advanced Excel, Financial Reporting, Tax Declaration, VAS, Auditing",
        ],
        "pdf",
    ),
    (
        "(e) IT -> Ke toan",
        JOB_ACCOUNTING,
        "cv_e_it_to_accounting.pdf",
        [
            "CURRICULUM VITAE",
            "Full Name: Do Quoc Bao",
            "DOB: 19/08/1998 | Phone: 0909334455 | Email: baodo.dev@gmail.com",
            "Position: Backend Software Engineer",
            "EDUCATION:",
            "- Bachelor of Computer Science, HCMUT (2016 - 2020)",
            "WORK EXPERIENCE (5 years):",
            "- Backend Developer at Tech Corp (2021 - 2026):",
            "  Developed distributed APIs with Java Spring Boot, Python FastAPI, Kafka, Docker.",
            "  Maintained MySQL and Redis clusters on AWS.",
            "SKILLS: Java, Spring Boot, Python, Docker, Kubernetes, MySQL, AWS, Git",
        ],
        "pdf",
    ),
    (
        "(f) CV dang anh (PNG) -> Ky su IT",
        JOB_IT,
        "cv_f_image_it.png",
        [
            "CURRICULUM VITAE - FULLSTACK ENGINEER",
            "Full Name: Nguyen Duc Anh",
            "DOB: 22/03/1998 | Phone: 0933445566 | Email: ducanh.it@gmail.com",
            "EDUCATION: Bachelor of Computer Science (2016 - 2020)",
            "WORK EXPERIENCE (3 years):",
            "- Fullstack Engineer at VietTech (2023 - 2026):",
            "  Developed ReactJS + TypeScript SPA dashboards and Tailwind CSS UI.",
            "  Built Node.js and Python FastAPI backend services connected to MySQL.",
            "  Used Git workflow, code reviews, and Docker for staging deployments.",
            "PROJECTS: HRM Recruitment System (ReactJS, FastAPI, MySQL, Git)",
            "SKILLS: ReactJS, TypeScript, Python, FastAPI, Node.js, MySQL, Git, Docker",
        ],
        "png",
    ),
]


def run_integration_suite() -> None:
    svc = GeminiCVParserService()
    if not svc.is_configured:
        raise RuntimeError("Thiếu GEMINI_API_KEY, không thể chạy integration test.")

    print(f"\n=== INTEGRATION TEST GEMINI (primary={svc.primary_model}, fallback={svc.fallback_model}) ===")
    results = []

    with tempfile.TemporaryDirectory() as tmpdir:
        for label, job, fname, lines, ftype in SAMPLE_CVS:
            fpath = os.path.join(tmpdir, fname)
            if ftype == "pdf":
                create_simple_pdf(fpath, lines)
            else:
                create_cv_image(fpath, lines)

            run_scores = []
            run_matches = []
            run_notes = []
            for run_idx in (1, 2):
                ev = svc.evaluate_cv(fpath, job)
                final_score, notes = compute_final_score(ev, min_exp_years=job["min_experience_years"])
                run_scores.append(final_score)
                run_matches.append(ev.field_match)
                run_notes.append(notes)

            diff = abs(run_scores[0] - run_scores[1])
            results.append((label, run_scores[0], run_scores[1], diff, run_matches[0], run_matches[1], run_notes[0]))
            print(
                f"{label:40s} | Run1={run_scores[0]:3d} ({run_matches[0]:9s}) | "
                f"Run2={run_scores[1]:3d} ({run_matches[1]:9s}) | Diff={diff:2d} | Notes={run_notes[0]}"
            )

    # Kiểm tra các tiêu chí nghiệm thu
    by_label = {r[0]: r for r in results}
    assert by_label["(a) IT dung nganh -> Ky su IT"][1] >= 65
    assert by_label["(a) IT dung nganh -> Ky su IT"][2] >= 65
    assert by_label["(c) Marketing -> Ky su IT"][1] <= 15
    assert by_label["(c) Marketing -> Ky su IT"][2] <= 15
    assert by_label["(d) Ke toan -> Ky su IT"][1] <= 15
    assert by_label["(d) Ke toan -> Ky su IT"][2] <= 15
    assert by_label["(e) IT -> Ke toan"][1] <= 15
    assert by_label["(e) IT -> Ke toan"][2] <= 15
    assert by_label["(f) CV dang anh (PNG) -> Ky su IT"][1] >= 65
    assert by_label["(f) CV dang anh (PNG) -> Ky su IT"][2] >= 65
    print("\n>>> TẤT CẢ TIÊU CHÍ NGHIỆM THU INTEGRATION TEST ĐỀU ĐẠT!")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--integration", action="store_true", help="Chạy integration test gọi Gemini thật")
    args = parser.parse_args()
    if args.integration:
        run_integration_suite()
    else:
        sys.exit(pytest.main([__file__, "-v"]))
