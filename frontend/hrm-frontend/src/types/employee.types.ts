export type EmployeeStatus = 'Đang làm việc' | 'Thử việc' | 'Đã nghỉ việc' | 'Nghỉ phép';

export type Gender = 'Nam' | 'Nữ' | 'Khác';

export interface Employee {
  id: number | string;
  employeeCode: string;
  fullName: string;
  avatar?: string | null;
  personalEmail: string;
  companyEmail?: string | null;
  phone?: string;
  address?: string;
  department: string;
  position: string;
  gender: Gender;
  birthDate: string; // YYYY-MM-DD
  hireDate: string;  // YYYY-MM-DD
  skills: string[];
  experienceYears: number;
  salary?: number | null;
  workSchedule?: string | null;
  status: EmployeeStatus;
}

export interface EmployeeFilterCriteria {
  searchTerm: string;
  department: string;
  position: string;
  status: string;
  onlyDepartmentHeads?: boolean;
  // Advanced filters
  gender: string;
  skill: string;
  experienceYears: string;
  workSchedule: string;
  birthDateFrom: string;
  birthDateTo: string;
  hireDateFrom: string;
  hireDateTo: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
  total?: number;
}

