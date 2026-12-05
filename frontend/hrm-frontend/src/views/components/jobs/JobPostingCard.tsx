import React from 'react';
import { JobPosting } from '../../../types/job.types';
import { ExternalLink, Copy, Edit2, Trash2, Link as LinkIcon } from 'lucide-react';

interface JobPostingCardProps {
  job: JobPosting;
  onToggleStatus: (id: number) => void;
  onEdit: (job: JobPosting) => void;
  onDelete: (id: number) => void;
  onCopyLink: (job: JobPosting) => void;
  onOpenLanding: (job: JobPosting) => void;
}

export const JobPostingCard: React.FC<JobPostingCardProps> = ({
  job,
  onToggleStatus,
  onEdit,
  onDelete,
  onCopyLink,
  onOpenLanding,
}) => {
  const isActive = job.status === 'Active';

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-5 text-slate-800 flex flex-col justify-between shadow-sm hover:shadow-md hover:border-slate-300 transition-all duration-200">
      <div className="space-y-4">
        {/* Card Header: Tiêu đề + ID + Toggle Switch */}
        <div className="flex items-start justify-between">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
              {job.title}
            </h3>
            <span className="text-xs text-slate-400 font-mono">
              #{job.id}
            </span>
          </div>

          {/* Công tắc Toggle Switch chuyển trạng thái Active / Draft */}
          <button
            type="button"
            onClick={() => onToggleStatus(job.id)}
            title={isActive ? 'Bấm để tắt công khai' : 'Bấm để đăng công khai'}
            className={`w-12 h-6 flex items-center rounded-full p-1 transition-colors duration-300 focus:outline-none shadow-inner cursor-pointer ${
              isActive ? 'bg-[#0284c7]' : 'bg-slate-300'
            }`}
          >
            <div
              className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform duration-300 ${
                isActive ? 'translate-x-6' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Badges: Số ứng viên + Phụ trách HR */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-1 rounded-md text-[11px] font-bold tracking-wider text-sky-700 bg-sky-50 border border-sky-200 uppercase">
            {job.applicantCount} ỨNG VIÊN
          </span>
          <span className="px-2.5 py-1 rounded-md text-[11px] font-bold tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 uppercase">
            PHỤ TRÁCH - {job.hrInCharge}
          </span>
        </div>

        {/* Các thẻ Tag chi tiết (Phòng ban, Hình thức, Địa điểm, Mức lương, Chỉ tiêu) */}
        <div className="flex flex-wrap gap-1.5 text-xs font-medium">
          <span className="px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-700">
            {job.department}
          </span>
          <span className="px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-700">
            {job.employmentType}
          </span>
          {job.location && (
            <span className="px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-700">
              {job.location}
            </span>
          )}
          {job.salaryRange && (
            <span className="px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-700 font-semibold">
              {job.salaryRange}
            </span>
          )}
          <span className="px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-700">
            {job.headcount} chỉ tiêu
          </span>
        </div>

        {/* Khu vực trạng thái kích hoạt nhận hồ sơ */}
        {isActive ? (
          <div className="space-y-2 pt-1">
            <div className="flex items-center space-x-1.5 text-xs text-emerald-600 font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Đang kích hoạt nhận hồ sơ</span>
            </div>

            {/* Hộp hành động Link nộp CV đã sẵn sàng */}
            <div className="flex items-center justify-between gap-2 p-1.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <div className="flex items-center space-x-1.5 text-xs text-slate-700 pl-1.5 truncate">
                <LinkIcon className="w-3.5 h-3.5 text-sky-600 font-bold shrink-0" />
                <span className="truncate font-medium">Link nộp CV đã sẵn sàng</span>
                <button
                  type="button"
                  onClick={() => onCopyLink(job)}
                  title="Sao chép link nộp CV"
                  className="p-1 text-slate-500 hover:text-slate-800 transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Nút màu cam: Mở trang nộp hồ sơ sang tab mới */}
              <button
                type="button"
                onClick={() => onOpenLanding(job)}
                title="Mở trang nộp hồ sơ ở tab mới (Dành cho ứng viên bên ngoài)"
                className="bg-[#f59e0b] hover:bg-[#d97706] text-white font-bold text-xs px-3 py-1.5 rounded-lg flex items-center space-x-1 whitespace-nowrap shadow-sm transition-all active:scale-95 cursor-pointer"
              >
                <span>Mở trang nộp hồ sơ</span>
                <ExternalLink className="w-3 h-3 stroke-[2.5]" />
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2 pt-1">
            <div className="flex items-center space-x-1.5 text-xs text-slate-400 font-medium">
              <span className="w-2 h-2 rounded-full bg-slate-400" />
              <span>Đang ẩn khỏi cổng tuyển dụng</span>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">
              Bật công tắc trên để kích hoạt trang nộp CV cho tin này
            </div>
          </div>
        )}
      </div>

      {/* Card Footer: Hạn chót + Nút Sửa, Xóa */}
      <div className="flex items-center justify-between pt-4 mt-4 border-t border-slate-100 text-xs">
        <span className="text-slate-500 font-medium tracking-wide">
          HẠN {job.deadline}
        </span>

        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={() => onEdit(job)}
            className="px-3 py-1 rounded-lg border border-sky-300 text-sky-600 hover:bg-sky-50 text-xs font-semibold transition-colors flex items-center gap-1"
          >
            <Edit2 className="w-3 h-3" />
            <span>Sửa</span>
          </button>
          <button
            type="button"
            onClick={() => onDelete(job.id)}
            className="px-3 py-1 rounded-lg border border-rose-300 text-rose-600 hover:bg-rose-50 text-xs font-semibold transition-colors flex items-center gap-1"
          >
            <Trash2 className="w-3 h-3" />
            <span>Xóa</span>
          </button>
        </div>
      </div>
    </div>
  );
};