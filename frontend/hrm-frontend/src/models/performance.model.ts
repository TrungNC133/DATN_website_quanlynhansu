import { apiClient } from '../services/apiClient';

export type PeriodStatus = 'Nháp' | 'Mở chấm' | 'Đã chốt';
export type FormStatus = 'Chưa chấm' | 'Nháp' | 'Đã nộp' | 'Bỏ qua';
export type EvaluatorType = 'head' | 'hr' | 'admin';
export type ScopeType = 'all' | 'department';
export type AIStatus = 'Chưa chạy' | 'Đã gợi ý' | 'Lỗi';
export type ScoringMode = 'manual' | 'ai_assisted';

export interface AISuggestionData {
  facts?: {
    attendance?: AttendanceStats & { attendance_rate?: number | null; late_rate?: number | null };
    tasks?: TaskReferenceStats & { completion_rate?: number | null };
    approved_rewards_count?: number;
  };
  department_average?: {
    avg_late_rate?: number | null;
    avg_task_completion_rate?: number | null;
  };
  attendance_score?: number | null;
  suggested_scores?: Record<string, number | null>;
  criteria_reasons?: Record<string, string>;
  defaulted_criteria?: string[];
  preview_total_score?: number | null;
  preview_grade?: string | null;
  preview_grade_label?: string;
  narrative?: {
    strengths?: string[];
    improvements?: string[];
    summary?: string;
    anomalies?: string[];
  };
  error?: string;
}

export interface AISuggestBatchResult {
  period_id: number;
  processed: number;
  succeeded: number;
  failed: number;
  remaining: number;
  results: Array<{
    form_id: number;
    ai_status: AIStatus;
    preview_grade?: string;
    preview_total_score?: number;
    anomalies_count?: number;
    model?: string;
    error?: string;
  }>;
}

export interface AIAcceptSkippedItem {
  form_id: number;
  employee_id: number;
  employee_code: string;
  full_name: string;
  department: string;
  reason: string;
}

export interface AIAcceptResult {
  period_id: number;
  dry_run: boolean;
  accepted_count: number;
  accepted_form_ids: number[];
  grade_distribution: { A: number; B: number; C: number; D: number };
  skipped_count: number;
  skipped: AIAcceptSkippedItem[];
}

export interface PerformanceCriterion {
  key: string;
  name: string;
  weight: number;
  source: 'manual' | 'auto';
}

export interface PerformanceGradeRule {
  grade: 'A' | 'B' | 'C' | 'D' | string;
  label: string;
  min_score: number;
}

export interface PerformanceConfig {
  criteria: PerformanceCriterion[];
  grades: PerformanceGradeRule[];
  attendance: {
    score_start: number;
    late_penalty: number;
    absent_penalty: number;
    score_min: number;
  };
  period_types?: string[];
  min_tenure_days?: number;
  comment_min_length?: number;
  require_period_ended?: boolean;
}

export interface PeriodFormCounts {
  'Chưa chấm': number;
  'Nháp': number;
  'Đã nộp': number;
  'Bỏ qua': number;
  total: number;
}

export interface PerformancePeriod {
  id: number;
  name: string;
  period_type: string;
  start_date: string;
  end_date: string;
  deadline: string;
  scope_type: ScopeType;
  scope_value: string | null;
  status: PeriodStatus;
  config_snapshot?: PerformanceConfig | null;
  created_by: number | null;
  opened_at: string | null;
  finalized_by: number | null;
  finalized_at: string | null;
  reopen_note: string | null;
  apply_payroll_month?: number | null;
  apply_payroll_year?: number | null;
  created_at: string | null;
  updated_at: string | null;
  form_counts?: PeriodFormCounts;
}

export interface PeriodPayload {
  name: string;
  period_type: string;
  start_date: string;
  end_date: string;
  deadline: string;
  scope_type: ScopeType;
  scope_value?: string | null;
}

export interface ExcludedEmployeeItem {
  employee_id: number;
  full_name: string;
  department: string;
  reason: string;
}

export interface OpenPeriodResult {
  success: boolean;
  already_open: boolean;
  message: string;
  created_count: number;
  existing_forms_count?: number;
  excluded: ExcludedEmployeeItem[];
  by_evaluator_type: {
    head: number;
    hr: number;
    admin: number;
  };
}

export interface AttendanceStats {
  present_days?: number;
  late_days?: number;
  absent_days?: number;
  leave_days?: number;
  working_days?: number;
  [key: string]: number | undefined;
}

export interface TaskReferenceStats {
  total_assigned: number;
  completed_on_time: number;
  completed_late: number;
  overdue_incomplete: number;
  in_progress?: number;
}

export interface PerformanceForm {
  id: number;
  period_id: number;
  employee_id: number;
  employee_code: string;
  full_name: string;
  position: string;
  department: string;
  evaluator_type: EvaluatorType;
  evaluator_user_id: number | null;
  status: FormStatus;
  scores: Record<string, number> | null;
  attendance_score: number | null;
  attendance_stats: AttendanceStats | null;
  total_score: number | null;
  grade: string | null;
  strengths: string;
  improvements: string;
  submitted_by: number | null;
  submitted_at: string | null;
  skip_reason: string;
  ai_status?: AIStatus;
  ai_suggestion?: AISuggestionData | null;
  ai_generated_at?: string | null;
  ai_model?: string | null;
  scoring_mode?: ScoringMode;
  defaulted_criteria?: string[];
  accepted_by?: number | null;
  accepted_at?: string | null;
  created_at: string | null;
  updated_at: string | null;
  period_name?: string;
  period_deadline?: string;
}

export interface PerformanceFormDetail extends PerformanceForm {
  task_reference_stats: TaskReferenceStats;
  period: {
    id: number;
    name: string;
    period_type: string;
    start_date: string;
    end_date: string;
    deadline: string;
    status: PeriodStatus;
  };
  config: PerformanceConfig;
}

export interface DepartmentSummaryItem {
  department: string;
  'Chưa chấm': number;
  'Nháp': number;
  'Đã nộp': number;
  'Bỏ qua': number;
  total: number;
  grades: { A: number; B: number; C: number; D: number };
  avg_score: number | null;
}

export interface PeriodSummary {
  period_id: number;
  period_status: PeriodStatus;
  progress: PeriodFormCounts;
  ai_progress?: { 'Chưa chạy': number; 'Đã gợi ý': number; 'Lỗi': number };
  scoring_modes?: { manual: number; ai_assisted: number };
  grades: { A: number; B: number; C: number; D: number };
  avg_score: number | null;
  by_department: DepartmentSummaryItem[];
}

export interface PersonalCriterionScore {
  key: string;
  name: string;
  weight: number;
  source: 'manual' | 'auto';
  score: number | null;
  is_defaulted?: boolean;
}

export interface PersonalPerformanceResult {
  period_id: number;
  period_name: string;
  period_type: string;
  start_date: string;
  end_date: string;
  criteria_scores: PersonalCriterionScore[];
  attendance_score: number | null;
  attendance_stats: AttendanceStats | null;
  total_score: number | null;
  grade: string | null;
  grade_label: string;
  strengths: string;
  improvements: string;
  evaluator_role_label: string;
  ai_assisted?: boolean;
  scoring_mode?: ScoringMode;
  defaulted_criteria?: string[];
  defaulted_note?: string;
}

export interface PerformanceApiError extends Error {
  status?: number;
  unfinishedByDepartment?: Array<{ department: string; count: number }>;
}

export const SCORE_SCALE_LABELS: Array<{ value: number; label: string }> = [
  { value: 1, label: 'Kém' },
  { value: 2, label: 'Dưới mong đợi' },
  { value: 3, label: 'Đạt' },
  { value: 4, label: 'Tốt' },
  { value: 5, label: 'Xuất sắc' },
];

export const EVALUATOR_TYPE_LABELS: Record<string, string> = {
  head: 'Trưởng phòng',
  hr: 'Nhóm HR',
  admin: 'Ban quản trị (Admin)',
};

function extractApiError(err: any, fallback: string): PerformanceApiError {
  const status = err?.response?.status;
  const detail = err?.response?.data?.detail;
  let message = fallback;
  let unfinished: Array<{ department: string; count: number }> | undefined;

  if (typeof detail === 'string' && detail.trim()) {
    message = detail.trim();
  } else if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
    if (typeof detail.message === 'string' && detail.message.trim()) {
      message = detail.message.trim();
    }
    if (Array.isArray(detail.unfinished_by_department)) {
      unfinished = detail.unfinished_by_department;
    }
  } else if (Array.isArray(detail) && detail[0]?.msg) {
    message = String(detail[0].msg);
  } else if (err?.code === 'ECONNABORTED') {
    message = 'Hết thời gian chờ phản hồi từ máy chủ.';
  } else if (!err?.response) {
    message = 'Không thể kết nối máy chủ.';
  }

  const out: PerformanceApiError = new Error(message);
  out.status = status;
  if (unfinished) {
    out.unfinishedByDepartment = unfinished;
  }
  return out;
}

/**
 * Ước tính điểm tổng có trọng số & xếp loại trên client (backend vẫn là nguồn chốt khi nộp).
 */
export function previewTotalAndGrade(
  criteria: PerformanceCriterion[],
  manualScores: Record<string, number | undefined>,
  attendanceScore: number | null,
  grades: PerformanceGradeRule[]
): { totalScore: number | null; grade: string | null; gradeLabel: string; complete: boolean } {
  if (!criteria || criteria.length === 0) {
    return { totalScore: null, grade: null, gradeLabel: '', complete: false };
  }
  let weightedSum = 0;
  let totalWeight = 0;
  for (const c of criteria) {
    const val = c.source === 'auto' ? attendanceScore : manualScores[c.key];
    if (val === null || val === undefined || Number.isNaN(Number(val))) {
      return { totalScore: null, grade: null, gradeLabel: '', complete: false };
    }
    weightedSum += Number(val) * Number(c.weight);
    totalWeight += Number(c.weight);
  }
  if (totalWeight <= 0) {
    return { totalScore: null, grade: null, gradeLabel: '', complete: false };
  }
  const raw = weightedSum / totalWeight;
  const totalScore = Math.round((raw + Number.EPSILON) * 100) / 100;

  const sortedGrades = [...(grades || [])].sort((a, b) => Number(b.min_score) - Number(a.min_score));
  let matched = sortedGrades[sortedGrades.length - 1];
  for (const g of sortedGrades) {
    if (totalScore >= Number(g.min_score)) {
      matched = g;
      break;
    }
  }
  return {
    totalScore,
    grade: matched?.grade || null,
    gradeLabel: matched?.label || '',
    complete: true,
  };
}

export const PerformanceModel = {
  async getConfig(): Promise<PerformanceConfig> {
    try {
      const res = await apiClient.get('/performance/config');
      return res.data?.data || res.data;
    } catch (err) {
      throw extractApiError(err, 'Không tải được cấu hình đánh giá hiệu suất.');
    }
  },

  async listPeriods(params?: { status?: string; year?: number | string }): Promise<PerformancePeriod[]> {
    try {
      const query: Record<string, any> = {};
      if (params?.status) query.status = params.status;
      if (params?.year) query.year = params.year;
      const res = await apiClient.get('/performance/periods', { params: query });
      return Array.isArray(res.data?.data) ? res.data.data : [];
    } catch (err) {
      throw extractApiError(err, 'Không tải được danh sách kỳ đánh giá.');
    }
  },

  async createPeriod(payload: PeriodPayload): Promise<PerformancePeriod> {
    try {
      const res = await apiClient.post('/performance/periods', payload);
      return res.data?.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể tạo kỳ đánh giá.');
    }
  },

  async getPeriodDetail(periodId: number): Promise<PerformancePeriod> {
    try {
      const res = await apiClient.get(`/performance/periods/${periodId}`);
      return res.data?.data;
    } catch (err) {
      throw extractApiError(err, 'Không tải được chi tiết kỳ đánh giá.');
    }
  },

  async updatePeriod(periodId: number, payload: Partial<PeriodPayload>): Promise<PerformancePeriod> {
    try {
      const res = await apiClient.put(`/performance/periods/${periodId}`, payload);
      return res.data?.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể cập nhật kỳ đánh giá.');
    }
  },

  async deletePeriod(periodId: number): Promise<void> {
    try {
      await apiClient.delete(`/performance/periods/${periodId}`);
    } catch (err) {
      throw extractApiError(err, 'Không thể xóa kỳ đánh giá.');
    }
  },

  async openPeriod(periodId: number): Promise<OpenPeriodResult> {
    try {
      const res = await apiClient.post(`/performance/periods/${periodId}/open`);
      return res.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể mở chấm kỳ đánh giá.');
    }
  },

  async getPeriodForms(
    periodId: number,
    params?: {
      department?: string;
      status?: string;
      evaluator_type?: string;
      limit?: number;
      offset?: number;
    }
  ): Promise<{ data: PerformanceForm[]; total: number; limit: number; offset: number }> {
    try {
      const query: Record<string, any> = {};
      if (params?.department) query.department = params.department;
      if (params?.status) query.status = params.status;
      if (params?.evaluator_type) query.evaluator_type = params.evaluator_type;
      if (params?.limit !== undefined) query.limit = params.limit;
      if (params?.offset !== undefined) query.offset = params.offset;
      const res = await apiClient.get(`/performance/periods/${periodId}/forms`, { params: query });
      return {
        data: Array.isArray(res.data?.data) ? res.data.data : [],
        total: Number(res.data?.total || 0),
        limit: Number(res.data?.limit || 20),
        offset: Number(res.data?.offset || 0),
      };
    } catch (err) {
      throw extractApiError(err, 'Không tải được danh sách phiếu đánh giá.');
    }
  },

  async getPeriodSummary(periodId: number): Promise<PeriodSummary> {
    try {
      const res = await apiClient.get(`/performance/periods/${periodId}/summary`);
      return res.data?.data;
    } catch (err) {
      throw extractApiError(err, 'Không tải được báo cáo tiến độ kỳ đánh giá.');
    }
  },

  async finalizePeriod(
    periodId: number,
    payload?: { apply_payroll_month?: number | null; apply_payroll_year?: number | null }
  ): Promise<{ message: string; apply_payroll_month?: number | null; apply_payroll_year?: number | null }> {
    try {
      const res = await apiClient.post(`/performance/periods/${periodId}/finalize`, payload || {});
      return {
        message: res.data?.message || 'Đã chốt kỳ đánh giá.',
        apply_payroll_month: res.data?.apply_payroll_month ?? null,
        apply_payroll_year: res.data?.apply_payroll_year ?? null,
      };
    } catch (err) {
      throw extractApiError(err, 'Không thể chốt kỳ đánh giá.');
    }
  },

  async reopenPeriod(periodId: number, reason: string): Promise<{ message: string }> {
    try {
      const res = await apiClient.post(`/performance/periods/${periodId}/reopen`, { reason });
      return { message: res.data?.message || 'Đã mở lại kỳ đánh giá.' };
    } catch (err) {
      throw extractApiError(err, 'Không thể mở lại kỳ đánh giá.');
    }
  },

  async getAssignedForms(status?: string): Promise<{ data: PerformanceForm[]; total: number; notice?: string | null }> {
    try {
      const params: Record<string, any> = {};
      if (status) params.status = status;
      const res = await apiClient.get('/performance/forms/assigned', { params });
      return {
        data: Array.isArray(res.data?.data) ? res.data.data : [],
        total: Number(res.data?.total || 0),
        notice: res.data?.notice || null,
      };
    } catch (err) {
      throw extractApiError(err, 'Không tải được danh sách phiếu cần chấm.');
    }
  },

  async getFormDetail(formId: number): Promise<PerformanceFormDetail> {
    try {
      const res = await apiClient.get(`/performance/forms/${formId}`);
      return res.data?.data;
    } catch (err) {
      throw extractApiError(err, 'Không tải được chi tiết phiếu đánh giá.');
    }
  },

  async saveFormDraft(
    formId: number,
    payload: { scores: Record<string, number>; strengths: string; improvements: string }
  ): Promise<{ message: string }> {
    try {
      const res = await apiClient.put(`/performance/forms/${formId}`, payload);
      return { message: res.data?.message || 'Đã lưu nháp phiếu đánh giá.' };
    } catch (err) {
      throw extractApiError(err, 'Không thể lưu nháp phiếu đánh giá.');
    }
  },

  async submitForm(
    formId: number,
    payload: { scores: Record<string, number>; strengths: string; improvements: string }
  ): Promise<{
    message: string;
    data: {
      id: number;
      status: FormStatus;
      attendance_score: number;
      total_score: number;
      grade: string;
      grade_label: string;
    };
  }> {
    try {
      const res = await apiClient.post(`/performance/forms/${formId}/submit`, payload);
      return {
        message: res.data?.message || 'Đã nộp phiếu đánh giá thành công.',
        data: res.data?.data,
      };
    } catch (err) {
      throw extractApiError(err, 'Không thể nộp phiếu đánh giá.');
    }
  },

  async reassignForm(formId: number, evaluatorType: 'hr' | 'head'): Promise<{ message: string }> {
    try {
      const res = await apiClient.post(`/performance/forms/${formId}/reassign`, {
        evaluator_type: evaluatorType,
      });
      return { message: res.data?.message || 'Đã phân công lại người chấm.' };
    } catch (err) {
      throw extractApiError(err, 'Không thể phân công lại người chấm.');
    }
  },

  async skipForm(formId: number, skipReason: string): Promise<{ message: string }> {
    try {
      const res = await apiClient.post(`/performance/forms/${formId}/skip`, {
        skip_reason: skipReason,
      });
      return { message: res.data?.message || 'Đã đánh dấu bỏ qua phiếu.' };
    } catch (err) {
      throw extractApiError(err, 'Không thể bỏ qua phiếu đánh giá.');
    }
  },

  async unskipForm(formId: number): Promise<{ message: string }> {
    try {
      const res = await apiClient.post(`/performance/forms/${formId}/unskip`);
      return { message: res.data?.message || 'Đã khôi phục phiếu về trạng thái Chưa chấm.' };
    } catch (err) {
      throw extractApiError(err, 'Không thể khôi phục phiếu đánh giá.');
    }
  },

  async getMyResults(): Promise<PersonalPerformanceResult[]> {
    try {
      const res = await apiClient.get('/performance/me/results');
      return Array.isArray(res.data?.data) ? res.data.data : [];
    } catch (err) {
      throw extractApiError(err, 'Không tải được kết quả đánh giá của bạn.');
    }
  },

  async getMyResultByPeriod(periodId: number): Promise<PersonalPerformanceResult> {
    try {
      const res = await apiClient.get(`/performance/me/results/${periodId}`);
      return res.data?.data;
    } catch (err) {
      throw extractApiError(err, 'Không tải được chi tiết kết quả đánh giá.');
    }
  },

  async runAISuggest(
    periodId: number,
    payload: { force?: boolean; form_ids?: number[] } = {}
  ): Promise<AISuggestBatchResult> {
    try {
      const res = await apiClient.post(
        `/performance/periods/${periodId}/ai-suggest`,
        payload,
        { timeout: 120000 }
      );
      return res.data?.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể chạy AI chấm sơ bộ cho kỳ đánh giá.');
    }
  },

  async acceptAISuggestions(
    periodId: number,
    payload: { dry_run: boolean; form_ids?: number[]; all?: boolean }
  ): Promise<AIAcceptResult> {
    try {
      const res = await apiClient.post(
        `/performance/periods/${periodId}/ai-accept`,
        payload,
        { timeout: 60000 }
      );
      return res.data?.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể xem trước hoặc duyệt hàng loạt gợi ý AI.');
    }
  },

  async applyAISuggestionToDraft(formId: number): Promise<PerformanceForm> {
    try {
      const res = await apiClient.post(`/performance/forms/${formId}/ai-apply`);
      return res.data?.data;
    } catch (err) {
      throw extractApiError(err, 'Không thể áp dụng gợi ý AI vào bản nháp.');
    }
  },
};
