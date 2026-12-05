export type PayrollPeriodStatus = 'Nháp' | 'Đã chốt';

export interface SalaryProfile {
  employee_id: number;
  employee_code?: string;
  full_name?: string;
  department?: string;
  position?: string;
  employee_status?: string;
  base_salary: number;
  allowance: number;
  kpi_bonus_base?: number;
  dependents_count: number;
  has_insurance: boolean;
}

export interface PayrollPeriod {
  id: number;
  month: number;
  year: number;
  status: PayrollPeriodStatus;
  employee_count?: number;
  total_net_pay?: number;
  pending_overtime_count?: number;
  pending_rewards_count?: number;
  unfinalized_performance_count?: number;
  warnings?: string[];
  created_at?: string;
  updated_at?: string;
}

export interface KpiDetailItem {
  period_id: number | null;
  period_name: string;
  grade: string;
  kpi_bonus_base: number;
  factor: number;
  amount: number;
}

export interface RewardDetailItem {
  record_date: string;
  title: string;
  amount: number;
  is_taxable: boolean;
}

export interface OvertimeDetailItem {
  work_date: string;
  ot_type: string;
  approved_hours: string;
  actual_hours: string;
  payable_hours: string;
  ot_pay: number;
  ot_exempt: number;
  warning: string | null;
}

export interface PayrollRecord {
  id: number;
  period_id: number;
  month?: number | null;
  year?: number | null;
  period_status?: PayrollPeriodStatus;
  employee_id: number;
  employee_code: string;
  full_name: string;
  department: string;
  position: string;
  employee_status?: string;
  base_salary: number;
  dependents_count: number;
  has_insurance: boolean;
  work_days: number;
  standard_days: number;
  base_pay: number;
  allowance: number;
  ot_hours: number;
  ot_pay: number;
  ot_exempt: number;
  ot_detail: OvertimeDetailItem[];
  bonus: number;
  reward_pay: number;
  reward_pay_nontaxable: number;
  reward_detail: RewardDetailItem[];
  kpi_pay?: number;
  kpi_detail?: KpiDetailItem[];
  deduction: number;
  gross: number;
  insurance: number;
  taxable_income: number;
  tax: number;
  net_pay: number;
  note: string;
  warnings: string[];
}

export interface PayrollPeriodRecordsResponse {
  success: boolean;
  period: PayrollPeriod;
  summary: {
    employee_count: number;
    total_gross: number;
    total_ot_pay?: number;
    total_reward_pay?: number;
    total_kpi_pay?: number;
    total_net_pay: number;
  };
  data: PayrollRecord[];
}
