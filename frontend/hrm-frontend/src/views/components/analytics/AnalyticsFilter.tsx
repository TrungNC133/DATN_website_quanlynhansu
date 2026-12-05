import React from 'react';
import { Filter, Building2, Calendar, RotateCcw } from 'lucide-react';
import { AnalyticsFilterState } from '../../../types/analytics.types';
import { getDefaultDateRange } from '../../../controllers/useAnalyticsController';

interface AnalyticsFilterProps {
  filters: AnalyticsFilterState;
  availableDepartments: string[];
  onFilterChange: (field: keyof AnalyticsFilterState, value: string) => void;
  onApplyPreset: (preset: '7d' | '30d' | 'this_month') => void;
  onReset: () => void;
}

export const AnalyticsFilter: React.FC<AnalyticsFilterProps> = ({
  filters,
  availableDepartments,
  onFilterChange,
  onApplyPreset,
  onReset,
}) => {
  const defaultRange = getDefaultDateRange();
  const isModified =
    Boolean(filters.department) ||
    filters.dateFrom !== defaultRange.dateFrom ||
    filters.dateTo !== defaultRange.dateTo;

  const inputStyle: React.CSSProperties = {
    backgroundColor: 'var(--bg-page, #f8fafc)',
    borderColor: 'var(--border-color, #e2e8f0)',
    color: 'var(--text-primary, #0f172a)',
  };

  return (
    <div
      className="rounded-xl p-4 border shadow-sm space-y-3"
      style={{
        backgroundColor: 'var(--bg-surface, #ffffff)',
        borderColor: 'var(--border-color, #e2e8f0)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex items-center space-x-2 text-sm font-bold"
          style={{ color: 'var(--text-primary, #0f172a)' }}
        >
          <Filter className="w-4 h-4" style={{ color: 'var(--accent, #0284c7)' }} />
          <span>Bộ lọc phân tích</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: '7d', label: '7 ngày' },
              { id: '30d', label: '30 ngày' },
              { id: 'this_month', label: 'Tháng này' },
            ] as const
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onApplyPreset(p.id)}
              className="px-2.5 py-1 rounded-md border text-[11px] font-medium transition-opacity hover:opacity-80"
              style={{
                backgroundColor: 'var(--bg-surface-alt, #f1f5f9)',
                borderColor: 'var(--border-color, #e2e8f0)',
                color: 'var(--text-secondary, #334155)',
              }}
            >
              {p.label}
            </button>
          ))}

          {isModified && (
            <button
              type="button"
              onClick={onReset}
              className="flex items-center space-x-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-opacity hover:opacity-80"
              style={{
                borderColor: '#ef4444',
                color: '#ef4444',
                backgroundColor: 'transparent',
              }}
              title="Đặt lại toàn bộ bộ lọc về mặc định"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Xóa bộ lọc</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="space-y-1">
          <label
            className="flex items-center space-x-1.5 text-xs font-medium"
            style={{ color: 'var(--text-muted, #64748b)' }}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Phòng ban ({availableDepartments.length})</span>
          </label>
          <select
            value={filters.department}
            onChange={(e) => onFilterChange('department', e.target.value)}
            className="w-full text-xs px-3 py-2 border rounded-lg focus:outline-none cursor-pointer"
            style={inputStyle}
          >
            <option value="">Tất cả phòng ban (Toàn công ty)</option>
            {availableDepartments.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label
            className="flex items-center space-x-1.5 text-xs font-medium"
            style={{ color: 'var(--text-muted, #64748b)' }}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Từ ngày</span>
          </label>
          <input
            type="date"
            value={filters.dateFrom}
            max={filters.dateTo || undefined}
            onChange={(e) => onFilterChange('dateFrom', e.target.value)}
            className="w-full text-xs px-3 py-2 border rounded-lg focus:outline-none"
            style={inputStyle}
          />
        </div>

        <div className="space-y-1">
          <label
            className="flex items-center space-x-1.5 text-xs font-medium"
            style={{ color: 'var(--text-muted, #64748b)' }}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Đến ngày</span>
          </label>
          <input
            type="date"
            value={filters.dateTo}
            min={filters.dateFrom || undefined}
            onChange={(e) => onFilterChange('dateTo', e.target.value)}
            className="w-full text-xs px-3 py-2 border rounded-lg focus:outline-none"
            style={inputStyle}
          />
        </div>
      </div>
    </div>
  );
};
