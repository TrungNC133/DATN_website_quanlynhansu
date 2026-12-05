import { useState, useEffect, useMemo, useCallback } from 'react';
import { Role, UserAccount, UserFilterCriteria } from '../types/user.types';
import { UserModel, SEED_ROLES } from '../models/user.model';

const initialFilters: UserFilterCriteria = {
  searchTerm: '',
  department: 'Tất cả',
  roleId: 'Tất cả',
};

export function useUserController() {
  const [rawUsers, setRawUsers] = useState<UserAccount[]>([]);
  const [roles, setRoles] = useState<Role[]>(SEED_ROLES);
  const [loading, setLoading] = useState<boolean>(true);
  const [filters, setFilters] = useState<UserFilterCriteria>(initialFilters);
  const [isSpaciousView, setIsSpaciousView] = useState<boolean>(false);

  // Modal Thêm / Sửa Tài khoản
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [selectedUser, setSelectedUser] = useState<UserAccount | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [fetchedRoles, fetchedUsers] = await Promise.all([
        UserModel.getRoles(),
        UserModel.getUsers(),
      ]);
      setRoles(fetchedRoles);
      setRawUsers(fetchedUsers);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Lọc danh sách tài khoản theo thời gian thực
  const users = useMemo(() => {
    return rawUsers.filter((u) => {
      if (filters.searchTerm.trim()) {
        const q = filters.searchTerm.toLowerCase().trim();
        const matchName = (u.employee_name || '').toLowerCase().includes(q);
        const matchUser = (u.username || '').toLowerCase().includes(q);
        const matchDept = (u.department || '').toLowerCase().includes(q);
        if (!matchName && !matchUser && !matchDept) return false;
      }

      if (filters.department && filters.department !== 'Tất cả') {
        if ((u.department || '').toLowerCase() !== filters.department.toLowerCase()) {
          return false;
        }
      }

      if (filters.roleId && filters.roleId !== 'Tất cả') {
        if (String(u.role_id) !== String(filters.roleId)) {
          return false;
        }
      }

      return true;
    });
  }, [rawUsers, filters]);

  // Thống kê nhanh theo nhóm quyền (RBAC)
  const stats = useMemo(() => {
    return {
      total: rawUsers.length,
      adminCount: rawUsers.filter((u) => u.role_id === 1 || u.role_name === 'Admin').length,
      hrCount: rawUsers.filter((u) => u.role_id === 2 || u.role_name === 'HR').length,
      employeeCount: rawUsers.filter((u) => u.role_id === 3 || u.role_name === 'Employee').length,
    };
  }, [rawUsers]);

  const handleFilterChange = (field: keyof UserFilterCriteria, value: string) => {
    setFilters((prev) => ({ ...prev, [field]: value }));
  };

  const handleResetFilters = () => {
    setFilters(initialFilters);
  };

  const toggleSpaciousView = () => {
    setIsSpaciousView((prev) => !prev);
  };

  const openCreateModal = () => {
    setSelectedUser(null);
    setModalMode('create');
    setIsModalOpen(true);
  };

  const openEditModal = (user: UserAccount) => {
    setSelectedUser(user);
    setModalMode('edit');
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setSelectedUser(null);
  };

  const handleSaveUser = async (formData: {
    employee_name: string;
    department: string;
    username: string;
    password?: string;
    role_id: number;
  }) => {
    if (modalMode === 'create') {
      await UserModel.createUser(formData);
    } else if (modalMode === 'edit' && selectedUser) {
      await UserModel.updateUser(selectedUser.id, formData);
    }
    const refreshed = UserModel.getLocalUsers();
    setRawUsers(refreshed);
    closeModal();
  };

  const handleDeleteUser = async (id: number) => {
    const target = rawUsers.find((u) => u.id === id);
    if (
      !window.confirm(
        `Bạn có chắc chắn muốn xóa tài khoản "${target?.username || id}" (${target?.employee_name || ''})?`
      )
    ) {
      return;
    }
    await UserModel.deleteUser(id);
    setRawUsers(UserModel.getLocalUsers());
  };

  return {
    users,
    roles,
    stats,
    loading,
    filters,
    isSpaciousView,
    isModalOpen,
    modalMode,
    selectedUser,
    handleFilterChange,
    handleResetFilters,
    toggleSpaciousView,
    openCreateModal,
    openEditModal,
    closeModal,
    handleSaveUser,
    handleDeleteUser,
  };
}

