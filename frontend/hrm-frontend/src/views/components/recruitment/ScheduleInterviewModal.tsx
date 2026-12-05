import React, { useState, useEffect } from 'react';
import { Candidate } from '../../../types/candidate.types';
import { InterviewFormInput, InterviewType } from '../../../types/interview.types';
import {
  X,
  Calendar,
  Clock,
  Video,
  MapPin,
  User,
  FileText,
  Send,
  Mail,
  Phone,
  Briefcase,
  Building
} from 'lucide-react';

interface ScheduleInterviewModalProps {
  isOpen: boolean;
  candidate: Candidate | null;
  onClose: () => void;
  onSave: (data: InterviewFormInput) => void;
}

export const ScheduleInterviewModal: React.FC<ScheduleInterviewModalProps> = ({
  isOpen,
  candidate,
  onClose,
  onSave
}) => {
  // Lấy ngày mai làm mặc định
  const getDefaultDate = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  };

  const [interviewDate, setInterviewDate] = useState<string>(getDefaultDate());
  const [startTime, setStartTime] = useState<string>('09:00');
  const [endTime, setEndTime] = useState<string>('10:00');
  const [interviewType, setInterviewType] = useState<InterviewType>('Online');
  const [meetingLinkOrRoom, setMeetingLinkOrRoom] = useState<string>('');
  const [interviewer, setInterviewer] = useState<string>('Nguyễn Văn Trưởng (HR Manager)');
  const [notes, setNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Cập nhật giá trị mặc định khi mở modal cho ứng viên
  useEffect(() => {
    if (candidate) {
      setInterviewDate(getDefaultDate());
      setStartTime('09:00');
      setEndTime('10:00');
      setInterviewType('Online');
      const randomCode = Math.random().toString(36).substring(2, 6) + '-' + Math.random().toString(36).substring(2, 6);
      setMeetingLinkOrRoom(`https://meet.google.com/${randomCode}`);
      setInterviewer('Nguyễn Văn Trưởng (HR Manager)');
      setNotes(`Phỏng vấn đánh giá chuyên môn vị trí ${candidate.appliedPosition || 'nhân viên'}.`);
    }
  }, [candidate, isOpen]);

  // Cập nhật placeholder/mặc định khi đổi loại hình thức
  const handleTypeChange = (type: InterviewType) => {
    setInterviewType(type);
    if (type === 'Online') {
      const randomCode = Math.random().toString(36).substring(2, 6) + '-' + Math.random().toString(36).substring(2, 6);
      setMeetingLinkOrRoom(`https://meet.google.com/${randomCode}`);
    } else {
      setMeetingLinkOrRoom('Phòng họp A3 - Tầng 4 (Trụ sở chính)');
    }
  };

  if (!isOpen || !candidate) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetingLinkOrRoom.trim()) {
      alert('Vui lòng nhập Link meeting hoặc Phòng họp');
      return;
    }
    if (!interviewer.trim()) {
      alert('Vui lòng nhập Người phỏng vấn');
      return;
    }

    setIsSubmitting(true);
    const formPayload: InterviewFormInput = {
      candidateId: candidate.id,
      candidateName: candidate.fullName || (candidate as any).full_name || 'Ứng viên',
      candidateEmail: candidate.email,
      candidatePhone: candidate.phone || '',
      appliedPosition: candidate.appliedPosition || (candidate as any).applied_position || 'Chuyên viên',
      department: candidate.department || 'Nhân sự',
      interviewDate,
      startTime,
      endTime,
      interviewType,
      meetingLinkOrRoom,
      interviewer,
      notes
    };

    setTimeout(() => {
      onSave(formPayload);
      setIsSubmitting(false);
    }, 300);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header Modal */}
        <div className="bg-gradient-to-r from-sky-600 to-blue-700 px-6 py-4 flex items-center justify-between text-white shadow-sm">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center">
              <Calendar className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-bold text-base text-white tracking-wide">Lên lịch phỏng vấn ứng viên</h3>
              <p className="text-sky-100 text-xs">Tạo lịch hẹn và tự động gửi thông báo email đến ứng viên</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/25 text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4 text-xs text-slate-700">
          {/* Candidate Card Summary */}
          <div className="p-3.5 bg-sky-50/80 rounded-xl border border-sky-100 flex items-start justify-between">
            <div>
              <div className="flex items-center space-x-2">
                <span className="font-bold text-sm text-sky-950">{candidate.fullName}</span>
                <span className="px-2 py-0.5 rounded bg-sky-200/70 text-sky-800 text-[10px] font-semibold">
                  Fit: {candidate.aiScore ?? 80}%
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-slate-600 text-[11px]">
                <div className="flex items-center space-x-1">
                  <Briefcase className="w-3.5 h-3.5 text-sky-600" />
                  <span>{candidate.appliedPosition}</span>
                </div>
                <div className="flex items-center space-x-1">
                  <Building className="w-3.5 h-3.5 text-sky-600" />
                  <span>{candidate.department}</span>
                </div>
                <div className="flex items-center space-x-1">
                  <Mail className="w-3.5 h-3.5 text-sky-600" />
                  <span>{candidate.email}</span>
                </div>
                {candidate.phone && (
                  <div className="flex items-center space-x-1">
                    <Phone className="w-3.5 h-3.5 text-sky-600" />
                    <span>{candidate.phone}</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Row 1: Ngày phỏng vấn */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1 flex items-center space-x-1.5">
              <Calendar className="w-3.5 h-3.5 text-sky-600" />
              <span>Ngày phỏng vấn <span className="text-rose-500">*</span></span>
            </label>
            <input
              type="date"
              required
              value={interviewDate}
              onChange={(e) => setInterviewDate(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500 font-medium"
            />
          </div>

          {/* Row 2: Khung giờ bắt đầu & kết thúc */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1 flex items-center space-x-1.5">
                <Clock className="w-3.5 h-3.5 text-sky-600" />
                <span>Giờ bắt đầu <span className="text-rose-500">*</span></span>
              </label>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500 font-medium text-center"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1 flex items-center space-x-1.5">
                <Clock className="w-3.5 h-3.5 text-sky-600" />
                <span>Giờ kết thúc <span className="text-rose-500">*</span></span>
              </label>
              <input
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500 font-medium text-center"
              />
            </div>
          </div>

          {/* Row 3: Hình thức phỏng vấn (Online vs Trực tiếp) */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1.5">
              Hình thức phỏng vấn <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleTypeChange('Online')}
                className={`flex items-center justify-center space-x-2 py-2 px-3 rounded-lg border font-semibold text-xs transition-all cursor-pointer ${
                  interviewType === 'Online'
                    ? 'bg-sky-50 border-sky-500 text-sky-700 shadow-xs ring-1 ring-sky-500'
                    : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Video className={`w-4 h-4 ${interviewType === 'Online' ? 'text-sky-600' : 'text-slate-400'}`} />
                <span>Online (Google Meet / Zoom)</span>
              </button>

              <button
                type="button"
                onClick={() => handleTypeChange('Trực tiếp')}
                className={`flex items-center justify-center space-x-2 py-2 px-3 rounded-lg border font-semibold text-xs transition-all cursor-pointer ${
                  interviewType === 'Trực tiếp'
                    ? 'bg-emerald-50 border-emerald-500 text-emerald-700 shadow-xs ring-1 ring-emerald-500'
                    : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <MapPin className={`w-4 h-4 ${interviewType === 'Trực tiếp' ? 'text-emerald-600' : 'text-slate-400'}`} />
                <span>Trực tiếp tại văn phòng</span>
              </button>
            </div>
          </div>

          {/* Row 4: Link Meeting HOẶC Phòng họp */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1 flex items-center space-x-1.5">
              {interviewType === 'Online' ? (
                <>
                  <Video className="w-3.5 h-3.5 text-sky-600" />
                  <span>Link Meeting trực tuyến <span className="text-rose-500">*</span></span>
                </>
              ) : (
                <>
                  <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Địa điểm / Phòng họp <span className="text-rose-500">*</span></span>
                </>
              )}
            </label>
            <input
              type="text"
              required
              value={meetingLinkOrRoom}
              onChange={(e) => setMeetingLinkOrRoom(e.target.value)}
              placeholder={
                interviewType === 'Online'
                  ? 'https://meet.google.com/abc-xyz hoặc Zoom Link'
                  : 'Phòng họp A3 - Tầng 4, Tòa nhà Công ty'
              }
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500 font-medium"
            />
          </div>

          {/* Row 5: Người phỏng vấn */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1 flex items-center space-x-1.5">
              <User className="w-3.5 h-3.5 text-sky-600" />
              <span>Người phỏng vấn / Phụ trách <span className="text-rose-500">*</span></span>
            </label>
            <input
              type="text"
              required
              value={interviewer}
              onChange={(e) => setInterviewer(e.target.value)}
              placeholder="VD: Nguyễn Văn Trưởng (HR Manager) / Lê Minh Tuấn (Tech Lead)"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500 font-medium"
            />
          </div>

          {/* Row 6: Ghi chú */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1 flex items-center space-x-1.5">
              <FileText className="w-3.5 h-3.5 text-slate-500" />
              <span>Ghi chú phỏng vấn (Tùy chọn)</span>
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Nội dung cần chuẩn bị, câu hỏi kỹ thuật, tài liệu bàn giao..."
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500 placeholder-slate-400"
            />
          </div>

          {/* Mockup notice banner */}
          <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 flex items-center space-x-2 text-[11px] text-emerald-800">
            <Send className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              <strong>Gửi thông báo mockup:</strong> Sau khi bấm Lưu, email xác nhận lịch phỏng vấn và link meeting sẽ tự động gửi đến <strong>{candidate.email}</strong>.
            </span>
          </div>

          {/* Footer Modal Action Buttons */}
          <div className="pt-2 flex items-center justify-end space-x-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg transition-colors cursor-pointer"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-700 hover:to-blue-700 text-white font-bold rounded-lg shadow-sm flex items-center space-x-1.5 transition-all cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isSubmitting ? 'Đang lưu...' : 'Lưu lịch & Gửi thông báo'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

