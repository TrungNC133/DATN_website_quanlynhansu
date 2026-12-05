import { apiClient } from '../services/apiClient';
import { Role, UserAccount } from '../types/user.types';

const API_BASE_URL = (import.meta as any).env?.VITE_API_BASE_URL || 'http://localhost:8001/api';

// 3 Nhóm quyền chuẩn đồng bộ 100% với bảng roles trong schema.sql
export const SEED_ROLES: Role[] = [
  {
    id: 1,
    role_name: 'Admin',
    roleName: 'Admin',
    permissions: [
      'all',
      'manage_users',
      'manage_roles',
      'manage_employees',
      'manage_departments',
      'manage_contracts',
      'manage_attendance',
      'manage_recruitment',
      'view_analytics',
    ],
  },
  {
    id: 2,
    role_name: 'HR',
    roleName: 'HR',
    permissions: [
      'manage_employees',
      'manage_departments',
      'manage_contracts',
      'manage_attendance',
      'manage_recruitment',
      'view_analytics',
    ],
  },
  {
    id: 3,
    role_name: 'Employee',
    roleName: 'Employee',
    permissions: [
      'view_profile',
      'check_in_out',
      'view_own_attendance',
      'view_own_contract',
    ],
  },
];

// 27 Tài khoản nhân viên toàn công ty đồng bộ 100% với bảng users & employees trong schema.sql
export const SEED_USERS: UserAccount[] = [
  {
    id: 1,
    employee_name: 'Amiya',
    department: 'CEO',
    username: 'admin',
    password: '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewdBPj4oL2.8eH6u',
    role_id: 1,
    role_name: 'Admin',
  },
  {
    id: 2,
    employee_name: 'Doctor',
    department: 'Quản Lý Bộ phận',
    username: 'doctor',
    password: '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewdBPj4oL2.8eH6u',
    role_id: 1,
    role_name: 'Admin',
  },
  {
    id: 3,
    employee_name: 'Robot Tuyển Dụng',
    department: 'HR',
    username: 'hr.tuyendung',
    password: '$2b$12$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
    role_id: 2,
    role_name: 'HR',
  },
  {
    id: 4,
    employee_name: 'Hoàng Kim Chi',
    department: 'HR',
    username: 'chi.hoang',
    password: '$2b$12$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
    role_id: 2,
    role_name: 'HR',
  },
  {
    id: 5,
    employee_name: 'Hoàng Thị Loan',
    department: 'Nhân sự',
    username: 'loan.hoang',
    password: '$2b$12$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
    role_id: 2,
    role_name: 'HR',
  },
  {
    id: 6,
    employee_name: 'Bùi Hải Trọng',
    department: 'Developer',
    username: 'trong.bui',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
  },
  {
    id: 7,
    employee_name: 'Lê Minh Quân',
    department: 'Developer',
    username: 'quan.le',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
  },
  {
    id: 8,
    employee_name: 'Nguyễn Thị Mai',
    department: 'Design',
    username: 'mai.nguyen',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
  },
  {
    id: 9,
    employee_name: 'Trần Thị Bích Ngọc',
    department: 'Marketing',
    username: 'ngoc.tran',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
  },
  {
    id: 10,
    employee_name: 'Trần Thị Thanh Tâm',
    department: 'Kế toán',
    username: 'tam.tran',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
  },
  {
    id: 11,
    employee_name: 'Ngô Quốc Khiêm',
    department: 'Developer',
    username: 'khiem.ngo',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
  },
  {
    id: 12,
    employee_name: 'Ngô Thanh Phát',
    department: 'Developer',
    username: 'phat.ngo',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
  },
  {
    id: 13,
    employee_name: 'Tôi là Ai Nè',
    department: 'Developer',
    username: 'ai.toi',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
  },
  {
    id: 14,
    employee_name: 'Trần Đức Nam',
    department: 'Developer',
    username: 'nam.tran',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
  },
  {
    id: 15,
    employee_name: 'Ngô Minh Nhựt',
    department: 'Design',
    username: 'nhut.ngo',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
  },
  {
    id: 16,
    employee_name: 'Phan Thanh Hà',
    department: 'Design',
    username: 'ha.phan',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
  },
  {
    id: 17,
    employee_name: 'Lê Thị Lu',
    department: 'Marketing',
    username: 'lu.le',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
  },
  {
    id: 18,
    employee_name: 'Nguyễn Văn A',
    department: 'Marketing',
    username: 'a.nguyen',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
  },
  {
    id: 19,
    employee_name: 'robot Quản Lý',
    department: 'Quản Lý Bộ phận',
    username: 'quanly.robot',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
  },
  {
    id: 20,
    employee_name: 'Phạm Minh Thư',
    department: 'Kế toán',
    username: 'thu.pham',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
  },
  {
    id: 21,
    employee_name: 'Thành Danh',
    department: 'Tổng Giám đốc',
    username: 'danh.thanh',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
  },
  {
    id: 22,
    employee_name: 'Thành đôn',
    department: 'KOC/KOL',
    username: 'don.thanh',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
  },
  {
    id: 23,
    employee_name: 'Võ Hà Linh',
    department: 'KOC/KOL',
    username: 'linh.vo',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
  },
  {
    id: 24,
    employee_name: 'Đỗ Minh Khang (Tech)',
    department: 'Kỹ thuật',
    username: 'khang.do',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
  },
  {
    id: 25,
    employee_name: 'Nguyễn Tuấn Kiệt',
    department: 'Kỹ thuật',
    username: 'kiet.nguyen',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
  },
  {
    id: 26,
    employee_name: 'Phạm Nhật Vượng (Sales)',
    department: 'Kinh doanh',
    username: 'vuong.pham',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
  },
  {
    id: 27,
    employee_name: 'Nguyễn Quang Hải',
    department: 'Sale',
    username: 'hai.nguyen',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
    hire_date: '2023-10-01',
  },
  {
    id: 28,
    employee_name: 'Vũ Thị Mai',
    department: 'HR',
    username: 'mai.vu',
    password: '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    role_id: 3,
    role_name: 'Employee',
    hire_date: '2026-11-06',
  },
];

const normalizeUser = (u: any, roles: Role[]): UserAccount => {
  const roleId = Number(u.role_id ?? u.roleId ?? 3);
  const matchedRole = roles.find((r) => r.id === roleId);
  const roleName = u.role_name || u.roleName || matchedRole?.role_name || 'Employee';
  let empName = u.employee_name || u.employeeName || '';
  let uname = u.username || '';
  if (empName === 'Ngô Quốc Khiêm (CEO)' || empName === 'Amiya (CEO)') {
    empName = 'Amiya';
  }
  if (empName === 'Rô Văn Bốt') {
    empName = 'Doctor';
    if (uname === 'rovanbot') uname = 'doctor';
  }
  return {
    id: Number(u.id),
    employee_name: empName,
    employeeName: empName,
    department: u.department || '',
    username: uname,
    password: u.password || '',
    role_id: roleId,
    roleId: roleId,
    role_name: roleName,
    roleName: roleName,
    permissions: u.permissions || matchedRole?.permissions || [],
    hire_date: u.hire_date || u.hireDate || undefined,
    hireDate: u.hire_date || u.hireDate || undefined,
  };
};

export const UserModel = {
  getLocalRoles(): Role[] {
    return [];
  },

  getLocalUsers(): UserAccount[] {
    return [];
  },

  saveLocalUsers(_list: UserAccount[]): void {
    // Không lưu danh sách tài khoản vào localStorage
  },

  async getRoles(): Promise<Role[]> {
    const response = await apiClient.get('/roles', { timeout: 5000 });
    if (response.data?.data && Array.isArray(response.data.data)) {
      return response.data.data.map((r: any) => ({
        id: Number(r.id),
        role_name: r.role_name || r.roleName,
        roleName: r.role_name || r.roleName,
        permissions: Array.isArray(r.permissions) ? r.permissions : [],
      }));
    }
    return [];
  },

  async getUsers(): Promise<UserAccount[]> {
    const roles = await UserModel.getRoles();
    const response = await apiClient.get('/users', { timeout: 5000 });
    if (response.data && Array.isArray(response.data.data)) {
      return response.data.data.map((u: any) => normalizeUser(u, roles));
    }
    return [];
  },

  async createUser(data: {
    employee_name: string;
    department: string;
    username: string;
    password?: string;
    role_id: number;
  }): Promise<UserAccount> {
    const roles = await UserModel.getRoles();
    const res = await apiClient.post('/users', data, { timeout: 5000 });
    const createdRaw = res.data?.data || {
      id: Number(res.data?.id || 0),
      employee_name: data.employee_name,
      department: data.department,
      username: data.username,
      role_id: Number(data.role_id),
    };
    return normalizeUser(createdRaw, roles);
  },

  async updateUser(
    id: number,
    data: {
      employee_name?: string;
      department?: string;
      username?: string;
      password?: string;
      role_id?: number;
    }
  ): Promise<UserAccount | null> {
    const roles = await UserModel.getRoles();
    const res = await apiClient.put(`/users/${id}`, data, { timeout: 5000 });
    if (res.data?.data) {
      return normalizeUser(res.data.data, roles);
    }
    return normalizeUser({ id, ...data }, roles);
  },

  async deleteUser(id: number): Promise<boolean> {
    await apiClient.delete(`/users/${id}`, { timeout: 5000 });
    return true;
  },
};

