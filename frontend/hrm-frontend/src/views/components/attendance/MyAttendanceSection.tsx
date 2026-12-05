import React, { useState, useEffect, useCallback } from 'react';
import {
  Clock,
  LogIn,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Calendar,
  History,
  Sparkles,
} from 'lucide-react';
import { AttendanceModel } from '../../../models/attendance.model';
import { AttendanceRecord } from '../../../types/attendance.types';

export const MyAttendanceSection: React.FC = () => {
  const [now, setNow] = useState<Date>(() => new Date());
  const [todayRecord, setTodayRecord] = useState<AttendanceRecord | null>(null);
  const [historyList, setHistoryList] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const loadAttendanceData = useCallback(async () => {
    setLoading(true);
    try {
      const [todayRec, allUserRecs] = await Promise.all([
        AttendanceModel.getMyTodayRecord(),
        AttendanceModel.getMyAttendances(),
      ]);
      setTodayRecord(todayRec);
      setHistoryList(allUserRecs);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Không thể tải dữ liệu chấm công.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAttendanceData();
  }, [loadAttendanceData]);

  const handleCheckIn = async () => {
    if (submitting) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await AttendanceModel.selfCheckIn();
      setTodayRecord(res.record);
      setFeedback({ type: 'success', text: res.message });
      await loadAttendanceData();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Không thể thực hiện Check-in!',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckOut = async () => {
    if (submitting) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await AttendanceModel.selfCheckOut();
      setTodayRecord(res.record);
      setFeedback({ type: 'success', text: res.message });
      await loadAttendanceData();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Không thể thực hiện Check-out!',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const timeString = now.toLocaleTimeString('vi-VN', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const dateString = now.toLocaleDateString('vi-VN', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  const formatDateDMY = (isoDate?: string) => {
    if (!isoDate) return '-';
    const parts = isoDate.slice(0, 10).split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return isoDate;
  };

  const renderStatusBadge = (status?: string) => {
    switch (status) {
      case 'Đúng giờ':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">
            Đúng giờ
          </span>
        );
      case 'Đi muộn':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-700 border border-amber-200">
            Đi muộn
          </span>
        );
      case 'Về sớm':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-orange-100 text-orange-700 border border-orange-200">
            Về sớm
          </span>
        );
      case 'Vắng mặt':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-700 border border-rose-200">
            Vắng mặt
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200">
            Chưa chấm công
          </span>
        );
    }
  };

  const hasCheckedIn = Boolean(todayRecord?.check_in_time);
  const hasCheckedOut = Boolean(todayRecord?.check_out_time);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* PHẦN TRÁI: CỤM CHẤM CÔNG */}
      <div className="lg:col-span-6 bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
        <div className="p-5 bg-gradient-to-r from-[#4f46e5] to-[#6366f1] text-white flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 bg-white/15 rounded-xl">
              <Clock className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-bold">Khu vực Chấm công</h2>
              <p className="text-xs text-indigo-100">
                Ghi nhận thời gian vào ca và tan ca theo thời gian thực
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-white/20 text-[11px] font-semibold">
            Ca hành chính: 08:00 - 17:00
          </span>
        </div>

        <div className="p-6 space-y-6">
          <div className="bg-slate-900 text-white rounded-2xl p-6 text-center shadow-inner border border-slate-800 relative overflow-hidden">
            <div className="flex items-center justify-center gap-1.5 text-indigo-300 text-xs font-semibold uppercase tracking-wider mb-2">
              <Calendar className="w-3.5 h-3.5" />
              <span>{dateString}</span>
            </div>
            <div className="text-4xl sm:text-5xl font-extrabold font-mono tracking-widest text-emerald-400 drop-shadow">
              {timeString}
            </div>
            <p className="text-[11px] text-slate-400 mt-2">
              Thời gian thực đồng bộ trực tiếp với máy chủ chấm công
            </p>
          </div>

          {feedback && (
            <div
              className={`flex items-center gap-2.5 p-3.5 rounded-xl border text-xs font-semibold ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={handleCheckIn}
              disabled={submitting || hasCheckedIn}
              className={`py-4 px-5 rounded-2xl font-extrabold text-sm flex flex-col items-center justify-center gap-2 shadow-md transition-all ${
                hasCheckedIn
                  ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed shadow-none'
                  : 'bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 text-white shadow-emerald-200 active:scale-[0.98] cursor-pointer'
              }`}
            >
              <LogIn className="w-6 h-6 stroke-[2.3]" />
              <span>{hasCheckedIn ? 'Đã Check-in (Vào ca)' : 'Check-in (Vào ca)'}</span>
            </button>

            <button
              type="button"
              onClick={handleCheckOut}
              disabled={submitting || !hasCheckedIn || hasCheckedOut}
              className={`py-4 px-5 rounded-2xl font-extrabold text-sm flex flex-col items-center justify-center gap-2 shadow-md transition-all ${
                !hasCheckedIn || hasCheckedOut
                  ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed shadow-none'
                  : 'bg-gradient-to-r from-orange-500 to-rose-600 hover:from-orange-600 hover:to-rose-700 text-white shadow-orange-200 active:scale-[0.98] cursor-pointer'
              }`}
            >
              <LogOut className="w-6 h-6 stroke-[2.3]" />
              <span>{hasCheckedOut ? 'Đã Check-out (Tan ca)' : 'Check-out (Tan ca)'}</span>
            </button>
          </div>

          <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200/70 pb-2.5">
              <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-indigo-600" />
                <span>Trạng thái chấm công hôm nay</span>
              </span>
              {renderStatusBadge(todayRecord?.status)}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="bg-white p-3.5 rounded-xl border border-slate-200/70 text-center">
                <p className="text-[11px] font-semibold text-slate-400 uppercase">
                  Giờ Check-in (Vào ca)
                </p>
                <p
                  className={`text-lg font-extrabold font-mono mt-1 ${
                    todayRecord?.check_in_time ? 'text-emerald-600' : 'text-slate-300'
                  }`}
                >
                  {todayRecord?.check_in_time || '--:--:--'}
                </p>
              </div>

              <div className="bg-white p-3.5 rounded-xl border border-slate-200/70 text-center">
                <p className="text-[11px] font-semibold text-slate-400 uppercase">
                  Giờ Check-out (Tan ca)
                </p>
                <p
                  className={`text-lg font-extrabold font-mono mt-1 ${
                    todayRecord?.check_out_time ? 'text-orange-600' : 'text-slate-300'
                  }`}
                >
                  {todayRecord?.check_out_time || '--:--:--'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* PHẦN PHẢI: LỊCH SỬ CHẤM CÔNG CÁ NHÂN */}
      <div className="lg:col-span-6 bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-800">Lịch sử chấm công của tôi</h3>
              <p className="text-xs text-slate-500">
                Tổng cộng {historyList.length} bản ghi gần đây
              </p>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold sticky top-0 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Ngày</th>
                <th className="py-3 px-4 text-center">Giờ vào</th>
                <th className="py-3 px-4 text-center">Giờ ra</th>
                <th className="py-3 px-4 text-center">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-slate-400">
                    Đang tải lịch sử chấm công...
                  </td>
                </tr>
              ) : historyList.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-slate-400">
                    Chưa có lịch sử chấm công nào.
                  </td>
                </tr>
              ) : (
                historyList.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-800">
                      {formatDateDMY(item.date)}
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-emerald-600 font-bold">
                      {item.check_in_time || '--:--'}
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-orange-600 font-bold">
                      {item.check_out_time || '--:--'}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {renderStatusBadge(item.status)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
