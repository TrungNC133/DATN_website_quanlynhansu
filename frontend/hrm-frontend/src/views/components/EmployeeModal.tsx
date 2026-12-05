import React, { useState, useEffect } from 'react';
import { X, UserPlus, Save, Building2, Briefcase, Mail, Phone, MapPin, Calendar, DollarSign, Clock, Award } from 'lucide-react';
import { Employee, EmployeeStatus } from '../../types/employee.types';
import { DEPARTMENTS, EMPLOYEE_STATUSES } from '../../constants';

interface EmployeeModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  employee: Employee | null;
  onClose: () => void;
  onSave: (data: Partial<Employee>) => Promise<void>;
}

export const EmployeeModal: React.FC<EmployeeModalProps> = ({
  isOpen,
  mode,
  employee,
  onClose,
  onSave,
}) => {
  const [formData, setFormData] = useState<Partial<Employee>>({
    fullName: '',
    employeeCode: '',
    personalEmail: '',
    companyEmail: '',
    phone: '',
    address: '',
    department: 'Developer',
    position: 'Nhân viên',
    gender: 'Nam',
    birthDate: '2000-01-01',
    hireDate: new Date().toISOString().substring(0, 10),
    salary: 10000000,
    workSchedule: 'Thứ 2-6: 8:00-17:00',
    status: 'Đang làm việc',
    skills: ['html', 'css'],
    experienceYears: 1,
  });

  const [skillsInput, setSkillsInput] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (mode === 'edit' && employee) {
      setFormData({
        ...employee,
        birthDate: employee.birthDate || '2000-01-01',
        hireDate: employee.hireDate || new Date().toISOString().substring(0, 10),
      });
      setSkillsInput(Array.isArray(employee.skills) ? employee.skills.join(', ') : '');
    } else {
      const randomCode = `68nv${Math.floor(Math.random() * 899 + 100)}`;
      setFormData({
        fullName: '',
        employeeCode: randomCode,
        personalEmail: '',
        companyEmail: '',
        phone: '',
        address: 'TP.HCM',
        department: 'Developer',
        position: 'Nhân viên phát triển phần mềm',
        gender: 'Nam',
        birthDate: '2000-01-01',
        hireDate: new Date().toISOString().substring(0, 10),
        salary: 10000000,
        workSchedule: 'Thứ 2-6: 8:00-17:00',
        status: 'Đang làm việc',
        skills: ['react', 'typescript'],
        experienceYears: 2,
      });
      setSkillsInput('react, typescript');
    }
  }, [mode, employee, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.fullName?.trim()) {
      alert('Vui lòng nhập Họ và tên nhân viên');
      return;
    }

    const skillsArr = skillsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    setSubmitting(true);
    try {
      await onSave({
        ...formData,
        skills: skillsArr,
        salary: Number(formData.salary) || 0,
        experienceYears: Number(formData.experienceYears) || 0,
        companyEmail: formData.companyEmail || `${formData.fullName.toLowerCase().replace(/\s+/g, '')}@hrm.vn`,
      });
      onClose();
    } catch (err) {
      console.error(err);
      alert('Có lỗi xảy ra khi lưu nhân sự');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-xl border border-gray-100 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-gradient-to-r from-blue-600 via-indigo-600 to-indigo-700 text-white">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center backdrop-blur-xs">
              <UserPlus className="w-5 h-5 text-white stroke-[2.2]" />
            </div>
            <div>
              <h2 className="text-base font-bold">
                {mode === 'create' ? 'Thêm nhân sự mới thủ công' : 'Chỉnh sửa thông tin nhân sự'}
              </h2>
              <p className="text-xs text-white/80">
                {mode === 'create'
                  ? 'Điền thông tin bên dưới để tạo hồ sơ nhân viên vào cơ sở dữ liệu'
                  : `Cập nhật thông tin hồ sơ cho nhân viên ${employee?.fullName || ''}`}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4 text-white" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5 text-xs text-gray-700">
          {/* Thông tin cơ bản */}
          <div className="space-y-3">
            <h3 className="font-bold text-gray-900 text-xs uppercase tracking-wider flex items-center gap-1.5 border-b pb-1.5 border-gray-100">
              <span>Thông tin cá nhân & Liên hệ</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {/* Họ tên */}
              <div className="md:col-span-2">
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Họ và tên <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.fullName || ''}
                  onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                  placeholder="Ví dụ: Nguyễn Văn Hoàng"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 text-xs"
                />
              </div>

              {/* Mã NV */}
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Mã nhân viên <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.employeeCode || ''}
                  onChange={(e) => setFormData({ ...formData, employeeCode: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono text-xs"
                />
              </div>

              {/* Email cá nhân */}
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1 flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5 text-gray-400" />
                  <span>Email cá nhân</span>
                </label>
                <input
                  type="email"
                  value={formData.personalEmail || ''}
                  onChange={(e) => setFormData({ ...formData, personalEmail: e.target.value })}
                  placeholder="email@gmail.com"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-xs"
                />
              </div>

              {/* Email công ty */}
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1 flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5 text-gray-400" />
                  <span>Email công ty</span>
                </label>
                <input
                  type="email"
                  value={formData.companyEmail || ''}
                  onChange={(e) => setFormData({ ...formData, companyEmail: e.target.value })}
                  placeholder="hoang.nguyen@hrm.vn"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-xs"
                />
              </div>

              {/* Số điện thoại */}
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1 flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-gray-400" />
                  <span>Số điện thoại</span>
                </label>
                <input
                  type="text"
                  value={formData.phone || ''}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  placeholder="0901234567"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-xs"
                />
              </div>

              {/* Địa chỉ */}
              <div className="md:col-span-2">
                <label className="block text-[11px] font-semibold text-gray-700 mb-1 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-gray-400" />
                  <span>Địa chỉ thường trú</span>
                </label>
                <input
                  type="text"
                  value={formData.address || ''}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  placeholder="Quận 1, TP.HCM"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-xs"
                />
              </div>

              {/* Giới tính */}
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">Giới tính</label>
                <select
                  value={formData.gender || 'Nam'}
                  onChange={(e) => setFormData({ ...formData, gender: e.target.value as any })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-xs bg-white"
                >
                  <option value="Nam">Nam</option>
                  <option value="Nữ">Nữ</option>
                  <option value="Khác">Khác</option>
                </select>
              </div>
            </div>
          </div>

          {/* Công việc & Phòng ban */}
          <div className="space-y-3 pt-2">
            <h3 className="font-bold text-gray-900 text-xs uppercase tracking-wider flex items-center gap-1.5 border-b pb-1.5 border-gray-100">
              <span>Công việc & Bộ phận chuyên môn</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {/* Phòng ban */}
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1 flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-gray-400" />
                  <span>Phòng ban <span className="text-red-500">*</span></span>
                </label>
                <select
                  required
                  value={formData.department || 'Developer'}
                  onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-xs bg-white"
                >
                  {DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>

              {/* Vị trí / Chức danh */}
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1 flex items-center gap-1">
                  <Briefcase className="w-3.5 h-3.5 text-gray-400" />
                  <span>Vị trí / Chức danh <span className="text-red-500">*</span></span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.position || ''}
                  onChange={(e) => setFormData({ ...formData, position: e.target.value })}
                  placeholder="Ví dụ: Backend Golang"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-xs"
                />
              </div>

              {/* Trạng thái */}
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Trạng thái làm việc <span className="text-red-500">*</span>
                </label>
                <select
                  required
                  value={formData.status || 'Đang làm việc'}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value as EmployeeStatus })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-xs bg-white font-semibold"
                >
                  {EMPLOYEE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              {/* Ngày sinh */}
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-gray-400" />
                  <span>Ngày sinh</span>
                </label>
                <input
                  type="date"
                  value={formData.birthDate || '2000-01-01'}
                  onChange={(e) => setFormData({ ...formData, birthDate: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-xs"
                />
              </div>

              {/* Ngày vào làm */}
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-gray-400" />
                  <span>Ngày tuyển dụng</span>
                </label>
                <input
                  type="date"
                  value={formData.hireDate || ''}
                  onChange={(e) => setFormData({ ...formData, hireDate: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-xs"
                />
              </div>

              {/* Mức lương */}
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1 flex items-center gap-1">
                  <DollarSign className="w-3.5 h-3.5 text-gray-400" />
                  <span>Mức lương (VNĐ)</span>
                </label>
                <input
                  type="number"
                  step="500000"
                  value={formData.salary || 0}
                  onChange={(e) => setFormData({ ...formData, salary: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono text-xs"
                />
              </div>

              {/* Giờ làm việc */}
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-gray-400" />
                  <span>Giờ làm việc</span>
                </label>
                <input
                  type="text"
                  value={formData.workSchedule || 'Thứ 2-6: 8:00-17:00'}
                  onChange={(e) => setFormData({ ...formData, workSchedule: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-xs"
                />
              </div>

              {/* Số năm kinh nghiệm */}
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1 flex items-center gap-1">
                  <Award className="w-3.5 h-3.5 text-gray-400" />
                  <span>Kinh nghiệm (Năm)</span>
                </label>
                <input
                  type="number"
                  min="0"
                  max="40"
                  value={formData.experienceYears || 0}
                  onChange={(e) => setFormData({ ...formData, experienceYears: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-xs"
                />
              </div>

              {/* Kỹ năng chuyên môn */}
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Kỹ năng (Cách nhau bằng dấu phẩy)
                </label>
                <input
                  type="text"
                  value={skillsInput}
                  onChange={(e) => setSkillsInput(e.target.value)}
                  placeholder="html, css, react, sql"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="pt-4 border-t border-gray-100 flex items-center justify-end space-x-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium transition-colors cursor-pointer"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold flex items-center space-x-1.5 shadow-md shadow-indigo-200 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{submitting ? 'Đang lưu...' : mode === 'create' ? 'Lưu nhân sự' : 'Cập nhật nhân sự'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

