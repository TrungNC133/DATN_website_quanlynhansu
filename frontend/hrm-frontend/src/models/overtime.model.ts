import { apiClient as axios } from '../services/apiClient';
import { AuthModel } from './auth.model';
import {
  HolidayItem,
  OvertimeConfigInfo,
  OvertimeRequest,
} from '../types/overtime.types';

const API_BASE_URL = (import.meta as any).env?.VITE_API_BASE_URL || 'http://localhost:8001/api';

function getAuthHeaders(): Record<string, string> {
  const token = AuthModel.getToken();
  if (!token) {
    throw new Error('Bạn chưa đăng nhập. Vui lòng đăng nhập lại để sử dụng chức năng tăng ca.');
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

export const OvertimeModel = {
  async getConfig(): Promise<OvertimeConfigInfo> {
    try {
      const res = await axios.get(`${API_BASE_URL}/payroll/config`, {
        headers: getAuthHeaders(),
        timeout: 8000,
      });
      return res.data.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể tải cấu hình tăng ca');
    }
  },

  async getMyRequests(month?: number, year?: number): Promise<OvertimeRequest[]> {
    try {
      const res = await axios.get(`${API_BASE_URL}/overtime/requests/mine`, {
        params: { month, year },
        headers: getAuthHeaders(),
        timeout: 8000,
      });
      return res.data?.data || [];
    } catch (err) {
      throw extractApiError(err, 'Không thể tải danh sách đơn tăng ca của bạn');
    }
  },

  async createRequest(payload: {
    work_date: string;
    requested_hours: number;
    reason: string;
  }): Promise<{ message: string }> {
    try {
      const res = await axios.post(`${API_BASE_URL}/overtime/requests`, payload, {
        headers: getAuthHeaders(),
        timeout: 8000,
      });
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể gửi đơn đăng ký tăng ca');
    }
  },

  async updateRequest(
    requestId: number,
    payload: { work_date: string; requested_hours: number; reason: string }
  ): Promise<{ message: string }> {
    try {
      const res = await axios.put(`${API_BASE_URL}/overtime/requests/${requestId}`, payload, {
        headers: getAuthHeaders(),
        timeout: 8000,
      });
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể cập nhật đơn tăng ca');
    }
  },

  async cancelRequest(requestId: number): Promise<{ message: string }> {
    try {
      const res = await axios.post(`${API_BASE_URL}/overtime/requests/${requestId}/cancel`, null, {
        headers: getAuthHeaders(),
        timeout: 8000,
      });
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể hủy đơn tăng ca');
    }
  },

  async listAllRequests(filters: {
    status?: string;
    month?: number;
    year?: number;
    department?: string;
  }): Promise<OvertimeRequest[]> {
    try {
      const res = await axios.get(`${API_BASE_URL}/overtime/requests`, {
        params: {
          status: filters.status && filters.status !== 'Tất cả' ? filters.status : undefined,
          month: filters.month,
          year: filters.year,
          department:
            filters.department && filters.department !== 'Tất cả' ? filters.department : undefined,
        },
        headers: getAuthHeaders(),
        timeout: 8000,
      });
      return res.data?.data || [];
    } catch (err) {
      throw extractApiError(err, 'Không thể tải danh sách đơn tăng ca');
    }
  },

  async approveRequest(
    requestId: number,
    payload: { approved_hours?: number; review_note?: string }
  ): Promise<{ message: string }> {
    try {
      const res = await axios.post(
        `${API_BASE_URL}/overtime/requests/${requestId}/approve`,
        payload,
        { headers: getAuthHeaders(), timeout: 8000 }
      );
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể duyệt đơn tăng ca');
    }
  },

  async rejectRequest(requestId: number, reviewNote: string): Promise<{ message: string }> {
    try {
      const res = await axios.post(
        `${API_BASE_URL}/overtime/requests/${requestId}/reject`,
        { review_note: reviewNote },
        { headers: getAuthHeaders(), timeout: 8000 }
      );
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể từ chối đơn tăng ca');
    }
  },

  async listHolidays(year?: number): Promise<HolidayItem[]> {
    try {
      const res = await axios.get(`${API_BASE_URL}/overtime/holidays`, {
        params: year ? { year } : undefined,
        headers: getAuthHeaders(),
        timeout: 8000,
      });
      return res.data?.data || [];
    } catch (err) {
      throw extractApiError(err, 'Không thể tải danh sách ngày lễ');
    }
  },

  async createHoliday(date: string, name: string): Promise<{ message: string }> {
    try {
      const res = await axios.post(
        `${API_BASE_URL}/overtime/holidays`,
        { date, name },
        { headers: getAuthHeaders(), timeout: 8000 }
      );
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể thêm ngày lễ');
    }
  },

  async deleteHoliday(holidayId: number): Promise<{ message: string }> {
    try {
      const res = await axios.delete(`${API_BASE_URL}/overtime/holidays/${holidayId}`, {
        headers: getAuthHeaders(),
        timeout: 8000,
      });
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể xóa ngày lễ');
    }
  },

  async seedVnHolidays(year: number): Promise<{ message: string; added_count: number }> {
    try {
      const res = await axios.post(
        `${API_BASE_URL}/overtime/holidays/seed-vn`,
        { year },
        { headers: getAuthHeaders(), timeout: 8000 }
      );
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể tạo nhanh ngày lễ Việt Nam');
    }
  },
};
