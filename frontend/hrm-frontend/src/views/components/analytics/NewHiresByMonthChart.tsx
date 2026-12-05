import React, { useState } from 'react';
import { UserPlus, Inbox } from 'lucide-react';
import { NewHireMonthPoint } from '../../../types/analytics.types';

interface NewHiresByMonthChartProps {
  data: NewHireMonthPoint[];
  departmentFilter?: string;
  loading?: boolean;
}

export const NewHiresByMonthChart: React.FC<NewHiresByMonthChartProps> = ({
  data,
  departmentFilter,
  loading = false,
}) => {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const totalHires = data.reduce((acc, d) => acc + d.count, 0);
  const maxVal = data.length > 0 ? Math.max(...data.map((d) => d.count), 1) : 1;

  return (
    <div
      className="rounded-xl p-5 border shadow-sm flex flex-col justify-between min-h-[260px]"
      style={{
        backgroundColor: 'var(--bg-surface, #ffffff)',
        borderColor: 'var(--border-color, #e2e8f0)',
      }}
    >
      <div className="flex items-start justify-between gap-2 mb-4">
        <div className="flex items-center space-x-2.5">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--bg-surface-alt, #f1f5f9)',
              color: '#d97706',
            }}
          >
            <UserPlus className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
              Nhân sự mới theo tháng
            </h3>
            <p className="text-[11px]" style={{ color: 'var(--text-muted, #64748b)' }}>
              Thống kê theo ngày vào làm (hire_date){departmentFilter ? ` • Phòng ${departmentFilter}` : ''}
            </p>
          </div>
        </div>
        <span
          className="text-xs font-mono font-semibold"
          style={{ color: 'var(--text-secondary, #334155)' }}
        >
          Tổng: {totalHires} NV
        </span>
      </div>

      {loading ? (
        <div
          className="h-44 rounded-lg animate-pulse"
          style={{ backgroundColor: 'var(--bg-surface-alt, #f1f5f9)' }}
        />
      ) : data.length === 0 || totalHires === 0 ? (
        <div
          className="flex-1 flex flex-col items-center justify-center py-10 space-y-2"
          style={{ color: 'var(--text-muted, #64748b)' }}
        >
          <Inbox className="w-9 h-9 opacity-50 stroke-1" />
          <p className="text-xs">Chưa có dữ liệu trong khoảng này</p>
        </div>
      ) : (
        <div className="h-48 flex items-end gap-2 pt-6 pb-6 px-2">
          {data.map((pt, idx) => {
            const pct = pt.count > 0 ? Math.max(8, (pt.count / maxVal) * 100) : 2;
            const isSelected = activeIdx === idx;
            return (
              <div
                key={pt.month}
                onMouseEnter={() => setActiveIdx(idx)}
                onMouseLeave={() => setActiveIdx(null)}
                onClick={() => setActiveIdx(isSelected ? null : idx)}
                className="flex-1 h-full flex flex-col items-center justify-end relative cursor-pointer"
                title={`Tháng ${pt.month}: ${pt.count} nhân sự mới`}
              >
                <span
                  className="text-[11px] font-mono font-semibold mb-1"
                  style={{
                    color:
                      pt.count > 0
                        ? 'var(--text-primary, #0f172a)'
                        : 'var(--text-muted, #64748b)',
                  }}
                >
                  {pt.count}
                </span>
                <div
                  className="w-full max-w-[36px] rounded-t-md transition-all duration-200"
                  style={{
                    height: `${pct}%`,
                    backgroundColor: pt.count > 0 ? '#0284c7' : 'var(--bg-surface-alt, #e2e8f0)',
                    opacity: isSelected ? 1 : 0.85,
                  }}
                />
                <span
                  className="absolute top-full mt-1.5 text-[10px] font-mono whitespace-nowrap"
                  style={{
                    color: isSelected
                      ? 'var(--text-primary, #0f172a)'
                      : 'var(--text-muted, #64748b)',
                    fontWeight: isSelected ? 700 : 400,
                  }}
                >
                  {pt.month}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
