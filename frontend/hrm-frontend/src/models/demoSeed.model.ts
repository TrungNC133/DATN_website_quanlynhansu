import { apiClient } from '../services/apiClient';

export interface DemoSeedBatch {
  id: number;
  created_by: number | null;
  created_at: string | null;
  date_from: string;
  date_to: string;
  modules: string[];
  status: 'Đã tạo' | 'Đã xóa' | string;
  summary: {
    inserted_count?: number;
    skipped_existing_count?: number;
    skipped_finalized_dates?: string[];
    skipped_finalized_months?: string[];
    excluded_count?: number;
    status_distribution?: Record<string, number>;
  };
  undone_at: string | null;
}

export interface DemoStatusResponse {
  enabled: boolean;
  default_from: string;
  default_to: string;
  supported_modules: string[];
  active_batches_count: number;
  batches: DemoSeedBatch[];
}

export interface DemoExcludedEmployee {
  employee_id: number | null;
  full_name: string;
  department: string;
  reason: string;
}

export interface DemoPreviewResponse {
  date_from: string;
  date_to: string;
  modules: string[];
  will_insert_count: number;
  skipped_existing_count: number;
  skipped_finalized_dates: string[];
  skipped_finalized_months: string[];
  eligible_employee_count: number;
  excluded_count: number;
  excluded_employees: DemoExcludedEmployee[];
  status_distribution: Record<string, number>;
}

export interface DemoApplyResponse {
  message: string;
  batch_id: number;
  inserted_count: number;
  skipped_existing_count: number;
  skipped_finalized_dates: string[];
  skipped_finalized_months: string[];
  excluded_count: number;
  status_distribution: Record<string, number>;
}

export interface DemoUndoResponse {
  message: string;
  batch_id: number;
  deleted_count: number;
  skipped_modified_count: number;
  missing_count: number;
  status: string;
}

function extractApiError(err: any, fallback: string): Error {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) {
    return new Error(detail.trim());
  }
  if (Array.isArray(detail) && detail[0]?.msg) {
    return new Error(String(detail[0].msg));
  }
  if (err?.code === 'ECONNABORTED') {
    return new Error('Hết thời gian chờ phản hồi từ máy chủ.');
  }
  if (!err?.response) {
    return new Error('Không thể kết nối máy chủ.');
  }
  return new Error(fallback);
}

export const DemoSeedModel = {
  /**
   * Trả về null nếu công tắc tắt (404) hoặc không có quyền (403/401) để không vẽ chấm ẩn.
   */
  async getStatus(): Promise<DemoStatusResponse | null> {
    try {
      const res = await apiClient.get('/demo/status');
      if (res.data?.enabled) {
        return res.data as DemoStatusResponse;
      }
      return null;
    } catch {
      return null;
    }
  },

  async preview(payload: {
    from: string;
    to: string;
    modules: string[];
  }): Promise<DemoPreviewResponse> {
    try {
      const res = await apiClient.post('/demo/seed/preview', payload);
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể xem trước dữ liệu mẫu.');
    }
  },

  async apply(payload: {
    from: string;
    to: string;
    modules: string[];
  }): Promise<DemoApplyResponse> {
    try {
      const res = await apiClient.post('/demo/seed/apply', payload);
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể tạo dữ liệu mẫu.');
    }
  },

  async listBatches(): Promise<DemoSeedBatch[]> {
    try {
      const res = await apiClient.get('/demo/seed/batches');
      return Array.isArray(res.data?.data) ? res.data.data : [];
    } catch (err) {
      throw extractApiError(err, 'Không tải được danh sách lô dữ liệu mẫu.');
    }
  },

  async undoBatch(batchId: number): Promise<DemoUndoResponse> {
    try {
      const res = await apiClient.post(`/demo/seed/${batchId}/undo`);
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể xóa lô dữ liệu mẫu.');
    }
  },
};
