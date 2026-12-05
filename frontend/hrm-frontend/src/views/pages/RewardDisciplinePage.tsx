import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Trophy,
  Award,
  ShieldAlert,
  Plus,
  Filter,
  Building2,
  Search,
  Calendar,
  CheckCircle2,
  XCircle,
  Clock,
  Ban,
  Check,
  X,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { AuthModel } from '../../models/auth.model';
import { resolveUserRole } from '../components/auth/ProtectedRoute';
import { RewardModel } from '../../models/reward.model';
import { PayrollModel, formatVND } from '../../models/payroll.model';
import {
  RewardConfigInfo,
  RewardDisciplineRecord,
  RewardRecordType,
} from '../../types/reward.types';
import { SalaryProfile } from '../../types/payroll.types';

interface RewardDisciplinePageProps {
  onNavigate?: (tab: string) => void;
}

const DEPARTMENTS_LIST = [
  'Tất cả',
  'Developer',
  'Marketing',
  'Design',
  'Kế toán',
  'HR',
  'Nhân sự',
  'Quản Lý Bộ phận',
  'Kỹ thuật',
  'Kinh doanh',
  'Sale',
  'KOC/KOL',
  'CEO',
  'Tổng Giám đốc',
];

function formatDateDMY(isoDate?: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.slice(0, 10).split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : isoDate;
}

export const RewardDisciplinePage: React.FC<RewardDisciplinePageProps> = ({ onNavigate }) => {
  const currentUser = AuthModel.getCurrentUser();
  const isAdmin = resolveUserRole(currentUser) === 'Admin';
  const now = new Date();

  const [activeSubTab, setActiveSubTab] = useState<RewardRecordType>('Khen thưởng');
  const [statusFilter, setStatusFilter] = useState<string>('Tất cả');
  const [deptFilter, setDeptFilter] = useState<string>('Tất cả');
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [searchTerm, setSearchTerm] = useState<string>('');

  const [records, setRecords] = useState<RewardDisciplineRecord[]>([]);
  const [employees, setEmployees] = useState<SalaryProfile[]>([]);
  const [config, setConfig] = useState<RewardConfigInfo>({
    reward_forms: ['Thưởng tiền', 'Giấy khen', 'Danh hiệu'],
    discipline_forms: ['Khiển trách', 'Kéo dài thời hạn nâng lương', 'Cách chức', 'Sa thải'],
    max_reward_amount: 50_000_000,
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [actionLoading, setActionLoading] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Modal tạo bản ghi
  const [createOpen, setCreateOpen] = useState<boolean>(false);
  const [formEmpId, setFormEmpId] = useState<string>('');
  const [formKind, setFormKind] = useState<string>('Thưởng tiền');
  const [formTitle, setFormTitle] = useState<string>('');
  const [formReason, setFormReason] = useState<string>('');
  const [formDecisionNo, setFormDecisionNo] = useState<string>('');
  const [formDate, setFormDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [formAmount, setFormAmount] = useState<string>('1000000');
  const [formEffMonth, setFormEffMonth] = useState<number>(now.getMonth() + 1);
  const [formEffYear, setFormEffYear] = useState<number>(now.getFullYear());
  const [formTaxable, setFormTaxable] = useState<boolean>(true);

  // Modal duyệt / từ chối / hủy
  const [actionModal, setActionModal] = useState<{
    open: boolean;
    mode: 'approve' | 'reject' | 'cancel';
    rec: RewardDisciplineRecord | null;
  }>({ open: false, mode: 'approve', rec: null });
  const [actionNote, setActionNote] = useState<string>('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [list, cfg, profs] = await Promise.all([
        RewardModel.listAll({
          record_type: activeSubTab,
          status: statusFilter,
          month: selectedMonth,
          year: selectedYear,
          department: deptFilter,
          search: searchTerm,
        }),
        RewardModel.getConfig(),
        PayrollModel.listProfiles(),
      ]);
      setRecords(list);
      setConfig(cfg);
      setEmployees(profs);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Không thể tải dữ liệu' });
    } finally {
      setLoading(false);
    }
  }, [activeSubTab, statusFilter, selectedMonth, selectedYear, deptFilter, searchTerm]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const stats = useMemo(() => {
    const approvedCash = records
      .filter((r) => r.status === 'Approved' && r.form === 'Thưởng tiền')
      .reduce((s, r) => s + (r.amount || 0), 0);
    return {
      total: records.length,
      pending: records.filter((r) => r.status === 'Pending').length,
      approved: records.filter((r) => r.status === 'Approved').length,
      approvedCash,
    };
  }, [records]);

  const openCreateModal = () => {
    const forms = activeSubTab === 'Khen thưởng' ? config.reward_forms : config.discipline_forms;
    setFormEmpId('');
    setFormKind(forms[0] || '');
    setFormTitle('');
    setFormReason('');
    setFormDecisionNo('');
    setFormDate(new Date().toISOString().slice(0, 10));
    setFormAmount('1000000');
    setFormEffMonth(selectedMonth);
    setFormEffYear(selectedYear);
    setFormTaxable(true);
    setCreateOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formEmpId) {
      setFeedback({ type: 'error', text: 'Vui lòng chọn nhân viên' });
      return;
    }
    setActionLoading(true);
    setFeedback(null);
    try {
      const isCashReward = activeSubTab === 'Khen thưởng' && formKind === 'Thưởng tiền';
      const res = await RewardModel.createRecord({
        employee_id: Number(formEmpId),
        record_type: activeSubTab,
        form: formKind,
        title: formTitle.trim(),
        reason: formReason.trim(),
        decision_no: formDecisionNo.trim() || undefined,
        record_date: formDate,
        effective_month: isCashReward ? formEffMonth : null,
        effective_year: isCashReward ? formEffYear : null,
        amount: isCashReward ? Math.round(Number(formAmount) || 0) : 0,
        is_taxable: isCashReward ? formTaxable : true,
      });
      setFeedback({ type: 'success', text: res.message });
      setCreateOpen(false);
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Tạo bản ghi thất bại' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal.rec) return;
    setActionLoading(true);
    setFeedback(null);
    try {
      let res: { message: string };
      if (actionModal.mode === 'approve') {
        res = await RewardModel.approveRecord(actionModal.rec.id, actionNote.trim());
      } else if (actionModal.mode === 'reject') {
        res = await RewardModel.rejectRecord(actionModal.rec.id, actionNote.trim());
      } else {
        res = await RewardModel.cancelRecord(actionModal.rec.id, actionNote.trim());
      }
      setFeedback({ type: 'success', text: res.message });
      setActionModal({ open: false, mode: 'approve', rec: null });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Thao tác thất bại' });
    } finally {
      setActionLoading(false);
    }
  };

  const renderStatusTag = (status: string) => {
    switch (status) {
      case 'Approved':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>Đã duyệt</span>
          </span>
        );
      case 'Rejected':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-300">
            <XCircle className="w-3.5 h-3.5 text-rose-600" />
            <span>Từ chối</span>
          </span>
        );
      case 'Cancelled':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-600 border border-slate-300">
            <Ban className="w-3.5 h-3.5 text-slate-500" />
            <span>Đã hủy</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300">
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            <span>Chờ duyệt</span>
          </span>
        );
    }
  };

  const availableForms =
    activeSubTab === 'Khen thưởng' ? config.reward_forms : config.discipline_forms;
  const isCashFormSelected = activeSubTab === 'Khen thưởng' && formKind === 'Thưởng tiền';

  return (
    <div className="min-h-screen flex flex-col font-sans bg-slate-100">
      <Header />
      <div className="flex flex-1">
        <Sidebar activeTab="rewards" onNavigate={onNavigate} />

        <main className="flex-1 p-6 space-y-5 max-w-[calc(100vw-15rem)] overflow-y-auto">
          <div className="flex items-center space-x-2 text-xs text-slate-500 font-medium">
            <span
              onClick={() => onNavigate && onNavigate('employees')}
              className="hover:text-indigo-600 cursor-pointer"
            >
              Trang quản trị
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-800 font-bold">Khen thưởng & Kỷ luật</span>
          </div>

          {/* Banner */}
          <div className="bg-gradient-to-r from-[#132968] via-[#1e3a8a] to-amber-600 rounded-2xl p-6 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center space-x-4">
              <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center border border-white/20">
                <Trophy className="w-7 h-7 text-white" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-wide">
                  QUẢN LÝ KHEN THƯỞNG & KỶ LUẬT
                </h1>
                <p className="text-xs sm:text-sm text-sky-100 mt-1">
                  Thưởng tiền đã duyệt tự động cộng vào Bảng lương; Kỷ luật lưu hồ sơ và không trừ lương
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 bg-white/10 px-3.5 py-2 rounded-xl border border-white/15 text-xs">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span className="font-semibold">
                {isAdmin ? 'Admin (Tạo & Duyệt)' : 'HR (Tạo đề xuất)'}
              </span>
            </div>
          </div>

          {/* 2 Tab chính: Khen thưởng / Kỷ luật + Nút Tạo mới */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
              <button
                type="button"
                onClick={() => setActiveSubTab('Khen thưởng')}
                className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  activeSubTab === 'Khen thưởng'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-emerald-700'
                }`}
              >
                <Award className="w-4 h-4" />
                <span>Khen thưởng</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('Kỷ luật')}
                className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  activeSubTab === 'Kỷ luật'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-rose-700'
                }`}
              >
                <ShieldAlert className="w-4 h-4" />
                <span>Kỷ luật</span>
              </button>
            </div>

            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tạo bản ghi {activeSubTab}</span>
            </button>
          </div>

          {feedback && (
            <div
              className={`flex items-center justify-between p-4 rounded-xl border text-xs font-semibold ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              }`}
            >
              <span>{feedback.text}</span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* KPI */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
              <p className="text-xs text-slate-500 font-semibold uppercase">Tổng {activeSubTab}</p>
              <p className="text-2xl font-extrabold text-slate-800 mt-1">{stats.total}</p>
            </div>
            <div className="bg-amber-50 rounded-2xl p-4 border border-amber-200 shadow-xs">
              <p className="text-xs text-amber-800 font-bold uppercase">Chờ Admin duyệt</p>
              <p className="text-2xl font-extrabold text-amber-900 mt-1">{stats.pending}</p>
            </div>
            <div className="bg-emerald-50 rounded-2xl p-4 border border-emerald-200 shadow-xs">
              <p className="text-xs text-emerald-800 font-bold uppercase">Đã phê duyệt</p>
              <p className="text-2xl font-extrabold text-emerald-900 mt-1">{stats.approved}</p>
            </div>
            <div className="bg-sky-50 rounded-2xl p-4 border border-sky-200 shadow-xs">
              <p className="text-xs text-sky-800 font-bold uppercase">Tổng thưởng tiền duyệt</p>
              <p className="text-xl font-extrabold font-mono text-sky-900 mt-1">
                {formatVND(stats.approvedCash)} ₫
              </p>
            </div>
          </div>

          {/* Bộ lọc */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(Number(e.target.value))}
                  className="bg-transparent font-bold text-slate-800 focus:outline-none cursor-pointer"
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <option key={m} value={m}>
                      Tháng {String(m).padStart(2, '0')}
                    </option>
                  ))}
                </select>
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="bg-transparent font-bold text-slate-800 focus:outline-none cursor-pointer"
                >
                  {[2025, 2026, 2027].map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
                <Filter className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="bg-transparent font-semibold text-slate-800 focus:outline-none cursor-pointer"
                >
                  <option value="Tất cả">Tất cả trạng thái</option>
                  <option value="Pending">Chờ duyệt (Pending)</option>
                  <option value="Approved">Đã duyệt (Approved)</option>
                  <option value="Rejected">Từ chối (Rejected)</option>
                  <option value="Cancelled">Đã hủy (Cancelled)</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="bg-transparent font-semibold text-slate-800 focus:outline-none cursor-pointer"
                >
                  {DEPARTMENTS_LIST.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center border border-slate-300 rounded-xl px-3 py-1.5 w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 mr-2" />
              <input
                type="text"
                placeholder="Tìm tên, mã NV, nội dung..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full text-xs focus:outline-none"
              />
            </div>
          </div>

          {/* Bảng danh sách */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 whitespace-nowrap">
                    <th className="py-3 px-4">Nhân viên</th>
                    <th className="py-3 px-4">Hình thức & Ngày QĐ</th>
                    <th className="py-3 px-4">Nội dung & Lý do</th>
                    {activeSubTab === 'Khen thưởng' && (
                      <>
                        <th className="py-3 px-4 text-center">Kỳ tính lương</th>
                        <th className="py-3 px-4 text-right">Số tiền thưởng</th>
                      </>
                    )}
                    <th className="py-3 px-4 text-center">Trạng thái</th>
                    <th className="py-3 px-4 text-center">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={activeSubTab === 'Khen thưởng' ? 7 : 5} className="py-10 text-center text-slate-400">
                        Đang tải danh sách...
                      </td>
                    </tr>
                  ) : records.length === 0 ? (
                    <tr>
                      <td colSpan={activeSubTab === 'Khen thưởng' ? 7 : 5} className="py-10 text-center text-slate-400">
                        Chưa có bản ghi {activeSubTab.toLowerCase()} nào phù hợp bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    records.map((rec) => {
                      const isOwn =
                        currentUser?.employee_name &&
                        rec.full_name.trim() === currentUser.employee_name.trim();
                      const isCreator =
                        currentUser?.id !== undefined && rec.created_by === currentUser.id;
                      const canApproveReject =
                        isAdmin && rec.status === 'Pending' && !rec.is_period_finalized && !isOwn;
                      const canCancelPending =
                        rec.status === 'Pending' &&
                        (isCreator || isAdmin) &&
                        !rec.is_period_finalized &&
                        !isOwn;
                      const canCancelApproved =
                        isAdmin &&
                        rec.status === 'Approved' &&
                        !rec.is_period_finalized &&
                        !isOwn;

                      return (
                        <tr key={rec.id} className="hover:bg-sky-50/40">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-bold text-slate-900">{rec.full_name}</div>
                            <div className="text-[10px] text-slate-400">
                              {rec.employee_code} • {rec.department}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-bold text-slate-800">{rec.form}</div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {formatDateDMY(rec.record_date)}
                              {rec.decision_no ? ` • QĐ: ${rec.decision_no}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 max-w-xs">
                            <div className="font-semibold text-slate-900">{rec.title}</div>
                            {rec.reason && <div className="text-[11px] text-slate-500">{rec.reason}</div>}
                            {rec.review_note && (
                              <div className="text-[11px] text-rose-600 mt-0.5">
                                Ghi chú ({rec.reviewer_name || 'Admin'}): {rec.review_note}
                              </div>
                            )}
                          </td>
                          {activeSubTab === 'Khen thưởng' && (
                            <>
                              <td className="py-3 px-4 text-center font-mono whitespace-nowrap">
                                {rec.effective_month && rec.effective_year
                                  ? `${String(rec.effective_month).padStart(2, '0')}/${rec.effective_year}`
                                  : '-'}
                              </td>
                              <td className="py-3 px-4 text-right font-mono whitespace-nowrap">
                                {rec.amount > 0 ? (
                                  <div>
                                    <span className="font-extrabold text-emerald-700">
                                      {formatVND(rec.amount)} ₫
                                    </span>
                                    <div className="text-[10px] text-slate-400">
                                      {rec.is_taxable ? 'Chịu thuế' : 'Miễn thuế'}
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-slate-400">-</span>
                                )}
                              </td>
                            </>
                          )}
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            {renderStatusTag(rec.status)}
                          </td>
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            {rec.is_period_finalized ? (
                              <span className="text-[11px] text-slate-400">Kỳ đã chốt</span>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                {canApproveReject && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActionNote('');
                                        setActionModal({ open: true, mode: 'approve', rec });
                                      }}
                                      className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Check className="w-3 h-3" />
                                      <span>Duyệt</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActionNote('');
                                        setActionModal({ open: true, mode: 'reject', rec });
                                      }}
                                      className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <X className="w-3 h-3" />
                                      <span>Từ chối</span>
                                    </button>
                                  </>
                                )}
                                {(canCancelPending || canCancelApproved) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActionNote('');
                                      setActionModal({ open: true, mode: 'cancel', rec });
                                    }}
                                    className="px-2.5 py-1 rounded bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Ban className="w-3 h-3" />
                                    <span>Hủy</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </main>
      </div>

      {/* Modal Tạo bản ghi */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
            <div
              className={`px-5 py-4 text-white flex items-center justify-between ${
                activeSubTab === 'Khen thưởng' ? 'bg-emerald-600' : 'bg-rose-600'
              }`}
            >
              <h3 className="text-sm font-bold">Tạo bản ghi {activeSubTab}</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Nhân viên <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  value={formEmpId}
                  onChange={(e) => setFormEmpId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold"
                >
                  <option value="">-- Chọn nhân viên --</option>
                  {employees.map((emp) => (
                    <option key={emp.employee_id} value={emp.employee_id}>
                      {emp.full_name} ({emp.employee_code} • {emp.department})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Hình thức <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={formKind}
                    onChange={(e) => setFormKind(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold"
                  >
                    {availableForms.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Ngày quyết định <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">
                    Nội dung ngắn <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="VD: Thưởng hoàn thành vượt tiến độ Q4"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Số quyết định</label>
                  <input
                    type="text"
                    value={formDecisionNo}
                    onChange={(e) => setFormDecisionNo(e.target.value)}
                    placeholder="VD: QĐ-01/2026"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {/* Chỉ hiện các trường tiền lương khi là Khen thưởng -> Thưởng tiền (Kỷ luật tuyệt đối không có ô số tiền) */}
              {isCashFormSelected && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3">
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-emerald-900 mb-1">
                        Số tiền (VND) <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="number"
                        required
                        min={1000}
                        max={config.max_reward_amount}
                        step={1000}
                        value={formAmount}
                        onChange={(e) => setFormAmount(e.target.value)}
                        className="w-full px-3 py-2 border border-emerald-300 bg-white rounded-lg font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-emerald-900 mb-1">Tháng tính lương</label>
                      <select
                        value={formEffMonth}
                        onChange={(e) => setFormEffMonth(Number(e.target.value))}
                        className="w-full px-2.5 py-2 border border-emerald-300 bg-white rounded-lg font-bold"
                      >
                        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                          <option key={m} value={m}>
                            Tháng {String(m).padStart(2, '0')}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-emerald-900 mb-1">Năm</label>
                      <select
                        value={formEffYear}
                        onChange={(e) => setFormEffYear(Number(e.target.value))}
                        className="w-full px-2.5 py-2 border border-emerald-300 bg-white rounded-lg font-bold"
                      >
                        {[2025, 2026, 2027].map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-2 font-semibold text-emerald-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formTaxable}
                      onChange={(e) => setFormTaxable(e.target.checked)}
                      className="w-4 h-4 rounded text-emerald-600"
                    />
                    <span>Khoản thưởng chịu thuế TNCN (bỏ chọn nếu là khoản miễn thuế)</span>
                  </label>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">Lý do chi tiết</label>
                <textarea
                  rows={3}
                  value={formReason}
                  onChange={(e) => setFormReason(e.target.value)}
                  placeholder="Mô tả chi tiết lý do..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-4 py-2 rounded-lg bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {actionLoading ? 'Đang lưu...' : isAdmin ? 'Lưu & Duyệt ngay' : 'Gửi Admin duyệt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Duyệt / Từ chối / Hủy */}
      {actionModal.open && actionModal.rec && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div
              className={`px-5 py-4 text-white flex items-center justify-between ${
                actionModal.mode === 'approve'
                  ? 'bg-emerald-600'
                  : actionModal.mode === 'reject'
                  ? 'bg-rose-600'
                  : 'bg-slate-700'
              }`}
            >
              <h3 className="text-sm font-bold">
                {actionModal.mode === 'approve'
                  ? 'Phê duyệt bản ghi'
                  : actionModal.mode === 'reject'
                  ? 'Từ chối bản ghi'
                  : 'Hủy bản ghi'}
              </h3>
              <button
                type="button"
                onClick={() => setActionModal({ open: false, mode: 'approve', rec: null })}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmAction} className="p-5 space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="font-bold text-slate-900">
                  {actionModal.rec.full_name} — {actionModal.rec.form}
                </div>
                <div>{actionModal.rec.title}</div>
                {actionModal.rec.amount > 0 && (
                  <div className="font-mono font-bold text-emerald-700">
                    Số tiền: {formatVND(actionModal.rec.amount)} ₫
                  </div>
                )}
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {actionModal.mode === 'reject' ||
                  (actionModal.mode === 'cancel' && actionModal.rec.status === 'Approved') ? (
                    <>
                      Lý do <span className="text-rose-500">*</span>
                    </>
                  ) : (
                    'Ghi chú (tùy chọn)'
                  )}
                </label>
                <textarea
                  rows={3}
                  required={
                    actionModal.mode === 'reject' ||
                    (actionModal.mode === 'cancel' && actionModal.rec.status === 'Approved')
                  }
                  value={actionNote}
                  onChange={(e) => setActionNote(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setActionModal({ open: false, mode: 'approve', rec: null })}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className={`px-4 py-2 rounded-lg text-white font-bold cursor-pointer disabled:opacity-50 ${
                    actionModal.mode === 'approve'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : actionModal.mode === 'reject'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-slate-700 hover:bg-slate-800'
                  }`}
                >
                  {actionLoading ? 'Đang xử lý...' : 'Xác nhận'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
