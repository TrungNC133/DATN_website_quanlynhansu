import React from 'react';
import { useJobPostingController } from '../../controllers/useJobPostingController';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { JobPostingCard } from '../components/jobs/JobPostingCard';
import { JobPostingModal } from '../components/jobs/JobPostingModal';
import { Toast } from '../components/common/Toast';
import { Plus, Info, RefreshCw, Briefcase } from 'lucide-react';

interface JobPostingListPageProps {
  onNavigate?: (tab: string) => void;
}

export const JobPostingListPage: React.FC<JobPostingListPageProps> = ({ onNavigate }) => {
  const {
    jobs,
    loading,
    toast,
    stats,
    isModalOpen,
    editingJob,
    formData,
    formError,
    setToast,
    setFormData,
    setFormError,
    handleToggleStatus,
    handleOpenCreate,
    handleOpenEdit,
    handleCloseModal,
    handleSaveJob,
    handleDeleteJob,
    handleCopyLink,
    handleOpenLandingPage,
  } = useJobPostingController();

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col font-sans text-slate-800">
      {/* 1. Header trên cùng */}
      <Header />

      {/* 2. Khung Body: Sidebar + Main Content theo phong cách đồng bộ của toàn bộ hệ thống */}
      <div className="flex flex-1">
        <Sidebar activeTab="jobs" onNavigate={onNavigate} />

        <main className="flex-1 p-6 space-y-5 max-w-[calc(100vw-15rem)] overflow-y-auto">
          {/* Breadcrumbs & Title & Button Tạo mới */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs text-slate-500 font-medium">
                Tuyển dụng AI &gt; Tin tuyển dụng
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center space-x-2">
                <Briefcase className="w-6 h-6 text-[#0284c7]" />
                <span>Tin Tuyển Dụng</span>
              </h1>
            </div>

            {/* Nút tạo mới */}
            <div className="flex items-center space-x-3">
              <button
                type="button"
                onClick={handleOpenCreate}
                className="bg-[#f59e0b] hover:bg-[#d97706] text-white font-bold text-xs sm:text-sm px-4 py-2.5 rounded-lg flex items-center space-x-1.5 shadow-sm active:scale-95 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[3]" />
                <span>Tin tuyển dụng mới</span>
              </button>
            </div>
          </div>

          {/* Banner thông tin đồng bộ dải màu Gradient đặc trưng của hệ thống */}
          <div className="rounded-xl bg-gradient-to-r from-[#0284c7] via-[#0284c7] to-[#10b981] p-4 text-white shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-lg bg-white/20 backdrop-blur-xs flex items-center justify-center shrink-0">
                <Info className="w-5 h-5 text-white" />
              </div>
              <div>
                <h3 className="font-bold text-sm tracking-wide">
                  Bật công tắc để đăng tin lên trang tuyển dụng công khai cho ứng viên nộp CV.
                </h3>
                <p className="text-xs text-sky-100 mt-0.5">
                  Tự động sinh landing page ứng tuyển thông minh theo từng phòng ban khi bật kích hoạt.
                </p>
              </div>
            </div>

            <div className="bg-white/20 backdrop-blur-xs text-white text-xs px-3.5 py-1.5 rounded-full font-bold border border-white/30 whitespace-nowrap self-start sm:self-auto">
              {stats.activeCount} tin đang mở • {stats.draftCount} tin chưa kích hoạt
            </div>
          </div>

          {/* Lưới các tin tuyển dụng (Grid 3 cột) */}
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center space-y-3 text-slate-400">
              <RefreshCw className="w-7 h-7 animate-spin text-[#0284c7]" />
              <span className="text-sm font-medium">Đang tải danh sách tin tuyển dụng...</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {jobs.map((job) => (
                <JobPostingCard
                  key={job.id}
                  job={job}
                  onToggleStatus={handleToggleStatus}
                  onEdit={handleOpenEdit}
                  onDelete={handleDeleteJob}
                  onCopyLink={handleCopyLink}
                  onOpenLanding={handleOpenLandingPage}
                />
              ))}
            </div>
          )}

          {jobs.length === 0 && !loading && (
            <div className="text-center py-16 border border-dashed border-slate-300 rounded-2xl bg-white shadow-sm">
              <p className="text-slate-500 text-sm">Chưa có tin tuyển dụng nào được tạo.</p>
              <button
                type="button"
                onClick={handleOpenCreate}
                className="mt-3 px-4 py-2 bg-[#0284c7] text-white font-semibold text-xs rounded-lg hover:bg-[#0369a1] transition-colors"
              >
                + Tạo tin đầu tiên
              </button>
            </div>
          )}
        </main>
      </div>

      {/* Modal tạo mới / sửa tin */}
      <JobPostingModal
        isOpen={isModalOpen}
        isEditMode={!!editingJob}
        formData={formData}
        formError={formError}
        onChange={(field, val) => {
          setFormError('');
          setFormData((prev) => ({ ...prev, [field]: val }));
        }}
        onClose={handleCloseModal}
        onSubmit={handleSaveJob}
      />

      {/* Thông báo Toast xanh lá chuẩn hệ thống */}
      <Toast toast={toast} onClose={() => setToast(null)} />

      {/* Trợ lý AI chat */}
    </div>
  );
};