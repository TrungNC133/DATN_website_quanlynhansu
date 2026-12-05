"""
Service AI chấm sơ bộ phiếu đánh giá hiệu suất:
- Mọi số liệu thực tế (facts), điểm chuyên cần, điểm mục tiêu, điểm tổng và xếp loại
  đều do CODE tính từ dữ liệu thật (không để AI tự tính điểm).
- Dữ liệu gửi Gemini hoàn toàn ẩn danh (mã tạm F01, F02...; KHÔNG tên, email, SĐT,
  CCCD, địa chỉ, ngày sinh, giới tính, lương, lý do nghỉ phép, hồ sơ kỷ luật).
- Gemini chỉ viết nhận xét tiếng Việt bám sát facts (structured output, temperature=0,
  timeout, retry 2 lần). Lỗi -> raise PerformanceAIError để phiếu ghi ai_status='Lỗi',
  tuyệt đối không sinh điểm hay nhận xét giả.
"""
import json
import logging
import os
import re
import time
from decimal import Decimal
from typing import Any, Dict, List, Optional, Tuple

from dotenv import load_dotenv
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from backend.config import payroll_config
from backend.services.gemini_service import (
    DEFAULT_GEMINI_FALLBACK_MODEL,
    DEFAULT_GEMINI_MODEL,
)
from backend.services.performance_service import (
    compute_attendance_score,
    compute_attendance_stats,
    compute_task_reference_stats,
    compute_total_and_grade,
)

load_dotenv()
load_dotenv(os.path.join(os.path.dirname(os.path.dirname(__file__)), ".env"))
load_dotenv(os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), ".env"))

logger = logging.getLogger(__name__)

_HTML_TAG_RE = re.compile(r"<[^>]+>")

NO_DATA_CRITERIA: Tuple[str, ...] = ("quality", "teamwork", "learning")
NO_DATA_REASON = "chưa có nguồn dữ liệu"

AI_NARRATIVE_PROMPT_TEMPLATE = """Bạn là trợ lý phân tích dữ liệu nhân sự khách quan.
Dựa CHỈ trên dữ liệu ẩn danh (JSON) dưới đây, hãy viết nhận xét sơ bộ bằng tiếng Việt cho phiếu đánh giá hiệu suất.

## QUY TẮC BẮT BUỘC
1. CHỈ sử dụng đúng các con số có trong JSON. TUYỆT ĐỐI không bịa thêm số liệu, thành tích, kỹ năng hay sự kiện không có trong dữ liệu.
2. Không nhắc bất kỳ tên người nào; chỉ gọi nhân sự bằng mã ẩn danh (ví dụ {anon_code}) hoặc "nhân sự".
3. Không tính điểm, không đề xuất xếp loại A/B/C/D.
4. Ngày nghỉ phép đã duyệt KHÔNG phải là lỗi và KHÔNG được phê bình.
5. Nếu một tiêu chí nằm trong missing_data_criteria thì không tự suy đoán về tiêu chí đó.
6. Đầu ra ngắn gọn, rõ ràng, không dùng HTML:
   - strengths: tối đa 3 ý điểm mạnh bám sát số liệu thật (mảng rỗng nếu chưa có số liệu nổi bật).
   - improvements: tối đa 3 ý cần cải thiện bám sát số liệu thật (mảng rỗng nếu chưa có điểm yếu rõ rệt).
   - summary: 1 đoạn tóm tắt tối đa 300 ký tự.
   - anomalies: tối đa 3 dấu hiệu bất thường cần người chấm xem kỹ (ví dụ: chuyên cần giảm rõ rệt so với phòng, nhiều việc quá hạn chưa xong, vắng không phép nhiều); trả mảng rỗng [] nếu bình thường.

## DỮ LIỆU ẨN DANH
{facts_json}
"""


class PerformanceAIError(RuntimeError):
    """Lỗi khi gọi hoặc kiểm tra kết quả Gemini cho đánh giá hiệu suất."""


class PerformanceAITextOutput(BaseModel):
    strengths: List[str] = Field(default_factory=list)
    improvements: List[str] = Field(default_factory=list)
    summary: str = Field(default="")
    anomalies: List[str] = Field(default_factory=list)


def compute_goals_score(
    total_assigned: int,
    completed_on_time: int,
    completed_late: int,
    min_tasks: Optional[int] = None,
) -> Tuple[Optional[int], Optional[float], str]:
    """
    Hàm thuần tính điểm 'Hoàn thành mục tiêu' (goals) từ dữ liệu department_tasks:
    - Chỉ tính khi total_assigned >= EVALUATION_MIN_TASKS (mặc định 3); thiếu trả None.
    - Tỉ lệ = (completed_on_time + 0.5 * completed_late) / total_assigned
    - Ngưỡng: >=0.90 -> 5, >=0.75 -> 4, >=0.60 -> 3, >=0.40 -> 2, dưới 0.40 -> 1.
    Trả về (score_or_none, ratio_float_or_none, reason_str).
    """
    req_min = int(min_tasks if min_tasks is not None else payroll_config.EVALUATION_MIN_TASKS)
    assigned = max(0, int(total_assigned or 0))
    on_time = max(0, int(completed_on_time or 0))
    late = max(0, int(completed_late or 0))

    if assigned < req_min:
        return (
            None,
            None,
            f"chưa đủ số việc được giao tối thiểu ({assigned}/{req_min} việc)",
        )

    ratio = (Decimal(on_time) + Decimal("0.5") * Decimal(late)) / Decimal(assigned)
    ratio_float = round(float(ratio), 4)

    for threshold, score in payroll_config.EVALUATION_GOALS_THRESHOLDS:
        if ratio >= threshold:
            return (
                int(score),
                ratio_float,
                f"Tỉ lệ hoàn thành {round(ratio_float * 100, 1)}% ({on_time} đúng hạn, {late} trễ / {assigned} việc)",
            )

    return (
        1,
        ratio_float,
        f"Tỉ lệ hoàn thành {round(ratio_float * 100, 1)}% ({on_time} đúng hạn, {late} trễ / {assigned} việc)",
    )


def count_approved_rewards_in_period(
    conn: Any,
    employee_id: int,
    start_date: str,
    end_date: str,
) -> int:
    """Đếm số khen thưởng đã duyệt trong kỳ (TUYỆT ĐỐI không đọc hồ sơ kỷ luật)."""
    if conn is None or not employee_id:
        return 0
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT COUNT(*) AS cnt
                FROM `reward_discipline_records`
                WHERE `employee_id` = %s
                  AND `record_type` = %s
                  AND `status` = 'Đã duyệt'
                  AND `record_date` BETWEEN %s AND %s
                """,
                (int(employee_id), payroll_config.RECORD_TYPE_REWARD, start_date, end_date),
            )
            row = cursor.fetchone()
            return int((row or {}).get("cnt") or 0)
    except Exception:
        logger.exception("Lỗi đếm khen thưởng đã duyệt cho employee_id=%s", employee_id)
        return 0


def compute_employee_facts(
    conn: Any,
    employee: Dict[str, Any],
    start_date: str,
    end_date: str,
) -> Dict[str, Any]:
    """Thu thập toàn bộ facts thực tế bằng code cho 1 nhân viên trong kỳ."""
    att = compute_attendance_stats(conn, employee, start_date, end_date)
    present_days = int(att.get("present_days") or 0)
    late_days = int(att.get("late_days") or 0)
    absent_days = int(att.get("absent_days") or 0)
    leave_days = int(att.get("leave_days") or 0)
    working_days = present_days + absent_days

    attendance_rate = round(present_days / working_days, 4) if working_days > 0 else None
    late_rate = round(late_days / working_days, 4) if working_days > 0 else None

    tasks = compute_task_reference_stats(conn, int(employee["id"]), start_date, end_date)
    total_assigned = int(tasks.get("total_assigned") or 0)
    completed_on_time = int(tasks.get("completed_on_time") or 0)
    completed_late = int(tasks.get("completed_late") or 0)
    overdue_incomplete = int(tasks.get("overdue_incomplete") or 0)

    goals_score, task_completion_rate, goals_reason = compute_goals_score(
        total_assigned, completed_on_time, completed_late
    )
    approved_rewards = count_approved_rewards_in_period(
        conn, int(employee["id"]), start_date, end_date
    )

    return {
        "attendance": {
            "working_days": working_days,
            "present_days": present_days,
            "late_days": late_days,
            "absent_days": absent_days,
            "leave_days": leave_days,
            "attendance_rate": attendance_rate,
            "late_rate": late_rate,
        },
        "tasks": {
            "total_assigned": total_assigned,
            "completed_on_time": completed_on_time,
            "completed_late": completed_late,
            "overdue_incomplete": overdue_incomplete,
            "completion_rate": task_completion_rate,
        },
        "approved_rewards_count": approved_rewards,
        "_goals_score": goals_score,
        "_goals_reason": goals_reason,
    }


def compute_department_averages(
    facts_by_emp_id: Dict[int, Dict[str, Any]],
    emp_dept_by_id: Dict[int, str],
) -> Dict[str, Dict[str, Optional[float]]]:
    """Tính trung bình cùng phòng (tỉ lệ đi muộn, tỉ lệ hoàn thành việc) để so sánh."""
    dept_late: Dict[str, List[float]] = {}
    dept_task: Dict[str, List[float]] = {}

    for emp_id, facts in facts_by_emp_id.items():
        dept = emp_dept_by_id.get(emp_id, "")
        lr = facts["attendance"].get("late_rate")
        if lr is not None:
            dept_late.setdefault(dept, []).append(float(lr))
        tr = facts["tasks"].get("completion_rate")
        if tr is not None:
            dept_task.setdefault(dept, []).append(float(tr))

    all_depts = set(emp_dept_by_id.values())
    out: Dict[str, Dict[str, Optional[float]]] = {}
    for dept in all_depts:
        l_vals = dept_late.get(dept) or []
        t_vals = dept_task.get(dept) or []
        out[dept] = {
            "avg_late_rate": round(sum(l_vals) / len(l_vals), 4) if l_vals else None,
            "avg_task_completion_rate": round(sum(t_vals) / len(t_vals), 4) if t_vals else None,
        }
    return out


def compute_formula_scores_and_preview(
    facts: Dict[str, Any],
    snapshot: Dict[str, Any],
) -> Dict[str, Any]:
    """
    Tính điểm từng tiêu chí bằng công thức code (AI KHÔNG tính điểm):
    - attendance: compute_attendance_score
    - goals: compute_goals_score (None nếu < EVALUATION_MIN_TASKS)
    - quality, teamwork, learning: None ('chưa có nguồn dữ liệu')
    Đồng thời tính preview total_score & grade khi điền mặc định EVALUATION_DEFAULT_SCORE = 3 cho tiêu chí null.
    """
    att_cfg = snapshot.get("attendance") or {}
    att_score_dec = compute_attendance_score(
        facts["attendance"]["late_days"],
        facts["attendance"]["absent_days"],
        score_start=att_cfg.get("score_start"),
        late_penalty=att_cfg.get("late_penalty"),
        absent_penalty=att_cfg.get("absent_penalty"),
        score_min=att_cfg.get("score_min"),
    )

    goals_score = facts.get("_goals_score")
    goals_reason = str(facts.get("_goals_reason") or "")

    suggested_scores: Dict[str, Optional[Any]] = {
        "attendance": float(att_score_dec),
        "goals": goals_score,
        "quality": None,
        "teamwork": None,
        "learning": None,
    }
    criteria_reasons: Dict[str, str] = {
        "attendance": (
            f"Đi làm {facts['attendance']['present_days']}/{facts['attendance']['working_days']} ngày công, "
            f"{facts['attendance']['late_days']} đi muộn, {facts['attendance']['absent_days']} vắng không phép"
        ),
        "goals": goals_reason,
        "quality": NO_DATA_REASON,
        "teamwork": NO_DATA_REASON,
        "learning": NO_DATA_REASON,
    }

    criteria = snapshot.get("criteria") or []
    weights = {str(c["key"]): int(c["weight"]) for c in criteria}
    grades = snapshot.get("grades") or None

    resolved_scores: Dict[str, Any] = {}
    defaulted_criteria: List[str] = []
    for c in criteria:
        k = str(c["key"])
        if str(c.get("source")) == "auto":
            resolved_scores[k] = att_score_dec
        else:
            val = suggested_scores.get(k)
            if val is None:
                resolved_scores[k] = payroll_config.EVALUATION_DEFAULT_SCORE
                defaulted_criteria.append(k)
            else:
                resolved_scores[k] = int(val)

    total_dec, grade, grade_label = compute_total_and_grade(
        resolved_scores, weights=weights, thresholds=grades
    )

    return {
        "attendance_score": float(att_score_dec),
        "suggested_scores": suggested_scores,
        "criteria_reasons": criteria_reasons,
        "defaulted_criteria": defaulted_criteria,
        "preview_total_score": float(total_dec),
        "preview_grade": grade,
        "preview_grade_label": grade_label,
    }


def build_anonymous_facts_payload(
    anon_code: str,
    department: str,
    position: str,
    period: Dict[str, Any],
    facts: Dict[str, Any],
    dept_avg: Dict[str, Optional[float]],
    formula_result: Dict[str, Any],
) -> Dict[str, Any]:
    """
    Tạo payload JSON hoàn toàn ẩn danh để gửi Gemini.
    TUYỆT ĐỐI KHÔNG chứa: tên, mã NV, email, SĐT, CCCD, địa chỉ, ngày sinh, giới tính,
    lương, lý do nghỉ phép, hồ sơ kỷ luật.
    """
    missing_criteria = [
        k for k, v in formula_result["suggested_scores"].items() if v is None
    ]
    return {
        "anon_code": anon_code,
        "department": str(department or ""),
        "position": str(position or ""),
        "period": {
            "name": str(period.get("name") or ""),
            "type": str(period.get("period_type") or ""),
            "start_date": str(period.get("start_date") or "")[:10],
            "end_date": str(period.get("end_date") or "")[:10],
        },
        "attendance": dict(facts["attendance"]),
        "tasks": dict(facts["tasks"]),
        "approved_rewards_count": int(facts.get("approved_rewards_count") or 0),
        "department_average": {
            "avg_late_rate": dept_avg.get("avg_late_rate"),
            "avg_task_completion_rate": dept_avg.get("avg_task_completion_rate"),
        },
        "missing_data_criteria": missing_criteria,
    }


def _strip_html_and_pii(
    text: str,
    forbidden_tokens: List[str],
    max_len: int,
) -> str:
    clean = _HTML_TAG_RE.sub("", str(text or "")).strip()
    clean = re.sub(r"\s+", " ", clean)
    for tok in forbidden_tokens:
        t = (tok or "").strip()
        if len(t) >= 2:
            clean = re.sub(re.escape(t), "nhân sự", clean, flags=re.IGNORECASE)
    if len(clean) > max_len:
        clean = clean[: max_len - 1].rstrip() + "…"
    return clean


def sanitize_ai_text_output(
    raw_output: PerformanceAITextOutput,
    employee_full_name: str = "",
    employee_code: str = "",
) -> Dict[str, Any]:
    """Kiểm tra & làm sạch đầu ra Gemini: giới hạn độ dài, loại HTML, loại tên người."""
    forbidden = [x for x in (employee_full_name, employee_code) if x and len(x.strip()) >= 2]

    def _clean_list(items: List[str], max_items: int = 3, max_item_len: int = 220) -> List[str]:
        result: List[str] = []
        for item in (items or []):
            s = _strip_html_and_pii(str(item), forbidden, max_item_len)
            if s:
                result.append(s)
            if len(result) >= max_items:
                break
        return result

    return {
        "strengths": _clean_list(raw_output.strengths, max_items=3),
        "improvements": _clean_list(raw_output.improvements, max_items=3),
        "summary": _strip_html_and_pii(raw_output.summary, forbidden, max_len=300),
        "anomalies": _clean_list(raw_output.anomalies, max_items=3),
    }


class GeminiPerformanceAIService:
    """Wrapper gọi Gemini theo đúng cấu hình và pattern của gemini_service.py."""

    def __init__(self) -> None:
        self.api_key = os.getenv("GEMINI_API_KEY", "").strip()
        self.primary_model = os.getenv("GEMINI_MODEL", DEFAULT_GEMINI_MODEL).strip() or DEFAULT_GEMINI_MODEL
        self.fallback_model = (
            os.getenv("GEMINI_FALLBACK_MODEL", DEFAULT_GEMINI_FALLBACK_MODEL).strip()
            or DEFAULT_GEMINI_FALLBACK_MODEL
        )
        self.genai_client: Optional[genai.Client] = None
        self.is_configured = False

        if self.api_key and len(self.api_key) > 10:
            try:
                self.genai_client = genai.Client(
                    api_key=self.api_key,
                    http_options=types.HttpOptions(timeout=45000),
                )
                self.is_configured = True
            except Exception:
                logger.exception("Lỗi khởi tạo google.genai Client cho AI đánh giá hiệu suất")
                self.is_configured = False

    def _get_models_sequence(self) -> List[str]:
        models = [self.primary_model]
        if self.fallback_model and self.fallback_model != self.primary_model:
            models.append(self.fallback_model)
        return models

    def generate_narrative(
        self,
        anonymous_facts: Dict[str, Any],
        max_retries_per_model: int = 2,
        retry_sleep_seconds: float = 1.0,
    ) -> Tuple[PerformanceAITextOutput, str]:
        """
        Gọi Gemini viết nhận xét từ anonymous_facts (structured output, temperature=0).
        Trả về (PerformanceAITextOutput, model_name).
        Lỗi -> raise PerformanceAIError (không fallback nhận xét giả).
        """
        if not self.is_configured or self.genai_client is None:
            raise PerformanceAIError("Chưa cấu hình GEMINI_API_KEY cho AI đánh giá hiệu suất.")

        prompt = AI_NARRATIVE_PROMPT_TEMPLATE.format(
            anon_code=anonymous_facts.get("anon_code", "F01"),
            facts_json=json.dumps(anonymous_facts, ensure_ascii=False, indent=2),
        )
        config = types.GenerateContentConfig(
            temperature=0,
            response_mime_type="application/json",
            response_schema=PerformanceAITextOutput,
        )

        last_error: Optional[Exception] = None
        models_sequence = self._get_models_sequence()

        for model_name in models_sequence:
            for attempt in range(1, max_retries_per_model + 1):
                try:
                    resp = self.genai_client.models.generate_content(
                        model=model_name,
                        contents=[prompt],
                        config=config,
                    )
                    parsed = getattr(resp, "parsed", None)
                    if parsed is None:
                        raw_text = getattr(resp, "text", None)
                        if raw_text:
                            parsed = PerformanceAITextOutput.model_validate_json(raw_text)
                    elif isinstance(parsed, dict):
                        parsed = PerformanceAITextOutput.model_validate(parsed)

                    if not isinstance(parsed, PerformanceAITextOutput):
                        raise ValueError(
                            f"Gemini trả về định dạng không hợp lệ (type={type(parsed).__name__})"
                        )
                    return parsed, model_name
                except Exception as exc:
                    last_error = exc
                    err_str = str(exc)
                    logger.warning(
                        "Lỗi gọi Gemini đánh giá hiệu suất model=%s (lần %d/%d): %s",
                        model_name,
                        attempt,
                        max_retries_per_model,
                        exc,
                    )
                    if "429" in err_str or "RESOURCE_EXHAUSTED" in err_str or "404" in err_str or "NOT_FOUND" in err_str:
                        break
                    if attempt < max_retries_per_model:
                        time.sleep(retry_sleep_seconds)

        raise PerformanceAIError(
            f"Tất cả model Gemini ({', '.join(models_sequence)}) đều thất bại: {last_error}"
        ) from last_error


performance_ai_service = GeminiPerformanceAIService()
