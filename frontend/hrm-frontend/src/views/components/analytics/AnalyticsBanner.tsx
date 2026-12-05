import React from 'react';
import { Activity, RefreshCw } from 'lucide-react';

interface AnalyticsBannerProps {
  isRefreshing: boolean;
  onRefresh: () => void;
  dateRangeLabel?: string;
}

export const AnalyticsBanner: React.FC<AnalyticsBannerProps> = ({
  isRefreshing,
  onRefresh,
  dateRangeLabel,
}) => {
  return (
    <div
      className="rounded-xl p-4 border flex flex-wrap items-center justify-between gap-3 shadow-sm"
      style={{
        backgroundColor: 'var(--bg-surface, #ffffff)',
        borderColor: 'var(--border-color, #e2e8f0)',
      }}
    >
      <div className="flex items-center space-x-3">
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center"
          style={{
            backgroundColor: 'var(--bg-surface-alt, #f1f5f9)',
            color: 'var(--accent, #0284c7)',
          }}
        >
          <Activity className="w-5 h-5" />
        </div>
        <div>
          <h1
            className="text-lg font-bold tracking-tight"
            style={{ color: 'var(--text-primary, #0f172a)' }}
          >
            Phân tích nhân sự
          </h1>
          <p className="text-xs" style={{ color: 'var(--text-muted, #64748b)' }}>
            Số liệu tổng hợp trực tiếp từ cơ sở dữ liệu
            {dateRangeLabel ? ` • Chấm công & tuyển mới: ${dateRangeLabel}` : ''}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onRefresh}
        disabled={isRefreshing}
        className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-opacity hover:opacity-85 disabled:opacity-50"
        style={{
          backgroundColor: 'var(--bg-surface-alt, #f1f5f9)',
          borderColor: 'var(--border-color, #e2e8f0)',
          color: 'var(--text-primary, #0f172a)',
        }}
      >
        <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
        <span>Làm mới</span>
      </button>
    </div>
  );
};
