export type RewardRecordType = 'Khen thưởng' | 'Kỷ luật';
export type RewardStatus = 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';

export interface RewardDisciplineRecord {
  id: number;
  employee_id: number;
  employee_code: string;
  full_name: string;
  department: string;
  record_type: RewardRecordType;
  form: string;
  title: string;
  reason: string;
  decision_no: string;
  record_date: string; // YYYY-MM-DD
  effective_month: number | null;
  effective_year: number | null;
  amount: number;
  is_taxable: boolean;
  status: RewardStatus;
  created_by: number | null;
  creator_name: string;
  reviewed_by: number | null;
  reviewer_name: string;
  reviewed_at: string | null;
  review_note: string;
  created_at: string;
  is_period_finalized: boolean;
}

export interface RewardConfigInfo {
  reward_forms: string[];
  discipline_forms: string[];
  max_reward_amount: number;
}
