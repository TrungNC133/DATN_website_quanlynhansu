import React from 'react';
import { Users, Edit2, Trash2, Crown, UserMinus, AlertTriangle } from 'lucide-react';
import { Department } from '../../../types/department.types';
import { DepartmentHeadRecord } from '../../../models/departmentTask.model';
import { Employee } from '../../../types/employee.types';

interface DepartmentTableProps {
  departments: Department[];
  headsByDept?: Record<string, DepartmentHeadRecord>;
  employees?: Employee[];
  busyDept?: string | null;
  onAssignHead?: (department: string, employeeId: number) => void;
  onRemoveHead?: (department: string) => void;
  onOpenEdit: (dept: Department) => void;
  onDelete: (id: string) => void;
}

export const DepartmentTable: React.FC<DepartmentTableProps> = ({
  departments,
  headsByDept = {},
  employees = [],
  busyDept = null,
  onAssignHead,
  onRemoveHead,
  onOpenEdit,
  onDelete,
}) => {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          {/* Header */}
          <thead className="bg-[#f8fafc] text-gray-700 font-bold border-b border-gray-200 uppercase text-[11px] tracking-wider">
            <tr>
              <th className="py-3.5 px-6 whitespace-nowrap w-48">ID</th>
              <th className="py-3.5 px-6 whitespace-nowrap">TÊN PHÒNG BAN</th>
              <th className="py-3.5 px-6 whitespace-nowrap min-w-[260px]">TRƯỞNG PHÒNG</th>
              <th className="py-3.5 px-6 text-center whitespace-nowrap w-36">SỐ THÀNH VIÊN</th>
              <th className="py-3.5 px-6 text-center whitespace-nowrap w-36">HÀNH ĐỘNG</th>
            </tr>
          </thead>

          {/* Body */}
          <tbody className="divide-y divide-gray-100 text-gray-700">
            {departments.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-gray-400">
                  Không có phòng ban nào trong hệ thống.
                </td>
              </tr>
            ) : (
              departments.map((dept) => {
                const firstLetter = dept.name ? dept.name.trim().charAt(0).toUpperCase() : 'P';
                const headInfo = headsByDept[dept.name];
                const deptActiveEmployees = employees.filter(
                  (e) =>
                    String(e.department || '').trim() === String(dept.name || '').trim() &&
                    e.status === 'Đang làm việc'
                );
                const isBusy = busyDept === dept.name;

                return (
                  <tr key={dept.id} className="hover:bg-purple-50/30 transition-colors">
                    {/* 1. ID dạng pill tím */}
                    <td className="py-3.5 px-6">
                      <span className="inline-block bg-[#6366f1] text-white font-mono text-[11px] px-3 py-1 rounded-full tracking-wider shadow-xs select-all">
                        {dept.id}
                      </span>
                    </td>

                    {/* 2. Tên phòng ban kèm avatar chữ cái đầu */}
                    <td className="py-3.5 px-6 font-semibold text-gray-900 whitespace-nowrap">
                      <div className="flex items-center space-x-3">
                        <div className="w-7 h-7 rounded-full bg-[#1e1b4b] text-white flex items-center justify-center font-bold text-xs shadow-xs">
                          {firstLetter}
                        </div>
                        <span className="text-sm font-bold text-gray-800">{dept.name}</span>
                      </div>
                    </td>

                    {/* 3. Trưởng phòng (chọn từ nhân viên Đang làm việc của chính phòng đó + nút Gỡ) */}
                    <td className="py-3.5 px-6">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2">
                          <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          <select
                            value={headInfo?.employee_id ? String(headInfo.employee_id) : ''}
                            disabled={isBusy || !onAssignHead}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val && onAssignHead) {
                                onAssignHead(dept.name, Number(val));
                              }
                            }}
                            className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 disabled:opacity-50"
                          >
                            <option value="">-- Chưa chỉ định --</option>
                            {headInfo?.employee_id &&
                              !deptActiveEmployees.some((e) => Number(e.id) === headInfo.employee_id) && (
                                <option value={String(headInfo.employee_id)}>
                                  {headInfo.full_name || `NV #${headInfo.employee_id}`} (không còn hợp lệ)
                                </option>
                              )}
                            {deptActiveEmployees.map((emp) => (
                              <option key={emp.id} value={String(emp.id)}>
                                {emp.fullName} ({emp.employeeCode})
                              </option>
                            ))}
                          </select>

                          {headInfo?.employee_id && onRemoveHead && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onRemoveHead(dept.name)}
                              title="Gỡ chỉ định trưởng phòng"
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-rose-300 text-rose-600 hover:bg-rose-50 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              <UserMinus className="w-3 h-3" />
                              <span>Gỡ</span>
                            </button>
                          )}
                        </div>

                        {headInfo?.employee_id && !headInfo.is_valid && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-600">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span>Hết hiệu lực: {headInfo.invalid_reason || 'Không hợp lệ'}</span>
                          </span>
                        )}
                      </div>
                    </td>

                    {/* 4. Số thành viên */}
                    <td className="py-3.5 px-6 text-center">
                      <div className="inline-flex items-center space-x-1.5 text-gray-700 font-semibold text-xs">
                        <Users className="w-4 h-4 text-blue-500" />
                        <span className="font-mono">{dept.memberCount ?? 0}</span>
                      </div>
                    </td>

                    {/* 5. Hành động: Nút tròn Sửa xanh & Xóa đỏ */}
                    <td className="py-3.5 px-6 text-center">
                      <div className="flex items-center justify-center space-x-2.5">
                        {/* Nút sửa */}
                        <button
                          onClick={() => onOpenEdit(dept)}
                          title="Cập nhật phòng ban"
                          className="w-7 h-7 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white flex items-center justify-center shadow-xs transition-transform active:scale-95"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>

                        {/* Nút xóa */}
                        <button
                          onClick={() => onDelete(dept.id)}
                          title="Xóa phòng ban"
                          className="w-7 h-7 rounded-full bg-[#dc2626] hover:bg-[#b91c1c] text-white flex items-center justify-center shadow-xs transition-transform active:scale-95"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

