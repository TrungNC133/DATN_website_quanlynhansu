import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DollarSign,
  Plus,
  Calculator,
  Lock,
  AlertTriangle,
  CheckCircle2,
  Save,
  Settings,
  Users,
  Search,
  Wallet,
} from 'lucide-react';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { AuthModel } from '../../models/auth.model';
import { resolveUserRole } from '../components/auth/ProtectedRoute';
import { PayrollModel, formatVND } from '../../models/payroll.model';
import {
  PayrollPeriod,
  PayrollRecord,
  SalaryProfile,
} from '../../types/payroll.types';
import { SalaryProfileModal } from '../components/payroll/SalaryProfileModal';
import { MyPayslipsSection } from '../components/payroll/MyPayslipsSection';

interface PayrollPageProps {
  onNavigate?: (tab: string) => void;
}

interface RowDraftEdit {
  bonus: number;
  deduction: number;
  note: string;
  dirty: boolean;
}

export const PayrollPage: React.FC<PayrollPageProps> = ({ onNavigate }) => {
  const currentUser = AuthModel.getCurrentUser();
  const userRole = resolveUserRole(currentUser);
  const isAdmin = userRole === 'Admin';

  const [viewMode, setViewMode] = useState<'manage' | 'my-payslips'>('manage');

  // Chọn tháng / năm tạo kỳ
  const [selectedMonth, setSelectedMonth] = useState<number>(() => new Date().getMonth() + 1 || 11);
  const [selectedYear, setSelectedYear] = useState<number>(() => new Date().getFullYear() || 2026);

  // Dữ liệu kỳ lương & bảng lương
  const [periods, setPeriods] = useState<PayrollPeriod[]>([]);
  const [activePeriod, setActivePeriod] = useState<PayrollPeriod | null>(null);
  const [records, setRecords] = useState<PayrollRecord[]>([]);
  const [profilesList, setProfilesList] = useState<SalaryProfile[]>([]);
  const [rowEdits, setRowEdits] = useState<Record<number, RowDraftEdit>>({});
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Loading & Thông báo
  const [loading, setLoading] = useState<boolean>(false);
  const [actionLoading, setActionLoading] = useState<boolean>(false);
  const [savingRowId, setSavingRowId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Modal sửa hồ sơ lương & xem chi tiết tăng ca từng ngày
  const [editingProfileEmpId, setEditingProfileEmpId] = useState<number | null>(null);
  const [quickSelectEmpId, setQuickSelectEmpId] = useState<string>('');
  const [selectedOtRecord, setSelectedOtRecord] = useState<PayrollRecord | null>(null);
  const [selectedRewardRecord, setSelectedRewardRecord] = useState<PayrollRecord | null>(null);
  const [selectedKpiRecord, setSelectedKpiRecord] = useState<PayrollRecord | null>(null);

  const loadPeriodRecords = useCallback(async (periodId: number) => {
    setLoading(true);
    try {
      const res = await PayrollModel.getPeriodRecords(periodId);
      setActivePeriod(res.period);
      setRecords(res.data);
      const initialEdits: Record<number, RowDraftEdit> = {};
      res.data.forEach((r) => {
        initialEdits[r.id] = {
          bonus: r.bonus,
          deduction: r.deduction,
          note: r.note || '',
          dirty: false,
        };
      });
      setRowEdits(initialEdits);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Không thể tải bảng lương' });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadInitialData = useCallback(async () => {
    setLoading(true);
    setFeedback(null);
    try {
      const [periodList, profs] = await Promise.all([
        PayrollModel.getPeriods(),
        PayrollModel.listProfiles(),
      ]);
      setPeriods(periodList);
      setProfilesList(profs);

      const matched =
        periodList.find((p) => p.month === selectedMonth && p.year === selectedYear) ||
        periodList[0] ||
        null;
      if (matched) {
        setSelectedMonth(matched.month);
        setSelectedYear(matched.year);
        await loadPeriodRecords(matched.id);
      } else {
        setActivePeriod(null);
        setRecords([]);
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Lỗi tải dữ liệu tính lương' });
    } finally {
      setLoading(false);
    }
  }, [loadPeriodRecords, selectedMonth, selectedYear]);

  useEffect(() => {
    loadInitialData();
    // Chỉ chạy 1 lần khi vào trang
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Khi đổi tháng/năm: nếu kỳ đã tồn tại thì tự nạp bảng lương của kỳ đó
  const handleSelectMonthYear = async (month: number, year: number) => {
    setSelectedMonth(month);
    setSelectedYear(year);
    setFeedback(null);
    const found = periods.find((p) => p.month === month && p.year === year);
    if (found) {
      await loadPeriodRecords(found.id);
    } else {
      setActivePeriod(null);
      setRecords([]);
      setRowEdits({});
    }
  };

  // 1. Tạo kỳ lương
  const handleCreatePeriod = async () => {
    setActionLoading(true);
    setFeedback(null);
    try {
      const res = await PayrollModel.createPeriod(selectedMonth, selectedYear);
      const updatedPeriods = await PayrollModel.getPeriods();
      setPeriods(updatedPeriods);
      setActivePeriod(res.data);
      await loadPeriodRecords(res.data.id);
      setFeedback({ type: 'success', text: res.message });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Không thể tạo kỳ lương' });
    } finally {
      setActionLoading(false);
    }
  };

  // 2. Tính lương cho toàn bộ nhân viên trong kỳ
  const handleCalculatePayroll = async () => {
    if (!activePeriod) {
      setFeedback({ type: 'error', text: 'Vui lòng bấm "Tạo kỳ" trước khi tính lương.' });
      return;
    }
    setActionLoading(true);
    setFeedback(null);
    try {
      const res = await PayrollModel.calculatePeriod(activePeriod.id);
      const updatedPeriods = await PayrollModel.getPeriods();
      setPeriods(updatedPeriods);
      await loadPeriodRecords(activePeriod.id);
      setFeedback({ type: 'success', text: res.message });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Lỗi khi tính lương' });
    } finally {
      setActionLoading(false);
    }
  };

  // 3. Chốt lương (Chỉ Admin)
  const handleFinalizePayroll = async () => {
    if (!activePeriod) return;
    if (
      !window.confirm(
        `Bạn có chắc chắn muốn CHỐT bảng lương tháng ${String(activePeriod.month).padStart(
          2,
          '0'
        )}/${activePeriod.year}? Sau khi chốt sẽ không thể tính lại hoặc chỉnh sửa.`
      )
    ) {
      return;
    }

    setActionLoading(true);
    setFeedback(null);
    try {
      const res = await PayrollModel.finalizePeriod(activePeriod.id);
      const updatedPeriods = await PayrollModel.getPeriods();
      setPeriods(updatedPeriods);
      await loadPeriodRecords(activePeriod.id);
      setFeedback({ type: 'success', text: res.message });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Không thể chốt kỳ lương' });
    } finally {
      setActionLoading(false);
    }
  };

  // Cập nhật state ô nhập Thưởng / Khấu trừ / Ghi chú trên dòng
  const handleRowFieldChange = (
    recordId: number,
    field: 'bonus' | 'deduction' | 'note',
    value: string | number
  ) => {
    setRowEdits((prev) => {
      const current = prev[recordId] || { bonus: 0, deduction: 0, note: '', dirty: false };
      return {
        ...prev,
        [recordId]: {
          ...current,
          [field]:
            field === 'note'
              ? String(value)
              : Math.max(0, Math.round(Number(value) || 0)),
          dirty: true,
        },
      };
    });
  };

  // Lưu chỉnh sửa thưởng / khấu trừ / ghi chú cho 1 dòng
  const handleSaveRow = async (rec: PayrollRecord) => {
    const edit = rowEdits[rec.id];
    if (!edit) return;
    setSavingRowId(rec.id);
    setFeedback(null);
    try {
      const res = await PayrollModel.updateRecord(rec.id, {
        bonus: edit.bonus,
        deduction: edit.deduction,
        note: edit.note,
      });
      setRecords((prev) => prev.map((r) => (r.id === rec.id ? res.data : r)));
      setRowEdits((prev) => ({
        ...prev,
        [rec.id]: {
          bonus: res.data.bonus,
          deduction: res.data.deduction,
          note: res.data.note || '',
          dirty: false,
        },
      }));
      const updatedPeriods = await PayrollModel.getPeriods();
      setPeriods(updatedPeriods);
      setFeedback({ type: 'success', text: `[${rec.full_name}] ${res.message}` });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Lưu dòng lương thất bại' });
    } finally {
      setSavingRowId(null);
    }
  };

  const filteredRecords = useMemo(() => {
    const kw = searchTerm.trim().toLowerCase();
    if (!kw) return records;
    return records.filter(
      (r) =>
        r.full_name.toLowerCase().includes(kw) ||
        r.department.toLowerCase().includes(kw) ||
        r.employee_code.toLowerCase().includes(kw)
    );
  }, [records, searchTerm]);

  const totals = useMemo(() => {
    return filteredRecords.reduce(
      (acc, r) => {
        acc.gross += r.gross;
        acc.insurance += r.insurance;
        acc.tax += r.tax;
        acc.net += r.net_pay;
        if (r.warnings && r.warnings.length > 0) acc.warnCount += 1;
        return acc;
      },
      { gross: 0, insurance: 0, tax: 0, net: 0, warnCount: 0 }
    );
  }, [filteredRecords]);

  const isFinalized = activePeriod?.status === 'Đã chốt';

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col font-sans text-slate-800">
      <Header />

      <div className="flex flex-1">
        <Sidebar activeTab="payroll" onNavigate={onNavigate} />

        <main className="flex-1 p-6 space-y-5 max-w-[calc(100vw-15rem)] overflow-x-hidden">
          {/* Thanh chuyển chế độ Quản lý Bảng lương & Lương của tôi */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
              <button
                type="button"
                onClick={() => setViewMode('manage')}
                className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  viewMode === 'manage'
                    ? 'bg-[#0284c7] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#0284c7]'
                }`}
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>Bảng lương toàn công ty</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('my-payslips')}
                className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  viewMode === 'my-payslips'
                    ? 'bg-[#0284c7] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#0284c7]'
                }`}
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>Lương của tôi</span>
              </button>
            </div>

            {/* Sửa nhanh hồ sơ lương nhân viên bất kỳ */}
            {viewMode === 'manage' && (
              <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-xl border border-slate-200 shadow-2xs text-xs">
                <Settings className="w-3.5 h-3.5 text-sky-600" />
                <select
                  value={quickSelectEmpId}
                  onChange={(e) => setQuickSelectEmpId(e.target.value)}
                  className="bg-transparent font-semibold text-slate-700 focus:outline-none cursor-pointer"
                >
                  <option value="">-- Chọn nhân viên sửa hồ sơ lương --</option>
                  {profilesList.map((p) => (
                    <option key={p.employee_id} value={p.employee_id}>
                      {p.full_name} ({p.department}) — {formatVND(p.base_salary)} ₫
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!quickSelectEmpId}
                  onClick={() => setEditingProfileEmpId(Number(quickSelectEmpId))}
                  className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white font-bold cursor-pointer"
                >
                  Hồ sơ lương
                </button>
              </div>
            )}
          </div>

          {viewMode === 'my-payslips' ? (
            <MyPayslipsSection />
          ) : (
            <>
              {/* Thẻ tổng cộng ở trên */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-gradient-to-r from-[#0284c7] to-[#0369a1] rounded-xl p-4 text-white shadow-sm flex items-center justify-between">
                  <div>
                    <p className="text-xs text-sky-100 font-medium">Tổng thực nhận (Net Pay)</p>
                    <p className="text-xl font-extrabold font-mono mt-1">
                      {formatVND(totals.net)} ₫
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                    <DollarSign className="w-5 h-5 text-white" />
                  </div>
                </div>

                <div className="bg-gradient-to-r from-emerald-600 to-teal-600 rounded-xl p-4 text-white shadow-sm flex items-center justify-between">
                  <div>
                    <p className="text-xs text-emerald-100 font-medium">Tổng thu nhập Gross</p>
                    <p className="text-xl font-extrabold font-mono mt-1">
                      {formatVND(totals.gross)} ₫
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                    <Wallet className="w-5 h-5 text-white" />
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex items-center justify-between">
                  <div>
                    <p className="text-xs text-slate-500 font-medium">Nhân sự trong kỳ</p>
                    <p className="text-xl font-extrabold text-slate-900 mt-1">
                      {filteredRecords.length} người
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Cảnh báo: {totals.warnCount} dòng
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-full bg-sky-50 text-sky-600 flex items-center justify-center">
                    <Users className="w-5 h-5" />
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex items-center justify-between">
                  <div>
                    <p className="text-xs text-slate-500 font-medium">Trạng thái kỳ lương</p>
                    <div className="mt-1.5">
                      {!activePeriod ? (
                        <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-600">
                          Chưa tạo kỳ {String(selectedMonth).padStart(2, '0')}/{selectedYear}
                        </span>
                      ) : isFinalized ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                          <Lock className="w-3 h-3" />
                          Đã chốt ({String(activePeriod.month).padStart(2, '0')}/{activePeriod.year})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
                          Nháp ({String(activePeriod.month).padStart(2, '0')}/{activePeriod.year})
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Thanh điều khiển Kỳ lương & Hành động */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-700">Tháng:</span>
                    <select
                      value={selectedMonth}
                      onChange={(e) => handleSelectMonthYear(Number(e.target.value), selectedYear)}
                      className="px-3 py-2 border border-slate-300 rounded-lg font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer"
                    >
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                        <option key={m} value={m}>
                          Tháng {String(m).padStart(2, '0')}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-700">Năm:</span>
                    <select
                      value={selectedYear}
                      onChange={(e) => handleSelectMonthYear(selectedMonth, Number(e.target.value))}
                      className="px-3 py-2 border border-slate-300 rounded-lg font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer"
                    >
                      {[2025, 2026, 2027].map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>

                  {periods.length > 0 && (
                    <div className="flex items-center gap-1.5 pl-2 border-l border-slate-200">
                      <span className="text-slate-500">Kỳ đã có:</span>
                      <div className="flex flex-wrap gap-1">
                        {periods.slice(0, 5).map((p) => {
                          const active = activePeriod?.id === p.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => handleSelectMonthYear(p.month, p.year)}
                              className={`px-2.5 py-1 rounded-md font-bold text-[11px] border cursor-pointer transition-colors ${
                                active
                                  ? 'bg-sky-600 text-white border-sky-600'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-sky-50'
                              }`}
                            >
                              {String(p.month).padStart(2, '0')}/{p.year} ({p.status})
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Nút Tạo kỳ */}
                  <button
                    type="button"
                    disabled={actionLoading || Boolean(activePeriod)}
                    onClick={handleCreatePeriod}
                    className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 disabled:opacity-40 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tạo kỳ</span>
                  </button>

                  {/* Nút Tính lương */}
                  <button
                    type="button"
                    disabled={actionLoading || !activePeriod || isFinalized}
                    onClick={handleCalculatePayroll}
                    className="px-4 py-2 rounded-lg bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-40 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Calculator className="w-3.5 h-3.5" />
                    <span>{actionLoading ? 'Đang xử lý...' : 'Tính lương'}</span>
                  </button>

                  {/* Nút Chốt lương (chỉ Admin) */}
                  {isAdmin && (
                    <button
                      type="button"
                      disabled={
                        actionLoading || !activePeriod || isFinalized || records.length === 0
                      }
                      onClick={handleFinalizePayroll}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Chốt lương</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Cảnh báo kỳ lương (VD: Còn X đơn tăng ca chưa duyệt) */}
              {activePeriod?.warnings && activePeriod.warnings.length > 0 && (
                <div className="px-4 py-3 rounded-xl border bg-amber-50 border-amber-300 text-amber-900 text-xs font-bold flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>{activePeriod.warnings.join(' • ')}</span>
                  </div>
                  {onNavigate && (
                    <div className="flex items-center gap-2">
                      {(activePeriod.pending_overtime_count || 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => onNavigate('overtime')}
                          className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Mở Duyệt tăng ca
                        </button>
                      )}
                      {(activePeriod.pending_rewards_count || 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => onNavigate('rewards')}
                          className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Mở Khen thưởng & Kỷ luật
                        </button>
                      )}
                      {(activePeriod.unfinalized_performance_count || 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => onNavigate('performance')}
                          className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Mở Đánh giá hiệu suất
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Thông báo */}
              {feedback && (
                <div
                  className={`px-4 py-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                    feedback.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}
                >
                  {feedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}

              {/* Bảng lương */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-800">
                    Bảng lương chi tiết{' '}
                    {activePeriod
                      ? `— Tháng ${String(activePeriod.month).padStart(2, '0')}/${
                          activePeriod.year
                        }`
                      : ''}
                  </div>
                  <div className="flex items-center border border-slate-300 rounded-lg px-2.5 py-1.5 w-64">
                    <Search className="w-3.5 h-3.5 text-slate-400 mr-2" />
                    <input
                      type="text"
                      placeholder="Tìm tên, mã NV, phòng ban..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="w-full text-xs focus:outline-none"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#f0f9ff] text-sky-950 border-b border-slate-200 font-bold whitespace-nowrap">
                        <th className="py-3 px-3">Nhân viên</th>
                        <th className="py-3 px-3">Phòng ban</th>
                        <th className="py-3 px-2.5 text-center">Công TT/Chuẩn</th>
                        <th className="py-3 px-3 text-right">Lương cơ bản</th>
                        <th className="py-3 px-3 text-right">Lương theo công</th>
                        <th className="py-3 px-3 text-right">Phụ cấp</th>
                        <th className="py-3 px-2.5 text-center">Giờ tăng ca</th>
                        <th className="py-3 px-3 text-right">Tiền tăng ca</th>
                        <th className="py-3 px-3 text-right">Thưởng (khen thưởng)</th>
                        <th className="py-3 px-3 text-right">Thưởng KPI</th>
                        <th className="py-3 px-3 text-right">Thưởng (nhập tay)</th>
                        <th className="py-3 px-3 text-right">Khấu trừ</th>
                        <th className="py-3 px-3 text-right">Bảo hiểm</th>
                        <th className="py-3 px-3 text-right">Thuế TNCN</th>
                        <th className="py-3 px-3 text-right">Thực nhận</th>
                        <th className="py-3 px-3">Cảnh báo / Ghi chú</th>
                        <th className="py-3 px-3 text-center">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {loading ? (
                        <tr>
                          <td colSpan={17} className="py-12 text-center text-slate-400">
                            Đang tải dữ liệu bảng lương...
                          </td>
                        </tr>
                      ) : !activePeriod ? (
                        <tr>
                          <td colSpan={17} className="py-12 text-center text-slate-500">
                            Chưa có kỳ lương cho tháng {String(selectedMonth).padStart(2, '0')}/
                            {selectedYear}. Hãy bấm <strong>&quot;Tạo kỳ&quot;</strong> để bắt đầu.
                          </td>
                        </tr>
                      ) : filteredRecords.length === 0 ? (
                        <tr>
                          <td colSpan={17} className="py-12 text-center text-slate-500">
                            Kỳ lương chưa có dữ liệu chi tiết. Bấm{' '}
                            <strong>&quot;Tính lương&quot;</strong> để tổng hợp công và tính lương cho toàn bộ nhân viên.
                          </td>
                        </tr>
                      ) : (
                        filteredRecords.map((rec) => {
                          const edit = rowEdits[rec.id] || {
                            bonus: rec.bonus,
                            deduction: rec.deduction,
                            note: rec.note || '',
                            dirty: false,
                          };

                          return (
                            <tr key={rec.id} className="hover:bg-sky-50/40 transition-colors">
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <div className="font-bold text-slate-900">{rec.full_name}</div>
                                <div className="text-[10px] text-slate-400 font-mono">
                                  {rec.employee_code}
                                </div>
                              </td>

                              <td className="py-2.5 px-3 whitespace-nowrap">{rec.department}</td>

                              <td className="py-2.5 px-2.5 text-center font-bold whitespace-nowrap">
                                <span
                                  className={`px-2 py-0.5 rounded ${
                                    rec.work_days === 0
                                      ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                      : 'bg-slate-100 text-slate-800'
                                  }`}
                                >
                                  {rec.work_days}/{rec.standard_days}
                                </span>
                              </td>

                              <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                                {formatVND(rec.base_salary)}
                              </td>

                              <td className="py-2.5 px-3 text-right font-mono font-semibold whitespace-nowrap">
                                {formatVND(rec.base_pay)}
                              </td>

                              <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                                {formatVND(rec.allowance)}
                              </td>

                              <td className="py-2.5 px-2.5 text-center font-mono whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => setSelectedOtRecord(rec)}
                                  className={`px-2 py-0.5 rounded font-bold cursor-pointer transition-colors ${
                                    (rec.ot_detail?.length || 0) > 0
                                      ? 'bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100'
                                      : 'text-slate-400 hover:bg-slate-100'
                                  }`}
                                  title="Bấm để xem chi tiết tăng ca từng ngày"
                                >
                                  {rec.ot_hours || 0}h
                                </button>
                              </td>

                              <td className="py-2.5 px-3 text-right font-mono font-semibold text-sky-700 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => setSelectedOtRecord(rec)}
                                  className="hover:underline cursor-pointer"
                                  title="Xem chi tiết tăng ca từng ngày"
                                >
                                  {formatVND(rec.ot_pay || 0)}
                                </button>
                              </td>

                              <td className="py-2.5 px-3 text-right font-mono font-semibold text-emerald-700 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => setSelectedRewardRecord(rec)}
                                  className="hover:underline cursor-pointer"
                                  title="Xem chi tiết từng khoản khen thưởng"
                                >
                                  {formatVND((rec.reward_pay || 0) + (rec.reward_pay_nontaxable || 0))}
                                </button>
                              </td>

                              <td className="py-2.5 px-3 text-right font-mono font-semibold text-indigo-700 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => setSelectedKpiRecord(rec)}
                                  className="hover:underline cursor-pointer"
                                  title="Xem chi tiết Thưởng KPI theo xếp loại"
                                >
                                  {formatVND(rec.kpi_pay || 0)}
                                </button>
                              </td>

                              {/* Ô nhập Thưởng ngay trên dòng */}
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                {isFinalized ? (
                                  <span className="font-mono text-emerald-700 font-semibold">
                                    {formatVND(rec.bonus)}
                                  </span>
                                ) : (
                                  <input
                                    type="number"
                                    min={0}
                                    step={1000}
                                    value={edit.bonus}
                                    onChange={(e) =>
                                      handleRowFieldChange(rec.id, 'bonus', e.target.value)
                                    }
                                    className="w-24 px-2 py-1 text-right font-mono border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-sky-500"
                                  />
                                )}
                              </td>

                              {/* Ô nhập Khấu trừ ngay trên dòng */}
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                {isFinalized ? (
                                  <span className="font-mono text-rose-600 font-semibold">
                                    {formatVND(rec.deduction)}
                                  </span>
                                ) : (
                                  <input
                                    type="number"
                                    min={0}
                                    step={1000}
                                    value={edit.deduction}
                                    onChange={(e) =>
                                      handleRowFieldChange(rec.id, 'deduction', e.target.value)
                                    }
                                    className="w-24 px-2 py-1 text-right font-mono border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-sky-500"
                                  />
                                )}
                              </td>

                              <td className="py-2.5 px-3 text-right font-mono text-amber-700 whitespace-nowrap">
                                {formatVND(rec.insurance)}
                              </td>

                              <td className="py-2.5 px-3 text-right font-mono text-rose-700 whitespace-nowrap">
                                {formatVND(rec.tax)}
                              </td>

                              <td className="py-2.5 px-3 text-right font-mono font-extrabold text-emerald-700 whitespace-nowrap">
                                {formatVND(rec.net_pay)} ₫
                              </td>

                              {/* Cảnh báo + Ghi chú */}
                              <td className="py-2.5 px-3 min-w-[180px]">
                                <div className="space-y-1">
                                  {rec.warnings && rec.warnings.length > 0 && (
                                    <div className="flex flex-wrap gap-1">
                                      {rec.warnings.map((w, idx) => (
                                        <span
                                          key={idx}
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-300"
                                        >
                                          <AlertTriangle className="w-3 h-3 text-amber-600" />
                                          {w}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                  {isFinalized ? (
                                    rec.note ? (
                                      <span className="text-[11px] text-slate-500 block">
                                        {rec.note}
                                      </span>
                                    ) : null
                                  ) : (
                                    <input
                                      type="text"
                                      placeholder="Ghi chú..."
                                      value={edit.note}
                                      onChange={(e) =>
                                        handleRowFieldChange(rec.id, 'note', e.target.value)
                                      }
                                      className="w-full px-2 py-1 text-[11px] border border-slate-200 rounded focus:outline-none focus:border-sky-500"
                                    />
                                  )}
                                </div>
                              </td>

                              {/* Thao tác */}
                              <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                <div className="flex items-center justify-center gap-1.5">
                                  {!isFinalized && edit.dirty && (
                                    <button
                                      type="button"
                                      disabled={savingRowId === rec.id}
                                      onClick={() => handleSaveRow(rec)}
                                      className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                                      title="Lưu thưởng/khấu trừ và tính lại dòng này"
                                    >
                                      <Save className="w-3 h-3" />
                                      <span>{savingRowId === rec.id ? '...' : 'Lưu'}</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setEditingProfileEmpId(rec.employee_id)}
                                    className="px-2 py-1 rounded border border-sky-300 text-sky-700 hover:bg-sky-50 font-semibold text-[11px] cursor-pointer"
                                    title="Xem / Sửa hồ sơ lương cố định của nhân viên"
                                  >
                                    Hồ sơ lương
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
            </>
          )}
        </main>
      </div>

      {/* Modal sửa hồ sơ lương */}
      <SalaryProfileModal
        employeeId={editingProfileEmpId}
        onClose={() => setEditingProfileEmpId(null)}
        onSaved={async (msg) => {
          setFeedback({ type: 'success', text: msg });
          try {
            const profs = await PayrollModel.listProfiles();
            setProfilesList(profs);
          } catch {}
        }}
      />

      {/* Modal chi tiết tăng ca từng ngày */}
      {selectedOtRecord && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden text-slate-800">
            <div className="bg-gradient-to-r from-[#132968] to-[#0284c7] px-5 py-4 text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">
                  Chi tiết tăng ca — {selectedOtRecord.full_name} ({selectedOtRecord.employee_code})
                </h3>
                <p className="text-[11px] text-sky-100">
                  Tổng giờ tính tiền: {selectedOtRecord.ot_hours || 0}h • Tiền tăng ca:{' '}
                  {formatVND(selectedOtRecord.ot_pay || 0)} ₫ (Miễn thuế:{' '}
                  {formatVND(selectedOtRecord.ot_exempt || 0)} ₫)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOtRecord(null)}
                className="text-white/80 hover:text-white font-bold px-2 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-5">
              {!selectedOtRecord.ot_detail || selectedOtRecord.ot_detail.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  Nhân viên không có ngày tăng ca nào được duyệt trong kỳ này.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                        <th className="py-2.5 px-3">Ngày</th>
                        <th className="py-2.5 px-3">Loại ngày</th>
                        <th className="py-2.5 px-3 text-center">Giờ duyệt</th>
                        <th className="py-2.5 px-3 text-center">Giờ thực tế</th>
                        <th className="py-2.5 px-3 text-center">Giờ tính tiền</th>
                        <th className="py-2.5 px-3 text-right">Tiền tăng ca</th>
                        <th className="py-2.5 px-3">Cảnh báo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedOtRecord.ot_detail.map((d, idx) => (
                        <tr key={`${d.work_date}-${idx}`}>
                          <td className="py-2 px-3 font-mono font-bold">{d.work_date}</td>
                          <td className="py-2 px-3">{d.ot_type}</td>
                          <td className="py-2 px-3 text-center font-mono">{d.approved_hours}h</td>
                          <td className="py-2 px-3 text-center font-mono">{d.actual_hours}h</td>
                          <td className="py-2 px-3 text-center font-mono font-bold text-sky-700">
                            {d.payable_hours}h
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700">
                            {formatVND(d.ot_pay)} ₫
                          </td>
                          <td className="py-2 px-3 text-amber-700 font-semibold">
                            {d.warning || '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="flex justify-end mt-4 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSelectedOtRecord(null)}
                  className="px-4 py-2 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold cursor-pointer"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal chi tiết Thưởng KPI */}
      {selectedKpiRecord && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden text-slate-800">
            <div className="bg-gradient-to-r from-indigo-600 to-blue-600 px-5 py-4 text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">
                  Chi tiết Thưởng KPI — {selectedKpiRecord.full_name}
                </h3>
                <p className="text-[11px] text-indigo-100">
                  Tổng thưởng KPI: {formatVND(selectedKpiRecord.kpi_pay || 0)} ₫ (Chịu thuế TNCN, không tính đóng BH)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedKpiRecord(null)}
                className="text-white/80 hover:text-white font-bold px-2 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-5">
              {!selectedKpiRecord.kpi_detail || selectedKpiRecord.kpi_detail.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  Nhân viên không có khoản thưởng KPI nào áp dụng trong kỳ lương này.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                        <th className="py-2 px-3">Kỳ đánh giá</th>
                        <th className="py-2 px-3 text-center">Xếp loại</th>
                        <th className="py-2 px-3 text-right">KPI chuẩn</th>
                        <th className="py-2 px-3 text-center">Hệ số</th>
                        <th className="py-2 px-3 text-right">Số tiền</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedKpiRecord.kpi_detail.map((kd, idx) => (
                        <tr key={`${kd.period_id}-${idx}`}>
                          <td className="py-2 px-3 font-semibold">{kd.period_name || `Kỳ #${kd.period_id}`}</td>
                          <td className="py-2 px-3 text-center font-extrabold text-indigo-700">{kd.grade}</td>
                          <td className="py-2 px-3 text-right font-mono">{formatVND(kd.kpi_bonus_base)} ₫</td>
                          <td className="py-2 px-3 text-center font-mono">{Math.round(kd.factor * 100)}%</td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-indigo-700">
                            {formatVND(kd.amount)} ₫
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="flex justify-end mt-4 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSelectedKpiRecord(null)}
                  className="px-4 py-2 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold cursor-pointer"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal chi tiết Khen thưởng từng khoản */}
      {selectedRewardRecord && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden text-slate-800">
            <div className="bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-4 text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">
                  Chi tiết Thưởng (khen thưởng) — {selectedRewardRecord.full_name}
                </h3>
                <p className="text-[11px] text-emerald-100">
                  Chịu thuế: {formatVND(selectedRewardRecord.reward_pay || 0)} ₫ • Miễn thuế:{' '}
                  {formatVND(selectedRewardRecord.reward_pay_nontaxable || 0)} ₫
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRewardRecord(null)}
                className="text-white/80 hover:text-white font-bold px-2 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-5">
              {!selectedRewardRecord.reward_detail || selectedRewardRecord.reward_detail.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  Nhân viên không có khoản thưởng tiền (khen thưởng) nào được duyệt trong kỳ này.
                </p>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                      <th className="py-2 px-3">Ngày QĐ</th>
                      <th className="py-2 px-3">Nội dung</th>
                      <th className="py-2 px-3 text-center">Thuế TNCN</th>
                      <th className="py-2 px-3 text-right">Số tiền</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedRewardRecord.reward_detail.map((d, idx) => (
                      <tr key={`${d.record_date}-${idx}`}>
                        <td className="py-2 px-3 font-mono font-bold">{d.record_date}</td>
                        <td className="py-2 px-3">{d.title}</td>
                        <td className="py-2 px-3 text-center">
                          {d.is_taxable ? 'Chịu thuế' : 'Miễn thuế'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700">
                          +{formatVND(d.amount)} ₫
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <div className="flex justify-end mt-4 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSelectedRewardRecord(null)}
                  className="px-4 py-2 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold cursor-pointer"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
