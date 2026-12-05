export type CandidateStatus =
  | 'Chờ phê duyệt'
  | 'Đã tuyển dụng'
  | 'Ứng viên tiềm năng'
  | 'Không đạt tiêu chuẩn';

export type AIAnalysisStatus = 'Đang chấm' | 'Đã chấm xong' | 'Chờ phân tích' | 'Lỗi phân tích';

export type FieldMatchType = 'same' | 'related' | 'different';

export interface MustHaveCheckItem {
  requirement: string;
  found: 'yes' | 'partial' | 'no';
  evidence: string;
}

export interface ScoreBreakdown {
  skills: number;      // 0-40
  experience: number;  // 0-30
  education: number;   // 0-15
  projects: number;    // 0-10
  soft_skills: number; // 0-5
}

export interface AICriteriaScores {
  scores?: ScoreBreakdown;
  must_have_check?: MustHaveCheckItem[];
  field_match?: FieldMatchType;
  candidate_field?: string;
  relevant_experience_years?: number;
  notes?: string[];
}

export interface Candidate {
  id: number | string;
  jobId?: number | null;
  fullName: string;
  email: string;
  phone: string;
  address: string;
  skills: string[];
  experienceYears: number;
  appliedPosition: string;
  department?: string;
  birthDate?: string | null;
  status: CandidateStatus;
  aiScore?: number | null; // Fit Score 0 - 100, null nếu chưa chấm hoặc lỗi
  aiStatus?: AIAnalysisStatus;
  aiMatchedSkills?: string[];
  aiMissingSkills?: string[];
  aiCriteriaScores?: AICriteriaScores | null;
  aiStrengths?: string[];
  aiExperienceMatch?: string;
  aiEvaluation?: string;
  cvFileName?: string;
  hasCv?: boolean;
}

export interface CandidateFilterCriteria {
  searchName: string;
  appliedPosition: string;
  skillQuery: string;
  minSkillCount: number;
  minExp: number;
  status: string;
  aiAssistant: boolean;
  topK: number;
  showRejected: boolean;
  showHired?: boolean;
}

export interface CandidateStats {
  statusStats: { status: string; count: number }[];
  skillStats: { skill: string; count: number; color?: string }[];
}
