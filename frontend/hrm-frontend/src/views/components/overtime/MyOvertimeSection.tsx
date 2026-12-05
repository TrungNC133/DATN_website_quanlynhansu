import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Clock,
  PlusCircle,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Edit3,
  Trash2,
  X,
  Timer,
  Ban,
} from 'lucide-react';
import { OvertimeModel } from '../../../models/overtime.model';
import {
  HolidayItem,
  OvertimeConfigInfo,
  OvertimeDayType,
  OvertimeRequest,
} from '../../../types/overtime.types';

function formatDateDMY(isoDate?: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.slice(0, 10).split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : isoDate;
}

export const MyOvertimeSection: React.FC = () => {
  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());

  const [requests, setRequests] = useState<OvertimeRequest[]>([]);
  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
  const [config, setConfig] = useState<OvertimeConfigInfo | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Form modal (tạo mới / sửa đơn Pending)
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [workDate, setWorkDate] = useState<string>('');
  const [requestedHours, setRequestedHours] = useState<string>('2');
  const [reason, setReason] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [reqs, hols, cfg] = await Promise.all([
        OvertimeModel.getMyRequests(selectedMonth, selectedYear),
        OvertimeModel.listHolidays(selectedYear),
        OvertimeModel.getConfig(),
      ]);
      setRequests(reqs);
      setHolidays(hols);
      setConfig(cfg);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Không thể tải dữ liệu tăng ca' });
    } finally {
      setLoading(false);
    }
  }, [selectedMonth, selectedYear]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const holidayDateSet = useMemo(() => new Set(holidays.map((h) => h.date)), [holidays]);

  const detectedDayInfo = useMemo(() => {
    if (!workDate) return null;
    let dayType: OvertimeDayType = 'Ngày thường';
    if (holidayDateSet.has(workDate)) {
      dayType = 'Ngày lễ';
    } else {
      const d = new Date(`${workDate}T00:00:00`);
      if (!Number.isNaN(d.getTime()) && d.getDay() === 0) {
        dayType = 'Ngày nghỉ hằng tuần';
      }
    }
    const rate = config?.ot_rates?.[dayType];
    const maxHours = config?.ot_max_hours_per_day?.[dayType];
    return { dayType, rate, maxHours };
  }, [workDate, holidayDateSet, config]);

  const stats = useMemo(() => {
    const approvedHours = requests
      .filter((r) => r.status === 'Approved')
      .reduce((sum, r) => sum + Number(r.approved_hours ?? r.requested_hours ?? 0), 0);
    const pendingCount = requests.filter((r) => r.status === 'Pending').length;
    return { approvedHours, pendingCount, total: requests.length };
  }, [requests]);

  const handleOpenCreate = () => {
    const todayStr = new Date().toISOString().slice(0, 10);
    setEditingId(null);
    setWorkDate(todayStr);
    setRequestedHours('2');
    setReason('');
    setFormError(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (req: OvertimeRequest) => {
    setEditingId(req.id);
    setWorkDate(req.work_date);
    setRequestedHours(String(req.requested_hours));
    setReason(req.reason || '');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workDate) {
      setFormError('Vui lòng chọn ngày tăng ca');
      return;
    }
    const hoursNum = Number(requestedHours);
    if (!Number.isFinite(hoursNum) || hoursNum <= 0) {
      setFormError('Số giờ tăng ca phải lớn hơn 0');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const res = editingId
        ? await OvertimeModel.updateRequest(editingId, {
            work_date: workDate,
            requested_hours: hoursNum,
            reason: reason.trim(),
          })
        : await OvertimeModel.createRequest({
            work_date: workDate,
            requested_hours: hoursNum,
            reason: reason.trim(),
          });
      setFeedback({ type: 'success', text: res.message });
      setModalOpen(false);
      await loadData();
    } catch (err: any) {
      setFormError(err?.message || 'Lưu đơn tăng ca thất bại');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (reqId: number) => {
    if (!window.confirm('Bạn có chắc chắn muốn hủy đơn tăng ca này không?')) return;
    try {
      const res = await OvertimeModel.cancelRequest(reqId);
      setFeedback({ type: 'success', text: res.message });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Hủy đơn tăng ca thất bại' });
    }
  };

  const renderStatusTag = (status: string) => {
    switch (status) {
      case 'Approved':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>Đã duyệt (Approved)</span>
          </span>
        );
      case 'Rejected':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-300">
            <XCircle className="w-3.5 h-3.5 text-rose-600" />
            <span>Từ chối (Rejected)</span>
          </span>
        );
      case 'Cancelled':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-600 border border-slate-300">
            <Ban className="w-3.5 h-3.5 text-slate-500" />
            <span>Đã hủy (Cancelled)</span>
          </span>
        );
      case 'Pending':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300">
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            <span>Chờ duyệt (Pending)</span>
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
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
            type="button"
            onClick={() => setFeedback(null)}
            className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Thẻ tổng quan + nút Tạo đơn */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="bg-gradient-to-br from-[#0284c7] to-[#0369a1] text-white rounded-2xl p-5 shadow-sm">
          <span className="text-xs font-bold uppercase tracking-wider text-sky-100">
            Tháng {String(selectedMonth).padStart(2, '0')}/{selectedYear}
          </span>
          <h3 className="text-sm font-semibold text-sky-100 mt-2">Tổng giờ OT đã duyệt</h3>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-3xl font-extrabold font-mono">{stats.approvedHours}</span>
            <span className="text-xs text-sky-100">giờ</span>
          </div>
        </div>

        <div className="bg-gradient-to-br from-amber-500 to-orange-500 text-white rounded-2xl p-5 shadow-sm">
          <span className="text-xs font-bold uppercase tracking-wider text-amber-100">
            Trạng thái xử lý
          </span>
          <h3 className="text-sm font-semibold text-amber-100 mt-2">Đơn đang chờ duyệt</h3>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-3xl font-extrabold font-mono">{stats.pendingCount}</span>
            <span className="text-xs text-amber-100">đơn</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm flex flex-col justify-between">
          <div className="flex items-center gap-2.5 text-slate-800">
            <div className="p-2 bg-sky-50 text-sky-600 rounded-xl">
              <Timer className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold">Đăng ký tăng ca</h4>
              <p className="text-[11px] text-slate-500">
                Gửi đơn để HR/Admin duyệt và tính vào bảng lương
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="mt-4 w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#0284c7] to-[#0369a1] hover:from-[#0369a1] hover:to-[#075985] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Tạo đơn tăng ca</span>
          </button>
        </div>
      </div>

      {/* Bảng đơn tăng ca của tôi */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-800">Danh sách đơn tăng ca của tôi</h3>
            <p className="text-[11px] text-slate-400">
              Chỉ đơn Đã duyệt và có chấm công thực tế mới được tính tiền tăng ca
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg font-semibold text-slate-700 cursor-pointer"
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
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg font-semibold text-slate-700 cursor-pointer"
            >
              {[2025, 2026, 2027].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-100 uppercase text-[10px]">
                <th className="py-3 px-4">Ngày tăng ca</th>
                <th className="py-3 px-4">Loại ngày</th>
                <th className="py-3 px-4 text-center">Đăng ký / Duyệt</th>
                <th className="py-3 px-4 text-center">Chấm công thực tế</th>
                <th className="py-3 px-4">Lý do & Ghi chú duyệt</th>
                <th className="py-3 px-4 text-center">Trạng thái</th>
                <th className="py-3 px-4 text-center">Hành động</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Đang tải danh sách đơn tăng ca...
                  </td>
                </tr>
              ) : requests.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Chưa có đơn tăng ca nào trong tháng {String(selectedMonth).padStart(2, '0')}/
                    {selectedYear}.
                  </td>
                </tr>
              ) : (
                requests.map((req) => (
                  <tr key={req.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono font-bold text-slate-800 whitespace-nowrap">
                      {formatDateDMY(req.work_date)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-800 font-semibold border border-sky-200">
                        {req.ot_type}
                        {config?.ot_rates?.[req.ot_type]
                          ? ` (x${config.ot_rates[req.ot_type]})`
                          : ''}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center font-mono whitespace-nowrap">
                      <strong>{req.requested_hours}h</strong>
                      {req.approved_hours !== null && (
                        <span className="text-emerald-700 font-bold"> / {req.approved_hours}h</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center font-mono whitespace-nowrap">
                      {req.check_in_time ? (
                        <div>
                          <span>
                            {req.check_in_time.slice(0, 5)} -{' '}
                            {req.check_out_time ? req.check_out_time.slice(0, 5) : '--:--'}
                          </span>
                          <div className="text-[10px] text-sky-700 font-bold">
                            OT thực tế: {req.actual_hours}h
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">Chưa có</span>
                      )}
                    </td>
                    <td className="py-3 px-4 max-w-xs">
                      <div className="text-slate-700">{req.reason || '-'}</div>
                      {req.review_note && (
                        <div
                          className={`text-[11px] mt-0.5 font-medium ${
                            req.review_note === 'Admin tự duyệt' ? 'text-indigo-600' : 'text-rose-600'
                          }`}
                        >
                          Phản hồi ({req.reviewer_name || 'HR'}): {req.review_note}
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
                      {req.status === 'Pending' && !req.is_period_finalized ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(req)}
                            className="px-2.5 py-1 rounded bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Sửa</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCancel(req.id)}
                            className="px-2.5 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Hủy</span>
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-300">-</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal tạo / sửa đơn tăng ca */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="bg-gradient-to-r from-[#132968] to-[#0284c7] px-5 py-4 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {editingId ? 'Chỉnh sửa đơn tăng ca' : 'Tạo đơn đăng ký tăng ca'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                  {formError}
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Ngày tăng ca <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={workDate}
                  onChange={(e) => setWorkDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                {detectedDayInfo && (
                  <p className="mt-1.5 text-[11px] font-bold text-sky-700 bg-sky-50 border border-sky-200 rounded-lg px-2.5 py-1.5">
                    Loại ngày tự xác định: {detectedDayInfo.dayType}
                    {detectedDayInfo.rate !== undefined ? ` — hệ số ${detectedDayInfo.rate}` : ''}
                    {detectedDayInfo.maxHours !== undefined
                      ? ` (tối đa ${detectedDayInfo.maxHours} giờ/ngày)`
                      : ''}
                  </p>
                )}
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Số giờ đăng ký <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  required
                  min={config?.ot_rounding_step_hours ?? 0.5}
                  max={detectedDayInfo?.maxHours}
                  step={config?.ot_rounding_step_hours ?? 0.5}
                  value={requestedHours}
                  onChange={(e) => setRequestedHours(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Nhập theo bước {config?.ot_rounding_step_hours ?? 0.5} giờ (VD: 1.5, 2, 3).
                </p>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Lý do tăng ca</label>
                <textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Mô tả công việc cần làm thêm..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Đang gửi...' : editingId ? 'Lưu thay đổi' : 'Gửi đơn tăng ca'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
