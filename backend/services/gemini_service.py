import json
import logging
import os
import time
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv
from google import genai
from google.genai import types

from backend.services.scoring import CVEvaluation

# Tự động nạp biến môi trường từ cả thư mục hiện tại, backend và root
load_dotenv()
load_dotenv(os.path.join(os.path.dirname(os.path.dirname(__file__)), ".env"))
load_dotenv(os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), ".env"))

logger = logging.getLogger(__name__)

ALLOWED_CV_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg", ".webp"}
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}

DEFAULT_GEMINI_MODEL = "gemini-2.5-flash"
DEFAULT_GEMINI_FALLBACK_MODEL = "gemini-3.5-flash-lite"

CV_PROMPT_TEMPLATE = """Bạn là chuyên viên tuyển dụng giàu kinh nghiệm, chấm CV RẤT NGHIÊM KHẮC và khách quan.
Đánh giá CV đính kèm so với ĐÚNG tin tuyển dụng sau.

## TIN TUYỂN DỤNG
- Vị trí: {job_title}
- Phòng ban/lĩnh vực: {department}
- Mô tả công việc: {description}
- Yêu cầu ứng viên: {requirements}
- Yêu cầu BẮT BUỘC (must-have):
{must_have}
- Yêu cầu ưu tiên (nice-to-have):
{nice_to_have}
- Số năm kinh nghiệm liên quan tối thiểu: {min_experience_years}

## NGUYÊN TẮC
1. Chỉ chấm dựa trên BẰNG CHỨNG có trong CV. Không cộng điểm vì CV trình bày đẹp, văn phong hay, nhiều số liệu hoặc thành tích không liên quan.
2. Kinh nghiệm/kỹ năng thuộc LĨNH VỰC KHÁC không tính là liên quan (ví dụ marketing không có giá trị cho vị trí kỹ sư phần mềm; bán hàng không có giá trị cho kế toán; kỹ thuật không có giá trị cho vị trí nhân sự).
3. Kỹ năng mềm và ngoại ngữ chỉ là điểm cộng nhỏ, không bù được việc thiếu chuyên môn.
4. Một kỹ năng chỉ tính "yes" khi CV cho thấy đã dùng trong công việc/dự án hoặc được học/chứng nhận. Chỉ liệt kê tên trong mục kỹ năng mà không có ngữ cảnh thì tính "partial".
5. Trường skills, matched_skills phải là kỹ năng THẬT có trong CV. Tuyệt đối không gán kỹ năng của vị trí tuyển cho ứng viên. missing_skills là các must-have/nice-to-have mà CV không thể hiện.
6. Nếu danh sách must-have trống, tự rút 3-6 yêu cầu cốt lõi từ tên vị trí và mô tả, rồi dùng chúng để kiểm tra.

## THỨ TỰ LÀM
1) Xác định lĩnh vực chuyên môn chính của ứng viên (candidate_field) dựa trên kinh nghiệm và học vấn.
2) So với lĩnh vực của vị trí tuyển: field_match = same | related | different.
3) Với TỪNG must-have, theo đúng thứ tự trong danh sách: found = yes | partial | no kèm trích dẫn ngắn từ CV làm bằng chứng. Không có bằng chứng thì bắt buộc là "no" và evidence ghi "Không có trong CV".
4) Tính relevant_experience_years: chỉ cộng số năm làm việc ĐÚNG lĩnh vực của vị trí tuyển.
5) Chấm điểm từng mục theo thang: skills 0-40 (mức độ khớp must-have và nice-to-have), experience 0-30 (kinh nghiệm liên quan so với mức yêu cầu), education 0-15 (học vấn, chứng chỉ liên quan), projects 0-10 (dự án/thành tựu liên quan trực tiếp), soft_skills 0-5.
6) Trích full_name, birth_date (DD/MM/YYYY hoặc null), phone, email thật trong CV (null nếu không có), skills (4-10 kỹ năng thật), strengths (2-4 điểm mạnh riêng của ứng viên), experience_match (1 câu), reason (2-3 câu giải thích tổng quan, nêu rõ nếu ứng viên khác ngành).

Chỉ dùng số nguyên cho điểm. Điểm cao chỉ dành cho hồ sơ thật sự khớp; đừng chấm nới tay."""


class CVScoringError(RuntimeError):
    """Lỗi khi phân tích hoặc chấm điểm CV bằng Gemini AI."""


def _parse_list(raw: Any) -> List[str]:
    if isinstance(raw, list):
        return [str(x).strip() for x in raw if str(x).strip()]
    if isinstance(raw, str) and raw.strip():
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, list):
                return [str(x).strip() for x in parsed if str(x).strip()]
        except Exception:
            pass
    return []


def _format_bullets(items: List[str]) -> str:
    if not items:
        return "Không có"
    return "\n".join(f"- {item}" for item in items)


def build_prompt(job: Dict[str, Any]) -> str:
    job_title = (job.get("title") or "").strip() or "Không có"
    department = (job.get("department") or "").strip() or "Không có"
    description = (job.get("description") or "").strip() or "Không có"
    requirements = (job.get("requirements") or "").strip() or "Không có"
    must_have_list = _parse_list(job.get("must_have") or job.get("mustHave"))
    nice_to_have_list = _parse_list(job.get("nice_to_have") or job.get("niceToHave"))
    min_exp = job.get("min_experience_years")
    if min_exp is None:
        min_exp = job.get("minExperienceYears", 0)
    min_exp_val = int(min_exp or 0)

    return CV_PROMPT_TEMPLATE.format(
        job_title=job_title,
        department=department,
        description=description,
        requirements=requirements,
        must_have=_format_bullets(must_have_list),
        nice_to_have=_format_bullets(nice_to_have_list),
        min_experience_years=min_exp_val,
    )


class GeminiCVParserService:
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
                logger.info(
                    "Gemini AI sẵn sàng (primary=%s, fallback=%s)",
                    self.primary_model,
                    self.fallback_model,
                )
            except Exception:
                logger.exception("Lỗi khởi tạo google.genai Client")
                self.is_configured = False
        else:
            logger.warning(
                "CẢNH BÁO: Chưa cấu hình GEMINI_API_KEY hợp lệ! Chức năng chấm CV bằng AI sẽ báo lỗi phân tích."
            )

    def _get_models_sequence(self) -> List[str]:
        models = [self.primary_model]
        if self.fallback_model and self.fallback_model != self.primary_model:
            models.append(self.fallback_model)
        return models

    def _extract_text_from_pdf(self, pdf_path: str) -> str:
        import pypdf

        reader = pypdf.PdfReader(pdf_path)
        pages_text = [page.extract_text() or "" for page in reader.pages]
        return "\n".join(pages_text).strip()

    def _prepare_contents(self, file_path: str, prompt: str) -> List[Any]:
        if not file_path or not os.path.exists(file_path):
            raise CVScoringError(f"Không tìm thấy tệp CV tại đường dẫn: {file_path}")

        file_ext = os.path.splitext(file_path)[1].lower()
        if file_ext not in ALLOWED_CV_EXTENSIONS:
            raise CVScoringError(
                f"Định dạng tệp '{file_ext}' không được hỗ trợ. Chỉ chấp nhận PDF và ảnh (PNG, JPG, JPEG, WEBP)."
            )

        if file_ext in IMAGE_EXTENSIONS:
            from PIL import Image

            img = Image.open(file_path)
            return [prompt, img]

        # PDF: ưu tiên upload lên Gemini Files API; nếu upload lỗi thì đọc text bằng pypdf
        assert self.genai_client is not None
        try:
            uploaded_file = self.genai_client.files.upload(file=file_path)
            return [prompt, uploaded_file]
        except Exception as upload_err:
            logger.warning(
                "Upload PDF lên Gemini Files API thất bại (%s: %s), chuyển sang trích xuất text bằng pypdf.",
                type(upload_err).__name__,
                upload_err,
            )
            try:
                pdf_text = self._extract_text_from_pdf(file_path)
            except Exception as pdf_err:
                raise CVScoringError(
                    f"Không thể upload PDF và cũng lỗi trích xuất text bằng pypdf: {pdf_err}"
                ) from pdf_err

            if not pdf_text.strip():
                raise CVScoringError(
                    "Không thể upload tệp PDF và cũng không trích xuất được văn bản từ PDF."
                )
            combined_prompt = f"{prompt}\n\nVĂN BẢN TRÍCH XUẤT TỪ FILE CV:\n{pdf_text[:10000]}"
            return [combined_prompt]

    def evaluate_cv(
        self,
        file_path: str,
        job: Dict[str, Any],
        max_retries_per_model: int = 2,
        retry_sleep_seconds: float = 1.5,
    ) -> CVEvaluation:
        """
        Gọi Google Gemini với structured output (CVEvaluation).
        Retry tối đa `max_retries_per_model` lần cho mỗi model, sau đó chuyển sang model dự phòng.
        Nếu tất cả thất bại: ghi log đầy đủ và raise CVScoringError (tuyệt đối không fallback chấm điểm giả).
        """
        if not self.is_configured or self.genai_client is None:
            raise CVScoringError("Chưa cấu hình GEMINI_API_KEY cho hệ thống chấm CV AI.")

        prompt = build_prompt(job)
        contents = self._prepare_contents(file_path, prompt)

        config = types.GenerateContentConfig(
            temperature=0,
            response_mime_type="application/json",
            response_schema=CVEvaluation,
        )

        last_error: Optional[Exception] = None
        models_sequence = self._get_models_sequence()

        for model_name in models_sequence:
            for attempt in range(1, max_retries_per_model + 1):
                try:
                    resp = self.genai_client.models.generate_content(
                        model=model_name,
                        contents=contents,
                        config=config,
                    )
                    evaluation = getattr(resp, "parsed", None)
                    if evaluation is None or not isinstance(evaluation, CVEvaluation):
                        raise ValueError(
                            f"Gemini trả về resp.parsed không hợp lệ (type={type(evaluation).__name__})"
                        )
                    logger.info(
                        "Chấm CV thành công với model=%s (attempt=%d, field_match=%s)",
                        model_name,
                        attempt,
                        evaluation.field_match,
                    )
                    return evaluation
                except Exception as exc:
                    last_error = exc
                    err_str = str(exc)
                    logger.exception(
                        "Lỗi gọi Gemini model=%s (lần %d/%d, loại lỗi=%s)",
                        model_name,
                        attempt,
                        max_retries_per_model,
                        type(exc).__name__,
                    )
                    # Nếu hết quota (429) hoặc model không tồn tại (404) thì chuyển ngay sang model dự phòng
                    if "429" in err_str or "RESOURCE_EXHAUSTED" in err_str or "404" in err_str or "NOT_FOUND" in err_str:
                        break
                    if attempt < max_retries_per_model:
                        time.sleep(retry_sleep_seconds)

        raise CVScoringError(
            f"Tất cả model Gemini ({', '.join(models_sequence)}) đều thất bại. Lỗi cuối ({type(last_error).__name__}): {last_error}"
        ) from last_error


gemini_cv_service = GeminiCVParserService()
