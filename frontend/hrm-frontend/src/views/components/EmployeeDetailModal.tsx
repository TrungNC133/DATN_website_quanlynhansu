import React, { useEffect, useState } from 'react';
import { resolveAssetUrl } from '../../constants';
import { X, User, Building2, Briefcase, Mail, Phone, MapPin, Calendar, DollarSign, Clock, Award, Printer, Edit2, Crown } from 'lucide-react';
import { Employee } from '../../types/employee.types';
import { DepartmentTaskModel } from '../../models/departmentTask.model';

interface EmployeeDetailModalProps {
  isOpen: boolean;
  employee: Employee | null;
  onClose: () => void;
  onEdit: (emp: Employee) => void;
}

export const EmployeeDetailModal: React.FC<EmployeeDetailModalProps> = ({
  isOpen,
  employee,
  onClose,
  onEdit,
}) => {
  const [isDeptHead, setIsDeptHead] = useState(false);

  useEffect(() => {
    if (!isOpen || !employee?.id) {
      setIsDeptHead(false);
      return;
    }
    let mounted = true;
    DepartmentTaskModel.listDepartmentHeads()
      .then((heads) => {
        if (!mounted) return;
        const hit = heads.find(
          (h) => h.is_valid && h.employee_id !== null && Number(h.employee_id) === Number(employee.id)
        );
        setIsDeptHead(Boolean(hit));
      })
      .catch(() => {
        if (mounted) setIsDeptHead(false);
      });
    return () => {
      mounted = false;
    };
  }, [isOpen, employee?.id]);

  if (!isOpen || !employee) return null;

  const formatSalary = (val?: number | null): string => {
    if (val === null || val === undefined || isNaN(val) || val === 0) return '-';
    return `${Math.round(val).toLocaleString('vi-VN')} VNĐ`;
  };

  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'Đang làm việc':
        return (
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">
            Đang làm việc
          </span>
        );
      case 'Thử việc':
        return (
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-700">
            Thử việc
          </span>
        );
      case 'Đã nghỉ việc':
        return (
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-red-100 text-red-700">
            Đã nghỉ việc
          </span>
        );
      case 'Nghỉ phép':
        return (
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-700">
            Nghỉ phép
          </span>
        );
      default:
        return (
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-gray-100 text-gray-700">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl border border-gray-100 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-6 bg-gradient-to-r from-indigo-600 via-blue-600 to-sky-600 text-white flex items-center justify-between">
          <div className="flex items-center space-x-4">
            {employee.avatar ? (
              <img
                src={resolveAssetUrl(employee.avatar) || employee.avatar}
                alt={employee.fullName}
                className="w-14 h-14 rounded-full object-cover ring-2 ring-white/50 shadow-md"
              />
            ) : (
              <div className="w-14 h-14 rounded-full bg-white/20 flex items-center justify-center font-bold text-xl ring-2 ring-white/50">
                {employee.fullName ? employee.fullName.charAt(0).toUpperCase() : 'U'}
              </div>
            )}
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-lg font-bold">{employee.fullName}</h2>
                <span className="bg-white/20 text-white font-mono text-[11px] px-2.5 py-0.5 rounded-full">
                  {employee.employeeCode}
                </span>
              </div>
              <p className="text-xs text-white/90 flex flex-wrap items-center gap-1.5 pt-0.5">
                <span>{employee.position}</span>
                {isDeptHead && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-400 text-slate-900 shadow-xs">
                    <Crown className="w-3 h-3" />
                    Trưởng phòng
                  </span>
                )}
                <span>•</span>
                <span>{employee.department}</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4 text-white" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs text-gray-700">
          {/* Status Row */}
          <div className="flex items-center justify-between bg-gray-50 p-3.5 rounded-xl border border-gray-100">
            <div>
              <span className="text-[11px] text-gray-500 font-medium block">Trạng thái hiện tại</span>
              <div className="pt-1">{renderStatusBadge(employee.status)}</div>
            </div>
            <div className="text-right">
              <span className="text-[11px] text-gray-500 font-medium block">Giới tính</span>
              <span className="font-semibold text-gray-800 text-xs">{employee.gender || 'Nam'}</span>
            </div>
          </div>

          {/* Grid thông tin liên hệ & cá nhân */}
          <div>
            <h4 className="text-xs font-bold text-gray-900 uppercase tracking-wider mb-2.5 flex items-center gap-1.5 border-b pb-1">
              <User className="w-3.5 h-3.5 text-indigo-500" />
              <span>Thông tin cá nhân & Liên hệ</span>
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-gray-50/60 p-3.5 rounded-xl border border-gray-100">
              <div className="flex items-start space-x-2.5">
                <Mail className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
                <div>
                  <span className="text-[10px] text-gray-500 block">Email cá nhân</span>
                  <span className="font-medium text-gray-800">{employee.personalEmail || '-'}</span>
                </div>
              </div>
              <div className="flex items-start space-x-2.5">
                <Mail className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
                <div>
                  <span className="text-[10px] text-gray-500 block">Email công ty</span>
                  <span className="font-medium text-gray-800">{employee.companyEmail || '-'}</span>
                </div>
              </div>
              <div className="flex items-start space-x-2.5">
                <Phone className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
                <div>
                  <span className="text-[10px] text-gray-500 block">Số điện thoại</span>
                  <span className="font-medium text-gray-800">{employee.phone || '-'}</span>
                </div>
              </div>
              <div className="flex items-start space-x-2.5">
                <MapPin className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
                <div>
                  <span className="text-[10px] text-gray-500 block">Địa chỉ thường trú</span>
                  <span className="font-medium text-gray-800">{employee.address || '-'}</span>
                </div>
              </div>
              <div className="flex items-start space-x-2.5">
                <Calendar className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
                <div>
                  <span className="text-[10px] text-gray-500 block">Ngày sinh</span>
                  <span className="font-medium text-gray-800">{employee.birthDate || '-'}</span>
                </div>
              </div>
              <div className="flex items-start space-x-2.5">
                <Calendar className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
                <div>
                  <span className="text-[10px] text-gray-500 block">Ngày tuyển dụng</span>
                  <span className="font-medium text-gray-800">{employee.hireDate || '-'}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Grid công việc & chế độ */}
          <div>
            <h4 className="text-xs font-bold text-gray-900 uppercase tracking-wider mb-2.5 flex items-center gap-1.5 border-b pb-1">
              <Briefcase className="w-3.5 h-3.5 text-indigo-500" />
              <span>Chế độ & Điều kiện làm việc</span>
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-gray-50/60 p-3.5 rounded-xl border border-gray-100">
              <div className="flex items-start space-x-2.5">
                <DollarSign className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                <div>
                  <span className="text-[10px] text-gray-500 block">Mức lương</span>
                  <span className="font-bold text-emerald-700 font-mono text-sm">{formatSalary(employee.salary)}</span>
                </div>
              </div>
              <div className="flex items-start space-x-2.5">
                <Clock className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
                <div>
                  <span className="text-[10px] text-gray-500 block">Giờ làm việc</span>
                  <span className="font-medium text-gray-800">{employee.workSchedule || '-'}</span>
                </div>
              </div>
              <div className="flex items-start space-x-2.5">
                <Award className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
                <div>
                  <span className="text-[10px] text-gray-500 block">Kinh nghiệm thực tế</span>
                  <span className="font-medium text-gray-800">{employee.experienceYears || 0} năm</span>
                </div>
              </div>
              <div className="flex items-start space-x-2.5">
                <Building2 className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
                <div>
                  <span className="text-[10px] text-gray-500 block">Phòng ban quản lý</span>
                  <span className="font-medium text-gray-800">{employee.department}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Kỹ năng */}
          <div>
            <h4 className="text-xs font-bold text-gray-900 uppercase tracking-wider mb-2.5 flex items-center gap-1.5 border-b pb-1">
              <Award className="w-3.5 h-3.5 text-indigo-500" />
              <span>Kỹ năng chuyên môn</span>
            </h4>
            <div className="flex flex-wrap gap-1.5">
              {Array.isArray(employee.skills) && employee.skills.length > 0 ? (
                employee.skills.map((skill, idx) => (
                  <span
                    key={idx}
                    className="bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs px-2.5 py-1 rounded-md font-medium"
                  >
                    {skill}
                  </span>
                ))
              ) : (
                <span className="text-gray-400 text-xs">Chưa cập nhật kỹ năng</span>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-gray-100 bg-gray-50 flex items-center justify-between">
          <button
            onClick={() => window.print()}
            className="px-3.5 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-100 font-medium flex items-center space-x-1.5 transition-colors cursor-pointer text-xs"
          >
            <Printer className="w-3.5 h-3.5 text-gray-500" />
            <span>In hồ sơ nhân sự</span>
          </button>

          <div className="flex items-center space-x-2">
            <button
              onClick={() => {
                onClose();
                onEdit(employee);
              }}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold flex items-center space-x-1.5 shadow-sm transition-colors cursor-pointer text-xs"
            >
              <Edit2 className="w-3.5 h-3.5" />
              <span>Chỉnh sửa thông tin</span>
            </button>
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-gray-200 hover:bg-gray-300 text-gray-800 font-medium transition-colors cursor-pointer text-xs"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

