import { apiClient } from '../services/apiClient';

export type TaskPriority = 'Thấp' | 'Trung bình' | 'Cao';
export type TaskStatus = 'Chưa làm' | 'Đang làm' | 'Chờ xác nhận' | 'Hoàn thành' | 'Đã hủy';

export interface DepartmentHeadRecord {
  department: string;
  employee_id: number | null;
  employee_code: string | null;
  full_name: string | null;
  avatar: string | null;
  employee_status: string | null;
  is_valid: boolean;
  invalid_reason: string | null;
  assigned_by: number | null;
  assigned_at: string | null;
}

export interface DepartmentOverview {
  department: string;
  date: string;
  member_count: number;
  on_leave_today: number;
  late_today: number;
  absent_today: number;
  overdue_tasks: number;
  pending_confirm_tasks: number;
}

export interface DepartmentMember {
  id: number;
  employee_code: string;
  full_name: string;
  position: string;
  avatar: string | null;
  status: string;
  company_email: string;
  phone: string;
}

export interface DepartmentAttendanceRow {
  employee_id: number;
  employee_code: string;
  full_name: string;
  check_in_time: string | null;
  check_out_time: string | null;
  status: string;
}

export interface DepartmentTask {
  id: number;
  department: string;
  title: string;
  description: string;
  assignee_employee_id: number;
  assignee_name: string;
  assignee_code: string;
  created_by_user_id: number;
  creator_name: string;
  priority: TaskPriority;
  due_date: string;
  status: TaskStatus;
  is_overdue: boolean;
  progress_note: string;
  review_note: string;
  completed_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface TaskListResponse {
  data: DepartmentTask[];
  total: number;
  department?: string;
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

export const DepartmentTaskModel = {
  // ---- Admin / HR: Quản lý chỉ định Trưởng phòng ----
  async listDepartmentHeads(): Promise<DepartmentHeadRecord[]> {
    try {
      const res = await apiClient.get<{ success: boolean; data: DepartmentHeadRecord[] }>(
        '/department-heads'
      );
      if (!res.data || !Array.isArray(res.data.data)) {
        throw new Error('Phản hồi danh sách trưởng phòng không hợp lệ.');
      }
      return res.data.data;
    } catch (err: any) {
      if (err instanceof Error && !err.hasOwnProperty('response') && !err.hasOwnProperty('isAxiosError')) {
        throw err;
      }
      throw extractApiError(err, 'Không tải được danh sách trưởng phòng ban.');
    }
  },

  async assignDepartmentHead(department: string, employeeId: number): Promise<void> {
    try {
      await apiClient.put(`/department-heads/${encodeURIComponent(department)}`, {
        employee_id: employeeId,
      });
    } catch (err) {
      throw extractApiError(err, 'Không thể chỉ định trưởng phòng ban.');
    }
  },

  async removeDepartmentHead(department: string): Promise<void> {
    try {
      await apiClient.delete(`/department-heads/${encodeURIComponent(department)}`);
    } catch (err) {
      throw extractApiError(err, 'Không thể gỡ chỉ định trưởng phòng ban.');
    }
  },

  // ---- Cổng Trưởng phòng (/department/me/*) ----
  async getDepartmentOverview(): Promise<DepartmentOverview> {
    try {
      const res = await apiClient.get<{ success: boolean; data: DepartmentOverview }>(
        '/department/me/overview'
      );
      return res.data.data;
    } catch (err) {
      throw extractApiError(err, 'Không tải được tổng quan phòng ban.');
    }
  },

  async getDepartmentMembers(): Promise<{ department: string; data: DepartmentMember[] }> {
    try {
      const res = await apiClient.get<{
        success: boolean;
        department: string;
        data: DepartmentMember[];
      }>('/department/me/members');
      return {
        department: res.data.department || '',
        data: Array.isArray(res.data.data) ? res.data.data : [],
      };
    } catch (err) {
      throw extractApiError(err, 'Không tải được danh sách nhân sự phòng ban.');
    }
  },

  async getDepartmentAttendance(
    dateStr?: string
  ): Promise<{ department: string; date: string; data: DepartmentAttendanceRow[] }> {
    try {
      const res = await apiClient.get<{
        success: boolean;
        department: string;
        date: string;
        data: DepartmentAttendanceRow[];
      }>('/department/me/attendance', {
        params: dateStr ? { date: dateStr } : undefined,
      });
      return {
        department: res.data.department || '',
        date: res.data.date || dateStr || '',
        data: Array.isArray(res.data.data) ? res.data.data : [],
      };
    } catch (err) {
      throw extractApiError(err, 'Không tải được bảng chấm công phòng ban.');
    }
  },

  // ---- Giao việc (/tasks/*) ----
  async createTask(payload: {
    title: string;
    description?: string;
    assignee_employee_id: number;
    priority: TaskPriority;
    due_date: string;
  }): Promise<DepartmentTask> {
    try {
      const res = await apiClient.post<{ success: boolean; data: DepartmentTask }>('/tasks', payload);
      return res.data.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể giao công việc mới.');
    }
  },

  async getDepartmentTasks(params?: {
    status?: string;
    assignee?: number;
    overdue?: boolean;
    date_from?: string;
    date_to?: string;
    limit?: number;
    offset?: number;
  }): Promise<TaskListResponse> {
    try {
      const res = await apiClient.get<{
        success: boolean;
        department?: string;
        data: DepartmentTask[];
        total: number;
      }>('/tasks/department', { params });
      return {
        department: res.data.department,
        data: Array.isArray(res.data.data) ? res.data.data : [],
        total: Number(res.data.total ?? 0),
      };
    } catch (err) {
      throw extractApiError(err, 'Không tải được danh sách công việc của phòng.');
    }
  },

  async updateTask(
    taskId: number,
    payload: {
      title?: string;
      description?: string;
      priority?: TaskPriority;
      due_date?: string;
    }
  ): Promise<void> {
    try {
      await apiClient.put(`/tasks/${taskId}`, payload);
    } catch (err) {
      throw extractApiError(err, 'Không thể cập nhật công việc.');
    }
  },

  async confirmTask(taskId: number, reviewNote?: string): Promise<void> {
    try {
      await apiClient.post(`/tasks/${taskId}/confirm`, {
        review_note: reviewNote || null,
      });
    } catch (err) {
      throw extractApiError(err, 'Không thể xác nhận hoàn thành công việc.');
    }
  },

  async rejectTask(taskId: number, reviewNote: string): Promise<void> {
    try {
      await apiClient.post(`/tasks/${taskId}/reject`, { review_note: reviewNote });
    } catch (err) {
      throw extractApiError(err, 'Không thể trả công việc về làm lại.');
    }
  },

  async cancelTask(taskId: number, reason: string): Promise<void> {
    try {
      await apiClient.post(`/tasks/${taskId}/cancel`, { reason });
    } catch (err) {
      throw extractApiError(err, 'Không thể hủy công việc.');
    }
  },

  // ---- Nhân viên: Công việc của tôi ----
  async getMyTasks(params?: {
    status?: string;
    overdue?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<TaskListResponse> {
    try {
      const res = await apiClient.get<{
        success: boolean;
        data: DepartmentTask[];
        total: number;
      }>('/tasks/mine', { params });
      return {
        data: Array.isArray(res.data.data) ? res.data.data : [],
        total: Number(res.data.total ?? 0),
      };
    } catch (err) {
      throw extractApiError(err, 'Không tải được danh sách công việc của bạn.');
    }
  },

  async updateMyTaskProgress(
    taskId: number,
    status: 'Đang làm' | 'Chờ xác nhận',
    progressNote?: string
  ): Promise<void> {
    try {
      await apiClient.post(`/tasks/${taskId}/progress`, {
        status,
        progress_note: progressNote,
      });
    } catch (err) {
      throw extractApiError(err, 'Không thể cập nhật tiến độ công việc.');
    }
  },

  // ---- Admin / HR: Công việc toàn công ty (chỉ xem) ----
  async getAllTasks(params?: {
    department?: string;
    status?: string;
    overdue?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<TaskListResponse> {
    try {
      const res = await apiClient.get<{
        success: boolean;
        data: DepartmentTask[];
        total: number;
      }>('/tasks/all', { params });
      return {
        data: Array.isArray(res.data.data) ? res.data.data : [],
        total: Number(res.data.total ?? 0),
      };
    } catch (err) {
      throw extractApiError(err, 'Không tải được danh sách công việc toàn công ty.');
    }
  },
};
