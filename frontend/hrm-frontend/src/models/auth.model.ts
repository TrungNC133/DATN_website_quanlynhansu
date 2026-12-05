import { apiClient as axios } from '../services/apiClient';
import { UserAccount } from '../types/user.types';

const API_BASE_URL = (import.meta as any).env?.VITE_API_BASE_URL || 'http://localhost:8001/api';

const TOKEN_KEY = 'hrm_auth_token';
const USER_KEY = 'hrm_auth_user';

export interface AuthResponse {
  success: boolean;
  message: string;
  token: string;
  user: UserAccount;
}

export const AuthModel = {
  getToken(): string | null {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },

  getCurrentUser(): UserAccount | null {
    try {
      const raw = localStorage.getItem(USER_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.username) {
        if (parsed.employee_name === 'Ngô Quốc Khiêm (CEO)' || parsed.employee_name === 'Amiya (CEO)') {
          parsed.employee_name = 'Amiya';
          parsed.employeeName = 'Amiya';
        }
        if (parsed.employee_name === 'Rô Văn Bốt') {
          parsed.employee_name = 'Doctor';
          parsed.employeeName = 'Doctor';
        }
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  },

  isAuthenticated(): boolean {
    return Boolean(AuthModel.getToken() && AuthModel.getCurrentUser());
  },

  saveSession(token: string, user: UserAccount): void {
    try {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(USER_KEY, JSON.stringify(user));
      window.dispatchEvent(new Event('hrm-auth-change'));
    } catch {}
  },

  updateSessionUser(patch: Partial<UserAccount>): void {
    try {
      const current = AuthModel.getCurrentUser();
      if (!current) return;
      const updated: UserAccount = { ...current, ...patch };
      if (patch.employee_name !== undefined) {
        updated.employeeName = patch.employee_name;
      }
      localStorage.setItem(USER_KEY, JSON.stringify(updated));
      window.dispatchEvent(new Event('hrm-auth-change'));
    } catch {}
  },

  logout(): void {
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      window.dispatchEvent(new Event('hrm-auth-change'));
    } catch {}
  },

  async login(username: string, password: string): Promise<AuthResponse> {
    const cleanUsername = username.trim();
    try {
      const res = await axios.post<AuthResponse>(
        `${API_BASE_URL}/auth/login`,
        { username: cleanUsername, password },
        { timeout: 8000 }
      );
      if (res.data && res.data.token && res.data.user) {
        AuthModel.saveSession(res.data.token, res.data.user);
        return res.data;
      }
      throw new Error('Không kết nối được máy chủ, vui lòng thử lại sau');
    } catch (err: any) {
      const status = err?.response?.status;
      if (status === 401 || status === 400 || status === 422) {
        throw new Error(err.response.data?.detail || 'Sai tên đăng nhập hoặc mật khẩu!');
      }
      if (!err?.response || status >= 500 || err?.code === 'ECONNABORTED') {
        throw new Error('Không kết nối được máy chủ, vui lòng thử lại sau');
      }
      throw new Error(err?.response?.data?.detail || err?.message || 'Đăng nhập thất bại. Vui lòng thử lại!');
    }
  },

  async register(payload: {
    employee_name: string;
    department: string;
    username: string;
    password: string;
  }): Promise<AuthResponse> {
    const cleanUsername = payload.username.trim();
    const cleanName = payload.employee_name.trim();

    try {
      const res = await axios.post<AuthResponse>(
        `${API_BASE_URL}/auth/register`,
        {
          employee_name: cleanName,
          department: payload.department,
          username: cleanUsername,
          password: payload.password,
        },
        { timeout: 8000 }
      );
      if (res.data && res.data.user) {
        return res.data;
      }
      throw new Error('Không kết nối được máy chủ, vui lòng thử lại sau');
    } catch (err: any) {
      const status = err?.response?.status;
      if (status === 400 || status === 409 || status === 422) {
        throw new Error(err.response.data?.detail || 'Tên đăng nhập đã tồn tại hoặc thông tin không hợp lệ!');
      }
      if (!err?.response || status >= 500 || err?.code === 'ECONNABORTED') {
        throw new Error('Không kết nối được máy chủ, vui lòng thử lại sau');
      }
      throw new Error(err?.response?.data?.detail || err?.message || 'Đăng ký tài khoản thất bại.');
    }
  },
};

