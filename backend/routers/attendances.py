import os
import json
import time as pytime
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
from datetime import datetime, date, time
from dotenv import load_dotenv

# Nạp biến môi trường từ .env
load_dotenv()
load_dotenv(os.path.join(os.path.dirname(os.path.dirname(__file__)), "..", ".env"))
load_dotenv(os.path.join(os.path.dirname(os.path.dirname(__file__)), ".env"))

from backend.routers.employees import get_db
from backend.routers.users_roles import SEED_USERS, ensure_roles_and_users_seed
from backend.services.auth_deps import get_current_auth_user, require_admin_or_hr
from backend.services.payroll_service import ensure_month_not_finalized

router = APIRouter(prefix="/api/attendances", tags=["Attendances"])

def _time_to_minutes(t_str: Optional[str]) -> Optional[int]:
    if not t_str:
        return None
    parts = str(t_str).strip().split(":")
    if len(parts) < 2:
        return None
    try:
        return int(parts[0]) * 60 + int(parts[1])
    except Exception:
        return None


def compute_worked_minutes(check_in_time: Optional[str], check_out_time: Optional[str]) -> Optional[int]:
    """
    Tính số phút làm việc thực tế theo quy tắc Chấm giờ linh hoạt (Flexible Time):
    - Nghỉ trưa cố định 12:00 - 13:30 (90 phút). Trừ đúng phần giao với khung nghỉ trưa.
    - Ví dụ: vào 08:05, ra 17:35 -> tổng 570p - 90p nghỉ trưa = 480p (đủ 8 tiếng = 1 công).
    """
    in_min = _time_to_minutes(check_in_time)
    out_min = _time_to_minutes(check_out_time)
    if in_min is None or out_min is None or out_min <= in_min:
        return None
    lunch_start = 12 * 60       # 12:00
    lunch_end = 13 * 60 + 30    # 13:30
    lunch_overlap = max(0, min(out_min, lunch_end) - max(in_min, lunch_start))
    return max(0, (out_min - in_min) - lunch_overlap)


def _fmt_hms(total_minutes: int, sec: int) -> str:
    h = (total_minutes // 60) % 24
    m = total_minutes % 60
    return f"{h:02d}:{m:02d}:{sec:02d}"


def _build_seed_attendances() -> List[Dict[str, Any]]:
    """
    Khởi tạo dữ liệu chấm công tự nhiên như người thật cho toàn bộ 28 nhân viên (user_id 1..28)
    từ 01/09/2026 đến sáng 26/11/2026 theo quy tắc Chấm giờ linh hoạt (Flexible Time):
    - Khung giờ vào linh hoạt: 07:30 - 09:00, làm đủ 8 tiếng (trừ 1h30 nghỉ trưa 12:00-13:30) = Đúng giờ (1 công).
    - Chủ nhật: Nghỉ ('--:--:--').
    - Sáng 26/11/2026 (hôm nay ~08:09): đa số nhân viên đã check-in từ 07:41-08:08 (chưa check-out), một số đang trên đường đến.
    """
    import datetime as dt_mod
    import random

    rng = random.Random(20261126)
    records: List[Dict[str, Any]] = []
    rec_id = 1

    APPROVED_LEAVES = [
        {"user_id": 8, "start_date": "2026-11-05", "end_date": "2026-11-06"},
        {"user_id": 25, "start_date": "2026-11-06", "end_date": "2026-11-06"},
        {"user_id": 14, "start_date": "2026-11-18", "end_date": "2026-11-19"},
        {"user_id": 21, "start_date": "2026-11-24", "end_date": "2026-11-24"},
    ]

    # Tôn trọng ngày nhận việc của nhân sự mới (user 28: Vũ Thị Mai nhận việc 2026-11-06)
    USER_HIRE_DATES = {
        28: "2026-11-06",
    }

    # Mỗi nhân viên có thói quen giờ đi làm riêng tự nhiên (người thích đi sớm, người hay đi khung 8:10-8:35)
    user_habit_offset = {uid: rng.randint(-12, 24) for uid in range(1, 29)}

    start_d = dt_mod.date(2026, 9, 1)
    end_d = dt_mod.date(2026, 11, 26)
    today_str = "2026-11-26"
    curr = start_d

    while curr <= end_d:
        d_str = curr.strftime("%Y-%m-%d")
        is_sunday = (curr.weekday() == 6)
        is_today_morning = (d_str == today_str)

        for uid in range(1, 29):
            hire_d = USER_HIRE_DATES.get(uid)
            if hire_d and d_str < hire_d:
                continue

            if is_sunday:
                records.append({
                    "id": rec_id,
                    "user_id": uid,
                    "date": d_str,
                    "check_in_time": None,
                    "check_out_time": None,
                    "status": "--:--:--"
                })
                rec_id += 1
                continue

            on_leave = any(
                al["user_id"] == uid and al["start_date"] <= d_str <= al["end_date"]
                for al in APPROVED_LEAVES
            )
            if on_leave:
                records.append({
                    "id": rec_id,
                    "user_id": uid,
                    "date": d_str,
                    "check_in_time": None,
                    "check_out_time": None,
                    "status": "Nghỉ có phép"
                })
                rec_id += 1
                continue

            # Riêng sáng 26/11/2026 (~08:09 sáng): ~75% đã check-in (07:41-08:08), chưa ai check-out
            if is_today_morning:
                if rng.random() < 0.76:
                    in_min = rng.randint(7 * 60 + 41, 8 * 60 + 8)
                    in_t = _fmt_hms(in_min, rng.randint(2, 58))
                    records.append({
                        "id": rec_id,
                        "user_id": uid,
                        "date": d_str,
                        "check_in_time": in_t,
                        "check_out_time": None,
                        "status": "Đúng giờ"
                    })
                    rec_id += 1
                continue

            roll = rng.random()
            if roll < 0.03:
                # Vắng mặt (~3%)
                records.append({
                    "id": rec_id,
                    "user_id": uid,
                    "date": d_str,
                    "check_in_time": None,
                    "check_out_time": None,
                    "status": "Vắng mặt"
                })
            elif roll < 0.10:
                # Đi muộn thật: vào sau 09:00 (09:03 - 09:42)
                in_min = rng.randint(9 * 60 + 3, 9 * 60 + 42)
                out_min = in_min + rng.randint(520, 585)
                in_t = _fmt_hms(in_min, rng.randint(0, 59))
                out_t = _fmt_hms(out_min, rng.randint(0, 59))
                records.append({
                    "id": rec_id,
                    "user_id": uid,
                    "date": d_str,
                    "check_in_time": in_t,
                    "check_out_time": out_t,
                    "status": "Đi muộn"
                })
            elif roll < 0.145:
                # Về sớm: vào đúng khung linh hoạt (07:48 - 08:35) nhưng về trước khi đủ 8 tiếng làm việc
                in_min = rng.randint(7 * 60 + 48, 8 * 60 + 35)
                short_minutes = rng.randint(20, 75)
                out_min = in_min + 570 - short_minutes
                in_t = _fmt_hms(in_min, rng.randint(0, 59))
                out_t = _fmt_hms(out_min, rng.randint(0, 59))
                records.append({
                    "id": rec_id,
                    "user_id": uid,
                    "date": d_str,
                    "check_in_time": in_t,
                    "check_out_time": out_t,
                    "status": "Về sớm"
                })
            else:
                # Đúng giờ theo Flexible Time: vào 07:40 - 08:52, về đủ >= 8 tiếng làm việc (in + 9h30 + 1..25p)
                base_in = 8 * 60 + user_habit_offset[uid] + rng.randint(-12, 14)
                in_min = max(7 * 60 + 40, min(8 * 60 + 52, base_in))
                extra_stay = rng.randint(1, 24)
                out_min = in_min + 570 + extra_stay
                in_t = _fmt_hms(in_min, rng.randint(0, 59))
                out_t = _fmt_hms(out_min, rng.randint(0, 59))
                records.append({
                    "id": rec_id,
                    "user_id": uid,
                    "date": d_str,
                    "check_in_time": in_t,
                    "check_out_time": out_t,
                    "status": "Đúng giờ"
                })
            rec_id += 1
        curr += dt_mod.timedelta(days=1)

    return records


SEED_ATTENDANCES = _build_seed_attendances()


def ensure_attendances_seed(conn) -> None:
    """
    Tự động kiểm tra và tạo bảng attendances (cùng roles/users) và nạp bổ sung các ngày còn trống đến 26/11/2026
    (không ghi đè bản ghi đã có của người dùng trong cùng user_id + date).
    """
    try:
        ensure_roles_and_users_seed(conn)
        with conn.cursor() as cursor:
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS `attendances` (
                    `id` INT AUTO_INCREMENT PRIMARY KEY COMMENT 'Khóa chính tự tăng',
                    `user_id` INT NOT NULL COMMENT 'Khóa ngoại liên kết tới bảng users (users.id)',
                    `date` DATE NOT NULL COMMENT 'Ngày chấm công (YYYY-MM-DD)',
                    `check_in_time` TIME NULL COMMENT 'Giờ vào (HH:MM:SS)',
                    `check_out_time` TIME NULL COMMENT 'Giờ ra (HH:MM:SS)',
                    `status` ENUM('Đúng giờ', 'Đi muộn', 'Về sớm', 'Vắng mặt', 'Nghỉ có phép', '--:--:--') NOT NULL DEFAULT 'Đúng giờ' COMMENT 'Trạng thái chấm công',
                    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX `idx_att_user` (`user_id`),
                    INDEX `idx_att_date` (`date`),
                    INDEX `idx_att_status` (`status`),
                    CONSTRAINT `fk_attendance_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            """)
            conn.commit()

            cursor.execute(
                "SELECT COUNT(*) AS cnt FROM `attendances` WHERE `date` BETWEEN '2026-11-09' AND '2026-11-26'"
            )
            recent_cnt = int((cursor.fetchone() or {}).get("cnt") or 0)

            if recent_cnt < 400:
                cursor.execute("SELECT `id` FROM `users`")
                valid_user_ids = {int(r["id"]) for r in (cursor.fetchall() or [])}

                cursor.execute("SELECT `user_id`, DATE_FORMAT(`date`, '%Y-%m-%d') AS d FROM `attendances`")
                existing_pairs = {(int(r["user_id"]), str(r["d"])) for r in (cursor.fetchall() or [])}

                to_insert = [
                    (a["user_id"], a["date"], a["check_in_time"], a["check_out_time"], a["status"])
                    for a in SEED_ATTENDANCES
                    if a["user_id"] in valid_user_ids and (a["user_id"], a["date"]) not in existing_pairs
                ]
                if to_insert:
                    cursor.executemany(
                        """
                        INSERT INTO `attendances` (`user_id`, `date`, `check_in_time`, `check_out_time`, `status`)
                        VALUES (%s, %s, %s, %s, %s)
                        """,
                        to_insert,
                    )
                    conn.commit()
    except Exception as e:
        print(f"[Attendances Seed Error]: {e}")


class AttendanceCreateSchema(BaseModel):
    user_id: int
    date: str
    check_in_time: Optional[str] = None
    check_out_time: Optional[str] = None
    status: str = "Đúng giờ"


class AttendanceUpdateSchema(BaseModel):
    user_id: Optional[int] = None
    date: Optional[str] = None
    check_in_time: Optional[str] = None
    check_out_time: Optional[str] = None
    status: Optional[str] = None


class TimekeepingActionSchema(BaseModel):
    user_id: Optional[int] = None
    date: Optional[str] = None
    time_str: Optional[str] = None
    allow_override: Optional[bool] = False


def compute_attendance_status(check_in_time: Optional[str], check_out_time: Optional[str] = None) -> str:
    """
    Tính toán tự động trạng thái chấm công theo chế độ Chấm giờ linh hoạt (Flexible Time):
    - Chưa có check_in_time -> 'Vắng mặt'
    - Khung giờ vào linh hoạt: 07:30 - 09:00. Vào sau 09:00:00 -> 'Đi muộn'
    - Khi đã có check_out_time: tính thời gian làm việc thực tế (trừ nghỉ trưa 12:00 - 13:30 = 90 phút).
      Chỉ cần làm đủ >= 8 tiếng (480 phút) trong khung giờ cho phép (VD: vào 08:05, ra 17:35) -> 'Đúng giờ' (đủ 1 công).
      Nếu chưa đủ 8 tiếng -> 'Về sớm'.
    """
    if not check_in_time:
        return "Vắng mặt"
    norm_in = format_time_str(check_in_time) or "08:00:00"
    if norm_in > "09:00:00":
        return "Đi muộn"
    if check_out_time:
        norm_out = format_time_str(check_out_time) or "17:30:00"
        worked_mins = compute_worked_minutes(norm_in, norm_out)
        if worked_mins is not None and worked_mins < 480:
            return "Về sớm"
    return "Đúng giờ"


def format_time_str(val: Any) -> Optional[str]:
    if val is None:
        return None
    s = str(val)
    if len(s) == 7 and s[1] == ":":
        return "0" + s
    return s[:8]


def format_attendance(a: Dict[str, Any], users_map: Dict[int, Dict[str, Any]]) -> Dict[str, Any]:
    uid = int(a.get("user_id") or 1)
    uinfo = users_map.get(uid, {})
    d = a.get("date")
    date_str = d.strftime("%Y-%m-%d") if hasattr(d, "strftime") else str(d or "")[:10]
    return {
        "id": int(a["id"]),
        "user_id": uid,
        "userId": uid,
        "employee_name": a.get("employee_name") or uinfo.get("employee_name", ""),
        "employeeName": a.get("employee_name") or uinfo.get("employee_name", ""),
        "department": a.get("department") or uinfo.get("department", ""),
        "username": a.get("username") or uinfo.get("username", ""),
        "date": date_str,
        "check_in_time": format_time_str(a.get("check_in_time")),
        "checkInTime": format_time_str(a.get("check_in_time")),
        "check_out_time": format_time_str(a.get("check_out_time")),
        "checkOutTime": format_time_str(a.get("check_out_time")),
        "status": a.get("status", "Đúng giờ"),
        "hire_date": str(a.get("hire_date") or uinfo.get("hire_date") or "")[:10] if (a.get("hire_date") or uinfo.get("hire_date")) else None
    }


@router.get("")
def get_attendances(
    user_id: Optional[int] = Query(None),
    department: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    is_admin_or_hr = auth_user["role_name"] in ("Admin", "HR") or auth_user["role_id"] in (1, 2)
    # Nhân viên thường chỉ được xem lịch sử chấm công của chính mình (bỏ qua user_id gửi từ client)
    if not is_admin_or_hr:
        user_id = int(auth_user["user_id"])
        department = None
    conn = get_db()
    users_map = {u["id"]: u for u in SEED_USERS}

    if not conn:
        data = [format_attendance(a, users_map) for a in SEED_ATTENDANCES]
        if user_id:
            data = [a for a in data if a["user_id"] == user_id]
        if department and department != "Tất cả":
            data = [a for a in data if a["department"].lower() == department.lower()]
        if status and status != "Tất cả":
            data = [a for a in data if a["status"] == status]
        if date_from:
            data = [a for a in data if a["date"] >= date_from]
        if date_to:
            data = [a for a in data if a["date"] <= date_to]
        return {"success": True, "data": data, "total": len(data)}

    try:
        ensure_attendances_seed(conn)
        with conn.cursor() as cursor:
            query = """
                SELECT a.*, u.employee_name, u.department, u.username, COALESCE(e.hire_date, u.hire_date) AS hire_date
                FROM `attendances` a
                LEFT JOIN `users` u ON a.user_id = u.id
                LEFT JOIN `employees` e ON e.user_id = u.id
                WHERE 1=1
            """
            params = []
            if user_id:
                query += " AND a.user_id = %s"
                params.append(user_id)
            if department and department != "Tất cả":
                query += " AND u.department = %s"
                params.append(department)
            if status and status != "Tất cả":
                query += " AND a.status = %s"
                params.append(status)
            if date_from:
                query += " AND a.date >= %s"
                params.append(date_from)
            if date_to:
                query += " AND a.date <= %s"
                params.append(date_to)

            # LỌC CHẶT CHẼ: Nhân sự mới chỉ bắt đầu xuất hiện từ ngày nhận việc: a.date >= hire_date
            # Trước ngày nhận việc (a.date < hire_date) thì tuyệt đối không được có bản ghi chấm công
            query += " AND (COALESCE(u.hire_date, e.hire_date) IS NULL OR a.date >= COALESCE(u.hire_date, e.hire_date))"

            query += " ORDER BY a.date DESC, a.id ASC"
            cursor.execute(query, tuple(params))
            rows = cursor.fetchall() or []

            # Lấy danh sách đơn nghỉ phép Approved để đối chiếu
            try:
                cursor.execute(
                    """
                    SELECT user_id, DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date, DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date
                    FROM `leave_requests`
                    WHERE status = 'Approved'
                    """
                )
                approved_leaves = cursor.fetchall() or []
            except Exception:
                approved_leaves = []

            data = []
            for r in rows:
                item = format_attendance(r, users_map)
                # Nếu vắng mặt hoặc không check-in, kiểm tra xem có nằm trong đơn nghỉ phép Approved không
                if not item.get("check_in_time") or item.get("status") in ["Vắng mặt", "Nghỉ có phép"]:
                    u_leaves = [l for l in approved_leaves if int(l.get("user_id") or 0) == item["user_id"]]
                    if any(str(l["start_date"]) <= item["date"] <= str(l["end_date"]) for l in u_leaves):
                        item["status"] = "Nghỉ có phép"
                data.append(item)

            if status and status != "Tất cả":
                data = [d for d in data if d["status"] == status]

            return {"success": True, "data": data, "total": len(data)}
    finally:
        conn.close()


@router.get("/daily")
def get_daily_attendances(
    target_date: Optional[str] = Query(None),
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    Admin/HR: Lấy danh sách chấm công theo ngày của toàn bộ nhân sự đang làm việc
    (đã bao gồm employee_name, department, username, check_in_time, check_out_time, status)
    để frontend không cần gọi /api/users (admin_only).
    """
    date_str = (target_date or datetime.now().strftime("%Y-%m-%d"))[:10]
    try:
        is_sunday = datetime.strptime(date_str, "%Y-%m-%d").weekday() == 6
    except ValueError:
        is_sunday = False

    def _build_daily_rows(users_list: List[Dict[str, Any]], att_rows: List[Dict[str, Any]], approved_leaves: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        att_by_uid: Dict[int, Dict[str, Any]] = {}
        for a in att_rows:
            uid = int(a.get("user_id") or 0)
            if uid and uid not in att_by_uid:
                att_by_uid[uid] = a

        leave_uids = {
            int(l.get("user_id") or 0)
            for l in approved_leaves
            if str(l.get("start_date") or "")[:10] <= date_str <= str(l.get("end_date") or "")[:10]
        }

        result: List[Dict[str, Any]] = []
        for u in users_list:
            uid = int(u["id"])
            h_date = str(u.get("hire_date") or "")[:10]
            if h_date and h_date > date_str:
                continue

            found = att_by_uid.get(uid)
            if found:
                in_t = format_time_str(found.get("check_in_time"))
                out_t = format_time_str(found.get("check_out_time"))
                raw_st = found.get("status")
                if in_t:
                    final_st = compute_attendance_status(in_t, out_t)
                elif raw_st == "Nghỉ có phép" or uid in leave_uids:
                    final_st = "Nghỉ có phép"
                elif raw_st == "--:--:--" or is_sunday:
                    final_st = "--:--:--"
                else:
                    final_st = "Vắng mặt"
                result.append({
                    "id": int(found.get("id") or -uid),
                    "user_id": uid,
                    "employee_name": u.get("employee_name") or found.get("employee_name") or "",
                    "department": u.get("department") or found.get("department") or "",
                    "username": u.get("username") or found.get("username") or "",
                    "date": date_str,
                    "check_in_time": in_t,
                    "check_out_time": out_t,
                    "status": final_st,
                })
            else:
                result.append({
                    "id": -uid,
                    "user_id": uid,
                    "employee_name": u.get("employee_name") or "",
                    "department": u.get("department") or "",
                    "username": u.get("username") or "",
                    "date": date_str,
                    "check_in_time": None,
                    "check_out_time": None,
                    "status": "Nghỉ có phép" if uid in leave_uids else ("--:--:--" if is_sunday else "Vắng mặt"),
                })
        return result

    conn = get_db()
    if not conn:
        day_att = [a for a in SEED_ATTENDANCES if str(a.get("date") or "")[:10] == date_str]
        try:
            from backend.routers.leaves import SEED_LEAVE_REQUESTS
            app_leaves = [r for r in SEED_LEAVE_REQUESTS if r.get("status") == "Approved"]
        except Exception:
            app_leaves = []
        data = _build_daily_rows(SEED_USERS, day_att, app_leaves)
        return {"success": True, "data": data, "total": len(data)}

    try:
        ensure_attendances_seed(conn)
        with conn.cursor() as cursor:
            # Dựa vào bảng employees (chỉ nhân sự có hồ sơ nhân viên, loại bỏ tài khoản kỹ thuật như sysadmin)
            cursor.execute(
                """
                SELECT COALESCE(u.id, -e.id) AS id,
                       COALESCE(NULLIF(e.full_name, ''), u.employee_name, '') AS employee_name,
                       COALESCE(NULLIF(e.department, ''), u.department, '') AS department,
                       COALESCE(u.username, e.employee_code, '') AS username,
                       COALESCE(e.hire_date, u.hire_date) AS hire_date
                FROM `employees` e
                LEFT JOIN `users` u ON e.user_id = u.id
                WHERE e.status IS NULL OR e.status != 'Đã nghỉ việc'
                ORDER BY COALESCE(u.id, 999999) ASC, e.id ASC
                """
            )
            users_rows = cursor.fetchall() or []

            cursor.execute(
                "SELECT * FROM `attendances` WHERE `date` = %s ORDER BY `id` DESC",
                (date_str,),
            )
            att_rows = cursor.fetchall() or []

            try:
                cursor.execute(
                    """
                    SELECT user_id, DATE_FORMAT(start_date, '%%Y-%%m-%%d') AS start_date,
                           DATE_FORMAT(end_date, '%%Y-%%m-%%d') AS end_date
                    FROM `leave_requests`
                    WHERE status = 'Approved' AND start_date <= %s AND end_date >= %s
                    """,
                    (date_str, date_str),
                )
                app_leaves = cursor.fetchall() or []
            except Exception:
                app_leaves = []

            data = _build_daily_rows(users_rows, att_rows, app_leaves)
            return {"success": True, "data": data, "total": len(data)}
    except HTTPException:
        raise
    except Exception as e:
        print(f"[Attendances get_daily_attendances Error]: {e}")
        raise HTTPException(status_code=500, detail=f"Lỗi tải danh sách chấm công ngày: {str(e)}")
    finally:
        conn.close()


def _require_linked_employee_for_attendance(cursor, user_id: int) -> None:
    """Chặn tài khoản chưa liên kết hồ sơ nhân viên (employees.user_id) dùng endpoint chấm công cá nhân."""
    cursor.execute("SELECT `id` FROM `employees` WHERE `user_id` = %s LIMIT 1", (int(user_id),))
    if not cursor.fetchone():
        raise HTTPException(
            status_code=404,
            detail="Tài khoản này chưa liên kết hồ sơ nhân viên",
        )


@router.get("/me")
def get_my_attendances(
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    uid = int(auth_user["user_id"])
    conn = get_db()
    if conn:
        try:
            with conn.cursor() as cursor:
                _require_linked_employee_for_attendance(cursor, uid)
        finally:
            conn.close()
    return get_attendances(
        user_id=uid,
        department=None,
        status=None,
        date_from=date_from,
        date_to=date_to,
        auth_user=auth_user,
    )


@router.post("", status_code=status.HTTP_201_CREATED)
def create_attendance(
    payload: AttendanceCreateSchema,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    conn = get_db()
    new_id = len(SEED_ATTENDANCES) + 1
    if conn:
        try:
            ensure_attendances_seed(conn)
            with conn.cursor() as cursor:
                ensure_month_not_finalized(cursor, payload.date)
                cursor.execute("""
                    INSERT INTO `attendances` (`user_id`, `date`, `check_in_time`, `check_out_time`, `status`)
                    VALUES (%s, %s, %s, %s, %s)
                """, (payload.user_id, payload.date, payload.check_in_time, payload.check_out_time, payload.status))
                conn.commit()
                new_id = cursor.lastrowid
        finally:
            conn.close()
    return {
        "success": True,
        "message": "Đã thêm bản ghi chấm công thành công",
        "data": {
            "id": new_id,
            "user_id": payload.user_id,
            "date": payload.date,
            "check_in_time": payload.check_in_time,
            "check_out_time": payload.check_out_time,
            "status": payload.status
        }
    }


@router.put("/{attendance_id}")
def update_attendance(
    attendance_id: int,
    payload: AttendanceUpdateSchema,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    conn = get_db()
    if conn:
        try:
            ensure_attendances_seed(conn)
            with conn.cursor() as cursor:
                cursor.execute("SELECT `date` FROM `attendances` WHERE `id` = %s LIMIT 1", (attendance_id,))
                existing_row = cursor.fetchone()
                if existing_row and existing_row.get("date"):
                    ensure_month_not_finalized(cursor, existing_row.get("date"))
                if payload.date is not None:
                    ensure_month_not_finalized(cursor, payload.date)

                fields = []
                values = []
                if payload.user_id is not None:
                    fields.append("user_id = %s")
                    values.append(payload.user_id)
                if payload.date is not None:
                    fields.append("date = %s")
                    values.append(payload.date)
                if payload.check_in_time is not None:
                    fields.append("check_in_time = %s")
                    values.append(payload.check_in_time or None)
                if payload.check_out_time is not None:
                    fields.append("check_out_time = %s")
                    values.append(payload.check_out_time or None)
                if payload.status is not None:
                    fields.append("status = %s")
                    values.append(payload.status)

                if fields:
                    values.append(attendance_id)
                    cursor.execute(f"UPDATE `attendances` SET {', '.join(fields)} WHERE `id` = %s", tuple(values))
                    conn.commit()
        finally:
            conn.close()
    return {"success": True, "message": f"Đã cập nhật bản ghi chấm công #{attendance_id}"}


@router.delete("/{attendance_id}")
def delete_attendance(
    attendance_id: int,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    conn = get_db()
    if conn:
        try:
            with conn.cursor() as cursor:
                cursor.execute("SELECT `date` FROM `attendances` WHERE `id` = %s LIMIT 1", (attendance_id,))
                existing_row = cursor.fetchone()
                if existing_row and existing_row.get("date"):
                    ensure_month_not_finalized(cursor, existing_row.get("date"))
                cursor.execute("DELETE FROM `attendances` WHERE `id` = %s", (attendance_id,))
                conn.commit()
        finally:
            conn.close()
    return {"success": True, "message": f"Đã xóa bản ghi chấm công #{attendance_id}"}


def _get_today_for_user(target_user_id: int, target_date: Optional[str]) -> Dict[str, Any]:
    today_str = target_date or datetime.now().strftime("%Y-%m-%d")
    users_map = {u["id"]: u for u in SEED_USERS}
    conn = get_db()

    if not conn:
        found = next(
            (a for a in SEED_ATTENDANCES if int(a["user_id"]) == int(target_user_id) and str(a["date"]) == today_str),
            None
        )
        return {
            "success": True,
            "data": format_attendance(found, users_map) if found else None
        }

    try:
        ensure_attendances_seed(conn)
        with conn.cursor() as cursor:
            _require_linked_employee_for_attendance(cursor, int(target_user_id))
            cursor.execute("""
                SELECT a.*, u.employee_name, u.department, u.username
                FROM `attendances` a
                LEFT JOIN `users` u ON a.user_id = u.id
                WHERE a.user_id = %s AND a.date = %s
                ORDER BY a.id DESC
                LIMIT 1
            """, (int(target_user_id), today_str))
            row = cursor.fetchone()
            return {
                "success": True,
                "data": format_attendance(row, users_map) if row else None
            }
    finally:
        conn.close()


@router.get("/today/me")
def get_my_today_attendance(
    target_date: Optional[str] = Query(None),
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    return _get_today_for_user(int(auth_user["user_id"]), target_date)


@router.get("/today/{user_id}")
def get_today_attendance(
    user_id: int,
    target_date: Optional[str] = Query(None),
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """Giữ đường dẫn cũ nhưng KHÔNG tin tham số user_id từ client: luôn lấy từ JWT."""
    return _get_today_for_user(int(auth_user["user_id"]), target_date)


def _perform_check_in(
    target_user_id: int,
    date_str: Optional[str],
    time_str: Optional[str],
    allow_override: bool,
    require_linked_employee: bool = False,
    check_finalized: bool = False,
) -> Dict[str, Any]:
    now = datetime.now()
    today_str = date_str or now.strftime("%Y-%m-%d")
    now_time = format_time_str(time_str) or now.strftime("%H:%M:%S")
    if len(now_time) == 5:
        now_time = f"{now_time}:00"
    att_status = compute_attendance_status(now_time, None)
    users_map = {u["id"]: u for u in SEED_USERS}

    conn = get_db()
    if conn:
        try:
            ensure_attendances_seed(conn)
            with conn.cursor() as cursor:
                if check_finalized:
                    ensure_month_not_finalized(cursor, today_str)
                if require_linked_employee:
                    _require_linked_employee_for_attendance(cursor, int(target_user_id))
                cursor.execute(
                    "SELECT * FROM `attendances` WHERE `user_id` = %s AND `date` = %s ORDER BY `id` DESC LIMIT 1",
                    (int(target_user_id), today_str)
                )
                existing = cursor.fetchone()
                if existing and existing.get("check_in_time") and not allow_override:
                    raise HTTPException(
                        status_code=400,
                        detail="Bạn đã hoàn thành Check-in vào ca ngày hôm nay rồi!"
                    )

                if existing:
                    existing_out = format_time_str(existing.get("check_out_time"))
                    final_status = compute_attendance_status(now_time, existing_out)
                    cursor.execute("""
                        UPDATE `attendances`
                        SET `check_in_time` = %s, `status` = %s
                        WHERE `id` = %s
                    """, (now_time, final_status, existing["id"]))
                    conn.commit()
                    rec_id = existing["id"]
                else:
                    cursor.execute("""
                        INSERT INTO `attendances` (`user_id`, `date`, `check_in_time`, `check_out_time`, `status`)
                        VALUES (%s, %s, %s, NULL, %s)
                    """, (int(target_user_id), today_str, now_time, att_status))
                    conn.commit()
                    rec_id = cursor.lastrowid

                cursor.execute("""
                    SELECT a.*, u.employee_name, u.department, u.username
                    FROM `attendances` a
                    LEFT JOIN `users` u ON a.user_id = u.id
                    WHERE a.id = %s
                """, (rec_id,))
                row = cursor.fetchone()
                return {
                    "success": True,
                    "message": f"Cập nhật giờ vào ({now_time} - {row.get('status', att_status)}) thành công!",
                    "data": format_attendance(row, users_map)
                }
        finally:
            conn.close()

    existing = next(
        (a for a in SEED_ATTENDANCES if int(a["user_id"]) == int(target_user_id) and str(a["date"]) == today_str),
        None
    )
    if existing and existing.get("check_in_time") and not allow_override:
        raise HTTPException(status_code=400, detail="Bạn đã hoàn thành Check-in vào ca ngày hôm nay rồi!")

    if existing:
        existing["check_in_time"] = now_time
        existing["status"] = compute_attendance_status(now_time, existing.get("check_out_time"))
        return {
            "success": True,
            "message": f"Cập nhật giờ vào ({now_time} - {existing['status']}) thành công!",
            "data": format_attendance(existing, users_map)
        }

    new_id = max([a["id"] for a in SEED_ATTENDANCES] + [30]) + 1
    new_rec = {
        "id": new_id,
        "user_id": int(target_user_id),
        "date": today_str,
        "check_in_time": now_time,
        "check_out_time": None,
        "status": att_status
    }
    SEED_ATTENDANCES.append(new_rec)
    return {
        "success": True,
        "message": f"Check-in vào ca thành công lúc {now_time} ({att_status})!",
        "data": format_attendance(new_rec, users_map)
    }


@router.post("/check-in")
def check_in_attendance(
    payload: TimekeepingActionSchema,
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """Tự Check-in của chính mình: luôn lấy user_id từ JWT, bỏ qua user_id client gửi."""
    return _perform_check_in(
        int(auth_user["user_id"]),
        payload.date,
        payload.time_str,
        allow_override=False,
        require_linked_employee=True,
    )


@router.post("/manual-check-in")
def manual_check_in_attendance(
    payload: TimekeepingActionSchema,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """Admin/HR chấm bù hoặc sửa giờ vào cho nhân viên (chặn tháng đã chốt lương)."""
    if not payload.user_id:
        raise HTTPException(status_code=400, detail="Thiếu user_id nhân viên cần chấm bù")
    return _perform_check_in(
        int(payload.user_id),
        payload.date,
        payload.time_str,
        allow_override=bool(payload.allow_override),
        check_finalized=True,
    )


def _perform_check_out(
    target_user_id: int,
    date_str: Optional[str],
    time_str: Optional[str],
    allow_override: bool,
    require_linked_employee: bool = False,
    check_finalized: bool = False,
) -> Dict[str, Any]:
    now = datetime.now()
    today_str = date_str or now.strftime("%Y-%m-%d")
    now_time = format_time_str(time_str) or now.strftime("%H:%M:%S")
    if len(now_time) == 5:
        now_time = f"{now_time}:00"
    users_map = {u["id"]: u for u in SEED_USERS}

    conn = get_db()
    if conn:
        try:
            ensure_attendances_seed(conn)
            with conn.cursor() as cursor:
                if check_finalized:
                    ensure_month_not_finalized(cursor, today_str)
                if require_linked_employee:
                    _require_linked_employee_for_attendance(cursor, int(target_user_id))
                cursor.execute(
                    "SELECT * FROM `attendances` WHERE `user_id` = %s AND `date` = %s ORDER BY `id` DESC LIMIT 1",
                    (int(target_user_id), today_str)
                )
                existing = cursor.fetchone()
                if not existing or not existing.get("check_in_time"):
                    raise HTTPException(
                        status_code=400,
                        detail="Nhân viên chưa có giờ Check-in nên không thể Check-out!"
                    )
                if existing.get("check_out_time") and not allow_override:
                    raise HTTPException(
                        status_code=400,
                        detail="Bạn đã hoàn thành Check-out tan ca ngày hôm nay rồi!"
                    )

                in_time = format_time_str(existing.get("check_in_time"))
                new_status = compute_attendance_status(in_time, now_time)

                cursor.execute("""
                    UPDATE `attendances`
                    SET `check_out_time` = %s, `status` = %s
                    WHERE `id` = %s
                """, (now_time, new_status, existing["id"]))
                conn.commit()

                cursor.execute("""
                    SELECT a.*, u.employee_name, u.department, u.username
                    FROM `attendances` a
                    LEFT JOIN `users` u ON a.user_id = u.id
                    WHERE a.id = %s
                """, (existing["id"],))
                row = cursor.fetchone()
                return {
                    "success": True,
                    "message": f"Cập nhật giờ ra ({now_time}) thành công!",
                    "data": format_attendance(row, users_map)
                }
        finally:
            conn.close()

    existing = next(
        (a for a in SEED_ATTENDANCES if int(a["user_id"]) == int(target_user_id) and str(a["date"]) == today_str),
        None
    )
    if not existing or not existing.get("check_in_time"):
        raise HTTPException(status_code=400, detail="Nhân viên chưa có giờ Check-in nên không thể Check-out!")
    if existing.get("check_out_time") and not allow_override:
        raise HTTPException(status_code=400, detail="Bạn đã hoàn thành Check-out tan ca ngày hôm nay rồi!")

    existing["check_out_time"] = now_time
    existing["status"] = compute_attendance_status(existing.get("check_in_time"), now_time)

    return {
        "success": True,
        "message": f"Cập nhật giờ ra ({now_time}) thành công!",
        "data": format_attendance(existing, users_map)
    }


@router.post("/check-out")
def check_out_attendance(
    payload: TimekeepingActionSchema,
    auth_user: Dict[str, Any] = Depends(get_current_auth_user),
):
    """Tự Check-out của chính mình: luôn lấy user_id từ JWT, bỏ qua user_id client gửi."""
    return _perform_check_out(
        int(auth_user["user_id"]),
        payload.date,
        payload.time_str,
        allow_override=False,
        require_linked_employee=True,
    )


@router.post("/manual-check-out")
def manual_check_out_attendance(
    payload: TimekeepingActionSchema,
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """Admin/HR chấm bù hoặc sửa giờ ra cho nhân viên (chặn tháng đã chốt lương)."""
    if not payload.user_id:
        raise HTTPException(status_code=400, detail="Thiếu user_id nhân viên cần chấm bù")
    return _perform_check_out(
        int(payload.user_id),
        payload.date,
        payload.time_str,
        allow_override=bool(payload.allow_override),
        check_finalized=True,
    )


class AIReportRequestSchema(BaseModel):
    month: int
    year: int
    department: str = "Tất cả"
    report_data: Optional[List[Dict[str, Any]]] = None
    force_fallback: Optional[bool] = False


def build_monthly_summary(
    users_list: List[Dict[str, Any]],
    att_rows: List[Dict[str, Any]],
    month: int,
    year: int,
    department: Optional[str] = None,
    approved_leaves: Optional[List[Dict[str, Any]]] = None
) -> List[Dict[str, Any]]:
    """
    Tính toán tổng hợp từ bảng attendances và leave_requests trong tháng/năm:
    - total_working_days (Tổng ngày công thực tế)
    - leave_days (Số ngày nghỉ có phép đã duyệt)
    - late_count (Số lần đi muộn)
    - absent_days (Số ngày vắng mặt không phép)
    - on_time_count (Số lần đúng giờ)
    - early_leave_count (Số lần về sớm)
    """
    month_prefix = f"{int(year):04d}-{int(month):02d}"
    users_map = {int(u["id"]): u for u in users_list}
    leaves_list = approved_leaves or []

    # Lọc các bản ghi trong tháng được chọn
    month_records = []
    for r in att_rows:
        f = format_attendance(r, users_map)
        if f["date"].startswith(month_prefix):
            month_records.append(f)

    # Tập hợp các ngày có phát sinh chấm công trong tháng để đối chiếu vắng mặt
    active_dates = sorted(list({r["date"] for r in month_records}))

    summary_list: List[Dict[str, Any]] = []
    month_end_str = f"{int(year):04d}-{int(month):02d}-31"

    for u in users_list:
        uid = int(u["id"])
        u_dept = u.get("department") or ""
        u_hire = str(u.get("hire_date") or "")[:10]

        # Nếu nhân sự vào làm SAU tháng đang xem (ví dụ vào ngày 06/11 nhưng đang xem báo cáo Tháng 9 hoặc Tháng 10)
        # thì TUYỆT ĐỐI KHÔNG xuất hiện trong báo cáo tháng đó!
        if u_hire and u_hire > month_end_str:
            continue

        if department and department != "Tất cả" and u_dept.lower() != department.lower():
            continue

        user_recs = [r for r in month_records if int(r["user_id"]) == uid]
        rec_by_date = {r["date"]: r for r in user_recs}
        user_approved = [l for l in leaves_list if int(l.get("user_id") or 0) == uid]

        # Lọc các ngày làm việc tiêu chuẩn (loại trừ Chủ nhật, và loại trừ ngày TRƯỚC khi nhân viên vào làm)
        scheduled_working_dates = []
        for d_str in active_dates:
            try:
                if u_hire and d_str < u_hire:
                    continue
                if datetime.strptime(d_str, "%Y-%m-%d").weekday() != 6:
                    scheduled_working_dates.append(d_str)
            except Exception:
                scheduled_working_dates.append(d_str)

        total_working_days = 0
        leave_days = 0
        late_count = 0
        absent_days = 0
        on_time_count = 0
        early_leave_count = 0

        for d_str in active_dates:
            # Tuyệt đối không tính các ngày TRƯỚC khi nhân viên này được nhận vào làm
            if u_hire and d_str < u_hire:
                continue

            rec = rec_by_date.get(d_str)
            
            # Với ngày nghỉ cuối tuần (Chủ nhật hoặc trạng thái '--:--:--'), không tính vào ngày làm việc và không tính vắng mặt
            try:
                if datetime.strptime(d_str, "%Y-%m-%d").weekday() == 6 or (rec and rec.get("status") == "--:--:--"):
                    continue
            except Exception:
                if rec and rec.get("status") == "--:--:--":
                    continue

            # Nếu không có chấm công hoặc trạng thái vắng mặt / nghỉ phép
            if not rec or not rec.get("check_in_time") or rec.get("status") in ["Vắng mặt", "Nghỉ có phép"]:
                # Kiểm tra xem ngày này có nằm trong khoảng start_date -> end_date của đơn Approved không
                is_on_leave = any(
                    str(l.get("start_date"))[:10] <= d_str <= str(l.get("end_date"))[:10]
                    for l in user_approved
                )
                if is_on_leave:
                    leave_days += 1
                else:
                    absent_days += 1
            else:
                total_working_days += 1
                computed_st = compute_attendance_status(
                    rec.get("check_in_time"),
                    rec.get("check_out_time")
                )
                if computed_st == "Đi muộn":
                    late_count += 1
                elif computed_st == "Về sớm":
                    early_leave_count += 1
                else:
                    on_time_count += 1

        summary_list.append({
            "user_id": uid,
            "employee_name": u.get("employee_name", ""),
            "username": u.get("username", ""),
            "department": u_dept,
            "month": month,
            "year": year,
            "total_working_days": total_working_days,
            "leave_days": leave_days,
            "late_count": late_count,
            "absent_days": absent_days,
            "on_time_count": on_time_count,
            "early_leave_count": early_leave_count,
            "total_tracked_days": len(scheduled_working_dates)
        })

    return summary_list


@router.get("/monthly-report")
def get_monthly_attendance_report(
    month: int = Query(11, ge=1, le=12),
    year: int = Query(2026, ge=2020, le=2035),
    department: Optional[str] = Query(None),
    _user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    API Lấy dữ liệu Bảng Báo cáo Chấm công Tháng của toàn bộ nhân sự
    (Tự động liên kết đơn Nghỉ phép Approved để tính 'Nghỉ có phép' thay vì 'Vắng mặt')
    """
    conn = get_db()
    if not conn:
        try:
            from backend.routers.leaves import SEED_LEAVE_REQUESTS
            fallback_leaves = [r for r in SEED_LEAVE_REQUESTS if r["status"] == "Approved"]
        except Exception:
            fallback_leaves = []
        summary = build_monthly_summary(SEED_USERS, SEED_ATTENDANCES, month, year, department, fallback_leaves)
        return {"success": True, "data": summary, "total": len(summary)}

    try:
        ensure_attendances_seed(conn)
        with conn.cursor() as cursor:
            # Dựa vào bảng employees để không đưa tài khoản kỹ thuật (không có hồ sơ NV) vào báo cáo công
            cursor.execute("""
                SELECT COALESCE(u.id, -e.id) AS id,
                       COALESCE(NULLIF(e.full_name, ''), u.employee_name, '') AS employee_name,
                       COALESCE(NULLIF(e.department, ''), u.department, '') AS department,
                       COALESCE(u.username, e.employee_code, '') AS username,
                       COALESCE(e.hire_date, u.hire_date) AS hire_date
                FROM `employees` e
                LEFT JOIN `users` u ON e.user_id = u.id
                WHERE e.status IS NULL OR e.status != 'Đã nghỉ việc'
                ORDER BY COALESCE(u.id, 999999) ASC, e.id ASC
            """)
            users_rows = cursor.fetchall() or []

            month_prefix = f"{int(year):04d}-{int(month):02d}%"
            cursor.execute(
                """
                SELECT a.*, COALESCE(NULLIF(e.full_name, ''), u.employee_name) AS employee_name,
                       COALESCE(NULLIF(e.department, ''), u.department) AS department, u.username
                FROM `attendances` a
                INNER JOIN `employees` e ON e.user_id = a.user_id
                LEFT JOIN `users` u ON a.user_id = u.id
                WHERE CAST(a.date AS CHAR) LIKE %s
                ORDER BY a.date ASC, a.id ASC
                """,
                (month_prefix,)
            )
            att_rows = cursor.fetchall() or []

            # Lấy danh sách các đơn nghỉ phép đã được Approved
            try:
                cursor.execute(
                    """
                    SELECT lr.user_id, DATE_FORMAT(lr.start_date, '%%Y-%%m-%%d') as start_date, 
                           DATE_FORMAT(lr.end_date, '%%Y-%%m-%%d') as end_date, lt.name as leave_type_name
                    FROM `leave_requests` lr
                    JOIN `leave_types` lt ON lr.leave_type_id = lt.id
                    WHERE lr.status = 'Approved'
                    """
                )
                approved_leaves = cursor.fetchall() or []
            except Exception:
                approved_leaves = []

        summary = build_monthly_summary(users_rows, att_rows, month, year, department, approved_leaves)
        return {"success": True, "data": summary, "total": len(summary)}
    except HTTPException:
        raise
    except Exception as e:
        print(f"[Attendances get_monthly_attendance_report Error]: {e}")
        raise HTTPException(status_code=500, detail=f"Lỗi tải báo cáo chấm công tháng: {str(e)}")
    finally:
        conn.close()


def generate_smart_markdown_insights(
    report_data: List[Dict[str, Any]],
    month: int,
    year: int,
    department: str,
    is_fallback: bool = False,
    fallback_reason: str = ""
) -> str:
    """
    Tạo báo cáo phân tích Markdown chi tiết từ dữ liệu thật trên bảng
    (Dùng làm phương án dự phòng thông minh khi Gemini API hết quota hoặc mất kết nối)
    """
    if not report_data:
        return (
            f"### 📊 Báo cáo Phân tích Chấm công Tháng {month:02d}/{year}\n\n"
            f"Hiện chưa có dữ liệu chấm công trong **Tháng {month:02d}/{year}** "
            f"(Phòng ban: **{department}**) để phân tích. Vui lòng chọn tháng có dữ liệu chấm công (ví dụ: Tháng 11/2026)."
        )

    total_emp = len(report_data)
    total_work_days = sum(int(r.get("total_working_days", 0)) for r in report_data)
    total_late = sum(int(r.get("late_count", 0)) for r in report_data)
    total_absent = sum(int(r.get("absent_days", 0)) for r in report_data)
    total_tracked = sum(int(r.get("total_tracked_days", 0)) for r in report_data) or (total_work_days + total_absent)
    attendance_rate = round((total_work_days / total_tracked) * 100, 1) if total_tracked > 0 else 0.0
    punctuality_rate = (
        round(((total_work_days - total_late) / total_work_days) * 100, 1)
        if total_work_days > 0
        else 0.0
    )

    # Thống kê theo phòng ban để tìm phòng ban đi muộn nhiều nhất
    dept_stats: Dict[str, Dict[str, int]] = {}
    for r in report_data:
        d = r.get("department") or "Khác"
        if d not in dept_stats:
            dept_stats[d] = {"emp": 0, "work": 0, "late": 0, "absent": 0}
        dept_stats[d]["emp"] += 1
        dept_stats[d]["work"] += int(r.get("total_working_days", 0))
        dept_stats[d]["late"] += int(r.get("late_count", 0))
        dept_stats[d]["absent"] += int(r.get("absent_days", 0))

    sorted_depts_by_late = sorted(
        dept_stats.items(),
        key=lambda x: (x[1]["late"], x[1]["absent"]),
        reverse=True
    )
    most_late_dept, most_late_info = sorted_depts_by_late[0] if sorted_depts_by_late else ("Chưa có", {"emp": 0, "work": 0, "late": 0, "absent": 0})

    # Tìm các cá nhân xuất sắc (nhiều ngày công nhất, 0 đi muộn, 0 vắng mặt)
    excellent_individuals = [
        r for r in report_data
        if int(r.get("total_working_days", 0)) > 0
        and int(r.get("late_count", 0)) == 0
        and int(r.get("absent_days", 0)) == 0
    ]
    if not excellent_individuals:
        excellent_individuals = sorted(
            report_data,
            key=lambda r: (
                int(r.get("total_working_days", 0)),
                -int(r.get("late_count", 0)),
                -int(r.get("absent_days", 0))
            ),
            reverse=True
        )[:3]

    # Cá nhân cần lưu ý nhắc nhở (đi muộn hoặc vắng mặt nhiều)
    warning_individuals = [
        r for r in sorted(
            report_data,
            key=lambda r: (int(r.get("late_count", 0)) + int(r.get("absent_days", 0)), int(r.get("late_count", 0))),
            reverse=True
        )
        if int(r.get("late_count", 0)) > 0 or int(r.get("absent_days", 0)) > 0
    ][:4]

    dept_scope_label = "Toàn công ty" if department == "Tất cả" else f"Phòng {department}"

    lines = []
    if is_fallback:
        lines.extend([
            f"> ⚡ **Chế độ Dự phòng Kích hoạt ({fallback_reason or 'AI hết Quota hoặc gián đoạn kết nối'}):**",
            "> Hệ thống đã tự động chuyển sang **Bộ máy Phân tích Dự phòng (Smart HRM AI Fallback Engine)** để tính toán phân tích chính xác toàn bộ dữ liệu chấm công từ database mà không làm gián đoạn công việc của bạn.",
            ""
        ])

    lines.extend([
        f"## 🤖 Báo cáo AI Phân tích Chấm công — Tháng {month:02d}/{year} ({dept_scope_label})",
        "",
        "### 1. Đánh giá tổng quan tình hình chuyên cần",
        f"- **Quy mô nhân sự phân tích:** `{total_emp}` nhân sự ({dept_scope_label}).",
        f"- **Tổng số ngày công ghi nhận:** `{total_work_days}` ngày công (Tỷ lệ đi làm chuyên cần đạt **`{attendance_rate}%`**).",
        f"- **Tỷ lệ đúng giờ (Punctuality Rate):** Đạt **`{punctuality_rate}%`** trên tổng số ca làm việc.",
        f"- **Tổng số lượt đi muộn (sau 08:30):** `{total_late}` lượt | **Tổng số ngày vắng mặt:** `{total_absent}` ngày.",
        f"- **Nhận định chung:** "
        + (
            "Tình hình kỷ luật giờ giấc của đơn vị ở mức **Tốt**, đa số nhân viên tuân thủ giờ vào ca tiêu chuẩn."
            if punctuality_rate >= 75
            else "Tình hình tuân thủ giờ giấc cần **Chú ý chấn chỉnh**, tỷ lệ đi muộn/vắng mặt còn cao ở một số bộ phận."
        ),
        "",
        "### 2. Phân tích theo Phòng ban (Phòng ban đi muộn nhiều nhất)",
    ])

    if most_late_info["late"] > 0:
        lines.append(
            f"- ⚠️ **Phòng ban đi muộn nhiều nhất:** Phòng **{most_late_dept}** với **`{most_late_info['late']}` lần đi muộn** "
            f"(và `{most_late_info['absent']}` ngày vắng mặt trên tổng số `{most_late_info['emp']}` nhân sự)."
        )
    else:
        lines.append(
            "- ✅ **Tuyệt vời:** Không có phòng ban nào ghi nhận tình trạng đi muộn trong kỳ báo cáo này."
        )

    lines.append("- **Bảng tổng hợp chuyên cần theo từng phòng ban:**")
    for d_name, d_val in sorted_depts_by_late:
        lines.append(
            f"  - **{d_name}** ({d_val['emp']} nhân sự): `{d_val['work']}` ngày công | "
            f"`{d_val['late']}` lần đi muộn | `{d_val['absent']}` ngày vắng mặt."
        )

    lines.extend([
        "",
        "### 3. Cá nhân xuất sắc & Nhân sự cần lưu ý",
        "- 🏆 **Cá nhân chuyên cần xuất sắc (Đúng giờ 100%, không vắng mặt):**",
    ])

    for emp in excellent_individuals[:5]:
        lines.append(
            f"  - **{emp.get('employee_name')}** (*{emp.get('department')}*): "
            f"`{emp.get('total_working_days')}` ngày công, `0` đi muộn, `0` vắng mặt — **Xứng đáng biểu dương khen thưởng chuyên cần**."
        )

    if warning_individuals:
        lines.append("- 🔔 **Nhân sự cần HR nhắc nhở / hỗ trợ cải thiện giờ giấc:**")
        for emp in warning_individuals:
            lines.append(
                f"  - **{emp.get('employee_name')}** (*{emp.get('department')}*): "
                f"`{emp.get('total_working_days')}` ngày công, **`{emp.get('late_count')}` lần đi muộn**, **`{emp.get('absent_days')}` ngày vắng mặt**."
            )

    lines.extend([
        "",
        "### 4. Khuyến nghị & Lời khuyên hành động dành cho HR",
        f"1. **Làm việc với Trưởng bộ phận {most_late_dept}:** Trao đổi nguyên nhân nhân sự đi muộn sau 08:30 (do đặc thù công việc, ca kíp hay ý thức cá nhân) để điều chỉnh khung giờ linh hoạt (Flex-time) hoặc siết chặt nội quy.",
        "2. **Khen thưởng định kỳ (Micro-recognition):** Trao thưởng nóng hoặc cộng điểm KPI chuyên cần cho các cá nhân đạt **0 lần đi muộn & 100% ngày công** nêu trên để lan tỏa văn hóa đúng giờ.",
        "3. **Rà soát Chấm bù & Nghỉ phép:** Đối với các nhân sự có ngày `Vắng mặt`, HR cần kiểm tra xem nhân viên quên Check-in hay nghỉ có phép để thực hiện **Chấm bù** kịp thời trước kỳ chốt bảng lương.",
    ])

    return "\n".join(lines)


@router.post("/ai-insights")
def generate_ai_attendance_insights(
    payload: AIReportRequestSchema,
    auth_user: Dict[str, Any] = Depends(require_admin_or_hr),
):
    """
    API Phân tích đánh giá Chấm công bằng AI (Google Gemini):
    - Kết nối trực tiếp Google Gemini API (model gemini-2.5-flash)
    - Tích hợp Phương án dự phòng tự động (Auto-Fallback) khi Gemini hết quota (429) hoặc lỗi mạng
    """
    start_time = pytime.time()
    report_rows = payload.report_data
    if not report_rows:
        res = get_monthly_attendance_report(
            month=payload.month,
            year=payload.year,
            department=payload.department,
            _user=auth_user,
        )
        report_rows = res.get("data", [])

    # Nếu người dùng chủ động chọn chế độ dự phòng
    if payload.force_fallback:
        markdown_result = generate_smart_markdown_insights(
            report_rows,
            payload.month,
            payload.year,
            payload.department,
            is_fallback=True,
            fallback_reason="Người dùng chủ động chọn Chế độ Phân tích Dự phòng (Offline - Không tốn Quota)"
        )
        elapsed = round(pytime.time() - start_time, 2)
        return {
            "success": True,
            "is_fallback": True,
            "fallback_reason": "Chế độ Dự phòng Nội bộ (Offline)",
            "source": "Smart HRM AI Fallback Engine (Dự phòng cục bộ)",
            "execution_time_seconds": elapsed,
            "prompt_used": "Dựa vào dữ liệu này, hãy đánh giá tình hình chuyên cần, chỉ ra phòng ban nào đi muộn nhiều nhất, cá nhân nào xuất sắc, và đưa ra lời khuyên cho HR",
            "markdown": markdown_result
        }

    hidden_prompt = f"""
Bạn là Chuyên gia Phân tích Quản trị Nhân sự AI cấp cao (Senior HR Analytics AI Specialist).
Dưới đây là dữ liệu tổng hợp chấm công thực tế của nhân viên trong Tháng {payload.month:02d}/{payload.year} (Phạm vi phòng ban: {payload.department}):

```json
{json.dumps(report_rows, ensure_ascii=False, indent=2)}
```

YÊU CẦU BẮT BUỘC:
Dựa vào dữ liệu này, hãy đánh giá tình hình chuyên cần, chỉ ra phòng ban nào đi muộn nhiều nhất, cá nhân nào xuất sắc, và đưa ra lời khuyên cho HR.

HƯỚNG DẪN TRÌNH BÀY:
- Trình bày hoàn toàn bằng tiếng Việt, ngôn phong chuyên nghiệp, công tâm, mang tính hành động cao.
- Sử dụng Markdown chuẩn với 4 mục chính rõ ràng:
  ## 🤖 Báo cáo AI Phân tích Chấm công — Tháng {payload.month:02d}/{payload.year} ({payload.department})
  ### 1. Đánh giá tổng quan tình hình chuyên cần
  ### 2. Phòng ban đi muộn nhiều nhất & Phân tích theo bộ phận
  ### 3. Vinh danh cá nhân xuất sắc & Nhân sự cần cải thiện
  ### 4. Lời khuyên & Đề xuất hành động chiến lược cho HR
""".strip()

    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    fallback_reason = ""

    if api_key and len(api_key) > 10:
        try:
            import google.generativeai as genai
            genai.configure(api_key=api_key)
            # Thử các model Gemini khả dụng nhất
            candidate_models = ["gemini-2.5-flash", "gemini-flash-latest", "gemini-2.5-flash-lite", "gemini-2.5-pro"]
            for model_name in candidate_models:
                try:
                    model = genai.GenerativeModel(model_name)
                    response = model.generate_content(hidden_prompt)
                    if response and getattr(response, "text", None):
                        elapsed = round(pytime.time() - start_time, 2)
                        return {
                            "success": True,
                            "is_fallback": False,
                            "source": f"Google Gemini AI ({model_name})",
                            "model_name": model_name,
                            "execution_time_seconds": elapsed,
                            "prompt_used": "Dựa vào dữ liệu này, hãy đánh giá tình hình chuyên cần, chỉ ra phòng ban nào đi muộn nhiều nhất, cá nhân nào xuất sắc, và đưa ra lời khuyên cho HR",
                            "markdown": response.text.strip()
                        }
                except Exception as inner_e:
                    err_str = str(inner_e)
                    print(f"[Gemini Model {model_name} Error]: {err_str}")
                    if "429" in err_str or "RESOURCE_EXHAUSTED" in err_str or "quota" in err_str.lower():
                        fallback_reason = "API Google Gemini đã hết hạn mức Quota (429 - Resource Exhausted)"
                    elif not fallback_reason:
                        fallback_reason = f"Lỗi gọi model {model_name} ({err_str[:80]})"
                    continue
        except Exception as e:
            err_str = str(e)
            print(f"[Gemini General Error]: {err_str}")
            if "429" in err_str or "RESOURCE_EXHAUSTED" in err_str or "quota" in err_str.lower():
                fallback_reason = "API Google Gemini đã hết hạn mức Quota (429 - Resource Exhausted)"
            else:
                fallback_reason = f"Kết nối AI gián đoạn ({err_str[:80]})"
    else:
        fallback_reason = "Chưa phát hiện khóa GEMINI_API_KEY hợp lệ trong hệ thống"

    # Kích hoạt Phương án Dự phòng Thông minh (Smart Fallback Engine)
    markdown_result = generate_smart_markdown_insights(
        report_rows,
        payload.month,
        payload.year,
        payload.department,
        is_fallback=True,
        fallback_reason=fallback_reason
    )
    elapsed = round(pytime.time() - start_time, 2)
    return {
        "success": True,
        "is_fallback": True,
        "fallback_reason": fallback_reason,
        "source": "Smart HRM AI Fallback Engine (Dự phòng thông minh)",
        "execution_time_seconds": elapsed,
        "prompt_used": "Dựa vào dữ liệu này, hãy đánh giá tình hình chuyên cần, chỉ ra phòng ban nào đi muộn nhiều nhất, cá nhân nào xuất sắc, và đưa ra lời khuyên cho HR",
        "markdown": markdown_result
    }



