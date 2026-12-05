import { apiClient as axios } from '../services/apiClient';
import { API_BASE_URL } from '../constants';
import { AuthModel } from './auth.model';
import { ThemeService } from '../services/theme';

export interface AccountProfile {
  user_id: number;
  username: string;
  role_id: number;
  role_name: string;
  must_change_password: boolean;
  avatar_url: string | null;
  preferred_theme?: string | null;
  has_employee_profile: boolean;
  is_department_head?: boolean;
  managed_department?: string | null;
  readonly: {
    username: string;
    role_name: string;
    employee_code: string | null;
    department: string;
    position: string | null;
    company_email: string | null;
    hire_date: string | null;
    status: string | null;
    contract_type: string | null;
    cccd_masked: string | null;
  };
  editable: {
    full_name: string;
    phone: string;
    personal_email: string;
    address: string;
    birth_date: string | null;
    gender: string | null;
  };
}

export interface AccountUpdatePayload {
  full_name?: string;
  phone?: string;
  personal_email?: string;
  address?: string;
  birth_date?: string | null;
  gender?: string | null;
}

export interface ResetPasswordResult {
  success: boolean;
  message: string;
  user_id: number;
  username: string;
  temp_password: string;
  must_change_password: boolean;
}

function getAuthHeaders(): Record<string, string> {
  const token = AuthModel.getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function extractError(err: any, fallback: string): Error {
  const detail = err?.response?.data?.detail;
  const msg =
    typeof detail === 'string'
      ? detail
      : Array.isArray(detail) && detail[0]?.msg
      ? String(detail[0].msg)
      : fallback;
  const error: any = new Error(msg);
  error.status = err?.response?.status;
  return error;
}

let _cachedProfileUserId: number | null = null;
let _cachedHasEmployeeProfile: boolean | null = null;
let _inflightHasEmpPromise: Promise<boolean> | null = null;

if (typeof window !== 'undefined') {
  window.addEventListener('hrm-auth-change', () => {
    _cachedProfileUserId = null;
    _cachedHasEmployeeProfile = null;
    _inflightHasEmpPromise = null;
  });
}

export const AccountModel = {
  clearProfileCache(): void {
    _cachedProfileUserId = null;
    _cachedHasEmployeeProfile = null;
    _inflightHasEmpPromise = null;
  },

  getCachedHasEmployeeProfile(): boolean | null {
    const uid = AuthModel.getCurrentUser()?.id ?? null;
    if (uid !== null && _cachedProfileUserId === uid) {
      return _cachedHasEmployeeProfile;
    }
    return null;
  },

  async fetchHasEmployeeProfile(forceRefresh: boolean = false): Promise<boolean> {
    if (!AuthModel.isAuthenticated()) {
      this.clearProfileCache();
      return false;
    }
    const uid = AuthModel.getCurrentUser()?.id ?? null;
    if (!forceRefresh && uid !== null && _cachedProfileUserId === uid && _cachedHasEmployeeProfile !== null) {
      return _cachedHasEmployeeProfile;
    }
    if (!forceRefresh && _inflightHasEmpPromise) {
      return _inflightHasEmpPromise;
    }
    _inflightHasEmpPromise = this.getMe()
      .then((profile) => {
        const hasEmp = Boolean(profile.has_employee_profile);
        _cachedProfileUserId = profile.user_id ?? uid;
        _cachedHasEmployeeProfile = hasEmp;
        ThemeService.setUserPreferredTheme(profile.preferred_theme ?? null);
        return hasEmp;
      })
      .catch(() => false)
      .finally(() => {
        _inflightHasEmpPromise = null;
      });
    return _inflightHasEmpPromise;
  },

  async getMe(): Promise<AccountProfile> {
    try {
      const res = await axios.get(`${API_BASE_URL}/account/me`, {
        headers: getAuthHeaders(),
        timeout: 8000,
      });
      const profile = res.data.data as AccountProfile;
      ThemeService.setUserPreferredTheme(profile?.preferred_theme ?? null);
      return profile;
    } catch (err: any) {
      throw extractError(err, 'Không thể tải thông tin tài khoản.');
    }
  },

  async updateTheme(preferredTheme: string | null): Promise<{ preferred_theme: string | null; message: string }> {
    try {
      const res = await axios.put(
        `${API_BASE_URL}/account/me/theme`,
        { preferred_theme: preferredTheme },
        {
          headers: getAuthHeaders(),
          timeout: 8000,
        }
      );
      const savedTheme: string | null = res.data?.data?.preferred_theme ?? null;
      ThemeService.setUserPreferredTheme(savedTheme);
      return {
        preferred_theme: savedTheme,
        message: res.data?.message || 'Đã lưu giao diện cá nhân thành công',
      };
    } catch (err: any) {
      throw extractError(err, 'Không thể lưu giao diện cá nhân.');
    }
  },

  async updateMe(payload: AccountUpdatePayload): Promise<AccountProfile> {
    try {
      const res = await axios.put(`${API_BASE_URL}/account/me`, payload, {
        headers: getAuthHeaders(),
        timeout: 8000,
      });
      return res.data.data as AccountProfile;
    } catch (err: any) {
      throw extractError(err, 'Không thể cập nhật thông tin tài khoản.');
    }
  },

  async changePassword(
    current_password: string,
    new_password: string,
    confirm_password: string
  ): Promise<{ success: boolean; message: string; must_change_password: boolean }> {
    try {
      const res = await axios.post(
        `${API_BASE_URL}/account/me/change-password`,
        { current_password, new_password, confirm_password },
        { headers: getAuthHeaders(), timeout: 8000 }
      );
      return res.data;
    } catch (err: any) {
      throw extractError(err, 'Không thể đổi mật khẩu.');
    }
  },

  async uploadAvatar(file: File): Promise<{ success: boolean; avatar_url: string; message: string }> {
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await axios.post(`${API_BASE_URL}/account/me/avatar`, formData, {
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'multipart/form-data',
        },
        timeout: 15000,
      });
      return res.data;
    } catch (err: any) {
      throw extractError(err, 'Không thể tải lên ảnh đại diện.');
    }
  },

  async deleteAvatar(): Promise<{ success: boolean; avatar_url: null; message: string }> {
    try {
      const res = await axios.delete(`${API_BASE_URL}/account/me/avatar`, {
        headers: getAuthHeaders(),
        timeout: 8000,
      });
      return res.data;
    } catch (err: any) {
      throw extractError(err, 'Không thể xóa ảnh đại diện.');
    }
  },

  async adminResetPassword(userId: number): Promise<ResetPasswordResult> {
    try {
      const res = await axios.post<ResetPasswordResult>(
        `${API_BASE_URL}/users/${userId}/reset-password`,
        null,
        { headers: getAuthHeaders(), timeout: 8000 }
      );
      return res.data;
    } catch (err: any) {
      throw extractError(err, 'Không thể đặt lại mật khẩu cho tài khoản này.');
    }
  },
};
