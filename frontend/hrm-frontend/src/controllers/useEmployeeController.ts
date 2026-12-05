import { useState, useEffect, useMemo, useCallback } from 'react';
import { DEPARTMENTS } from '../constants';
import { Employee, EmployeeFilterCriteria } from '../types/employee.types';
import { EmployeeModel } from '../models/employee.model';
import { DepartmentTaskModel } from '../models/departmentTask.model';

const initialFilters: EmployeeFilterCriteria = {
  searchTerm: '',
  department: '',
  position: '',
  status: '',
  onlyDepartmentHeads: false,
  gender: '',
  skill: '',
  experienceYears: '',
  workSchedule: '',
  birthDateFrom: '',
  birthDateTo: '',
  hireDateFrom: '',
  hireDateTo: '',
};

export function useEmployeeController() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [validHeadEmployeeIds, setValidHeadEmployeeIds] = useState<Set<number>>(() => new Set());
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Bộ lọc
  const [filters, setFilters] = useState<EmployeeFilterCriteria>(initialFilters);
  const [isAdvancedOpen, setIsAdvancedOpen] = useState<boolean>(false);

  // Trạng thái AI Scanning CCCD
  const [isAiScanning, setIsAiScanning] = useState<boolean>(false);
  const [aiProgress, setAiProgress] = useState<number>(0);
  const [aiMessage, setAiMessage] = useState<string>('');

  // Trạng thái popup gợi ý tự động (như trong Ảnh 4: Giờ làm việc / Gợi ý profile)
  const [isSuggestionOpen, setIsSuggestionOpen] = useState<boolean>(false);

  // Trạng thái Modal Thêm/Sửa & Modal Xem chi tiết
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [isDetailOpen, setIsDetailOpen] = useState<boolean>(false);
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');

  // Mở modal thêm nhân sự thủ công
  const openCreateModal = () => {
    setSelectedEmployee(null);
    setModalMode('create');
    setIsModalOpen(true);
  };

  // Mở modal chỉnh sửa thông tin nhân sự
  const openEditModal = (emp: Employee) => {
    setSelectedEmployee(emp);
    setModalMode('edit');
    setIsModalOpen(true);
  };

  // Mở modal xem hồ sơ chi tiết nhân sự
  const openDetailModal = (emp: Employee) => {
    setSelectedEmployee(emp);
    setIsDetailOpen(true);
  };

  // Đóng modal thêm/sửa
  const closeModal = () => {
    setIsModalOpen(false);
    setSelectedEmployee(null);
  };

  // Đóng modal chi tiết
  const closeDetailModal = () => {
    setIsDetailOpen(false);
    setSelectedEmployee(null);
  };

  // Lưu thông tin nhân sự (Thêm mới hoặc Cập nhật)
  const handleSaveEmployee = async (data: Partial<Employee>) => {
    try {
      if (modalMode === 'create') {
        const created = await EmployeeModel.createEmployee(data);
        setEmployees((prev) => [created, ...prev]);
      } else if (modalMode === 'edit' && selectedEmployee) {
        const updated = await EmployeeModel.updateEmployee(selectedEmployee.id, data);
        if (updated) {
          setEmployees((prev) => prev.map((e) => (e.id === selectedEmployee.id ? updated : e)));
        }
      }
      await fetchEmployees();
    } catch (err) {
      console.error('Error saving employee:', err);
      throw err;
    }
  };

  // Tải danh sách nhân sự & danh sách trưởng phòng hợp lệ từ GET /api/department-heads
  const fetchEmployees = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [data, heads] = await Promise.all([
        EmployeeModel.getEmployees(),
        DepartmentTaskModel.listDepartmentHeads().catch(() => []),
      ]);
      setEmployees(data);
      const nextHeads = new Set<number>();
      heads.forEach((h) => {
        if (h.is_valid && h.employee_id !== null) {
          nextHeads.add(Number(h.employee_id));
        }
      });
      setValidHeadEmployeeIds(nextHeads);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách nhân sự');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEmployees();

    const handleSync = () => {
      fetchEmployees();
    };
    window.addEventListener('storage', handleSync);
    window.addEventListener('focus', handleSync);
    return () => {
      window.removeEventListener('storage', handleSync);
      window.removeEventListener('focus', handleSync);
    };
  }, [fetchEmployees]);

  // Xử lý thay đổi trường lọc
  const handleFilterChange = (field: keyof EmployeeFilterCriteria, value: string | boolean) => {
    setFilters((prev) => ({
      ...prev,
      [field]: value
    }));
  };

  // Đặt lại bộ lọc về mặc định
  const handleResetFilters = () => {
    setFilters(initialFilters);
  };

  // Bật/tắt bộ lọc nâng cao
  const toggleAdvancedFilter = () => {
    setIsAdvancedOpen((prev) => !prev);
  };

  // Xóa nhân sự
  const handleDeleteEmployee = async (id: number | string) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa nhân viên này khỏi hệ thống?')) return;
    try {
      await EmployeeModel.deleteEmployee(id);
      setEmployees((prev) => prev.filter((emp) => emp.id !== id));
    } catch {
      alert('Đã xảy ra lỗi khi xóa nhân viên!');
    }
  };

  // Kích hoạt tính năng AI: Quét CCCD thông minh
  const handleScanCCCD = async (file?: File) => {
    setIsAiScanning(true);
    setAiProgress(15);
    setAiMessage('AI đang phát hiện & căn chỉnh góc chụp CCCD...');

    const interval = setInterval(() => {
      setAiProgress((prev) => {
        if (prev < 80) return prev + 20;
        return prev;
      });
    }, 400);

    try {
      setTimeout(() => setAiMessage('Đang trích xuất OCR & nhận diện thực thể nhân sự...'), 1000);
      const fakeFile = file || new File([''], 'cccd_sample.jpg');
      const extractedData = await EmployeeModel.scanCCCDWithAI(fakeFile);

      clearInterval(interval);
      setAiProgress(100);
      setAiMessage('Phân tích hoàn tất! Đang tạo hồ sơ...');

      const newEmp = await EmployeeModel.createEmployee({
        ...extractedData,
        department: 'Developer',
        position: 'Nhân Viên Mới (AI Trích xuất)',
        status: 'Thử việc'
      });

      setEmployees((prev) => [newEmp, ...prev]);

      setTimeout(() => {
        setIsAiScanning(false);
        setAiProgress(0);
        setAiMessage('');
        alert(`Đã trích xuất thành công hồ sơ từ CCCD: ${newEmp.fullName}!`);
      }, 600);
    } catch {
      clearInterval(interval);
      setIsAiScanning(false);
      alert('Không thể nhận diện hình ảnh CCCD, vui lòng thử lại!');
    }
  };

  // Xử lý Nhập từ Excel (mô phỏng)
  const handleImportExcel = () => {
    alert('Tính năng nhập file Excel đã sẵn sàng. Vui lòng chọn file mẫu .xlsx!');
  };

  // Lọc dữ liệu danh sách bằng useMemo để tối ưu hiệu năng
  const filteredEmployees = useMemo(() => {
    return employees.filter((emp) => {
      // 1. Tìm kiếm tổng hợp (Tên, mã NV, email cá nhân, số ĐT)
      if (filters.searchTerm) {
        const term = filters.searchTerm.toLowerCase().trim();
        const matchName = emp.fullName.toLowerCase().includes(term);
        const matchCode = emp.employeeCode.toLowerCase().includes(term);
        const matchEmail = emp.personalEmail.toLowerCase().includes(term);
        const matchPhone = emp.phone ? emp.phone.includes(term) : false;
        if (!matchName && !matchCode && !matchEmail && !matchPhone) return false;
      }

      // 2. Lọc phòng ban
      if (filters.department && filters.department !== 'Tất cả') {
        if (!emp.department.toLowerCase().includes(filters.department.toLowerCase())) return false;
      }

      // 3. Lọc vị trí
      if (filters.position) {
        if (!emp.position.toLowerCase().includes(filters.position.toLowerCase())) return false;
      }

      // 4. Lọc trạng thái
      if (filters.status && filters.status !== 'Tất cả') {
        if (emp.status !== filters.status) return false;
      }

      // 4b. Lọc chỉ trưởng phòng hợp lệ
      if (filters.onlyDepartmentHeads) {
        if (!validHeadEmployeeIds.has(Number(emp.id))) return false;
      }

      // 5. Nâng cao: Giới tính
      if (filters.gender && filters.gender !== 'Tất cả') {
        if (emp.gender !== filters.gender) return false;
      }

      // 6. Nâng cao: Kỹ năng
      if (filters.skill) {
        const skillQuery = filters.skill.toLowerCase().trim();
        const hasSkill = emp.skills.some((s) => s.toLowerCase().includes(skillQuery));
        if (!hasSkill) return false;
      }

      // 7. Nâng cao: Kinh nghiệm
      if (filters.experienceYears) {
        const reqExp = parseInt(filters.experienceYears, 10);
        if (!isNaN(reqExp) && emp.experienceYears < reqExp) return false;
      }

      // 8. Nâng cao: Giờ làm việc
      if (filters.workSchedule) {
        const schedQuery = filters.workSchedule.toLowerCase();
        if (!emp.workSchedule || !emp.workSchedule.toLowerCase().includes(schedQuery)) return false;
      }

      // 9. Nâng cao: Ngày tuyển từ / đến
      if (filters.hireDateFrom && emp.hireDate < filters.hireDateFrom) return false;
      if (filters.hireDateTo && emp.hireDate > filters.hireDateTo) return false;

      // 10. Nâng cao: Ngày sinh từ / đến
      if (filters.birthDateFrom && emp.birthDate < filters.birthDateFrom) return false;
      if (filters.birthDateTo && emp.birthDate > filters.birthDateTo) return false;

      return true;
    });
  }, [employees, filters, validHeadEmployeeIds]);

  // Danh sách các phòng ban duy nhất để hiển thị dropdown
  const departmentOptions = useMemo(() => {
    return ['Tất cả', ...DEPARTMENTS];
  }, []);

  return {
    employees: filteredEmployees,
    validHeadEmployeeIds,
    rawCount: employees.length,
    loading,
    error,
    filters,
    isAdvancedOpen,
    departmentOptions,
    isAiScanning,
    aiProgress,
    aiMessage,
    isSuggestionOpen,
    setIsSuggestionOpen,
    handleFilterChange,
    handleResetFilters,
    toggleAdvancedFilter,
    handleDeleteEmployee,
    handleScanCCCD,
    handleImportExcel,
    refreshData: fetchEmployees,
    // Modal states & handlers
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
  };
}

