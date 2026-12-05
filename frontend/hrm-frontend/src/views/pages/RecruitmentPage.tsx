import React from 'react';
import { useRecruitmentController } from '../../controllers/useRecruitmentController';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { RecruitmentBanner } from '../components/recruitment/RecruitmentBanner';
import { DepartmentRecruitmentTabs } from '../components/recruitment/DepartmentRecruitmentTabs';
import { RecruitmentFilterBar } from '../components/recruitment/RecruitmentFilterBar';
import { CandidateTable } from '../components/recruitment/CandidateTable';
import { RecruitmentCharts } from '../components/recruitment/RecruitmentCharts';
import { CandidateDetailModal } from '../components/recruitment/CandidateDetailModal';
import { CandidateEditModal } from '../components/recruitment/CandidateEditModal';
import { ScheduleInterviewModal } from '../components/recruitment/ScheduleInterviewModal';
import { HireConfirmModal } from '../components/recruitment/HireConfirmModal';
import { Toast } from '../components/common/Toast';

interface RecruitmentPageProps {
  onNavigate?: (tab: string) => void;
}

export const RecruitmentPage: React.FC<RecruitmentPageProps> = ({ onNavigate }) => {
  const {
    candidates,
    totalCount,
    filters,
    selectedDepartment,
    setSelectedDepartment,
    departmentTabs,
    departmentCounts,
    currentPage,
    rowsPerPage,
    isAiEvaluating,
    aiProgress,
    aiBatchStats,
    isAiSorted,
    toggleAiSort,
    statusStats,
    skillStats,
    toast,
    setToast,
    selectedCandidate,
    isDetailOpen,
    isEditOpen,
    isScheduleOpen,
    candidateForSchedule,
    isRescoring,
    rescoringCandidateId,
    handleOpenDetail,
    handleCloseDetail,
    handleOpenEdit,
    handleCloseEdit,
    handleOpenSchedule,
    handleCloseSchedule,
    handleSaveSchedule,
    handleRescore,
    handleSaveEdit,
    setCurrentPage,
    handleFilterChange,
    toggleShowRejected,
    toggleShowHired,
    handleUpdateStatus,
    candidateToHire,
    isHiring,
    hireError,
    hireResult,
    handleConfirmHire,
    handleCloseHireModal,
    handleDeleteCandidate,
    handleRunAiEvaluation,
    handleStopAiEvaluation,
  } = useRecruitmentController();

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col font-sans">
      {/* 1. Header trên cùng */}
      <Header />

      {/* 2. Khung Body: Sidebar + Main Content */}
      <div className="flex flex-1">
        <Sidebar activeTab="recruitment" onNavigate={onNavigate} />

        <main className="flex-1 p-6 space-y-4 max-w-[calc(100vw-15rem)] overflow-hidden">
          {/* Banner Tuyển chọn & Sàng lọc ứng viên */}
          <RecruitmentBanner />

          {/* Phân loại theo từng phòng ban tuyển dụng */}
          <DepartmentRecruitmentTabs
            selectedDepartment={selectedDepartment}
            tabs={departmentTabs}
            departmentCounts={departmentCounts}
            onSelectDepartment={setSelectedDepartment}
          />

          {/* Dải công cụ lọc & Đánh giá AI */}
          <RecruitmentFilterBar
            filters={filters}
            isAiEvaluating={isAiEvaluating}
            aiProgress={aiProgress}
            aiBatchStats={aiBatchStats}
            isAiSorted={isAiSorted}
            onFilterChange={handleFilterChange}
            onToggleShowRejected={toggleShowRejected}
            onToggleShowHired={toggleShowHired}
            onRunAiEvaluation={handleRunAiEvaluation}
            onStopAiEvaluation={handleStopAiEvaluation}
            onToggleAiSort={toggleAiSort}
          />

          {/* Bảng danh sách ứng viên (kèm ô lọc con, phân trang, Điểm AI & Trạng thái phân tích) */}
          <CandidateTable
            candidates={candidates}
            totalCount={totalCount}
            filters={filters}
            currentPage={currentPage}
            rowsPerPage={rowsPerPage}
            isAiSorted={isAiSorted}
            rescoringCandidateId={rescoringCandidateId}
            onPageChange={setCurrentPage}
            onFilterChange={handleFilterChange}
            onUpdateStatus={handleUpdateStatus}
            onDeleteCandidate={handleDeleteCandidate}
            onOpenDetail={handleOpenDetail}
            onOpenEdit={handleOpenEdit}
            onOpenSchedule={handleOpenSchedule}
            onRescore={handleRescore}
          />

          {/* 2 Biểu đồ thống kê tự động tính theo dữ liệu Database thực tế */}
          <RecruitmentCharts
            statusStats={statusStats}
            skillStats={skillStats}
          />
        </main>
      </div>

      {/* Modal Chi tiết ứng viên & Thống kê kết quả đánh giá AI */}
      <CandidateDetailModal
        isOpen={isDetailOpen}
        candidate={selectedCandidate}
        isRescoring={isRescoring}
        onClose={handleCloseDetail}
        onRescore={handleRescore}
        onOpenEdit={(cand) => {
          handleCloseDetail();
          handleOpenEdit(cand);
        }}
        onApprove={(id) => {
          handleUpdateStatus(id, 'Đã tuyển dụng');
          handleCloseDetail();
        }}
      />

      {/* Modal Chỉnh sửa thông tin ứng viên thủ công */}
      <CandidateEditModal
        isOpen={isEditOpen}
        candidate={selectedCandidate}
        onClose={handleCloseEdit}
        onSave={handleSaveEdit}
      />

      {/* Modal Lên lịch phỏng vấn (Prompt Bước 3) */}
      <ScheduleInterviewModal
        isOpen={isScheduleOpen}
        candidate={candidateForSchedule}
        onClose={handleCloseSchedule}
        onSave={handleSaveSchedule}
      />

      {/* Modal Xác nhận Duyệt / Tuyển dụng & hiển thị mật khẩu tạm 1 lần */}
      <HireConfirmModal
        isOpen={Boolean(candidateToHire)}
        candidate={candidateToHire}
        isSubmitting={isHiring}
        error={hireError}
        result={hireResult}
        onClose={handleCloseHireModal}
        onConfirm={handleConfirmHire}
      />

      {/* Thông báo Toast chuẩn xanh lá hệ thống */}
      <Toast toast={toast} onClose={() => setToast(null)} />

      {/* 3. Floating Chatbot */}
    </div>
  );
};
