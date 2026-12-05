import React, { useState, useEffect } from 'react';
import { LogOut, ShieldCheck } from 'lucide-react';
import { AuthModel } from '../../models/auth.model';
import { SettingsModel, getCompanyInitials, usePublicSettings } from '../../models/settings.model';
import { UserAccount } from '../../types/user.types';
import { resolveAssetUrl } from '../../constants';
import { TempPasswordBanner } from './account/TempPasswordBanner';
import { NotificationBell } from './notifications/NotificationBell';

export const Header: React.FC = () => {
  const publicSettings = usePublicSettings();
  const brandLogoSrc = SettingsModel.resolveLogoSrc(publicSettings.logo_url);
  const brandInitials = getCompanyInitials(publicSettings.company_name, publicSettings.company_short_name);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() =>
    AuthModel.getCurrentUser()
  );

  useEffect(() => {
    const syncAuth = () => {
      setCurrentUser(AuthModel.getCurrentUser());
    };
    window.addEventListener('hrm-auth-change', syncAuth);
    window.addEventListener('storage', syncAuth);
    return () => {
      window.removeEventListener('hrm-auth-change', syncAuth);
      window.removeEventListener('storage', syncAuth);
    };
  }, []);

  const handleLogout = () => {
    AuthModel.logout();
    window.location.hash = 'login';
  };

  const openMyAccount = (subTab: 'profile' | 'password' = 'profile') => {
    window.dispatchEvent(new CustomEvent('hrm-open-account', { detail: { subTab } }));
  };

  const displayName = currentUser?.employee_name || currentUser?.username || 'Khách';
  const roleName = currentUser?.role_name || currentUser?.roleName || 'Employee';
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .slice(-2)
    .map((w) => w[0]?.toUpperCase())
    .join('') || 'U';
  const avatarSrc = resolveAssetUrl(currentUser?.avatar_url);

  return (
    <div className="sticky top-0 z-40">
      <header className="h-12 bg-[#132968] text-white flex items-center justify-between px-4 shadow-sm">
        {/* Brand logo & name */}
        <div className="flex items-center space-x-2">
          {brandLogoSrc ? (
            <img
              src={brandLogoSrc}
              alt={publicSettings.company_name}
              className="h-7 w-7 rounded object-contain bg-white/95 p-0.5"
            />
          ) : (
            <div className="h-7 w-7 rounded-md bg-white/15 border border-white/25 text-white font-extrabold text-[11px] flex items-center justify-center">
              {brandInitials}
            </div>
          )}
          <span
            className="font-extrabold text-lg tracking-wider text-white"
            title={publicSettings.company_name}
          >
            {publicSettings.company_short_name || publicSettings.company_name}
          </span>
        </div>

        {/* Right controls: Notification, User Info & Logout */}
        <div className="flex items-center space-x-3">
          {currentUser && (
            <NotificationBell
              onNavigateTarget={(target) => {
                if (target.kind === 'admin-tab') {
                  window.dispatchEvent(
                    new CustomEvent('hrm-navigate', {
                      detail: { tab: target.tab, subTab: target.subTab },
                    })
                  );
                }
              }}
              onViewAll={() => {
                window.dispatchEvent(
                  new CustomEvent('hrm-navigate', { detail: { tab: 'notifications' } })
                );
              }}
            />
          )}

          {currentUser && (
            <div className="flex items-center space-x-2.5 pl-2 border-l border-white/15">
              <button
                type="button"
                onClick={() => openMyAccount('profile')}
                title="Tài khoản của tôi"
                className="flex items-center space-x-2.5 text-left hover:bg-white/10 px-2 py-1 rounded-lg transition-colors cursor-pointer"
              >
                {avatarSrc ? (
                  <img
                    src={avatarSrc}
                    alt={displayName}
                    className="w-7 h-7 rounded-full object-cover shadow ring-2 ring-white/25"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-indigo-500 text-white font-bold flex items-center justify-center text-xs shadow ring-2 ring-white/20">
                    {initials}
                  </div>
                )}
                <div className="hidden sm:flex flex-col leading-tight">
                  <div className="flex items-center space-x-1.5">
                    <span className="text-xs font-bold text-white">{displayName}</span>
                    <span
                      className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-bold ${
                        roleName === 'Admin'
                          ? 'bg-rose-500/90 text-white'
                          : roleName === 'HR'
                          ? 'bg-sky-500/90 text-white'
                          : 'bg-emerald-500/90 text-white'
                      }`}
                    >
                      <ShieldCheck className="w-2.5 h-2.5" />
                      {roleName}
                    </span>
                  </div>
                  <span className="text-[10px] text-indigo-200">
                    @{currentUser.username} • {currentUser.department}
                  </span>
                </div>
              </button>

              <button
                onClick={handleLogout}
                title="Đăng xuất khỏi hệ thống"
                className="ml-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-rose-600 text-white text-xs font-semibold flex items-center space-x-1 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Đăng xuất</span>
              </button>
            </div>
          )}
        </div>
      </header>
      <TempPasswordBanner onChangeNow={() => openMyAccount('password')} />
    </div>
  );
};
