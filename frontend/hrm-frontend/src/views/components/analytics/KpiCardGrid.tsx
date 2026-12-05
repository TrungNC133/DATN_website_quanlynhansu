import React from 'react';
import { Users, Layers, CalendarCheck, UserPlus } from 'lucide-react';
import { KpiSummary } from '../../../types/analytics.types';

interface KpiCardGridProps {
  kpi: KpiSummary | null;
  loading: boolean;
  dateRangeLabel: string;
}

export const KpiCardGrid: React.FC<KpiCardGridProps> = ({ kpi, loading, dateRangeLabel }) => {
  if (loading || !kpi) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-28 rounded-xl border animate-pulse"
            style={{
              backgroundColor: 'var(--bg-surface-alt, #f1f5f9)',
              borderColor: 'var(--border-color, #e2e8f0)',
            }}
          />
        ))}
      </div>
    );
  }

  const cards = [
    {
      title: 'Tổng nhân sự',
      value: String(kpi.totalEmployees),
      subtitle: `${kpi.totalActive} đang làm • ${kpi.totalProbation} thử việc • ${kpi.totalResigned} đã nghỉ`,
      scope: 'Hiện tại (không phụ thuộc khoảng ngày)',
      accent: '#0d9488',
      icon: <Users className="w-5 h-5" />,
    },
    {
      title: 'Phòng ban có nhân sự',
      value: String(kpi.totalDepartments),
      subtitle:
        kpi.averageExperienceYears !== null || kpi.averageAge !== null
          ? `KN TB: ${kpi.averageExperienceYears !== null ? `${kpi.averageExperienceYears} năm` : '—'} • Tuổi TB: ${kpi.averageAge !== null ? kpi.averageAge : '—'}`
          : 'Chưa đủ dữ liệu kinh nghiệm / độ tuổi',
      scope: 'Hiện tại (theo phòng ban đang lọc)',
      accent: '#0284c7',
      icon: <Layers className="w-5 h-5" />,
    },
    {
      title: 'Tỷ lệ đi làm',
      value: kpi.attendanceRatePercent !== null ? `${kpi.attendanceRatePercent}%` : '—',
      subtitle:
        kpi.attendanceWorkRecords > 0
          ? `Trên ${kpi.attendanceWorkRecords} lượt công (trừ CN, lễ, nghỉ phép)`
          : 'Chưa có dữ liệu chấm công trong khoảng này',
      scope: `Khoảng ${dateRangeLabel}`,
      accent: '#6366f1',
      icon: <CalendarCheck className="w-5 h-5" />,
    },
    {
      title: 'Nhân sự mới nhận việc',
      value: String(kpi.newHiresInRange),
      subtitle: 'Tính theo ngày vào làm (hire_date)',
      scope: `Khoảng ${dateRangeLabel}`,
      accent: '#d97706',
      icon: <UserPlus className="w-5 h-5" />,
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {cards.map((card) => (
        <div
          key={card.title}
          className="rounded-xl p-4 border shadow-sm flex flex-col justify-between gap-2"
          style={{
            backgroundColor: 'var(--bg-surface, #ffffff)',
            borderColor: 'var(--border-color, #e2e8f0)',
            borderTopWidth: '3px',
            borderTopColor: card.accent,
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p
                className="text-xs font-semibold"
                style={{ color: 'var(--text-muted, #64748b)' }}
              >
                {card.title}
              </p>
              <h2
                className="text-2xl font-bold tracking-tight mt-0.5"
                style={{ color: 'var(--text-primary, #0f172a)' }}
              >
                {card.value}
              </h2>
            </div>
            <div
              className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--bg-surface-alt, #f1f5f9)',
                color: card.accent,
              }}
            >
              {card.icon}
            </div>
          </div>

          <div className="space-y-0.5">
            <p
              className="text-[11px] leading-snug"
              style={{ color: 'var(--text-secondary, #334155)' }}
            >
              {card.subtitle}
            </p>
            <p className="text-[10px]" style={{ color: 'var(--text-muted, #64748b)' }}>
              {card.scope}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
};
