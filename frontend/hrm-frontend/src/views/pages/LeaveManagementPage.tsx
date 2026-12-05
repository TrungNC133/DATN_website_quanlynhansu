import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Palmtree,
  CheckCircle2,
  XCircle,
  Clock,
  Filter,
  Search,
  Building2,
  Calendar,
  AlertCircle,
  Check,
  X,
  UserCheck,
  FileText,
  CalendarRange,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { LeaveModel } from '../../models/leave.model';
import { AuthModel } from '../../models/auth.model';
import { resolveUserRole } from '../components/auth/ProtectedRoute';
import { LeaveRequest, LeaveRequestsStats } from '../../types/leave.types';
import { UserAccount } from '../../types/user.types';

interface LeaveManagementPageProps {
  onNavigate?: (tab: string) => void;
}

export const LeaveManagementPage: React.FC<LeaveManagementPageProps> = ({ onNavigate }) => {
  const [currentUser] = useState<UserAccount | null>(() => AuthModel.getCurrentUser());
  const isAdmin = resolveUserRole(currentUser) === 'Admin';
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [stats, setStats] = useState<LeaveRequestsStats>({
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    cancelled: 0,
  });
  const [availableYears, setAvailableYears] = useState<number[]>([]);
  const [availableDepts, setAvailableDepts] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<number | null>(null);

  // Filters (tất cả gửi lên backend, mặc định 'Tất cả')
  const [statusFilter, setStatusFilter] = useState<string>('Tất cả');
  const [deptFilter, setDeptFilter] = useState<string>('Tất cả');
  const [monthFilter, setMonthFilter] = useState<string>('Tất cả');
  const [yearFilter, setYearFilter] = useState<string>('Tất cả');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [debouncedKeyword, setDebouncedKeyword] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const pageSize = 50;

  // Toast / Feedback
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Modal confirm action
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    type: 'approve' | 'reject';
    request: LeaveRequest | null;
  }>({
    isOpen: false,
    type: 'approve',
    request: null,
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedKeyword(searchTerm.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await LeaveModel.getAllLeaveRequests({
        status: statusFilter === 'Tất cả' ? undefined : statusFilter,
        department: deptFilter === 'Tất cả' ? undefined : deptFilter,
        month: monthFilter === 'Tất cả' ? undefined : Number(monthFilter),
        year: yearFilter === 'Tất cả' ? undefined : Number(yearFilter),
        keyword: debouncedKeyword || undefined,
        limit: pageSize,
        offset: (page - 1) * pageSize,
      });
      setRequests(res.data);
      setTotalCount(res.total);
      setStats(res.stats);
      if (res.available_years.length > 0) setAvailableYears(res.available_years);
      if (res.available_departments.length > 0) setAvailableDepts(res.available_departments);
    } catch (err: any) {
      console.error('Lỗi khi nạp danh sách đơn nghỉ phép:', err);
      setLoadError(err?.message || 'Không thể tải danh sách đơn nghỉ phép từ máy chủ.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, deptFilter, monthFilter, yearFilter, debouncedKeyword, page]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const hasActiveFilters =
    statusFilter !== 'Tất cả' ||
    deptFilter !== 'Tất cả' ||
    monthFilter !== 'Tất cả' ||
    yearFilter !== 'Tất cả' ||
    Boolean(searchTerm.trim());

  const handleResetFilters = () => {
    setStatusFilter('Tất cả');
    setDeptFilter('Tất cả');
    setMonthFilter('Tất cả');
    setYearFilter('Tất cả');
    setSearchTerm('');
    setDebouncedKeyword('');
    setPage(1);
  };

  // Handle open confirm modal
  const handleOpenConfirm = (req: LeaveRequest, type: 'approve' | 'reject') => {
    setConfirmModal({
      isOpen: true,
      type,
      request: req,
    });
  };

  const handleCloseConfirm = () => {
    setConfirmModal({
      isOpen: false,
      type: 'approve',
      request: null,
    });
  };

  // Execute Approve or Reject
  const handleExecuteAction = async () => {
    const { request, type } = confirmModal;
    if (!request) return;

    setActionLoading(request.id);
    const hrId = currentUser?.id || 3;

    try {
      if (type === 'approve') {
        const res = await LeaveModel.approveLeaveRequest(request.id, hrId);
        setFeedback({
          type: 'success',
          text: res.message || `Đã phê duyệt đơn xin nghỉ phép của ${request.employee_name || 'nhân viên'}!`,
        });
      } else {
        const res = await LeaveModel.rejectLeaveRequest(request.id, hrId);
        setFeedback({
          type: 'success',
          text: res.message || `Đã từ chối đơn xin nghỉ phép của ${request.employee_name || 'nhân viên'}.`,
        });
      }
      handleCloseConfirm();
      await loadRequests();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Có lỗi xảy ra khi xử lý đơn!',
      });
    } finally {
      setActionLoading(null);
    }
  };

  // Danh sách năm và phòng ban kết hợp dữ liệu thực tế từ API
  const yearOptions = useMemo(() => {
    const curY = new Date().getFullYear();
    const base = [curY - 2, curY - 1, curY, curY + 1, curY + 2, ...availableYears];
    return Array.from(new Set(base)).sort((a, b) => b - a);
  }, [availableYears]);

  const departmentsList = useMemo(() => {
    const base = [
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
      ...availableDepts,
    ];
    return ['Tất cả', ...Array.from(new Set(base))];
  }, [availableDepts]);

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  const formatDateDMY = (isoDate?: string) => {
    if (!isoDate) return '-';
    const parts = isoDate.slice(0, 10).split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return isoDate;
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
            <X className="w-3.5 h-3.5 text-slate-500" />
            <span>Đã hủy</span>
          </span>
        );
      case 'Pending':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300 animate-pulse">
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
        <Sidebar activeTab="leaves" onNavigate={onNavigate} />

        <main className="flex-1 bg-gradient-to-br from-[#1e1b4b]/5 via-slate-50 to-indigo-50/20 p-6 space-y-6 max-w-[calc(100vw-15rem)] overflow-y-auto">
          {/* Breadcrumbs */}
          <div className="flex items-center space-x-2 text-xs text-slate-500 font-medium">
            <span
              onClick={() => onNavigate && onNavigate('employees')}
              className="hover:text-indigo-600 cursor-pointer"
            >
              Trang quản trị
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-800 font-bold">Quản lý Nghỉ phép (Duyệt đơn)</span>
          </div>

          {/* Banner Title */}
          <div className="bg-gradient-to-r from-[#132968] via-[#1e3a8a] to-[#312e81] rounded-2xl p-6 text-white shadow-md relative overflow-hidden flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center space-x-4">
              <div className="w-12 h-12 rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center border border-white/20 shadow-inner">
                <Palmtree className="w-7 h-7 text-white" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-wide">
                  QUẢN LÝ NGHỈ PHÉP & PHÊ DUYỆT
                </h1>
                <p className="text-xs sm:text-sm text-indigo-100 mt-1">
                  Dành riêng cho Admin / HR: Xét duyệt đơn xin nghỉ, tự động trừ quỹ phép & liên kết chấm công
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 bg-white/10 px-3.5 py-2 rounded-xl border border-white/15 text-xs">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span className="font-semibold">Quyền hạn: Admin / HR</span>
            </div>
          </div>

          {/* Feedback notification */}
          {feedback && (
            <div
              className={`flex items-center justify-between p-4 rounded-xl border text-xs font-semibold ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{feedback.text}</span>
              </div>
              <button
                onClick={() => setFeedback(null)}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* 1. KHU VỰC THỐNG KÊ (TOP KPI CARDS) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Total */}
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500 font-semibold uppercase">Tổng số đơn</p>
                <p className="text-2xl font-extrabold text-slate-800 mt-1">{stats.total}</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {hasActiveFilters ? 'Theo bộ lọc hiện tại' : 'Toàn bộ công ty'}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center">
                <FileText className="w-5 h-5" />
              </div>
            </div>

            {/* Pending - Highlight */}
            <div className="bg-amber-50/80 rounded-2xl p-4 border border-amber-200 shadow-xs flex items-center justify-between">
              <div>
                <p className="text-xs text-amber-800 font-bold uppercase">Chờ phê duyệt</p>
                <p className="text-2xl font-extrabold text-amber-900 mt-1">{stats.pending}</p>
                <p className="text-[11px] text-amber-700 mt-0.5">Cần HR xử lý ngay</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-sm">
                <Clock className="w-5 h-5 animate-spin" />
              </div>
            </div>

            {/* Approved */}
            <div className="bg-emerald-50/80 rounded-2xl p-4 border border-emerald-200 shadow-xs flex items-center justify-between">
              <div>
                <p className="text-xs text-emerald-800 font-bold uppercase">Đã phê duyệt</p>
                <p className="text-2xl font-extrabold text-emerald-900 mt-1">{stats.approved}</p>
                <p className="text-[11px] text-emerald-700 mt-0.5">Đã trừ vào quỹ phép</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
                <Check className="w-5 h-5" />
              </div>
            </div>

            {/* Rejected */}
            <div className="bg-rose-50/80 rounded-2xl p-4 border border-rose-200 shadow-xs flex items-center justify-between">
              <div>
                <p className="text-xs text-rose-800 font-bold uppercase">Đã từ chối</p>
                <p className="text-2xl font-extrabold text-rose-900 mt-1">{stats.rejected}</p>
                <p className="text-[11px] text-rose-700 mt-0.5">Không được duyệt</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shadow-sm">
                <X className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* 2. BỘ LỌC (FILTERS — LỌC TẠI BACKEND) */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Lọc Trạng thái */}
              <div className="flex items-center gap-1.5 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
                <Filter className="w-3.5 h-3.5 text-slate-400" />
                <span className="text-xs font-bold text-slate-700">Trạng thái:</span>
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
                >
                  <option value="Tất cả">Tất cả</option>
                  <option value="Pending">Chờ duyệt</option>
                  <option value="Approved">Đã duyệt</option>
                  <option value="Rejected">Từ chối</option>
                  <option value="Cancelled">Đã hủy</option>
                </select>
              </div>

              {/* Lọc Phòng ban */}
              <div className="flex items-center gap-1.5 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                <span className="text-xs font-bold text-slate-700">Phòng ban:</span>
                <select
                  value={deptFilter}
                  onChange={(e) => {
                    setDeptFilter(e.target.value);
                    setPage(1);
                  }}
                  className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
                >
                  {departmentsList.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              {/* Lọc Tháng */}
              <div className="flex items-center gap-1.5 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span className="text-xs font-bold text-slate-700">Tháng:</span>
                <select
                  value={monthFilter}
                  onChange={(e) => {
                    setMonthFilter(e.target.value);
                    setPage(1);
                  }}
                  className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
                >
                  <option value="Tất cả">Tất cả</option>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <option key={m} value={String(m)}>
                      Tháng {m}
                    </option>
                  ))}
                </select>
              </div>

              {/* Lọc Năm */}
              <div className="flex items-center gap-1.5 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
                <CalendarRange className="w-3.5 h-3.5 text-slate-400" />
                <span className="text-xs font-bold text-slate-700">Năm:</span>
                <select
                  value={yearFilter}
                  onChange={(e) => {
                    setYearFilter(e.target.value);
                    setPage(1);
                  }}
                  className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
                >
                  <option value="Tất cả">Tất cả</option>
                  {yearOptions.map((y) => (
                    <option key={y} value={String(y)}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Xóa bộ lọc</span>
                </button>
              )}
            </div>

            {/* Tìm kiếm */}
            <div className="relative w-full lg:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm nhân viên, lý do nghỉ..."
                className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
              />
            </div>
          </div>

          {/* Thông báo lỗi tải API rõ ràng (không nuốt lỗi) */}
          {loadError && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-semibold">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{loadError}</span>
              </div>
              <button
                type="button"
                onClick={() => loadRequests()}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer shrink-0"
              >
                Thử lại
              </button>
            </div>
          )}

          {/* 3. BẢNG DANH SÁCH DUYỆT ĐƠN (TABLE) */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold">
                  <UserCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-800">
                    Danh sách đơn xin nghỉ phép của nhân viên
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Hiển thị {requests.length} / {totalCount} đơn nghỉ phép
                  </p>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-100 uppercase text-[10px]">
                    <th className="py-3 px-4">Mã đơn</th>
                    <th className="py-3 px-4">Nhân viên</th>
                    <th className="py-3 px-4">Phòng ban</th>
                    <th className="py-3 px-4">Loại phép</th>
                    <th className="py-3 px-4 text-center">Từ ngày</th>
                    <th className="py-3 px-4 text-center">Đến ngày</th>
                    <th className="py-3 px-4 text-center">Số ngày</th>
                    <th className="py-3 px-4">Lý do nghỉ</th>
                    <th className="py-3 px-4 text-center">Trạng thái</th>
                    <th className="py-3 px-4 text-center">Người duyệt</th>
                    <th className="py-3 px-4 text-center">Hành động</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={11} className="py-10 text-center text-slate-400">
                        Đang nạp danh sách đơn xin nghỉ...
                      </td>
                    </tr>
                  ) : loadError ? (
                    <tr>
                      <td colSpan={11} className="py-10 text-center text-rose-600 font-semibold">
                        Không thể tải danh sách đơn nghỉ phép. Vui lòng bấm &quot;Thử lại&quot; ở thông báo phía trên.
                      </td>
                    </tr>
                  ) : requests.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-12 text-center">
                        <div className="max-w-xs mx-auto space-y-2">
                          <Palmtree className="w-10 h-10 text-slate-300 mx-auto" />
                          <p className="text-xs font-bold text-slate-700">
                            Không có đơn nào
                          </p>
                          <p className="text-[11px] text-slate-400">
                            Thử điều chỉnh lại bộ lọc hoặc bấm &quot;Xóa bộ lọc&quot;.
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    requests.map((req) => (
                      <tr key={req.id} className="hover:bg-slate-50/80 transition-colors">
                        {/* ID */}
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-400">
                          #{req.id}
                        </td>

                        {/* Nhân viên */}
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-slate-800">
                            {req.employee_name || 'Nhân viên'}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            @{req.username || `user${req.user_id}`}
                          </div>
                        </td>

                        {/* Phòng ban */}
                        <td className="py-3.5 px-4">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium">
                            <Building2 className="w-3 h-3 text-slate-400" />
                            <span>{req.department || 'Nhân sự'}</span>
                          </span>
                        </td>

                        {/* Loại phép */}
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-800">
                            {req.leave_type_name || 'Phép năm'}
                          </div>
                          <div className="text-[10px] mt-0.5">
                            {req.is_paid ? (
                              <span className="text-emerald-600 font-semibold">• Có lương</span>
                            ) : (
                              <span className="text-slate-400 font-semibold">• Không lương</span>
                            )}
                          </div>
                        </td>

                        {/* Từ ngày */}
                        <td className="py-3.5 px-4 text-center font-mono font-semibold text-slate-700 whitespace-nowrap">
                          {formatDateDMY(req.start_date)}
                        </td>

                        {/* Đến ngày */}
                        <td className="py-3.5 px-4 text-center font-mono font-semibold text-slate-700 whitespace-nowrap">
                          {formatDateDMY(req.end_date)}
                        </td>

                        {/* Số ngày */}
                        <td className="py-3.5 px-4 text-center font-mono font-bold text-indigo-600 whitespace-nowrap">
                          {req.days_count || 1.0} ngày
                        </td>

                        {/* Lý do */}
                        <td className="py-3.5 px-4 text-slate-600 max-w-xs truncate" title={req.reason}>
                          {req.reason || '(Không ghi)'}
                        </td>

                        {/* Trạng thái */}
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <div className="flex flex-col items-center gap-1">
                            {renderStatusTag(req.status)}
                            {req.review_note === 'Admin tự duyệt' && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                                Admin tự duyệt
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Người duyệt */}
                        <td className="py-3.5 px-4 text-center text-slate-500 whitespace-nowrap">
                          {req.approver_name ? (
                            <span className="font-semibold text-slate-700">
                              {req.approver_name}
                            </span>
                          ) : (
                            <span className="text-slate-300">-</span>
                          )}
                        </td>

                        {/* Cột Hành động: Với các đơn Pending, hiện 2 nút Phê duyệt (Xanh) và Từ chối (Đỏ) */}
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          {(() => {
                            const isOwn = currentUser?.id !== undefined && Number(req.user_id) === Number(currentUser.id);
                            const ownerIsHrOrAdmin =
                              req.owner_role_id === 1 ||
                              req.owner_role_id === 2 ||
                              req.owner_role_name === 'Admin' ||
                              req.owner_role_name === 'HR';
                            if (req.status !== 'Pending') {
                              return (
                                <span className="text-slate-400 text-[11px] font-medium italic">
                                  Đã hoàn tất
                                </span>
                              );
                            }
                            if (isOwn) {
                              return (
                                <span className="text-slate-400 text-[11px] font-medium italic">
                                  Đơn của bạn
                                </span>
                              );
                            }
                            if (!isAdmin && ownerIsHrOrAdmin) {
                              return (
                                <span className="text-amber-600 text-[11px] font-semibold">
                                  Chỉ Admin duyệt
                                </span>
                              );
                            }
                            return (
                              <div className="flex items-center justify-center gap-1.5">
                                {/* Nút Phê duyệt (Xanh) */}
                                <button
                                  type="button"
                                  onClick={() => handleOpenConfirm(req, 'approve')}
                                  disabled={actionLoading === req.id}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] inline-flex items-center gap-1 shadow-sm transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                                  title="Phê duyệt đơn xin nghỉ này (Tự động trừ quỹ phép)"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Phê duyệt</span>
                                </button>

                                {/* Nút Từ chối (Đỏ) */}
                                <button
                                  type="button"
                                  onClick={() => handleOpenConfirm(req, 'reject')}
                                  disabled={actionLoading === req.id}
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] inline-flex items-center gap-1 shadow-sm transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                                  title="Từ chối đơn xin nghỉ này"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>Từ chối</span>
                                </button>
                              </div>
                            );
                          })()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {totalPages > 1 && (
              <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                <span>
                  Trang <strong>{page}</strong> / {totalPages} (tổng {totalCount} đơn)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 font-semibold cursor-pointer"
                  >
                    Trước
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-3 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 font-semibold cursor-pointer"
                  >
                    Sau
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* MODAL XÁC NHẬN PHÊ DUYỆT / TỪ CHỐI */}
      {confirmModal.isOpen && confirmModal.request && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden animate-fadeIn">
            <div
              className={`p-5 text-white flex items-center justify-between ${
                confirmModal.type === 'approve'
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600'
                  : 'bg-gradient-to-r from-rose-600 to-red-600'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-white/20 rounded-xl">
                  {confirmModal.type === 'approve' ? (
                    <CheckCircle2 className="w-5 h-5 text-white" />
                  ) : (
                    <XCircle className="w-5 h-5 text-white" />
                  )}
                </div>
                <div>
                  <h3 className="text-base font-bold">
                    {confirmModal.type === 'approve' ? 'Phê duyệt đơn nghỉ phép' : 'Từ chối đơn nghỉ phép'}
                  </h3>
                  <p className="text-xs text-white/80">Xác nhận thao tác dành cho HR / Quản trị</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseConfirm}
                className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500 font-semibold">Nhân viên:</span>
                  <span className="font-bold text-slate-800">
                    {confirmModal.request.employee_name} ({confirmModal.request.department})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-semibold">Loại nghỉ phép:</span>
                  <span className="font-bold text-indigo-700">
                    {confirmModal.request.leave_type_name}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-semibold">Thời gian nghỉ:</span>
                  <span className="font-bold text-slate-800 font-mono">
                    {formatDateDMY(confirmModal.request.start_date)} ➔{' '}
                    {formatDateDMY(confirmModal.request.end_date)} ({confirmModal.request.days_count || 1.0} ngày)
                  </span>
                </div>
                {confirmModal.request.reason && (
                  <div className="pt-2 border-t border-slate-200/60">
                    <span className="text-slate-500 font-semibold block mb-0.5">Lý do:</span>
                    <span className="text-slate-700 italic">"{confirmModal.request.reason}"</span>
                  </div>
                )}
              </div>

              {confirmModal.type === 'approve' ? (
                <div className="p-3 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl text-xs leading-relaxed">
                  <p className="font-bold flex items-center gap-1.5 mb-1">
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span>Quy trình tự động của hệ thống:</span>
                  </p>
                  <ul className="list-disc list-inside space-y-0.5 text-[11px] text-emerald-700">
                    <li>Cập nhật trạng thái đơn thành <strong>Approved</strong>.</li>
                    <li>
                      Tự động trừ <strong>{confirmModal.request.days_count || 1.0} ngày</strong> vào quỹ phép{' '}
                      <code>leave_balances</code> của nhân viên.
                    </li>
                    <li>
                      Ngày này trên Báo cáo Chấm công sẽ chuyển sang trạng thái <strong>'Nghỉ có phép'</strong> thay vì 'Vắng mặt'.
                    </li>
                  </ul>
                </div>
              ) : (
                <div className="p-3 bg-rose-50 text-rose-800 border border-rose-200 rounded-xl text-xs">
                  Bạn có chắc chắn muốn <strong>Từ chối (Reject)</strong> đơn xin nghỉ phép này không? Trạng thái sẽ được cập nhật và không trừ quỹ phép của nhân viên.
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={handleCloseConfirm}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold transition-colors cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={handleExecuteAction}
                  disabled={actionLoading !== null}
                  className={`px-5 py-2 rounded-xl text-white text-xs font-bold shadow-md flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer disabled:opacity-60 ${
                    confirmModal.type === 'approve'
                      ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-200'
                      : 'bg-rose-600 hover:bg-rose-700 shadow-rose-200'
                  }`}
                >
                  {confirmModal.type === 'approve' ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>{actionLoading ? 'Đang duyệt...' : 'Xác nhận Phê duyệt'}</span>
                    </>
                  ) : (
                    <>
                      <X className="w-4 h-4" />
                      <span>{actionLoading ? 'Đang từ chối...' : 'Xác nhận Từ chối'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
