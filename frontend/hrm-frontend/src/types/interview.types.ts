export type InterviewType = 'Online' | 'Trực tiếp';

export type InterviewStatus = 'Đã lên lịch' | 'Hoàn thành' | 'Đã hủy';

export type CalendarViewMode = 'month' | 'week' | 'day';

export interface InterviewSchedule {
  id: number | string;
  candidateId: number | string;
  candidateName: string;
  candidateEmail: string;
  candidatePhone?: string;
  appliedPosition: string;
  department: string;
  interviewDate: string; // YYYY-MM-DD
  startTime: string;     // HH:MM (vd: 09:00)
  endTime: string;       // HH:MM (vd: 10:00)
  interviewType: InterviewType;
  meetingLinkOrRoom: string;
  interviewer: string;
  notes?: string;
  status: InterviewStatus;
  notificationSent?: boolean;
  createdAt?: string;
}

export interface InterviewFormInput {
  candidateId: number | string;
  candidateName: string;
  candidateEmail: string;
  candidatePhone?: string;
  appliedPosition: string;
  department: string;
  interviewDate: string;
  startTime: string;
  endTime: string;
  interviewType: InterviewType;
  meetingLinkOrRoom: string;
  interviewer: string;
  notes?: string;
}

export interface CalendarEventClickPayload {
  interview: InterviewSchedule;
}

