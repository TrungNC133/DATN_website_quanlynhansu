import React, { useState } from 'react';
import { Calendar, Inbox } from 'lucide-react';
import { AttendanceDailyPoint, AttendanceSummary } from '../../../types/analytics.types';

interface AttendanceTrendChartProps {
  data: AttendanceDailyPoint[];
  summary: AttendanceSummary | null;
  dateRangeLabel: string;
  loading?: boolean;
}

const SERIES = [
  { key: 'onTime' as const, label: 'Đúng giờ', color: '#10b981' },
  { key: 'late' as const, label: 'Đi muộn', color: '#f59e0b' },
  { key: 'earlyLeave' as const, label: 'Về sớm', color: '#8b5cf6' },
  { key: 'absent' as const, label: 'Vắng mặt', color: '#ef4444' },
];

export const AttendanceTrendChart: React.FC<AttendanceTrendChartProps> = ({
  data,
  summary,
  dateRangeLabel,
  loading = false,
}) => {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const maxTotal =
    data.length > 0
      ? Math.max(...data.map((d) => d.onTime + d.late + d.earlyLeave + d.absent), 1)
      : 1;
  const activePoint = activeIdx !== null && data[activeIdx] ? data[activeIdx] : null;
  const labelStep = data.length > 18 ? Math.ceil(data.length / 10) : data.length > 10 ? 2 : 1;

  return (
    <div
      className="rounded-xl p-5 border shadow-sm space-y-4"
      style={{
        backgroundColor: 'var(--bg-surface, #ffffff)',
        borderColor: 'var(--border-color, #e2e8f0)',
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center space-x-2.5">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--bg-surface-alt, #f1f5f9)',
              color: '#0284c7',
            }}
          >
            <Calendar className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
              Tình hình chấm công theo ngày
            </h3>
            <p className="text-[11px]" style={{ color: 'var(--text-muted, #64748b)' }}>
              Khoảng {dateRangeLabel} • Đã loại Chủ nhật, ngày lễ và tài khoản không có hồ sơ NV
            </p>
          </div>
        </div>

        {summary && summary.totalWorkRecords > 0 && (
          <div
            className="flex flex-wrap items-center gap-3 text-[11px] font-mono"
            style={{ color: 'var(--text-secondary, #334155)' }}
          >
            <span>Đúng giờ: <b>{summary.onTime}</b></span>
            <span>Đi muộn: <b>{summary.late}</b></span>
            <span>Về sớm: <b>{summary.earlyLeave}</b></span>
            <span>Vắng: <b>{summary.absent}</b></span>
            {summary.leave > 0 && <span>Nghỉ phép: <b>{summary.leave}</b></span>}
          </div>
        )}
      </div>

      {loading ? (
        <div
          className="h-56 rounded-lg animate-pulse"
          style={{ backgroundColor: 'var(--bg-surface-alt, #f1f5f9)' }}
        />
      ) : data.length === 0 ? (
        <div
          className="flex flex-col items-center justify-center py-12 space-y-2"
          style={{ color: 'var(--text-muted, #64748b)' }}
        >
          <Inbox className="w-9 h-9 opacity-50 stroke-1" />
          <p className="text-xs">Chưa có dữ liệu trong khoảng này</p>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Tooltip chi tiết cố định trên cùng khi hover/chạm để không bao giờ bị tràn khung */}
          <div
            className="min-h-[34px] rounded-lg px-3 py-1.5 border flex flex-wrap items-center justify-between gap-2 text-xs"
            style={{
              backgroundColor: 'var(--bg-surface-alt, #f1f5f9)',
              borderColor: 'var(--border-color, #e2e8f0)',
              color: 'var(--text-primary, #0f172a)',
            }}
          >
            {activePoint ? (
              <>
                <span className="font-bold">Ngày {activePoint.date}</span>
                <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                  <span style={{ color: '#10b981' }}>Đúng giờ: <b>{activePoint.onTime}</b></span>
                  <span style={{ color: '#f59e0b' }}>Đi muộn: <b>{activePoint.late}</b></span>
                  <span style={{ color: '#8b5cf6' }}>Về sớm: <b>{activePoint.earlyLeave}</b></span>
                  <span style={{ color: '#ef4444' }}>Vắng: <b>{activePoint.absent}</b></span>
                  <span style={{ color: '#0ea5e9' }}>Nghỉ phép: <b>{activePoint.leave}</b></span>
                </div>
              </>
            ) : (
              <span className="text-[11px]" style={{ color: 'var(--text-muted, #64748b)' }}>
                Di chuột hoặc chạm vào từng cột ngày để xem số liệu chi tiết.
              </span>
            )}
          </div>

          {/* Cột chồng theo ngày */}
          <div className="overflow-x-auto pb-1">
            <div className="min-w-[420px] h-52 flex items-end gap-1.5 pt-4 pb-6 px-2 relative">
              {data.map((pt, idx) => {
                const total = pt.onTime + pt.late + pt.earlyLeave + pt.absent;
                const colHeightPct = total > 0 ? Math.max(6, (total / maxTotal) * 100) : 0;
                const isSelected = activeIdx === idx;
                const showLabel = idx % labelStep === 0 || idx === data.length - 1;

                return (
                  <div
                    key={pt.date}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onMouseLeave={() => setActiveIdx(null)}
                    onClick={() => setActiveIdx(isSelected ? null : idx)}
                    className="flex-1 min-w-[14px] h-full flex flex-col items-center justify-end relative cursor-pointer group"
                  >
                    <div
                      className="w-full max-w-[26px] flex flex-col-reverse rounded-t overflow-hidden transition-all"
                      style={{
                        height: `${colHeightPct}%`,
                        outline: isSelected ? '2px solid var(--accent, #0284c7)' : 'none',
                        outlineOffset: '1px',
                      }}
                    >
                      {SERIES.map((s) => {
                        const val = pt[s.key];
                        if (val <= 0 || total <= 0) return null;
                        const segPct = (val / total) * 100;
                        return (
                          <div
                            key={s.key}
                            style={{
                              height: `${segPct}%`,
                              backgroundColor: s.color,
                            }}
                          />
                        );
                      })}
                    </div>

                    {showLabel && (
                      <span
                        className="absolute top-full mt-1.5 text-[10px] font-mono whitespace-nowrap select-none"
                        style={{
                          color: isSelected
                            ? 'var(--text-primary, #0f172a)'
                            : 'var(--text-muted, #64748b)',
                          fontWeight: isSelected ? 700 : 400,
                        }}
                      >
                        {pt.label}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Chú thích */}
          <div
            className="flex flex-wrap items-center justify-center gap-4 pt-2 border-t text-[11px]"
            style={{ borderColor: 'var(--border-color, #e2e8f0)' }}
          >
            {SERIES.map((s) => (
              <div key={s.key} className="flex items-center space-x-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-sm"
                  style={{ backgroundColor: s.color }}
                />
                <span style={{ color: 'var(--text-secondary, #334155)' }}>{s.label}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
