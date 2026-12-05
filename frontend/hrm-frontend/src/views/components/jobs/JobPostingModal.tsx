import React, { useState } from 'react';
import { X, Save, Plus, Edit3, AlertCircle } from 'lucide-react';
import { JobPosting } from '../../../types/job.types';
import { DEPARTMENTS } from '../../../constants';

interface JobPostingModalProps {
  isOpen: boolean;
  isEditMode: boolean;
  formData: Partial<JobPosting>;
  formError?: string;
  onChange: (field: keyof JobPosting, value: any) => void;
  onClose: () => void;
  onSubmit: () => void;
}

export const JobPostingModal: React.FC<JobPostingModalProps> = ({
  isOpen,
  isEditMode,
  formData,
  formError,
  onChange,
  onClose,
  onSubmit,
}) => {
  const [mustHaveInput, setMustHaveInput] = useState<string>('');
  const [niceToHaveInput, setNiceToHaveInput] = useState<string>('');

  if (!isOpen) return null;

  const mustHaveList = formData.mustHave || [];
  const niceToHaveList = formData.niceToHave || [];

  const handleAddMustHave = () => {
    const val = mustHaveInput.trim();
    if (!val) return;
    if (mustHaveList.length >= 15) return;
    if (mustHaveList.some((m) => m.toLowerCase() === val.toLowerCase())) {
      setMustHaveInput('');
      return;
    }
    onChange('mustHave', [...mustHaveList, val]);
    setMustHaveInput('');
  };

  const handleRemoveMustHave = (index: number) => {
    onChange(
      'mustHave',
      mustHaveList.filter((_, idx) => idx !== index)
    );
  };

  const handleAddNiceToHave = () => {
    const val = niceToHaveInput.trim();
    if (!val) return;
    if (niceToHaveList.some((m) => m.toLowerCase() === val.toLowerCase())) {
      setNiceToHaveInput('');
      return;
    }
    onChange('niceToHave', [...niceToHaveList, val]);
    setNiceToHaveInput('');
  };

  const handleRemoveNiceToHave = (index: number) => {
    onChange(
      'niceToHave',
      niceToHaveList.filter((_, idx) => idx !== index)
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 overflow-y-auto animate-fadeIn">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200 my-8 text-slate-800">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#0284c7] via-[#0284c7] to-[#10b981] p-4 text-white flex items-center justify-between shadow-sm">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/20 backdrop-blur-xs text-white flex items-center justify-center">
              {isEditMode ? <Edit3 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                {isEditMode ? 'Chỉnh sửa tin tuyển dụng' : 'Tạo mới tin tuyển dụng'}
              </h3>
              <p className="text-xs text-sky-100">
                Nhập đầy đủ tiêu chí tuyển dụng để hệ thống AI chấm CV chính xác
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto custom-scrollbar text-xs">
          {formError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex items-start gap-2 font-medium">
              <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* Row 1: Tiêu đề vị trí */}
          <div className="space-y-1">
            <label className="font-semibold text-slate-700">
              Tiêu đề vị trí <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              placeholder="Ví dụ: Kỹ thuật viên IT, Fullstack Developer, Kế toán tổng hợp..."
              value={formData.title || ''}
              onChange={(e) => onChange('title', e.target.value)}
              className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7] placeholder-slate-400 transition-colors"
            />
          </div>

          {/* Row 2: Phòng ban & Hình thức */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Phòng ban</label>
              <select
                value={formData.department || 'Phòng IT'}
                onChange={(e) => onChange('department', e.target.value)}
                className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7] cursor-pointer"
              >
                <option value="Phòng IT">Phòng IT (Developer / Kỹ thuật)</option>
                {DEPARTMENTS.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Hình thức làm việc</label>
              <select
                value={formData.employmentType || 'Toàn thời gian'}
                onChange={(e) => onChange('employmentType', e.target.value)}
                className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7] cursor-pointer"
              >
                <option value="Toàn thời gian">Toàn thời gian</option>
                <option value="Bán thời gian">Bán thời gian</option>
                <option value="Thực tập sinh">Thực tập sinh</option>
                <option value="Remote / Từ xa">Remote / Từ xa</option>
              </select>
            </div>
          </div>

          {/* Row 3: Địa điểm, Mức lương, Chỉ tiêu */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Địa điểm</label>
              <input
                type="text"
                placeholder="Ví dụ: Đà Nẵng, Hà Nội, TP.HCM"
                value={formData.location || ''}
                onChange={(e) => onChange('location', e.target.value)}
                className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7]"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Mức lương</label>
              <input
                type="text"
                placeholder="Ví dụ: 15-22 triệu"
                value={formData.salaryRange || ''}
                onChange={(e) => onChange('salaryRange', e.target.value)}
                className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7]"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Chỉ tiêu tuyển (Người)</label>
              <input
                type="number"
                min={1}
                value={formData.headcount || 1}
                onChange={(e) => onChange('headcount', parseInt(e.target.value) || 1)}
                className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7]"
              />
            </div>
          </div>

          {/* Row 4: Hạn nộp hồ sơ & Số năm kinh nghiệm liên quan tối thiểu */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Hạn nộp hồ sơ</label>
              <input
                type="text"
                placeholder="Ví dụ: 31/12/2026"
                value={formData.deadline || ''}
                onChange={(e) => onChange('deadline', e.target.value)}
                className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7]"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">
                Số năm kinh nghiệm liên quan tối thiểu
              </label>
              <input
                type="number"
                min={0}
                value={formData.minExperienceYears ?? 0}
                onChange={(e) => {
                  const n = parseInt(e.target.value, 10);
                  onChange('minExperienceYears', Number.isNaN(n) ? 0 : Math.max(0, n));
                }}
                className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7]"
              />
            </div>
          </div>

          {/* Row 5: Yêu cầu bắt buộc (must-have) - Tag Input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="font-semibold text-slate-700">
                Yêu cầu bắt buộc (must-have) <span className="text-rose-500">*</span>
                <span className="font-normal text-slate-500 ml-1">(tối thiểu 3, tối đa 15 mục)</span>
              </label>
              <span
                className={`text-[11px] font-bold ${
                  mustHaveList.length < 3 ? 'text-rose-600' : 'text-emerald-600'
                }`}
              >
                {mustHaveList.length}/15 mục
              </span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Nhập yêu cầu bắt buộc rồi nhấn Enter (VD: ReactJS, SQL, Git)..."
                value={mustHaveInput}
                disabled={mustHaveList.length >= 15}
                onChange={(e) => setMustHaveInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddMustHave();
                  }
                }}
                className="flex-1 text-xs px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7] placeholder-slate-400"
              />
              <button
                type="button"
                onClick={handleAddMustHave}
                disabled={mustHaveList.length >= 15 || !mustHaveInput.trim()}
                className="px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white font-semibold text-xs flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm</span>
              </button>
            </div>
            {mustHaveList.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {mustHaveList.map((item, idx) => (
                  <span
                    key={`${item}-${idx}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-50 text-sky-800 border border-sky-200 font-medium text-[11px]"
                  >
                    <span>{item}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveMustHave(idx)}
                      className="text-sky-500 hover:text-rose-600 transition-colors cursor-pointer"
                      title="Xóa yêu cầu"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Row 6: Yêu cầu ưu tiên (nice-to-have) - Tag Input */}
          <div className="space-y-1.5">
            <label className="font-semibold text-slate-700">
              Yêu cầu ưu tiên (nice-to-have)
              <span className="font-normal text-slate-500 ml-1">(không bắt buộc)</span>
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Nhập điểm cộng/ưu tiên rồi nhấn Enter (VD: Docker, AWS, Tiếng Anh)..."
                value={niceToHaveInput}
                onChange={(e) => setNiceToHaveInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddNiceToHave();
                  }
                }}
                className="flex-1 text-xs px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7] placeholder-slate-400"
              />
              <button
                type="button"
                onClick={handleAddNiceToHave}
                disabled={!niceToHaveInput.trim()}
                className="px-3 py-2 rounded-lg bg-slate-600 hover:bg-slate-700 disabled:opacity-40 text-white font-semibold text-xs flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm</span>
              </button>
            </div>
            {niceToHaveList.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {niceToHaveList.map((item, idx) => (
                  <span
                    key={`${item}-${idx}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium text-[11px]"
                  >
                    <span>{item}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveNiceToHave(idx)}
                      className="text-emerald-600 hover:text-rose-600 transition-colors cursor-pointer"
                      title="Xóa mục"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Row 7: Mô tả công việc */}
          <div className="space-y-1">
            <label className="font-semibold text-slate-700">Mô tả công việc</label>
            <textarea
              rows={3}
              placeholder="Liệt kê các nhiệm vụ chính..."
              value={formData.description || ''}
              onChange={(e) => onChange('description', e.target.value)}
              className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7] placeholder-slate-400"
            />
          </div>

          {/* Row 8: Yêu cầu ứng viên */}
          <div className="space-y-1">
            <label className="font-semibold text-slate-700">Yêu cầu ứng viên</label>
            <textarea
              rows={3}
              placeholder="Trình độ học vấn, số năm kinh nghiệm, kỹ năng cần thiết..."
              value={formData.requirements || ''}
              onChange={(e) => onChange('requirements', e.target.value)}
              className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7] placeholder-slate-400"
            />
          </div>

          {/* Row 9: Quyền lợi được hưởng */}
          <div className="space-y-1">
            <label className="font-semibold text-slate-700">Quyền lợi được hưởng</label>
            <textarea
              rows={2}
              placeholder="Chế độ đãi ngộ, bảo hiểm, thiết bị làm việc, thưởng..."
              value={formData.benefits || ''}
              onChange={(e) => onChange('benefits', e.target.value)}
              className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7] placeholder-slate-400"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="bg-slate-50 p-4 flex items-center justify-end space-x-3 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={onSubmit}
            className="px-5 py-2 rounded-lg bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-transform active:scale-95 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Lưu tin tuyển dụng</span>
          </button>
        </div>
      </div>
    </div>
  );
};
