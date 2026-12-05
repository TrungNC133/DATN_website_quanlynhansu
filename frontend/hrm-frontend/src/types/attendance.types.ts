export type AttendanceStatus = 'Đúng giờ' | 'Đi muộn' | 'Về sớm' | 'Vắng mặt' | 'Nghỉ có phép' | '--:--:--';

export interface AttendanceRecord {
  id: number;
  user_id: number;
  userId?: number;
  employee_name?: string;
  employeeName?: string;
  department?: string;
  username?: string;
  date: string; // YYYY-MM-DD
  check_in_time: string | null; // HH:MM:SS
  checkInTime?: string | null;
  check_out_time: string | null; // HH:MM:SS
  checkOutTime?: string | null;
  status: AttendanceStatus;
}

export interface MonthlyAttendanceSummary {
  user_id: number;
  employee_name: string;
  username: string;
  department: string;
  month: number;
  year: number;
  total_working_days: number;
  leave_days?: number;
  late_count: number;
  absent_days: number;
  on_time_count: number;
  early_leave_count: number;
  total_tracked_days: number;
}

export interface AIInsightsResponse {
  success: boolean;
  source: string;
  prompt_used: string;
  markdown: string;
  is_fallback?: boolean;
  fallback_reason?: string;
  model_name?: string;
  execution_time_seconds?: number;
}


