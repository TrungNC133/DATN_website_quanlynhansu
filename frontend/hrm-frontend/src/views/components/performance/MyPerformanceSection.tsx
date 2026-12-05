import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  PerformanceModel,
  PersonalPerformanceResult,
} from '../../../models/performance.model';

const GRADE_STYLE: Record<string, string> = {
  A: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  B: 'bg-blue-100 text-blue-800 border-blue-300',
  C: 'bg-amber-100 text-amber-800 border-amber-300',
  D: 'bg-rose-100 text-rose-800 border-rose-300',
};

export const MyPerformanceSection: React.FC = () => {
  const [results, setResults] = useState<PersonalPerformanceResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const loadResults = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await PerformanceModel.getMyResults();
      setResults(data);
      if (data.length > 0 && expandedId === null) {
        setExpandedId(data[0].period_id);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không tải được kết quả đánh giá của bạn.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadResults();
  }, []);

  return (
    <div className="space-y-4">
      <div
        className="p-5 rounded-2xl border flex flex-wrap items-center justify-between gap-4"
        style={{
          backgroundColor: 'var(--bg-surface, #ffffff)',
          borderColor: 'var(--border-color, #e2e8f0)',
        }}
      >
        <div>
          <h2 className="text-lg font-extrabold flex items-center gap-2" style={{ color: 'var(--text-primary, #0f172a)' }}>
            <Award className="w-5 h-5 text-blue-600" />
            Đánh giá hiệu suất của tôi
          </h2>
          <p className="text-xs mt-1" style={{ color: 'var(--text-muted, #64748b)' }}>
            Hiển thị kết quả các kỳ đánh giá đã được chốt chính thức.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadResults()}
          className="px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
            borderColor: 'var(--border-color, #cbd5e1)',
            color: 'var(--text-primary, #0f172a)',
          }}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Tải lại
        </button>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl border border-rose-300 bg-rose-500/10 text-rose-600 text-sm font-medium flex items-start gap-2.5">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div
          className="p-12 rounded-2xl border flex items-center justify-center gap-2 text-sm"
          style={{
            backgroundColor: 'var(--bg-surface, #ffffff)',
            borderColor: 'var(--border-color, #e2e8f0)',
            color: 'var(--text-muted, #64748b)',
          }}
        >
          <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
          Đang tải kết quả đánh giá...
        </div>
      ) : results.length === 0 && !errorMsg ? (
        <div
          className="p-12 rounded-2xl border text-center space-y-2"
          style={{
            backgroundColor: 'var(--bg-surface, #ffffff)',
            borderColor: 'var(--border-color, #e2e8f0)',
          }}
        >
          <Award className="w-10 h-10 mx-auto text-slate-400 opacity-70" />
          <p className="text-sm font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
            Chưa có kết quả đánh giá nào
          </p>
          <p className="text-xs" style={{ color: 'var(--text-muted, #64748b)' }}>
            Kết quả sẽ hiển thị tại đây ngay khi kỳ đánh giá hiệu suất được chốt.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {results.map((item) => {
            const isExpanded = expandedId === item.period_id;
            const att = item.attendance_stats || {};
            return (
              <div
                key={item.period_id}
                className="rounded-2xl border overflow-hidden"
                style={{
                  backgroundColor: 'var(--bg-surface, #ffffff)',
                  borderColor: 'var(--border-color, #e2e8f0)',
                }}
              >
                {/* Card Header */}
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : item.period_id)}
                  className="w-full px-5 py-4 flex flex-wrap items-center justify-between gap-4 text-left cursor-pointer transition-colors"
                  style={{
                    backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                  }}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base font-extrabold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                        {item.period_name}
                      </span>
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-semibold border"
                        style={{
                          backgroundColor: 'var(--bg-surface, #ffffff)',
                          borderColor: 'var(--border-color, #cbd5e1)',
                          color: 'var(--text-secondary, #475569)',
                        }}
                      >
                        {item.period_type}
                      </span>
                      {item.ai_assisted && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold border bg-violet-500/15 text-violet-600 border-violet-400/40 inline-flex items-center gap-1">
                          <Sparkles className="w-3 h-3" />
                          Có hỗ trợ AI
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs" style={{ color: 'var(--text-muted, #64748b)' }}>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        {item.start_date} → {item.end_date}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Người đánh giá: <strong>{item.evaluator_role_label}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="text-xl font-extrabold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                        {item.total_score !== null ? item.total_score.toFixed(2) : '—'}
                        <span className="text-xs font-normal ml-0.5" style={{ color: 'var(--text-muted, #64748b)' }}>
                          /5
                        </span>
                      </div>
                    </div>
                    {item.grade && (
                      <span
                        className={`px-3 py-1 rounded-xl border text-xs font-extrabold ${
                          GRADE_STYLE[item.grade] || 'bg-slate-100 text-slate-700 border-slate-300'
                        }`}
                      >
                        Loại {item.grade} {item.grade_label ? `— ${item.grade_label}` : ''}
                      </span>
                    )}
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4" style={{ color: 'var(--text-muted, #64748b)' }} />
                    ) : (
                      <ChevronDown className="w-4 h-4" style={{ color: 'var(--text-muted, #64748b)' }} />
                    )}
                  </div>
                </button>

                {/* Card Details */}
                {isExpanded && (
                  <div className="p-5 space-y-5 border-t" style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
                    {/* Per-criterion breakdown */}
                    <div className="space-y-2.5">
                      {item.defaulted_criteria && item.defaulted_criteria.length > 0 && (
                        <div className="p-3 rounded-xl border border-amber-300 bg-amber-500/10 text-amber-700 text-xs flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>
                            {item.defaulted_note || 'Chưa có dữ liệu đánh giá, tạm tính mức Đạt'} (áp dụng cho các tiêu chí có nhãn <strong>Mặc định</strong> bên dưới).
                          </span>
                        </div>
                      )}
                      <h4 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted, #64748b)' }}>
                        Điểm chi tiết từng tiêu chí
                      </h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {item.criteria_scores.map((c) => {
                          const pct = c.score !== null ? Math.min(100, Math.max(0, (Number(c.score) / 5) * 100)) : 0;
                          return (
                            <div
                              key={c.key}
                              className="p-3.5 rounded-xl border space-y-2"
                              style={{
                                backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                                borderColor: 'var(--border-color, #e2e8f0)',
                              }}
                            >
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                                  {c.name}
                                  {c.source === 'auto' && (
                                    <span className="ml-1.5 text-[10px] font-semibold text-emerald-600">(Tự động)</span>
                                  )}
                                  {c.is_defaulted && (
                                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 text-[10px] font-semibold">
                                      Mặc định — Đạt
                                    </span>
                                  )}
                                </span>
                                <span className="font-extrabold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                                  {c.score !== null ? Number(c.score).toFixed(c.source === 'auto' ? 2 : 0) : '—'} / 5{' '}
                                  <span className="font-normal" style={{ color: 'var(--text-muted, #64748b)' }}>
                                    ({c.weight}%)
                                  </span>
                                </span>
                              </div>
                              <div className="h-2 rounded-full overflow-hidden bg-slate-400/20">
                                <div
                                  className="h-full rounded-full bg-blue-600 transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Attendance summary */}
                    {item.attendance_stats && (
                      <div
                        className="p-3.5 rounded-xl border flex flex-wrap items-center gap-4 text-xs"
                        style={{
                          backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                          borderColor: 'var(--border-color, #e2e8f0)',
                          color: 'var(--text-secondary, #475569)',
                        }}
                      >
                        <span className="font-bold inline-flex items-center gap-1.5 text-emerald-600">
                          <Clock className="w-3.5 h-3.5" />
                          Chấm công trong kỳ:
                        </span>
                        <span>Đi làm: <strong>{att.present_days ?? 0}</strong> ngày</span>
                        <span>Đi muộn: <strong>{att.late_days ?? 0}</strong> lần</span>
                        <span>Vắng: <strong>{att.absent_days ?? 0}</strong> ngày</span>
                        <span>Nghỉ phép: <strong>{att.leave_days ?? 0}</strong> ngày</span>
                      </div>
                    )}

                    {/* Comments */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div
                        className="p-4 rounded-xl border space-y-1.5"
                        style={{
                          backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                          borderColor: 'var(--border-color, #e2e8f0)',
                        }}
                      >
                        <div className="text-xs font-bold text-emerald-600 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Điểm mạnh
                        </div>
                        <p className="text-xs whitespace-pre-line" style={{ color: 'var(--text-primary, #0f172a)' }}>
                          {item.strengths?.trim() || 'Không có nhận xét.'}
                        </p>
                      </div>
                      <div
                        className="p-4 rounded-xl border space-y-1.5"
                        style={{
                          backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                          borderColor: 'var(--border-color, #e2e8f0)',
                        }}
                      >
                        <div className="text-xs font-bold text-amber-600 flex items-center gap-1.5">
                          <Award className="w-3.5 h-3.5" />
                          Điểm cần cải thiện
                        </div>
                        <p className="text-xs whitespace-pre-line" style={{ color: 'var(--text-primary, #0f172a)' }}>
                          {item.improvements?.trim() || 'Không có nhận xét.'}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
