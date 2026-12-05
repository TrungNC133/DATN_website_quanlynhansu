export type ContractType =
  | 'Thử việc'
  | 'Chính thức'
  | 'Thời vụ'
  | 'Cộng tác viên'
  | 'Học việc'
  | 'Bán thời gian'
  | 'Khoán việc'
  | 'Thực tập';

export type ContractTermType =
  | 'Xác định thời hạn'
  | 'Không xác định thời hạn';

export type ContractStatus =
  | 'Nháp'
  | 'Chờ phê duyệt'
  | 'Có hiệu lực'
  | 'Hết hạn'
  | 'Đã chấm dứt'
  | 'Đã hoàn thành'
  | 'Gia hạn'
  | 'Tạm hoãn';

export interface Contract {
  id: number;
  contractCode: string;
  employeeId: number;
  employeeName?: string;
  employeeCode?: string;
  departmentId?: string;
  departmentName?: string;
  position?: string;
  contractType: ContractType;
  termType: ContractTermType;
  startDate: string;
  endDate: string | null;
  status: ContractStatus;
  salary: number;
  note?: string;
  fileUrl?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface ContractFilterCriteria {
  searchTerm?: string;
  status?: string;
  contractType?: string;
  termType?: string;
  department?: string;
}

export interface ContractStats {
  total: number;
  active: number;
  pending: number;
  expired: number;
}
