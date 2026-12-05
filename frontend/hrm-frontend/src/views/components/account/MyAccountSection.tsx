import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  User,
  KeyRound,
  Camera,
  Save,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Upload,
  Loader2,
  ShieldCheck,
  Palette,
} from 'lucide-react';
import { AccountModel, AccountProfile } from '../../../models/account.model';
import { AuthModel } from '../../../models/auth.model';
import { resolveAssetUrl } from '../../../constants';
import { THEME_OPTIONS, ThemeName, ThemeService, normalizeNullableTheme } from '../../../services/theme';

export type AccountSubTab = 'profile' | 'password' | 'avatar' | 'theme';

interface MyAccountSectionProps {
  initialSubTab?: AccountSubTab;
}

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2MB

function getPasswordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: '', color: 'bg-slate-200' };
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (pw.length >= 12) score += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^a-zA-Z0-9]/.test(pw)) score += 1;

  if (score <= 2) return { score: 33, label: 'Yếu', color: 'bg-rose-500' };
  if (score <= 3) return { score: 66, label: 'Trung bình', color: 'bg-amber-500' };
  return { score: 100, label: 'Mạnh', color: 'bg-emerald-500' };
}

export const MyAccountSection: React.FC<MyAccountSectionProps> = ({ initialSubTab = 'profile' }) => {
  const [subTab, setSubTab] = useState<AccountSubTab>(initialSubTab);
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Tab 1: Profile form
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [personalEmail, setPersonalEmail] = useState('');
  const [address, setAddress] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [gender, setGender] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Tab 2: Change password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Tab 3: Avatar
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarMsg, setAvatarMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Tab 4: Personal Theme
  const [selectedTheme, setSelectedTheme] = useState<ThemeName | null>(null);
  const [savingTheme, setSavingTheme] = useState(false);
  const [themeMsg, setThemeMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    return () => {
      ThemeService.clearPreview();
    };
  }, []);

  const hydrateForm = (data: AccountProfile) => {
    setProfile(data);
    setFullName(data.editable.full_name || '');
    setPhone(data.editable.phone || '');
    setPersonalEmail(data.editable.personal_email || '');
    setAddress(data.editable.address || '');
    setBirthDate(data.editable.birth_date || '');
    setGender(data.editable.gender || '');
    setSelectedTheme(normalizeNullableTheme(data.preferred_theme));
  };

  const fetchProfile = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await AccountModel.getMe();
      hydrateForm(data);
    } catch (err: any) {
      setLoadError(err?.message || 'Không thể tải thông tin tài khoản.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProfile) return;
    setSavingProfile(true);
    setProfileMsg(null);
    try {
      const payload = profile?.has_employee_profile
        ? {
            full_name: fullName,
            phone,
            personal_email: personalEmail,
            address,
            birth_date: birthDate || null,
            gender: gender || null,
          }
        : { full_name: fullName };

      const updated = await AccountModel.updateMe(payload);
      hydrateForm(updated);
      AuthModel.updateSessionUser({
        employee_name: updated.editable.full_name,
        employeeName: updated.editable.full_name,
        avatar_url: updated.avatar_url,
      });
      setProfileMsg({ type: 'success', text: 'Cập nhật thông tin cá nhân thành công!' });
    } catch (err: any) {
      setProfileMsg({ type: 'error', text: err?.message || 'Cập nhật thất bại.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingPw) return;
    setSavingPw(true);
    setPwMsg(null);
    try {
      await AccountModel.changePassword(currentPassword, newPassword, confirmPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      AuthModel.updateSessionUser({ must_change_password: false });
      setProfile((prev) => (prev ? { ...prev, must_change_password: false } : prev));
      setPwMsg({ type: 'success', text: 'Đổi mật khẩu thành công!' });
    } catch (err: any) {
      setPwMsg({ type: 'error', text: err?.message || 'Không thể đổi mật khẩu.' });
    } finally {
      setSavingPw(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setAvatarMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setAvatarMsg({ type: 'error', text: 'Chỉ chấp nhận tệp ảnh JPG, PNG hoặc WEBP.' });
      e.target.value = '';
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarMsg({ type: 'error', text: 'Dung lượng ảnh không được vượt quá 2MB.' });
      e.target.value = '';
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleUploadAvatar = async () => {
    if (!selectedFile || uploadingAvatar) return;
    setUploadingAvatar(true);
    setAvatarMsg(null);
    try {
      const res = await AccountModel.uploadAvatar(selectedFile);
      setProfile((prev) => (prev ? { ...prev, avatar_url: res.avatar_url } : prev));
      AuthModel.updateSessionUser({ avatar_url: res.avatar_url });
      setSelectedFile(null);
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
      setAvatarMsg({ type: 'success', text: 'Cập nhật ảnh đại diện thành công!' });
    } catch (err: any) {
      setAvatarMsg({ type: 'error', text: err?.message || 'Không thể tải ảnh lên.' });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleDeleteAvatar = async () => {
    if (uploadingAvatar) return;
    setUploadingAvatar(true);
    setAvatarMsg(null);
    try {
      await AccountModel.deleteAvatar();
      setProfile((prev) => (prev ? { ...prev, avatar_url: null } : prev));
      AuthModel.updateSessionUser({ avatar_url: null });
      setAvatarMsg({ type: 'success', text: 'Đã xóa ảnh đại diện, quay về ảnh mặc định.' });
    } catch (err: any) {
      setAvatarMsg({ type: 'error', text: err?.message || 'Không thể xóa ảnh đại diện.' });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const displayName = profile?.editable.full_name || profile?.username || 'Người dùng';
  const initials =
    displayName
      .split(' ')
      .filter(Boolean)
      .slice(-2)
      .map((w) => w[0]?.toUpperCase())
      .join('') || 'U';
  const resolvedAvatar = resolveAssetUrl(profile?.avatar_url);
  const strength = getPasswordStrength(newPassword);

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 flex items-center justify-center gap-2 text-slate-500 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
        <span>Đang tải thông tin tài khoản...</span>
      </div>
    );
  }

  if (loadError || !profile) {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-6 text-rose-700 text-sm flex items-center justify-between">
        <div className="flex items-center gap-2">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{loadError || 'Không tìm thấy dữ liệu tài khoản.'}</span>
        </div>
        <button
          type="button"
          onClick={fetchProfile}
          className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
        >
          Thử lại
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header card */}
      <div className="bg-gradient-to-r from-[#132968] via-[#1e3a8a] to-[#0284c7] rounded-2xl p-5 text-white shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {resolvedAvatar ? (
            <img
              src={resolvedAvatar}
              alt={displayName}
              className="w-14 h-14 rounded-full object-cover ring-2 ring-white/40 shadow"
            />
          ) : (
            <div className="w-14 h-14 rounded-full bg-white/20 flex items-center justify-center text-lg font-extrabold ring-2 ring-white/30">
              {initials}
            </div>
          )}
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold">{displayName}</h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/20">
                <ShieldCheck className="w-3 h-3" />
                {profile.role_name}
              </span>
            </div>
            <p className="text-xs text-sky-100 mt-0.5">
              @{profile.username}
              {profile.readonly.department ? ` • ${profile.readonly.department}` : ''}
              {profile.readonly.position ? ` • ${profile.readonly.position}` : ''}
            </p>
          </div>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setSubTab('profile')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
            subTab === 'profile'
              ? 'bg-[#132968] text-white shadow-sm'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <User className="w-4 h-4" />
          <span>Thông tin cá nhân</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('password')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
            subTab === 'password'
              ? 'bg-[#132968] text-white shadow-sm'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <KeyRound className="w-4 h-4" />
          <span>Đổi mật khẩu</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('avatar')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
            subTab === 'avatar'
              ? 'bg-[#132968] text-white shadow-sm'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Camera className="w-4 h-4" />
          <span>Ảnh đại diện</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('theme')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
            subTab === 'theme'
              ? 'bg-[#132968] text-white shadow-sm'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Palette className="w-4 h-4" />
          <span>Giao diện</span>
        </button>
      </div>

      {/* TAB 1: THÔNG TIN CÁ NHÂN */}
      {subTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Phần chỉ đọc */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-800 border-b border-slate-100 pb-2">
              Thông tin hệ thống (chỉ đọc)
            </h3>
            <div className="space-y-2.5 text-xs">
              {[
                ['Tên đăng nhập', profile.readonly.username],
                ['Vai trò', profile.readonly.role_name],
                ['Mã nhân viên', profile.readonly.employee_code || '—'],
                ['Phòng ban', profile.readonly.department || '—'],
                ['Chức vụ', profile.readonly.position || '—'],
                ['Ngày vào làm', profile.readonly.hire_date || '—'],
                ['Trạng thái', profile.readonly.status || '—'],
                ['Loại hợp đồng', profile.readonly.contract_type || '—'],
                ['Số CCCD', profile.readonly.cccd_masked || '—'],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-100 text-slate-500"
                >
                  <span>{label}</span>
                  <span className="font-semibold text-slate-700 font-mono">{value}</span>
                </div>
              ))}
            </div>
            {!profile.has_employee_profile && (
              <p className="text-[11px] text-slate-400 italic pt-1">
                Tài khoản quản trị này chưa gắn hồ sơ nhân viên nên chỉ sửa được họ tên hiển thị.
              </p>
            )}
          </div>

          {/* Phần sửa được */}
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-800 border-b border-slate-100 pb-2">
              Thông tin có thể chỉnh sửa
            </h3>

            {profileMsg && (
              <div
                className={`p-3 rounded-xl border flex items-center gap-2 font-medium ${
                  profileMsg.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                {profileMsg.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                )}
                <span>{profileMsg.text}</span>
              </div>
            )}

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">
                Họ và tên <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={fullName}
                disabled={savingProfile}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-sky-600 focus:ring-1 focus:ring-sky-600"
              />
            </div>

            {profile.has_employee_profile && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700">Số điện thoại</label>
                    <input
                      type="tel"
                      placeholder="VD: 0912345678"
                      value={phone}
                      disabled={savingProfile}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-sky-600 focus:ring-1 focus:ring-sky-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700">Email cá nhân</label>
                    <input
                      type="email"
                      placeholder="ten@gmail.com"
                      value={personalEmail}
                      disabled={savingProfile}
                      onChange={(e) => setPersonalEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-sky-600 focus:ring-1 focus:ring-sky-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700">Ngày sinh</label>
                    <input
                      type="date"
                      value={birthDate}
                      disabled={savingProfile}
                      onChange={(e) => setBirthDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-sky-600 focus:ring-1 focus:ring-sky-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700">Giới tính</label>
                    <select
                      value={gender}
                      disabled={savingProfile}
                      onChange={(e) => setGender(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-sky-600 focus:ring-1 focus:ring-sky-600 cursor-pointer"
                    >
                      <option value="">-- Chọn giới tính --</option>
                      <option value="Nam">Nam</option>
                      <option value="Nữ">Nữ</option>
                      <option value="Khác">Khác</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Địa chỉ</label>
                  <input
                    type="text"
                    maxLength={255}
                    value={address}
                    disabled={savingProfile}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-sky-600 focus:ring-1 focus:ring-sky-600"
                  />
                </div>
              </>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={savingProfile}
                className="px-5 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {savingProfile ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang lưu...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Lưu thay đổi</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: ĐỔI MẬT KHẨU */}
      {subTab === 'password' && (
        <form
          onSubmit={handleChangePassword}
          className="bg-white rounded-2xl border border-slate-200 p-6 max-w-xl space-y-4 text-xs"
        >
          <h3 className="text-sm font-bold text-slate-800 border-b border-slate-100 pb-2">
            Đổi mật khẩu đăng nhập
          </h3>

          {pwMsg && (
            <div
              className={`p-3 rounded-xl border flex items-center gap-2 font-medium ${
                pwMsg.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {pwMsg.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              )}
              <span>{pwMsg.text}</span>
            </div>
          )}

          {/* Mật khẩu hiện tại */}
          <div className="space-y-1">
            <label className="font-semibold text-slate-700">Mật khẩu hiện tại</label>
            <div className="relative">
              <input
                type={showCurrent ? 'text' : 'password'}
                required
                value={currentPassword}
                disabled={savingPw}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 pr-10 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-sky-600 focus:ring-1 focus:ring-sky-600"
              />
              <button
                type="button"
                onClick={() => setShowCurrent((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Mật khẩu mới */}
          <div className="space-y-1">
            <label className="font-semibold text-slate-700">Mật khẩu mới</label>
            <div className="relative">
              <input
                type={showNew ? 'text' : 'password'}
                required
                minLength={8}
                value={newPassword}
                disabled={savingPw}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 pr-10 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-sky-600 focus:ring-1 focus:ring-sky-600"
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {newPassword && (
              <div className="pt-1 space-y-1">
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div className={`h-full transition-all ${strength.color}`} style={{ width: `${strength.score}%` }} />
                </div>
                <p className="text-[11px] text-slate-500">
                  Độ mạnh gợi ý: <span className="font-bold text-slate-700">{strength.label}</span>
                </p>
              </div>
            )}
          </div>

          {/* Xác nhận mật khẩu */}
          <div className="space-y-1">
            <label className="font-semibold text-slate-700">Xác nhận mật khẩu mới</label>
            <div className="relative">
              <input
                type={showConfirm ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmPassword}
                disabled={savingPw}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 pr-10 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-sky-600 focus:ring-1 focus:ring-sky-600"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Nhắc quy tắc */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1">
            <div className="font-bold text-slate-700">Quy tắc mật khẩu mới:</div>
            <ul className="list-disc pl-4 space-y-0.5">
              <li>Tối thiểu 8 ký tự.</li>
              <li>Phải khác mật khẩu hiện tại.</li>
              <li>Không dùng mật khẩu phổ biến (12345678, password, admin123...).</li>
              <li>Không chứa tên đăng nhập ({profile.username}).</li>
            </ul>
          </div>

          <div className="pt-1 flex justify-end">
            <button
              type="submit"
              disabled={savingPw}
              className="px-5 py-2.5 rounded-xl bg-[#132968] hover:bg-[#1e3a8a] text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {savingPw ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang đổi mật khẩu...</span>
                </>
              ) : (
                <>
                  <KeyRound className="w-4 h-4" />
                  <span>Cập nhật mật khẩu</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: ẢNH ĐẠI DIỆN */}
      {subTab === 'avatar' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-xl space-y-5 text-xs">
          <h3 className="text-sm font-bold text-slate-800 border-b border-slate-100 pb-2">
            Quản lý ảnh đại diện
          </h3>

          {avatarMsg && (
            <div
              className={`p-3 rounded-xl border flex items-center gap-2 font-medium ${
                avatarMsg.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {avatarMsg.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              )}
              <span>{avatarMsg.text}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-center gap-5">
            {previewUrl || resolvedAvatar ? (
              <img
                src={previewUrl || resolvedAvatar || ''}
                alt={displayName}
                className="w-28 h-28 rounded-full object-cover border-4 border-slate-100 shadow"
              />
            ) : (
              <div className="w-28 h-28 rounded-full bg-indigo-600 text-white text-3xl font-extrabold flex items-center justify-center border-4 border-indigo-100 shadow">
                {initials}
              </div>
            )}

            <div className="space-y-2.5 flex-1">
              <p className="text-slate-600 leading-relaxed">
                Chọn ảnh định dạng <strong>JPG, PNG hoặc WEBP</strong>, dung lượng tối đa <strong>2MB</strong>.
                Hệ thống tự cắt vuông 256×256px và tối ưu định dạng WEBP.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-sky-50 file:text-sky-700 hover:file:bg-sky-100 cursor-pointer"
              />
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={!selectedFile || uploadingAvatar}
                  onClick={handleUploadAvatar}
                  className="px-4 py-2 rounded-lg bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {uploadingAvatar ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>Tải ảnh lên</span>
                </button>

                {profile.avatar_url && (
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={handleDeleteAvatar}
                    className="px-4 py-2 rounded-lg border border-rose-300 text-rose-600 hover:bg-rose-50 font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Xóa ảnh</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: GIAO DIỆN (THEME CÁ NHÂN) */}
      {subTab === 'theme' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 max-w-3xl">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-800">Giao diện hiển thị cá nhân</h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Chọn giao diện riêng cho tài khoản của bạn hoặc dùng theo mặc định công ty (xem trước ngay khi chọn)
              </p>
            </div>
          </div>

          {themeMsg && (
            <div
              className={`flex items-center gap-2 p-3 rounded-xl border text-xs font-semibold ${
                themeMsg.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              }`}
            >
              {themeMsg.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{themeMsg.text}</span>
            </div>
          )}

          {/* Lựa chọn: Theo mặc định công ty */}
          <button
            type="button"
            onClick={() => {
              setSelectedTheme(null);
              ThemeService.previewTheme(ThemeService.getCompanyDefaultTheme());
            }}
            className={`w-full text-left p-4 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
              selectedTheme === null
                ? 'border-indigo-600 ring-2 ring-indigo-500/25 bg-indigo-50/40'
                : 'border-slate-200 hover:border-slate-300 bg-slate-50/40'
            }`}
          >
            <div>
              <div className="text-xs font-bold text-slate-800">Theo mặc định công ty</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Tự động đồng bộ theo theme mặc định do Admin cấu hình (hiện tại: {ThemeService.getCompanyDefaultTheme()})
              </div>
            </div>
            {selectedTheme === null && (
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                Đang chọn
              </span>
            )}
          </button>

          {/* 4 Theme */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {THEME_OPTIONS.map((t) => {
              const selected = selectedTheme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setSelectedTheme(t.id);
                    ThemeService.previewTheme(t.id);
                  }}
                  className={`text-left p-4 rounded-xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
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

          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={savingTheme}
              onClick={async () => {
                setSavingTheme(true);
                setThemeMsg(null);
                try {
                  const res = await AccountModel.updateTheme(selectedTheme);
                  setProfile((prev) => (prev ? { ...prev, preferred_theme: res.preferred_theme } : prev));
                  setThemeMsg({ type: 'success', text: res.message });
                } catch (err: any) {
                  setThemeMsg({ type: 'error', text: err?.message || 'Không thể lưu giao diện cá nhân.' });
                } finally {
                  setSavingTheme(false);
                }
              }}
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              {savingTheme ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{savingTheme ? 'Đang lưu...' : 'Lưu giao diện'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
