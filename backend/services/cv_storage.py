"""
Service bảo mật & lưu trữ CV riêng tư:
- Lưu CV trong PRIVATE_CV_DIR (backend/private_uploads/cvs) với tên UUID ngẫu nhiên.
- Kiểm tra nội dung THẬT (magic bytes %PDF hoặc ảnh hợp lệ qua Pillow: JPG/PNG/WEBP), không tin đuôi/Content-Type.
- Đọc theo khối, vượt CV_MAX_FILE_SIZE_BYTES (mặc định 5MB) -> 413.
- Chống path traversal tuyệt đối: resolve và kiểm tra nằm trong PRIVATE_CV_DIR.
- Chống spam theo IP trong RAM: tối đa CV_PUBLIC_SUBMIT_RATE_LIMIT_PER_HOUR lượt/IP/giờ -> 429.
"""
import io
import time
import uuid
from collections import deque
from pathlib import Path
from typing import Deque, Dict, Optional, Tuple
from urllib.parse import unquote

from fastapi import HTTPException, Request, UploadFile, status
from PIL import Image

from backend.config import payroll_config

CHUNK_SIZE = 64 * 1024  # 64KB

_PIL_FORMAT_TO_EXT_MIME: Dict[str, Tuple[str, str]] = {
    "JPEG": (".jpg", "image/jpeg"),
    "PNG": (".png", "image/png"),
    "WEBP": (".webp", "image/webp"),
}

_RATE_LIMIT_WINDOW_SECONDS = 3600.0
_PUBLIC_CV_RATE_BUCKETS: Dict[str, Deque[float]] = {}


def get_private_cv_dir() -> Path:
    p = Path(payroll_config.PRIVATE_CV_DIR).resolve()
    p.mkdir(parents=True, exist_ok=True)
    return p


def reset_public_cv_rate_limit() -> None:
    """Dùng trong test để xóa bộ đếm rate limit trong RAM."""
    _PUBLIC_CV_RATE_BUCKETS.clear()


def extract_client_ip(request: Optional[Request]) -> str:
    if request is None:
        return "unknown"
    forwarded = request.headers.get("x-forwarded-for") if request.headers else None
    if forwarded:
        first = forwarded.split(",")[0].strip()
        if first:
            return first
    if request.client and request.client.host:
        return str(request.client.host)
    return "unknown"


def check_public_cv_rate_limit(client_ip: str, limit_per_hour: Optional[int] = None) -> None:
    limit = int(
        limit_per_hour
        if limit_per_hour is not None
        else payroll_config.CV_PUBLIC_SUBMIT_RATE_LIMIT_PER_HOUR
    )
    now = time.monotonic()
    cutoff = now - _RATE_LIMIT_WINDOW_SECONDS
    bucket = _PUBLIC_CV_RATE_BUCKETS.setdefault(client_ip or "unknown", deque())
    while bucket and bucket[0] < cutoff:
        bucket.popleft()
    if len(bucket) >= limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Bạn đã nộp quá {limit} hồ sơ trong 1 giờ. Vui lòng thử lại sau.",
        )
    bucket.append(now)


def detect_cv_content_type(data: bytes) -> Tuple[str, str]:
    """
    Kiểm tra nội dung THẬT của tệp CV (không tin đuôi file hay Content-Type từ client).
    Trả về (ext, media_type) hoặc ném HTTPException 400 nếu không hợp lệ.
    """
    if not data:
        raise HTTPException(status_code=400, detail="Tệp CV rỗng.")

    # PDF thật phải bắt đầu bằng chữ ký %PDF (cho phép UTF-8 BOM hoặc khoảng trắng đầu rất ngắn)
    head = data[:16].lstrip(b"\xef\xbb\xbf \t\r\n")
    if head.startswith(b"%PDF"):
        return ".pdf", "application/pdf"

    # Kiểm tra ảnh thật bằng Pillow
    try:
        with Image.open(io.BytesIO(data)) as img:
            fmt = (img.format or "").upper()
            img.verify()
        if fmt in _PIL_FORMAT_TO_EXT_MIME:
            return _PIL_FORMAT_TO_EXT_MIME[fmt]
    except Exception:
        pass

    raise HTTPException(
        status_code=400,
        detail="Nội dung tệp không hợp lệ. Chỉ chấp nhận tệp PDF hoặc ảnh thật (JPG, PNG, WEBP).",
    )


async def validate_and_read_cv_upload(
    upload_file: UploadFile,
    max_bytes: Optional[int] = None,
) -> Tuple[bytes, str, str]:
    """
    Đọc tệp CV theo khối (64KB), dừng ngay và báo 413 nếu vượt dung lượng cho phép,
    sau đó xác thực chữ ký nội dung thật.
    """
    limit = int(max_bytes if max_bytes is not None else payroll_config.CV_MAX_FILE_SIZE_BYTES)
    chunks = []
    total = 0
    while True:
        chunk = await upload_file.read(CHUNK_SIZE)
        if not chunk:
            break
        total += len(chunk)
        if total > limit:
            max_mb = max(1, round(limit / (1024 * 1024)))
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"Dung lượng tệp CV vượt quá giới hạn cho phép ({max_mb}MB).",
            )
        chunks.append(chunk)

    data = b"".join(chunks)
    ext, media_type = detect_cv_content_type(data)
    return data, ext, media_type


def save_private_cv_bytes(
    data: bytes,
    ext: str,
    base_dir: Optional[Path] = None,
) -> Tuple[str, Path]:
    """
    Lưu CV vào thư mục riêng tư với tên UUID ngẫu nhiên (không chứa tên gốc/tên người).
    Trả về (relative_path_for_db, full_resolved_path).
    """
    root = (base_dir.resolve() if base_dir is not None else get_private_cv_dir())
    root.mkdir(parents=True, exist_ok=True)
    safe_ext = ext.lower() if ext.startswith(".") else f".{ext.lower()}"
    rel_name = f"{uuid.uuid4().hex}{safe_ext}"
    target = (root / rel_name).resolve()
    if not target.is_relative_to(root) or target == root:
        raise HTTPException(status_code=400, detail="Đường dẫn lưu tệp không hợp lệ.")
    with open(target, "wb") as f:
        f.write(data)
    return rel_name, target


def resolve_private_cv_path(
    stored_path: Optional[str],
    base_dir: Optional[Path] = None,
) -> Optional[Path]:
    """
    Giải mã đường dẫn CV lưu trong DB và kiểm tra nghiêm ngặt nằm bên trong PRIVATE_CV_DIR.
    Chặn mọi path traversal (../, %2e%2e, đường dẫn tuyệt đối, null byte).
    Trả về Path hợp lệ hoặc None nếu không hợp lệ / nằm ngoài thư mục cho phép.
    """
    if not stored_path or not isinstance(stored_path, str):
        return None
    raw = stored_path.strip()
    if not raw or "\x00" in raw:
        return None

    # Chặn ký tự mã hóa URL traversal (%2e, %2f, %5c) và đường dẫn tuyệt đối
    decoded = unquote(raw)
    for candidate in (raw, decoded):
        if ".." in candidate or candidate.startswith(("/", "\\")):
            return None
        if len(candidate) >= 2 and candidate[1] == ":":
            return None

    normalized = raw.replace("\\", "/")
    parts = [p for p in normalized.split("/") if p]
    if not parts or any(p in (".", "..") for p in parts):
        return None

    root = (base_dir.resolve() if base_dir is not None else get_private_cv_dir())
    try:
        resolved = (root.joinpath(*parts)).resolve()
    except Exception:
        return None

    if resolved == root or not resolved.is_relative_to(root):
        return None
    return resolved


def detect_real_cv_mime_and_ext(file_path: Path) -> Tuple[str, str]:
    """Đọc nội dung thật của file trên đĩa để xác định (ext, media_type) trả về FileResponse."""
    with open(file_path, "rb") as f:
        data = f.read()
    return detect_cv_content_type(data)
