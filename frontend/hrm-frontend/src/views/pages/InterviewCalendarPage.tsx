import React, { useMemo } from 'react';
import { useInterviewCalendarController } from '../../controllers/useInterviewCalendarController';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { Toast } from '../components/common/Toast';
import { InterviewDetailModal } from '../components/calendar/InterviewDetailModal';
import { InterviewSchedule } from '../../types/interview.types';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Video,
  MapPin,
  Users,
  Building,
  CheckCircle2,
  CalendarDays,
  ExternalLink
} from 'lucide-react';

interface InterviewCalendarPageProps {
  onNavigate?: (tab: string) => void;
}

export const InterviewCalendarPage: React.FC<InterviewCalendarPageProps> = ({ onNavigate }) => {
  const {
    currentDate,
    viewMode,
    setViewMode,
    interviews,
    loading,
    filterDepartment,
    setFilterDepartment,
    filterType,
    setFilterType,
    stats,
    selectedInterview,
    isDetailOpen,
    toast,
    setToast,
    goToToday,
    goToPrevious,
    goToNext,
    handleOpenDetail,
    handleCloseDetail,
    handleUpdateStatus,
    handleDeleteInterview
  } = useInterviewCalendarController();

  // Danh sách các phòng ban để lọc
  const departments = ['Tất cả', 'Developer', 'Marketing', 'Kế toán', 'Design', 'Kinh doanh', 'Nhân sự'];

  // Định dạng tiêu đề hiển thị tháng / năm
  const headerDateTitle = useMemo(() => {
    const months = [
      'Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6',
      'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12'
    ];
    const monthName = months[currentDate.getMonth()];
    const year = currentDate.getFullYear();

    if (viewMode === 'month') {
      return `${monthName}, ${year}`;
    } else if (viewMode === 'day') {
      const dayNames = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
      return `${dayNames[currentDate.getDay()]}, ${currentDate.getDate()} ${monthName} ${year}`;
    } else {
      // Tuần
      const curr = new Date(currentDate);
      const dayOfWeek = (curr.getDay() + 6) % 7;
      const start = new Date(curr);
      start.setDate(curr.getDate() - dayOfWeek);
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      return `${start.getDate()}/${start.getMonth() + 1} – ${end.getDate()}/${end.getMonth() + 1}, ${year}`;
    }
  }, [currentDate, viewMode]);

  // Kiểm tra ngày hôm nay
  const isToday = (d: Date) => {
    const today = new Date();
    return (
      d.getDate() === today.getDate() &&
      d.getMonth() === today.getMonth() &&
      d.getFullYear() === today.getFullYear()
    );
  };

  // Helper chuyển đổi Date sang string YYYY-MM-DD
  const toDateString = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  // Tính toán các ngày cho Month View
  const monthDays = useMemo(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();

    const firstDayOfMonth = new Date(year, month, 1);
    const lastDayOfMonth = new Date(year, month + 1, 0);

    const startingDayOfWeek = (firstDayOfMonth.getDay() + 6) % 7; // Thứ 2 = 0, CN = 6
    const totalDays = lastDayOfMonth.getDate();

    const days: { date: Date; isCurrentMonth: boolean; dateStr: string }[] = [];

    // Các ngày của tháng trước để bù cho hàng đầu tiên
    const prevMonthLastDay = new Date(year, month, 0).getDate();
    for (let i = startingDayOfWeek - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, prevMonthLastDay - i);
      days.push({ date: d, isCurrentMonth: false, dateStr: toDateString(d) });
    }

    // Các ngày của tháng hiện tại
    for (let i = 1; i <= totalDays; i++) {
      const d = new Date(year, month, i);
      days.push({ date: d, isCurrentMonth: true, dateStr: toDateString(d) });
    }

    // Các ngày của tháng sau để hoàn thành lưới 35 hoặc 42 ô
    const remaining = (7 - (days.length % 7)) % 7;
    for (let i = 1; i <= remaining; i++) {
      const d = new Date(year, month + 1, i);
      days.push({ date: d, isCurrentMonth: false, dateStr: toDateString(d) });
    }

    return days;
  }, [currentDate]);

  // Tính toán 7 ngày cho Week View
  const weekDays = useMemo(() => {
    const curr = new Date(currentDate);
    const dayOfWeek = (curr.getDay() + 6) % 7; // Thứ 2 = 0
    const startOfWeek = new Date(curr);
    startOfWeek.setDate(curr.getDate() - dayOfWeek);

    const days: { date: Date; dateStr: string; dayName: string }[] = [];
    const dayNames = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ Nhật'];

    for (let i = 0; i < 7; i++) {
      const d = new Date(startOfWeek);
      d.setDate(startOfWeek.getDate() + i);
      days.push({ date: d, dateStr: toDateString(d), dayName: dayNames[i] });
    }
    return days;
  }, [currentDate]);

  // Các khung giờ trong ngày cho Week / Day view (08:00 đến 18:00)
  const timeSlots = [
    '08:00', '09:00', '10:00', '11:00', '12:00',
    '13:00', '14:00', '15:00', '16:00', '17:00', '18:00'
  ];

  // Helper lấy sự kiện theo ngày
  const getInterviewsForDate = (dateStr: string) => {
    return interviews.filter((item) => item.interviewDate === dateStr);
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col font-sans">
      {/* 1. Header trên cùng */}
      <Header />

      {/* 2. Khung Body: Sidebar + Main Content */}
      <div className="flex flex-1">
        <Sidebar activeTab="calendar" onNavigate={onNavigate} />

        <main className="flex-1 p-6 space-y-4 max-w-[calc(100vw-15rem)] overflow-hidden">
          {/* Header Bar kiểu Google Calendar */}
          <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200 flex flex-wrap items-center justify-between gap-4">
            {/* Left: Logo, Title & Navigation Controls */}
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-sky-600 to-blue-500 text-white flex items-center justify-center shadow-sm">
                <CalendarIcon className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-slate-900 tracking-tight flex items-center space-x-2">
                  <span>Lịch tuyển dụng</span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">
                    Google Calendar UI
                  </span>
                </h1>
                <p className="text-xs text-slate-500">Quản lý và theo dõi lịch phỏng vấn ứng viên theo Ngày, Tuần, Tháng</p>
              </div>

              <div className="h-6 w-px bg-slate-200 mx-2 hidden sm:block" />

              {/* Today Button & Arrows */}
              <div className="flex items-center space-x-1.5">
                <button
                  type="button"
                  onClick={goToToday}
                  className="px-3.5 py-1.5 border border-slate-300 hover:bg-slate-100 rounded-lg text-xs font-semibold text-slate-700 transition-colors cursor-pointer shadow-2xs"
                >
                  Hôm nay
                </button>
                <button
                  type="button"
                  onClick={goToPrevious}
                  className="p-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-600 transition-colors cursor-pointer"
                  title="Trước"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={goToNext}
                  className="p-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-600 transition-colors cursor-pointer"
                  title="Sau"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Date Title */}
              <span className="font-bold text-slate-900 text-sm ml-2">{headerDateTitle}</span>
            </div>

            {/* Right: Filters & View Modes */}
            <div className="flex items-center space-x-3">
              {/* Filter Department */}
              <div className="flex items-center space-x-1.5 text-xs text-slate-600">
                <Building className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={filterDepartment}
                  onChange={(e) => setFilterDepartment(e.target.value)}
                  className="bg-white border border-slate-300 text-slate-700 text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer font-medium"
                >
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d === 'Tất cả' ? 'Tất cả phòng ban' : d}
                    </option>
                  ))}
                </select>
              </div>

              {/* Filter Type */}
              <div className="flex items-center space-x-1.5 text-xs text-slate-600">
                <Video className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value)}
                  className="bg-white border border-slate-300 text-slate-700 text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer font-medium"
                >
                  <option value="Tất cả">Tất cả hình thức</option>
                  <option value="Online">Online (Google Meet)</option>
                  <option value="Trực tiếp">Trực tiếp (Phòng họp)</option>
                </select>
              </div>

              {/* View Mode Toggle: Ngày / Tuần / Tháng */}
              <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setViewMode('day')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    viewMode === 'day'
                      ? 'bg-white text-sky-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Ngày
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('week')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    viewMode === 'week'
                      ? 'bg-white text-sky-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tuần
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('month')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    viewMode === 'month'
                      ? 'bg-white text-sky-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tháng
                </button>
              </div>
            </div>
          </div>

          {/* KPI Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-white rounded-xl p-3.5 border border-slate-200 flex items-center justify-between shadow-2xs">
              <div>
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
                  Tổng lịch phỏng vấn
                </span>
                <span className="text-xl font-black text-slate-900 mt-0.5 block">{stats.total}</span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center font-bold">
                <CalendarDays className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white rounded-xl p-3.5 border border-slate-200 flex items-center justify-between shadow-2xs">
              <div>
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
                  Lịch trong hôm nay
                </span>
                <span className="text-xl font-black text-blue-600 mt-0.5 block">{stats.todayCount}</span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                <Clock className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white rounded-xl p-3.5 border border-slate-200 flex items-center justify-between shadow-2xs">
              <div>
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
                  Phỏng vấn Online
                </span>
                <span className="text-xl font-black text-cyan-600 mt-0.5 block">{stats.onlineCount}</span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-cyan-50 text-cyan-600 flex items-center justify-center font-bold">
                <Video className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white rounded-xl p-3.5 border border-slate-200 flex items-center justify-between shadow-2xs">
              <div>
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
                  Phỏng vấn Trực tiếp
                </span>
                <span className="text-xl font-black text-emerald-600 mt-0.5 block">{stats.offlineCount}</span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                <MapPin className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* MAIN CALENDAR CONTAINER */}
          <div className="bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden">
            {/* VIEW 1: MONTH VIEW (Xem theo Tháng) */}
            {viewMode === 'month' && (
              <div>
                {/* 7 Days of Week Header */}
                <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/80 text-center py-2 text-xs font-bold text-slate-600 uppercase tracking-wider">
                  <div>Thứ Hai</div>
                  <div>Thứ Ba</div>
                  <div>Thứ Tư</div>
                  <div>Thứ Năm</div>
                  <div>Thứ Sáu</div>
                  <div className="text-sky-700">Thứ Bảy</div>
                  <div className="text-rose-600">Chủ Nhật</div>
                </div>

                {/* Days Grid */}
                <div className="grid grid-cols-7 auto-rows-fr divide-x divide-y divide-slate-100 min-h-[580px]">
                  {monthDays.map(({ date, isCurrentMonth, dateStr }, idx) => {
                    const dayInterviews = getInterviewsForDate(dateStr);
                    const today = isToday(date);

                    return (
                      <div
                        key={idx}
                        className={`min-h-[105px] p-1.5 flex flex-col transition-colors ${
                          !isCurrentMonth
                            ? 'bg-slate-50/50 text-slate-300'
                            : today
                            ? 'bg-blue-50/30'
                            : 'hover:bg-slate-50/60'
                        }`}
                      >
                        {/* Day Number Header */}
                        <div className="flex items-center justify-between mb-1">
                          <span
                            className={`text-xs font-bold w-6 h-6 flex items-center justify-center rounded-full ${
                              today
                                ? 'bg-sky-600 text-white shadow-xs'
                                : isCurrentMonth
                                ? 'text-slate-800'
                                : 'text-slate-400'
                            }`}
                          >
                            {date.getDate()}
                          </span>
                          {dayInterviews.length > 0 && (
                            <span className="text-[10px] text-sky-700 font-semibold px-1 rounded bg-sky-100">
                              {dayInterviews.length} lịch
                            </span>
                          )}
                        </div>

                        {/* Interview Events List for this Day */}
                        <div className="flex-1 space-y-1 overflow-hidden">
                          {dayInterviews.slice(0, 3).map((item) => {
                            const isOnline = item.interviewType === 'Online';
                            return (
                              <div
                                key={item.id}
                                onClick={() => handleOpenDetail(item)}
                                className={`px-2 py-1 rounded-md text-[10px] font-semibold truncate cursor-pointer transition-all border flex items-center space-x-1.5 shadow-2xs hover:scale-[1.02] ${
                                  isOnline
                                    ? 'bg-gradient-to-r from-sky-50 to-blue-50 text-sky-900 border-sky-200 hover:border-sky-400'
                                    : 'bg-gradient-to-r from-emerald-50 to-teal-50 text-emerald-900 border-emerald-200 hover:border-emerald-400'
                                }`}
                                title={`${item.startTime} - ${item.candidateName} (${item.appliedPosition})`}
                              >
                                {isOnline ? (
                                  <Video className="w-3 h-3 text-sky-600 shrink-0" />
                                ) : (
                                  <MapPin className="w-3 h-3 text-emerald-600 shrink-0" />
                                )}
                                <span className="font-bold shrink-0">{item.startTime}</span>
                                <span className="truncate">{item.candidateName}</span>
                              </div>
                            );
                          })}

                          {dayInterviews.length > 3 && (
                            <button
                              type="button"
                              onClick={() => {
                                setViewMode('day');
                              }}
                              className="text-[10px] text-sky-600 font-bold hover:underline px-1 block text-left"
                            >
                              +{dayInterviews.length - 3} lịch khác
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* VIEW 2: WEEK VIEW (Xem theo Tuần) */}
            {viewMode === 'week' && (
              <div className="overflow-x-auto">
                <div className="min-w-[800px]">
                  {/* 7 Days Header */}
                  <div className="grid grid-cols-8 border-b border-slate-200 bg-slate-50/90 py-2.5 text-center text-xs font-bold text-slate-700">
                    <div className="text-slate-400 font-semibold">Giờ</div>
                    {weekDays.map(({ date, dayName }, idx) => {
                      const today = isToday(date);
                      return (
                        <div key={idx} className="flex flex-col items-center justify-center">
                          <span className="text-[11px] text-slate-500 uppercase">{dayName}</span>
                          <span
                            className={`w-7 h-7 mt-0.5 rounded-full flex items-center justify-center text-xs font-bold ${
                              today ? 'bg-sky-600 text-white shadow-xs' : 'text-slate-900'
                            }`}
                          >
                            {date.getDate()}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Hourly Time Slots Grid */}
                  <div className="divide-y divide-slate-100">
                    {timeSlots.map((slot) => {
                      const slotHour = parseInt(slot.split(':')[0], 10);

                      return (
                        <div key={slot} className="grid grid-cols-8 min-h-[58px] divide-x divide-slate-100">
                          {/* Hour Label */}
                          <div className="p-2 text-right pr-3 text-[11px] font-semibold text-slate-400 select-none">
                            {slot}
                          </div>

                          {/* 7 Day Columns for this hour */}
                          {weekDays.map(({ dateStr }, dayIdx) => {
                            const matchingEvents = interviews.filter((item) => {
                              if (item.interviewDate !== dateStr) return false;
                              const itemHour = parseInt(item.startTime.split(':')[0], 10);
                              return itemHour === slotHour;
                            });

                            return (
                              <div
                                key={dayIdx}
                                className="p-1 space-y-1 hover:bg-slate-50/50 transition-colors relative"
                              >
                                {matchingEvents.map((item) => {
                                  const isOnline = item.interviewType === 'Online';
                                  return (
                                    <div
                                      key={item.id}
                                      onClick={() => handleOpenDetail(item)}
                                      className={`p-1.5 rounded-lg border text-[11px] cursor-pointer shadow-xs transition-all hover:scale-[1.02] ${
                                        isOnline
                                          ? 'bg-sky-50/90 text-sky-950 border-sky-300'
                                          : 'bg-emerald-50/90 text-emerald-950 border-emerald-300'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between font-bold text-[10px]">
                                        <span className={isOnline ? 'text-sky-700' : 'text-emerald-700'}>
                                          {item.startTime} - {item.endTime}
                                        </span>
                                        <span className="px-1 rounded text-[9px] bg-white border border-slate-200">
                                          {item.interviewType}
                                        </span>
                                      </div>
                                      <div className="font-bold truncate mt-0.5">{item.candidateName}</div>
                                      <div className="text-[10px] text-slate-600 truncate">{item.appliedPosition}</div>
                                    </div>
                                  );
                                })}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* VIEW 3: DAY VIEW (Xem theo Ngày) */}
            {viewMode === 'day' && (
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                  <div className="flex items-center space-x-2">
                    <CalendarDays className="w-5 h-5 text-sky-600" />
                    <span className="font-bold text-slate-800 text-sm">
                      Các buổi phỏng vấn ngày {toDateString(currentDate)}
                    </span>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-sky-100 text-sky-800">
                    {getInterviewsForDate(toDateString(currentDate)).length} lịch
                  </span>
                </div>

                {getInterviewsForDate(toDateString(currentDate)).length === 0 ? (
                  <div className="py-16 text-center text-slate-400">
                    <CalendarIcon className="w-12 h-12 mx-auto mb-2 text-slate-300 stroke-1" />
                    <p className="font-medium">Không có lịch phỏng vấn nào trong ngày này.</p>
                    <button
                      type="button"
                      onClick={() => onNavigate && onNavigate('recruitment')}
                      className="mt-3 px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold shadow-xs cursor-pointer inline-flex items-center space-x-1"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Vào Tuyển chọn & Sàng lọc để lên lịch</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {getInterviewsForDate(toDateString(currentDate)).map((item) => {
                      const isOnline = item.interviewType === 'Online';
                      return (
                        <div
                          key={item.id}
                          onClick={() => handleOpenDetail(item)}
                          className={`p-4 rounded-xl border transition-all hover:shadow-md cursor-pointer flex flex-wrap items-center justify-between gap-4 ${
                            isOnline
                              ? 'bg-gradient-to-r from-sky-50/70 to-blue-50/50 border-sky-200'
                              : 'bg-gradient-to-r from-emerald-50/70 to-teal-50/50 border-emerald-200'
                          }`}
                        >
                          <div className="flex items-start space-x-3.5">
                            <div className={`w-12 h-12 rounded-xl flex items-center justify-center font-bold text-white shadow-xs ${
                              isOnline ? 'bg-sky-600' : 'bg-emerald-600'
                            }`}>
                              {isOnline ? <Video className="w-6 h-6" /> : <MapPin className="w-6 h-6" />}
                            </div>
                            <div>
                              <div className="flex items-center space-x-2">
                                <h4 className="font-bold text-slate-900 text-sm">{item.candidateName}</h4>
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  isOnline ? 'bg-sky-200 text-sky-800' : 'bg-emerald-200 text-emerald-800'
                                }`}>
                                  {item.interviewType}
                                </span>
                              </div>
                              <div className="text-xs text-slate-600 mt-0.5 flex items-center space-x-3">
                                <span>Vị trí: <strong>{item.appliedPosition}</strong></span>
                                <span>•</span>
                                <span>Phòng ban: <strong>{item.department}</strong></span>
                              </div>
                              <div className="text-xs text-slate-500 mt-1 flex items-center space-x-2">
                                <span className="font-medium">Người phỏng vấn: {item.interviewer}</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-col items-end space-y-2">
                            <div className="flex items-center space-x-1.5 px-3 py-1 rounded-lg bg-white border border-slate-200 text-sky-950 font-bold text-xs shadow-2xs">
                              <Clock className="w-3.5 h-3.5 text-sky-600" />
                              <span>{item.startTime} – {item.endTime}</span>
                            </div>

                            {isOnline && (
                              <a
                                href={item.meetingLinkOrRoom}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="px-3 py-1 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold flex items-center space-x-1 cursor-pointer shadow-xs"
                              >
                                <span>Tham gia Meet</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Modal Chi tiết lịch phỏng vấn */}
      <InterviewDetailModal
        isOpen={isDetailOpen}
        interview={selectedInterview}
        onClose={handleCloseDetail}
        onUpdateStatus={handleUpdateStatus}
        onDelete={handleDeleteInterview}
      />

      {/* Thông báo Toast */}
      <Toast toast={toast} onClose={() => setToast(null)} />

    </div>
  );
};

