import { apiClient } from '../services/apiClient';
import {
  LeaveType,
  LeaveBalance,
  LeaveRequest,
  CreateLeaveRequestPayload,
  LeaveRequestsFilterParams,
  LeaveListResponse,
} from '../types/leave.types';

function extractErr(err: any, fallback: string): Error {
  const detail = err?.response?.data?.detail;
  return new Error(typeof detail === 'string' ? detail : fallback);
}

export class LeaveModel {
  /**
   * Lấy danh sách các loại phép từ API (không dùng dữ liệu giả)
   */
  static async getLeaveTypes(): Promise<LeaveType[]> {
    try {
      const res = await apiClient.get('/leaves/types', { timeout: 5000 });
      if (res.data?.success && Array.isArray(res.data.data)) {
        return res.data.data;
      }
      return [];
    } catch (err: any) {
      throw extractErr(err, 'Không thể tải danh sách loại nghỉ phép từ máy chủ.');
    }
  }

  /**
   * Lấy Quỹ phép của nhân viên (Tổng ngày phép và số ngày còn lại)
   */
  static async getLeaveBalance(_userId?: number, year: number = 2026): Promise<LeaveBalance> {
    try {
      const res = await apiClient.get('/leaves/balance/me', {
        params: { year },
        timeout: 5000,
      });
      if (res.data?.success && res.data.data) {
        return res.data.data;
      }
      throw new Error('Không nhận được dữ liệu quỹ phép từ máy chủ.');
    } catch (err: any) {
      throw extractErr(err, 'Không thể tải quỹ phép năm từ máy chủ.');
    }
  }

  /**
   * Lấy danh sách các đơn xin nghỉ phép của user (lọc theo năm nếu có)
   */
  static async getMyLeaveRequests(_userId?: number, year?: number): Promise<LeaveRequest[]> {
    try {
      const res = await apiClient.get('/leaves/my-requests/me', {
        params: year ? { year } : undefined,
        timeout: 5000,
      });
      if (res.data?.success && Array.isArray(res.data.data)) {
        return res.data.data;
      }
      return [];
    } catch (err: any) {
      throw extractErr(err, 'Không thể tải danh sách đơn nghỉ phép của bạn.');
    }
  }

  /**
   * Tạo đơn xin nghỉ phép mới (mặc định trạng thái 'Pending')
   */
  static async createLeaveRequest(
    payload: CreateLeaveRequestPayload
  ): Promise<{ success: boolean; message: string; id?: number; status?: string }> {
    try {
      const { user_id: _ignored, ...cleanPayload } = payload;
      const res = await apiClient.post('/leaves/requests', cleanPayload, { timeout: 5000 });
      return res.data;
    } catch (err: any) {
      throw extractErr(err, 'Không thể gửi đơn xin nghỉ phép. Vui lòng thử lại.');
    }
  }

  /**
   * Hủy đơn xin nghỉ phép (khi đang ở trạng thái 'Pending')
   */
  static async cancelLeaveRequest(
    requestId: number,
    _userId?: number
  ): Promise<{ success: boolean; message: string }> {
    try {
      const res = await apiClient.delete(`/leaves/requests/${requestId}`, {
        timeout: 5000,
      });
      return res.data;
    } catch (err: any) {
      throw extractErr(err, 'Không thể hủy đơn xin nghỉ phép.');
    }
  }

  /**
   * Lấy danh sách toàn bộ đơn xin nghỉ của công ty (Dành cho Admin/HR, lọc ở backend)
   */
  static async getAllLeaveRequests(
    filters?: LeaveRequestsFilterParams
  ): Promise<LeaveListResponse> {
    try {
      const params: Record<string, string | number> = {};
      if (filters?.status && filters.status !== 'Tất cả') {
        params.status = filters.status;
      }
      if (filters?.department && filters.department !== 'Tất cả') {
        params.department = filters.department;
      }
      if (filters?.month !== undefined) {
        params.month = filters.month;
      }
      if (filters?.year !== undefined) {
        params.year = filters.year;
      }
      if (filters?.keyword && filters.keyword.trim()) {
        params.keyword = filters.keyword.trim();
      }
      if (filters?.limit !== undefined) {
        params.limit = filters.limit;
      }
      if (filters?.offset !== undefined) {
        params.offset = filters.offset;
      }
      const res = await apiClient.get('/leaves/requests', {
        params,
        timeout: 6000,
      });
      const data: LeaveRequest[] = Array.isArray(res.data?.data) ? res.data.data : [];
      const stats = res.data?.stats || {
        total: data.length,
        pending: data.filter((r) => r.status === 'Pending').length,
        approved: data.filter((r) => r.status === 'Approved').length,
        rejected: data.filter((r) => r.status === 'Rejected').length,
        cancelled: data.filter((r) => r.status === 'Cancelled').length,
      };
      return {
        data,
        total: typeof res.data?.total === 'number' ? res.data.total : data.length,
        stats,
        available_years: Array.isArray(res.data?.available_years) ? res.data.available_years : [],
        available_departments: Array.isArray(res.data?.available_departments)
          ? res.data.available_departments
          : [],
      };
    } catch (err: any) {
      throw extractErr(err, 'Không thể tải danh sách đơn nghỉ phép.');
    }
  }

  /**
   * Phê duyệt đơn xin nghỉ (Tự động trừ quỹ phép used_days)
   */
  static async approveLeaveRequest(
    requestId: number,
    _hrUserId?: number
  ): Promise<{ success: boolean; message: string; leave_days?: number }> {
    try {
      const res = await apiClient.post(
        `/leaves/requests/${requestId}/approve`,
        {},
        { timeout: 6000 }
      );
      return res.data;
    } catch (err: any) {
      throw extractErr(err, 'Không thể phê duyệt đơn nghỉ phép.');
    }
  }

  /**
   * Từ chối đơn xin nghỉ
   */
  static async rejectLeaveRequest(
    requestId: number,
    _hrUserId?: number
  ): Promise<{ success: boolean; message: string }> {
    try {
      const res = await apiClient.post(
        `/leaves/requests/${requestId}/reject`,
        {},
        { timeout: 6000 }
      );
      return res.data;
    } catch (err: any) {
      throw extractErr(err, 'Không thể từ chối đơn nghỉ phép.');
    }
  }
}
