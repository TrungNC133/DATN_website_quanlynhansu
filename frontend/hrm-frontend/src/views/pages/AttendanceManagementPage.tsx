import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Clock,
  Calendar,
  Building2,
  Filter,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Edit3,
  LogIn,
  LogOut,
  X,
  Save,
  Users,
  Search,
  BarChart2,
  Palmtree,
} from 'lucide-react';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { AttendanceModel, computeAttendanceStatus } from '../../models/attendance.model';
import { AttendanceRecord, AttendanceStatus } from '../../types/attendance.types';
import { DEPARTMENTS } from '../../constants';

interface AttendanceManagementPageProps {
  onNavigate?: (tab: string) => void;
}

export const AttendanceManagementPage: React.FC<AttendanceManagementPageProps> = ({
  onNavigate,
}) => {
  // Mặc định chọn ngày hôm nay
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    AttendanceModel.getTodayDateString()
  );
  const [selectedDepartment, setSelectedDepartment] = useState<string>('Tất cả');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // State cho Modal 'Sửa giờ / Chấm bù' (Check-in/out thủ công cho nhân viên theo user_id)
  const [editingRecord, setEditingRecord] = useState<AttendanceRecord | null>(null);
  const [manualCheckIn, setManualCheckIn] = useState<string>('08:00:00');
  const [manualCheckOut, setManualCheckOut] = useState<string>('17:30:00');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const loadDailyAttendances = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await AttendanceModel.getDailyAttendances(selectedDate);
      setRecords(data);
    } finally {
      setIsLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    loadDailyAttendances();
  }, [loadDailyAttendances]);

  // Danh sách phòng ban tự động tổng hợp từ dữ liệu nhân viên + hằng số
  const departmentOptions = useMemo(() => {
    const set = new Set<string>(['IT', 'Kế toán', 'HR', ...DEPARTMENTS]);
    records.forEach((r) => {
      if (r.department) set.add(r.department);
    });
    return Array.from(set);
  }, [records]);

  // Lọc dữ liệu theo Phòng ban & từ khóa tìm kiếm
  const filteredRecords = useMemo(() => {
    return records.filter((rec) => {
      const matchDept =
        selectedDepartment === 'Tất cả' ||
        (rec.department || '').toLowerCase() === selectedDepartment.toLowerCase();
      const keyword = searchTerm.trim().toLowerCase();
      const matchSearch =
        !keyword ||
        (rec.employee_name || '').toLowerCase().includes(keyword) ||
        (rec.username || '').toLowerCase().includes(keyword) ||
        (rec.department || '').toLowerCase().includes(keyword);
      return matchDept && matchSearch;
    });
  }, [records, selectedDepartment, searchTerm]);

  // Kiểm tra ngày đang chọn có phải Chủ nhật (ngày nghỉ) không
  const isSunday = useMemo(() => {
    return new Date(`${selectedDate}T00:00:00`).getDay() === 0;
  }, [selectedDate]);

  // Thống kê nhanh theo ngày đang chọn (Nếu là Chủ nhật thì không ai chấm công, không tính vắng mặt)
  const stats = useMemo(() => {
    const total = filteredRecords.length;
    if (isSunday) {
      return { total, onTime: 0, lateOrEarly: 0, absent: 0, isSunday: true };
    }
    const onTime = filteredRecords.filter((r) => r.status === 'Đúng giờ').length;
    const lateOrEarly = filteredRecords.filter(
      (r) => r.status === 'Đi muộn' || r.status === 'Về sớm'
    ).length;
    const absent = filteredRecords.filter((r) => r.status === 'Vắng mặt').length;
    return { total, onTime, lateOrEarly, absent, isSunday: false };
  }, [filteredRecords, isSunday]);

  // Mở Modal Sửa giờ / Chấm bù cho 1 dòng nhân viên
  const handleOpenManualModal = (rec: AttendanceRecord) => {
    setEditingRecord(rec);
    setManualCheckIn(rec.check_in_time ? rec.check_in_time.slice(0, 8) : '08:00:00');
    setManualCheckOut(rec.check_out_time ? rec.check_out_time.slice(0, 8) : '17:30:00');
  };

  // Thao tác Chấm bù Check-in / Check-out nhanh ngay trên dòng bằng cách tái sử dụng AttendanceModel.checkIn / checkOut
  const handleQuickAction = async (
    rec: AttendanceRecord,
    actionType: 'check-in' | 'check-out'
  ) => {
    setFeedback(null);
    try {
      if (actionType === 'check-in') {
        const res = await AttendanceModel.checkIn(
          rec.user_id,
          selectedDate,
          AttendanceModel.getNowTimeString(),
          true
        );
        setFeedback({
          type: 'success',
          text: `[${rec.employee_name}] ${res.message}`,
        });
      } else {
        const res = await AttendanceModel.checkOut(
          rec.user_id,
          selectedDate,
          AttendanceModel.getNowTimeString(),
          true
        );
        setFeedback({
          type: 'success',
          text: `[${rec.employee_name}] ${res.message}`,
        });
      }
      await loadDailyAttendances();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Không thể thực hiện chấm công hộ!',
      });
    }
  };

  // Lưu Sửa giờ / Chấm bù từ Modal: tái sử dụng trực tiếp API checkIn & checkOut với user_id của nhân viên trên hàng đó
  const handleSaveManualTime = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;

    setIsSubmitting(true);
    setFeedback(null);
    try {
      if (manualCheckIn.trim()) {
        await AttendanceModel.checkIn(
          editingRecord.user_id,
          selectedDate,
          manualCheckIn.trim(),
          true
        );
      }
      if (manualCheckOut.trim()) {
        await AttendanceModel.checkOut(
          editingRecord.user_id,
          selectedDate,
          manualCheckOut.trim(),
          true
        );
      }

      const previewStatus = computeAttendanceStatus(
        manualCheckIn.trim() || null,
        manualCheckOut.trim() || null
      );
      setFeedback({
        type: 'success',
        text: `Đã cập nhật chấm công cho nhân viên ${editingRecord.employee_name} (Trạng thái: ${previewStatus})!`,
      });
      setEditingRecord(null);
      await loadDailyAttendances();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Có lỗi xảy ra khi cập nhật giờ chấm công!',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Render Tag màu cho cột Trạng thái theo Chấm giờ linh hoạt (Flexible Time)
  const renderStatusBadge = (
    status: AttendanceStatus,
    checkInTime: string | null,
    checkOutTime?: string | null
  ) => {
    if (status === '--:--:--' || (!checkInTime && isSunday)) {
      return (
        <span className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-gray-100 text-gray-500 border border-gray-200">
          <span>--:--:--</span>
        </span>
      );
    }

    const computedStatus: AttendanceStatus = checkInTime
      ? computeAttendanceStatus(checkInTime, checkOutTime ?? null)
      : status === 'Nghỉ có phép'
      ? 'Nghỉ có phép'
      : 'Vắng mặt';

    if (computedStatus === 'Đúng giờ') {
      return (
        <span className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          <span>Đúng giờ</span>
        </span>
      );
    }

    if (computedStatus === 'Nghỉ có phép') {
      return (
        <span className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-bold bg-sky-100 text-sky-800 border border-sky-300">
          <Palmtree className="w-3.5 h-3.5 text-sky-600" />
          <span>Nghỉ có phép</span>
        </span>
      );
    }

    if (computedStatus === 'Đi muộn' || computedStatus === 'Về sớm') {
      return (
        <span className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
          <span>{computedStatus}</span>
        </span>
      );
    }

    return (
      <span className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-700 border border-rose-200">
        <XCircle className="w-3.5 h-3.5 text-rose-600" />
        <span>Vắng mặt</span>
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col font-sans">
      {/* 1. Header chung */}
      <Header />

      {/* 2. Body: Sidebar + Main Content */}
      <div className="flex flex-1">
        <Sidebar activeTab="attendances" onNavigate={onNavigate} />

        <main className="flex-1 p-6 space-y-6 overflow-x-hidden">
          {/* Thanh chuyển đổi nhanh giữa Chấm công Hàng ngày & Báo cáo Chấm công Tháng */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex bg-white p-1 rounded-xl border border-gray-200 shadow-2xs">
              <button
                type="button"
                className="px-4 py-2 rounded-lg text-xs font-bold bg-indigo-600 text-white shadow-xs flex items-center space-x-1.5 cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Chấm công Hàng ngày</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate && onNavigate('attendance-report')}
                className="px-4 py-2 rounded-lg text-xs font-bold text-gray-600 hover:text-indigo-600 flex items-center space-x-1.5 cursor-pointer transition-colors"
              >
                <BarChart2 className="w-3.5 h-3.5" />
                <span>Báo cáo Chấm công & AI Insights</span>
              </button>
            </div>
          </div>

          {/* Banner tiêu đề trang Quản lý Chấm công Hàng ngày */}
          <div className="bg-gradient-to-r from-[#4f46e5] via-[#6366f1] to-[#7c3aed] rounded-xl p-5 text-white shadow-md flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center space-x-3.5">
              <div className="w-11 h-11 rounded-xl bg-white/15 backdrop-blur-xs flex items-center justify-center border border-white/20">
                <Clock className="w-6 h-6 text-white stroke-[2]" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-wide">
                  Quản lý Chấm công Hàng ngày
                </h1>
                <p className="text-xs text-indigo-100 mt-0.5">
                  Chấm giờ linh hoạt (Flexible Time): Vào ca 07:30–09:00, làm đủ 8 tiếng (nghỉ trưa 12:00–13:30) tính đủ 1 công
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-2 bg-white/15 border border-white/20 px-3.5 py-2 rounded-lg text-xs font-semibold">
              <Calendar className="w-4 h-4 text-indigo-100" />
              <span>Ngày đang xem: {selectedDate.split('-').reverse().join('/')}</span>
            </div>
          </div>

          {/* 4 Thẻ thống kê nhanh trong ngày */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-gradient-to-r from-[#4f46e5] to-[#6366f1] rounded-xl p-4 text-white shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-indigo-100">Tổng quân số</p>
                <p className="text-2xl font-extrabold mt-1">{stats.total}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <Users className="w-5 h-5 text-white" />
              </div>
            </div>

            <div className="bg-gradient-to-r from-[#10b981] to-[#34d399] rounded-xl p-4 text-white shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-emerald-100">Đúng giờ (Đủ 8h linh hoạt)</p>
                <p className="text-2xl font-extrabold mt-1">{stats.onTime}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5 text-white" />
              </div>
            </div>

            <div className="bg-gradient-to-r from-[#f59e0b] to-[#fbbf24] rounded-xl p-4 text-white shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-amber-100">Đi muộn / Về sớm</p>
                <p className="text-2xl font-extrabold mt-1">{stats.lateOrEarly}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5 text-white" />
              </div>
            </div>

            <div className={`bg-gradient-to-r ${isSunday ? 'from-slate-500 to-slate-600' : 'from-[#e11d48] to-[#f43f5e]'} rounded-xl p-4 text-white shadow-sm flex items-center justify-between`}>
              <div>
                <p className="text-xs font-medium text-rose-100">{isSunday ? 'Chủ nhật (Nghỉ)' : 'Vắng mặt'}</p>
                <p className="text-2xl font-extrabold mt-1">{isSunday ? '--:--:--' : stats.absent}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                {isSunday ? <Calendar className="w-5 h-5 text-white" /> : <XCircle className="w-5 h-5 text-white" />}
              </div>
            </div>
          </div>

          {/* Thông báo kết quả thao tác */}
          {feedback && (
            <div
              className={`px-4 py-3 rounded-xl border text-xs font-bold flex items-center justify-between ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              <div className="flex items-center space-x-2">
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{feedback.text}</span>
              </div>
              <button
                onClick={() => setFeedback(null)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Thanh Bộ lọc (Filter) phía trên bảng */}
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2 text-gray-700 font-bold text-xs">
                <Filter className="w-3.5 h-3.5 text-indigo-600" />
                <span>Bộ lọc chấm công hàng ngày</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* 1. Chọn Ngày (Mặc định là ngày hôm nay) */}
              <div className="relative">
                <span className="absolute -top-2 left-3 bg-white px-1 text-[10px] font-semibold text-gray-500">
                  Chọn Ngày chấm công
                </span>
                <div className="flex items-center border border-gray-200 rounded-lg px-3 py-2 focus-within:ring-1 focus-within:ring-indigo-500 focus-within:border-indigo-500">
                  <Calendar className="w-4 h-4 text-indigo-500 mr-2 shrink-0" />
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="w-full text-xs font-semibold text-gray-700 focus:outline-none cursor-pointer"
                  />
                </div>
              </div>

              {/* 2. Chọn Phòng ban (Dropdown: Tất cả, IT, Kế toán, HR...) */}
              <div className="relative">
                <span className="absolute -top-2 left-3 bg-white px-1 text-[10px] font-semibold text-gray-500">
                  Phòng ban
                </span>
                <div className="flex items-center border border-gray-200 rounded-lg px-3 py-2 focus-within:ring-1 focus-within:ring-indigo-500">
                  <Building2 className="w-4 h-4 text-indigo-500 mr-2 shrink-0" />
                  <select
                    value={selectedDepartment}
                    onChange={(e) => setSelectedDepartment(e.target.value)}
                    className="w-full text-xs font-semibold text-gray-700 bg-transparent focus:outline-none cursor-pointer"
                  >
                    <option value="Tất cả">Tất cả phòng ban</option>
                    {departmentOptions.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 3. Tìm kiếm nhanh theo Tên nhân viên */}
              <div className="relative">
                <span className="absolute -top-2 left-3 bg-white px-1 text-[10px] font-semibold text-gray-500">
                  Tìm kiếm nhân viên
                </span>
                <div className="flex items-center border border-gray-200 rounded-lg px-3 py-2 focus-within:ring-1 focus-within:ring-indigo-500">
                  <Search className="w-4 h-4 text-gray-400 mr-2 shrink-0" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Nhập tên nhân viên..."
                    className="w-full text-xs text-gray-700 focus:outline-none placeholder-gray-400"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Bảng Dữ liệu Chấm công Hàng ngày */}
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-gray-800">
                    Danh sách chấm công nhân viên
                  </h2>
                  <p className="text-[11px] text-gray-500">
                    Hiển thị {filteredRecords.length} nhân viên • Quy định linh hoạt: Vào ≤ 09:00 &amp; làm đủ 8 tiếng (trừ nghỉ trưa 12:00–13:30) = Đủ 1 công
                  </p>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gradient-to-r from-[#5b4ce2] to-[#7c3aed] text-white text-xs font-bold uppercase tracking-wider">
                    <th className="py-3.5 px-4">Tên nhân viên</th>
                    <th className="py-3.5 px-4">Phòng ban</th>
                    <th className="py-3.5 px-4 text-center">Giờ vào (check_in_time)</th>
                    <th className="py-3.5 px-4 text-center">Giờ ra (check_out_time)</th>
                    <th className="py-3.5 px-4 text-center">Trạng thái</th>
                    <th className="py-3.5 px-4 text-center">Hành động (HR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-xs">
                  {isLoading ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-gray-400">
                        Đang tải dữ liệu chấm công...
                      </td>
                    </tr>
                  ) : filteredRecords.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-gray-400">
                        Không tìm thấy nhân viên phù hợp với bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    filteredRecords.map((rec) => {
                      const hasCheckedIn = Boolean(rec.check_in_time);
                      const hasCheckedOut = Boolean(rec.check_out_time);

                      return (
                        <tr
                          key={`${rec.user_id}-${selectedDate}`}
                          className="hover:bg-indigo-50/40 transition-colors"
                        >
                          {/* 1. Tên nhân viên */}
                          <td className="py-3.5 px-4">
                            <div className="flex items-center space-x-3">
                              <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center text-xs shrink-0">
                                {(rec.employee_name || 'U')
                                  .split(' ')
                                  .filter(Boolean)
                                  .slice(-2)
                                  .map((w) => w[0]?.toUpperCase())
                                  .join('')}
                              </div>
                              <div>
                                <div className="font-bold text-gray-800 text-xs">
                                  {rec.employee_name}
                                </div>
                                <div className="text-[11px] text-gray-400">
                                  ID: #{rec.user_id} {rec.username ? `• @${rec.username}` : ''}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* 2. Phòng ban */}
                          <td className="py-3.5 px-4">
                            <span className="inline-flex items-center space-x-1.5 text-gray-700 font-semibold">
                              <Building2 className="w-3.5 h-3.5 text-indigo-500" />
                              <span>{rec.department || 'Chưa phân bổ'}</span>
                            </span>
                          </td>

                          {/* 3. Giờ vào (check_in_time) */}
                          <td className="py-3.5 px-4 text-center">
                            {rec.check_in_time ? (
                              <span
                                className={`font-mono font-bold px-2.5 py-1 rounded-md ${
                                  rec.check_in_time > '09:00:00'
                                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                }`}
                              >
                                {rec.check_in_time}
                              </span>
                            ) : (
                              <span className="text-gray-400 italic">--:--:--</span>
                            )}
                          </td>

                          {/* 4. Giờ ra (check_out_time) */}
                          <td className="py-3.5 px-4 text-center">
                            {rec.check_out_time ? (
                              <span className="font-mono font-bold px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200">
                                {rec.check_out_time}
                              </span>
                            ) : (
                              <span className="text-gray-400 italic">--:--:--</span>
                            )}
                          </td>

                          {/* 5. Trạng thái */}
                          <td className="py-3.5 px-4 text-center">
                            {renderStatusBadge(rec.status, rec.check_in_time, rec.check_out_time)}
                          </td>

                          {/* 6. Nút thao tác dành cho HR: Sửa giờ / Chấm bù */}
                          <td className="py-3.5 px-4 text-center">
                            {isSunday ? (
                              <span className="text-gray-400 font-semibold italic text-[11px]">
                                --:--:-- (Nghỉ cuối tuần)
                              </span>
                            ) : (
                              <div className="flex items-center justify-center space-x-1.5">
                                {!hasCheckedIn && (
                                  <button
                                    type="button"
                                    onClick={() => handleQuickAction(rec, 'check-in')}
                                    title="Check-in nhanh giờ hiện tại cho nhân viên này"
                                    className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shadow-xs transition-all cursor-pointer"
                                  >
                                    <LogIn className="w-3.5 h-3.5" />
                                    <span>Check-in hộ</span>
                                  </button>
                                )}

                                {hasCheckedIn && !hasCheckedOut && (
                                  <button
                                    type="button"
                                    onClick={() => handleQuickAction(rec, 'check-out')}
                                    title="Check-out nhanh giờ hiện tại cho nhân viên này"
                                    className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold text-[11px] shadow-xs transition-all cursor-pointer"
                                  >
                                    <LogOut className="w-3.5 h-3.5" />
                                    <span>Check-out hộ</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleOpenManualModal(rec)}
                                  className={`inline-flex items-center space-x-1 px-3 py-1.5 rounded-lg font-bold text-[11px] shadow-xs transition-all cursor-pointer ${
                                    hasCheckedIn
                                      ? 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200'
                                      : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                                  }`}
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>{hasCheckedIn ? 'Sửa giờ' : 'Chấm bù'}</span>
                                </button>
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

      {/* Modal Sửa giờ / Chấm bù thủ công dành cho HR */}
      {editingRecord && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-gray-100 w-full max-w-md overflow-hidden">
            <div className="bg-gradient-to-r from-[#4f46e5] to-[#7c3aed] px-5 py-4 text-white flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <Clock className="w-5 h-5" />
                <div>
                  <h3 className="text-sm font-bold">
                    {editingRecord.check_in_time ? 'Sửa giờ chấm công' : 'Chấm bù cho nhân viên'}
                  </h3>
                  <p className="text-[11px] text-indigo-100">
                    Ngày: {selectedDate.split('-').reverse().join('/')}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setEditingRecord(null)}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveManualTime} className="p-5 space-y-4">
              {/* Thông tin nhân viên */}
              <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200/80 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-800">
                    {editingRecord.employee_name}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Phòng ban: {editingRecord.department} • User ID: #{editingRecord.user_id}
                  </p>
                </div>
                {renderStatusBadge(
                  computeAttendanceStatus(manualCheckIn || null, manualCheckOut || null),
                  manualCheckIn || null,
                  manualCheckOut || null
                )}
              </div>

              {/* Giờ vào (check_in_time) */}
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Giờ vào ca (check_in_time) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="time"
                  step="1"
                  required
                  value={manualCheckIn}
                  onChange={(e) => setManualCheckIn(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-mono font-bold text-gray-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <p className="text-[11px] text-gray-400 mt-1">
                  Chấm giờ linh hoạt: Vào ca trong khung <strong>07:30–09:00</strong> và làm đủ <strong>8 tiếng</strong> (trừ nghỉ trưa 12:00–13:30) vẫn tính{' '}
                  <span className="text-emerald-600 font-semibold">Đúng giờ (1 công)</span>; vào sau <strong>09:00:00</strong> tính{' '}
                  <span className="text-amber-600 font-semibold">Đi muộn</span>.
                </p>
              </div>

              {/* Giờ ra (check_out_time) */}
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Giờ tan ca (check_out_time)
                </label>
                <input
                  type="time"
                  step="1"
                  value={manualCheckOut}
                  onChange={(e) => setManualCheckOut(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-mono font-bold text-gray-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <p className="text-[11px] text-gray-400 mt-1">
                  Có thể để trống nếu nhân viên chưa tan ca.
                </p>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setEditingRecord(null)}
                  className="px-4 py-2 rounded-lg border border-gray-200 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center space-x-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? 'Đang lưu...' : 'Lưu chấm công'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};

