import React from 'react';
import { Users, Cake, Briefcase, Inbox } from 'lucide-react';
import { DemographicGroup } from '../../../types/analytics.types';

interface DemographicsGridProps {
  demographics: DemographicGroup[];
  loading?: boolean;
}

const GROUP_ACCENTS: Record<string, string> = {
  gender: '#0ea5e9',
  age: '#10b981',
  experience: '#8b5cf6',
};

export const DemographicsGrid: React.FC<DemographicsGridProps> = ({
  demographics,
  loading = false,
}) => {
  const getIcon = (key: string) => {
    if (key === 'age') return <Cake className="w-4 h-4" />;
    if (key === 'experience') return <Briefcase className="w-4 h-4" />;
    return <Users className="w-4 h-4" />;
  };

  return (
    <div
      className="rounded-xl p-5 border shadow-sm space-y-4"
      style={{
        backgroundColor: 'var(--bg-surface, #ffffff)',
        borderColor: 'var(--border-color, #e2e8f0)',
      }}
    >
      <div>
        <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
          Cơ cấu nhân khẩu học
        </h3>
        <p className="text-[11px]" style={{ color: 'var(--text-muted, #64748b)' }}>
          Thống kê từ hồ sơ nhân sự hiện tại (giới tính, độ tuổi, kinh nghiệm) • Không phụ thuộc khoảng ngày
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-36 rounded-xl animate-pulse"
              style={{ backgroundColor: 'var(--bg-surface-alt, #f1f5f9)' }}
            />
          ))}
        </div>
      ) : demographics.length === 0 ? (
        <div
          className="flex flex-col items-center justify-center py-8 space-y-2 border border-dashed rounded-xl"
          style={{
            borderColor: 'var(--border-color, #e2e8f0)',
            color: 'var(--text-muted, #64748b)',
          }}
        >
          <Inbox className="w-8 h-8 opacity-50 stroke-1" />
          <p className="text-xs">Chưa có dữ liệu nhân khẩu học</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {demographics.map((group) => {
            const accent = GROUP_ACCENTS[group.key] || '#0284c7';
            return (
              <div
                key={group.key}
                className="rounded-xl p-4 border space-y-3"
                style={{
                  backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                  borderColor: 'var(--border-color, #e2e8f0)',
                }}
              >
                <div className="flex items-center space-x-2">
                  <div
                    className="w-7 h-7 rounded-lg flex items-center justify-center"
                    style={{
                      backgroundColor: 'var(--bg-surface, #ffffff)',
                      color: accent,
                    }}
                  >
                    {getIcon(group.key)}
                  </div>
                  <h4
                    className="text-xs font-bold uppercase tracking-wider"
                    style={{ color: 'var(--text-primary, #0f172a)' }}
                  >
                    {group.title}
                  </h4>
                </div>

                <div className="space-y-2.5">
                  {group.items.map((item) => (
                    <div key={item.label} className="space-y-1">
                      <div className="flex justify-between text-xs gap-2">
                        <span
                          className="truncate"
                          style={{ color: 'var(--text-secondary, #334155)' }}
                        >
                          {item.label}
                        </span>
                        <span
                          className="font-mono font-semibold shrink-0"
                          style={{ color: 'var(--text-primary, #0f172a)' }}
                        >
                          {item.count} ({item.percentage}%)
                        </span>
                      </div>
                      <div
                        className="w-full h-1.5 rounded-full overflow-hidden"
                        style={{ backgroundColor: 'var(--border-color, #e2e8f0)' }}
                      >
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.min(100, Math.max(0, item.percentage))}%`,
                            backgroundColor:
                              item.label === 'Chưa cập nhật' ? '#94a3b8' : accent,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
