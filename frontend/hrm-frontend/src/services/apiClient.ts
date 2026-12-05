import axios, { AxiosInstance } from 'axios';
import { API_BASE_URL } from '../constants';

const TOKEN_KEY = 'hrm_auth_token';
const USER_KEY = 'hrm_auth_user';
export const FORBIDDEN_MESSAGE = 'Bạn không có quyền thực hiện thao tác này';

function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function handleUnauthorized(url?: string): void {
  const path = String(url || '');
  // Không xóa phiên/chuyển hướng khi đang gọi API đăng nhập hoặc đăng ký
  if (path.includes('/auth/login') || path.includes('/auth/register')) {
    return;
  }
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    window.dispatchEvent(new Event('hrm-auth-change'));
    window.location.hash = 'login';
  } catch {}
}

function handleForbidden(): void {
  try {
    window.dispatchEvent(
      new CustomEvent('hrm-forbidden', {
        detail: { message: FORBIDDEN_MESSAGE },
      })
    );
  } catch {}
}

/**
 * Axios client dùng chung: tự gắn Authorization Bearer, xử lý tập trung 401 & 403.
 */
export const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
});

apiClient.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers = config.headers || ({} as any);
    if (!config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const url = error?.config?.url;
    if (status === 401) {
      handleUnauthorized(url);
    } else if (status === 403) {
      handleForbidden();
    }
    return Promise.reject(error);
  }
);

/**
 * Wrapper fetch dùng chung: tự gắn Authorization Bearer, xử lý tập trung 401 & 403.
 */
export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const url = /^https?:\/\//i.test(input)
    ? input
    : `${API_BASE_URL}${input.startsWith('/') ? input : `/${input}`}`;
  const headers = new Headers(init.headers || {});
  const token = getStoredToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    handleUnauthorized(url);
  } else if (res.status === 403) {
    handleForbidden();
  }
  return res;
}
