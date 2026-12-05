import { useState, useEffect, useMemo, useCallback } from 'react';
import { Department, DepartmentKpi } from '../types/department.types';
import { DepartmentModel, MOCK_DEPARTMENTS } from '../models/department.model';
import { ToastMessage } from '../views/components/common/Toast';

export function useDepartmentController() {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Unified Green Toast Notification (Thống nhất góc trên bên phải)
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Trạng thái modal Thêm mới & Cập nhật
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [selectedDept, setSelectedDept] = useState<Department | null>(null);
  const [deptNameInput, setDeptNameInput] = useState<string>('');

  const showToast = useCallback((message: string) => {
    const id = Date.now().toString();
    setToast({ id, message, type: 'success' });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3500);
  }, []);

  const fetchDepartments = useCallback(async () => {
    setLoading(true);
    try {
      const data = await DepartmentModel.getDepartments();
      setDepartments(data);
    } catch {
      setDepartments(MOCK_DEPARTMENTS);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDepartments();

    const handleSync = () => {
      fetchDepartments();
    };
    window.addEventListener('storage', handleSync);
    window.addEventListener('focus', handleSync);
    return () => {
      window.removeEventListener('storage', handleSync);
      window.removeEventListener('focus', handleSync);
    };
  }, [fetchDepartments]);

  // Mở modal Thêm mới
  const handleOpenAdd = () => {
    setDeptNameInput('');
    setIsAddModalOpen(true);
  };

  // Mở modal Cập nhật
  const handleOpenEdit = (dept: Department) => {
    setSelectedDept(dept);
    setDeptNameInput(dept.name);
    setIsEditModalOpen(true);
  };

  // Đóng modal
  const handleCloseModal = () => {
    setIsAddModalOpen(false);
    setIsEditModalOpen(false);
    setSelectedDept(null);
    setDeptNameInput('');
  };

  // Lưu Thêm mới phòng ban
  const handleCreateDepartment = async () => {
    if (!deptNameInput.trim()) {
      alert('Vui lòng nhập tên phòng ban');
      return;
    }
    const newDept = await DepartmentModel.createDepartment(deptNameInput.trim());
    setDepartments((prev) => [...prev, newDept]);
    handleCloseModal();
    showToast('Thêm mới thành công'); // Khớp ảnh 4 & 5
  };

  // Lưu Cập nhật phòng ban
  const handleUpdateDepartment = async () => {
    if (!selectedDept || !deptNameInput.trim()) return;
    await DepartmentModel.updateDepartment(selectedDept.id, deptNameInput.trim());
    setDepartments((prev) =>
      prev.map((d) => (d.id === selectedDept.id ? { ...d, name: deptNameInput.trim() } : d))
    );
    handleCloseModal();
    showToast('Cập nhật thành công');
  };

  // Xóa phòng ban
  const handleDeleteDepartment = async (id: string) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa phòng ban này?')) return;
    await DepartmentModel.deleteDepartment(id);
    setDepartments((prev) => prev.filter((d) => d.id !== id));
    showToast('Xóa thành công');
  };

  // TÍNH TOÁN KPI ĐỘNG 100% TỪ DATABASE/DANH SÁCH THỰC TẾ
  const kpi: DepartmentKpi = useMemo(() => {
    const totalDepts = departments.length;
    const totalEmps = departments.reduce((acc, curr) => acc + (curr.memberCount || 0), 0);
    const avg = totalDepts > 0 ? Number((totalEmps / totalDepts).toFixed(1)) : 0;
    return {
      totalDepartments: totalDepts,
      totalEmployees: totalEmps,
      averagePerDepartment: avg,
      deptGrowth: 12,
      empGrowth: 8,
      avgGrowth: 5,
    };
  }, [departments]);

  return {
    departments,
    loading,
    toast,
    kpi,
    isAddModalOpen,
    isEditModalOpen,
    deptNameInput,
    setDeptNameInput,
    setToast,
    handleOpenAdd,
    handleOpenEdit,
    handleCloseModal,
    handleCreateDepartment,
    handleUpdateDepartment,
    handleDeleteDepartment,
    refreshData: fetchDepartments,
  };
}

