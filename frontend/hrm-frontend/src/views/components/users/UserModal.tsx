import React, { useState, useEffect } from 'react';
import {
  X,
  User,
  KeyRound,
  Lock,
  Building2,
  ShieldCheck,
  AlertCircle,
  Eye,
  EyeOff,
  CheckCircle2,
} from 'lucide-react';
import { Role, UserAccount } from '../../../types/user.types';
import { DEPARTMENTS } from '../../../constants';
import { MOCK_EMPLOYEES } from '../../../models/employee.model';

interface UserModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  user: UserAccount | null;
  roles: Role[];
  onClose: () => void;
  onSave: (data: {
    employee_name: string;
    department: string;
    username: string;
    password?: string;
    role_id: number;
  }) => Promise<void>;
}

export const UserModal: React.FC<UserModalProps> = ({
  isOpen,
  mode,
  user,
  roles,
  onClose,
  onSave,
}) => {
  const [employeeName, setEmployeeName] = useState<string>('');
  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [department, setDepartment] = useState<string>(DEPARTMENTS[0] || 'Developer');
  const [roleId, setRoleId] = useState<number>(3);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (mode === 'edit' && user) {
      setEmployeeName(user.employee_name || '');
      setUsername(user.username || '');
      setPassword('');
      setDepartment(user.department || 'Developer');
      setRoleId(Number(user.role_id || 3));
    } else {
      setEmployeeName('');
      setUsername('');
      setPassword('123456');
      setDepartment('Developer');
      setRoleId(roles[2]?.id || 3);
    }
    setError(null);
    setShowPassword(false);
  }, [mode, user, isOpen, roles]);

  if (!isOpen) return null;

  const selectedRoleObj = roles.find((r) => r.id === Number(roleId));

  // Tự động gợi ý Phòng ban & Username nếu chọn tên nhân viên trùng khớp danh sách nhân sự
  const handleEmployeeNameChange = (val: string) => {
    setEmployeeName(val);
    const matched = MOCK_EMPLOYEES.find(
      (e) => e.fullName.toLowerCase() === val.toLowerCase().trim()
    );
    if (matched) {
      setDepartment(matched.department);
      if (mode === 'create' && !username) {
        const emailPrefix = matched.companyEmail?.split('@')[0] || matched.employeeCode;
        setUsername(emailPrefix.toLowerCase());
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeName.trim()) {
      setError('Vui lòng nhập Tên nhân viên');
      return;
    }
    if (!username.trim()) {
      setError('Vui lòng nhập Tên đăng nhập');
      return;
    }
    if (mode === 'create' && !password.trim()) {
      setError('Vui lòng nhập Mật khẩu cho tài khoản mới');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onSave({
        employee_name: employeeName.trim(),
        department,
        username: username.trim(),
        ...(password.trim() ? { password: password.trim() } : {}),
        role_id: Number(roleId),
      });
    } catch (err: any) {
      setError(err?.message || 'Có lỗi xảy ra khi lưu tài khoản');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-xl w-full overflow-hidden border border-slate-100 transform transition-all animate-fadeIn">
        {/* Modal Header */}
        <div className="px-6 py-5 bg-gradient-to-r from-[#4338ca] to-[#6366f1] text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-white/10 rounded-xl backdrop-blur-md">
              <ShieldCheck className="w-6 h-6 text-white" />
            </div>
            <div>
              <h3 className="text-lg font-bold">
                {mode === 'create' ? 'Thêm Tài Khoản Nhân Viên' : 'Chỉnh Sửa Tài Khoản & Phân Quyền'}
              </h3>
              <p className="text-xs text-indigo-100 mt-0.5">
                {mode === 'create'
                  ? 'Cấp tài khoản đăng nhập và gán vai trò phân quyền (RBAC)'
                  : `Cập nhật tài khoản @${user?.username}`}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-white/20 rounded-full transition-colors text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="flex items-center gap-2 p-3 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-xs font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* 1. Tên nhân viên */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-indigo-600" />
              Tên nhân viên <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              list="hrm-employee-suggestions"
              value={employeeName}
              onChange={(e) => handleEmployeeNameChange(e.target.value)}
              placeholder="Nhập hoặc chọn tên nhân viên..."
              required
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800"
            />
            <datalist id="hrm-employee-suggestions">
              {MOCK_EMPLOYEES.map((emp) => (
                <option key={emp.id} value={emp.fullName}>
                  {emp.department} - {emp.position}
                </option>
              ))}
            </datalist>
          </div>

          {/* 2. Tên đăng nhập & 3. Mật khẩu */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-indigo-600" />
                Tên đăng nhập <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Ví dụ: trong.bui"
                required
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-indigo-600" />
                Mật khẩu {mode === 'create' && <span className="text-rose-500">*</span>}
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'edit' ? 'Để trống nếu giữ nguyên' : 'Nhập mật khẩu...'}
                  required={mode === 'create'}
                  className="w-full pl-3.5 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          {/* 4. Chọn Phòng ban (Dropdown) & 5. Chọn Vai trò (Dropdown từ bảng roles) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                Phòng ban <span className="text-rose-500">*</span>
              </label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800 cursor-pointer"
              >
                {DEPARTMENTS.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
                Vai trò (Role) <span className="text-rose-500">*</span>
              </label>
              <select
                value={roleId}
                onChange={(e) => setRoleId(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800 cursor-pointer"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.role_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Hiển thị chi tiết các quyền (permissions) của Role đang chọn từ bảng roles */}
          {selectedRoleObj && (
            <div className="p-3.5 bg-indigo-50/60 border border-indigo-100 rounded-xl space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-indigo-900 uppercase tracking-wide">
                  Quyền hạn đi kèm ({selectedRoleObj.role_name})
                </span>
                <span className="text-[10px] font-semibold text-indigo-600 bg-white px-2 py-0.5 rounded-full border border-indigo-200">
                  {selectedRoleObj.permissions.length} quyền
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {selectedRoleObj.permissions.map((perm) => (
                  <span
                    key={perm}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white text-indigo-700 border border-indigo-200/80 text-[11px] font-mono"
                  >
                    <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                    {perm}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-5 py-2.5 text-sm font-medium text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800 rounded-xl shadow-md shadow-indigo-200 transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Đang lưu...' : mode === 'create' ? 'Tạo tài khoản' : 'Lưu thay đổi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

