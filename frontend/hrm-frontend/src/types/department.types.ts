export interface Department {
  id: string;
  name: string;
  code?: string;
  memberCount: number;
}

export interface DepartmentKpi {
  totalDepartments: number;
  totalEmployees: number;
  averagePerDepartment: number;
  deptGrowth: number;
  empGrowth: number;
  avgGrowth: number;
}

