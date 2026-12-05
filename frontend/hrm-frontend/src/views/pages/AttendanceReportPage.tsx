import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  BarChart2,
  Sparkles,
  Calendar,
  Building2,
  Filter,
  RotateCcw,
  Users,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Search,
  X,
  Copy,
  Check,
  Clock,
  Award,
  Bot,
  RefreshCw,
  Palmtree,
} from 'lucide-react';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { AttendanceModel } from '../../models/attendance.model';
import {
  MonthlyAttendanceSummary,
  AIInsightsResponse,
} from '../../types/attendance.types';
import { DEPARTMENTS } from '../../constants';

interface AttendanceReportPageProps {
  onNavigate?: (tab: string) => void;
}

/**
 * Bộ render Markdown sang giao diện đẹp mắt (hỗ trợ ##, ###, bullet list, numbered list, **bold**, *italic*, `code`)
 */
const renderFormattedMarkdown = (markdownText: string) => {
  const lines = markdownText.split('\n');

  const formatInline = (text: string): React.ReactNode[] => {
    const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={idx} className="font-bold text-slate-900">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <span
            key={idx}
            className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-mono text-xs font-bold border border-indigo-100"
          >
            {part.slice(1, -1)}
          </span>
        );
      }
      if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
        return (
          <em key={idx} className="italic text-slate-600">
            {part.slice(1, -1)}
          </em>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  return (
    <div className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
      {lines.map((rawLine, index) => {
        const line = rawLine.trim();
        if (!line) {
          return <div key={index} className="h-1.5" />;
        }

        if (line.startsWith('## ')) {
          return (
            <h2
              key={index}
              className="text-base font-extrabold text-indigo-900 bg-gradient-to-r from-indigo-50 to-purple-50 border-l-4 border-indigo-600 px-3.5 py-2.5 rounded-r-xl"
            >
              {formatInline(line.replace(/^##\s+/, ''))}
            </h2>
          );
        }

        if (line.startsWith('### ')) {
          return (
            <h3
              key={index}
              className="text-sm font-extrabold text-indigo-700 pt-2 pb-1 border-b border-indigo-100 flex items-center space-x-2"
            >
              <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0" />
              <span>{formatInline(line.replace(/^###\s+/, ''))}</span>
            </h3>
          );
        }

        if (rawLine.startsWith('  - ') || rawLine.startsWith('    - ')) {
          return (
            <div key={index} className="pl-6 flex items-start space-x-2 text-xs text-slate-600">
              <span className="text-indigo-400 font-bold mt-0.5">◦</span>
              <div className="flex-1">{formatInline(line.replace(/^-\s+/, ''))}</div>
            </div>
          );
        }

        if (line.startsWith('- ') || line.startsWith('* ')) {
          return (
            <div key={index} className="pl-2 flex items-start space-x-2 text-xs sm:text-sm">
              <span className="text-indigo-600 font-bold mt-0.5">•</span>
              <div className="flex-1">{formatInline(line.replace(/^[-*]\s+/, ''))}</div>
            </div>
          );
        }

        const numMatch = line.match(/^(\d+)\.\s+(.*)$/);
        if (numMatch) {
          return (
            <div
              key={index}
              className="pl-2 flex items-start space-x-2.5 bg-slate-50/80 border border-slate-100 rounded-lg p-2.5 text-xs sm:text-sm"
            >
              <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                {numMatch[1]}
              </span>
              <div className="flex-1">{formatInline(numMatch[2])}</div>
            </div>
          );
        }

        return (
          <p key={index} className="text-xs sm:text-sm text-slate-700">
            {formatInline(line)}
          </p>
        );
      })}
    </div>
  );
};

export const AttendanceReportPage: React.FC<AttendanceReportPageProps> = ({
  onNavigate,
}) => {
  // Bộ lọc Tháng / Năm (Mặc định Tháng 11 / 2026 khớp với dữ liệu chấm công trong DB)
  const [selectedMonth, setSelectedMonth] = useState<number>(() => {
    const m = new Date().getMonth() + 1;
    return m || 11;
  });
  const [selectedYear, setSelectedYear] = useState<number>(() => {
    const y = new Date().getFullYear();
    return y || 2026;
  });
  const [selectedDepartment, setSelectedDepartment] = useState<string>('Tất cả');
  const [searchTerm, setSearchTerm] = useState<string>('');

  const [reportRows, setReportRows] = useState<MonthlyAttendanceSummary[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // State cho tính năng AI Phân tích đánh giá (AI Insights)
  const [isAIModalOpen, setIsAIModalOpen] = useState<boolean>(false);
  const [isGeneratingAI, setIsGeneratingAI] = useState<boolean>(false);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [aiResult, setAiResult] = useState<AIInsightsResponse | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  // Bộ đếm thời gian khi đang gọi AI để người dùng thấy rõ thời gian xử lý thực tế
  useEffect(() => {
    let timer: any = null;
    if (isGeneratingAI) {
      setElapsedSeconds(0);
      timer = setInterval(() => {
        setElapsedSeconds((prev) => Number((prev + 0.5).toFixed(1)));
      }, 500);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [isGeneratingAI]);

  const loadMonthlyReport = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await AttendanceModel.getMonthlyReport(
        selectedMonth,
        selectedYear,
        selectedDepartment
      );
      setReportRows(data);
    } finally {
      setIsLoading(false);
    }
  }, [selectedMonth, selectedYear, selectedDepartment]);

  useEffect(() => {
    loadMonthlyReport();
  }, [loadMonthlyReport]);

  // Danh sách phòng ban
  const departmentOptions = useMemo(() => {
    const set = new Set<string>(['IT', 'Kế toán', 'HR', ...DEPARTMENTS]);
    reportRows.forEach((r) => {
      if (r.department) set.add(r.department);
    });
    return Array.from(set);
  }, [reportRows]);

  // Lọc thêm theo ô tìm kiếm tên nhân sự
  const displayedRows = useMemo(() => {
    const kw = searchTerm.trim().toLowerCase();
    if (!kw) return reportRows;
    return reportRows.filter(
      (r) =>
        (r.employee_name || '').toLowerCase().includes(kw) ||
        (r.username || '').toLowerCase().includes(kw) ||
        (r.department || '').toLowerCase().includes(kw)
    );
  }, [reportRows, searchTerm]);

  // Thống kê tổng hợp toàn bảng
  const summaryStats = useMemo(() => {
    const totalEmployees = displayedRows.length;
    const totalWorkingDays = displayedRows.reduce(
      (sum, r) => sum + r.total_working_days,
      0
    );
    const totalLateCount = displayedRows.reduce((sum, r) => sum + r.late_count, 0);
    const totalLeaveDays = displayedRows.reduce((sum, r) => sum + (r.leave_days || 0), 0);
    const totalAbsentDays = displayedRows.reduce((sum, r) => sum + r.absent_days, 0);
    return {
      totalEmployees,
      totalWorkingDays,
      totalLeaveDays,
      totalLateCount,
      totalAbsentDays,
    };
  }, [displayedRows]);

  // Xử lý khi click nút 'Tạo báo cáo phân tích bằng AI'
  const handleGenerateAIReport = async (forceFallback: boolean = false) => {
    setIsAIModalOpen(true);
    setIsGeneratingAI(true);
    try {
      const res = await AttendanceModel.generateAIInsights(
        selectedMonth,
        selectedYear,
        selectedDepartment,
        displayedRows,
        forceFallback
      );
      setAiResult(res);
    } finally {
      setIsGeneratingAI(false);
    }
  };

  const handleCopyMarkdown = () => {
    if (!aiResult?.markdown) return;
    navigator.clipboard.writeText(aiResult.markdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col font-sans">
      {/* 1. Header trên cùng */}
      <Header />

      {/* 2. Khung Body: Sidebar + Main Content */}
      <div className="flex flex-1">
        <Sidebar activeTab="attendance-report" onNavigate={onNavigate} />

        <main className="flex-1 p-6 space-y-6 overflow-x-hidden">
          {/* Thanh chuyển đổi nhanh giữa Quản lý Chấm công Hàng ngày & Báo cáo Chấm công Tháng */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex bg-white p-1 rounded-xl border border-gray-200 shadow-2xs">
              <button
                type="button"
                onClick={() => onNavigate && onNavigate('attendances')}
                className="px-4 py-2 rounded-lg text-xs font-bold text-gray-600 hover:text-indigo-600 flex items-center space-x-1.5 cursor-pointer transition-colors"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Chấm công Hàng ngày</span>
              </button>
              <button
                type="button"
                className="px-4 py-2 rounded-lg text-xs font-bold bg-indigo-600 text-white shadow-xs flex items-center space-x-1.5 cursor-pointer"
              >
                <BarChart2 className="w-3.5 h-3.5" />
                <span>Báo cáo Chấm công & AI Insights</span>
              </button>
            </div>
          </div>

          {/* Banner Báo cáo Chấm công & Nút nổi bật 'Tạo báo cáo phân tích bằng AI' */}
          <div className="bg-gradient-to-r from-[#4f46e5] via-[#6366f1] to-[#9333ea] rounded-xl p-5 text-white shadow-md flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center space-x-3.5">
              <div className="w-11 h-11 rounded-xl bg-white/15 backdrop-blur-xs flex items-center justify-center border border-white/20">
                <BarChart2 className="w-6 h-6 text-white stroke-[2]" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-wide">
                  Báo cáo Chấm công Tháng & Phân tích AI
                </h1>
                <p className="text-xs text-indigo-100 mt-0.5">
                  Tổng hợp ngày công, số lần đi muộn, ngày vắng mặt từ bảng attendances và đánh giá chuyên cần bằng AI
                </p>
              </div>
            </div>

            {/* Nút nổi bật: Tạo báo cáo phân tích bằng AI */}
            <button
              type="button"
              onClick={() => handleGenerateAIReport(false)}
              disabled={isGeneratingAI}
              className="bg-gradient-to-r from-amber-300 via-yellow-300 to-amber-400 hover:from-amber-200 hover:to-yellow-300 text-indigo-950 font-extrabold text-xs px-5 py-3 rounded-xl shadow-lg flex items-center space-x-2 transition-all active:scale-95 cursor-pointer ring-2 ring-white/40"
            >
              <Sparkles className="w-4 h-4 text-indigo-900 animate-pulse" />
              <span>Tạo báo cáo phân tích bằng AI</span>
            </button>
          </div>

          {/* 5 Thẻ thống kê tổng hợp tháng (Kèm Nghỉ có phép màu xanh dương) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            <div className="bg-gradient-to-r from-[#4f46e5] to-[#6366f1] rounded-xl p-4 text-white shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-indigo-100">Tổng nhân sự</p>
                <p className="text-2xl font-extrabold mt-1">{summaryStats.totalEmployees}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <Users className="w-5 h-5 text-white" />
              </div>
            </div>

            <div className="bg-gradient-to-r from-[#10b981] to-[#34d399] rounded-xl p-4 text-white shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-emerald-100">Ngày công tích lũy</p>
                <p className="text-2xl font-extrabold mt-1">{summaryStats.totalWorkingDays}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5 text-white" />
              </div>
            </div>

            {/* Nghỉ có phép (Màu xanh dương) */}
            <div className="bg-gradient-to-r from-[#0284c7] to-[#38bdf8] rounded-xl p-4 text-white shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-sky-100">Nghỉ có phép</p>
                <p className="text-2xl font-extrabold mt-1">{summaryStats.totalLeaveDays}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <Palmtree className="w-5 h-5 text-white" />
              </div>
            </div>

            <div className="bg-gradient-to-r from-[#f59e0b] to-[#fbbf24] rounded-xl p-4 text-white shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-amber-100">Số lần đi muộn</p>
                <p className="text-2xl font-extrabold mt-1">{summaryStats.totalLateCount}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5 text-white" />
              </div>
            </div>

            <div className="bg-gradient-to-r from-[#e11d48] to-[#f43f5e] rounded-xl p-4 text-white shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-rose-100">Vắng mặt không phép</p>
                <p className="text-2xl font-extrabold mt-1">{summaryStats.totalAbsentDays}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <XCircle className="w-5 h-5 text-white" />
              </div>
            </div>
          </div>

          {/* Thanh Bộ lọc theo Tháng/Năm và Phòng ban */}
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2 text-gray-700 font-bold text-xs">
                <Filter className="w-3.5 h-3.5 text-indigo-600" />
                <span>Bộ lọc Báo cáo Chấm công Tháng</span>
              </div>

              <button
                type="button"
                onClick={() => {
                  setSelectedMonth(11);
                  setSelectedYear(2026);
                  setSelectedDepartment('Tất cả');
                  setSearchTerm('');
                }}
                className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold flex items-center space-x-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Đặt lại (Tháng 11/2026)</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* 1. Chọn Tháng */}
              <div className="relative">
                <span className="absolute -top-2 left-3 bg-white px-1 text-[10px] font-semibold text-gray-500">
                  Tháng
                </span>
                <div className="flex items-center border border-gray-200 rounded-lg px-3 py-2 focus-within:ring-1 focus-within:ring-indigo-500">
                  <Calendar className="w-4 h-4 text-indigo-500 mr-2 shrink-0" />
                  <select
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(Number(e.target.value))}
                    className="w-full text-xs font-semibold text-gray-700 bg-transparent focus:outline-none cursor-pointer"
                  >
                    {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                      <option key={m} value={m}>
                        Tháng {String(m).padStart(2, '0')}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 2. Chọn Năm */}
              <div className="relative">
                <span className="absolute -top-2 left-3 bg-white px-1 text-[10px] font-semibold text-gray-500">
                  Năm
                </span>
                <div className="flex items-center border border-gray-200 rounded-lg px-3 py-2 focus-within:ring-1 focus-within:ring-indigo-500">
                  <Calendar className="w-4 h-4 text-indigo-500 mr-2 shrink-0" />
                  <select
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(Number(e.target.value))}
                    className="w-full text-xs font-semibold text-gray-700 bg-transparent focus:outline-none cursor-pointer"
                  >
                    {[2025, 2026, 2027].map((y) => (
                      <option key={y} value={y}>
                        Năm {y}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 3. Chọn Phòng ban */}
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

              {/* 4. Tìm kiếm nhân sự */}
              <div className="relative">
                <span className="absolute -top-2 left-3 bg-white px-1 text-[10px] font-semibold text-gray-500">
                  Tìm kiếm nhân sự
                </span>
                <div className="flex items-center border border-gray-200 rounded-lg px-3 py-2 focus-within:ring-1 focus-within:ring-indigo-500">
                  <Search className="w-4 h-4 text-gray-400 mr-2 shrink-0" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Nhập tên nhân sự..."
                    className="w-full text-xs text-gray-700 focus:outline-none placeholder-gray-400"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Bảng Báo cáo Tháng */}
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <BarChart2 className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-gray-800">
                    Bảng Báo cáo Chấm công Tháng {String(selectedMonth).padStart(2, '0')}/{selectedYear}
                  </h2>
                  <p className="text-[11px] text-gray-500">
                    Tổng hợp từ bảng attendances • Phòng ban: {selectedDepartment} ({displayedRows.length} nhân sự)
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleGenerateAIReport(false)}
                className="px-3.5 py-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold flex items-center space-x-1.5 cursor-pointer transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                <span>Tạo báo cáo phân tích bằng AI</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gradient-to-r from-[#5b4ce2] to-[#7c3aed] text-white text-xs font-bold uppercase tracking-wider">
                    <th className="py-3.5 px-4">Nhân sự</th>
                    <th className="py-3.5 px-4">Phòng ban</th>
                    <th className="py-3.5 px-4 text-center">Tổng ngày công</th>
                    <th className="py-3.5 px-4 text-center">Nghỉ có phép</th>
                    <th className="py-3.5 px-4 text-center">Số lần đi muộn</th>
                    <th className="py-3.5 px-4 text-center">Số ngày vắng mặt</th>
                    <th className="py-3.5 px-4 text-center">Đánh giá chuyên cần</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-xs">
                  {isLoading ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-gray-400">
                        Đang tổng hợp dữ liệu chấm công tháng...
                      </td>
                    </tr>
                  ) : displayedRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-gray-400">
                        Không có nhân sự phù hợp với bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    displayedRows.map((row) => {
                      const isExcellent =
                        row.total_working_days > 0 &&
                        row.late_count === 0 &&
                        row.absent_days === 0;
                      const needsAttention =
                        row.late_count >= 2 || row.absent_days >= 1;

                      return (
                        <tr
                          key={row.user_id}
                          className="hover:bg-indigo-50/40 transition-colors"
                        >
                          {/* 1. Nhân sự */}
                          <td className="py-3.5 px-4">
                            <div className="flex items-center space-x-3">
                              <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center text-xs shrink-0">
                                {(row.employee_name || 'U')
                                  .split(' ')
                                  .filter(Boolean)
                                  .slice(-2)
                                  .map((w) => w[0]?.toUpperCase())
                                  .join('')}
                              </div>
                              <div>
                                <div className="font-bold text-gray-800 text-xs flex items-center space-x-1.5">
                                  <span>{row.employee_name}</span>
                                  {isExcellent && (
                                    <span
                                      title="Nhân sự chuyên cần xuất sắc"
                                      className="text-amber-500"
                                    >
                                      <Award className="w-3.5 h-3.5 inline" />
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-gray-400">
                                  ID: #{row.user_id} {row.username ? `• @${row.username}` : ''}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* 2. Phòng ban */}
                          <td className="py-3.5 px-4">
                            <span className="inline-flex items-center space-x-1.5 text-gray-700 font-semibold">
                              <Building2 className="w-3.5 h-3.5 text-indigo-500" />
                              <span>{row.department}</span>
                            </span>
                          </td>

                          {/* 3. Tổng ngày công */}
                          <td className="py-3.5 px-4 text-center">
                            <span className="inline-flex items-center justify-center min-w-[2.5rem] px-2.5 py-1 rounded-full font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              {row.total_working_days} ngày
                            </span>
                          </td>

                          {/* 3.1. Nghỉ có phép (Màu xanh dương) */}
                          <td className="py-3.5 px-4 text-center">
                            <span
                              className={`inline-flex items-center justify-center space-x-1 min-w-[2.5rem] px-2.5 py-1 rounded-full font-extrabold border ${
                                (row.leave_days || 0) > 0
                                  ? 'bg-sky-100 text-sky-800 border-sky-300'
                                  : 'bg-gray-50 text-gray-400 border-gray-200'
                              }`}
                            >
                              {(row.leave_days || 0) > 0 && <Palmtree className="w-3 h-3 text-sky-600 inline mr-0.5" />}
                              <span>{row.leave_days || 0} ngày</span>
                            </span>
                          </td>

                          {/* 4. Số lần đi muộn */}
                          <td className="py-3.5 px-4 text-center">
                            <span
                              className={`inline-flex items-center justify-center min-w-[2.5rem] px-2.5 py-1 rounded-full font-extrabold border ${
                                row.late_count > 0
                                  ? 'bg-amber-100 text-amber-800 border-amber-300'
                                  : 'bg-gray-50 text-gray-500 border-gray-200'
                              }`}
                            >
                              {row.late_count} lần
                            </span>
                          </td>

                          {/* 5. Số ngày vắng mặt */}
                          <td className="py-3.5 px-4 text-center">
                            <span
                              className={`inline-flex items-center justify-center min-w-[2.5rem] px-2.5 py-1 rounded-full font-extrabold border ${
                                row.absent_days > 0
                                  ? 'bg-rose-100 text-rose-700 border-rose-200'
                                  : 'bg-gray-50 text-gray-500 border-gray-200'
                              }`}
                            >
                              {row.absent_days} ngày
                            </span>
                          </td>

                          {/* 6. Xếp loại chuyên cần */}
                          <td className="py-3.5 px-4 text-center">
                            {isExcellent ? (
                              <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Xuất sắc</span>
                              </span>
                            ) : needsAttention ? (
                              <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700 border border-rose-200">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                <span>Cần nhắc nhở</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                <span>Khá</span>
                              </span>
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

      {/* Modal AI Phân tích đánh giá (AI Insights) hiển thị định dạng Markdown */}
      {isAIModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-indigo-100 w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div
              className={`px-6 py-4 text-white flex items-center justify-between shrink-0 transition-colors ${
                aiResult?.is_fallback
                  ? 'bg-gradient-to-r from-[#d97706] via-[#ea580c] to-[#c026d3]'
                  : 'bg-gradient-to-r from-[#4f46e5] via-[#6366f1] to-[#9333ea]'
              }`}
            >
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center border border-white/25">
                  <Bot className="w-5 h-5 text-amber-300" />
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <h3 className="text-base font-extrabold">
                      AI Insights — Phân tích Chuyên cần & Đánh giá Nhân sự
                    </h3>
                    {aiResult?.is_fallback ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-200 text-amber-950 border border-amber-300">
                        ⚡ AI Dự phòng (Không tốn Quota)
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-300 text-emerald-950 border border-emerald-400">
                        ✨ Google Gemini AI (Trực tuyến)
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-indigo-100 mt-0.5">
                    Kỳ báo cáo: Tháng {String(selectedMonth).padStart(2, '0')}/{selectedYear} • Phòng ban: {selectedDepartment}
                    {aiResult?.source ? ` • Nguồn: ${aiResult.source}` : ''}
                    {aiResult?.execution_time_seconds ? ` • Thời gian: ${aiResult.execution_time_seconds}s` : ''}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setIsAIModalOpen(false)}
                className="text-white/80 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6 overflow-y-auto flex-1 space-y-4">
              {isGeneratingAI ? (
                <div className="py-16 flex flex-col items-center justify-center space-y-3 text-center">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    <RefreshCw className="w-6 h-6 animate-spin" />
                  </div>
                  <p className="text-sm font-bold text-gray-800">
                    Đang kết nối Google Gemini AI và phân tích dữ liệu chuyên cần... ({elapsedSeconds}s)
                  </p>
                  <p className="text-xs text-gray-500 max-w-md">
                    Gửi prompt ẩn tới mô hình Gemini để đánh giá tình hình chuyên cần, xác định phòng ban đi muộn nhiều nhất, cá nhân xuất sắc và xây dựng khuyến nghị cho HR.
                  </p>
                </div>
              ) : aiResult ? (
                <div className="space-y-4">
                  {aiResult.is_fallback && (
                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start space-x-2.5">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold">Kích hoạt Chế độ Dự phòng: </span>
                        <span>
                          {aiResult.fallback_reason ||
                            'Do API Gemini tạm thời hết hạn mức Quota hoặc kết nối gián đoạn, hệ thống đã tự động chuyển sang Động cơ Dự phòng để đảm bảo tiến độ công việc.'}
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-2xs">
                    {renderFormattedMarkdown(aiResult.markdown)}
                  </div>
                </div>
              ) : null}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => handleGenerateAIReport(false)}
                  disabled={isGeneratingAI}
                  className="px-3.5 py-2 rounded-lg border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 text-xs font-bold flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                  title="Gửi dữ liệu tới Google Gemini AI trực tuyến"
                >
                  <Sparkles className={`w-3.5 h-3.5 ${isGeneratingAI ? 'animate-spin' : ''}`} />
                  <span>{isGeneratingAI ? `Đang phân tích (${elapsedSeconds}s)...` : 'Thử lại với Gemini AI'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleGenerateAIReport(true)}
                  disabled={isGeneratingAI}
                  className="px-3 py-2 rounded-lg border border-amber-200 bg-white hover:bg-amber-50 text-amber-800 text-xs font-bold flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                  title="Chuyển sang Bộ máy phân tích dự phòng nội bộ (không tốn Quota API)"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Dùng AI Dự phòng</span>
                </button>
              </div>

              <div className="flex items-center space-x-2">
                {aiResult?.markdown && (
                  <button
                    type="button"
                    onClick={handleCopyMarkdown}
                    className="px-3.5 py-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-bold flex items-center space-x-1.5 cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="text-emerald-600">Đã sao chép Markdown</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Sao chép Markdown</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsAIModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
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

