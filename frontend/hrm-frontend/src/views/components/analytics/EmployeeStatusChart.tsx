import React, { useState } from 'react';
import { PieChart, Inbox } from 'lucide-react';
import { StatusBreakdown } from '../../../types/analytics.types';

interface EmployeeStatusChartProps {
  data: StatusBreakdown[];
  totalEmployees: number;
  loading?: boolean;
}

const STATUS_COLORS: Record<string, string> = {
  'Đang làm việc': '#10b981',
  'Thử việc': '#f59e0b',
  'Nghỉ phép': '#0ea5e9',
  'Đã nghỉ việc': '#ef4444',
};

export const EmployeeStatusChart: React.FC<EmployeeStatusChartProps> = ({
  data,
  totalEmployees,
  loading = false,
}) => {
  const [activeStatus, setActiveStatus] = useState<string | null>(null);

  const nonZero = data.filter((d) => d.count > 0);
  const radius = 56;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;
  const segments = nonZero.map((item) => {
    const fraction = totalEmployees > 0 ? item.count / totalEmployees : 0;
    const dash = fraction * circumference;
    const offset = -cumulative * circumference;
    cumulative += fraction;
    return {
      ...item,
      color: STATUS_COLORS[item.status] || '#8b5cf6',
      dash,
      offset,
    };
  });

  const hovered = activeStatus ? data.find((d) => d.status === activeStatus) : null;

  return (
    <div
      className="rounded-xl p-5 border shadow-sm flex flex-col justify-between min-h-[320px]"
      style={{
        backgroundColor: 'var(--bg-surface, #ffffff)',
        borderColor: 'var(--border-color, #e2e8f0)',
      }}
    >
      <div className="flex items-center space-x-2.5 mb-4">
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
          style={{
            backgroundColor: 'var(--bg-surface-alt, #f1f5f9)',
            color: '#6366f1',
          }}
        >
          <PieChart className="w-4 h-4" />
        </div>
        <div>
          <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
            Cơ cấu theo trạng thái làm việc
          </h3>
          <p className="text-[11px]" style={{ color: 'var(--text-muted, #64748b)' }}>
            Khớp Danh sách nhân sự • Không phụ thuộc khoảng ngày
          </p>
        </div>
      </div>

      {loading ? (
        <div className="flex-1 flex items-center justify-center">
          <div
            className="w-36 h-36 rounded-full animate-pulse"
            style={{ backgroundColor: 'var(--bg-surface-alt, #f1f5f9)' }}
          />
        </div>
      ) : totalEmployees === 0 ? (
        <div
          className="flex-1 flex flex-col items-center justify-center py-10 space-y-2"
          style={{ color: 'var(--text-muted, #64748b)' }}
        >
          <Inbox className="w-9 h-9 opacity-50 stroke-1" />
          <p className="text-xs">Chưa có dữ liệu nhân sự</p>
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center gap-4">
          <div className="relative w-40 h-40">
            <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke="var(--bg-surface-alt, #f1f5f9)"
                strokeWidth="18"
              />
              {segments.map((seg) => {
                const isSelected = activeStatus === seg.status;
                return (
                  <circle
                    key={seg.status}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={isSelected ? 22 : 18}
                    strokeDasharray={`${seg.dash} ${circumference}`}
                    strokeDashoffset={seg.offset}
                    className="transition-all duration-200 cursor-pointer"
                    onMouseEnter={() => setActiveStatus(seg.status)}
                    onMouseLeave={() => setActiveStatus(null)}
                    onClick={() =>
                      setActiveStatus(activeStatus === seg.status ? null : seg.status)
                    }
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-3">
              <span
                className="text-xl font-bold leading-tight"
                style={{ color: 'var(--text-primary, #0f172a)' }}
              >
                {hovered ? hovered.count : totalEmployees}
              </span>
              <span
                className="text-[10px] leading-tight mt-0.5 truncate max-w-[90px]"
                style={{ color: 'var(--text-muted, #64748b)' }}
              >
                {hovered ? hovered.status : 'Tổng nhân sự'}
              </span>
            </div>
          </div>

          <div className="w-full space-y-1.5">
            {data.map((item) => {
              const color = STATUS_COLORS[item.status] || '#8b5cf6';
              const isSelected = activeStatus === item.status;
              return (
                <div
                  key={item.status}
                  onMouseEnter={() => setActiveStatus(item.status)}
                  onMouseLeave={() => setActiveStatus(null)}
                  onClick={() =>
                    setActiveStatus(activeStatus === item.status ? null : item.status)
                  }
                  className="flex items-center justify-between text-xs px-2 py-1 rounded-md cursor-pointer transition-colors"
                  style={{
                    backgroundColor: isSelected ? 'var(--bg-hover, #f8fafc)' : 'transparent',
                  }}
                >
                  <div className="flex items-center space-x-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: color }}
                    />
                    <span
                      className="truncate"
                      style={{ color: 'var(--text-primary, #0f172a)' }}
                    >
                      {item.status}
                    </span>
                  </div>
                  <span
                    className="font-mono font-semibold shrink-0"
                    style={{ color: 'var(--text-secondary, #334155)' }}
                  >
                    {item.count} ({item.percentage}%)
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
