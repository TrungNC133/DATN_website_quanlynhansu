import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardEdit,
  Edit3,
  Eye,
  Loader2,
  Lock,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Trash2,
  Undo2,
  UserCog,
  X,
} from 'lucide-react';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { AuthModel } from '../../models/auth.model';
import { resolveUserRole } from '../components/auth/ProtectedRoute';
import { apiClient } from '../../services/apiClient';
import {
  EVALUATOR_TYPE_LABELS,
  OpenPeriodResult,
  PerformanceApiError,
  PerformanceConfig,
  PerformanceForm,
  PerformanceModel,
  PerformancePeriod,
  PeriodPayload,
  PeriodSummary,
  ScopeType,
} from '../../models/performance.model';
import { PerformanceGradingModal } from '../components/performance/PerformanceGradingModal';
import { AIBulkControlBar } from '../components/performance/AIBulkControlBar';

export type PerformanceSubTab = 'periods' | 'progress' | 'assigned';

interface PerformancePageProps {
  onNavigate?: (tab: string) => void;
  initialTab?: PerformanceSubTab;
}

const PERIOD_STATUS_BADGE: Record<string, string> = {
  'Nháp': 'bg-slate-500/15 text-slate-600 border-slate-400/40',
  'Mở chấm': 'bg-blue-500/15 text-blue-600 border-blue-400/40',
  'Đã chốt': 'bg-emerald-500/15 text-emerald-700 border-emerald-400/40',
};

const FORM_STATUS_BADGE: Record<string, string> = {
  'Chưa chấm': 'bg-slate-500/15 text-slate-600 border-slate-400/40',
  'Nháp': 'bg-amber-500/15 text-amber-700 border-amber-400/40',
  'Đã nộp': 'bg-emerald-500/15 text-emerald-700 border-emerald-400/40',
  'Bỏ qua': 'bg-rose-500/15 text-rose-600 border-rose-400/40',
};

const GRADE_BAR_COLOR: Record<'A' | 'B' | 'C' | 'D', string> = {
  A: '#10b981',
  B: '#3b82f6',
  C: '#f59e0b',
  D: '#ef4444',
};

export const PerformancePage: React.FC<PerformancePageProps> = ({
  onNavigate,
  initialTab = 'periods',
}) => {
  const currentUser = AuthModel.getCurrentUser();
  const isAdmin = resolveUserRole(currentUser) === 'Admin';

  const [activeTab, setActiveTab] = useState<PerformanceSubTab>(initialTab);
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Shared metadata
  const [config, setConfig] = useState<PerformanceConfig | null>(null);
  const [departments, setDepartments] = useState<string[]>([]);

  // Tab 1: Periods
  const [periods, setPeriods] = useState<PerformancePeriod[]>([]);
  const [periodsLoading, setPeriodsLoading] = useState(true);
  const [periodsError, setPeriodsError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [yearFilter, setYearFilter] = useState('');

  // Global toast/banner inside page
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  // Create/Edit period modal
  const [periodModalOpen, setPeriodModalOpen] = useState(false);
  const [editingPeriod, setEditingPeriod] = useState<PerformancePeriod | null>(null);
  const [formPeriod, setFormPeriod] = useState<PeriodPayload>({
    name: '',
    period_type: 'Quý',
    start_date: '',
    end_date: '',
    deadline: '',
    scope_type: 'all',
    scope_value: '',
  });
  const [savingPeriod, setSavingPeriod] = useState(false);
  const [periodFormError, setPeriodFormError] = useState<string | null>(null);

  // Open Period confirm & report modal
  const [confirmOpenPeriod, setConfirmOpenPeriod] = useState<PerformancePeriod | null>(null);
  const [openingPeriod, setOpeningPeriod] = useState(false);
  const [openReport, setOpenReport] = useState<OpenPeriodResult | null>(null);

  // Delete confirm modal
  const [confirmDeletePeriod, setConfirmDeletePeriod] = useState<PerformancePeriod | null>(null);
  const [deletingPeriod, setDeletingPeriod] = useState(false);

  // Finalize confirm modal (Admin only)
  const [confirmFinalizePeriod, setConfirmFinalizePeriod] = useState<PerformancePeriod | null>(null);
  const [finalizeUnfinishedCount, setFinalizeUnfinishedCount] = useState<number | null>(null);
  const [finalizeUnfinishedByDept, setFinalizeUnfinishedByDept] = useState<Array<{ department: string; count: number }>>([]);
  const [applyToPayroll, setApplyToPayroll] = useState<boolean>(false);
  const [applyPayrollMonth, setApplyPayrollMonth] = useState<number>(() => new Date().getMonth() + 1);
  const [applyPayrollYear, setApplyPayrollYear] = useState<number>(() => new Date().getFullYear());
  const [finalizing, setFinalizing] = useState(false);

  // Reopen modal (Admin only)
  const [reopenPeriodTarget, setReopenPeriodTarget] = useState<PerformancePeriod | null>(null);
  const [reopenReason, setReopenReason] = useState('');
  const [reopening, setReopening] = useState(false);

  // Tab 2: Progress & Forms
  const [selectedPeriodId, setSelectedPeriodId] = useState<number | null>(null);
  const [summary, setSummary] = useState<PeriodSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const [periodForms, setPeriodForms] = useState<PerformanceForm[]>([]);
  const [formsTotal, setFormsTotal] = useState(0);
  const [formsLoading, setFormsLoading] = useState(false);
  const [formsError, setFormsError] = useState<string | null>(null);
  const [formsDeptFilter, setFormsDeptFilter] = useState('');
  const [formsStatusFilter, setFormsStatusFilter] = useState('');
  const [formsEvalFilter, setFormsEvalFilter] = useState('');
  const [formsOffset, setFormsOffset] = useState(0);
  const FORMS_LIMIT = 20;

  // Reassign & Skip modals
  const [reassignTarget, setReassignTarget] = useState<PerformanceForm | null>(null);
  const [reassignEvalType, setReassignEvalType] = useState<'hr' | 'head'>('hr');
  const [reassigning, setReassigning] = useState(false);

  const [skipTarget, setSkipTarget] = useState<PerformanceForm | null>(null);
  const [skipReason, setSkipReason] = useState('');
  const [skipping, setSkipping] = useState(false);

  // Tab 3: Assigned to me
  const [assignedForms, setAssignedForms] = useState<PerformanceForm[]>([]);
  const [assignedLoading, setAssignedLoading] = useState(false);
  const [assignedError, setAssignedError] = useState<string | null>(null);
  const [assignedStatusFilter, setAssignedStatusFilter] = useState('');

  // Shared Grading Modal
  const [gradingFormId, setGradingFormId] = useState<number | null>(null);
  const [gradingReadOnly, setGradingReadOnly] = useState(false);

  // Load config & departments once
  useEffect(() => {
    PerformanceModel.getConfig()
      .then((cfg) => setConfig(cfg))
      .catch(() => {});

    apiClient
      .get('/departments')
      .then((res) => {
        const list = Array.isArray(res.data?.data) ? res.data.data : [];
        const names = list
          .map((d: any) => String(d?.name || d?.department || '').trim())
          .filter(Boolean);
        setDepartments(Array.from(new Set(names)));
      })
      .catch(() => {});
  }, []);

  const loadPeriods = async () => {
    setPeriodsLoading(true);
    setPeriodsError(null);
    try {
      const data = await PerformanceModel.listPeriods({
        status: statusFilter || undefined,
        year: yearFilter || undefined,
      });
      setPeriods(data);
      if (selectedPeriodId === null && data.length > 0) {
        const preferred = data.find((p) => p.status === 'Mở chấm') || data.find((p) => p.status === 'Đã chốt') || data[0];
        setSelectedPeriodId(preferred.id);
      }
    } catch (err: any) {
      setPeriodsError(err?.message || 'Không tải được danh sách kỳ đánh giá.');
    } finally {
      setPeriodsLoading(false);
    }
  };

  useEffect(() => {
    void loadPeriods();
  }, [statusFilter, yearFilter]);

  const loadProgressAndForms = async (pid: number, offset = formsOffset) => {
    setSummaryLoading(true);
    setSummaryError(null);
    setFormsLoading(true);
    setFormsError(null);
    try {
      const [sumRes, formsRes] = await Promise.all([
        PerformanceModel.getPeriodSummary(pid),
        PerformanceModel.getPeriodForms(pid, {
          department: formsDeptFilter || undefined,
          status: formsStatusFilter || undefined,
          evaluator_type: formsEvalFilter || undefined,
          limit: FORMS_LIMIT,
          offset,
        }),
      ]);
      setSummary(sumRes);
      setPeriodForms(formsRes.data);
      setFormsTotal(formsRes.total);
    } catch (err: any) {
      const msg = err?.message || 'Không tải được dữ liệu tiến độ.';
      setSummaryError(msg);
      setFormsError(msg);
    } finally {
      setSummaryLoading(false);
      setFormsLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'progress' && selectedPeriodId !== null) {
      void loadProgressAndForms(selectedPeriodId, formsOffset);
    }
  }, [activeTab, selectedPeriodId, formsDeptFilter, formsStatusFilter, formsEvalFilter, formsOffset]);

  const loadAssignedForms = async () => {
    setAssignedLoading(true);
    setAssignedError(null);
    try {
      const res = await PerformanceModel.getAssignedForms(assignedStatusFilter || undefined);
      setAssignedForms(res.data);
    } catch (err: any) {
      setAssignedError(err?.message || 'Không tải được danh sách phiếu cần chấm.');
    } finally {
      setAssignedLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'assigned') {
      void loadAssignedForms();
    }
  }, [activeTab, assignedStatusFilter]);

  const openCreateModal = () => {
    setEditingPeriod(null);
    setFormPeriod({
      name: '',
      period_type: config?.period_types?.[1] || 'Quý',
      start_date: '',
      end_date: '',
      deadline: '',
      scope_type: 'all',
      scope_value: '',
    });
    setPeriodFormError(null);
    setPeriodModalOpen(true);
  };

  const openEditModal = (p: PerformancePeriod) => {
    setEditingPeriod(p);
    setFormPeriod({
      name: p.name,
      period_type: p.period_type,
      start_date: p.start_date,
      end_date: p.end_date,
      deadline: p.deadline,
      scope_type: p.scope_type,
      scope_value: p.scope_value || '',
    });
    setPeriodFormError(null);
    setPeriodModalOpen(true);
  };

  const handleSavePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    setPeriodFormError(null);
    setSavingPeriod(true);
    try {
      const payload: PeriodPayload = {
        ...formPeriod,
        name: formPeriod.name.trim(),
        scope_value: formPeriod.scope_type === 'department' ? (formPeriod.scope_value || '').trim() : null,
      };
      if (editingPeriod) {
        await PerformanceModel.updatePeriod(editingPeriod.id, payload);
        setBannerSuccess('Đã cập nhật kỳ đánh giá.');
      } else {
        await PerformanceModel.createPeriod(payload);
        setBannerSuccess('Đã tạo kỳ đánh giá mới (Nháp).');
      }
      setBannerError(null);
      setPeriodModalOpen(false);
      await loadPeriods();
    } catch (err: any) {
      setPeriodFormError(err?.message || 'Không thể lưu kỳ đánh giá.');
    } finally {
      setSavingPeriod(false);
    }
  };

  const handleConfirmOpenPeriod = async () => {
    if (!confirmOpenPeriod || openingPeriod) return;
    setOpeningPeriod(true);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const res = await PerformanceModel.openPeriod(confirmOpenPeriod.id);
      setConfirmOpenPeriod(null);
      setOpenReport(res);
      await loadPeriods();
    } catch (err: any) {
      setBannerError(err?.message || 'Không thể mở chấm kỳ đánh giá.');
      setConfirmOpenPeriod(null);
    } finally {
      setOpeningPeriod(false);
    }
  };

  const handleDeletePeriod = async () => {
    if (!confirmDeletePeriod || deletingPeriod) return;
    setDeletingPeriod(true);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      await PerformanceModel.deletePeriod(confirmDeletePeriod.id);
      setConfirmDeletePeriod(null);
      setBannerSuccess('Đã xóa kỳ đánh giá.');
      await loadPeriods();
    } catch (err: any) {
      setBannerError(err?.message || 'Không thể xóa kỳ đánh giá.');
      setConfirmDeletePeriod(null);
    } finally {
      setDeletingPeriod(false);
    }
  };

  const prepareFinalizeModal = async (p: PerformancePeriod) => {
    setConfirmFinalizePeriod(p);
    setFinalizeUnfinishedCount(null);
    setFinalizeUnfinishedByDept([]);
    if (p.apply_payroll_month && p.apply_payroll_year) {
      setApplyToPayroll(true);
      setApplyPayrollMonth(p.apply_payroll_month);
      setApplyPayrollYear(p.apply_payroll_year);
    } else {
      setApplyToPayroll(false);
      const now = new Date();
      setApplyPayrollMonth(now.getMonth() + 1);
      setApplyPayrollYear(now.getFullYear());
    }
    setBannerError(null);
    try {
      const sum = await PerformanceModel.getPeriodSummary(p.id);
      const unfinished = (sum.progress['Chưa chấm'] || 0) + (sum.progress['Nháp'] || 0);
      setFinalizeUnfinishedCount(unfinished);
      const byDept = sum.by_department
        .map((d) => ({ department: d.department, count: (d['Chưa chấm'] || 0) + (d['Nháp'] || 0) }))
        .filter((d) => d.count > 0);
      setFinalizeUnfinishedByDept(byDept);
    } catch {
      setFinalizeUnfinishedCount(null);
    }
  };

  const handleFinalizePeriod = async () => {
    if (!confirmFinalizePeriod || finalizing) return;
    setFinalizing(true);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const res = await PerformanceModel.finalizePeriod(
        confirmFinalizePeriod.id,
        applyToPayroll
          ? { apply_payroll_month: applyPayrollMonth, apply_payroll_year: applyPayrollYear }
          : { apply_payroll_month: null, apply_payroll_year: null }
      );
      setConfirmFinalizePeriod(null);
      setBannerSuccess(res.message);
      await loadPeriods();
      if (selectedPeriodId === confirmFinalizePeriod.id && activeTab === 'progress') {
        await loadProgressAndForms(confirmFinalizePeriod.id, formsOffset);
      }
    } catch (err: any) {
      const apiErr = err as PerformanceApiError;
      if (apiErr.unfinishedByDepartment && apiErr.unfinishedByDepartment.length > 0) {
        setFinalizeUnfinishedByDept(apiErr.unfinishedByDepartment);
        setFinalizeUnfinishedCount(
          apiErr.unfinishedByDepartment.reduce((acc, x) => acc + x.count, 0)
        );
      }
      setBannerError(apiErr?.message || 'Không thể chốt kỳ đánh giá.');
    } finally {
      setFinalizing(false);
    }
  };

  const handleReopenPeriod = async () => {
    if (!reopenPeriodTarget || reopening) return;
    if (!reopenReason.trim()) {
      setBannerError('Vui lòng nhập lý do mở lại kỳ đánh giá.');
      return;
    }
    setReopening(true);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const res = await PerformanceModel.reopenPeriod(reopenPeriodTarget.id, reopenReason.trim());
      setReopenPeriodTarget(null);
      setReopenReason('');
      setBannerSuccess(res.message);
      await loadPeriods();
      if (selectedPeriodId === reopenPeriodTarget.id && activeTab === 'progress') {
        await loadProgressAndForms(reopenPeriodTarget.id, formsOffset);
      }
    } catch (err: any) {
      setBannerError(err?.message || 'Không thể mở lại kỳ đánh giá.');
    } finally {
      setReopening(false);
    }
  };

  const handleReassignSubmit = async () => {
    if (!reassignTarget || reassigning) return;
    setReassigning(true);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const res = await PerformanceModel.reassignForm(reassignTarget.id, reassignEvalType);
      setReassignTarget(null);
      setBannerSuccess(res.message);
      if (selectedPeriodId !== null) {
        await loadProgressAndForms(selectedPeriodId, formsOffset);
      }
    } catch (err: any) {
      setBannerError(err?.message || 'Không thể phân công lại người chấm.');
    } finally {
      setReassigning(false);
    }
  };

  const handleSkipSubmit = async () => {
    if (!skipTarget || skipping) return;
    if (!skipReason.trim()) {
      setBannerError('Vui lòng nhập lý do bỏ qua phiếu.');
      return;
    }
    setSkipping(true);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const res = await PerformanceModel.skipForm(skipTarget.id, skipReason.trim());
      setSkipTarget(null);
      setSkipReason('');
      setBannerSuccess(res.message);
      if (selectedPeriodId !== null) {
        await loadProgressAndForms(selectedPeriodId, formsOffset);
      }
    } catch (err: any) {
      setBannerError(err?.message || 'Không thể bỏ qua phiếu đánh giá.');
    } finally {
      setSkipping(false);
    }
  };

  const handleUnskip = async (form: PerformanceForm) => {
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const res = await PerformanceModel.unskipForm(form.id);
      setBannerSuccess(res.message);
      if (selectedPeriodId !== null) {
        await loadProgressAndForms(selectedPeriodId, formsOffset);
      }
    } catch (err: any) {
      setBannerError(err?.message || 'Không thể khôi phục phiếu đánh giá.');
    }
  };

  const selectedPeriod = useMemo(
    () => periods.find((p) => p.id === selectedPeriodId) || null,
    [periods, selectedPeriodId]
  );

  const summaryDeptOptions = useMemo(() => {
    return (summary?.by_department || []).map((d) => d.department);
  }, [summary]);

  const gradeTotal = useMemo(() => {
    if (!summary) return 0;
    return (
      (summary.grades.A || 0) +
      (summary.grades.B || 0) +
      (summary.grades.C || 0) +
      (summary.grades.D || 0)
    );
  }, [summary]);

  const currentYear = new Date().getFullYear();
  const yearOptions = [currentYear + 1, currentYear, currentYear - 1, currentYear - 2];

  return (
    <div
      className="min-h-screen flex flex-col font-sans"
      style={{
        backgroundColor: 'var(--bg-page, #f1f5f9)',
        color: 'var(--text-primary, #0f172a)',
      }}
    >
      <Header />
      <div className="flex flex-1">
        <Sidebar activeTab="performance" onNavigate={onNavigate} />
        <main className="flex-1 p-6 space-y-5 max-w-[calc(100vw-15rem)] overflow-y-auto">
          {/* Breadcrumb & Header */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center space-x-2 text-xs font-medium" style={{ color: 'var(--text-muted, #64748b)' }}>
                <span>Hiệu suất & Quản trị</span>
                <ChevronRight className="w-3.5 h-3.5" />
                <span className="font-bold flex items-center gap-1" style={{ color: 'var(--text-primary, #0f172a)' }}>
                  <Award className="w-3.5 h-3.5 text-blue-600" />
                  Đánh giá hiệu suất
                </span>
              </div>
              <h1 className="text-2xl font-extrabold mt-1" style={{ color: 'var(--text-primary, #0f172a)' }}>
                Quản lý Đánh giá Hiệu suất
              </h1>
            </div>

            {activeTab === 'periods' && (
              <button
                type="button"
                onClick={openCreateModal}
                className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-2 shadow-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Tạo kỳ đánh giá
              </button>
            )}
          </div>

          {/* Alerts */}
          {bannerSuccess && (
            <div className="p-3.5 rounded-xl border border-emerald-400/60 bg-emerald-500/10 text-emerald-700 text-xs font-semibold flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{bannerSuccess}</span>
              </div>
              <button type="button" onClick={() => setBannerSuccess(null)} className="cursor-pointer opacity-70 hover:opacity-100">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {bannerError && (
            <div className="p-3.5 rounded-xl border border-rose-400/60 bg-rose-500/10 text-rose-600 text-xs font-semibold flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{bannerError}</span>
              </div>
              <button type="button" onClick={() => setBannerError(null)} className="cursor-pointer opacity-70 hover:opacity-100">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Sub-tabs */}
          <div
            className="flex flex-wrap gap-2 p-1.5 rounded-xl border w-fit"
            style={{
              backgroundColor: 'var(--bg-surface, #ffffff)',
              borderColor: 'var(--border-color, #e2e8f0)',
            }}
          >
            {(
              [
                { id: 'periods', label: 'Kỳ đánh giá', icon: Calendar },
                { id: 'progress', label: 'Tiến độ & Tổng hợp', icon: BarChart3 },
                { id: 'assigned', label: 'Phiếu cần chấm của tôi', icon: ClipboardEdit },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const isAct = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                    isAct ? 'bg-blue-600 text-white shadow-sm' : ''
                  }`}
                  style={isAct ? undefined : { color: 'var(--text-secondary, #475569)' }}
                >
                  <Icon className="w-4 h-4" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* ================= TAB 1: KỲ ĐÁNH GIÁ ================= */}
          {activeTab === 'periods' && (
            <div className="space-y-4">
              {/* Filters */}
              <div
                className="p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3"
                style={{
                  backgroundColor: 'var(--bg-surface, #ffffff)',
                  borderColor: 'var(--border-color, #e2e8f0)',
                }}
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="px-3 py-2 rounded-lg border text-xs font-medium"
                    style={{
                      backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #f8fafc))',
                      borderColor: 'var(--border-color, #cbd5e1)',
                      color: 'var(--text-primary, #0f172a)',
                    }}
                  >
                    <option value="">Tất cả trạng thái</option>
                    <option value="Nháp">Nháp</option>
                    <option value="Mở chấm">Mở chấm</option>
                    <option value="Đã chốt">Đã chốt</option>
                  </select>
                  <select
                    value={yearFilter}
                    onChange={(e) => setYearFilter(e.target.value)}
                    className="px-3 py-2 rounded-lg border text-xs font-medium"
                    style={{
                      backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #f8fafc))',
                      borderColor: 'var(--border-color, #cbd5e1)',
                      color: 'var(--text-primary, #0f172a)',
                    }}
                  >
                    <option value="">Tất cả năm</option>
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        Năm {y}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => void loadPeriods()}
                  className="px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                    borderColor: 'var(--border-color, #cbd5e1)',
                    color: 'var(--text-primary, #0f172a)',
                  }}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${periodsLoading ? 'animate-spin' : ''}`} />
                  Tải lại
                </button>
              </div>

              {periodsError && (
                <div className="p-4 rounded-xl border border-rose-300 bg-rose-500/10 text-rose-600 text-sm flex items-center gap-2">
                  <AlertCircle className="w-5 h-5 shrink-0" />
                  <span>{periodsError}</span>
                </div>
              )}

              {/* Periods Table */}
              <div
                className="rounded-2xl border overflow-hidden"
                style={{
                  backgroundColor: 'var(--bg-surface, #ffffff)',
                  borderColor: 'var(--border-color, #e2e8f0)',
                }}
              >
                {periodsLoading ? (
                  <div className="py-12 flex items-center justify-center gap-2 text-sm" style={{ color: 'var(--text-muted, #64748b)' }}>
                    <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                    Đang tải danh sách kỳ đánh giá...
                  </div>
                ) : periods.length === 0 ? (
                  <div className="py-12 text-center space-y-2">
                    <Calendar className="w-9 h-9 mx-auto text-slate-400 opacity-70" />
                    <p className="text-sm font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                      Chưa có kỳ đánh giá nào
                    </p>
                    <p className="text-xs" style={{ color: 'var(--text-muted, #64748b)' }}>
                      Bấm "Tạo kỳ đánh giá" để khởi tạo kỳ đánh giá mới.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr
                          className="border-b"
                          style={{
                            backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                            borderColor: 'var(--border-color, #e2e8f0)',
                            color: 'var(--text-secondary, #475569)',
                          }}
                        >
                          <th className="px-4 py-3 font-bold">Tên kỳ đánh giá</th>
                          <th className="px-4 py-3 font-bold">Loại</th>
                          <th className="px-4 py-3 font-bold">Thời gian kỳ</th>
                          <th className="px-4 py-3 font-bold">Hạn chấm</th>
                          <th className="px-4 py-3 font-bold">Phạm vi</th>
                          <th className="px-4 py-3 font-bold">Trạng thái</th>
                          <th className="px-4 py-3 font-bold text-right">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody>
                        {periods.map((p) => (
                          <tr
                            key={p.id}
                            className="border-b last:border-b-0"
                            style={{ borderColor: 'var(--border-color, #e2e8f0)' }}
                          >
                            <td className="px-4 py-3">
                              <div className="font-bold text-sm" style={{ color: 'var(--text-primary, #0f172a)' }}>
                                {p.name}
                              </div>
                              {p.apply_payroll_month && p.apply_payroll_year && (
                                <div className="text-[11px] text-indigo-600 font-semibold mt-0.5">
                                  Áp dụng thưởng KPI vào lương {String(p.apply_payroll_month).padStart(2, '0')}/{p.apply_payroll_year}
                                </div>
                              )}
                              {p.reopen_note && (
                                <div className="text-[11px] text-amber-600 mt-0.5">
                                  Mở lại: {p.reopen_note}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3" style={{ color: 'var(--text-secondary, #475569)' }}>
                              {p.period_type}
                            </td>
                            <td className="px-4 py-3" style={{ color: 'var(--text-secondary, #475569)' }}>
                              {p.start_date} → {p.end_date}
                            </td>
                            <td className="px-4 py-3 font-semibold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                              {p.deadline}
                            </td>
                            <td className="px-4 py-3" style={{ color: 'var(--text-secondary, #475569)' }}>
                              {p.scope_type === 'department' ? `Phòng ${p.scope_value}` : 'Toàn công ty'}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                  PERIOD_STATUS_BADGE[p.status] || ''
                                }`}
                              >
                                {p.status}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                {p.status === 'Nháp' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmOpenPeriod(p)}
                                      className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Play className="w-3 h-3" />
                                      Mở chấm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openEditModal(p)}
                                      className="p-1.5 rounded-lg border cursor-pointer"
                                      style={{
                                        borderColor: 'var(--border-color, #cbd5e1)',
                                        color: 'var(--text-secondary, #475569)',
                                      }}
                                      title="Chỉnh sửa"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeletePeriod(p)}
                                      className="p-1.5 rounded-lg border border-rose-300 text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                                      title="Xóa kỳ nháp"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                                {p.status === 'Mở chấm' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedPeriodId(p.id);
                                        setFormsOffset(0);
                                        setActiveTab('progress');
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg border font-bold inline-flex items-center gap-1 cursor-pointer"
                                      style={{
                                        borderColor: 'var(--border-color, #cbd5e1)',
                                        color: 'var(--text-primary, #0f172a)',
                                      }}
                                    >
                                      <BarChart3 className="w-3.5 h-3.5" />
                                      Tiến độ
                                    </button>
                                    {isAdmin && (
                                      <button
                                        type="button"
                                        onClick={() => void prepareFinalizeModal(p)}
                                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Lock className="w-3.5 h-3.5" />
                                        Chốt kỳ
                                      </button>
                                    )}
                                  </>
                                )}
                                {p.status === 'Đã chốt' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedPeriodId(p.id);
                                        setFormsOffset(0);
                                        setActiveTab('progress');
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg border font-bold inline-flex items-center gap-1 cursor-pointer"
                                      style={{
                                        borderColor: 'var(--border-color, #cbd5e1)',
                                        color: 'var(--text-primary, #0f172a)',
                                      }}
                                    >
                                      <BarChart3 className="w-3.5 h-3.5" />
                                      Tổng hợp
                                    </button>
                                    {isAdmin && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setReopenPeriodTarget(p);
                                          setReopenReason('');
                                        }}
                                        className="px-2.5 py-1.5 rounded-lg border border-amber-400 text-amber-700 hover:bg-amber-500/10 font-bold inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <RotateCcw className="w-3.5 h-3.5" />
                                        Mở lại
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= TAB 2: TIẾN ĐỘ & TỔNG HỢP ================= */}
          {activeTab === 'progress' && (
            <div className="space-y-5">
              {/* Period selector */}
              <div
                className="p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3"
                style={{
                  backgroundColor: 'var(--bg-surface, #ffffff)',
                  borderColor: 'var(--border-color, #e2e8f0)',
                }}
              >
                <div className="flex items-center gap-3 flex-wrap">
                  <label className="text-xs font-bold" style={{ color: 'var(--text-secondary, #475569)' }}>
                    Chọn kỳ đánh giá:
                  </label>
                  <select
                    value={selectedPeriodId ?? ''}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setSelectedPeriodId(val || null);
                      setFormsDeptFilter('');
                      setFormsStatusFilter('');
                      setFormsEvalFilter('');
                      setFormsOffset(0);
                    }}
                    className="px-3 py-2 rounded-lg border text-xs font-semibold min-w-[260px]"
                    style={{
                      backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #f8fafc))',
                      borderColor: 'var(--border-color, #cbd5e1)',
                      color: 'var(--text-primary, #0f172a)',
                    }}
                  >
                    {periods.length === 0 && <option value="">Chưa có kỳ đánh giá</option>}
                    {periods.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.status})
                      </option>
                    ))}
                  </select>
                </div>

                {selectedPeriod && (
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                        PERIOD_STATUS_BADGE[selectedPeriod.status] || ''
                      }`}
                    >
                      {selectedPeriod.status}
                    </span>
                    <button
                      type="button"
                      onClick={() => selectedPeriodId && void loadProgressAndForms(selectedPeriodId, formsOffset)}
                      className="px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      style={{
                        borderColor: 'var(--border-color, #cbd5e1)',
                        color: 'var(--text-primary, #0f172a)',
                      }}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${summaryLoading ? 'animate-spin' : ''}`} />
                      Làm mới
                    </button>
                  </div>
                )}
              </div>

              {selectedPeriod && (
                <AIBulkControlBar
                  periodId={selectedPeriod.id}
                  periodStatus={selectedPeriod.status}
                  aiProgress={summary?.ai_progress}
                  onCompleted={() => {
                    if (selectedPeriodId) {
                      void loadProgressAndForms(selectedPeriodId, formsOffset);
                    }
                  }}
                  onOpenForm={(fid) => {
                    setGradingFormId(fid);
                    setGradingReadOnly(false);
                  }}
                />
              )}

              {summaryError && (
                <div className="p-4 rounded-xl border border-rose-300 bg-rose-500/10 text-rose-600 text-sm flex items-center gap-2">
                  <AlertCircle className="w-5 h-5 shrink-0" />
                  <span>{summaryError}</span>
                </div>
              )}

              {summaryLoading && !summary ? (
                <div className="py-12 flex items-center justify-center gap-2 text-sm" style={{ color: 'var(--text-muted, #64748b)' }}>
                  <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                  Đang tải báo cáo tiến độ...
                </div>
              ) : summary ? (
                <>
                  {/* KPI cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    {[
                      { label: 'Tổng phiếu', val: summary.progress.total, color: 'text-blue-600' },
                      { label: 'Đã nộp', val: summary.progress['Đã nộp'], color: 'text-emerald-600' },
                      { label: 'Đang nháp', val: summary.progress['Nháp'], color: 'text-amber-600' },
                      { label: 'Chưa chấm', val: summary.progress['Chưa chấm'], color: 'text-slate-500' },
                      {
                        label: 'Điểm TB toàn kỳ',
                        val: summary.avg_score !== null ? summary.avg_score.toFixed(2) : '—',
                        color: 'text-indigo-600',
                      },
                    ].map((k) => (
                      <div
                        key={k.label}
                        className="p-4 rounded-2xl border"
                        style={{
                          backgroundColor: 'var(--bg-surface, #ffffff)',
                          borderColor: 'var(--border-color, #e2e8f0)',
                        }}
                      >
                        <div className="text-[11px] font-semibold" style={{ color: 'var(--text-muted, #64748b)' }}>
                          {k.label}
                        </div>
                        <div className={`text-2xl font-extrabold mt-1 ${k.color}`}>{k.val}</div>
                      </div>
                    ))}
                  </div>

                  {/* Charts Row (3B: CSS/SVG only, theme CSS vars) */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* Grade Distribution Chart */}
                    <div
                      className="p-5 rounded-2xl border space-y-4"
                      style={{
                        backgroundColor: 'var(--bg-surface, #ffffff)',
                        borderColor: 'var(--border-color, #e2e8f0)',
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                          Phân bố xếp loại (A / B / C / D)
                        </h3>
                        <span className="text-xs" style={{ color: 'var(--text-muted, #64748b)' }}>
                          {gradeTotal} phiếu đã nộp
                        </span>
                      </div>

                      {gradeTotal === 0 ? (
                        <p className="text-xs py-6 text-center" style={{ color: 'var(--text-muted, #64748b)' }}>
                          Chưa có phiếu nào được nộp để thống kê xếp loại.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {/* Segmented bar */}
                          <div className="h-4 rounded-full overflow-hidden flex bg-slate-400/20">
                            {(['A', 'B', 'C', 'D'] as const).map((g) => {
                              const cnt = summary.grades[g] || 0;
                              const pct = (cnt / gradeTotal) * 100;
                              if (pct <= 0) return null;
                              return (
                                <div
                                  key={g}
                                  style={{ width: `${pct}%`, backgroundColor: GRADE_BAR_COLOR[g] }}
                                  title={`Loại ${g}: ${cnt} (${pct.toFixed(1)}%)`}
                                />
                              );
                            })}
                          </div>
                          {/* Detailed rows */}
                          <div className="grid grid-cols-2 gap-2.5">
                            {(
                              [
                                { g: 'A' as const, label: 'Xuất sắc' },
                                { g: 'B' as const, label: 'Tốt' },
                                { g: 'C' as const, label: 'Đạt yêu cầu' },
                                { g: 'D' as const, label: 'Cần cải thiện' },
                              ]
                            ).map(({ g, label }) => {
                              const cnt = summary.grades[g] || 0;
                              const pct = gradeTotal > 0 ? Math.round((cnt / gradeTotal) * 100) : 0;
                              return (
                                <div
                                  key={g}
                                  className="p-2.5 rounded-xl border flex items-center justify-between text-xs"
                                  style={{
                                    backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                                    borderColor: 'var(--border-color, #e2e8f0)',
                                  }}
                                >
                                  <div className="flex items-center gap-2">
                                    <span
                                      className="w-3 h-3 rounded-sm shrink-0"
                                      style={{ backgroundColor: GRADE_BAR_COLOR[g] }}
                                    />
                                    <span className="font-bold">Loại {g}</span>
                                    <span style={{ color: 'var(--text-muted, #64748b)' }}>({label})</span>
                                  </div>
                                  <span className="font-extrabold">
                                    {cnt} <span className="font-normal opacity-75">({pct}%)</span>
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Avg Score by Department Chart (SVG/CSS) */}
                    <div
                      className="p-5 rounded-2xl border space-y-4"
                      style={{
                        backgroundColor: 'var(--bg-surface, #ffffff)',
                        borderColor: 'var(--border-color, #e2e8f0)',
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                          Điểm trung bình theo phòng ban
                        </h3>
                        <span className="text-xs" style={{ color: 'var(--text-muted, #64748b)' }}>
                          Thang điểm 5.00
                        </span>
                      </div>

                      {summary.by_department.length === 0 ? (
                        <p className="text-xs py-6 text-center" style={{ color: 'var(--text-muted, #64748b)' }}>
                          Chưa có dữ liệu phòng ban trong kỳ này.
                        </p>
                      ) : (
                        <div className="space-y-3 max-h-56 overflow-y-auto pr-1">
                          {summary.by_department.map((d) => {
                            const score = d.avg_score ?? 0;
                            const pct = Math.min(100, Math.max(0, (score / 5) * 100));
                            return (
                              <div key={d.department} className="space-y-1">
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-semibold truncate" style={{ color: 'var(--text-primary, #0f172a)' }}>
                                    {d.department}
                                  </span>
                                  <span className="font-extrabold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                                    {d.avg_score !== null ? `${d.avg_score.toFixed(2)} / 5` : 'Chưa có'}
                                  </span>
                                </div>
                                <div className="h-2.5 rounded-full overflow-hidden bg-slate-400/20">
                                  <div
                                    className="h-full rounded-full transition-all"
                                    style={{
                                      width: `${d.avg_score !== null ? pct : 0}%`,
                                      backgroundColor: 'var(--accent, #2563eb)',
                                    }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Progress by Department */}
                  <div
                    className="p-5 rounded-2xl border space-y-3"
                    style={{
                      backgroundColor: 'var(--bg-surface, #ffffff)',
                      borderColor: 'var(--border-color, #e2e8f0)',
                    }}
                  >
                    <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                      Tiến độ hoàn thành theo phòng ban
                    </h3>
                    {summary.by_department.length === 0 ? (
                      <p className="text-xs" style={{ color: 'var(--text-muted, #64748b)' }}>
                        Kỳ này chưa mở chấm hoặc chưa có phiếu nào.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {summary.by_department.map((d) => {
                          const done = (d['Đã nộp'] || 0) + (d['Bỏ qua'] || 0);
                          const pct = d.total > 0 ? Math.round((done / d.total) * 100) : 0;
                          return (
                            <div
                              key={d.department}
                              className="p-3.5 rounded-xl border space-y-2"
                              style={{
                                backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                                borderColor: 'var(--border-color, #e2e8f0)',
                              }}
                            >
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                                  {d.department}
                                </span>
                                <span className="font-bold text-blue-600">
                                  {done}/{d.total} ({pct}%)
                                </span>
                              </div>
                              <div className="h-2 rounded-full overflow-hidden bg-slate-400/20">
                                <div
                                  className="h-full rounded-full bg-emerald-500 transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <div className="flex flex-wrap gap-3 text-[11px]" style={{ color: 'var(--text-muted, #64748b)' }}>
                                <span>Đã nộp: <strong>{d['Đã nộp']}</strong></span>
                                <span>Nháp: <strong>{d['Nháp']}</strong></span>
                                <span>Chưa chấm: <strong>{d['Chưa chấm']}</strong></span>
                                {d['Bỏ qua'] > 0 && <span>Bỏ qua: <strong>{d['Bỏ qua']}</strong></span>}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Forms Table */}
                  <div
                    className="rounded-2xl border overflow-hidden"
                    style={{
                      backgroundColor: 'var(--bg-surface, #ffffff)',
                      borderColor: 'var(--border-color, #e2e8f0)',
                    }}
                  >
                    <div
                      className="p-4 border-b flex flex-wrap items-center justify-between gap-3"
                      style={{
                        backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                        borderColor: 'var(--border-color, #e2e8f0)',
                      }}
                    >
                      <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                        Danh sách phiếu đánh giá ({formsTotal})
                      </h3>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={formsDeptFilter}
                          onChange={(e) => {
                            setFormsDeptFilter(e.target.value);
                            setFormsOffset(0);
                          }}
                          className="px-2.5 py-1.5 rounded-lg border text-xs"
                          style={{
                            backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
                            borderColor: 'var(--border-color, #cbd5e1)',
                            color: 'var(--text-primary, #0f172a)',
                          }}
                        >
                          <option value="">Tất cả phòng ban</option>
                          {summaryDeptOptions.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                        <select
                          value={formsStatusFilter}
                          onChange={(e) => {
                            setFormsStatusFilter(e.target.value);
                            setFormsOffset(0);
                          }}
                          className="px-2.5 py-1.5 rounded-lg border text-xs"
                          style={{
                            backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
                            borderColor: 'var(--border-color, #cbd5e1)',
                            color: 'var(--text-primary, #0f172a)',
                          }}
                        >
                          <option value="">Tất cả trạng thái</option>
                          <option value="Chưa chấm">Chưa chấm</option>
                          <option value="Nháp">Nháp</option>
                          <option value="Đã nộp">Đã nộp</option>
                          <option value="Bỏ qua">Bỏ qua</option>
                        </select>
                        <select
                          value={formsEvalFilter}
                          onChange={(e) => {
                            setFormsEvalFilter(e.target.value);
                            setFormsOffset(0);
                          }}
                          className="px-2.5 py-1.5 rounded-lg border text-xs"
                          style={{
                            backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
                            borderColor: 'var(--border-color, #cbd5e1)',
                            color: 'var(--text-primary, #0f172a)',
                          }}
                        >
                          <option value="">Tất cả nhóm chấm</option>
                          <option value="head">Trưởng phòng</option>
                          <option value="hr">Nhóm HR</option>
                          {isAdmin && <option value="admin">Ban quản trị (Admin)</option>}
                        </select>
                      </div>
                    </div>

                    {formsError ? (
                      <div className="p-4 text-xs text-rose-600">{formsError}</div>
                    ) : formsLoading ? (
                      <div className="py-10 flex items-center justify-center gap-2 text-xs" style={{ color: 'var(--text-muted, #64748b)' }}>
                        <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                        Đang tải danh sách phiếu...
                      </div>
                    ) : periodForms.length === 0 ? (
                      <div className="py-10 text-center text-xs" style={{ color: 'var(--text-muted, #64748b)' }}>
                        Không có phiếu đánh giá phù hợp bộ lọc.
                      </div>
                    ) : (
                      <>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr
                                className="border-b"
                                style={{
                                  backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                                  borderColor: 'var(--border-color, #e2e8f0)',
                                  color: 'var(--text-secondary, #475569)',
                                }}
                              >
                                <th className="px-4 py-2.5 font-bold">Nhân viên</th>
                                <th className="px-4 py-2.5 font-bold">Phòng ban</th>
                                <th className="px-4 py-2.5 font-bold">Nhóm chấm</th>
                                <th className="px-4 py-2.5 font-bold">Trạng thái</th>
                                <th className="px-4 py-2.5 font-bold">AI</th>
                                <th className="px-4 py-2.5 font-bold">Điểm / Xếp loại</th>
                                <th className="px-4 py-2.5 font-bold text-right">Thao tác</th>
                              </tr>
                            </thead>
                            <tbody>
                              {periodForms.map((f) => {
                                const canMutate =
                                  selectedPeriod?.status === 'Mở chấm' && f.status !== 'Đã nộp';
                                return (
                                  <tr
                                    key={f.id}
                                    className="border-b last:border-b-0"
                                    style={{ borderColor: 'var(--border-color, #e2e8f0)' }}
                                  >
                                    <td className="px-4 py-2.5">
                                      <div className="font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                                        {f.full_name}
                                      </div>
                                      <div className="text-[11px]" style={{ color: 'var(--text-muted, #64748b)' }}>
                                        {f.employee_code ? `${f.employee_code} · ` : ''}
                                        {f.position || '—'}
                                      </div>
                                    </td>
                                    <td className="px-4 py-2.5" style={{ color: 'var(--text-secondary, #475569)' }}>
                                      {f.department || '—'}
                                    </td>
                                    <td className="px-4 py-2.5" style={{ color: 'var(--text-secondary, #475569)' }}>
                                      {EVALUATOR_TYPE_LABELS[f.evaluator_type] || f.evaluator_type}
                                    </td>
                                    <td className="px-4 py-2.5">
                                      <span
                                        className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                                          FORM_STATUS_BADGE[f.status] || ''
                                        }`}
                                      >
                                        {f.status}
                                      </span>
                                      {f.status === 'Bỏ qua' && f.skip_reason && (
                                        <div className="text-[10px] text-rose-500 mt-0.5 max-w-[180px] truncate" title={f.skip_reason}>
                                          {f.skip_reason}
                                        </div>
                                      )}
                                    </td>
                                    <td className="px-4 py-2.5">
                                      {(() => {
                                        const aiSt = f.ai_status || 'Chưa chạy';
                                        const sugg = f.ai_suggestion;
                                        const hasDefaulted =
                                          (sugg?.defaulted_criteria && sugg.defaulted_criteria.length > 0) ||
                                          (f.defaulted_criteria && f.defaulted_criteria.length > 0);
                                        const anomaliesCount = sugg?.narrative?.anomalies?.length || 0;
                                        return (
                                          <div className="space-y-1">
                                            <div className="flex items-center gap-1 flex-wrap">
                                              <span
                                                className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                                  aiSt === 'Đã gợi ý'
                                                    ? 'bg-violet-500/15 text-violet-600 border-violet-400/40'
                                                    : aiSt === 'Lỗi'
                                                    ? 'bg-rose-500/15 text-rose-600 border-rose-400/40'
                                                    : 'bg-slate-500/10 text-slate-500 border-slate-400/30'
                                                }`}
                                              >
                                                {aiSt}
                                              </span>
                                              {aiSt === 'Đã gợi ý' && sugg?.preview_grade && (
                                                <span className="text-[10px] font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                                                  Gợi ý: {sugg.preview_grade}
                                                  {sugg.preview_total_score != null ? ` (${Number(sugg.preview_total_score).toFixed(2)})` : ''}
                                                </span>
                                              )}
                                            </div>
                                            <div className="flex items-center gap-1 flex-wrap">
                                              {aiSt === 'Đã gợi ý' && hasDefaulted && (
                                                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 text-[10px] font-semibold">
                                                  Thiếu dữ liệu
                                                </span>
                                              )}
                                              {aiSt === 'Đã gợi ý' && anomaliesCount > 0 && (
                                                <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 text-[10px] font-semibold">
                                                  {anomaliesCount} bất thường
                                                </span>
                                              )}
                                            </div>
                                          </div>
                                        );
                                      })()}
                                    </td>
                                    <td className="px-4 py-2.5 font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                                      {f.total_score !== null ? `${f.total_score.toFixed(2)} (${f.grade || '—'})` : '—'}
                                    </td>
                                    <td className="px-4 py-2.5">
                                      <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setGradingFormId(f.id);
                                            setGradingReadOnly(true);
                                          }}
                                          className="px-2 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                          style={{
                                            borderColor: 'var(--border-color, #cbd5e1)',
                                            color: 'var(--text-primary, #0f172a)',
                                          }}
                                          title="Xem chi tiết phiếu"
                                        >
                                          <Eye className="w-3 h-3" />
                                          Xem
                                        </button>
                                        {canMutate && f.evaluator_type !== 'admin' && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setReassignTarget(f);
                                              setReassignEvalType(f.evaluator_type === 'head' ? 'hr' : 'head');
                                            }}
                                            className="px-2 py-1 rounded-lg border border-blue-400/60 text-blue-600 hover:bg-blue-500/10 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                            title="Phân công lại người chấm"
                                          >
                                            <UserCog className="w-3 h-3" />
                                            Phân công lại
                                          </button>
                                        )}
                                        {canMutate && f.status !== 'Bỏ qua' && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setSkipTarget(f);
                                              setSkipReason('');
                                            }}
                                            className="px-2 py-1 rounded-lg border border-rose-400/60 text-rose-600 hover:bg-rose-500/10 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                          >
                                            <SkipForward className="w-3 h-3" />
                                            Bỏ qua
                                          </button>
                                        )}
                                        {canMutate && f.status === 'Bỏ qua' && (
                                          <button
                                            type="button"
                                            onClick={() => void handleUnskip(f)}
                                            className="px-2 py-1 rounded-lg border border-emerald-400/60 text-emerald-700 hover:bg-emerald-500/10 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                          >
                                            <Undo2 className="w-3 h-3" />
                                            Khôi phục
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

                        {/* Pagination */}
                        {formsTotal > FORMS_LIMIT && (
                          <div
                            className="px-4 py-3 border-t flex items-center justify-between text-xs"
                            style={{
                              borderColor: 'var(--border-color, #e2e8f0)',
                              color: 'var(--text-secondary, #475569)',
                            }}
                          >
                            <span>
                              Hiển thị {formsOffset + 1}–{Math.min(formsOffset + FORMS_LIMIT, formsTotal)} / {formsTotal}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={formsOffset === 0}
                                onClick={() => setFormsOffset(Math.max(0, formsOffset - FORMS_LIMIT))}
                                className="px-2.5 py-1 rounded-lg border disabled:opacity-40 cursor-pointer flex items-center gap-1"
                                style={{ borderColor: 'var(--border-color, #cbd5e1)' }}
                              >
                                <ChevronLeft className="w-3.5 h-3.5" />
                                Trước
                              </button>
                              <button
                                type="button"
                                disabled={formsOffset + FORMS_LIMIT >= formsTotal}
                                onClick={() => setFormsOffset(formsOffset + FORMS_LIMIT)}
                                className="px-2.5 py-1 rounded-lg border disabled:opacity-40 cursor-pointer flex items-center gap-1"
                                style={{ borderColor: 'var(--border-color, #cbd5e1)' }}
                              >
                                Sau
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </>
              ) : null}
            </div>
          )}

          {/* ================= TAB 3: PHIẾU CẦN CHẤM CỦA TÔI ================= */}
          {activeTab === 'assigned' && (
            <div className="space-y-4">
              <div
                className="p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3"
                style={{
                  backgroundColor: 'var(--bg-surface, #ffffff)',
                  borderColor: 'var(--border-color, #e2e8f0)',
                }}
              >
                <div>
                  <h2 className="text-sm font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                    Phiếu đánh giá được giao cho tôi chấm
                  </h2>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted, #64748b)' }}>
                    {isAdmin
                      ? 'Bao gồm phiếu nhóm HR và nhóm Admin (trừ phiếu của chính bạn).'
                      : 'Bao gồm các phiếu nhóm HR (trừ phiếu của chính bạn và phiếu HR/Admin).'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={assignedStatusFilter}
                    onChange={(e) => setAssignedStatusFilter(e.target.value)}
                    className="px-3 py-2 rounded-lg border text-xs font-medium"
                    style={{
                      backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #f8fafc))',
                      borderColor: 'var(--border-color, #cbd5e1)',
                      color: 'var(--text-primary, #0f172a)',
                    }}
                  >
                    <option value="">Tất cả trạng thái</option>
                    <option value="Chưa chấm">Chưa chấm</option>
                    <option value="Nháp">Nháp</option>
                    <option value="Đã nộp">Đã nộp</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => void loadAssignedForms()}
                    className="px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                      borderColor: 'var(--border-color, #cbd5e1)',
                      color: 'var(--text-primary, #0f172a)',
                    }}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${assignedLoading ? 'animate-spin' : ''}`} />
                    Tải lại
                  </button>
                </div>
              </div>

              {assignedError && (
                <div className="p-4 rounded-xl border border-rose-300 bg-rose-500/10 text-rose-600 text-sm flex items-center gap-2">
                  <AlertCircle className="w-5 h-5 shrink-0" />
                  <span>{assignedError}</span>
                </div>
              )}

              <div
                className="rounded-2xl border overflow-hidden"
                style={{
                  backgroundColor: 'var(--bg-surface, #ffffff)',
                  borderColor: 'var(--border-color, #e2e8f0)',
                }}
              >
                {assignedLoading ? (
                  <div className="py-12 flex items-center justify-center gap-2 text-sm" style={{ color: 'var(--text-muted, #64748b)' }}>
                    <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                    Đang tải danh sách phiếu cần chấm...
                  </div>
                ) : assignedForms.length === 0 ? (
                  <div className="py-12 text-center space-y-2">
                    <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-500 opacity-70" />
                    <p className="text-sm font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                      Hiện không có phiếu nào cần chấm.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr
                          className="border-b"
                          style={{
                            backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                            borderColor: 'var(--border-color, #e2e8f0)',
                            color: 'var(--text-secondary, #475569)',
                          }}
                        >
                          <th className="px-4 py-3 font-bold">Nhân viên</th>
                          <th className="px-4 py-3 font-bold">Phòng ban</th>
                          <th className="px-4 py-3 font-bold">Kỳ đánh giá</th>
                          <th className="px-4 py-3 font-bold">Nhóm</th>
                          <th className="px-4 py-3 font-bold">Hạn chấm</th>
                          <th className="px-4 py-3 font-bold">Trạng thái</th>
                          <th className="px-4 py-3 font-bold text-right">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody>
                        {assignedForms.map((f) => {
                          const isSubmitted = f.status === 'Đã nộp';
                          return (
                            <tr
                              key={f.id}
                              className="border-b last:border-b-0"
                              style={{ borderColor: 'var(--border-color, #e2e8f0)' }}
                            >
                              <td className="px-4 py-3">
                                <div className="font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                                  {f.full_name}
                                </div>
                                <div className="text-[11px]" style={{ color: 'var(--text-muted, #64748b)' }}>
                                  {f.employee_code ? `${f.employee_code} · ` : ''}
                                  {f.position || '—'}
                                </div>
                              </td>
                              <td className="px-4 py-3" style={{ color: 'var(--text-secondary, #475569)' }}>
                                {f.department || '—'}
                              </td>
                              <td className="px-4 py-3 font-medium" style={{ color: 'var(--text-primary, #0f172a)' }}>
                                {f.period_name || `Kỳ #${f.period_id}`}
                              </td>
                              <td className="px-4 py-3" style={{ color: 'var(--text-secondary, #475569)' }}>
                                {EVALUATOR_TYPE_LABELS[f.evaluator_type] || f.evaluator_type}
                              </td>
                              <td className="px-4 py-3" style={{ color: 'var(--text-secondary, #475569)' }}>
                                {f.period_deadline || '—'}
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                                    FORM_STATUS_BADGE[f.status] || ''
                                  }`}
                                >
                                  {f.status}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setGradingFormId(f.id);
                                    setGradingReadOnly(false);
                                  }}
                                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                                    isSubmitted
                                      ? 'border'
                                      : 'bg-blue-600 hover:bg-blue-700 text-white'
                                  }`}
                                  style={
                                    isSubmitted
                                      ? {
                                          borderColor: 'var(--border-color, #cbd5e1)',
                                          color: 'var(--text-primary, #0f172a)',
                                        }
                                      : undefined
                                  }
                                >
                                  {isSubmitted ? (
                                    <>
                                      <Eye className="w-3.5 h-3.5" />
                                      Xem chi tiết
                                    </>
                                  ) : (
                                    <>
                                      <ClipboardEdit className="w-3.5 h-3.5" />
                                      Chấm điểm
                                    </>
                                  )}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ================= MODAL: TẠO / SỬA KỲ ĐÁNH GIÁ ================= */}
      {periodModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            className="w-full max-w-lg rounded-2xl border shadow-2xl overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-surface, #ffffff)',
              borderColor: 'var(--border-color, #e2e8f0)',
              color: 'var(--text-primary, #0f172a)',
            }}
          >
            <div
              className="px-5 py-4 border-b flex items-center justify-between"
              style={{
                backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                borderColor: 'var(--border-color, #e2e8f0)',
              }}
            >
              <h3 className="text-sm font-bold">
                {editingPeriod ? 'Chỉnh sửa kỳ đánh giá (Nháp)' : 'Tạo kỳ đánh giá hiệu suất mới'}
              </h3>
              <button type="button" onClick={() => setPeriodModalOpen(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSavePeriod} className="p-5 space-y-4 text-xs">
              <div>
                <label className="font-bold block mb-1">Tên kỳ đánh giá *</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={100}
                  value={formPeriod.name}
                  onChange={(e) => setFormPeriod({ ...formPeriod, name: e.target.value })}
                  placeholder="VD: Đánh giá hiệu suất Quý 1/2026"
                  className="w-full px-3 py-2 rounded-lg border"
                  style={{
                    backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
                    borderColor: 'var(--border-color, #cbd5e1)',
                    color: 'var(--text-primary, #0f172a)',
                  }}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">Loại kỳ *</label>
                  <select
                    value={formPeriod.period_type}
                    onChange={(e) => setFormPeriod({ ...formPeriod, period_type: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border"
                    style={{
                      backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
                      borderColor: 'var(--border-color, #cbd5e1)',
                      color: 'var(--text-primary, #0f172a)',
                    }}
                  >
                    {(config?.period_types || ['Tháng', 'Quý', '6 tháng', 'Năm']).map((pt) => (
                      <option key={pt} value={pt}>
                        {pt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Phạm vi *</label>
                  <select
                    value={formPeriod.scope_type}
                    onChange={(e) =>
                      setFormPeriod({
                        ...formPeriod,
                        scope_type: e.target.value as ScopeType,
                        scope_value: e.target.value === 'all' ? '' : formPeriod.scope_value,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border"
                    style={{
                      backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
                      borderColor: 'var(--border-color, #cbd5e1)',
                      color: 'var(--text-primary, #0f172a)',
                    }}
                  >
                    <option value="all">Toàn công ty</option>
                    <option value="department">Một phòng ban</option>
                  </select>
                </div>
              </div>

              {formPeriod.scope_type === 'department' && (
                <div>
                  <label className="font-bold block mb-1">Chọn phòng ban *</label>
                  <select
                    required
                    value={formPeriod.scope_value || ''}
                    onChange={(e) => setFormPeriod({ ...formPeriod, scope_value: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border"
                    style={{
                      backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
                      borderColor: 'var(--border-color, #cbd5e1)',
                      color: 'var(--text-primary, #0f172a)',
                    }}
                  >
                    <option value="">-- Chọn phòng ban --</option>
                    {departments.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-bold block mb-1">Ngày bắt đầu *</label>
                  <input
                    type="date"
                    required
                    value={formPeriod.start_date}
                    onChange={(e) => setFormPeriod({ ...formPeriod, start_date: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg border"
                    style={{
                      backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
                      borderColor: 'var(--border-color, #cbd5e1)',
                      color: 'var(--text-primary, #0f172a)',
                    }}
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Ngày kết thúc *</label>
                  <input
                    type="date"
                    required
                    value={formPeriod.end_date}
                    onChange={(e) => setFormPeriod({ ...formPeriod, end_date: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg border"
                    style={{
                      backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
                      borderColor: 'var(--border-color, #cbd5e1)',
                      color: 'var(--text-primary, #0f172a)',
                    }}
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Hạn chấm *</label>
                  <input
                    type="date"
                    required
                    value={formPeriod.deadline}
                    onChange={(e) => setFormPeriod({ ...formPeriod, deadline: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg border"
                    style={{
                      backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
                      borderColor: 'var(--border-color, #cbd5e1)',
                      color: 'var(--text-primary, #0f172a)',
                    }}
                  />
                </div>
              </div>

              {periodFormError && (
                <div className="p-3 rounded-lg border border-rose-300 bg-rose-500/10 text-rose-600 font-medium">
                  {periodFormError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPeriodModalOpen(false)}
                  className="px-4 py-2 rounded-lg border font-semibold cursor-pointer"
                  style={{ borderColor: 'var(--border-color, #cbd5e1)' }}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingPeriod}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {savingPeriod && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingPeriod ? 'Lưu thay đổi' : 'Tạo kỳ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: XÁC NHẬN MỞ CHẤM ================= */}
      {confirmOpenPeriod && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            className="w-full max-w-md rounded-2xl border shadow-2xl p-5 space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface, #ffffff)',
              borderColor: 'var(--border-color, #e2e8f0)',
              color: 'var(--text-primary, #0f172a)',
            }}
          >
            <h3 className="text-base font-bold">Xác nhận mở chấm kỳ đánh giá?</h3>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary, #475569)' }}>
              Kỳ <strong>{confirmOpenPeriod.name}</strong> sẽ chuyển sang trạng thái <strong>Mở chấm</strong>. Hệ thống
              sẽ tự động tạo phiếu cho các nhân viên đủ điều kiện, lưu cấu hình tiêu chí hiện tại và gửi thông báo tới
              người chấm.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={openingPeriod}
                onClick={() => setConfirmOpenPeriod(null)}
                className="px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
                style={{ borderColor: 'var(--border-color, #cbd5e1)' }}
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={openingPeriod}
                onClick={handleConfirmOpenPeriod}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {openingPeriod && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Xác nhận mở chấm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: BÁO CÁO SAU KHI MỞ CHẤM ================= */}
      {openReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            className="w-full max-w-2xl max-h-[85vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-surface, #ffffff)',
              borderColor: 'var(--border-color, #e2e8f0)',
              color: 'var(--text-primary, #0f172a)',
            }}
          >
            <div
              className="px-5 py-4 border-b flex items-center justify-between"
              style={{
                backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                borderColor: 'var(--border-color, #e2e8f0)',
              }}
            >
              <h3 className="text-sm font-bold text-emerald-600 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                Kết quả mở chấm kỳ đánh giá
              </h3>
              <button type="button" onClick={() => setOpenReport(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <p className="font-semibold text-sm">{openReport.message}</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl border" style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
                  <div style={{ color: 'var(--text-muted, #64748b)' }}>Phiếu đã tạo</div>
                  <div className="text-xl font-extrabold text-blue-600 mt-0.5">{openReport.created_count}</div>
                </div>
                <div className="p-3 rounded-xl border" style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
                  <div style={{ color: 'var(--text-muted, #64748b)' }}>Trưởng phòng chấm</div>
                  <div className="text-xl font-extrabold mt-0.5">{openReport.by_evaluator_type.head}</div>
                </div>
                <div className="p-3 rounded-xl border" style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
                  <div style={{ color: 'var(--text-muted, #64748b)' }}>Nhóm HR chấm</div>
                  <div className="text-xl font-extrabold mt-0.5">{openReport.by_evaluator_type.hr}</div>
                </div>
                <div className="p-3 rounded-xl border" style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
                  <div style={{ color: 'var(--text-muted, #64748b)' }}>Admin chấm</div>
                  <div className="text-xl font-extrabold mt-0.5">{openReport.by_evaluator_type.admin}</div>
                </div>
              </div>

              <div>
                <h4 className="font-bold mb-2">
                  Nhân viên không tạo phiếu ({openReport.excluded.length})
                </h4>
                {openReport.excluded.length === 0 ? (
                  <p style={{ color: 'var(--text-muted, #64748b)' }}>Không có nhân viên nào bị loại.</p>
                ) : (
                  <div className="max-h-56 overflow-y-auto rounded-xl border" style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr
                          className="border-b"
                          style={{
                            backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                            borderColor: 'var(--border-color, #e2e8f0)',
                          }}
                        >
                          <th className="px-3 py-2 font-bold">Họ tên</th>
                          <th className="px-3 py-2 font-bold">Phòng ban</th>
                          <th className="px-3 py-2 font-bold">Lý do không tạo phiếu</th>
                        </tr>
                      </thead>
                      <tbody>
                        {openReport.excluded.map((ex) => (
                          <tr
                            key={ex.employee_id}
                            className="border-b last:border-b-0"
                            style={{ borderColor: 'var(--border-color, #e2e8f0)' }}
                          >
                            <td className="px-3 py-2 font-semibold">{ex.full_name}</td>
                            <td className="px-3 py-2">{ex.department || '—'}</td>
                            <td className="px-3 py-2 text-amber-700">{ex.reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
            <div
              className="px-5 py-3 border-t flex justify-end"
              style={{
                backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                borderColor: 'var(--border-color, #e2e8f0)',
              }}
            >
              <button
                type="button"
                onClick={() => setOpenReport(null)}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
              >
                Đóng báo cáo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: XÓA KỲ NHÁP ================= */}
      {confirmDeletePeriod && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            className="w-full max-w-md rounded-2xl border shadow-2xl p-5 space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface, #ffffff)',
              borderColor: 'var(--border-color, #e2e8f0)',
              color: 'var(--text-primary, #0f172a)',
            }}
          >
            <h3 className="text-base font-bold text-rose-600">Xóa kỳ đánh giá nháp?</h3>
            <p className="text-xs" style={{ color: 'var(--text-secondary, #475569)' }}>
              Bạn chắc chắn muốn xóa kỳ <strong>{confirmDeletePeriod.name}</strong>? Thao tác này không thể hoàn tác.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingPeriod}
                onClick={() => setConfirmDeletePeriod(null)}
                className="px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
                style={{ borderColor: 'var(--border-color, #cbd5e1)' }}
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={deletingPeriod}
                onClick={handleDeletePeriod}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {deletingPeriod && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Xóa kỳ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: CHỐT KỲ (ADMIN ONLY) ================= */}
      {confirmFinalizePeriod && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            className="w-full max-w-md rounded-2xl border shadow-2xl p-5 space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface, #ffffff)',
              borderColor: 'var(--border-color, #e2e8f0)',
              color: 'var(--text-primary, #0f172a)',
            }}
          >
            <h3 className="text-base font-bold">Xác nhận chốt kỳ đánh giá?</h3>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary, #475569)' }}>
              Sau khi chốt kỳ <strong>{confirmFinalizePeriod.name}</strong>, toàn bộ phiếu sẽ bị khóa và kết quả sẽ
              được công bố tới từng nhân viên.
            </p>
            {finalizeUnfinishedCount !== null && finalizeUnfinishedCount > 0 ? (
              <div className="p-3 rounded-xl border border-amber-400 bg-amber-500/10 text-xs space-y-1.5">
                <div className="font-bold text-amber-700">
                  Cảnh báo: Còn {finalizeUnfinishedCount} phiếu chưa hoàn thành!
                </div>
                {finalizeUnfinishedByDept.length > 0 && (
                  <ul className="list-disc pl-4 space-y-0.5 text-amber-700">
                    {finalizeUnfinishedByDept.map((d) => (
                      <li key={d.department}>
                        {d.department}: {d.count} phiếu chưa xong
                      </li>
                    ))}
                  </ul>
                )}
                <p style={{ color: 'var(--text-secondary, #475569)' }}>
                  Cần hoàn tất chấm hoặc đánh dấu Bỏ qua tất cả phiếu trước khi chốt kỳ.
                </p>
              </div>
            ) : finalizeUnfinishedCount === 0 ? (
              <div className="p-3 rounded-xl border border-emerald-400 bg-emerald-500/10 text-xs text-emerald-700 font-semibold">
                Tất cả phiếu đã hoàn thành (Đã nộp hoặc Bỏ qua). Sẵn sàng chốt kỳ!
              </div>
            ) : null}

            {/* Chọn tháng áp dụng thưởng KPI vào bảng lương */}
            <div
              className="p-3.5 rounded-xl border space-y-2.5 text-xs"
              style={{
                backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                borderColor: 'var(--border-color, #e2e8f0)',
              }}
            >
              <label className="flex items-center gap-2 font-bold cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={applyToPayroll}
                  onChange={(e) => setApplyToPayroll(e.target.checked)}
                  className="w-4 h-4 rounded"
                />
                <span>Áp dụng thưởng KPI vào bảng lương tháng</span>
              </label>
              {applyToPayroll ? (
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <div>
                    <label className="text-[11px] block mb-1" style={{ color: 'var(--text-muted, #64748b)' }}>
                      Tháng lương
                    </label>
                    <select
                      value={applyPayrollMonth}
                      onChange={(e) => setApplyPayrollMonth(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg border font-semibold"
                      style={{
                        backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
                        borderColor: 'var(--border-color, #cbd5e1)',
                        color: 'var(--text-primary, #0f172a)',
                      }}
                    >
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                        <option key={m} value={m}>
                          Tháng {String(m).padStart(2, '0')}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] block mb-1" style={{ color: 'var(--text-muted, #64748b)' }}>
                      Năm
                    </label>
                    <select
                      value={applyPayrollYear}
                      onChange={(e) => setApplyPayrollYear(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg border font-semibold"
                      style={{
                        backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
                        borderColor: 'var(--border-color, #cbd5e1)',
                        color: 'var(--text-primary, #0f172a)',
                      }}
                    >
                      {yearOptions.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <p className="text-[11px]" style={{ color: 'var(--text-muted, #64748b)' }}>
                  Không áp dụng vào lương (chỉ chốt kết quả đánh giá).
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={finalizing}
                onClick={() => setConfirmFinalizePeriod(null)}
                className="px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
                style={{ borderColor: 'var(--border-color, #cbd5e1)' }}
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={finalizing || (finalizeUnfinishedCount !== null && finalizeUnfinishedCount > 0)}
                onClick={handleFinalizePeriod}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {finalizing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Chốt kỳ ngay
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: MỞ LẠI KỲ (ADMIN ONLY) ================= */}
      {reopenPeriodTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            className="w-full max-w-md rounded-2xl border shadow-2xl p-5 space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface, #ffffff)',
              borderColor: 'var(--border-color, #e2e8f0)',
              color: 'var(--text-primary, #0f172a)',
            }}
          >
            <h3 className="text-base font-bold">Mở lại kỳ đánh giá</h3>
            <p className="text-xs" style={{ color: 'var(--text-secondary, #475569)' }}>
              Kỳ <strong>{reopenPeriodTarget.name}</strong> sẽ chuyển từ <strong>Đã chốt</strong> về{' '}
              <strong>Mở chấm</strong>. Vui lòng nhập lý do bắt buộc.
            </p>
            <textarea
              rows={3}
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              placeholder="Nhập lý do mở lại kỳ đánh giá..."
              className="w-full px-3 py-2 rounded-lg border text-xs"
              style={{
                backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
                borderColor: 'var(--border-color, #cbd5e1)',
                color: 'var(--text-primary, #0f172a)',
              }}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={reopening}
                onClick={() => setReopenPeriodTarget(null)}
                className="px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
                style={{ borderColor: 'var(--border-color, #cbd5e1)' }}
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={reopening || !reopenReason.trim()}
                onClick={handleReopenPeriod}
                className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {reopening && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Xác nhận mở lại
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: PHÂN CÔNG LẠI ================= */}
      {reassignTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            className="w-full max-w-md rounded-2xl border shadow-2xl p-5 space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface, #ffffff)',
              borderColor: 'var(--border-color, #e2e8f0)',
              color: 'var(--text-primary, #0f172a)',
            }}
          >
            <h3 className="text-base font-bold">Phân công lại người chấm</h3>
            <p className="text-xs" style={{ color: 'var(--text-secondary, #475569)' }}>
              Nhân viên: <strong>{reassignTarget.full_name}</strong> ({reassignTarget.department})
            </p>
            <div className="space-y-2 text-xs">
              <label className="font-bold block">Chọn nhóm người chấm mới:</label>
              <select
                value={reassignEvalType}
                onChange={(e) => setReassignEvalType(e.target.value as 'hr' | 'head')}
                className="w-full px-3 py-2 rounded-lg border"
                style={{
                  backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
                  borderColor: 'var(--border-color, #cbd5e1)',
                  color: 'var(--text-primary, #0f172a)',
                }}
              >
                <option value="hr">Nhóm HR chấm</option>
                <option value="head">Trưởng phòng hiện tại chấm</option>
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={reassigning}
                onClick={() => setReassignTarget(null)}
                className="px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
                style={{ borderColor: 'var(--border-color, #cbd5e1)' }}
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={reassigning}
                onClick={handleReassignSubmit}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {reassigning && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Lưu phân công
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: BỎ QUA PHIẾU ================= */}
      {skipTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            className="w-full max-w-md rounded-2xl border shadow-2xl p-5 space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface, #ffffff)',
              borderColor: 'var(--border-color, #e2e8f0)',
              color: 'var(--text-primary, #0f172a)',
            }}
          >
            <h3 className="text-base font-bold text-rose-600">Bỏ qua phiếu đánh giá</h3>
            <p className="text-xs" style={{ color: 'var(--text-secondary, #475569)' }}>
              Phiếu của <strong>{skipTarget.full_name}</strong> sẽ được đánh dấu Bỏ qua (có thể khôi phục khi kỳ còn mở).
            </p>
            <textarea
              rows={3}
              value={skipReason}
              onChange={(e) => setSkipReason(e.target.value)}
              placeholder="Nhập lý do bỏ qua phiếu (bắt buộc)..."
              className="w-full px-3 py-2 rounded-lg border text-xs"
              style={{
                backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
                borderColor: 'var(--border-color, #cbd5e1)',
                color: 'var(--text-primary, #0f172a)',
              }}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={skipping}
                onClick={() => setSkipTarget(null)}
                className="px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
                style={{ borderColor: 'var(--border-color, #cbd5e1)' }}
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={skipping || !skipReason.trim()}
                onClick={handleSkipSubmit}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {skipping && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Xác nhận bỏ qua
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= SHARED GRADING MODAL ================= */}
      {gradingFormId !== null && (
        <PerformanceGradingModal
          formId={gradingFormId}
          forceReadOnly={gradingReadOnly}
          onClose={() => setGradingFormId(null)}
          onSaved={() => {
            if (activeTab === 'assigned') void loadAssignedForms();
            if (activeTab === 'progress' && selectedPeriodId !== null) {
              void loadProgressAndForms(selectedPeriodId, formsOffset);
            }
          }}
        />
      )}
    </div>
  );
};
