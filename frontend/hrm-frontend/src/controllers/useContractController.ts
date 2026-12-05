import { useState, useEffect, useCallback, useMemo } from 'react';
import { Contract, ContractFilterCriteria, ContractStats } from '../types/contract.types';
import { ContractModel } from '../models/contract.model';

const initialFilters: ContractFilterCriteria = {
  searchTerm: '',
  department: 'Tất cả',
  status: 'Tất cả',
  contractType: 'Tất cả',
  termType: 'Tất cả'
};

export function useContractController() {
  const [rawContracts, setRawContracts] = useState<Contract[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [filters, setFilters] = useState<ContractFilterCriteria>(initialFilters);
  const [isSpaciousView, setIsSpaciousView] = useState<boolean>(false);

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [isViewModalOpen, setIsViewModalOpen] = useState<boolean>(false);
  const [selectedContract, setSelectedContract] = useState<Contract | null>(null);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');

  // Tải toàn bộ danh sách hợp đồng (hợp nhất từ MySQL & localStorage)
  const fetchContractsData = useCallback(async () => {
    setLoading(true);
    try {
      const all = await ContractModel.getAllContracts();
      setRawContracts(all);
    } catch (err) {
      console.error('Error fetching contracts:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchContractsData();

    const handleSync = () => {
      fetchContractsData();
    };
    window.addEventListener('storage', handleSync);
    window.addEventListener('focus', handleSync);
    return () => {
      window.removeEventListener('storage', handleSync);
      window.removeEventListener('focus', handleSync);
    };
  }, [fetchContractsData]);

  // Bộ lọc hợp đồng chuẩn xác 100% theo thời gian thực (Client-side useMemo)
  const filteredContracts = useMemo(() => {
    return rawContracts.filter((item) => {
      // 1. Tìm kiếm theo tên nhân viên, mã nhân viên, mã hợp đồng, loại hợp đồng, chức vụ
      if (filters.searchTerm?.trim()) {
        const s = filters.searchTerm.trim().toLowerCase();
        const matchName = (item.employeeName || '').toLowerCase().includes(s);
        const matchCode = (item.contractCode || '').toLowerCase().includes(s);
        const matchEmpCode = (item.employeeCode || '').toLowerCase().includes(s);
        const matchType = (item.contractType || '').toLowerCase().includes(s);
        const matchPos = (item.position || '').toLowerCase().includes(s);
        if (!matchName && !matchCode && !matchEmpCode && !matchType && !matchPos) {
          return false;
        }
      }

      // 2. Trạng thái (Nháp, Chờ phê duyệt, Có hiệu lực, Hết hạn, Đã chấm dứt, Đã hoàn thành, Gia hạn, Tạm hoãn)
      if (filters.status && filters.status !== 'Tất cả') {
        if (item.status !== filters.status) {
          return false;
        }
      }

      // 3. Loại hợp đồng (Thử việc, Chính thức, Thời vụ, Cộng tác viên, Học việc, Bán thời gian, Khoán việc, Thực tập)
      if (filters.contractType && filters.contractType !== 'Tất cả') {
        if (item.contractType !== filters.contractType) {
          return false;
        }
      }

      // 4. Thời hạn (Xác định thời hạn, Không xác định thời hạn)
      if (filters.termType && filters.termType !== 'Tất cả') {
        if (item.termType !== filters.termType) {
          return false;
        }
      }

      // 5. Phòng ban (Developer, Design, Marketing, HR...)
      if (filters.department && filters.department !== 'Tất cả') {
        const target = filters.department.toLowerCase().replace('phòng', '').trim();
        const itemDept = (item.departmentName || '').toLowerCase().replace('phòng', '').trim();
        if (itemDept !== target && !itemDept.includes(target) && !target.includes(itemDept)) {
          return false;
        }
      }

      return true;
    });
  }, [rawContracts, filters]);

  // Thống kê 4 thẻ Top Cards tự động tính theo toàn bộ dữ liệu hợp đồng
  const stats = useMemo<ContractStats>(() => {
    const total = rawContracts.length;
    const active = rawContracts.filter((c) => c.status === 'Có hiệu lực').length;
    const expired = rawContracts.filter((c) => c.status === 'Hết hạn').length;

    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const expiringSoon = rawContracts.filter((c) => {
      if (c.status !== 'Có hiệu lực' || !c.endDate) return false;
      const end = new Date(c.endDate);
      end.setHours(0, 0, 0, 0);
      return end.getTime() >= now.getTime() && end.getTime() <= thirtyDaysFromNow.getTime();
    }).length;

    return { total, active, pending: expiringSoon, expired };
  }, [rawContracts]);

  const handleFilterChange = (field: keyof ContractFilterCriteria, value: string) => {
    setFilters((prev) => ({ ...prev, [field]: value }));
  };

  const handleResetFilters = () => {
    setFilters(initialFilters);
  };

  const toggleSpaciousView = () => {
    setIsSpaciousView((prev) => !prev);
  };

  const openCreateModal = () => {
    setSelectedContract(null);
    setModalMode('create');
    setIsModalOpen(true);
  };

  const openEditModal = (contract: Contract) => {
    setSelectedContract(contract);
    setModalMode('edit');
    setIsModalOpen(true);
  };

  const openViewModal = (contract: Contract) => {
    setSelectedContract(contract);
    setIsViewModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setSelectedContract(null);
  };

  const closeViewModal = () => {
    setIsViewModalOpen(false);
    setSelectedContract(null);
  };

  const handleDeleteContract = async (id: number) => {
    if (window.confirm('Bạn có chắc chắn muốn xóa hợp đồng này không?')) {
      await ContractModel.deleteContract(id);
      await fetchContractsData();
    }
  };

  const handleSaveContract = async (data: Partial<Contract>) => {
    if (modalMode === 'create') {
      await ContractModel.createContract(data);
    } else if (selectedContract) {
      await ContractModel.updateContract(selectedContract.id, data);
    }
    closeModal();
    await fetchContractsData();
  };

  return {
    contracts: filteredContracts,
    rawContracts,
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
    handleSaveContract,
    refreshData: fetchContractsData
  };
}

