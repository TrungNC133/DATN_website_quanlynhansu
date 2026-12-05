import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { useDepartmentController } from '../../controllers/useDepartmentController';
import { DepartmentHeadRecord, DepartmentTaskModel } from '../../models/departmentTask.model';
import { EmployeeModel } from '../../models/employee.model';
import { Employee } from '../../types/employee.types';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { DepartmentBanner } from '../components/department/DepartmentBanner';
import { DepartmentKpiCards } from '../components/department/DepartmentKpiCards';
import { DepartmentMemberChart } from '../components/department/DepartmentMemberChart';
import { DepartmentTable } from '../components/department/DepartmentTable';
import { DepartmentModal } from '../components/department/DepartmentModal';
import { Toast } from '../components/common/Toast';

interface DepartmentPageProps {
  onNavigate?: (tab: string) => void;
}

export const DepartmentPage: React.FC<DepartmentPageProps> = ({ onNavigate }) => {
  const {
    departments,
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
  } = useDepartmentController();

  const [headsByDept, setHeadsByDept] = useState<Record<string, DepartmentHeadRecord>>({});
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [busyDept, setBusyDept] = useState<string | null>(null);
  const [headError, setHeadError] = useState<string | null>(null);

  const loadHeadsAndEmployees = useCallback(async () => {
    try {
      const [heads, emps] = await Promise.all([
        DepartmentTaskModel.listDepartmentHeads(),
        EmployeeModel.getEmployees(),
      ]);
      const map: Record<string, DepartmentHeadRecord> = {};
      heads.forEach((h) => {
        map[h.department] = h;
      });
      setHeadsByDept(map);
      setEmployees(emps);
    } catch (err: any) {
      setHeadError(err?.message || 'Không tải được danh sách trưởng phòng ban.');
    }
  }, []);

  useEffect(() => {
    void loadHeadsAndEmployees();
  }, [loadHeadsAndEmployees]);

  const handleAssignHead = async (deptName: string, empId: number) => {
    setBusyDept(deptName);
    setHeadError(null);
    try {
      await DepartmentTaskModel.assignDepartmentHead(deptName, empId);
      setToast({ id: Date.now().toString(), message: `Đã cập nhật trưởng phòng ${deptName}`, type: 'success' });
      await loadHeadsAndEmployees();
    } catch (err: any) {
      setHeadError(err?.message || 'Không thể chỉ định trưởng phòng.');
    } finally {
      setBusyDept(null);
    }
  };

  const handleRemoveHead = async (deptName: string) => {
    setBusyDept(deptName);
    setHeadError(null);
    try {
      await DepartmentTaskModel.removeDepartmentHead(deptName);
      setToast({ id: Date.now().toString(), message: `Đã gỡ trưởng phòng ${deptName}`, type: 'success' });
      await loadHeadsAndEmployees();
    } catch (err: any) {
      setHeadError(err?.message || 'Không thể gỡ trưởng phòng.');
    } finally {
      setBusyDept(null);
    }
  };

  return (
    <div className="min-h-screen flex flex-col font-sans">
      {/* 1. Header trên cùng */}
      <Header />

      {/* 2. Khung Body: Sidebar + Main Content với nền tím Gradient chuẩn Ảnh 1 & 2 */}
      <div className="flex flex-1">
        <Sidebar activeTab="departments" onNavigate={onNavigate} />

        <main className="flex-1 bg-gradient-to-br from-[#4f46e5]/90 via-[#7c3aed]/85 to-[#a855f7]/80 p-6 space-y-6 max-w-[calc(100vw-15rem)] overflow-y-auto">
          {/* Banner tiêu đề */}
          <DepartmentBanner />

          {/* 3 Thẻ KPI Gradient + Nút Thêm phòng ban mới */}
          <DepartmentKpiCards kpi={kpi} onOpenAdd={handleOpenAdd} />

          {/* Biểu đồ số thành viên theo phòng ban (Tính toán 100% động từ Database) */}
          <DepartmentMemberChart departments={departments} />

          {headError && (
            <div className="rounded-xl bg-rose-50 border border-rose-300 text-rose-700 px-4 py-3 text-xs font-bold flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{headError}</span>
              </div>
              <button type="button" onClick={() => setHeadError(null)} className="cursor-pointer">✕</button>
            </div>
          )}

          {/* Bảng danh sách phòng ban */}
          <DepartmentTable
            departments={departments}
            headsByDept={headsByDept}
            employees={employees}
            busyDept={busyDept}
            onAssignHead={handleAssignHead}
            onRemoveHead={handleRemoveHead}
            onOpenEdit={handleOpenEdit}
            onDelete={handleDeleteDepartment}
          />
        </main>
      </div>

      {/* Modal Thêm mới hoặc Cập nhật phòng ban */}
      <DepartmentModal
        isOpen={isAddModalOpen || isEditModalOpen}
        isEditMode={isEditModalOpen}
        value={deptNameInput}
        onChange={setDeptNameInput}
        onClose={handleCloseModal}
        onSubmit={isEditModalOpen ? handleUpdateDepartment : handleCreateDepartment}
      />

      {/* Thông báo Toast xanh lá góc trên bên phải chuẩn thống nhất toàn dự án */}
      <Toast toast={toast} onClose={() => setToast(null)} />

    </div>
  );
};

