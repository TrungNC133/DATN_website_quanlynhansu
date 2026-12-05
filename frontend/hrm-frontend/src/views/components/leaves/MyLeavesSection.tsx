import React, { useState, useEffect, useCallback } from 'react';
import {
  CalendarRange,
  PlusCircle,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Trash2,
  FileText,
  Calendar,
  X,
  Palmtree,
  Check,
  ShieldAlert,
} from 'lucide-react';
import { LeaveModel } from '../../../models/leave.model';
import {
  LeaveType,
  LeaveBalance,
  LeaveRequest,
  CreateLeaveRequestPayload,
} from '../../../types/leave.types';
import { UserAccount } from '../../../types/user.types';

interface MyLeavesSectionProps {
  currentUser: UserAccount | null;
}

export const MyLeavesSection: React.FC<MyLeavesSectionProps> = ({ currentUser }) => {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<string>(String(currentYear));
  const [balance, setBalance] = useState<LeaveBalance | null>(null);
  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>([]);
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Form states
  const [selectedTypeId, setSelectedTypeId] = useState<number>(1);
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  const yearOptions = [currentYear + 1, currentYear, currentYear - 1, currentYear - 2];

  const loadData = useCallback(async (overrideYear?: string) => {
    const activeYearStr = overrideYear ?? selectedYear;
    const filterYearNum = activeYearStr === 'Tất cả' ? undefined : Number(activeYearStr);
    const balanceYearNum = filterYearNum ?? currentYear;
    setLoading(true);
    setLoadError(null);
    try {
      const [bal, types, reqs] = await Promise.all([
        LeaveModel.getLeaveBalance(currentUser?.id, balanceYearNum),
        LeaveModel.getLeaveTypes(),
        LeaveModel.getMyLeaveRequests(currentUser?.id, filterYearNum),
      ]);
      setBalance(bal);
      setLeaveTypes(types);
      if (types.length > 0 && !selectedTypeId) {
        setSelectedTypeId(types[0].id);
      }
      setRequests(reqs);
    } catch (err: any) {
      console.error('Lỗi nạp dữ liệu nghỉ phép:', err);
      setLoadError(err?.message || 'Không thể tải lịch sử nghỉ phép từ máy chủ.');
    } finally {
      setLoading(false);
    }
  }, [currentUser?.id, selectedYear, currentYear]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleOpenModal = () => {
    const todayStr = new Date().toISOString().slice(0, 10);
    setStartDate(todayStr);
    setEndDate(todayStr);
    setReason('');
    setFormError(null);
    if (leaveTypes.length > 0) {
      setSelectedTypeId(leaveTypes[0].id);
    }
    setModalOpen(true);
  };

  const handleCloseModal = () => {
    setModalOpen(false);
    setFormError(null);
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser?.id) return;

    if (!startDate || !endDate) {
      setFormError('Vui lòng chọn ngày bắt đầu và ngày kết thúc!');
      return;
    }

    if (endDate < startDate) {
      setFormError('Ngày kết thúc không được trước ngày bắt đầu!');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const payload: CreateLeaveRequestPayload = {
        user_id: currentUser.id,
        leave_type_id: Number(selectedTypeId),
        start_date: startDate,
        end_date: endDate,
        reason: reason.trim(),
      };

      const res = await LeaveModel.createLeaveRequest(payload);
      setFeedback({ type: 'success', text: res.message });
      handleCloseModal();
      const createdYear = startDate.slice(0, 4);
      if (selectedYear !== 'Tất cả' && createdYear && createdYear !== selectedYear) {
        setSelectedYear(createdYear);
        await loadData(createdYear);
      } else {
        await loadData();
      }
    } catch (err: any) {
      setFormError(err?.message || 'Có lỗi xảy ra khi gửi đơn xin nghỉ phép!');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelRequest = async (reqId: number) => {
    if (!confirm('Bạn có chắc chắn muốn hủy đơn xin nghỉ phép này không?')) return;
    try {
      const res = await LeaveModel.cancelLeaveRequest(reqId, currentUser?.id);
      setFeedback({ type: 'success', text: res.message });
      await loadData();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Không thể hủy đơn xin nghỉ phép!',
      });
    }
  };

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
    <div className="space-y-6">
      {/* Thông báo phản hồi */}
      {feedback && (
        <div
          className={`flex items-center justify-between p-3.5 rounded-2xl border text-xs font-semibold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            onClick={() => setFeedback(null)}
            className="text-slate-400 hover:text-slate-600 p-1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 1. KHU VỰC THỐNG KÊ (TOP): 2 THẺ (CARD) TỔNG NGÀY PHÉP & SỐ NGÀY CÒN LẠI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {/* Card 1: Tổng ngày phép năm nay */}
        <div className="bg-gradient-to-br from-[#4338ca] to-[#4f46e5] text-white rounded-2xl p-5 shadow-sm relative overflow-hidden flex flex-col justify-between">
          <div className="absolute right-3 -bottom-2 opacity-10">
            <Palmtree className="w-28 h-28" />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-indigo-200">
              Quỹ phép năm {balance?.year || 2026}
            </span>
            <div className="p-2 bg-white/20 rounded-xl backdrop-blur-sm">
              <CalendarRange className="w-5 h-5 text-white" />
            </div>
          </div>
          <div className="mt-4">
            <h3 className="text-sm font-semibold text-indigo-100">Tổng ngày phép năm nay</h3>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-4xl font-extrabold font-mono tracking-tight">
                {balance ? balance.total_days.toFixed(1) : '12.0'}
              </span>
              <span className="text-xs font-medium text-indigo-200">ngày</span>
            </div>
          </div>
          <p className="text-[11px] text-indigo-200/90 mt-3 pt-3 border-t border-white/15">
            Cấp theo chính sách chế độ nhân sự & Luật Lao động
          </p>
        </div>

        {/* Card 2: Số ngày phép còn lại */}
        <div className="bg-gradient-to-br from-[#059669] to-[#10b981] text-white rounded-2xl p-5 shadow-sm relative overflow-hidden flex flex-col justify-between">
          <div className="absolute right-3 -bottom-2 opacity-10">
            <Calendar className="w-28 h-28" />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-100">
              Khả dụng hiện tại
            </span>
            <div className="p-2 bg-white/20 rounded-xl backdrop-blur-sm">
              <Check className="w-5 h-5 text-white" />
            </div>
          </div>
          <div className="mt-4">
            <h3 className="text-sm font-semibold text-emerald-100">Số ngày phép còn lại</h3>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-4xl font-extrabold font-mono tracking-tight">
                {balance ? balance.remaining_days.toFixed(1) : '11.0'}
              </span>
              <span className="text-xs font-medium text-emerald-100">ngày</span>
            </div>
          </div>
          <p className="text-[11px] text-emerald-100/90 mt-3 pt-3 border-t border-white/15">
            Đã sử dụng:{' '}
            <strong className="text-white font-mono">
              {balance ? balance.used_days.toFixed(1) : '1.0'} ngày
            </strong>
          </p>
        </div>

        {/* Action Quick Card: Nút Tạo đơn xin nghỉ phép */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-sm flex flex-col justify-between sm:col-span-2 lg:col-span-1">
          <div>
            <div className="flex items-center gap-2.5 text-slate-800">
              <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold">Xin nghỉ phép</h4>
                <p className="text-[11px] text-slate-500">Tạo đơn gửi lên cấp trên phê duyệt</p>
              </div>
            </div>
            <p className="text-xs text-slate-600 mt-3 leading-relaxed">
              Bạn có thể làm đơn xin nghỉ phép năm, nghỉ ốm, thai sản hoặc việc riêng không lương.
            </p>
          </div>
          <button
            type="button"
            onClick={handleOpenModal}
            className="mt-4 w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#4f46e5] to-[#6366f1] hover:from-[#4338ca] hover:to-[#4f46e5] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md shadow-indigo-100 transition-all active:scale-[0.98] cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Tạo đơn nghỉ phép</span>
          </button>
        </div>
      </div>

      {/* 2. LỊCH SỬ XIN NGHỈ (TABLE) */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold">
              <CalendarRange className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-800">
                Lịch sử xin nghỉ phép của bạn
              </h3>
              <p className="text-[11px] text-slate-400">
                Dữ liệu trực tiếp từ bảng <code>leave_requests</code>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs">
              <span className="font-bold text-slate-600">Năm:</span>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="bg-transparent font-semibold text-slate-800 focus:outline-none cursor-pointer"
              >
                <option value="Tất cả">Tất cả</option>
                {yearOptions.map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleOpenModal}
              className="py-1.5 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs inline-flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Tạo đơn mới</span>
            </button>
          </div>
        </div>

        {loadError && (
          <div className="m-4 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-semibold">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              onClick={() => loadData()}
              className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer shrink-0"
            >
              Thử lại
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-100 uppercase text-[10px]">
                <th className="py-3 px-4">Loại phép</th>
                <th className="py-3 px-4 text-center">Từ ngày</th>
                <th className="py-3 px-4 text-center">Đến ngày</th>
                <th className="py-3 px-4">Lý do nghỉ</th>
                <th className="py-3 px-4 text-center">Trạng thái</th>
                <th className="py-3 px-4 text-center">Hành động</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Đang nạp danh sách đơn xin nghỉ...
                  </td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-rose-600 font-semibold">
                    Không thể tải dữ liệu nghỉ phép. Vui lòng bấm &quot;Thử lại&quot; ở thông báo phía trên.
                  </td>
                </tr>
              ) : requests.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center">
                    <div className="max-w-xs mx-auto space-y-2">
                      <Palmtree className="w-10 h-10 text-slate-300 mx-auto" />
                      <p className="text-xs font-bold text-slate-700">Không có đơn nào</p>
                      <p className="text-[11px] text-slate-400">
                        Khi cần nghỉ phép, hãy nhấn nút <strong>&quot;Tạo đơn nghỉ phép&quot;</strong> để gửi đơn lên quản lý/HR.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                requests.map((req) => (
                  <tr key={req.id} className="hover:bg-slate-50/80 transition-colors">
                    {/* Loại phép */}
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-800">
                        {req.leave_type_name || 'Phép năm'}
                      </div>
                      <div className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                        {req.is_paid ? (
                          <span className="text-emerald-600 font-semibold">• Có hưởng lương</span>
                        ) : (
                          <span className="text-slate-400 font-semibold">• Không hưởng lương</span>
                        )}
                      </div>
                    </td>

                    {/* Từ ngày */}
                    <td className="py-3.5 px-4 text-center font-mono font-semibold text-slate-800 whitespace-nowrap">
                      {formatDateDMY(req.start_date)}
                    </td>

                    {/* Đến ngày */}
                    <td className="py-3.5 px-4 text-center font-mono font-semibold text-slate-800 whitespace-nowrap">
                      {formatDateDMY(req.end_date)}
                    </td>

                    {/* Lý do nghỉ */}
                    <td className="py-3.5 px-4 text-slate-600 max-w-xs truncate" title={req.reason}>
                      {req.reason || '(Không ghi lý do)'}
                      {req.approver_name && (
                        <p className="text-[10px] text-indigo-600 mt-0.5">
                          Người duyệt: <strong>{req.approver_name}</strong>
                        </p>
                      )}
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

                    {/* Hành động: Nút Hủy đơn nếu đang Pending */}
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      {req.status === 'Pending' ? (
                        <button
                          type="button"
                          onClick={() => handleCancelRequest(req.id)}
                          className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold inline-flex items-center gap-1 transition-colors active:scale-95 cursor-pointer"
                          title="Hủy đơn xin nghỉ này"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                          <span>Hủy đơn</span>
                        </button>
                      ) : (
                        <span className="text-slate-300 text-[11px]">-</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. MODAL TẠO ĐƠN NGHỈ PHÉP */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden animate-fadeIn">
            {/* Header Modal */}
            <div className="bg-gradient-to-r from-[#4f46e5] to-[#6366f1] text-white p-5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-white/20 rounded-xl">
                  <CalendarRange className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="text-base font-bold">Tạo đơn xin nghỉ phép</h3>
                  <p className="text-xs text-indigo-100">
                    Gửi yêu cầu nghỉ phép tới Quản lý & Bộ phận Nhân sự (HR)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseModal}
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body Form */}
            <form onSubmit={handleSubmitRequest} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-xs flex items-center gap-2 font-medium">
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Chọn loại phép (Dropdown từ bảng leave_types) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Loại nghỉ phép <span className="text-rose-500">*</span>
                </label>
                <select
                  value={selectedTypeId}
                  onChange={(e) => setSelectedTypeId(Number(e.target.value))}
                  required
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 font-medium"
                >
                  {leaveTypes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} {t.is_paid ? '(Có hưởng lương)' : '(Không hưởng lương)'}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400 mt-1">
                  {leaveTypes.find((t) => t.id === Number(selectedTypeId))?.description}
                </p>
              </div>

              {/* Từ ngày - Đến ngày */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Từ ngày <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    required
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Đến ngày <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    required
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  />
                </div>
              </div>

              {/* Lý do nghỉ */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Lý do xin nghỉ
                </label>
                <textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Nhập lý do cụ thể (VD: Nghỉ việc gia đình, khám sức khỏe, v.v.)..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 placeholder:text-slate-400"
                ></textarea>
              </div>

              {/* Chú thích trạng thái lưu Pending */}
              <div className="p-3 bg-amber-50/70 border border-amber-200/70 rounded-xl text-[11px] text-amber-800 flex items-start gap-2">
                <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Đơn xin nghỉ sau khi gửi sẽ được lưu vào hệ thống với trạng thái <strong>Chờ duyệt (Pending)</strong> để Quản lý và HR xem xét phê duyệt.
                </span>
              </div>

              {/* Footer Buttons */}
              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold transition-colors cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-md shadow-indigo-100 flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-60 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>{submitting ? 'Đang gửi...' : 'Gửi đơn xin nghỉ'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

