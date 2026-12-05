import React from 'react';
import {
  FileText,
  Users,
  Folder,
  Printer,
  Edit2,
  Trash2,
  AlertTriangle,
  Inbox
} from 'lucide-react';
import { Contract } from '../../../types/contract.types';
import { AuthModel } from '../../../models/auth.model';
import { resolveUserRole } from '../auth/ProtectedRoute';

interface ContractTableProps {
  contracts: Contract[];
  isSpaciousView: boolean;
  onToggleSpacious: () => void;
  onView: (contract: Contract) => void;
  onEdit: (contract: Contract) => void;
  onDelete: (id: number) => void;
}

export const ContractTable: React.FC<ContractTableProps> = ({
  contracts,
  isSpaciousView,
  onToggleSpacious,
  onView,
  onEdit,
  onDelete
}) => {
  const isAdmin = resolveUserRole(AuthModel.getCurrentUser()) === 'Admin';
  // Format ngày DD/MM/YYYY
  const formatDate = (dateStr?: string | null): string => {
    if (!dateStr) return 'Không thời hạn';
    try {
      const parts = dateStr.substring(0, 10).split('-');
      if (parts.length === 3) {
        return `${parts[2]}/${parts[1]}/${parts[0]}`;
      }
      return dateStr;
    } catch {
      return dateStr;
    }
  };

  // Tính số ngày còn lại (end_date trừ ngày hiện tại)
  const calculateRemainingDays = (endDateStr?: string | null): { days: number | null; text: string; isNegative: boolean } => {
    if (!endDateStr) {
      return { days: null, text: 'Vô thời hạn', isNegative: false };
    }
    try {
      const target = new Date(endDateStr);
      const now = new Date();
      // Bỏ giờ phút giây để tính chuẩn theo ngày
      target.setHours(0, 0, 0, 0);
      now.setHours(0, 0, 0, 0);
      const diffTime = target.getTime() - now.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      return {
        days: diffDays,
        text: `${diffDays}`,
        isNegative: diffDays < 0
      };
    } catch {
      return { days: null, text: '-', isNegative: false };
    }
  };

  // Format tiền tệ VNĐ (ví dụ: $ 12.312.312)
  const formatSalary = (val?: number | null): string => {
    if (val === null || val === undefined || isNaN(val) || val === 0) {
      return '-';
    }
    // Dùng dấu chấm ngăn cách hàng nghìn như trong ảnh mẫu
    const formatted = Math.round(val).toLocaleString('de-DE');
    return `$ ${formatted}`;
  };

  // Badge màu trạng thái chuẩn theo Ảnh 1
  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'Có hiệu lực':
        return (
          <span className="inline-block px-3 py-1 rounded-full text-[11px] font-semibold bg-[#16a34a] text-white shadow-2xs">
            Có hiệu lực
          </span>
        );
      case 'Hết hạn':
        return (
          <span className="inline-block px-3 py-1 rounded-full text-[11px] font-semibold bg-[#ea580c] text-white shadow-2xs">
            Hết hạn
          </span>
        );
      case 'Chờ phê duyệt':
        return (
          <span className="inline-block px-3 py-1 rounded-full text-[11px] font-semibold bg-[#0284c7] text-white shadow-2xs">
            Chờ phê duyệt
          </span>
        );
      case 'Đã chấm dứt':
        return (
          <span className="inline-block px-3 py-1 rounded-full text-[11px] font-semibold bg-[#dc2626] text-white shadow-2xs">
            Đã chấm dứt
          </span>
        );
      case 'Gia hạn':
        return (
          <span className="inline-block px-3 py-1 rounded-full text-[11px] font-semibold bg-[#9333ea] text-white shadow-2xs">
            Gia hạn
          </span>
        );
      case 'Đã hoàn thành':
        return (
          <span className="inline-block px-3 py-1 rounded-full text-[11px] font-semibold bg-[#059669] text-white shadow-2xs">
            Đã hoàn thành
          </span>
        );
      default:
        return (
          <span className="inline-block px-3 py-1 rounded-full text-[11px] font-semibold bg-[#64748b] text-white shadow-2xs">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden space-y-3">
      {/* Table Header Controls */}
      <div className="p-4 flex flex-wrap items-center justify-between gap-3 border-b border-gray-100">
        <div className="flex items-center space-x-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
            <FileText className="w-4 h-4 stroke-[2.2]" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-gray-800">Danh sách hợp đồng</h3>
            <p className="text-[11px] text-gray-400">Tổng: {contracts.length} hợp đồng</p>
          </div>
        </div>

        {/* Toggle switch "Hiển thị thoáng" */}
        <div className="flex items-center space-x-2">
          <span className="text-xs text-gray-500 font-medium select-none">Hiển thị thoáng</span>
          <button
            type="button"
            onClick={onToggleSpacious}
            className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${
              isSpaciousView ? 'bg-indigo-600' : 'bg-gray-300'
            }`}
          >
            <div
              className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                isSpaciousView ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Main Table */}
      {contracts.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-gray-400 space-y-2">
          <Inbox className="w-12 h-12 text-gray-300 stroke-1" />
          <p className="text-sm">Không tìm thấy hợp đồng nào phù hợp với bộ lọc</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            {/* Thead màu tím/indigo đặc trưng như Ảnh 1 */}
            <thead>
              <tr className="bg-gradient-to-r from-[#4f46e5] via-[#5b50e6] to-[#6366f1] text-white text-[11px] font-bold uppercase tracking-wider select-none">
                <th className="py-3 px-4">Nhân viên</th>
                <th className="py-3 px-4">Phòng ban</th>
                <th className="py-3 px-4">Loại hợp đồng</th>
                <th className="py-3 px-4">Thời hạn</th>
                <th className="py-3 px-4">Ngày bắt đầu</th>
                <th className="py-3 px-4">Ngày kết thúc</th>
                <th className="py-3 px-4">Trạng thái</th>
                <th className="py-3 px-4 text-center">Còn lại (ngày)</th>
                <th className="py-3 px-4">Lương (VNĐ)</th>
                <th className="py-3 px-4 text-center">Hành động</th>
              </tr>
            </thead>

            {/* Tbody với padding tùy chỉnh theo switch "Hiển thị thoáng" */}
            <tbody className="divide-y divide-gray-100 text-xs">
              {contracts.map((c, idx) => {
                const remaining = calculateRemainingDays(c.endDate);
                const pyClass = isSpaciousView ? 'py-4' : 'py-2.5';

                return (
                  <tr
                    key={c.id || idx}
                    className="hover:bg-slate-50/80 transition-colors group"
                  >
                    {/* 1. Nhân viên */}
                    <td className={`${pyClass} px-4`}>
                      <div className="flex items-center space-x-2.5">
                        <div className="w-6 h-6 rounded-md bg-blue-50 text-blue-500 flex items-center justify-center shrink-0">
                          <Users className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <p className="font-bold text-gray-900 group-hover:text-indigo-600 transition-colors">
                            {c.employeeName || 'Nhân viên'}
                          </p>
                          <p className="text-[10px] text-gray-400 font-mono">
                            ID: {c.employeeCode || `EMP-${c.employeeId}`}
                          </p>
                        </div>
                      </div>
                    </td>

                    {/* 2. Phòng ban */}
                    <td className={`${pyClass} px-4`}>
                      <div className="flex items-center space-x-1.5 text-gray-700">
                        <Folder className="w-3.5 h-3.5 text-purple-500 shrink-0" />
                        <span className="font-medium">{c.departmentName || 'Developer'}</span>
                      </div>
                    </td>

                    {/* 3. Loại hợp đồng */}
                    <td className={`${pyClass} px-4`}>
                      <span className="text-sky-600 font-semibold cursor-pointer hover:underline">
                        {c.contractType}
                      </span>
                    </td>

                    {/* 3.1. Cột mới: Thời hạn (2 tags) */}
                    <td className={`${pyClass} px-4`}>
                      {c.termType === 'Không xác định thời hạn' || !c.endDate ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Không xác định thời hạn
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          Xác định thời hạn
                        </span>
                      )}
                    </td>

                    {/* 4. Ngày bắt đầu */}
                    <td className={`${pyClass} px-4 font-mono text-gray-600 text-[11px]`}>
                      {formatDate(c.startDate)}
                    </td>

                    {/* 5. Ngày kết thúc */}
                    <td className={`${pyClass} px-4 font-mono text-gray-600 text-[11px]`}>
                      {formatDate(c.endDate)}
                    </td>

                    {/* 6. Trạng thái */}
                    <td className={`${pyClass} px-4`}>
                      {renderStatusBadge(c.status)}
                    </td>

                    {/* 7. Còn lại (ngày) - Đỏ kèm icon tam giác cảnh báo nếu số âm (Ảnh 1) */}
                    <td className={`${pyClass} px-4 text-center`}>
                      {remaining.days === null ? (
                        <span className="text-gray-400 italic text-[11px]">Vô thời hạn</span>
                      ) : remaining.isNegative ? (
                        <div className="inline-flex items-center space-x-1 text-rose-600 font-bold font-mono">
                          <AlertTriangle className="w-3 h-3 fill-rose-600 text-rose-600 shrink-0" />
                          <span>{remaining.text}</span>
                        </div>
                      ) : (
                        <span
                          className={`font-mono font-semibold ${
                            remaining.days <= 30 ? 'text-amber-600 font-bold' : 'text-emerald-700'
                          }`}
                        >
                          {remaining.days} ngày
                        </span>
                      )}
                    </td>

                    {/* 8. Lương (VNĐ) - Màu xanh ngọc định dạng tiền tệ như Ảnh 1 */}
                    <td className={`${pyClass} px-4 font-mono font-bold text-emerald-600`}>
                      {formatSalary(c.salary)}
                    </td>

                    {/* 9. Hành động (Xem / In, Sửa, Xóa) */}
                    <td className={`${pyClass} px-4 text-center`}>
                      <div className="flex items-center justify-center space-x-2.5">
                        {/* Xem chi tiết / In */}
                        <button
                          onClick={() => onView(c)}
                          className="p-1 text-sky-600 hover:text-sky-800 hover:bg-sky-50 rounded transition-colors"
                          title="Xem chi tiết & In hợp đồng"
                        >
                          <Printer className="w-3.5 h-3.5 stroke-[2.2]" />
                        </button>

                        {/* Sửa hợp đồng */}
                        <button
                          onClick={() => onEdit(c)}
                          className="p-1 text-amber-500 hover:text-amber-700 hover:bg-amber-50 rounded transition-colors"
                          title="Chỉnh sửa hợp đồng"
                        >
                          <Edit2 className="w-3.5 h-3.5 stroke-[2.2]" />
                        </button>

                        {/* Xóa hợp đồng (chỉ Admin) */}
                        {isAdmin && (
                          <button
                            onClick={() => onDelete(c.id)}
                            className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded transition-colors"
                            title="Xóa hợp đồng"
                          >
                            <Trash2 className="w-3.5 h-3.5 stroke-[2.2]" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

