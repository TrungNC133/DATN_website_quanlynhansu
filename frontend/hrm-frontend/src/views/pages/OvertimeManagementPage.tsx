import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Timer,
  CheckCircle2,
  XCircle,
  Clock,
  Filter,
  Search,
  Building2,
  AlertTriangle,
  Check,
  X,
  ChevronRight,
  ShieldCheck,
  Calendar,
  Plus,
  Trash2,
  Ban,
} from 'lucide-react';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { AuthModel } from '../../models/auth.model';
import { resolveUserRole } from '../components/auth/ProtectedRoute';
import { OvertimeModel } from '../../models/overtime.model';
import {
  HolidayItem,
  OvertimeConfigInfo,
  OvertimeRequest,
} from '../../types/overtime.types';

interface OvertimeManagementPageProps {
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

export const OvertimeManagementPage: React.FC<OvertimeManagementPageProps> = ({ onNavigate }) => {
  const currentUser = AuthModel.getCurrentUser();
  const isAdmin = resolveUserRole(currentUser) === 'Admin';
  const now = new Date();

  const [statusFilter, setStatusFilter] = useState<string>('Tất cả');
  const [deptFilter, setDeptFilter] = useState<string>('Tất cả');
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [searchTerm, setSearchTerm] = useState<string>('');

  const [requests, setRequests] = useState<OvertimeRequest[]>([]);
  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
  const [config, setConfig] = useState<OvertimeConfigInfo | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [actionLoading, setActionLoading] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Modal duyệt / từ chối
  const [reviewModal, setReviewModal] = useState<{
    open: boolean;
    mode: 'approve' | 'reject';
    req: OvertimeRequest | null;
  }>({ open: false, mode: 'approve', req: null });
  const [approvedHoursInput, setApprovedHoursInput] = useState<string>('');
  const [reviewNoteInput, setReviewNoteInput] = useState<string>('');

  // Form thêm ngày lễ (Admin)
  const [newHolidayDate, setNewHolidayDate] = useState<string>('');
  const [newHolidayName, setNewHolidayName] = useState<string>('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [reqs, hols, cfg] = await Promise.all([
        OvertimeModel.listAllRequests({
          status: statusFilter,
          month: selectedMonth,
          year: selectedYear,
          department: deptFilter,
        }),
        OvertimeModel.listHolidays(selectedYear),
        OvertimeModel.getConfig(),
      ]);
      setRequests(reqs);
      setHolidays(hols);
      setConfig(cfg);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Không thể tải danh sách tăng ca' });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, selectedMonth, selectedYear, deptFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredRequests = useMemo(() => {
    const kw = searchTerm.trim().toLowerCase();
    if (!kw) return requests;
    return requests.filter(
      (r) =>
        r.full_name.toLowerCase().includes(kw) ||
        r.employee_code.toLowerCase().includes(kw) ||
        r.department.toLowerCase().includes(kw) ||
        r.reason.toLowerCase().includes(kw)
    );
  }, [requests, searchTerm]);

  const stats = useMemo(() => {
    return {
      total: requests.length,
      pending: requests.filter((r) => r.status === 'Pending').length,
      approved: requests.filter((r) => r.status === 'Approved').length,
      rejected: requests.filter((r) => r.status === 'Rejected').length,
    };
  }, [requests]);

  const openApproveModal = (req: OvertimeRequest) => {
    setApprovedHoursInput(String(req.requested_hours));
    setReviewNoteInput('');
    setReviewModal({ open: true, mode: 'approve', req });
  };

  const openRejectModal = (req: OvertimeRequest) => {
    setReviewNoteInput('');
    setReviewModal({ open: true, mode: 'reject', req });
  };

  const handleConfirmReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewModal.req) return;
    setActionLoading(true);
    setFeedback(null);
    try {
      if (reviewModal.mode === 'approve') {
        const res = await OvertimeModel.approveRequest(reviewModal.req.id, {
          approved_hours: Number(approvedHoursInput),
          review_note: reviewNoteInput.trim() || undefined,
        });
        setFeedback({ type: 'success', text: res.message });
      } else {
        const res = await OvertimeModel.rejectRequest(reviewModal.req.id, reviewNoteInput.trim());
        setFeedback({ type: 'success', text: res.message });
      }
      setReviewModal({ open: false, mode: 'approve', req: null });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Thao tác xử lý đơn thất bại' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHolidayDate || !newHolidayName.trim()) return;
    setActionLoading(true);
    setFeedback(null);
    try {
      const res = await OvertimeModel.createHoliday(newHolidayDate, newHolidayName.trim());
      setFeedback({ type: 'success', text: res.message });
      setNewHolidayDate('');
      setNewHolidayName('');
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Thêm ngày lễ thất bại' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteHoliday = async (id: number) => {
    if (!window.confirm('Xóa ngày lễ này khỏi danh sách?')) return;
    setActionLoading(true);
    try {
      const res = await OvertimeModel.deleteHoliday(id);
      setFeedback({ type: 'success', text: res.message });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Xóa ngày lễ thất bại' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleSeedVnHolidays = async () => {
    setActionLoading(true);
    setFeedback(null);
    try {
      const res = await OvertimeModel.seedVnHolidays(selectedYear);
      setFeedback({ type: 'success', text: res.message });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Tạo nhanh ngày lễ VN thất bại' });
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

  return (
    <div className="min-h-screen flex flex-col font-sans bg-slate-100">
      <Header />
      <div className="flex flex-1">
        <Sidebar activeTab="overtime" onNavigate={onNavigate} />

        <main className="flex-1 p-6 space-y-5 max-w-[calc(100vw-15rem)] overflow-y-auto">
          <div className="flex items-center space-x-2 text-xs text-slate-500 font-medium">
            <span
              onClick={() => onNavigate && onNavigate('employees')}
              className="hover:text-indigo-600 cursor-pointer"
            >
              Trang quản trị
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-800 font-bold">Quản lý Tăng ca & Ngày lễ</span>
          </div>

          {/* Banner */}
          <div className="bg-gradient-to-r from-[#132968] via-[#1e3a8a] to-[#0284c7] rounded-2xl p-6 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center space-x-4">
              <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center border border-white/20">
                <Timer className="w-7 h-7 text-white" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-wide">
                  DUYỆT ĐƠN TĂNG CA & NGÀY LỄ
                </h1>
                <p className="text-xs sm:text-sm text-sky-100 mt-1">
                  Đối chiếu giờ chấm công thực tế, duyệt giờ tăng ca và liên kết trực tiếp vào Bảng lương
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 bg-white/10 px-3.5 py-2 rounded-xl border border-white/15 text-xs">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span className="font-semibold">Quyền hạn: Admin / HR</span>
            </div>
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
              <p className="text-xs text-slate-500 font-semibold uppercase">Tổng đơn kỳ này</p>
              <p className="text-2xl font-extrabold text-slate-800 mt-1">{stats.total}</p>
            </div>
            <div className="bg-amber-50 rounded-2xl p-4 border border-amber-200 shadow-xs">
              <p className="text-xs text-amber-800 font-bold uppercase">Chờ phê duyệt</p>
              <p className="text-2xl font-extrabold text-amber-900 mt-1">{stats.pending}</p>
            </div>
            <div className="bg-emerald-50 rounded-2xl p-4 border border-emerald-200 shadow-xs">
              <p className="text-xs text-emerald-800 font-bold uppercase">Đã phê duyệt</p>
              <p className="text-2xl font-extrabold text-emerald-900 mt-1">{stats.approved}</p>
            </div>
            <div className="bg-rose-50 rounded-2xl p-4 border border-rose-200 shadow-xs">
              <p className="text-xs text-rose-800 font-bold uppercase">Đã từ chối</p>
              <p className="text-2xl font-extrabold text-rose-900 mt-1">{stats.rejected}</p>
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
                placeholder="Tìm tên nhân viên, mã NV..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full text-xs focus:outline-none"
              />
            </div>
          </div>

          {/* Bảng danh sách đơn */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 whitespace-nowrap">
                    <th className="py-3 px-4">Nhân viên</th>
                    <th className="py-3 px-4">Ngày & Loại</th>
                    <th className="py-3 px-4 text-center">Đăng ký / Duyệt</th>
                    <th className="py-3 px-4 text-center">Chấm công & Giờ thực tế</th>
                    <th className="py-3 px-4 text-center">Tổng OT tháng</th>
                    <th className="py-3 px-4">Lý do / Ghi chú</th>
                    <th className="py-3 px-4 text-center">Trạng thái</th>
                    <th className="py-3 px-4 text-center">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-400">
                        Đang tải danh sách đơn tăng ca...
                      </td>
                    </tr>
                  ) : filteredRequests.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-400">
                        Không có đơn tăng ca nào phù hợp bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    filteredRequests.map((req) => {
                      const isOwn =
                        (req.owner_user_id != null &&
                          currentUser?.id != null &&
                          Number(req.owner_user_id) === Number(currentUser.id)) ||
                        Boolean(
                          currentUser?.employee_name &&
                            req.full_name.trim() === currentUser.employee_name.trim()
                        );
                      const ownerIsHrOrAdmin =
                        req.owner_role_id === 1 ||
                        req.owner_role_id === 2 ||
                        req.owner_role_name === 'Admin' ||
                        req.owner_role_name === 'HR';
                      const hrBlocked = !isAdmin && ownerIsHrOrAdmin;
                      const canApprove =
                        req.status === 'Pending' && !req.is_period_finalized && !isOwn && !hrBlocked;
                      const canReject =
                        (req.status === 'Pending' || req.status === 'Approved') &&
                        !req.is_period_finalized &&
                        !isOwn &&
                        !hrBlocked;

                      return (
                        <tr key={req.id} className="hover:bg-sky-50/40">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-bold text-slate-900">{req.full_name}</div>
                            <div className="text-[10px] text-slate-400">
                              {req.employee_code} • {req.department}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-mono font-bold text-slate-800">
                              {formatDateDMY(req.work_date)}
                            </div>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 font-semibold">
                              {req.ot_type}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center font-mono whitespace-nowrap">
                            <strong>{req.requested_hours}h</strong>
                            {req.approved_hours !== null && (
                              <span className="text-emerald-700 font-bold">
                                {' '}
                                / {req.approved_hours}h
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center font-mono whitespace-nowrap">
                            {req.check_in_time ? (
                              <div>
                                <span>
                                  {req.check_in_time.slice(0, 5)} -{' '}
                                  {req.check_out_time ? req.check_out_time.slice(0, 5) : '--:--'}
                                </span>
                                <div className="text-[11px] font-bold text-sky-700">
                                  Thực tế: {req.actual_hours}h
                                </div>
                              </div>
                            ) : (
                              <span className="text-rose-600 font-semibold">Thiếu chấm công</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono font-bold ${
                                req.over_monthly_limit
                                  ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {req.over_monthly_limit && (
                                <AlertTriangle className="w-3 h-3 text-rose-600" />
                              )}
                              {req.monthly_approved_hours ?? 0}h
                            </span>
                          </td>
                          <td className="py-3 px-4 max-w-xs">
                            <div className="text-slate-700">{req.reason || '-'}</div>
                            {req.review_note && (
                              <div
                                className={`text-[11px] mt-0.5 ${
                                  req.review_note === 'Admin tự duyệt'
                                    ? 'text-indigo-600 font-semibold'
                                    : 'text-rose-600'
                                }`}
                              >
                                Ghi chú ({req.reviewer_name || 'HR'}): {req.review_note}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            <div className="flex flex-col items-center gap-1">
                              {renderStatusTag(req.status)}
                              {req.review_note === 'Admin tự duyệt' && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                                  Admin tự duyệt
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            {req.is_period_finalized ? (
                              <span className="text-[11px] text-slate-400">Kỳ đã chốt</span>
                            ) : isOwn ? (
                              <span className="text-[11px] text-slate-400">Đơn của bạn</span>
                            ) : hrBlocked ? (
                              <span className="text-[11px] text-amber-600 font-semibold">
                                Chỉ Admin duyệt
                              </span>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                {canApprove && (
                                  <button
                                    type="button"
                                    onClick={() => openApproveModal(req)}
                                    className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Check className="w-3 h-3" />
                                    <span>Duyệt</span>
                                  </button>
                                )}
                                {canReject && (
                                  <button
                                    type="button"
                                    onClick={() => openRejectModal(req)}
                                    className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <X className="w-3 h-3" />
                                    <span>Từ chối</span>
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

          {/* Khối nhỏ Quản lý Ngày lễ */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-sky-600" />
                  <span>Danh sách Ngày lễ năm {selectedYear}</span>
                </h2>
                <p className="text-[11px] text-slate-500">
                  Ngày lễ T2–T7 tự cộng 1 công có lương; tăng ca ngày lễ áp dụng hệ số ngày lễ.
                </p>
              </div>
              {isAdmin && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={handleSeedVnHolidays}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Tạo nhanh ngày lễ VN {selectedYear}</span>
                  </button>
                  <form onSubmit={handleAddHoliday} className="flex flex-wrap items-center gap-2">
                    <input
                      type="date"
                      required
                      value={newHolidayDate}
                      onChange={(e) => setNewHolidayDate(e.target.value)}
                      className="px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Tên ngày lễ (VD: Quốc khánh 2/9)"
                      value={newHolidayName}
                      onChange={(e) => setNewHolidayName(e.target.value)}
                      className="px-3 py-1.5 border border-slate-300 rounded-lg w-52"
                    />
                    <button
                      type="submit"
                      disabled={actionLoading}
                      className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Thêm</span>
                    </button>
                  </form>
                </div>
              )}
            </div>

            {holidays.length === 0 ? (
              <p className="text-xs text-slate-400">Chưa có ngày lễ nào trong năm {selectedYear}.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {holidays.map((h) => (
                  <div
                    key={h.id}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-sky-50 border border-sky-200 text-xs"
                  >
                    <span className="font-mono font-bold text-sky-900">{formatDateDMY(h.date)}</span>
                    <span className="text-slate-700 font-semibold">{h.name}</span>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => handleDeleteHoliday(h.id)}
                        className="text-rose-500 hover:text-rose-700 cursor-pointer"
                        title="Xóa ngày lễ"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Modal Duyệt / Từ chối */}
      {reviewModal.open && reviewModal.req && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div
              className={`px-5 py-4 text-white flex items-center justify-between ${
                reviewModal.mode === 'approve' ? 'bg-emerald-600' : 'bg-rose-600'
              }`}
            >
              <h3 className="text-sm font-bold">
                {reviewModal.mode === 'approve' ? 'Phê duyệt đơn tăng ca' : 'Từ chối đơn tăng ca'}
              </h3>
              <button
                type="button"
                onClick={() => setReviewModal({ open: false, mode: 'approve', req: null })}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmReview} className="p-5 space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div>
                  <strong>{reviewModal.req.full_name}</strong> ({reviewModal.req.department})
                </div>
                <div>
                  Ngày: <strong className="font-mono">{formatDateDMY(reviewModal.req.work_date)}</strong> •{' '}
                  {reviewModal.req.ot_type}
                </div>
                <div>
                  Đăng ký: <strong>{reviewModal.req.requested_hours}h</strong> | Thực tế chấm công:{' '}
                  <strong>{reviewModal.req.actual_hours}h</strong>
                </div>
              </div>

              {reviewModal.mode === 'approve' && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Số giờ phê duyệt (không vượt quá {reviewModal.req.requested_hours}h)
                  </label>
                  <input
                    type="number"
                    required
                    min={config?.ot_rounding_step_hours ?? 0.5}
                    max={reviewModal.req.requested_hours}
                    step={config?.ot_rounding_step_hours ?? 0.5}
                    value={approvedHoursInput}
                    onChange={(e) => setApprovedHoursInput(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold"
                  />
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {reviewModal.mode === 'reject' ? (
                    <>
                      Lý do từ chối <span className="text-rose-500">*</span>
                    </>
                  ) : (
                    'Ghi chú (tùy chọn)'
                  )}
                </label>
                <textarea
                  rows={3}
                  required={reviewModal.mode === 'reject'}
                  value={reviewNoteInput}
                  onChange={(e) => setReviewNoteInput(e.target.value)}
                  placeholder={
                    reviewModal.mode === 'reject'
                      ? 'Nhập lý do từ chối đơn tăng ca...'
                      : 'Ghi chú cho nhân viên...'
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setReviewModal({ open: false, mode: 'approve', req: null })}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className={`px-4 py-2 rounded-lg text-white font-bold cursor-pointer disabled:opacity-50 ${
                    reviewModal.mode === 'approve'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {actionLoading
                    ? 'Đang xử lý...'
                    : reviewModal.mode === 'approve'
                    ? 'Xác nhận duyệt'
                    : 'Xác nhận từ chối'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
