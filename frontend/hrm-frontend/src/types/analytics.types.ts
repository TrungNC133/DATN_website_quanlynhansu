export interface KpiSummary {
  totalEmployees: number;
  totalActive: number;
  totalProbation: number;
  totalOnLeave: number;
  totalResigned: number;
  totalDepartments: number;
  attendanceRatePercent: number | null;
  attendanceWorkRecords: number;
  averageExperienceYears: number | null;
  averageAge: number | null;
  newHiresInRange: number;
}

export interface DepartmentDistribution {
  name: string;
  count: number;
  percentage: number;
  color: string;
}

export interface StatusBreakdown {
  status: string;
  count: number;
  percentage: number;
}

export interface AttendanceDailyPoint {
  date: string; // YYYY-MM-DD
  label: string; // DD/MM
  onTime: number;
  late: number;
  earlyLeave: number;
  absent: number;
  leave: number;
}

export interface AttendanceSummary {
  onTime: number;
  late: number;
  earlyLeave: number;
  absent: number;
  leave: number;
  present: number;
  totalWorkRecords: number;
}

export interface NewHireMonthPoint {
  month: string; // MM/YYYY
  count: number;
}

export interface DemographicMetric {
  label: string;
  count: number;
  percentage: number;
}

export interface DemographicGroup {
  key: 'gender' | 'age' | 'experience' | string;
  title: string;
  items: DemographicMetric[];
}

export interface AnalyticsFilterState {
  department: string;
  dateFrom: string;
  dateTo: string;
}

export interface AnalyticsOverview {
  filters: AnalyticsFilterState;
  availableDepartments: string[];
  kpi: KpiSummary;
  byDepartment: DepartmentDistribution[];
  departmentMode: 'department' | 'position';
  byStatus: StatusBreakdown[];
  attendanceDaily: AttendanceDailyPoint[];
  attendanceSummary: AttendanceSummary;
  newHiresByMonth: NewHireMonthPoint[];
  demographics: DemographicGroup[];
}
