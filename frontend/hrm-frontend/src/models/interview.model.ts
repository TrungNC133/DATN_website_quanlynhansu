import { apiClient } from '../services/apiClient';
import { InterviewSchedule, InterviewFormInput } from '../types/interview.types';

// Helper tạo ngày YYYY-MM-DD
function getRelativeDate(offsetDays: number = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Dữ liệu mẫu khởi tạo phong phú cho Google Calendar
export const INITIAL_MOCK_INTERVIEWS: InterviewSchedule[] = [
  {
    id: 1,
    candidateId: 14,
    candidateName: 'La Thành Đệ',
    candidateEmail: 'zxczxczxc21312@gmail.com',
    candidatePhone: '012831232',
    appliedPosition: 'FE(Front-End Developer)',
    department: 'Developer',
    interviewDate: getRelativeDate(0), // Hôm nay
    startTime: '09:00',
    endTime: '10:00',
    interviewType: 'Online',
    meetingLinkOrRoom: 'https://meet.google.com/xyz-hrm-meet',
    interviewer: 'Nguyễn Văn Trưởng (HR Manager)',
    notes: 'Phỏng vấn chuyên sâu kỹ năng React, TypeScript và CSS Tailwind.',
    status: 'Đã lên lịch',
    notificationSent: true
  },
  {
    id: 2,
    candidateId: 19,
    candidateName: 'Trần Minh Hoàng',
    candidateEmail: 'hoang.tran98@gmail.com',
    candidatePhone: '0912445566',
    appliedPosition: 'Fullstack Developer',
    department: 'Developer',
    interviewDate: getRelativeDate(0), // Hôm nay
    startTime: '14:00',
    endTime: '15:30',
    interviewType: 'Trực tiếp',
    meetingLinkOrRoom: 'Phòng họp A3 - Tầng 4, Tòa nhà Công nghệ',
    interviewer: 'Lê Minh Tuấn (Tech Lead)',
    notes: 'Đánh giá kiến trúc hệ thống backend NodeJS/Docker và live coding.',
    status: 'Đã lên lịch',
    notificationSent: true
  },
  {
    id: 3,
    candidateId: 18,
    candidateName: 'Phạm Quỳnh Anh',
    candidateEmail: 'quynhanh.mkt@gmail.com',
    candidatePhone: '0903112233',
    appliedPosition: 'Marketing Executive',
    department: 'Marketing',
    interviewDate: getRelativeDate(1), // Ngày mai
    startTime: '10:30',
    endTime: '11:30',
    interviewType: 'Online',
    meetingLinkOrRoom: 'https://meet.google.com/mkt-brand-interview',
    interviewer: 'Trần Mai Lan (Trưởng phòng MKT)',
    notes: 'Thuyết trình kế hoạch truyền thông viral và định hướng content.',
    status: 'Đã lên lịch',
    notificationSent: true
  },
  {
    id: 4,
    candidateId: 20,
    candidateName: 'Vũ Thị Mai',
    candidateEmail: 'maivu.acc@gmail.com',
    candidatePhone: '0988776655',
    appliedPosition: 'Kế toán tổng hợp',
    department: 'Kế toán',
    interviewDate: getRelativeDate(2), // Ngày kia
    startTime: '15:00',
    endTime: '16:00',
    interviewType: 'Trực tiếp',
    meetingLinkOrRoom: 'Phòng họp B1 - Tầng 2',
    interviewer: 'Hoàng Bích Ngọc (Kế toán trưởng)',
    notes: 'Kiểm tra nghiệp vụ báo cáo tài chính và phần mềm MISA.',
    status: 'Đã lên lịch',
    notificationSent: true
  },
  {
    id: 5,
    candidateId: 13,
    candidateName: 'La Thành Phú',
    candidateEmail: 'zxczxcxcuyu@gmail.com',
    candidatePhone: '019823297',
    appliedPosition: 'Nhân viên dev',
    department: 'Developer',
    interviewDate: getRelativeDate(3),
    startTime: '11:00',
    endTime: '12:00',
    interviewType: 'Online',
    meetingLinkOrRoom: 'https://meet.google.com/dev-senior-lead',
    interviewer: 'Trần Đình Trọng (CTO)',
    notes: 'Phỏng vấn vòng 2: Thỏa thuận chế độ đãi ngộ và lộ trình công việc.',
    status: 'Đã lên lịch',
    notificationSent: true
  }
];

export function normalizeInterview(raw: any): InterviewSchedule {
  return {
    id: raw.id,
    candidateId: raw.candidateId ?? raw.candidate_id,
    candidateName: raw.candidateName ?? raw.candidate_name ?? 'Ứng viên',
    candidateEmail: raw.candidateEmail ?? raw.candidate_email ?? '',
    candidatePhone: raw.candidatePhone ?? raw.candidate_phone ?? '',
    appliedPosition: raw.appliedPosition ?? raw.applied_position ?? '',
    department: raw.department ?? '',
    interviewDate: raw.interviewDate ?? raw.interview_date ?? getRelativeDate(0),
    startTime: raw.startTime ?? (raw.start_time ? String(raw.start_time).slice(0, 5) : '09:00'),
    endTime: raw.endTime ?? (raw.end_time ? String(raw.end_time).slice(0, 5) : '10:00'),
    interviewType: (raw.interviewType ?? raw.interview_type) === 'Trực tiếp' ? 'Trực tiếp' : 'Online',
    meetingLinkOrRoom: raw.meetingLinkOrRoom ?? raw.meeting_link_or_room ?? '',
    interviewer: raw.interviewer ?? 'HR Manager',
    notes: raw.notes ?? '',
    status: (raw.status as any) || 'Đã lên lịch',
    notificationSent: Boolean(raw.notificationSent ?? raw.notification_sent ?? true),
    createdAt: raw.createdAt ?? raw.created_at ?? ''
  };
}

function extractInterviewErr(err: any, fallback: string): Error {
  const detail = err?.response?.data?.detail;
  return new Error(typeof detail === 'string' ? detail : fallback);
}

export const InterviewModel = {
  getLocalInterviews(): InterviewSchedule[] {
    return [];
  },

  setLocalInterviews(_list: InterviewSchedule[]) {
    // Không lưu lịch phỏng vấn giả vào localStorage
  },

  async getInterviews(params?: { month?: string; department?: string }): Promise<InterviewSchedule[]> {
    try {
      const res = await apiClient.get('/interviews', { params, timeout: 5000 });
      if (res.data?.data && Array.isArray(res.data.data)) {
        return res.data.data
          .map(normalizeInterview)
          .sort((a: InterviewSchedule, b: InterviewSchedule) => {
            const dateDiff = a.interviewDate.localeCompare(b.interviewDate);
            if (dateDiff !== 0) return dateDiff;
            return a.startTime.localeCompare(b.startTime);
          });
      }
      return [];
    } catch (err: any) {
      throw extractInterviewErr(err, 'Không thể tải danh sách lịch phỏng vấn từ máy chủ.');
    }
  },

  async createInterview(input: InterviewFormInput): Promise<InterviewSchedule> {
    try {
      const res = await apiClient.post(
        '/interviews',
        {
          candidate_id: Number(input.candidateId) || 0,
          candidate_name: input.candidateName,
          candidate_email: input.candidateEmail,
          candidate_phone: input.candidatePhone || '',
          applied_position: input.appliedPosition,
          department: input.department,
          interview_date: input.interviewDate,
          start_time: input.startTime,
          end_time: input.endTime,
          interview_type: input.interviewType,
          meeting_link_or_room: input.meetingLinkOrRoom,
          interviewer: input.interviewer,
          notes: input.notes || '',
          status: 'Đã lên lịch',
        },
        { timeout: 5000 }
      );
      if (res.data?.data) {
        return normalizeInterview(res.data.data);
      }
      return {
        ...input,
        id: res.data?.id || 0,
        status: 'Đã lên lịch',
        notificationSent: true,
        createdAt: new Date().toISOString(),
      };
    } catch (err: any) {
      throw extractInterviewErr(err, 'Không thể tạo lịch phỏng vấn.');
    }
  },

  async updateInterview(id: number | string, data: Partial<InterviewSchedule>): Promise<InterviewSchedule | null> {
    try {
      const res = await apiClient.put(
        `/interviews/${id}`,
        {
          interview_date: data.interviewDate,
          start_time: data.startTime,
          end_time: data.endTime,
          interview_type: data.interviewType,
          meeting_link_or_room: data.meetingLinkOrRoom,
          interviewer: data.interviewer,
          notes: data.notes,
          status: data.status,
        },
        { timeout: 5000 }
      );
      if (res.data?.data) {
        return normalizeInterview(res.data.data);
      }
      return normalizeInterview({ id, ...data });
    } catch (err: any) {
      throw extractInterviewErr(err, 'Không thể cập nhật lịch phỏng vấn.');
    }
  },

  async deleteInterview(id: number | string): Promise<boolean> {
    try {
      await apiClient.delete(`/interviews/${id}`, { timeout: 5000 });
      return true;
    } catch (err: any) {
      throw extractInterviewErr(err, 'Không thể xóa lịch phỏng vấn.');
    }
  },
};

