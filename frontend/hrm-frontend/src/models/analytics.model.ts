import { apiClient } from '../services/apiClient';
import { AnalyticsFilterState, AnalyticsOverview } from '../types/analytics.types';

function extractErrorMessage(err: unknown, fallback: string): string {
  const e = err as { response?: { data?: { detail?: string; message?: string }; status?: number }; message?: string };
  if (e?.response?.data?.detail) return String(e.response.data.detail);
  if (e?.response?.data?.message) return String(e.response.data.message);
  if (e?.response?.status === 403) return 'Bạn không có quyền xem trang Phân tích nhân sự (chỉ dành cho Admin/HR).';
  if (e?.response?.status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
  if (e?.response?.status === 503) return 'Không thể kết nối cơ sở dữ liệu. Vui lòng thử lại sau.';
  if (e?.message) return e.message;
  return fallback;
}

export class AnalyticsModel {
  static async getOverview(filters: AnalyticsFilterState): Promise<AnalyticsOverview> {
    const params: Record<string, string> = {};
    if (filters.department) params.department = filters.department;
    if (filters.dateFrom) params.date_from = filters.dateFrom;
    if (filters.dateTo) params.date_to = filters.dateTo;

    try {
      const response = await apiClient.get('/analytics/overview', { params });
      if (response.data?.success && response.data?.data) {
        return response.data.data as AnalyticsOverview;
      }
      throw new Error('Phản hồi dữ liệu phân tích không hợp lệ.');
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'Không thể tải dữ liệu phân tích nhân sự từ máy chủ.'));
    }
  }
}
