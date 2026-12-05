import React, { useState, useEffect } from 'react';
import { Candidate, CandidateStatus } from '../../../types/candidate.types';
import { X, Save, Edit3, User } from 'lucide-react';
import { DEPARTMENTS } from '../../../constants';

interface CandidateEditModalProps {
  isOpen: boolean;
  candidate: Candidate | null;
  onClose: () => void;
  onSave: (candidateId: number | string, updatedData: Partial<Candidate>) => void;
}

export const CandidateEditModal: React.FC<CandidateEditModalProps> = ({
  isOpen,
  candidate,
  onClose,
  onSave,
}) => {
  const [formData, setFormData] = useState<Partial<Candidate>>({});
  const [skillsString, setSkillsString] = useState<string>('');

  useEffect(() => {
    if (candidate) {
      setFormData({
        fullName: candidate.fullName,
        email: candidate.email,
        phone: candidate.phone,
        address: candidate.address,
        appliedPosition: candidate.appliedPosition,
        department: candidate.department,
        experienceYears: candidate.experienceYears,
        birthDate: candidate.birthDate,
        status: candidate.status,
      });
      setSkillsString(candidate.skills ? candidate.skills.join(', ') : '');
    }
  }, [candidate]);

  if (!isOpen || !candidate) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const skillsArray = skillsString
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    onSave(candidate.id, {
      ...formData,
      skills: skillsArray,
    });
  };

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 overflow-y-auto animate-fadeIn">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden border border-slate-200 my-8 text-slate-800">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#0284c7] via-[#0284c7] to-[#10b981] p-4 text-white flex items-center justify-between shadow-sm">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/20 backdrop-blur-xs text-white flex items-center justify-center">
              <Edit3 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                Chỉnh Sửa Thông Tin Ứng Viên
              </h3>
              <p className="text-xs text-sky-100">
                Cập nhật thông tin hồ sơ và trạng thái xét duyệt thủ công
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
        <form onSubmit={handleSubmit}>
          <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto custom-scrollbar text-xs">
            {/* Họ và tên */}
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">
                Họ và tên <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={formData.fullName || ''}
                onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7]"
              />
            </div>

            {/* Email & Số điện thoại */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">
                  Email <span className="text-rose-500">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={formData.email || ''}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7]"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Số điện thoại</label>
                <input
                  type="tel"
                  value={formData.phone || ''}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7]"
                />
              </div>
            </div>

            {/* Vị trí ứng tuyển & Phòng ban */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">
                  Vị trí ứng tuyển <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.appliedPosition || ''}
                  onChange={(e) => setFormData({ ...formData, appliedPosition: e.target.value })}
                  className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7]"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Phòng ban</label>
                <select
                  value={formData.department || 'Developer'}
                  onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                  className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7] cursor-pointer"
                >
                  {DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Kinh nghiệm (năm) & Ngày sinh */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Kinh nghiệm (năm)</label>
                <input
                  type="number"
                  min="0"
                  value={formData.experienceYears ?? 0}
                  onChange={(e) => setFormData({ ...formData, experienceYears: Number(e.target.value) || 0 })}
                  className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7]"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Ngày sinh</label>
                <input
                  type="text"
                  placeholder="31/12/2000"
                  value={formData.birthDate || ''}
                  onChange={(e) => setFormData({ ...formData, birthDate: e.target.value })}
                  className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7]"
                />
              </div>
            </div>

            {/* Trạng thái duyệt */}
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Trạng thái tuyển dụng</label>
              <select
                value={formData.status || 'Chờ phê duyệt'}
                disabled={candidate.status === 'Đã tuyển dụng'}
                onChange={(e) => setFormData({ ...formData, status: e.target.value as CandidateStatus })}
                className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7] cursor-pointer font-semibold disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <option value="Chờ phê duyệt">Chờ phê duyệt</option>
                <option value="Ứng viên tiềm năng">Ứng viên tiềm năng</option>
                <option value="Đã tuyển dụng" disabled>
                  Đã tuyển dụng (Dùng nút Duyệt để tuyển)
                </option>
                <option value="Không đạt tiêu chuẩn">Không đạt tiêu chuẩn</option>
              </select>
              <p className="text-[11px] text-slate-500">
                {candidate.status === 'Đã tuyển dụng'
                  ? 'Ứng viên đã được tuyển dụng thành nhân sự, không thể đổi trạng thái tại đây.'
                  : 'Dùng nút Duyệt để tuyển dụng ứng viên (tạo nhân sự, hợp đồng và tài khoản).'}
              </p>
            </div>

            {/* Kỹ năng */}
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Kỹ năng (cách nhau bởi dấu phẩy)</label>
              <input
                type="text"
                placeholder="Ví dụ: ReactJS, TypeScript, Tailwind CSS, RESTful API..."
                value={skillsString}
                onChange={(e) => setSkillsString(e.target.value)}
                className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7]"
              />
            </div>

            {/* Địa chỉ */}
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Địa chỉ / Ghi chú</label>
              <textarea
                rows={2}
                value={formData.address || ''}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                className="w-full text-xs px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7]"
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
              type="submit"
              className="px-5 py-2 rounded-lg bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-transform active:scale-95 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Lưu thông tin</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
