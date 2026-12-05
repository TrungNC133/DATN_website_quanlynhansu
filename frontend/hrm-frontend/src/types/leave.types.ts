export interface LeaveType {
  id: number;
  name: string;
  is_paid: boolean;
  description?: string;
}

export interface LeaveBalance {
  id?: number;
  user_id: number;
  year: number;
  total_days: number;
  used_days: number;
  remaining_days: number;
}

export type LeaveStatus = 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';

export interface LeaveRequestsFilterParams {
  status?: string;
  department?: string;
  month?: number;
  year?: number;
  keyword?: string;
  limit?: number;
  offset?: number;
}

export interface LeaveRequestsStats {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  cancelled: number;
}

export interface LeaveListResponse {
  data: LeaveRequest[];
  total: number;
  stats: LeaveRequestsStats;
  available_years: number[];
  available_departments: string[];
}

export interface LeaveRequest {
  id: number;
  user_id: number;
  employee_name?: string;
  department?: string;
  username?: string;
  leave_type_id: number;
  leave_type_name?: string;
  is_paid?: boolean;
  start_date: string;
  end_date: string;
  days_count?: number;
  reason?: string;
  status: LeaveStatus;
  approved_by?: number | null;
  approver_name?: string | null;
  review_note?: string | null;
  owner_role_id?: number | null;
  owner_role_name?: string | null;
  created_at?: string;
}

export interface CreateLeaveRequestPayload {
  user_id?: number;
  leave_type_id: number;
  start_date: string;
  end_date: string;
  reason?: string;
}

