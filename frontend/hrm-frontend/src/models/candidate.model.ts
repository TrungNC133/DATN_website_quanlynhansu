import { apiClient as axios } from '../services/apiClient';
import { Candidate, CandidateFilterCriteria, CandidateStatus } from '../types/candidate.types';
import { AuthModel } from './auth.model';

const API_BASE_URL = (import.meta as any).env?.VITE_API_BASE_URL || 'http://localhost:8001/api';

export const MOCK_CANDIDATES: Candidate[] = [];

export interface HireCandidateOptions {
  start_date?: string;
  probation_salary?: number;
}

export interface HireCandidateResult {
  success?: boolean;
  message?: string;
  already_hired?: boolean;
  employee_id?: number;
  employee_code?: string;
  contract_id?: number | null;
  contract_code?: string;
  username?: string;
  temp_password?: string | null;
  start_date?: string;
  end_date?: string;
  probation_salary?: number;
}

function parseJsonArray(raw: any): string[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function normalizeCandidate(raw: any): Candidate {
  const skills = parseJsonArray(raw.skills);
  const matched = parseJsonArray(raw.aiMatchedSkills ?? raw.ai_matched_skills);
  const missing = parseJsonArray(raw.aiMissingSkills ?? raw.ai_missing_skills);

  const rawScore = raw.aiScore !== undefined ? raw.aiScore : raw.ai_score;
  const scoreVal =
    rawScore !== undefined && rawScore !== null && rawScore !== '' && !Number.isNaN(Number(rawScore))
      ? Number(rawScore)
      : null;

  let criteriaScores = raw.aiCriteriaScores !== undefined ? raw.aiCriteriaScores : raw.ai_criteria_scores;
  if (typeof criteriaScores === 'string') {
    try {
      criteriaScores = JSON.parse(criteriaScores);
    } catch {
      criteriaScores = null;
    }
  }

  let strengths = raw.aiStrengths !== undefined ? raw.aiStrengths : raw.ai_strengths;
  if (typeof strengths === 'string') {
    try {
      strengths = JSON.parse(strengths);
    } catch {
      strengths = [];
    }
  }
  if (!Array.isArray(strengths)) {
    strengths = [];
  }

  const rawJobId = raw.jobId !== undefined ? raw.jobId : raw.job_id;
  const jobId = rawJobId !== undefined && rawJobId !== null ? Number(rawJobId) : null;

  return {
    id: raw.id,
    jobId,
    fullName: raw.fullName || raw.full_name || 'Ứng viên',
    email: raw.email || '',
    phone: raw.phone || '',
    address: raw.address || '',
    skills,
    experienceYears: Number(raw.experienceYears ?? raw.experience_years ?? 0),
    appliedPosition: raw.appliedPosition || raw.applied_position || '',
    department: raw.department || '',
    birthDate: raw.birthDate || raw.birth_date || '-',
    status: raw.status || 'Chờ phê duyệt',
    aiScore: scoreVal,
    aiStatus: raw.aiStatus || raw.ai_status || (scoreVal !== null ? 'Đã chấm xong' : 'Chờ phân tích'),
    aiMatchedSkills: matched,
    aiMissingSkills: missing,
    aiCriteriaScores: criteriaScores || null,
    aiStrengths: strengths,
    aiExperienceMatch: raw.aiExperienceMatch || raw.ai_experience_match || '',
    aiEvaluation: raw.aiEvaluation || raw.ai_evaluation || '',
    cvFileName: raw.cvFileName || raw.cv_file_name || '',
    hasCv: Boolean(raw.hasCv ?? raw.has_cv),
  };
}

export interface RescoreResult {
  candidate: Candidate | null;
  aiError: boolean;
  message: string;
}

export interface AIBatchEvalResult {
  processed: number;
  succeeded: number;
  failed: number;
  remaining: number;
  skipped_no_cv: number;
  results: Array<{ candidate_id: number; ai_status: string }>;
}

export const CandidateModel = {
  async getCandidates(criteria?: Partial<CandidateFilterCriteria>): Promise<Candidate[]> {
    try {
      const res = await axios.get(`${API_BASE_URL}/candidates`, { params: criteria, timeout: 5000 });
      if (res.data?.data && Array.isArray(res.data.data)) {
        const dbList = res.data.data.map(normalizeCandidate);
        dbList.sort((a: Candidate, b: Candidate) => Number(b.id) - Number(a.id));
        return dbList;
      }
      return [];
    } catch {
      return [];
    }
  },

  getLocalCandidates(): Candidate[] {
    return [];
  },

  /**
   * Chấm điểm & đánh giá AI (Semantic) hàng loạt theo lô cho ứng viên chưa chấm / lỗi.
   */
  async evaluateBatchWithAI(payload: {
    force?: boolean;
    department?: string;
    limit?: number;
  } = {}): Promise<AIBatchEvalResult> {
    try {
      const res = await axios.post(`${API_BASE_URL}/candidates/ai-evaluate-batch`, payload, {
        timeout: 120000,
      });
      if (res.data?.success && res.data?.data) {
        return res.data.data as AIBatchEvalResult;
      }
      throw new Error(res.data?.detail || 'Phản hồi đánh giá AI hàng loạt không hợp lệ.');
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      const msg = typeof detail === 'string' && detail.trim()
        ? detail.trim()
        : err?.message || 'Không thể chạy đánh giá AI hàng loạt.';
      throw new Error(msg);
    }
  },

  /**
   * Chấm lại bằng AI (Re-score): chỉ gọi API backend, tuyệt đối không tự sinh điểm giả khi lỗi.
   */
  async reScoreCandidateWithAI(candidateId: number | string): Promise<RescoreResult> {
    try {
      const res = await axios.post(`${API_BASE_URL}/candidates/${candidateId}/re-score`, null, {
        timeout: 60000,
      });
      const updated = res.data?.candidate ? normalizeCandidate(res.data.candidate) : null;
      return {
        candidate: updated,
        aiError: Boolean(res.data?.ai_error || !res.data?.success),
        message: res.data?.message || 'Đã xử lý yêu cầu chấm lại',
      };
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      const errMsg =
        typeof detail === 'string'
          ? detail
          : 'Không thể kết nối máy chủ chấm điểm AI. Vui lòng thử lại sau.';
      throw new Error(errMsg);
    }
  },

  /**
   * Chỉnh sửa thông tin ứng viên thủ công bởi HR
   */
  async updateCandidateManual(
    candidateId: number | string,
    updatedData: Partial<Candidate>
  ): Promise<Partial<Candidate>> {
    try {
      await axios.put(
        `${API_BASE_URL}/candidates/${candidateId}`,
        {
          full_name: updatedData.fullName,
          email: updatedData.email,
          phone: updatedData.phone,
          address: updatedData.address,
          skills: updatedData.skills,
          experience_years: updatedData.experienceYears,
          applied_position: updatedData.appliedPosition,
          department: updatedData.department,
          birth_date: updatedData.birthDate,
          status: updatedData.status,
        },
        { timeout: 5000 }
      );
      return updatedData;
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      throw new Error(
        typeof detail === 'string' ? detail : 'Có lỗi xảy ra khi cập nhật hồ sơ ứng viên.'
      );
    }
  },

  /**
   * Cập nhật trạng thái hoặc tuyển dụng ứng viên: CHỈ gọi API backend (không ghi mock vào localStorage).
   */
  async updateStatus(
    id: number | string,
    newStatus: CandidateStatus,
    options?: HireCandidateOptions
  ): Promise<HireCandidateResult> {
    const token = AuthModel.getToken();
    const headers: Record<string, string> = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    try {
      const body = newStatus === 'Đã tuyển dụng' && options ? options : undefined;
      const res = await axios.patch<HireCandidateResult>(
        `${API_BASE_URL}/candidates/${id}/status`,
        body,
        {
          params: { new_status: newStatus },
          headers,
          timeout: 10000,
        }
      );
      return res.data || { success: true };
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      const errMsg =
        typeof detail === 'string'
          ? detail
          : Array.isArray(detail) && detail[0]?.msg
          ? String(detail[0].msg)
          : 'Không thể cập nhật trạng thái ứng viên. Vui lòng thử lại.';
      throw new Error(errMsg);
    }
  },

  async deleteCandidate(id: number | string): Promise<boolean> {
    await axios.delete(`${API_BASE_URL}/candidates/${id}`, { timeout: 5000 });
    return true;
  },

  /**
   * Tải tệp CV dạng Blob qua API có xác thực JWT (GET /api/candidates/{id}/cv).
   */
  async fetchCandidateCvBlob(
    candidateId: number | string
  ): Promise<{ blob: Blob; contentType: string; filename: string }> {
    try {
      const res = await axios.get(`/candidates/${candidateId}/cv`, {
        responseType: 'blob',
        timeout: 20000,
      });
      const contentType =
        (res.headers?.['content-type'] as string) ||
        (res.data instanceof Blob && res.data.type) ||
        'application/pdf';
      const disposition = String(res.headers?.['content-disposition'] || '');
      const match = disposition.match(/filename="?([^"]+)"?/i);
      const filename = match?.[1] || `CV-${candidateId}.pdf`;
      const blob =
        res.data instanceof Blob ? res.data : new Blob([res.data], { type: contentType });
      return { blob, contentType, filename };
    } catch (err: any) {
      const status = err?.response?.status;
      if (status === 401) {
        throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
      }
      if (status === 403) {
        throw new Error('Bạn không có quyền xem CV của ứng viên này.');
      }
      if (status === 404) {
        throw new Error('Ứng viên chưa có CV hoặc file không còn tồn tại');
      }
      throw new Error('Không tải được CV');
    }
  },

  /**
   * Mở CV ứng viên trong tab mới bằng Object URL và tự động thu hồi (revokeObjectURL).
   */
  async openCandidateCvInNewTab(candidateId: number | string): Promise<void> {
    const { blob, filename } = await CandidateModel.fetchCandidateCvBlob(candidateId);
    const objectUrl = URL.createObjectURL(blob);
    const popup = window.open(objectUrl, '_blank', 'noopener,noreferrer');
    if (!popup) {
      // Fallback nếu trình duyệt chặn popup: tải xuống trực tiếp
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 60_000);
  },
};
