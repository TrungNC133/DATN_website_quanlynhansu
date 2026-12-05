import React, { useState, useEffect } from 'react';
import { X, FileText, User, Calendar, DollarSign, Building2, Check, AlertCircle, Clock } from 'lucide-react';
import { Contract, ContractType, ContractTermType, ContractStatus } from '../../../types/contract.types';
import { MOCK_EMPLOYEES } from '../../../models/employee.model';

const CONTRACT_TYPES: ContractType[] = [
  'Thử việc',
  'Chính thức',
  'Thời vụ',
  'Cộng tác viên',
  'Học việc',
  'Bán thời gian',
  'Khoán việc',
  'Thực tập'
];

const CONTRACT_STATUSES: ContractStatus[] = [
  'Nháp',
  'Chờ phê duyệt',
  'Có hiệu lực',
  'Hết hạn',
  'Đã chấm dứt',
  'Đã hoàn thành',
  'Gia hạn',
  'Tạm hoãn'
];

const DEPARTMENTS = [
  'Developer',
  'Design',
  'Marketing',
  'Kế toán',
  'HR',
  'Quản Lý Bộ phận',
  'CEO',
  'KOC/KOL',
  'Tổng Giám đốc',
  'Kỹ thuật',
  'Kinh doanh',
  'Nhân sự',
  'Sale'
];

interface ContractModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  contract: Contract | null;
  onClose: () => void;
  onSave: (data: Partial<Contract>) => Promise<void>;
}

export const ContractModal: React.FC<ContractModalProps> = ({
  isOpen,
  mode,
  contract,
  onClose,
  onSave
}) => {
  const [employeeId, setEmployeeId] = useState<number>(1);
  const [department, setDepartment] = useState<string>('Developer');
  const [contractType, setContractType] = useState<ContractType>('Chính thức');
  const [termType, setTermType] = useState<ContractTermType>('Xác định thời hạn');
  const [startDate, setStartDate] = useState<string>('2026-09-01');
  const [endDate, setEndDate] = useState<string>('2027-09-01');
  const [isIndefinite, setIsIndefinite] = useState<boolean>(false);
  const [status, setStatus] = useState<ContractStatus>('Có hiệu lực');
  const [salary, setSalary] = useState<number>(10000000);
  const [note, setNote] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (contract && mode === 'edit') {
      setEmployeeId(contract.employeeId);
      setDepartment(contract.departmentName || 'Developer');
      setContractType(contract.contractType);
      setStartDate(contract.startDate ? contract.startDate.substring(0, 10) : '2026-09-01');
      if (contract.endDate) {
        setEndDate(contract.endDate.substring(0, 10));
        setIsIndefinite(false);
        setTermType('Xác định thời hạn');
      } else {
        setEndDate('');
        setIsIndefinite(true);
        setTermType('Không xác định thời hạn');
      }
      setStatus(contract.status);
      setSalary(contract.salary || 0);
      setNote(contract.note || '');
    } else {
      // Mặc định tạo mới: Tháng 9 năm nay (2026-09-01) và kết thúc năm sau (2027-09-01)
      setEmployeeId(Number(MOCK_EMPLOYEES[0]?.id) || 1);
      setDepartment(MOCK_EMPLOYEES[0]?.department || 'Developer');
      setContractType('Chính thức');
      setTermType('Xác định thời hạn');
      setStartDate('2026-09-01');
      setEndDate('2027-09-01');
      setIsIndefinite(false);
      setStatus('Có hiệu lực');
      setSalary(10000000);
      setNote('');
    }
    setError(null);
  }, [contract, mode, isOpen]);

  if (!isOpen) return null;

  const handleEmployeeChange = (id: number) => {
    setEmployeeId(id);
    const emp = MOCK_EMPLOYEES.find((e) => e.id === id);
    if (emp) {
      setDepartment(emp.department);
      if (emp.salary) setSalary(Number(emp.salary));
    }
  };

  const handleTermTypeChange = (val: ContractTermType) => {
    setTermType(val);
    if (val === 'Không xác định thời hạn') {
      setIsIndefinite(true);
      setEndDate('');
    } else {
      setIsIndefinite(false);
      const d = new Date(startDate || '2026-09-01');
      d.setFullYear(d.getFullYear() + 1);
      setEndDate(d.toISOString().substring(0, 10));
    }
  };

  const handleIndefiniteChange = (checked: boolean) => {
    setIsIndefinite(checked);
    if (checked) {
      setTermType('Không xác định thời hạn');
      setEndDate('');
    } else {
      setTermType('Xác định thời hạn');
      const d = new Date(startDate || '2026-09-01');
      d.setFullYear(d.getFullYear() + 1);
      setEndDate(d.toISOString().substring(0, 10));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startDate) {
      setError('Vui lòng chọn ngày bắt đầu hợp đồng');
      return;
    }
    if (!isIndefinite && !endDate) {
      setError('Vui lòng chọn ngày kết thúc hoặc tích "Không xác định thời hạn"');
      return;
    }
    if (!isIndefinite && endDate && new Date(endDate) < new Date(startDate)) {
      setError('Ngày kết thúc phải sau hoặc bằng ngày bắt đầu');
      return;
    }

    const emp = MOCK_EMPLOYEES.find((e) => e.id === Number(employeeId));

    setSubmitting(true);
    setError(null);
    try {
      await onSave({
        employeeId: Number(employeeId),
        employeeName: emp?.fullName || 'Nhân viên',
        employeeCode: emp?.employeeCode || `EMP${employeeId}`,
        departmentName: department,
        contractType,
        termType: isIndefinite ? 'Không xác định thời hạn' : 'Xác định thời hạn',
        startDate,
        endDate: isIndefinite ? null : endDate,
        status,
        salary: Number(salary),
        note
      });
    } catch (err: any) {
      setError(err?.message || 'Có lỗi xảy ra khi lưu hợp đồng');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full overflow-hidden border border-slate-100 transform transition-all animate-fadeIn">
        {/* Header */}
        <div className="px-6 py-5 bg-gradient-to-r from-[#4338ca] to-[#6366f1] text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-white/10 rounded-xl backdrop-blur-md">
              <FileText className="w-6 h-6 text-white" />
            </div>
            <div>
              <h3 className="text-xl font-bold">
                {mode === 'create' ? 'Tạo Hợp Đồng Lao Động' : 'Cập Nhật Hợp Đồng'}
              </h3>
              <p className="text-xs text-indigo-100 mt-0.5">
                {mode === 'create'
                  ? 'Nhập đầy đủ thông tin để tạo hợp đồng mới'
                  : `Mã HĐ: ${contract?.contractCode || 'HĐ-HRM'}`}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-white/20 rounded-full transition-colors text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="flex items-center gap-2 p-3 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-sm">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Nhân viên & Phòng ban */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-indigo-600" />
                Nhân viên <span className="text-rose-500">*</span>
              </label>
              <select
                value={employeeId}
                onChange={(e) => handleEmployeeChange(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800"
              >
                {MOCK_EMPLOYEES.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName} ({emp.employeeCode || `ID: ${emp.id}`}) - {emp.department}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                Phòng ban <span className="text-rose-500">*</span>
              </label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800"
              >
                {DEPARTMENTS.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Loại hợp đồng & Thời hạn */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-indigo-600" />
                Loại hợp đồng <span className="text-rose-500">*</span>
              </label>
              <select
                value={contractType}
                onChange={(e) => setContractType(e.target.value as ContractType)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800 font-medium"
              >
                {CONTRACT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-indigo-600" />
                Thời hạn hợp đồng <span className="text-rose-500">*</span>
              </label>
              <select
                value={termType}
                onChange={(e) => handleTermTypeChange(e.target.value as ContractTermType)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800 font-medium"
              >
                <option value="Xác định thời hạn">Xác định thời hạn</option>
                <option value="Không xác định thời hạn">Không xác định thời hạn</option>
              </select>
            </div>
          </div>

          {/* Thời hạn (Bắt đầu - Kết thúc) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                Ngày bắt đầu <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                  Ngày kết thúc
                </span>
                <label className="flex items-center gap-1 cursor-pointer font-normal text-xs text-indigo-600">
                  <input
                    type="checkbox"
                    checked={isIndefinite}
                    onChange={(e) => handleIndefiniteChange(e.target.checked)}
                    className="w-3.5 h-3.5 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500"
                  />
                  <span>Không xác định thời hạn</span>
                </label>
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                disabled={isIndefinite}
                className={`w-full px-3.5 py-2.5 rounded-xl text-sm border focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800 ${
                  isIndefinite
                    ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                    : 'bg-slate-50 border-slate-200'
                }`}
              />
            </div>
          </div>

          {/* Trạng thái & Lương */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-indigo-600" />
                Trạng thái <span className="text-rose-500">*</span>
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ContractStatus)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800"
              >
                {CONTRACT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <DollarSign className="w-3.5 h-3.5 text-indigo-600" />
                Mức lương thỏa thuận (VNĐ)
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-medium text-sm">
                  ₫
                </span>
                <input
                  type="number"
                  min="0"
                  step="500000"
                  value={salary}
                  onChange={(e) => setSalary(Number(e.target.value))}
                  placeholder="10000000"
                  className="w-full pl-8 pr-24 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800 font-semibold"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-500 font-medium">
                  {salary ? (salary / 1000000).toFixed(1) + ' tr' : '0'}
                </span>
              </div>
            </div>
          </div>

          {/* Ghi chú */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Ghi chú hợp đồng
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ghi chú điều khoản, nhiệm vụ chính hoặc phụ cấp..."
              className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-5 py-2.5 text-sm font-medium text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800 rounded-xl shadow-md shadow-indigo-200 transition-all active:scale-[0.98] disabled:opacity-50"
            >
              {submitting ? 'Đang lưu...' : mode === 'create' ? 'Tạo hợp đồng' : 'Lưu thay đổi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
