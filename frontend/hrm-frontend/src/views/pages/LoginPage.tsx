import React, { useState } from 'react';
import {
  KeyRound,
  Lock,
  LogIn,
  Eye,
  EyeOff,
  AlertCircle,
  UserPlus,
} from 'lucide-react';
import { AuthModel } from '../../models/auth.model';
import { SettingsModel, getCompanyInitials, usePublicSettings } from '../../models/settings.model';
import { UserAccount } from '../../types/user.types';

interface LoginPageProps {
  onLoginSuccess: (user: UserAccount) => void;
  onGoToRegister: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onLoginSuccess,
  onGoToRegister,
}) => {
  const publicSettings = usePublicSettings();
  const brandLogoSrc = SettingsModel.resolveLogoSrc(publicSettings.logo_url);
  const brandInitials = getCompanyInitials(publicSettings.company_name, publicSettings.company_short_name);
  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('Vui lòng nhập đầy đủ Tên đăng nhập và Mật khẩu!');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await AuthModel.login(username, password);
      onLoginSuccess(res.user);
    } catch (err: any) {
      setError(err?.message || 'Đăng nhập thất bại. Vui lòng thử lại!');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0f172a] via-[#132968] to-[#312e81] flex items-center justify-center p-4 font-sans">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-white/20 overflow-hidden animate-fadeIn">
        {/* Top Banner */}
        <div className="bg-gradient-to-r from-[#4338ca] via-[#4f46e5] to-[#6366f1] px-6 py-7 text-white text-center relative">
          <div className="w-14 h-14 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 flex items-center justify-center mx-auto mb-3 shadow-lg overflow-hidden">
            {brandLogoSrc ? (
              <img
                src={brandLogoSrc}
                alt={publicSettings.company_name}
                className="w-12 h-12 object-contain bg-white/95 rounded-xl p-1"
              />
            ) : (
              <span className="text-lg font-extrabold tracking-wide text-white">
                {brandInitials}
              </span>
            )}
          </div>
          <h1 className="text-xl font-extrabold tracking-wide">
            {publicSettings.company_name}
          </h1>
          <p className="text-xs text-indigo-100 mt-1">
            {publicSettings.tagline || 'Đăng nhập hệ thống quản lý nhân sự'}
          </p>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="flex items-center gap-2 p-3 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-xs font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {/* Username */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Tên đăng nhập
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Nhập tên đăng nhập..."
                required
                autoFocus
                className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all"
              />
            </div>
          </div>

          {/* Password */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Mật khẩu (Password)
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Nhập mật khẩu..."
                required
                className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 bg-gradient-to-r from-[#4f46e5] to-[#6366f1] hover:from-[#4338ca] hover:to-[#4f46e5] text-white font-bold text-sm rounded-xl shadow-md shadow-indigo-200 flex items-center justify-center gap-2 transition-all active:scale-[0.99] disabled:opacity-60 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>{loading ? 'Đang xác thực...' : 'Đăng nhập'}</span>
          </button>

          {/* Link sang trang Đăng ký (/register) */}
          <div className="pt-3 border-t border-slate-100 text-center">
            <p className="text-xs text-slate-600">
              Chưa có tài khoản nhân viên?{' '}
              <button
                type="button"
                onClick={onGoToRegister}
                className="text-indigo-600 hover:text-indigo-800 font-bold inline-flex items-center gap-1 hover:underline cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Đăng ký ngay</span>
              </button>
            </p>
          </div>
        </form>
      </div>
    </div>
  );
};
