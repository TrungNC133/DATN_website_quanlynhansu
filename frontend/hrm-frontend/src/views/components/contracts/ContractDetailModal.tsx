import React from 'react';
import { X, Printer, FileText, User, Building2, Calendar, DollarSign, Clock, AlertTriangle, ShieldCheck } from 'lucide-react';
import { Contract } from '../../../types/contract.types';

interface ContractDetailModalProps {
  isOpen: boolean;
  contract: Contract | null;
  onClose: () => void;
}

export const ContractDetailModal: React.FC<ContractDetailModalProps> = ({
  isOpen,
  contract,
  onClose
}) => {
  if (!isOpen || !contract) return null;

  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return 'Không xác định';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      return `${day}/${month}/${year}`;
    } catch {
      return dateStr;
    }
  };

  const getRemainingDays = (endDateStr?: string | null): number | null => {
    if (!endDateStr) return null;
    const end = new Date(endDateStr);
    if (isNaN(end.getTime())) return null;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    end.setHours(0, 0, 0, 0);
    const diffTime = end.getTime() - now.getTime();
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  };

  const formatCurrency = (val?: number) => {
    if (val === undefined || val === null) return '-';
    return `$ ${val.toLocaleString('de-DE')}`;
  };

  const remainingDays = getRemainingDays(contract.endDate);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'Có hiệu lực':
        return 'bg-emerald-600 text-white';
      case 'Hết hạn':
        return 'bg-amber-600 text-white';
      case 'Chờ phê duyệt':
        return 'bg-blue-600 text-white';
      case 'Nháp':
        return 'bg-slate-500 text-white';
      case 'Đã chấm dứt':
        return 'bg-rose-600 text-white';
      default:
        return 'bg-indigo-600 text-white';
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 print:p-0 print:bg-white">
      <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full overflow-hidden border border-slate-100 transform transition-all animate-fadeIn print:shadow-none print:border-none print:max-w-full">
        {/* Modal Top Header (hidden in print) */}
        <div className="px-6 py-5 bg-gradient-to-r from-[#4338ca] to-[#6366f1] text-white flex items-center justify-between print:hidden">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-white/10 rounded-xl backdrop-blur-md">
              <FileText className="w-6 h-6 text-white" />
            </div>
            <div>
              <h3 className="text-xl font-bold">Chi Tiết Hợp Đồng Lao Động</h3>
              <p className="text-xs text-indigo-100 mt-0.5">
                Mã HĐ: <span className="font-mono font-bold text-white">{contract.contractCode}</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="px-3.5 py-1.5 bg-white/10 hover:bg-white/20 rounded-xl transition-colors text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" />
              In hợp đồng
            </button>
            <button
              onClick={onClose}
              className="p-2 hover:bg-white/20 rounded-full transition-colors text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Contract Content */}
        <div className="p-8 space-y-6">
          {/* Header Title in Contract */}
          <div className="text-center border-b border-slate-200 pb-5">
            <span className="text-xs font-semibold tracking-wider uppercase text-indigo-600 bg-indigo-50 px-3 py-1 rounded-full">
              CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
            </span>
            <p className="text-xs text-slate-500 font-medium mt-1">Độc lập - Tự do - Hạnh phúc</p>
            <h2 className="text-2xl font-black text-slate-900 mt-3 uppercase tracking-tight">
              HỢP ĐỒNG LAO ĐỘNG
            </h2>
            <p className="text-sm text-slate-500 font-mono mt-0.5">
              Số: {contract.contractCode} / HĐLĐ-HRM
            </p>
          </div>

          {/* Quick status bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-4 rounded-xl border border-slate-100">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Trạng thái:</span>
              <span className={`px-3 py-1 rounded-full text-xs font-semibold ${getStatusBadge(contract.status)}`}>
                {contract.status}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Loại hợp đồng:</span>
              <span className="px-3 py-1 rounded-lg text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">
                {contract.contractType}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Thời hạn:</span>
              <span className="px-3 py-1 rounded-lg text-xs font-bold bg-teal-50 text-teal-700 border border-teal-100">
                {contract.termType || (contract.endDate ? 'Xác định thời hạn' : 'Không xác định thời hạn')}
              </span>
            </div>
            {remainingDays !== null && (
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-medium text-slate-500">Thời hạn còn lại:</span>
                {remainingDays < 0 ? (
                  <span className="text-rose-600 font-bold text-xs flex items-center gap-1 bg-rose-50 px-2.5 py-1 rounded-lg">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Quá hạn {Math.abs(remainingDays)} ngày
                  </span>
                ) : (
                  <span className="text-emerald-700 font-bold text-xs bg-emerald-50 px-2.5 py-1 rounded-lg">
                    Còn {remainingDays} ngày
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Parties information */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Party A: Công ty */}
            <div className="bg-slate-50/70 p-4 rounded-xl border border-slate-100">
              <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-indigo-600" />
                Đại diện Người sử dụng lao động
              </h4>
              <div className="space-y-1.5 text-sm text-slate-700">
                <p className="font-semibold text-slate-900">CÔNG TY CỔ PHẦN CÔNG NGHỆ SMART HRM</p>
                <p className="text-xs text-slate-500">Địa chỉ: Tòa nhà Tech Innovation, TP. Hồ Chí Minh</p>
                <p className="text-xs text-slate-500">Mã số thuế: 0318928392</p>
                <p className="text-xs text-slate-500">Đại diện: Tổng Giám Đốc</p>
              </div>
            </div>

            {/* Party B: Người lao động */}
            <div className="bg-slate-50/70 p-4 rounded-xl border border-slate-100">
              <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                <User className="w-4 h-4 text-indigo-600" />
                Người lao động
              </h4>
              <div className="space-y-1.5 text-sm text-slate-700">
                <p className="font-bold text-slate-900 text-base">{contract.employeeName}</p>
                <p className="text-xs text-slate-500">
                  Mã nhân viên: <span className="font-mono text-slate-700 font-semibold">{contract.employeeCode || `EMP-${contract.employeeId}`}</span>
                </p>
                <p className="text-xs text-slate-500">
                  Phòng ban: <span className="font-medium text-slate-800">{contract.departmentName || 'Chưa phân bổ'}</span>
                </p>
                {contract.position && (
                  <p className="text-xs text-slate-500">
                    Vị trí: <span className="font-medium text-slate-800">{contract.position}</span>
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Contract Terms */}
          <div className="space-y-4 pt-2">
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2 border-b pb-2">
              <ShieldCheck className="w-4 h-4 text-indigo-600" />
              Điều khoản hợp đồng & Mức đãi ngộ
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                <span className="text-xs text-slate-500 flex items-center gap-1 mb-1">
                  <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                  Ngày bắt đầu
                </span>
                <p className="font-bold text-slate-800 text-sm">{formatDate(contract.startDate)}</p>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                <span className="text-xs text-slate-500 flex items-center gap-1 mb-1">
                  <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                  Ngày kết thúc
                </span>
                <p className="font-bold text-slate-800 text-sm">{formatDate(contract.endDate)}</p>
              </div>

              <div className="p-3 bg-indigo-50/50 rounded-xl border border-indigo-100">
                <span className="text-xs text-indigo-700 font-semibold flex items-center gap-1 mb-1">
                  <DollarSign className="w-3.5 h-3.5 text-indigo-600" />
                  Mức lương
                </span>
                <p className="font-black text-indigo-700 text-base">
                  {formatCurrency(contract.salary)} VNĐ
                </p>
              </div>
            </div>

            {contract.note && (
              <div className="p-3.5 bg-amber-50/50 rounded-xl border border-amber-100 text-xs text-amber-900">
                <span className="font-bold block mb-1">Ghi chú điều khoản:</span>
                <p>{contract.note}</p>
              </div>
            )}
          </div>

          {/* Signature section */}
          <div className="grid grid-cols-2 gap-8 pt-8 text-center text-sm">
            <div>
              <p className="font-bold text-slate-800 uppercase">NGƯỜI LAO ĐỘNG</p>
              <p className="text-xs text-slate-400 italic">(Ký và ghi rõ họ tên)</p>
              <div className="h-20"></div>
              <p className="font-semibold text-slate-900">{contract.employeeName}</p>
            </div>
            <div>
              <p className="font-bold text-slate-800 uppercase">ĐẠI DIỆN CÔNG TY</p>
              <p className="text-xs text-slate-400 italic">(Ký, đóng dấu)</p>
              <div className="h-20"></div>
              <p className="font-semibold text-slate-900">Ban Giám Đốc</p>
            </div>
          </div>
        </div>

        {/* Footer actions (hidden in print) */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between print:hidden">
          <span className="text-xs text-slate-500">
            Hệ thống Quản lý Nhân sự Smart HRM
          </span>
          <div className="flex items-center gap-3">
            <button
              onClick={handlePrint}
              className="px-4 py-2 text-sm font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-xl transition-colors flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" />
              In hợp đồng
            </button>
            <button
              onClick={onClose}
              className="px-5 py-2 text-sm font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded-xl transition-colors"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

