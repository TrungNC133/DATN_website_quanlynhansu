import React, { useState } from 'react';
import { resolveAssetUrl } from '../../constants';
import { Eye, Edit3, Trash2, Crown } from 'lucide-react';
import { Employee, EmployeeStatus } from '../../types/employee.types';
import { AuthModel } from '../../models/auth.model';
import { resolveUserRole } from './auth/ProtectedRoute';
import { SkillChipsCell, SkillsDisplayMode } from './SkillChipsCell';

const SKILLS_MODE_STORAGE_KEY = 'hrm_employee_skills_mode';

function loadSkillsDisplayMode(): SkillsDisplayMode {
  try {
    const val = localStorage.getItem(SKILLS_MODE_STORAGE_KEY);
    return val === 'full' ? 'full' : 'compact';
  } catch {
    return 'compact';
  }
}

interface EmployeeTableProps {
  employees: Employee[];
  validHeadEmployeeIds?: Set<number>;
  loading: boolean;
  onDelete: (id: number | string) => void;
  onViewDetail?: (emp: Employee) => void;
  onEdit?: (emp: Employee) => void;
}

export const EmployeeTable: React.FC<EmployeeTableProps> = ({
  employees,
  validHeadEmployeeIds,
  loading,
  onDelete,
  onViewDetail,
  onEdit,
}) => {
  const isAdmin = resolveUserRole(AuthModel.getCurrentUser()) === 'Admin';
  const [skillsMode, setSkillsMode] = useState<SkillsDisplayMode>(loadSkillsDisplayMode);

  const handleChangeSkillsMode = (nextMode: SkillsDisplayMode) => {
    setSkillsMode(nextMode);
    try {
      localStorage.setItem(SKILLS_MODE_STORAGE_KEY, nextMode);
    } catch {
      // Bỏ qua nếu trình duyệt chặn storage
    }
  };
  // Badge trạng thái theo chuẩn giao diện
  const renderStatusBadge = (status: EmployeeStatus) => {
    switch (status) {
      case 'Đang làm việc':
        return (
          <span className="text-emerald-600 font-medium text-xs whitespace-nowrap">
            Đang làm việc
          </span>
        );
      case 'Thử việc':
        return (
          <span className="text-amber-600 font-medium text-xs whitespace-nowrap">
            Thử việc
          </span>
        );
      case 'Đã nghỉ việc':
        return (
          <span className="text-gray-500 font-medium text-xs whitespace-nowrap">
            Đã nghỉ việc
          </span>
        );
      case 'Nghỉ phép':
        return (
          <span className="text-blue-600 font-medium text-xs whitespace-nowrap">
            Nghỉ phép
          </span>
        );
      default:
        return <span>{status}</span>;
    }
  };

  // Định dạng mức lương kiểu VND (ví dụ: 10.000.000)
  const formatSalary = (val?: number | null) => {
    if (val === null || val === undefined) return '-';
    return val.toLocaleString('vi-VN');
  };

  return (
    <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
      {/* Thanh công cụ bảng: chế độ hiển thị cột Kỹ năng */}
      <div
        className="px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-xs"
        style={{
          backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
          borderColor: 'var(--border-color, #e2e8f0)',
        }}
      >
        <span className="font-semibold" style={{ color: 'var(--text-secondary, #475569)' }}>
          Hiển thị {employees.length} nhân sự
        </span>
        <div className="inline-flex items-center gap-1.5">
          <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted, #64748b)' }}>
            Kỹ năng:
          </span>
          <div
            className="inline-flex rounded-lg border p-0.5"
            style={{
              backgroundColor: 'var(--bg-surface, #ffffff)',
              borderColor: 'var(--border-color, #cbd5e1)',
            }}
            role="group"
            aria-label="Chế độ hiển thị cột kỹ năng"
          >
            <button
              type="button"
              onClick={() => handleChangeSkillsMode('compact')}
              className="px-2.5 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer"
              style={
                skillsMode === 'compact'
                  ? { backgroundColor: 'var(--accent, #2563eb)', color: '#ffffff' }
                  : { color: 'var(--text-secondary, #475569)' }
              }
            >
              Gọn
            </button>
            <button
              type="button"
              onClick={() => handleChangeSkillsMode('full')}
              className="px-2.5 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer"
              style={
                skillsMode === 'full'
                  ? { backgroundColor: 'var(--accent, #2563eb)', color: '#ffffff' }
                  : { color: 'var(--text-secondary, #475569)' }
              }
            >
              Đầy đủ
            </button>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          {/* Table Header */}
          <thead className="bg-[#f8fafc] text-gray-700 font-bold border-b border-gray-200">
            <tr className="divide-x divide-gray-100">
              <th className="py-2.5 px-2 text-center w-10">STT</th>
              <th className="py-2.5 px-2 text-center w-12">Ảnh</th>
              <th className="py-2.5 px-2 w-16">Mã NV</th>
              <th className="py-2.5 px-3 whitespace-nowrap">Tên nhân sự</th>
              <th className="py-2.5 px-3 whitespace-nowrap">Email cá nhân</th>
              <th className="py-2.5 px-2 text-center whitespace-nowrap">Email công ty</th>
              <th className="py-2.5 px-3 whitespace-nowrap">SĐT</th>
              <th className="py-2.5 px-3 whitespace-nowrap">Địa chỉ</th>
              <th className="py-2.5 px-3 whitespace-nowrap">Phòng ban</th>
              <th className="py-2.5 px-3 whitespace-nowrap">Vị trí</th>
              <th className="py-2.5 px-2 text-center">Giới tính</th>
              <th className="py-2.5 px-2 text-center whitespace-nowrap">Ngày sinh</th>
              <th className="py-2.5 px-2 text-center whitespace-nowrap">Ngày tuyển</th>
              <th className="py-2.5 px-3 whitespace-nowrap min-w-[140px]">Kỹ năng</th>
              <th className="py-2.5 px-2 text-center whitespace-nowrap">Kinh nghiệm</th>
              <th className="py-2.5 px-3 text-right whitespace-nowrap">Lương</th>
              <th className="py-2.5 px-3 whitespace-nowrap">Giờ làm việc</th>
              <th className="py-2.5 px-3 text-center whitespace-nowrap">Trạng thái</th>
              <th className="py-2.5 px-3 text-center whitespace-nowrap sticky right-0 bg-[#f8fafc] z-10 shadow-l">
                Hành động
              </th>
            </tr>
          </thead>

          {/* Table Body */}
          <tbody className="divide-y divide-gray-100 text-gray-700">
            {loading ? (
              // Skeleton loading states
              Array.from({ length: 6 }).map((_, idx) => (
                <tr key={idx} className="animate-pulse">
                  <td className="py-3 px-2 text-center">
                    <div className="h-4 w-4 bg-gray-200 rounded mx-auto" />
                  </td>
                  <td className="py-3 px-2 text-center">
                    <div className="w-8 h-8 bg-gray-200 rounded-full mx-auto" />
                  </td>
                  <td className="py-3 px-2">
                    <div className="h-4 w-12 bg-gray-200 rounded" />
                  </td>
                  <td className="py-3 px-3">
                    <div className="h-4 w-28 bg-gray-200 rounded" />
                  </td>
                  <td className="py-3 px-3">
                    <div className="h-4 w-36 bg-gray-200 rounded" />
                  </td>
                  <td className="py-3 px-2 text-center">
                    <div className="h-4 w-6 bg-gray-200 rounded mx-auto" />
                  </td>
                  <td className="py-3 px-3">
                    <div className="h-4 w-24 bg-gray-200 rounded" />
                  </td>
                  <td className="py-3 px-3">
                    <div className="h-4 w-28 bg-gray-200 rounded" />
                  </td>
                  <td className="py-3 px-3">
                    <div className="h-4 w-20 bg-gray-200 rounded" />
                  </td>
                  <td className="py-3 px-3">
                    <div className="h-4 w-24 bg-gray-200 rounded" />
                  </td>
                  <td className="py-3 px-2 text-center">
                    <div className="h-4 w-8 bg-gray-200 rounded mx-auto" />
                  </td>
                  <td className="py-3 px-2 text-center">
                    <div className="h-4 w-20 bg-gray-200 rounded mx-auto" />
                  </td>
                  <td className="py-3 px-2 text-center">
                    <div className="h-4 w-20 bg-gray-200 rounded mx-auto" />
                  </td>
                  <td className="py-3 px-3">
                    <div className="h-5 w-24 bg-gray-200 rounded-full" />
                  </td>
                  <td className="py-3 px-2 text-center">
                    <div className="h-4 w-12 bg-gray-200 rounded mx-auto" />
                  </td>
                  <td className="py-3 px-3 text-right">
                    <div className="h-4 w-20 bg-gray-200 rounded ml-auto" />
                  </td>
                  <td className="py-3 px-3">
                    <div className="h-4 w-28 bg-gray-200 rounded" />
                  </td>
                  <td className="py-3 px-3 text-center">
                    <div className="h-4 w-16 bg-gray-200 rounded mx-auto" />
                  </td>
                  <td className="py-3 px-3 text-center sticky right-0 bg-white">
                    <div className="h-4 w-16 bg-gray-200 rounded mx-auto" />
                  </td>
                </tr>
              ))
            ) : employees.length === 0 ? (
              <tr>
                <td colSpan={19} className="py-10 text-center text-gray-400">
                  Không tìm thấy nhân viên nào phù hợp với bộ lọc.
                </td>
              </tr>
            ) : (
              employees.map((emp, index) => (
                <tr 
                  key={emp.id} 
                  className="hover:bg-blue-50/40 transition-colors group"
                >
                  {/* 1. STT */}
                  <td className="py-2.5 px-2 text-center text-gray-500">
                    {index + 1}
                  </td>

                  {/* 2. Ảnh */}
                  <td className="py-2.5 px-2 text-center">
                    {emp.avatar ? (
                      <img 
                        src={resolveAssetUrl(emp.avatar) || emp.avatar} 
                        alt={emp.fullName} 
                        className="w-7 h-7 rounded-full object-cover mx-auto ring-1 ring-gray-200" 
                      />
                    ) : (
                      <div className="w-7 h-7 rounded-full bg-gray-100 text-gray-400 text-[9px] flex items-center justify-center mx-auto border border-dashed border-gray-300">
                        No image
                      </div>
                    )}
                  </td>

                  {/* 3. Mã NV */}
                  <td className="py-2.5 px-2 font-mono text-gray-600 font-medium">
                    {emp.employeeCode}
                  </td>

                  {/* 4. Tên nhân sự */}
                  <td className="py-2.5 px-3 font-semibold text-gray-900 whitespace-nowrap">
                    {emp.fullName}
                  </td>

                  {/* 5. Email cá nhân */}
                  <td className="py-2.5 px-3 text-gray-600 whitespace-nowrap">
                    {emp.personalEmail}
                  </td>

                  {/* 6. Email công ty */}
                  <td className="py-2.5 px-2 text-center text-gray-500">
                    {emp.companyEmail || '-'}
                  </td>

                  {/* 7. SĐT */}
                  <td className="py-2.5 px-3 text-gray-600 whitespace-nowrap">
                    {emp.phone || '-'}
                  </td>

                  {/* 8. Địa chỉ */}
                  <td className="py-2.5 px-3 text-gray-600 truncate max-w-[150px]" title={emp.address}>
                    {emp.address || '-'}
                  </td>

                  {/* 9. Phòng ban */}
                  <td className="py-2.5 px-3 text-gray-800 whitespace-nowrap">
                    {emp.department}
                  </td>

                  {/* 10. Vị trí */}
                  <td className="py-2.5 px-3 text-gray-700 whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <span>{emp.position}</span>
                      {validHeadEmployeeIds?.has(Number(emp.id)) && (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold text-white shadow-2xs"
                          style={{ backgroundColor: 'var(--accent, #d97706)' }}
                          title="Trưởng phòng ban hợp lệ"
                        >
                          <Crown className="w-2.5 h-2.5 shrink-0" />
                          <span>Trưởng phòng</span>
                        </span>
                      )}
                    </div>
                  </td>

                  {/* 11. Giới tính */}
                  <td className="py-2.5 px-2 text-center text-gray-600">
                    {emp.gender}
                  </td>

                  {/* 12. Ngày sinh */}
                  <td className="py-2.5 px-2 text-center text-gray-600 whitespace-nowrap">
                    {emp.birthDate}
                  </td>

                  {/* 13. Ngày tuyển */}
                  <td className="py-2.5 px-2 text-center text-gray-600 whitespace-nowrap">
                    {emp.hireDate}
                  </td>

                  {/* 14. Kỹ năng */}
                  <td className="py-2.5 px-3">
                    <SkillChipsCell
                      skills={emp.skills}
                      mode={skillsMode}
                      employeeName={emp.fullName}
                    />
                  </td>

                  {/* 15. Kinh nghiệm */}
                  <td className="py-2.5 px-2 text-center text-gray-700 whitespace-nowrap">
                    {emp.experienceYears > 0 ? `${emp.experienceYears} năm` : '0 năm'}
                  </td>

                  {/* 16. Lương */}
                  <td className="py-2.5 px-3 text-right text-gray-800 font-mono whitespace-nowrap">
                    {formatSalary(emp.salary)}
                  </td>

                  {/* 17. Giờ làm việc */}
                  <td className="py-2.5 px-3 text-gray-600 whitespace-nowrap">
                    {emp.workSchedule || '-'}
                  </td>

                  {/* 18. Trạng thái */}
                  <td className="py-2.5 px-3 text-center">
                    {renderStatusBadge(emp.status)}
                  </td>

                  {/* 19. Hành động */}
                  <td className="py-2.5 px-3 text-center sticky right-0 bg-white group-hover:bg-blue-50/40 transition-colors z-10 shadow-l">
                    <div className="flex items-center justify-center space-x-2">
                      <button 
                        onClick={() => onViewDetail && onViewDetail(emp)}
                        title="Xem chi tiết" 
                        className="text-blue-500 hover:text-blue-700 p-0.5"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button 
                        onClick={() => onEdit && onEdit(emp)}
                        title="Chỉnh sửa" 
                        className="text-sky-500 hover:text-sky-700 p-0.5"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      {isAdmin && (
                        <button 
                          onClick={() => onDelete(emp.id)}
                          title="Xóa nhân sự" 
                          className="text-red-500 hover:text-red-700 p-0.5"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

