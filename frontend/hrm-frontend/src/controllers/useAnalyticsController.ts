import { useState, useEffect, useCallback } from 'react';
import { AnalyticsFilterState, AnalyticsOverview } from '../types/analytics.types';
import { AnalyticsModel } from '../models/analytics.model';

function formatIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getDefaultDateRange(): { dateFrom: string; dateTo: string } {
  const today = new Date();
  const start = new Date(today);
  start.setDate(today.getDate() - 29);
  return {
    dateFrom: formatIsoDate(start),
    dateTo: formatIsoDate(today),
  };
}

export function useAnalyticsController() {
  const defaultRange = getDefaultDateRange();

  const [loading, setLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);

  const [filters, setFilters] = useState<AnalyticsFilterState>({
    department: '',
    dateFrom: defaultRange.dateFrom,
    dateTo: defaultRange.dateTo,
  });

  const loadAnalyticsData = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    setError(null);
    try {
      const data = await AnalyticsModel.getOverview(filters);
      setOverview(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể tải dữ liệu phân tích nhân sự.';
      setError(message);
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, [filters]);

  useEffect(() => {
    loadAnalyticsData();
  }, [loadAnalyticsData]);

  const handleFilterChange = (field: keyof AnalyticsFilterState, value: string) => {
    setFilters((prev) => ({ ...prev, [field]: value }));
  };

  const handleApplyPreset = (preset: '7d' | '30d' | 'this_month') => {
    const today = new Date();
    let start = new Date(today);
    if (preset === '7d') {
      start.setDate(today.getDate() - 6);
    } else if (preset === '30d') {
      start.setDate(today.getDate() - 29);
    } else {
      start = new Date(today.getFullYear(), today.getMonth(), 1);
    }
    setFilters((prev) => ({
      ...prev,
      dateFrom: formatIsoDate(start),
      dateTo: formatIsoDate(today),
    }));
  };

  const handleResetFilters = () => {
    const range = getDefaultDateRange();
    setFilters({
      department: '',
      dateFrom: range.dateFrom,
      dateTo: range.dateTo,
    });
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await loadAnalyticsData(true);
  };

  return {
    loading,
    isRefreshing,
    error,
    overview,
    filters,
    handleFilterChange,
    handleApplyPreset,
    handleResetFilters,
    handleRefresh,
    handleRetry: () => loadAnalyticsData(false),
  };
}
