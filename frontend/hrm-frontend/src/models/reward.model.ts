import { apiClient as axios } from '../services/apiClient';
import { AuthModel } from './auth.model';
import {
  RewardConfigInfo,
  RewardDisciplineRecord,
  RewardRecordType,
} from '../types/reward.types';

const API_BASE_URL = (import.meta as any).env?.VITE_API_BASE_URL || 'http://localhost:8001/api';

function getAuthHeaders(): Record<string, string> {
  const token = AuthModel.getToken();
  if (!token) {
    throw new Error('Bạn chưa đăng nhập. Vui lòng đăng nhập lại để truy cập Khen thưởng & Kỷ luật.');
  }
  return { Authorization: `Bearer ${token}` };
}

function extractApiError(err: any, fallback: string): Error {
  const status = err?.response?.status;
  const detail = err?.response?.data?.detail;
  if (status === 401) {
    return new Error(
      typeof detail === 'string'
        ? detail
        : 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.'
    );
  }
  if (typeof detail === 'string' && detail.trim()) return new Error(detail);
  if (Array.isArray(detail) && detail.length > 0) {
    return new Error(detail.map((d: any) => d.msg || JSON.stringify(d)).join('; '));
  }
  return new Error(fallback);
}

export const RewardModel = {
  async getConfig(): Promise<RewardConfigInfo> {
    try {
      const res = await axios.get(`${API_BASE_URL}/payroll/config`, {
        headers: getAuthHeaders(),
        timeout: 8000,
      });
      return {
        reward_forms: res.data?.data?.reward_forms || ['Thưởng tiền', 'Giấy khen', 'Danh hiệu'],
        discipline_forms: res.data?.data?.discipline_forms || [
          'Khiển trách',
          'Kéo dài thời hạn nâng lương',
          'Cách chức',
          'Sa thải',
        ],
        max_reward_amount: res.data?.data?.max_reward_amount || 50_000_000,
      };
    } catch (err) {
      throw extractApiError(err, 'Không thể tải cấu hình khen thưởng & kỷ luật');
    }
  },

  async getMyRecords(): Promise<RewardDisciplineRecord[]> {
    try {
      const res = await axios.get(`${API_BASE_URL}/rewards/mine`, {
        headers: getAuthHeaders(),
        timeout: 8000,
      });
      return res.data?.data || [];
    } catch (err) {
      throw extractApiError(err, 'Không thể tải danh sách khen thưởng & kỷ luật của bạn');
    }
  },

  async listAll(filters: {
    record_type?: string;
    status?: string;
    month?: number;
    year?: number;
    department?: string;
    search?: string;
  }): Promise<RewardDisciplineRecord[]> {
    try {
      const res = await axios.get(`${API_BASE_URL}/rewards`, {
        params: {
          record_type:
            filters.record_type && filters.record_type !== 'Tất cả'
              ? filters.record_type
              : undefined,
          status: filters.status && filters.status !== 'Tất cả' ? filters.status : undefined,
          month: filters.month,
          year: filters.year,
          department:
            filters.department && filters.department !== 'Tất cả' ? filters.department : undefined,
          search: filters.search?.trim() || undefined,
        },
        headers: getAuthHeaders(),
        timeout: 8000,
      });
      return res.data?.data || [];
    } catch (err) {
      throw extractApiError(err, 'Không thể tải danh sách khen thưởng & kỷ luật');
    }
  },

  async createRecord(payload: {
    employee_id: number;
    record_type: RewardRecordType;
    form: string;
    title: string;
    reason?: string;
    decision_no?: string;
    record_date: string;
    effective_month?: number | null;
    effective_year?: number | null;
    amount?: number;
    is_taxable?: boolean;
  }): Promise<{ message: string }> {
    try {
      const res = await axios.post(`${API_BASE_URL}/rewards`, payload, {
        headers: getAuthHeaders(),
        timeout: 8000,
      });
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể tạo bản ghi');
    }
  },

  async approveRecord(recordId: number, reviewNote?: string): Promise<{ message: string }> {
    try {
      const res = await axios.post(
        `${API_BASE_URL}/rewards/${recordId}/approve`,
        { review_note: reviewNote || undefined },
        { headers: getAuthHeaders(), timeout: 8000 }
      );
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể phê duyệt bản ghi');
    }
  },

  async rejectRecord(recordId: number, reviewNote: string): Promise<{ message: string }> {
    try {
      const res = await axios.post(
        `${API_BASE_URL}/rewards/${recordId}/reject`,
        { review_note: reviewNote },
        { headers: getAuthHeaders(), timeout: 8000 }
      );
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể từ chối bản ghi');
    }
  },

  async cancelRecord(recordId: number, reviewNote?: string): Promise<{ message: string }> {
    try {
      const res = await axios.post(
        `${API_BASE_URL}/rewards/${recordId}/cancel`,
        { review_note: reviewNote || undefined },
        { headers: getAuthHeaders(), timeout: 8000 }
      );
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể hủy bản ghi');
    }
  },
};
