import React, { useState, useEffect } from 'react';
import { ShieldAlert, KeyRound, X } from 'lucide-react';
import { AuthModel } from '../../../models/auth.model';
import { UserAccount } from '../../../types/user.types';

// Trạng thái ẩn banner chỉ giữ trong RAM của phiên hiện tại (F5 hoặc đăng nhập lại sẽ hiện lại)
let dismissedInSession = false;

export function resetTempPasswordBannerDismissed(): void {
  dismissedInSession = false;
}

interface TempPasswordBannerProps {
  onChangeNow: () => void;
}

export const TempPasswordBanner: React.FC<TempPasswordBannerProps> = ({ onChangeNow }) => {
  const [user, setUser] = useState<UserAccount | null>(() => AuthModel.getCurrentUser());
  const [dismissed, setDismissed] = useState<boolean>(() => dismissedInSession);

  useEffect(() => {
    const sync = () => {
      const u = AuthModel.getCurrentUser();
      setUser(u);
      if (!u) {
        dismissedInSession = false;
        setDismissed(false);
      }
    };
    window.addEventListener('hrm-auth-change', sync);
    return () => window.removeEventListener('hrm-auth-change', sync);
  }, []);

  if (!user || !user.must_change_password || dismissed) {
    return null;
  }

  const handleDismiss = () => {
    dismissedInSession = true;
    setDismissed(true);
  };

  return (
    <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2 font-medium">
        <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
        <span>Bạn đang dùng mật khẩu tạm. Nên đổi mật khẩu để bảo mật.</span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onChangeNow}
          className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] flex items-center gap-1 transition-colors cursor-pointer"
        >
          <KeyRound className="w-3 h-3" />
          <span>Đổi ngay</span>
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          className="px-2.5 py-1 rounded-lg bg-white hover:bg-amber-100 text-amber-800 border border-amber-300 font-semibold text-[11px] flex items-center gap-1 transition-colors cursor-pointer"
        >
          <X className="w-3 h-3" />
          <span>Để sau</span>
        </button>
      </div>
    </div>
  );
};
