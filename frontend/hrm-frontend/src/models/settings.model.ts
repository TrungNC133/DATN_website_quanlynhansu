import { useEffect, useState } from 'react';
import { apiClient } from '../services/apiClient';
import { API_BASE_URL, resolveAssetUrl } from '../constants';
import { ThemeService } from '../services/theme';

export interface PublicSettings {
  company_name: string;
  company_short_name: string;
  tagline: string;
  logo_url: string;
  default_theme: string;
}

export interface AppSettings extends PublicSettings {
  address: string;
  phone: string;
  email: string;
  website: string;
}

export interface SettingsUpdatePayload {
  company_name?: string;
  company_short_name?: string;
  tagline?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  default_theme?: string;
}

export const DEFAULT_PUBLIC_SETTINGS: PublicSettings = {
  company_name: 'HRM System',
  company_short_name: 'HRM',
  tagline: 'Hệ thống Quản lý Nhân sự & Phân quyền',
  logo_url: '',
  default_theme: 'modern',
};

const SETTINGS_EVENT = 'hrm-settings-change';

let _currentPublicSettings: PublicSettings = { ...DEFAULT_PUBLIC_SETTINGS };
let _inflightPublicPromise: Promise<PublicSettings> | null = null;

function extractError(err: any, fallback: string): Error {
  const detail = err?.response?.data?.detail;
  const msg =
    typeof detail === 'string'
      ? detail
      : Array.isArray(detail) && detail[0]?.msg
      ? String(detail[0].msg)
      : fallback;
  return new Error(msg);
}

export function getCompanyInitials(name?: string, shortName?: string): string {
  const src = (shortName || name || 'HRM').trim();
  if (!src) return 'H';
  const words = src.split(/\s+/).filter(Boolean);
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return words
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');
}

export function applyDocumentTitle(settings: PublicSettings): void {
  if (typeof document === 'undefined') return;
  const name = (settings.company_name || DEFAULT_PUBLIC_SETTINGS.company_name).trim();
  const short = (settings.company_short_name || DEFAULT_PUBLIC_SETTINGS.company_short_name).trim();
  document.title = short && short.toLowerCase() !== name.toLowerCase()
    ? `${short} - ${name}`
    : `${name} - Quản lý nhân sự`;
}

function updatePublicSnapshot(partial: Partial<PublicSettings>): PublicSettings {
  _currentPublicSettings = {
    company_name: partial.company_name ?? _currentPublicSettings.company_name ?? DEFAULT_PUBLIC_SETTINGS.company_name,
    company_short_name: partial.company_short_name ?? _currentPublicSettings.company_short_name ?? DEFAULT_PUBLIC_SETTINGS.company_short_name,
    tagline: partial.tagline ?? _currentPublicSettings.tagline ?? DEFAULT_PUBLIC_SETTINGS.tagline,
    logo_url: partial.logo_url ?? _currentPublicSettings.logo_url ?? '',
    default_theme: partial.default_theme ?? _currentPublicSettings.default_theme ?? 'modern',
  };
  applyDocumentTitle(_currentPublicSettings);
  ThemeService.setCompanyDefaultTheme(_currentPublicSettings.default_theme);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SETTINGS_EVENT, { detail: _currentPublicSettings }));
  }
  return _currentPublicSettings;
}

export const SettingsModel = {
  getSnapshot(): PublicSettings {
    return _currentPublicSettings;
  },

  resolveLogoSrc(logoUrl?: string): string | null {
    if (!logoUrl || !logoUrl.trim()) return null;
    return resolveAssetUrl(logoUrl);
  },

  async fetchPublicSettings(force: boolean = false): Promise<PublicSettings> {
    if (!force && _inflightPublicPromise) {
      return _inflightPublicPromise;
    }
    _inflightPublicPromise = apiClient
      .get(`${API_BASE_URL}/settings/public`, { timeout: 5000 })
      .then((res) => {
        const data = res.data?.data;
        if (data && typeof data === 'object') {
          return updatePublicSnapshot(data);
        }
        return _currentPublicSettings;
      })
      .catch(() => {
        // Giữ giá trị mặc định nếu API công khai lỗi, không chặn đăng nhập
        applyDocumentTitle(_currentPublicSettings);
        ThemeService.setCompanyDefaultTheme('modern');
        return _currentPublicSettings;
      })
      .finally(() => {
        _inflightPublicPromise = null;
      });
    return _inflightPublicPromise;
  },

  async getAllSettings(): Promise<{ data: AppSettings; valid_themes: string[] }> {
    try {
      const res = await apiClient.get(`${API_BASE_URL}/settings`, { timeout: 8000 });
      const data = res.data?.data as AppSettings;
      if (data) {
        updatePublicSnapshot(data);
      }
      return {
        data,
        valid_themes: Array.isArray(res.data?.valid_themes) ? res.data.valid_themes : ['modern'],
      };
    } catch (err: any) {
      throw extractError(err, 'Không thể tải cài đặt chung từ máy chủ.');
    }
  },

  async updateSettings(payload: SettingsUpdatePayload): Promise<{ message: string; data: AppSettings }> {
    try {
      const res = await apiClient.put(`${API_BASE_URL}/settings`, payload, { timeout: 8000 });
      const data = res.data?.data as AppSettings;
      if (data) {
        updatePublicSnapshot(data);
      }
      return {
        message: res.data?.message || 'Đã lưu cài đặt chung thành công',
        data,
      };
    } catch (err: any) {
      throw extractError(err, 'Không thể lưu cài đặt chung.');
    }
  },

  async uploadLogo(file: File): Promise<{ message: string; logo_url: string }> {
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiClient.post(`${API_BASE_URL}/settings/logo`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 15000,
      });
      const logoUrl = res.data?.data?.logo_url || '';
      updatePublicSnapshot({ logo_url: logoUrl });
      return {
        message: res.data?.message || 'Đã cập nhật logo công ty thành công',
        logo_url: logoUrl,
      };
    } catch (err: any) {
      throw extractError(err, 'Không thể tải logo công ty lên máy chủ.');
    }
  },

  async deleteLogo(): Promise<{ message: string }> {
    try {
      const res = await apiClient.delete(`${API_BASE_URL}/settings/logo`, { timeout: 8000 });
      updatePublicSnapshot({ logo_url: '' });
      return {
        message: res.data?.message || 'Đã xóa logo và quay về logo mặc định',
      };
    } catch (err: any) {
      throw extractError(err, 'Không thể xóa logo công ty.');
    }
  },
};

export function usePublicSettings(): PublicSettings {
  const [settings, setSettings] = useState<PublicSettings>(() => SettingsModel.getSnapshot());

  useEffect(() => {
    const sync = () => setSettings({ ...SettingsModel.getSnapshot() });
    window.addEventListener(SETTINGS_EVENT, sync);
    return () => window.removeEventListener(SETTINGS_EVENT, sync);
  }, []);

  return settings;
}
