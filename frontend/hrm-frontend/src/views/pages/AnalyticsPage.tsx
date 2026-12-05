import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { AnalyticsBanner } from '../components/analytics/AnalyticsBanner';
import { AnalyticsFilter } from '../components/analytics/AnalyticsFilter';
import { KpiCardGrid } from '../components/analytics/KpiCardGrid';
import { DepartmentDistributionChart } from '../components/analytics/DepartmentDistributionChart';
import { EmployeeStatusChart } from '../components/analytics/EmployeeStatusChart';
import { AttendanceTrendChart } from '../components/analytics/AttendanceTrendChart';
import { NewHiresByMonthChart } from '../components/analytics/NewHiresByMonthChart';
import { DemographicsGrid } from '../components/analytics/DemographicsGrid';
import { useAnalyticsController } from '../../controllers/useAnalyticsController';

interface AnalyticsPageProps {
  onNavigate?: (tab: string) => void;
}

function formatViDate(iso: string): string {
  if (!iso || iso.length < 10) return iso;
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export const AnalyticsPage: React.FC<AnalyticsPageProps> = ({ onNavigate }) => {
  const {
    loading,
    isRefreshing,
    error,
    overview,
    filters,
    handleFilterChange,
    handleApplyPreset,
    handleResetFilters,
    handleRefresh,
    handleRetry,
  } = useAnalyticsController();

  const dateRangeLabel = `${formatViDate(filters.dateFrom)} – ${formatViDate(filters.dateTo)}`;

  return (
    <div
      className="min-h-screen flex flex-col font-sans"
      style={{ backgroundColor: 'var(--bg-page, #f8fafc)' }}
    >
      <Header />

      <div className="flex flex-1">
        <Sidebar activeTab="analytics" onNavigate={onNavigate} />

        <main className="flex-1 p-4 md:p-6 min-w-0 overflow-x-hidden">
          <div className="max-w-[1400px] mx-auto space-y-5">
        <AnalyticsBanner
          isRefreshing={isRefreshing}
          onRefresh={handleRefresh}
          dateRangeLabel={dateRangeLabel}
        />

        <AnalyticsFilter
          filters={filters}
          availableDepartments={overview?.availableDepartments || []}
          onFilterChange={handleFilterChange}
          onApplyPreset={handleApplyPreset}
          onReset={handleResetFilters}
        />

        {error ? (
          <div
            className="rounded-xl p-6 border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
            style={{
              backgroundColor: 'var(--bg-surface, #ffffff)',
              borderColor: '#ef4444',
            }}
          >
            <div className="flex items-start space-x-3">
              <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <div>
                <h3
                  className="text-sm font-bold"
                  style={{ color: 'var(--text-primary, #0f172a)' }}
                >
                  Không thể tải dữ liệu phân tích
                </h3>
                <p
                  className="text-xs mt-1"
                  style={{ color: 'var(--text-secondary, #334155)' }}
                >
                  {error}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRetry}
              className="flex items-center space-x-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white shrink-0"
              style={{ backgroundColor: '#ef4444' }}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Thử lại</span>
            </button>
          </div>
        ) : (
          <>
            <KpiCardGrid
              kpi={overview?.kpi || null}
              loading={loading}
              dateRangeLabel={dateRangeLabel}
            />

            {/* 2 biểu đồ cơ cấu nhân sự */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7">
                <DepartmentDistributionChart
                  data={overview?.byDepartment || []}
                  mode={overview?.departmentMode || 'department'}
                  departmentFilter={filters.department}
                  loading={loading}
                />
              </div>
              <div className="lg:col-span-5">
                <EmployeeStatusChart
                  data={overview?.byStatus || []}
                  totalEmployees={overview?.kpi.totalEmployees || 0}
                  loading={loading}
                />
              </div>
            </div>

            {/* Biểu đồ chấm công theo ngày trong khoảng chọn */}
            <AttendanceTrendChart
              data={overview?.attendanceDaily || []}
              summary={overview?.attendanceSummary || null}
              dateRangeLabel={dateRangeLabel}
              loading={loading}
            />

            {/* Biểu đồ nhân sự mới theo tháng */}
            <NewHiresByMonthChart
              data={overview?.newHiresByMonth || []}
              departmentFilter={filters.department}
              loading={loading}
            />

            {/* Cơ cấu nhân khẩu học */}
            <DemographicsGrid
              demographics={overview?.demographics || []}
              loading={loading}
            />
          </>
        )}
          </div>
        </main>
      </div>
    </div>
  );
};
