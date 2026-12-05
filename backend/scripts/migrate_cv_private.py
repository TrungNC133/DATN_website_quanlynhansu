"""
Script chuyển CV ứng viên cũ từ backend/uploads/cvs sang thư mục riêng tư backend/private_uploads/cvs.

HƯỚNG DẪN CHẠY AN TOÀN:
1. Sao lưu database `smart_hrm` và thư mục `backend/uploads/cvs`.
2. Chạy thử (mặc định --dry-run, KHÔNG thay đổi file hay database):
     python -m backend.scripts.migrate_cv_private --dry-run
3. Đọc kỹ báo cáo kết quả (số file sẽ chuyển, bản ghi thiếu file, file mồ côi).
4. Thực hiện chuyển (COPY sang private_uploads/cvs với tên UUID mới, cập nhật DB, GIỮ NGUYÊN file gốc):
     python -m backend.scripts.migrate_cv_private --apply
5. Mở web kiểm tra xem CV ứng viên bằng tài khoản Admin/HR hoạt động bình thường.
6. Chỉ sau khi đã xác nhận ổn định mới xóa thư mục `backend/uploads/cvs` cũ bằng tay.
"""
import argparse
import os
import shutil
import sys
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional, Set

# Cho phép chạy trực tiếp hoặc qua python -m backend.scripts.migrate_cv_private
_PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(_PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(_PROJECT_ROOT))

from backend.config import payroll_config
from backend.routers.employees import get_db
from backend.services.cv_storage import detect_cv_content_type, resolve_private_cv_path


def _resolve_old_cv_file(raw_cv_url: str, old_cvs_dir: Path) -> Optional[Path]:
    """Tìm file CV gốc nằm trong old_cvs_dir (hỗ trợ cả đường dẫn tuyệt đối cũ lẫn tương đối)."""
    if not raw_cv_url:
        return None
    old_root = old_cvs_dir.resolve()
    raw = raw_cv_url.strip()

    candidates_to_try: List[Path] = []
    # 1. Nếu DB lưu đường dẫn tuyệt đối hoặc tương đối trực tiếp
    p_direct = Path(raw)
    if p_direct.is_absolute():
        candidates_to_try.append(p_direct)
    # 2. Thử lấy basename trong old_cvs_dir (cách an toàn nhất)
    base_name = os.path.basename(raw.replace("\\", "/"))
    if base_name and base_name not in (".", ".."):
        candidates_to_try.append(old_root / base_name)

    for cand_path in candidates_to_try:
        try:
            resolved = cand_path.resolve()
        except Exception:
            continue
        if resolved.is_relative_to(old_root) and resolved != old_root and resolved.is_file():
            return resolved
    return None


def _detect_extension_for_migration(file_path: Path) -> str:
    """Ưu tiên đuôi theo chữ ký nội dung thật; fallback về đuôi gốc nếu là file hợp lệ cũ."""
    try:
        with open(file_path, "rb") as f:
            data = f.read()
        ext, _mime = detect_cv_content_type(data)
        return ext
    except Exception:
        ext = file_path.suffix.lower()
        return ext if ext in (".pdf", ".jpg", ".jpeg", ".png", ".webp") else ".pdf"


def migrate_cvs(
    conn: Any,
    old_cvs_dir: Path,
    new_cvs_dir: Path,
    apply: bool = False,
) -> Dict[str, Any]:
    """
    Chuyển CV từ old_cvs_dir sang new_cvs_dir (COPY, không xóa file gốc) và cập nhật candidates.cv_url.
    Idempotent: bản ghi đã nằm trong new_cvs_dir và có file tồn tại sẽ được bỏ qua.
    """
    old_root = old_cvs_dir.resolve()
    new_root = new_cvs_dir.resolve()
    if apply:
        new_root.mkdir(parents=True, exist_ok=True)

    migrated = 0
    skipped_already_private = 0
    missing_files: List[Dict[str, Any]] = []
    referenced_old_files: Set[Path] = set()
    actions: List[str] = []

    with conn.cursor() as cursor:
        cursor.execute(
            "SELECT id, full_name, cv_url FROM candidates WHERE cv_url IS NOT NULL AND TRIM(cv_url) != '' ORDER BY id ASC"
        )
        rows = cursor.fetchall() or []

        for row in rows:
            cid = int(row["id"])
            raw_cv = str(row.get("cv_url") or "").strip()

            # 1. Kiểm tra đã chuyển sang private_uploads/cvs chưa (idempotent)
            existing_private = resolve_private_cv_path(raw_cv, base_dir=new_root)
            if existing_private is not None and existing_private.is_file():
                skipped_already_private += 1
                continue

            # 2. Tìm file gốc trong old_cvs_dir
            src_file = _resolve_old_cv_file(raw_cv, old_root)
            if src_file is None:
                missing_files.append({"candidate_id": cid, "cv_url": raw_cv})
                continue

            referenced_old_files.add(src_file)
            real_ext = _detect_extension_for_migration(src_file)
            new_rel_name = f"{uuid.uuid4().hex}{real_ext}"
            dst_file = (new_root / new_rel_name).resolve()

            if apply:
                shutil.copy2(src_file, dst_file)
                cursor.execute(
                    "UPDATE candidates SET cv_url = %s WHERE id = %s",
                    (new_rel_name, cid),
                )
            actions.append(f"candidate_id={cid}: {src_file.name} -> {new_rel_name}")
            migrated += 1

        if apply and migrated > 0:
            conn.commit()

    # 3. Tìm file mồ côi trong old_cvs_dir không thuộc ứng viên nào
    orphan_files: List[str] = []
    if old_root.is_dir():
        for entry in sorted(old_root.iterdir()):
            if entry.is_file() and entry.resolve() not in referenced_old_files:
                orphan_files.append(entry.name)

    return {
        "mode": "apply" if apply else "dry-run",
        "migrated_count": migrated,
        "skipped_already_private": skipped_already_private,
        "missing_files_count": len(missing_files),
        "missing_files": missing_files,
        "orphan_files_count": len(orphan_files),
        "orphan_files": orphan_files,
        "actions": actions,
    }


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Di chuyển CV cũ từ backend/uploads/cvs sang backend/private_uploads/cvs (mặc định --dry-run)."
    )
    mode_group = parser.add_mutually_exclusive_group()
    mode_group.add_argument(
        "--dry-run",
        action="store_true",
        default=True,
        help="Chỉ xem trước thay đổi, KHÔNG sao chép file hay sửa DB (mặc định).",
    )
    mode_group.add_argument(
        "--apply",
        action="store_true",
        help="Thực hiện COPY file sang private_uploads/cvs và cập nhật DB (giữ nguyên file gốc).",
    )
    args = parser.parse_args()
    apply_mode = bool(args.apply)

    old_cvs_dir = Path(__file__).resolve().parents[1] / "uploads" / "cvs"
    new_cvs_dir = Path(payroll_config.PRIVATE_CV_DIR)

    conn = get_db()
    if not conn:
        print("LOI: Khong the ket noi co so du lieu qua get_db().", file=sys.stderr)
        return 1

    try:
        report = migrate_cvs(conn, old_cvs_dir=old_cvs_dir, new_cvs_dir=new_cvs_dir, apply=apply_mode)
    finally:
        conn.close()

    print(f"=== KET QUA MIGRATE CV ({report['mode'].upper()}) ===")
    print(f"- Thu muc cu  : {old_cvs_dir}")
    print(f"- Thu muc moi : {new_cvs_dir}")
    print(f"- So file {'da chuyen' if apply_mode else 'se chuyen'}: {report['migrated_count']}")
    print(f"- Da chuyen truoc do (bo qua): {report['skipped_already_private']}")
    print(f"- Ban ghi thieu file         : {report['missing_files_count']}")
    print(f"- File mo coi trong uploads  : {report['orphan_files_count']}")
    if report["actions"]:
        print("\nChi tiet:")
        for line in report["actions"]:
            print(f"  + {line}")
    if report["missing_files"]:
        print("\nBan ghi thieu file:")
        for m in report["missing_files"]:
            print(f"  ! candidate_id={m['candidate_id']} cv_url={m['cv_url']}")
    if report["orphan_files"]:
        print("\nFile mo coi:")
        for name in report["orphan_files"]:
            print(f"  ? {name}")

    if not apply_mode:
        print("\n[DRY-RUN] Chua co file hay du lieu DB nao bi thay doi.")
        print("Buoc tiep: sao luu DB + uploads/cvs, sau do chay:")
        print("  python -m backend.scripts.migrate_cv_private --apply")
    else:
        print("\n[APPLY] Da sao chep xong (GIU NGUYEN file goc). Kiem tra tren web roi moi xoa uploads/cvs bang tay.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
