import React, { useEffect, useRef, useState } from 'react';
import {
  Settings,
  Building2,
  Image as ImageIcon,
  Phone,
  Mail,
  Globe,
  MapPin,
  Upload,
  Trash2,
  Save,
  CheckCircle2,
  AlertCircle,
  ChevronRight,
  ShieldCheck,
  Palette,
} from 'lucide-react';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import {
  AppSettings,
  SettingsModel,
  getCompanyInitials,
} from '../../models/settings.model';
import { THEME_OPTIONS, ThemeName, ThemeService, normalizeTheme } from '../../services/theme';
import { DemoSeedModel, DemoStatusResponse } from '../../models/demoSeed.model';
import { DemoSeedModal } from '../components/demo/DemoSeedModal';

interface SettingsPageProps {
  onNavigate?: (tab: string) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ onNavigate }) => {
  const [form, setForm] = useState<AppSettings>({
    company_name: '',
    company_short_name: '',
    tagline: '',
    logo_url: '',
    address: '',
    phone: '',
    email: '',
    website: '',
    default_theme: 'modern',
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [uploadingLogo, setUploadingLogo] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [demoStatus, setDemoStatus] = useState<DemoStatusResponse | null>(null);
  const [demoModalOpen, setDemoModalOpen] = useState<boolean>(false);
  const demoClickTimestampsRef = useRef<number[]>([]);

  const loadSettings = async () => {
    setLoading(true);
    setFeedback(null);
    try {
      const res = await SettingsModel.getAllSettings();
      if (res.data) {
        setForm(res.data);
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Không thể tải cài đặt chung.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
    let mounted = true;
    DemoSeedModel.getStatus().then((st) => {
      if (mounted) {
        setDemoStatus(st);
      }
    });
    return () => {
      mounted = false;
      ThemeService.clearPreview();
    };
  }, []);

  const handleHiddenDemoDotClick = () => {
    if (!demoStatus?.enabled) return;
    const now = Date.now();
    const recent = demoClickTimestampsRef.current.filter((t) => now - t <= 3000);
    recent.push(now);
    if (recent.length >= 5) {
      demoClickTimestampsRef.current = [];
      setDemoModalOpen(true);
    } else {
      demoClickTimestampsRef.current = recent;
    }
  };

  const handleSelectDefaultTheme = (themeId: ThemeName) => {
    setForm((prev) => ({ ...prev, default_theme: themeId }));
    ThemeService.previewTheme(themeId);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await SettingsModel.updateSettings({
        company_name: form.company_name,
        company_short_name: form.company_short_name,
        tagline: form.tagline,
        address: form.address,
        phone: form.phone,
        email: form.email,
        website: form.website,
        default_theme: normalizeTheme(form.default_theme),
      });
      ThemeService.clearPreview();
      if (res.data) {
        setForm(res.data);
      }
      setFeedback({ type: 'success', text: res.message });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Không thể lưu cài đặt chung.' });
    } finally {
      setSaving(false);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    setUploadingLogo(true);
    setFeedback(null);
    try {
      const res = await SettingsModel.uploadLogo(file);
      setForm((prev) => ({ ...prev, logo_url: res.logo_url }));
      setFeedback({ type: 'success', text: res.message });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Tải logo lên thất bại.' });
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleDeleteLogo = async () => {
    if (!form.logo_url || uploadingLogo) return;
    if (!window.confirm('Xóa logo hiện tại và quay về logo mặc định (chữ cái đầu)?')) return;

    setUploadingLogo(true);
    setFeedback(null);
    try {
      const res = await SettingsModel.deleteLogo();
      setForm((prev) => ({ ...prev, logo_url: '' }));
      setFeedback({ type: 'success', text: res.message });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Xóa logo thất bại.' });
    } finally {
      setUploadingLogo(false);
    }
  };

  const logoSrc = SettingsModel.resolveLogoSrc(form.logo_url);
  const initials = getCompanyInitials(form.company_name, form.company_short_name);

  return (
    <div className="min-h-screen flex flex-col font-sans bg-slate-100">
      <Header />
      <div className="flex flex-1">
        <Sidebar activeTab="settings" onNavigate={onNavigate} />

        <main className="flex-1 p-6 space-y-6 max-w-[calc(100vw-15rem)] overflow-y-auto">
          {/* Breadcrumbs */}
          <div className="flex items-center space-x-2 text-xs text-slate-500 font-medium">
            <span
              onClick={() => onNavigate && onNavigate('employees')}
              className="hover:text-indigo-600 cursor-pointer"
            >
              Trang quản trị
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-800 font-bold">Cài đặt chung</span>
          </div>

          {/* Banner */}
          <div className="bg-gradient-to-r from-[#132968] via-[#1e3a8a] to-[#312e81] rounded-2xl p-6 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center space-x-4">
              <div className="w-12 h-12 rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center border border-white/20">
                <Settings className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold tracking-wide">CÀI ĐẶT CHUNG HỆ THỐNG</h1>
                <p className="text-xs text-indigo-100 mt-1">
                  Quản lý tên công ty, logo thương hiệu và thông tin liên hệ áp dụng trên toàn hệ thống
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 bg-white/10 px-3.5 py-2 rounded-xl border border-white/15 text-xs">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span className="font-semibold">Quyền hạn: Chỉ Admin</span>
            </div>
          </div>

          {feedback && (
            <div
              className={`flex items-center justify-between p-4 rounded-xl border text-xs font-semibold ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              }`}
            >
              <div className="flex items-center gap-2">
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{feedback.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {loading ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-400">
              Đang tải cài đặt chung...
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Cột trái: Logo công ty */}
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4 h-fit">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    <ImageIcon className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-800">Logo công ty</h2>
                    <p className="text-[11px] text-slate-400">JPG, PNG hoặc WEBP • tối đa 2MB</p>
                  </div>
                </div>

                <div className="flex flex-col items-center justify-center p-6 rounded-2xl bg-slate-50 border border-dashed border-slate-200">
                  {logoSrc ? (
                    <img
                      src={logoSrc}
                      alt={form.company_name || 'Logo công ty'}
                      className="max-h-28 max-w-full object-contain rounded-lg"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-[#132968] to-[#4f46e5] text-white font-extrabold text-2xl flex items-center justify-center shadow-md">
                      {initials}
                    </div>
                  )}
                  <p className="text-[11px] text-slate-500 mt-3 text-center">
                    {logoSrc
                      ? 'Logo đang áp dụng trên Header, Sidebar, Đăng nhập và Cổng tuyển dụng'
                      : 'Chưa có logo ảnh — hệ thống đang dùng chữ cái đầu tên công ty'}
                  </p>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileSelected}
                  className="hidden"
                />

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingLogo}
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingLogo ? 'Đang tải...' : 'Chọn logo mới'}</span>
                  </button>
                  {form.logo_url && (
                    <button
                      type="button"
                      disabled={uploadingLogo}
                      onClick={handleDeleteLogo}
                      className="py-2 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 border border-rose-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      title="Xóa logo hiện tại"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Xóa</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Cột phải (2 cột): Thông tin công ty & Liên hệ */}
              <form onSubmit={handleSave} className="lg:col-span-2 space-y-6">
                {/* Nhóm 1: Thông tin công ty */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
                  <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                    <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-slate-800">Thông tin công ty</h2>
                      <p className="text-[11px] text-slate-400">
                        Hiển thị ở tiêu đề trình duyệt, thanh điều hướng, đăng nhập và cổng tuyển dụng
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        Tên công ty <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={150}
                        value={form.company_name}
                        onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                        placeholder="Ví dụ: Công ty Cổ phần Công nghệ ABC"
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        Tên viết tắt <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={30}
                        value={form.company_short_name}
                        onChange={(e) => setForm({ ...form, company_short_name: e.target.value })}
                        placeholder="Ví dụ: ABC"
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Khẩu hiệu (Tagline)
                    </label>
                    <input
                      type="text"
                      maxLength={255}
                      value={form.tagline}
                      onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                      placeholder="Ví dụ: Hệ thống Quản lý Nhân sự & Tuyển dụng"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                    />
                  </div>
                </div>

                {/* Nhóm 2: Thông tin liên hệ */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
                  <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                    <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                      <Phone className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-slate-800">Thông tin liên hệ nội bộ</h2>
                      <p className="text-[11px] text-slate-400">
                        Chỉ hiển thị cho người dùng đã đăng nhập, không công khai ra ngoài
                      </p>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        Địa chỉ trụ sở
                      </span>
                    </label>
                    <input
                      type="text"
                      maxLength={255}
                      value={form.address}
                      onChange={(e) => setForm({ ...form, address: e.target.value })}
                      placeholder="Số nhà, đường, quận/huyện, tỉnh/thành phố"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          Số điện thoại
                        </span>
                      </label>
                      <input
                        type="text"
                        maxLength={20}
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                        placeholder="Ví dụ: 028 3812 3456"
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        <span className="inline-flex items-center gap-1">
                          <Mail className="w-3.5 h-3.5 text-slate-400" />
                          Email liên hệ
                        </span>
                      </label>
                      <input
                        type="email"
                        maxLength={150}
                        value={form.email}
                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                        placeholder="Ví dụ: hr@congty.vn"
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      <span className="inline-flex items-center gap-1">
                        <Globe className="w-3.5 h-3.5 text-slate-400" />
                        Website
                      </span>
                    </label>
                    <input
                      type="text"
                      maxLength={255}
                      value={form.website}
                      onChange={(e) => setForm({ ...form, website: e.target.value })}
                      placeholder="Ví dụ: https://congty.vn"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                    />
                  </div>
                </div>

                {/* Nhóm 3: Giao diện mặc định công ty */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
                  <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                    <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
                      <Palette className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-slate-800">Giao diện mặc định công ty</h2>
                      <p className="text-[11px] text-slate-400">
                        Áp dụng cho trang đăng nhập và người dùng chưa chọn giao diện riêng (bấm để xem trước ngay)
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {THEME_OPTIONS.map((t) => {
                      const selected = normalizeTheme(form.default_theme) === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => handleSelectDefaultTheme(t.id)}
                          className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                            selected
                              ? 'border-indigo-600 ring-2 ring-indigo-500/25 bg-indigo-50/40'
                              : 'border-slate-200 hover:border-slate-300 bg-slate-50/40'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="text-xs font-bold text-slate-800">{t.name}</div>
                            <div className="text-[11px] text-slate-500 leading-snug">{t.subtitle}</div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0 pt-0.5">
                            {t.swatches.map((hex, i) => (
                              <span
                                key={i}
                                className="w-4 h-4 rounded-full border border-slate-300/80 shadow-2xs"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#132968] to-[#1e3a8a] hover:from-[#1e3a8a] hover:to-[#312e81] disabled:opacity-50 text-white font-bold text-xs inline-flex items-center gap-2 shadow-md cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>{saving ? 'Đang lưu...' : 'Lưu cài đặt chung'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </main>
      </div>

      {/* Chấm ẩn góc dưới bên phải — chỉ vẽ khi GET /api/demo/status bật; bấm liên tiếp 5 lần trong 3 giây */}
      {demoStatus?.enabled && (
        <button
          type="button"
          aria-hidden="true"
          tabIndex={-1}
          onClick={handleHiddenDemoDotClick}
          className="fixed bottom-3 right-3 z-30 w-2 h-2 rounded-full border-0 p-0 opacity-[0.12] hover:opacity-[0.22] transition-opacity focus:outline-none"
          style={{ backgroundColor: 'var(--text-muted, #64748b)' }}
        />
      )}

      {demoModalOpen && demoStatus && (
        <DemoSeedModal
          initialStatus={demoStatus}
          onClose={() => setDemoModalOpen(false)}
        />
      )}
    </div>
  );
};
