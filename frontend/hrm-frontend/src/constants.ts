export const APP_NAME = 'HRM';
export const API_BASE_URL = (import.meta as any).env?.VITE_API_BASE_URL || 'http://localhost:8001/api';
export const BACKEND_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, '');

export function resolveAssetUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = String(url).trim();
  if (!trimmed) return null;
  if (/^(https?:|data:|blob:)/i.test(trimmed)) return trimmed;
  return trimmed.startsWith('/') ? `${BACKEND_ORIGIN}${trimmed}` : `${BACKEND_ORIGIN}/${trimmed}`;
}

export const DEPARTMENTS = [
  'Marketing',
  'Kế toán',
  'Developer',
  'Design',
  'HR',
  'Quản Lý Bộ phận',
  'CEO',
  'KOC/KOL',
  'Tổng Giám đốc',
  'Kỹ thuật',
  'Kinh doanh',
  'Nhân sự',
  'Sale'
] as const;

export const EMPLOYEE_STATUSES = [
  'Đang làm việc',
  'Thử việc',
  'Đã nghỉ việc',
  'Nghỉ phép'
] as const;

export const DEFAULT_PROBATION_SALARY = 8000000;
export const PROBATION_DAYS = 60;

export const LEGACY_HIRE_MOCK_STORAGE_KEYS = [
  'hrm_mock_candidates',
  'hrm_mock_employees',
  'hrm_mock_contracts',
  'hrm_users_v3',
  'hrm_roles_v1',
  'hrm_attendances_v3',
  'hrm_mock_jobs',
  'hrm_interview_schedules',
  'hrm_leave_requests',
] as const;
