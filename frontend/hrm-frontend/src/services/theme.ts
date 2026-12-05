export const VALID_THEMES = ['modern', 'classic', 'cyberpunk', 'grimdark'] as const;
export type ThemeName = (typeof VALID_THEMES)[number];

export interface ThemeMeta {
  id: ThemeName;
  name: string;
  subtitle: string;
  swatches: [string, string, string];
}

export const THEME_OPTIONS: ThemeMeta[] = [
  {
    id: 'modern',
    name: 'Hiện đại (Modern)',
    subtitle: 'Sáng gọn, xanh dương chuẩn hệ thống (mặc định)',
    swatches: ['#f8fafc', '#132968', '#4f46e5'],
  },
  {
    id: 'classic',
    name: 'Cổ điển (Classic)',
    subtitle: 'Giấy kem ấm, chữ serif, đỏ rượu vang & vàng đồng',
    swatches: ['#f5efe2', '#4a1525', '#c49a45'],
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk',
    subtitle: 'Nền tối sâu, xanh lơ / hồng neon, tiêu đề monospace',
    swatches: ['#090b14', '#00d4ff', '#ff2e97'],
  },
  {
    id: 'grimdark',
    name: 'Grimdark',
    subtitle: 'Xám tro sắt gỉ, đỏ thẫm, vàng đồng cổ & tiêu đề gothic',
    swatches: ['#141312', '#8f1d1d', '#b8893c'],
  },
];

const THEME_CACHE_KEY = 'hrm_cached_theme';
const THEME_EVENT = 'hrm-theme-change';

let _companyDefaultTheme: ThemeName = 'modern';
let _userPreferredTheme: ThemeName | null = null;
let _previewTheme: ThemeName | null = null;

export function normalizeTheme(raw?: string | null): ThemeName {
  const val = (raw || '').trim().toLowerCase();
  if ((VALID_THEMES as readonly string[]).includes(val)) {
    return val as ThemeName;
  }
  return 'modern';
}

export function normalizeNullableTheme(raw?: string | null): ThemeName | null {
  if (!raw || !raw.trim()) return null;
  const val = raw.trim().toLowerCase();
  return (VALID_THEMES as readonly string[]).includes(val) ? (val as ThemeName) : null;
}

function writeThemeToDom(theme: ThemeName, persistCache: boolean): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
  if (persistCache && typeof window !== 'undefined') {
    try {
      localStorage.setItem(THEME_CACHE_KEY, theme);
    } catch {}
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(THEME_EVENT, {
        detail: {
          active: theme,
          companyDefault: _companyDefaultTheme,
          userPreferred: _userPreferredTheme,
        },
      })
    );
  }
}

export const ThemeService = {
  getCompanyDefaultTheme(): ThemeName {
    return _companyDefaultTheme;
  },

  getUserPreferredTheme(): ThemeName | null {
    return _userPreferredTheme;
  },

  getEffectiveTheme(): ThemeName {
    return _previewTheme || _userPreferredTheme || _companyDefaultTheme || 'modern';
  },

  initFromCache(): ThemeName {
    let cached: ThemeName = 'modern';
    if (typeof window !== 'undefined') {
      try {
        cached = normalizeTheme(localStorage.getItem(THEME_CACHE_KEY));
      } catch {}
    }
    writeThemeToDom(cached, false);
    return cached;
  },

  setCompanyDefaultTheme(theme?: string | null): void {
    _companyDefaultTheme = normalizeTheme(theme);
    writeThemeToDom(this.getEffectiveTheme(), _previewTheme === null);
  },

  setUserPreferredTheme(theme?: string | null): void {
    _userPreferredTheme = normalizeNullableTheme(theme);
    _previewTheme = null;
    writeThemeToDom(this.getEffectiveTheme(), true);
  },

  clearUserPreferredTheme(): void {
    _userPreferredTheme = null;
    _previewTheme = null;
    writeThemeToDom(this.getEffectiveTheme(), true);
  },

  previewTheme(theme: ThemeName | null): void {
    _previewTheme = theme;
    writeThemeToDom(this.getEffectiveTheme(), false);
  },

  clearPreview(): void {
    if (_previewTheme !== null) {
      _previewTheme = null;
      writeThemeToDom(this.getEffectiveTheme(), false);
    }
  },
};
