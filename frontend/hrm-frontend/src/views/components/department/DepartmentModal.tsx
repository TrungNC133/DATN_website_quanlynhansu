import React from 'react';
import { Building2, Plus, RefreshCw, X, Save } from 'lucide-react';

interface DepartmentModalProps {
  isOpen: boolean;
  isEditMode: boolean;
  value: string;
  onChange: (val: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}

export const DepartmentModal: React.FC<DepartmentModalProps> = ({
  isOpen,
  isEditMode,
  value,
  onChange,
  onClose,
  onSubmit,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-fadeIn">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden border border-purple-100 transform transition-all animate-scaleUp">
        {/* Header với dải màu tím gradient chuẩn Ảnh 3 & 4 */}
        <div className="bg-gradient-to-r from-[#6366f1] to-[#8b5cf6] p-3 text-white flex items-center space-x-2">
          <div className="w-6 h-6 rounded-md bg-white/20 flex items-center justify-center">
            {isEditMode ? (
              <RefreshCw className="w-3.5 h-3.5 text-white" />
            ) : (
              <Plus className="w-4 h-4 text-white stroke-[2.5]" />
            )}
          </div>
          <Building2 className="w-4 h-4 text-white/90" />
          <h3 className="text-xs sm:text-sm font-bold tracking-wide">
            {isEditMode ? 'Cập nhật phòng ban' : 'Thêm mới phòng ban'}
          </h3>
        </div>

        {/* Body input */}
        <div className="p-5 space-y-3">
          <div className="space-y-1">
            <input
              type="text"
              autoFocus
              placeholder="Tên phòng ban"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onSubmit();
                if (e.key === 'Escape') onClose();
              }}
              className="w-full text-xs px-3 py-2 border border-purple-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#8b5cf6] focus:border-transparent placeholder-gray-400 font-medium text-gray-800"
            />
          </div>

          {/* Footer Action Buttons */}
          <div className="flex items-center justify-center space-x-3 pt-2">
            {/* Nút Hủy */}
            <button
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg border border-rose-200 text-rose-500 hover:bg-rose-50 text-xs font-semibold flex items-center gap-1 transition-colors"
            >
              <X className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Hủy</span>
            </button>

            {/* Nút Lưu */}
            <button
              onClick={onSubmit}
              className="px-5 py-1.5 rounded-lg bg-[#6366f1] hover:bg-[#4f46e5] text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-transform active:scale-95"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Lưu</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

