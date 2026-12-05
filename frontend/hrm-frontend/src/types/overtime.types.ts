export type OvertimeStatus = 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';
export type OvertimeDayType = 'Ngày thường' | 'Ngày nghỉ hằng tuần' | 'Ngày lễ';

export interface OvertimeRequest {
  id: number;
  employee_id: number;
  owner_user_id?: number | null;
  owner_role_id?: number | null;
  owner_role_name?: string | null;
  employee_code: string;
  full_name: string;
  department: string;
  work_date: string; // YYYY-MM-DD
  requested_hours: number;
  approved_hours: number | null;
  ot_type: OvertimeDayType;
  reason: string;
  status: OvertimeStatus;
  reviewed_by: number | null;
  reviewer_name: string;
  reviewed_at: string | null;
  review_note: string;
  created_at: string;
  check_in_time: string | null;
  check_out_time: string | null;
  actual_hours: number;
  attendance_warning: string | null;
  monthly_approved_hours?: number;
  over_monthly_limit?: boolean;
  is_period_finalized: boolean;
}

export interface HolidayItem {
  id: number;
  date: string; // YYYY-MM-DD
  name: string;
}

export interface OvertimeConfigInfo {
  ot_rates: Record<string, number>;
  ot_max_hours_per_day: Record<string, number>;
  ot_monthly_warning_hours: number;
  ot_rounding_step_hours: number;
  ot_max_past_days: number;
}
