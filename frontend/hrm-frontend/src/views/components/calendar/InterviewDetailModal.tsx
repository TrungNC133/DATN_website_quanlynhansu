import React from 'react';
import { InterviewSchedule, InterviewStatus } from '../../../types/interview.types';
import {
  X,
  Calendar,
  Clock,
  Video,
  MapPin,
  User,
  Mail,
  Phone,
  Briefcase,
  Building,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Trash2,
  FileText
} from 'lucide-react';

interface InterviewDetailModalProps {
  isOpen: boolean;
  interview: InterviewSchedule | null;
  onClose: () => void;
  onUpdateStatus: (id: number | string, status: InterviewStatus) => void;
  onDelete: (id: number | string) => void;
}

export const InterviewDetailModal: React.FC<InterviewDetailModalProps> = ({
  isOpen,
  interview,
  onClose,
  onUpdateStatus,
  onDelete
}) => {
  if (!isOpen || !interview) return null;

  // Format ngày tiếng Việt
  const formatVietnameseDate = (dateStr: string) => {
    try {
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        const dayNames = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
        return `${dayNames[d.getDay()]}, ${parts[2]}/${parts[1]}/${parts[0]}`;
      }
      return dateStr;
    } catch {
      return dateStr;
    }
  };

  const getStatusBadge = (status: InterviewStatus) => {
    switch (status) {
      case 'Hoàn thành':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>Hoàn thành</span>
          </span>
        );
      case 'Đã hủy':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-300">
            <XCircle className="w-3.5 h-3.5 text-rose-600" />
            <span>Đã hủy</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-bold bg-sky-100 text-sky-800 border border-sky-300">
            <Clock className="w-3.5 h-3.5 text-sky-600" />
            <span>Đã lên lịch</span>
          </span>
        );
    }
  };

  const isOnline = interview.interviewType === 'Online';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header Modal */}
        <div className="bg-gradient-to-r from-[#111e38] to-[#1c305c] px-6 py-4 flex items-center justify-between text-white border-b border-slate-700">
          <div className="flex items-center space-x-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shadow-inner ${
              isOnline ? 'bg-sky-500/20 text-sky-300 border border-sky-400/30' : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
            }`}>
              {isOnline ? <Video className="w-5 h-5" /> : <MapPin className="w-5 h-5" />}
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="font-bold text-base text-white tracking-wide">Chi tiết lịch phỏng vấn</h3>
                {getStatusBadge(interview.status)}
              </div>
              <p className="text-slate-300 text-xs">Mã sự kiện: #{interview.id}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/25 text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-4 text-xs text-slate-700">
          {/* Card Thông tin ứng viên */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              ỨNG VIÊN ĐƯỢC PHỎNG VẤN
            </div>
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-bold text-sm text-slate-900">{interview.candidateName}</h4>
                <div className="flex items-center space-x-2 text-slate-600 mt-0.5">
                  <div className="flex items-center space-x-1">
                    <Briefcase className="w-3.5 h-3.5 text-sky-600" />
                    <span className="font-semibold text-slate-800">{interview.appliedPosition}</span>
                  </div>
                  <span>•</span>
                  <div className="flex items-center space-x-1">
                    <Building className="w-3.5 h-3.5 text-slate-500" />
                    <span>{interview.department}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 grid grid-cols-2 gap-2 text-[11px] text-slate-600">
              <div className="flex items-center space-x-1.5 truncate">
                <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">{interview.candidateEmail}</span>
              </div>
              {interview.candidatePhone && (
                <div className="flex items-center space-x-1.5">
                  <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>{interview.candidatePhone}</span>
                </div>
              )}
            </div>
          </div>

          {/* Card Thời gian & Địa điểm */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-xs">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              THÔNG TIN BUỔI PHỎNG VẤN
            </div>

            {/* Ngày và Giờ */}
            <div className="grid grid-cols-2 gap-3">
              <div className="flex items-start space-x-2.5 p-2.5 rounded-lg bg-sky-50/60 border border-sky-100">
                <Calendar className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                <div>
                  <div className="text-[10px] text-slate-500 font-medium">Ngày phỏng vấn</div>
                  <div className="font-bold text-sky-950 text-xs mt-0.5">
                    {formatVietnameseDate(interview.interviewDate)}
                  </div>
                </div>
              </div>

              <div className="flex items-start space-x-2.5 p-2.5 rounded-lg bg-sky-50/60 border border-sky-100">
                <Clock className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                <div>
                  <div className="text-[10px] text-slate-500 font-medium">Khung giờ</div>
                  <div className="font-bold text-sky-950 text-xs mt-0.5">
                    {interview.startTime} – {interview.endTime}
                  </div>
                </div>
              </div>
            </div>

            {/* Hình thức & Địa điểm / Link */}
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Hình thức:</span>
                <span className={`font-bold px-2 py-0.5 rounded text-[11px] ${
                  isOnline ? 'bg-sky-100 text-sky-800' : 'bg-emerald-100 text-emerald-800'
                }`}>
                  {interview.interviewType}
                </span>
              </div>

              <div>
                <span className="text-slate-500 font-medium block mb-1">
                  {isOnline ? 'Link Meeting trực tuyến:' : 'Địa điểm phòng họp:'}
                </span>
                {isOnline ? (
                  <div className="flex items-center justify-between bg-white p-2 rounded-md border border-slate-300">
                    <span className="text-sky-700 font-medium truncate max-w-[280px]">
                      {interview.meetingLinkOrRoom}
                    </span>
                    <a
                      href={interview.meetingLinkOrRoom}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 bg-sky-600 hover:bg-sky-700 text-white rounded text-[10px] font-bold flex items-center space-x-1 shrink-0 cursor-pointer shadow-xs"
                    >
                      <span>Tham gia</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                ) : (
                  <div className="flex items-center space-x-2 bg-white p-2 rounded-md border border-slate-300 text-slate-800 font-medium">
                    <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{interview.meetingLinkOrRoom}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Người phỏng vấn */}
            <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="flex items-center space-x-2">
                <User className="w-4 h-4 text-slate-500" />
                <span className="text-slate-500">Người phỏng vấn / Phụ trách:</span>
              </div>
              <span className="font-bold text-slate-800">{interview.interviewer}</span>
            </div>

            {/* Ghi chú */}
            {interview.notes && (
              <div className="p-2.5 rounded-lg bg-amber-50/60 border border-amber-200/70 text-slate-700">
                <div className="flex items-center space-x-1.5 text-amber-800 font-semibold mb-1">
                  <FileText className="w-3.5 h-3.5" />
                  <span>Ghi chú:</span>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-600">{interview.notes}</p>
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Bạn có chắc muốn xóa lịch phỏng vấn này?')) {
                onDelete(interview.id);
                onClose();
              }
            }}
            className="px-3 py-1.5 border border-rose-300 text-rose-600 hover:bg-rose-50 rounded-lg text-xs font-semibold flex items-center space-x-1 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Xóa lịch</span>
          </button>

          <div className="flex items-center space-x-2">
            {interview.status !== 'Hoàn thành' && (
              <button
                type="button"
                onClick={() => {
                  onUpdateStatus(interview.id, 'Hoàn thành');
                  onClose();
                }}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center space-x-1 shadow-xs transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Đánh dấu hoàn thành</span>
              </button>
            )}

            {interview.status === 'Đã lên lịch' && (
              <button
                type="button"
                onClick={() => {
                  onUpdateStatus(interview.id, 'Đã hủy');
                  onClose();
                }}
                className="px-3 py-1.5 border border-amber-300 text-amber-700 hover:bg-amber-50 rounded-lg text-xs font-semibold flex items-center space-x-1 transition-colors cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Hủy lịch</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

