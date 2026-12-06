# Smart AI HRM System

> **Đồ án Tốt nghiệp — Ngành Công nghệ Thông tin**  
> **Trường Đại học Kiến trúc Đà Nẵng**  
> **Đề tài:** *Xây dựng website quản lý nhân sự tích hợp AI hỗ trợ tuyển dụng cho doanh nghiệp vừa và nhỏ*

![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.135-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-18.3-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-InnoDB-4479A1?logo=mysql&logoColor=white)
![Gemini AI](https://img.shields.io/badge/Google%20Gemini-2.5%20Flash-8E75B2?logo=googlegemini&logoColor=white)

---

## 1. Giới thiệu tổng quan

**Smart AI HRM System** là hệ thống web quản trị nguồn nhân lực (HRM) kết hợp trí tuệ nhân tạo (Google Gemini) thiết kế dành cho doanh nghiệp vừa và nhỏ (SME). Hệ thống số hóa trọn vẹn vòng đời nhân sự từ **tuyển dụng ứng viên công khai, sàng lọc CV bằng AI, chuyển đổi thành nhân viên thử việc**, đến **chấm công linh hoạt, nghỉ phép, tăng ca, giao việc phòng ban, đánh giá hiệu suất, khen thưởng – kỷ luật và tính lương tự động**.

### Quy mô thực tế của hệ thống
- **16 phân hệ nghiệp vụ** liên thông dữ liệu khép kín.
- **28 bảng cơ sở dữ liệu** MySQL InnoDB (`utf8mb4_unicode_ci`).
- **21 router / 171 route API** chuẩn RESTful (FastAPI + OpenAPI Swagger).
- **30 màn hình giao diện** (React MVC) hỗ trợ **4 chủ đề giao diện** (`Modern`, `Classic`, `Cyberpunk`, `Grimdark`).
- **3 điểm tích hợp Google Gemini AI** (Tuyển dụng CV, Đánh giá hiệu suất ẩn danh, Báo cáo chấm công).
- **28 tệp kiểm thử tự động `pytest` (133 test cases)** ở Backend.

---

## 2. Tính năng nổi bật

### 2.1. Module AI Hỗ trợ Tuyển dụng (Trọng tâm đề tài)
- **Trang tuyển dụng công khai (`/careers/:slug`)**: Hiển thị tin tuyển dụng (JD) và tiếp nhận hồ sơ ứng viên kèm tệp CV (`.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`, tối đa 5 MB).
- **Sàng lọc & Chấm điểm CV bằng Google Gemini (`gemini-2.5-flash` / dự phòng `gemini-3.5-flash-lite`)**:
  - Ép kiểu đầu ra JSON có cấu trúc (**Structured Output** với `Pydantic` `CVEvaluation`, `temperature = 0`).
  - Hỗ trợ đọc đa phương thức (ảnh qua Pillow Vision, PDF qua Gemini Files API kèm dự phòng `pypdf`).
  - Đối chiếu từng yêu cầu bắt buộc (`must_have`) kèm **trích dẫn bằng chứng** từ CV và chấm 5 tiêu chí (thang 100: Kỹ năng 40, Kinh nghiệm 30, Học vấn 15, Dự án 10, Kỹ năng mềm 5).
  - **Cơ chế Ngưỡng trần cứng (Hard Cap)** ở Backend chống AI chấm vống: Trái ngành hoàn toàn (≤ 15), Ngành liên quan (≤ 60), Thiếu toàn bộ / ≥ 50% `must_have` (≤ 15 / ≤ 30), Thiếu số năm kinh nghiệm tối thiểu (≤ 69).
- **Chấm điểm hàng loạt (Batch)** và **Chấm lại (`re-score`)**, không bịa điểm khi AI gặp lỗi.
- **Bảo vệ tệp CV riêng tư**: Lưu ngoài thư mục tĩnh (`private_uploads/cvs/<uuid>.<ext>`), kiểm tra chữ ký nhị phân (magic bytes / Pillow), chống Path Traversal, giới hạn tốc độ 10 lượt/IP/giờ và chỉ cho phép `Admin`/`HR` xem qua luồng `Blob` có xác thực JWT.
- **Tuyển dụng nguyên tử (Atomic Hiring Transaction)**: Khi chuyển ứng viên sang `Đã tuyển dụng`, hệ thống tự động tạo đồng bộ **5 bản ghi** trong 1 giao dịch MySQL (`FOR UPDATE`): tài khoản `users` (kèm mật khẩu tạm 10 ký tự dùng một lần), hồ sơ `employees`, hợp đồng thử việc 60 ngày `contracts`, hồ sơ lương `salary_profiles` và 12 ngày phép năm `leave_balances`.

### 2.2. Quản lý nhân sự nội bộ & Tích hợp AI mở rộng
- **Phân quyền RBAC đa tầng**: 3 vai trò chính (`Admin`, `HR`, `Employee`), phạm vi quản lý động **Trưởng phòng ban** (`department_heads`, tự mở khóa 5 tab quản lý phòng trên Cổng nhân viên) và đối tượng công khai (**Ứng viên**).
- **Chấm công Flexible Time & Báo cáo AI**: Tính công đủ 8 giờ/ngày sau khi trừ khung nghỉ trưa 12:00–13:30; tích hợp AI sinh báo cáo phân tích chuyên cần tháng dạng Markdown (có fallback xác định).
- **Nghỉ phép, Tăng ca & Ngày lễ**: Tự nhận diện hệ số tăng ca (`Ngày thường` ×1,5; `Chủ nhật` ×2,0; `Ngày lễ` ×3,0), đối chiếu giờ tăng ca thực tế từ chấm công (`min(approved, actual)`), khởi tạo nhanh 11 ngày lễ Việt Nam (2025–2028).
- **Tính lương chính xác bằng số nguyên VND & `Decimal`**: Tổng hợp ngày công, tiền tăng ca (tự tách phần miễn thuế), thưởng khen thưởng, thưởng KPI theo xếp loại đánh giá (`A=1.0`, `B=0.8`, `C=0.5`, `D=0.0`), bảo hiểm bắt buộc 10,5% (có trần), giảm trừ gia cảnh và thuế TNCN lũy tiến 5 bậc. Tự động khóa chỉnh sửa công/OT/thưởng sau khi Admin chốt kỳ lương.
- **Đánh giá hiệu suất tích hợp AI ẩn danh (Privacy-by-Design)**: Tự tính điểm Chuyên cần và Hoàn thành mục tiêu từ dữ liệu thật; ẩn danh hoàn toàn PII (chỉ gửi mã `F01`, `F02`..., không gửi họ tên/CCCD/kỷ luật) sang Gemini để sinh nhận xét sơ bộ; duyệt hàng loạt tự động bỏ qua xếp loại `A`, `D` và phiếu bất thường để con người thẩm định.
- **Công việc phòng ban, Thông báo nội bộ & Phân tích nhân sự**: Giao việc theo phòng ban, thông báo sự kiện tự động, thông báo chung theo phòng/toàn công ty và bảng điều khiển phân tích KPI, nhân khẩu học, xu hướng chấm công.

---

## 3. Kiến trúc & Công nghệ sử dụng

```mermaid
flowchart LR
    Client["Frontend SPA\nReact 18 + TypeScript + Vite\n(Mô hình MVC, Tailwind CSS)"]
    API["Backend REST API\nFastAPI + Uvicorn\n(Router - Service - Config, JWT/RBAC)"]
    DB[("MySQL InnoDB\n28 bảng (smart_hrm)")]
    Files["Local Storage\nPublic: avatars, branding\nPrivate: cvs (UUID, không mount tĩnh)"]
    AI["Google Gemini API\ngemini-2.5-flash\n(fallback: gemini-3.5-flash-lite)"]

    Client -- "HTTP/JSON + Bearer JWT" --> API
    API -- "Parameterized SQL" --> DB
    API --> Files
    API -- "Structured JSON / Vision / Files API" --> AI
```

| Tầng | Công nghệ & Phiên bản |
|---|---|
| **Frontend** | React `18.3.1`, TypeScript `5.7.3`, Vite `6.1.0`, Tailwind CSS `3.4.17`, Axios `1.7.9`, Lucide React `0.475.0`, Fontsource |
| **Backend** | Python `3.12`, FastAPI `0.135.1`, Uvicorn `0.42.0`, Pydantic `2.11.9`, `mysqlclient` (`MySQLdb`), PyJWT `2.12.1`, `bcrypt`, Pillow `10.4.0`, `pypdf` `6.20.1` |
| **Cơ sở dữ liệu** | MySQL (XAMPP / InnoDB, `utf8mb4_unicode_ci`) |
| **AI / LLM** | Google Gemini API (`google-genai 1.70.0`, `gemini-2.5-flash`, fallback `gemini-3.5-flash-lite`) |
| **Kiểm thử** | `pytest 9.0.0` (28 tệp / 133 hàm kiểm thử Backend) |

---

## 4. Cấu trúc thư mục

```text
DATN_QLNS_NEW/
├── .env.example                 # Mẫu biến môi trường (không chứa khóa bí mật)
├── .gitignore                   # Chặn .env, uploads, private_uploads, cache, node_modules
├── backend/
│   ├── main.py                  # Điểm khởi chạy FastAPI, CORS, StaticFiles & 23 routers
│   ├── config/
│   │   └── payroll_config.py    # Cấu hình tập trung: lương, thuế, BH, OT, ngày lễ, KPI, CV, theme
│   ├── database/                # Tệp SQL khởi tạo / migration cơ sở dữ liệu
│   ├── routers/                 # 21 tệp router API (171 endpoints)
│   ├── services/                # 11 tệp dịch vụ nghiệp vụ (AI Gemini, Scoring, Hire, Payroll, CV Storage...)
│   └── tests/                   # 28 tệp kiểm thử tự động pytest (133 test cases)
└── frontend/
    └── hrm-frontend/
        ├── index.html           # Anti-FOUC theme script & entry point
        ├── package.json         # Khai báo thư viện Frontend
        └── src/
            ├── models/          # 21 lớp giao tiếp API & xử lý dữ liệu miền
            ├── controllers/     # 8 Custom Hook Controllers
            ├── views/
            │   ├── pages/       # 29 màn hình chính
            │   └── components/  # 62 component UI (bao gồm CandidateJobLandingPage)
            ├── types/           # 13 tệp định nghĩa TypeScript interfaces
            └── services/        # apiClient (Axios + JWT interceptor), ThemeService
```

---

## 5. Hướng dẫn cài đặt và chạy cục bộ

### 5.1. Yêu cầu môi trường
- **Python 3.12+**
- **Node.js 18+** và **npm**
- **MySQL** (khuyến nghị XAMPP) chạy trên cổng `3306`

### 5.2. Cấu hình biến môi trường
Sao chép `.env.example` thành `.env` tại thư mục gốc và điền thông số của bạn:

```env
GEMINI_API_KEY=""
GEMINI_MODEL="gemini-2.5-flash"
GEMINI_FALLBACK_MODEL="gemini-3.5-flash-lite"

DB_HOST="localhost"
DB_USER="root"
DB_PASS=""
DB_NAME="smart_hrm"

API_PORT=8001
JWT_SECRET="thay-bang-chuoi-bi-mat-ngau-nhien"
```

> **Lưu ý:** Frontend mặc định kết nối tới `http://localhost:8001/api` (có thể tùy chỉnh qua biến `VITE_API_BASE_URL`). Hãy đảm bảo `API_PORT` khớp cổng này.

### 5.3. Khởi tạo cơ sở dữ liệu
1. Khởi động MySQL trong XAMPP và mở **phpMyAdmin**.
2. Tạo cơ sở dữ liệu mới tên **`smart_hrm`** với bảng mã `utf8mb4_unicode_ci`.
3. Import tệp SQL cơ sở dữ liệu vào `smart_hrm`.

### 5.4. Chạy Backend (FastAPI)
Cài đặt các gói Python cần thiết và khởi chạy máy chủ API từ thư mục gốc dự án:

```powershell
pip install fastapi uvicorn pydantic mysqlclient PyJWT bcrypt python-dotenv python-multipart google-genai google-generativeai pillow pypdf pytest
python -m backend.main
```
- API chạy tại: `http://localhost:8001`
- Tài liệu Swagger UI: `http://localhost:8001/docs`

### 5.5. Chạy Frontend (React + Vite)
Mở terminal mới và chạy:

```powershell
cd frontend/hrm-frontend
npm install
npm run dev
```
- Truy cập giao diện web tại địa chỉ Vite hiển thị (mặc định `http://localhost:5173`).

### 5.6. Chạy bộ kiểm thử tự động (Backend)
Từ thư mục gốc dự án:

```powershell
pytest backend/tests
```

---

## 6. Giới hạn hiện tại và Hướng phát triển

- **Giới hạn hiện tại**: Chưa tích hợp gửi email thật qua SMTP (lịch phỏng vấn hiện đánh dấu cờ thông báo giả lập); module AI tuyển dụng chưa hỗ trợ định dạng `.docx`/`.txt` và chưa có tính năng sinh câu hỏi phỏng vấn tự động; chưa có cấu hình Docker/CI-CD và bộ kiểm thử tự động phía Frontend.
- **Hướng phát triển**: Đưa tác vụ chấm CV vào hàng đợi bất đồng bộ (Celery/Redis), tích hợp AI gợi ý câu hỏi phỏng vấn dựa trên `missing_skills`, kết nối máy chủ SMTP gửi thư mời phỏng vấn kèm lịch `.ics`, hoàn thiện bảo mật chuẩn Production (Refresh Token, Redis Rate Limit, CORS theo tên miền thật) và đóng gói Docker Compose.

---

## 7. Thông tin tác giả

- **Sinh viên thực hiện:** `[Họ và tên sinh viên]` — MSSV: `[MSSV]` — Lớp: `[Lớp]`
- **Giảng viên hướng dẫn:** `[Học hàm/học vị, Họ và tên GVHD]`
- **Đơn vị:** Khoa Công nghệ Thông tin — Trường Đại học Kiến trúc Đà Nẵng
- **GitHub:** [TrungNC133/DATN_website_quanlynhansu](https://github.com/TrungNC133/DATN_website_quanlynhansu)
