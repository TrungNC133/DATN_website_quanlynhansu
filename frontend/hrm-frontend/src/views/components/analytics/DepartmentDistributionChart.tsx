import React, { useState } from 'react';
import { BarChart3, Inbox } from 'lucide-react';
import { DepartmentDistribution } from '../../../types/analytics.types';

interface DepartmentDistributionChartProps {
  data: DepartmentDistribution[];
  mode: 'department' | 'position';
  departmentFilter?: string;
  loading?: boolean;
}

export const DepartmentDistributionChart: React.FC<DepartmentDistributionChartProps> = ({
  data,
  mode,
  departmentFilter,
  loading = false,
}) => {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const title =
    mode === 'position' && departmentFilter
      ? `Nhân sự theo chức danh — ${departmentFilter}`
      : 'Phân bố nhân sự theo phòng ban';
  const subtitle =
    mode === 'position' && departmentFilter
      ? `Số lượng và tỷ trọng theo vị trí công việc • Không phụ thuộc khoảng ngày`
      : `Số lượng nhân sự hiện tại (${data.length} phòng ban) • Không phụ thuộc khoảng ngày`;

  const maxCount = data.length > 0 ? Math.max(...data.map((d) => d.count), 1) : 1;

  return (
    <div
      className="rounded-xl p-5 border shadow-sm flex flex-col justify-between min-h-[320px]"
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
              color: '#0d9488',
            }}
          >
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
              {title}
            </h3>
            <p className="text-[11px]" style={{ color: 'var(--text-muted, #64748b)' }}>
              {subtitle}
            </p>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3 flex-1 py-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="h-6 rounded animate-pulse"
              style={{ backgroundColor: 'var(--bg-surface-alt, #f1f5f9)' }}
            />
          ))}
        </div>
      ) : data.length === 0 ? (
        <div
          className="flex-1 flex flex-col items-center justify-center py-10 space-y-2"
          style={{ color: 'var(--text-muted, #64748b)' }}
        >
          <Inbox className="w-9 h-9 opacity-50 stroke-1" />
          <p className="text-xs">Chưa có dữ liệu nhân sự theo phòng ban</p>
        </div>
      ) : (
        <div className="space-y-2.5 flex-1 overflow-y-auto max-h-[340px] pr-1">
          {data.map((item, idx) => {
            const widthPct = Math.max(4, (item.count / maxCount) * 100);
            const isActive = activeIdx === idx;
            return (
              <div
                key={item.name}
                onMouseEnter={() => setActiveIdx(idx)}
                onMouseLeave={() => setActiveIdx(null)}
                onClick={() => setActiveIdx(isActive ? null : idx)}
                className="rounded-lg px-2 py-1.5 transition-colors cursor-pointer"
                style={{
                  backgroundColor: isActive ? 'var(--bg-hover, #f8fafc)' : 'transparent',
                }}
                title={`${item.name}: ${item.count} nhân sự (${item.percentage}%)`}
              >
                <div className="flex items-center justify-between text-xs mb-1 gap-2">
                  <span
                    className="font-medium truncate"
                    style={{ color: 'var(--text-primary, #0f172a)' }}
                  >
                    {item.name}
                  </span>
                  <span
                    className="font-mono font-semibold shrink-0"
                    style={{ color: 'var(--text-secondary, #334155)' }}
                  >
                    {item.count} NV ({item.percentage}%)
                  </span>
                </div>
                <div
                  className="w-full h-2.5 rounded-full overflow-hidden"
                  style={{ backgroundColor: 'var(--bg-surface-alt, #f1f5f9)' }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${widthPct}%`,
                      backgroundColor: item.color || '#0284c7',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
