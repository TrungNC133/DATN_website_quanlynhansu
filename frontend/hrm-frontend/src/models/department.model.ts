import { apiClient as axios } from '../services/apiClient';
import { Department } from '../types/department.types';
import { EmployeeModel, MOCK_EMPLOYEES } from './employee.model';

const API_BASE_URL = (import.meta as any).env?.VITE_API_BASE_URL || 'http://localhost:8001/api';

// Danh sách 13 phòng ban chuẩn hệ thống
export const DEPARTMENTS_LIST = [
  { id: '689b6178a866f56b166ee345', name: 'Marketing', code: 'MKT' },
  { id: '689b617ca866f56b166ee346', name: 'Kế toán', code: 'KT' },
  { id: '689b619da866f56b166ee349', name: 'Developer', code: 'DEV' },
  { id: '689b61a2a866f56b166ee34a', name: 'Design', code: 'DSG' },
  { id: '68b328a6a476427c9ad17284', name: 'HR', code: 'HR' },
  { id: '68b328b2a476427c9ad17285', name: 'Quản Lý Bộ phận', code: 'QLBP' },
  { id: '68c29752ad87a3c469f701c8', name: 'CEO', code: 'CEO' },
  { id: '68e625887e8ecfdb596c6ecb', name: 'KOC/KOL', code: 'KOC' },
  { id: '68e625bd7e8ecfdb596c6ecc', name: 'Tổng Giám đốc', code: 'TGD' },
  { id: '690e1b8c8893db3b2786a6d8', name: 'Kỹ thuật', code: 'KT_TECH' },
  { id: '690e1b9d8893db3b2786a6d9', name: 'Kinh doanh', code: 'KD' },
  { id: '690e1b9d8893db3b2786a6da', name: 'Nhân sự', code: 'NS' },
  { id: '690e1b9d8893db3b2786a6db', name: 'Sale', code: 'SALE' },
];

export const DepartmentModel = {
  /**
   * Lấy danh sách phòng ban và tính toán số thành viên đồng bộ 100% với danh sách nhân sự thực tế
   */
  async getDepartments(): Promise<Department[]> {
    try {
      const res = await axios.get(`${API_BASE_URL}/departments`, { timeout: 3000 });
      if (res.data?.data && res.data.data.length > 0) {
        return res.data.data.map((d: any) => ({
          id: d.id,
          name: d.name,
          code: d.code || d.name?.slice(0, 4).toUpperCase(),
          memberCount: Number(d.memberCount ?? d.member_count ?? 0),
        }));
      }
      return this.computeLocalSync();
    } catch {
      return this.computeLocalSync();
    }
  },

  computeLocalSync(): Department[] {
    const employees = EmployeeModel.getLocalEmployees();
    return DEPARTMENTS_LIST.map((dept) => {
      const dName = dept.name.trim().toLowerCase().replace('phòng', '').trim();
      const count = employees.filter((e) => {
        const empDept = (e.department || '').trim().toLowerCase().replace('phòng', '').trim();
        return empDept === dName || empDept.includes(dName) || dName.includes(empDept);
      }).length;
      return {
        id: dept.id,
        name: dept.name,
        code: dept.code,
        memberCount: count,
      };
    });
  },

  async createDepartment(name: string): Promise<Department> {
    try {
      const res = await axios.post(`${API_BASE_URL}/departments`, { name });
      return res.data?.data;
    } catch {
      const hexId = Array.from({ length: 24 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
      const newDept: Department = { id: hexId, name, memberCount: 0 };
      DEPARTMENTS_LIST.push({ id: hexId, name, code: name.slice(0, 4).toUpperCase() });
      return newDept;
    }
  },

  async updateDepartment(id: string, name: string): Promise<boolean> {
    try {
      await axios.put(`${API_BASE_URL}/departments/${id}`, { name });
      const dept = DEPARTMENTS_LIST.find((d) => d.id === id);
      if (dept) dept.name = name;
      return true;
    } catch {
      const dept = DEPARTMENTS_LIST.find((d) => d.id === id);
      if (dept) dept.name = name;
      return true;
    }
  },

  async deleteDepartment(id: string): Promise<boolean> {
    try {
      await axios.delete(`${API_BASE_URL}/departments/${id}`);
      const idx = DEPARTMENTS_LIST.findIndex((d) => d.id === id);
      if (idx !== -1) DEPARTMENTS_LIST.splice(idx, 1);
      return true;
    } catch {
      const idx = DEPARTMENTS_LIST.findIndex((d) => d.id === id);
      if (idx !== -1) DEPARTMENTS_LIST.splice(idx, 1);
      return true;
    }
  }
};

export const MOCK_DEPARTMENTS: Department[] = DepartmentModel.computeLocalSync();
