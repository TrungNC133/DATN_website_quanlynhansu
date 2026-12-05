from typing import Any, Dict, List, Literal, Optional, Tuple
from pydantic import BaseModel


class MustHaveItem(BaseModel):
    requirement: str
    found: Literal["yes", "partial", "no"]
    evidence: str


class Scores(BaseModel):
    skills: int        # 0-40
    experience: int    # 0-30
    education: int     # 0-15
    projects: int      # 0-10
    soft_skills: int   # 0-5


class CVEvaluation(BaseModel):
    full_name: Optional[str]
    birth_date: Optional[str]
    phone: Optional[str]
    email: Optional[str]
    skills: List[str]
    candidate_field: str
    field_match: Literal["same", "related", "different"]
    relevant_experience_years: float
    must_have_check: List[MustHaveItem]
    scores: Scores
    strengths: List[str]
    matched_skills: List[str]
    missing_skills: List[str]
    experience_match: str
    reason: str


def compute_final_score(ev: CVEvaluation, min_exp_years: float = 0) -> Tuple[int, List[str]]:
    s = ev.scores
    total = (
        min(max(s.skills, 0), 40)
        + min(max(s.experience, 0), 30)
        + min(max(s.education, 0), 15)
        + min(max(s.projects, 0), 10)
        + min(max(s.soft_skills, 0), 5)
    )
    cap, notes = 100, []

    if ev.field_match == "different":
        cap = min(cap, 15)
        notes.append("Trái ngành hoàn toàn")
    elif ev.field_match == "related":
        cap = min(cap, 60)
        notes.append("Ngành liên quan, chưa cùng chuyên môn")

    if ev.must_have_check:
        units = sum(
            1 if m.found == "yes" else 0.5 if m.found == "partial" else 0
            for m in ev.must_have_check
        )
        ratio = units / len(ev.must_have_check)
        if ratio == 0:
            cap = min(cap, 15)
            notes.append("Không đáp ứng must-have nào")
        elif ratio < 0.5:
            cap = min(cap, 30)
            notes.append("Thiếu từ 50% must-have")

    if min_exp_years and ev.relevant_experience_years < min_exp_years:
        cap = min(cap, 69)
        notes.append("Chưa đủ số năm kinh nghiệm liên quan")

    return min(total, cap), notes


def build_candidate_ai_fields(ev: CVEvaluation, min_exp_years: float = 0) -> Dict[str, Any]:
    """
    Ánh xạ CVEvaluation và điểm cuối (do backend tính) sang các cột của bảng candidates.
    """
    final_score, notes = compute_final_score(ev, min_exp_years=min_exp_years)

    clamped_scores = {
        "skills": min(max(int(ev.scores.skills), 0), 40),
        "experience": min(max(int(ev.scores.experience), 0), 30),
        "education": min(max(int(ev.scores.education), 0), 15),
        "projects": min(max(int(ev.scores.projects), 0), 10),
        "soft_skills": min(max(int(ev.scores.soft_skills), 0), 5),
    }

    ai_criteria_scores = {
        "scores": clamped_scores,
        "must_have_check": [m.model_dump() for m in ev.must_have_check],
        "field_match": ev.field_match,
        "candidate_field": ev.candidate_field,
        "relevant_experience_years": ev.relevant_experience_years,
        "notes": notes,
    }

    ai_evaluation = (ev.reason or "").strip()
    if notes:
        suffix = " Lưu ý hệ thống: " + "; ".join(notes)
        ai_evaluation = f"{ai_evaluation}{suffix}" if ai_evaluation else suffix.strip()

    status = "Không đạt tiêu chuẩn" if final_score < 30 else "Chờ phê duyệt"
    exp_years_int = max(0, int(round(ev.relevant_experience_years or 0)))

    return {
        "ai_score": final_score,
        "ai_status": "Đã chấm xong",
        "ai_criteria_scores": ai_criteria_scores,
        "ai_matched_skills": ev.matched_skills,
        "ai_missing_skills": ev.missing_skills,
        "ai_strengths": ev.strengths,
        "ai_experience_match": ev.experience_match,
        "ai_evaluation": ai_evaluation,
        "skills": ev.skills,
        "full_name": ev.full_name,
        "birth_date": ev.birth_date,
        "phone": ev.phone,
        "email": ev.email,
        "experience_years": exp_years_int,
        "status": status,
        "notes": notes,
    }
