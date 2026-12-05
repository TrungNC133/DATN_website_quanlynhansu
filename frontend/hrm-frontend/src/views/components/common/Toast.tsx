import React from 'react';
import { Check, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  type?: 'success' | 'info' | 'error';
  message: string;
}

interface ToastProps {
  toast: ToastMessage | null;
  onClose: () => void;
}

export const Toast: React.FC<ToastProps> = ({ toast, onClose }) => {
  if (!toast) return null;

  const bgClass =
    toast.type === 'error'
      ? 'bg-rose-600 border-rose-400/40'
      : toast.type === 'info'
      ? 'bg-sky-600 border-sky-400/40'
      : 'bg-[#10b981] border-emerald-400/40';

  return (
    <div className={`fixed top-4 right-4 z-50 flex items-center space-x-3 ${bgClass} text-white px-4 py-2.5 rounded-xl shadow-xl border animate-slideDown transition-all duration-300`}>
      {/* Icon checkmark trong ô vuông mờ chuẩn Ảnh 5 */}
      <div className="w-5 h-5 rounded bg-white/25 flex items-center justify-center">
        <Check className="w-3.5 h-3.5 text-white stroke-[3]" />
      </div>

      {/* Nội dung thông báo */}
      <span className="text-xs sm:text-sm font-semibold tracking-wide">
        {toast.message}
      </span>

      {/* Nút đóng X */}
      <button
        onClick={onClose}
        className="text-white/80 hover:text-white p-0.5 rounded transition-colors ml-2"
      >
        <X className="w-4 h-4 stroke-[2.5]" />
      </button>
    </div>
  );
};

