from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import os
from dotenv import load_dotenv

# Nạp biến môi trường từ tệp .env (GEMINI_API_KEY, DB_HOST, DB_USER, ...)
load_dotenv()
load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))
load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

from backend.routers import (
    employees,
    departments,
    analytics,
    candidates,
    job_postings,
    interviews,
    contracts,
    users_roles,
    attendances,
    leaves,
    payroll,
    overtime,
    rewards,
    account,
    settings,
    notifications,
    announcements,
    department_heads,
    department_tasks,
    performance,
    demo_seed,
)

app = FastAPI(
    title="Smart AI HRM System API",
    description="Hệ thống Quản lý Nhân sự Thông minh tích hợp AI Tuyển dụng (Google Gemini 1.5 Flash)",
    version="1.0.0"
)

# Cấu hình CORS cho phép Frontend kết nối
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Chỉ mount công khai các thư mục thật sự cần thiết (avatars, branding).
# Tuyệt đối KHÔNG mount /uploads tổng hay /uploads/cvs để tránh lộ CV ứng viên.
upload_dir = os.path.join(os.path.dirname(__file__), "uploads")
avatars_dir = os.path.join(upload_dir, "avatars")
branding_dir = os.path.join(upload_dir, "branding")
private_cvs_dir = os.path.join(os.path.dirname(__file__), "private_uploads", "cvs")
os.makedirs(avatars_dir, exist_ok=True)
os.makedirs(branding_dir, exist_ok=True)
os.makedirs(private_cvs_dir, exist_ok=True)
app.mount("/uploads/avatars", StaticFiles(directory=avatars_dir), name="uploads_avatars")
app.mount("/uploads/branding", StaticFiles(directory=branding_dir), name="uploads_branding")

# Đăng ký các Router API
app.include_router(employees.router)
app.include_router(departments.router)
app.include_router(analytics.router)
app.include_router(candidates.router)
app.include_router(job_postings.router)
app.include_router(interviews.router)
app.include_router(contracts.router)
app.include_router(users_roles.router)
app.include_router(attendances.router)
app.include_router(leaves.router)
app.include_router(payroll.router)
app.include_router(overtime.router)
app.include_router(rewards.router)
app.include_router(account.router)
app.include_router(account.admin_users_router)
app.include_router(settings.router)
app.include_router(notifications.router)
app.include_router(announcements.router)
app.include_router(department_heads.heads_router)
app.include_router(department_heads.dept_me_router)
app.include_router(department_tasks.router)
app.include_router(performance.router)
app.include_router(demo_seed.router)

@app.get("/")
def root():
    return {
        "status": "online",
        "system": "Smart AI HRM API",
        "gemini_ai": "ready"
    }

if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("API_PORT", 8001))
    uvicorn.run("backend.main:app", host="0.0.0.0", port=port, reload=True)

