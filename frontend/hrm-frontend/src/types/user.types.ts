export type RoleName = 'Admin' | 'HR' | 'Employee';

export interface Role {
  id: number;
  role_name: RoleName;
  roleName?: RoleName;
  permissions: string[];
}

export interface UserAccount {
  id: number;
  employee_name: string;
  employeeName?: string;
  department: string;
  username: string;
  password?: string;
  role_id: number;
  roleId?: number;
  role_name?: RoleName;
  roleName?: RoleName;
  permissions?: string[];
  hire_date?: string;
  hireDate?: string;
  must_change_password?: boolean;
  avatar_url?: string | null;
}

export interface UserFilterCriteria {
  searchTerm: string;
  department: string;
  roleId: string;
}

