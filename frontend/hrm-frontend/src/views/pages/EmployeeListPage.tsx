import React from 'react';
import { useEmployeeController } from '../../controllers/useEmployeeController';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { FilterBar } from '../components/FilterBar';
import { AdvancedFilter } from '../components/AdvancedFilter';
import { EmployeeTable } from '../components/EmployeeTable';
import { EmployeeModal } from '../components/EmployeeModal';
import { EmployeeDetailModal } from '../components/EmployeeDetailModal';

interface EmployeeListPageProps {
  onNavigate?: (tab: string) => void;
}

export const EmployeeListPage: React.FC<EmployeeListPageProps> = ({ onNavigate }) => {
  const {
    employees,
    validHeadEmployeeIds,
    loading,
    filters,
    isAdvancedOpen,
    departmentOptions,
    isSuggestionOpen,
    setIsSuggestionOpen,
    handleFilterChange,
    handleResetFilters,
    toggleAdvancedFilter,
    handleDeleteEmployee,
    handleImportExcel,
    isModalOpen,
    isDetailOpen,
    selectedEmployee,
    modalMode,
    openCreateModal,
    openEditModal,
    openDetailModal,
    closeModal,
    closeDetailModal,
    handleSaveEmployee,
  } = useEmployeeController();

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col font-sans">
      {/* 1. Header trên cùng */}
      <Header />

      {/* 2. Khung chứa Body: Sidebar + Main Content */}
      <div className="flex flex-1">
        {/* Sidebar điều hướng */}
        <Sidebar activeTab="employees" onNavigate={onNavigate} />

        {/* Khu vực nội dung chính */}
        <main className="flex-1 p-6 space-y-4 max-w-[calc(100vw-15rem)] overflow-hidden">
          {/* Tiêu đề trang */}
          <h1 className="text-xl font-bold text-gray-900 tracking-tight">
            Danh sách nhân sự
          </h1>

          {/* Thanh công cụ lọc & thao tác nhanh */}
          <FilterBar
            filters={filters}
            departmentOptions={departmentOptions}
            isAdvancedOpen={isAdvancedOpen}
            onFilterChange={handleFilterChange}
            onResetFilters={handleResetFilters}
            onToggleAdvanced={toggleAdvancedFilter}
            onOpenAdd={openCreateModal}
          />

          {/* Bảng bộ lọc nâng cao */}
          <AdvancedFilter
            isOpen={isAdvancedOpen}
            filters={filters}
            isSuggestionOpen={isSuggestionOpen}
            setIsSuggestionOpen={setIsSuggestionOpen}
            onFilterChange={handleFilterChange}
            onImportExcel={handleImportExcel}
          />

          {/* Bảng dữ liệu nhân sự */}
          <EmployeeTable
            employees={employees}
            validHeadEmployeeIds={validHeadEmployeeIds}
            loading={loading}
            onDelete={handleDeleteEmployee}
            onViewDetail={openDetailModal}
            onEdit={openEditModal}
          />
        </main>
      </div>

      {/* 3. Modal Thêm / Sửa nhân sự thủ công */}
      <EmployeeModal
        isOpen={isModalOpen}
        mode={modalMode}
        employee={selectedEmployee}
        onClose={closeModal}
        onSave={handleSaveEmployee}
      />

      {/* 4. Modal Xem chi tiết hồ sơ nhân sự */}
      <EmployeeDetailModal
        isOpen={isDetailOpen}
        employee={selectedEmployee}
        onClose={closeDetailModal}
        onEdit={openEditModal}
      />

      {/* 5. Nút chat AI Floating ở góc phải dưới */}
    </div>
  );
};
