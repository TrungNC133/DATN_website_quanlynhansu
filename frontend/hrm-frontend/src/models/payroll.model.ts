import { apiClient as axios } from '../services/apiClient';
import { AuthModel } from './auth.model';
import {
  PayrollPeriod,
  PayrollPeriodRecordsResponse,
  PayrollRecord,
  SalaryProfile,
} from '../types/payroll.types';

const API_BASE_URL = (import.meta as any).env?.VITE_API_BASE_URL || 'http://localhost:8001/api';

function getAuthHeaders(): Record<string, string> {
  const token = AuthModel.getToken();
  if (!token) {
    throw new Error('Bạn chưa đăng nhập. Vui lòng đăng nhập lại để truy cập dữ liệu lương.');
  }
  return {
    Authorization: `Bearer ${token}`,
  };
}

function extractApiError(err: any, defaultMsg: string): Error {
  const status = err?.response?.status;
  const detail = err?.response?.data?.detail;
  if (status === 401) {
    return new Error(
      typeof detail === 'string'
        ? `${detail} (Vui lòng đăng xuất và đăng nhập lại để làm mới phiên làm việc).`
        : 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.'
    );
  }
  if (typeof detail === 'string' && detail.trim()) {
    return new Error(detail);
  }
  if (Array.isArray(detail) && detail.length > 0) {
    return new Error(detail.map((d: any) => d.msg || JSON.stringify(d)).join('; '));
  }
  return new Error(defaultMsg);
}

export function formatVND(amount: number | null | undefined): string {
  const val = Math.round(Number(amount || 0));
  return val.toLocaleString('en-US');
}

export const PayrollModel = {
  async listProfiles(): Promise<SalaryProfile[]> {
    try {
      const res = await axios.get(`${API_BASE_URL}/payroll/profiles`, {
        headers: getAuthHeaders(),
        timeout: 8000,
      });
      return res.data?.data || [];
    } catch (err) {
      throw extractApiError(err, 'Không thể tải danh sách hồ sơ lương');
    }
  },

  async getProfile(employeeId: number): Promise<SalaryProfile> {
    try {
      const res = await axios.get(`${API_BASE_URL}/payroll/profiles/${employeeId}`, {
        headers: getAuthHeaders(),
        timeout: 8000,
      });
      return res.data.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể tải hồ sơ lương nhân viên');
    }
  },

  async updateProfile(
    employeeId: number,
    payload: {
      base_salary: number;
      allowance: number;
      kpi_bonus_base?: number;
      dependents_count: number;
      has_insurance: boolean;
    }
  ): Promise<{ message: string; data: SalaryProfile }> {
    try {
      const res = await axios.put(
        `${API_BASE_URL}/payroll/profiles/${employeeId}`,
        {
          base_salary: Math.max(0, Math.round(payload.base_salary)),
          allowance: Math.max(0, Math.round(payload.allowance)),
          kpi_bonus_base: Math.max(0, Math.round(payload.kpi_bonus_base || 0)),
          dependents_count: Math.max(0, Math.round(payload.dependents_count)),
          has_insurance: Boolean(payload.has_insurance),
        },
        {
          headers: getAuthHeaders(),
          timeout: 8000,
        }
      );
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể cập nhật hồ sơ lương');
    }
  },

  async getPeriods(): Promise<PayrollPeriod[]> {
    try {
      const res = await axios.get(`${API_BASE_URL}/payroll/periods`, {
        headers: getAuthHeaders(),
        timeout: 8000,
      });
      return res.data?.data || [];
    } catch (err) {
      throw extractApiError(err, 'Không thể tải danh sách kỳ lương');
    }
  },

  async createPeriod(month: number, year: number): Promise<{ message: string; data: PayrollPeriod }> {
    try {
      const res = await axios.post(
        `${API_BASE_URL}/payroll/periods`,
        { month, year },
        {
          headers: getAuthHeaders(),
          timeout: 8000,
        }
      );
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể tạo kỳ lương');
    }
  },

  async calculatePeriod(periodId: number): Promise<{ message: string; calculated_count: number }> {
    try {
      const res = await axios.post(
        `${API_BASE_URL}/payroll/periods/${periodId}/calculate`,
        null,
        {
          headers: getAuthHeaders(),
          timeout: 15000,
        }
      );
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể tính lương cho kỳ này');
    }
  },

  async finalizePeriod(periodId: number): Promise<{ message: string; status: string }> {
    try {
      const res = await axios.post(
        `${API_BASE_URL}/payroll/periods/${periodId}/finalize`,
        null,
        {
          headers: getAuthHeaders(),
          timeout: 8000,
        }
      );
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể chốt kỳ lương');
    }
  },

  async getPeriodRecords(periodId: number): Promise<PayrollPeriodRecordsResponse> {
    try {
      const res = await axios.get(`${API_BASE_URL}/payroll/periods/${periodId}/records`, {
        headers: getAuthHeaders(),
        timeout: 8000,
      });
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể tải bảng lương của kỳ');
    }
  },

  async updateRecord(
    recordId: number,
    payload: { bonus: number; deduction: number; note: string }
  ): Promise<{ message: string; data: PayrollRecord }> {
    try {
      const res = await axios.put(
        `${API_BASE_URL}/payroll/records/${recordId}`,
        {
          bonus: Math.max(0, Math.round(payload.bonus)),
          deduction: Math.max(0, Math.round(payload.deduction)),
          note: payload.note,
        },
        {
          headers: getAuthHeaders(),
          timeout: 8000,
        }
      );
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể cập nhật thưởng/khấu trừ');
    }
  },

  async getMyPayslips(): Promise<PayrollRecord[]> {
    try {
      const res = await axios.get(`${API_BASE_URL}/payroll/me/payslips`, {
        headers: getAuthHeaders(),
        timeout: 8000,
      });
      return res.data?.data || [];
    } catch (err) {
      throw extractApiError(err, 'Không thể tải phiếu lương cá nhân');
    }
  },
};
