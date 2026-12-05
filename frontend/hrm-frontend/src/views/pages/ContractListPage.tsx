import React from 'react';
import { useContractController } from '../../controllers/useContractController';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { ContractBanner } from '../components/contracts/ContractBanner';
import { ContractStatsGrid } from '../components/contracts/ContractStatsGrid';
import { ContractFilterBar } from '../components/contracts/ContractFilterBar';
import { ContractTable } from '../components/contracts/ContractTable';
import { ContractModal } from '../components/contracts/ContractModal';
import { ContractDetailModal } from '../components/contracts/ContractDetailModal';

interface ContractListPageProps {
  onNavigate?: (tab: string) => void;
}

export const ContractListPage: React.FC<ContractListPageProps> = ({ onNavigate }) => {
  const {
    contracts,
    stats,
    loading,
    filters,
    isSpaciousView,
    isModalOpen,
    isViewModalOpen,
    selectedContract,
    modalMode,
    handleFilterChange,
    handleResetFilters,
    toggleSpaciousView,
    openCreateModal,
    openEditModal,
    openViewModal,
    closeModal,
    closeViewModal,
    handleDeleteContract,
    handleSaveContract
  } = useContractController();

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col font-sans">
      {/* 1. Header trên cùng */}
      <Header />

      {/* 2. Khung Body: Sidebar + Main Content */}
      <div className="flex flex-1">
        <Sidebar activeTab="contracts" onNavigate={onNavigate} />

        <main className="flex-1 p-6 space-y-6 overflow-x-hidden">
          {/* Banner Quản lý Hợp đồng */}
          <ContractBanner onAddClick={openCreateModal} />

          {/* Thống kê 4 thẻ màu sắc */}
          <ContractStatsGrid stats={stats} />

          {/* Thanh bộ lọc */}
          <ContractFilterBar
            filters={filters}
            onFilterChange={handleFilterChange}
            onReset={handleResetFilters}
          />

          {/* Bảng Danh sách hợp đồng */}
          <ContractTable
            contracts={contracts}
            isSpaciousView={isSpaciousView}
            onToggleSpacious={toggleSpaciousView}
            onView={openViewModal}
            onEdit={openEditModal}
            onDelete={handleDeleteContract}
          />
        </main>
      </div>

      {/* Modals */}
      <ContractModal
        isOpen={isModalOpen}
        mode={modalMode}
        contract={selectedContract}
        onClose={closeModal}
        onSave={handleSaveContract}
      />

      <ContractDetailModal
        isOpen={isViewModalOpen}
        contract={selectedContract}
        onClose={closeViewModal}
      />

    </div>
  );
};
