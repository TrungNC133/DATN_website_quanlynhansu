import { apiClient as axios } from '../services/apiClient';
import { Contract, ContractFilterCriteria, ContractStats } from '../types/contract.types';

const API_BASE_URL = (import.meta as any).env?.VITE_API_BASE_URL || 'http://localhost:8001/api';

// Dữ liệu 27 hợp đồng mẫu đồng bộ 100% với 27 nhân sự cốt lõi và 13 phòng ban
export const MOCK_CONTRACTS: Contract[] = [
  {
    id: 1,
    contractCode: 'HD-2026-DEV001',
    employeeId: 1,
    employeeName: 'Bùi Hải Trọng',
    employeeCode: '68a8c49453c9fa8dabdc2c69',
    departmentId: '689b619da866f56b166ee349',
    departmentName: 'Developer',
    position: 'Nhân Viên FE',
    contractType: 'Chính thức',
    termType: 'Xác định thời hạn',
    startDate: '2026-09-01',
    endDate: '2027-09-01',
    status: 'Có hiệu lực',
    salary: 10000000,
    note: 'Hợp đồng lao động chính thức Frontend Developer (Bùi Hải Trọng).'
  },
  {
    id: 2,
    contractCode: 'HD-2026-DEV002',
    employeeId: 2,
    employeeName: 'Ngô Quốc Khiêm',
    employeeCode: '68a8c53b77061e745ccc2ae6',
    departmentId: '689b619da866f56b166ee349',
    departmentName: 'Developer',
    position: 'Nhân Viên Full-Stack',
    contractType: 'Chính thức',
    termType: 'Xác định thời hạn',
    startDate: '2026-09-01',
    endDate: '2028-09-01',
    status: 'Có hiệu lực',
    salary: 12312312,
    note: 'Hợp đồng lao động chính thức Full-Stack Developer (Ngô Quốc Khiêm).'
  },
  {
    id: 3,
    contractCode: 'HD-2026-DEV003',
    employeeId: 3,
    employeeName: 'Ngô Thanh Phát',
    employeeCode: '68f1c53b77061e745ccc2ae7',
    departmentId: '689b619da866f56b166ee349',
    departmentName: 'Developer',
    position: 'Nhân Viên BA',
    contractType: 'Chính thức',
    termType: 'Không xác định thời hạn',
    startDate: '2026-09-05',
    endDate: null,
    status: 'Có hiệu lực',
    salary: 14000000,
    note: 'Hợp đồng không thời hạn Business Analyst (Ngô Thanh Phát).'
  },
  {
    id: 4,
    contractCode: 'HD-2026-DEV004',
    employeeId: 4,
    employeeName: 'Tôi là Ai Nè',
    employeeCode: '68f1-3c53b77061e745ccc2ae8',
    departmentId: '689b619da866f56b166ee349',
    departmentName: 'Developer',
    position: 'Nhân Viên AI',
    contractType: 'Chính thức',
    termType: 'Xác định thời hạn',
    startDate: '2026-09-01',
    endDate: '2027-09-01',
    status: 'Có hiệu lực',
    salary: 18000000,
    note: 'Hợp đồng lao động chính thức Kỹ sư AI (Tôi là Ai Nè).'
  },
  {
    id: 5,
    contractCode: 'HD-2026-DEV005',
    employeeId: 5,
    employeeName: 'Lê Minh Quân',
    employeeCode: '68d1c53b77061e745ccc2ae9',
    departmentId: '689b619da866f56b166ee349',
    departmentName: 'Developer',
    position: 'Backend Golang',
    contractType: 'Chính thức',
    termType: 'Không xác định thời hạn',
    startDate: '2026-09-10',
    endDate: null,
    status: 'Có hiệu lực',
    salary: 22000000,
    note: 'Hợp đồng không thời hạn Backend Golang (Lê Minh Quân).'
  },
  {
    id: 6,
    contractCode: 'HD-2026-DEV006',
    employeeId: 6,
    employeeName: 'Trần Đức Nam',
    employeeCode: '68d2c53b77061e745ccc2aea',
    departmentId: '689b619da866f56b166ee349',
    departmentName: 'Developer',
    position: 'Frontend VueJS',
    contractType: 'Thử việc',
    termType: 'Xác định thời hạn',
    startDate: '2026-09-15',
    endDate: '2027-03-15',
    status: 'Có hiệu lực',
    salary: 9500000,
    note: 'Hợp đồng thử việc Frontend VueJS (Trần Đức Nam).'
  },
  {
    id: 7,
    contractCode: 'HD-2026-DSG001',
    employeeId: 7,
    employeeName: 'Ngô Minh Nhựt',
    employeeCode: '68a8d158f899cf0f06cbfbe6',
    departmentId: '689b61a2a866f56b166ee34a',
    departmentName: 'Design',
    position: 'Nhân viên UI/UX',
    contractType: 'Thử việc',
    termType: 'Xác định thời hạn',
    startDate: '2026-09-01',
    endDate: '2027-03-01',
    status: 'Chờ phê duyệt',
    salary: 6000000,
    note: 'Hợp đồng thử việc UI/UX Designer (Ngô Minh Nhựt).'
  },
  {
    id: 8,
    contractCode: 'HD-2026-DSG002',
    employeeId: 8,
    employeeName: 'Nguyễn Thị Mai',
    employeeCode: '68g1c53b77061e745ccc2aeb',
    departmentId: '689b61a2a866f56b166ee34a',
    departmentName: 'Design',
    position: 'Lead Designer',
    contractType: 'Chính thức',
    termType: 'Không xác định thời hạn',
    startDate: '2026-09-01',
    endDate: null,
    status: 'Có hiệu lực',
    salary: 20000000,
    note: 'Hợp đồng không thời hạn Lead Designer (Nguyễn Thị Mai).'
  },
  {
    id: 9,
    contractCode: 'HD-2026-DSG003',
    employeeId: 9,
    employeeName: 'Phan Thanh Hà',
    employeeCode: '68g2c53b77061e745ccc2aec',
    departmentId: '689b61a2a866f56b166ee34a',
    departmentName: 'Design',
    position: 'Graphic Designer',
    contractType: 'Chính thức',
    termType: 'Xác định thời hạn',
    startDate: '2026-09-12',
    endDate: '2027-09-12',
    status: 'Có hiệu lực',
    salary: 11000000,
    note: 'Hợp đồng lao động chính thức Graphic Designer (Phan Thanh Hà).'
  },
  {
    id: 10,
    contractCode: 'HD-2026-MKT001',
    employeeId: 10,
    employeeName: 'Lê Thị Lu',
    employeeCode: '68ee-3c53b77061e745ccc2aed',
    departmentId: '689b6178a866f56b166ee345',
    departmentName: 'Marketing',
    position: 'Nhân Viên SEO',
    contractType: 'Chính thức',
    termType: 'Xác định thời hạn',
    startDate: '2026-09-01',
    endDate: '2027-09-01',
    status: 'Tạm hoãn',
    salary: 12000000,
    note: 'Hợp đồng nhân viên SEO Marketing (Lê Thị Lu).'
  },
  {
    id: 11,
    contractCode: 'HD-2026-MKT002',
    employeeId: 11,
    employeeName: 'Nguyễn Văn A',
    employeeCode: '68efc53b77061e745ccc2aee',
    departmentId: '689b6178a866f56b166ee345',
    departmentName: 'Marketing',
    position: 'Nhân Viên Content',
    contractType: 'Thực tập',
    termType: 'Xác định thời hạn',
    startDate: '2026-09-15',
    endDate: '2027-03-15',
    status: 'Có hiệu lực',
    salary: 8000000,
    note: 'Hợp đồng thực tập Content Marketing (Nguyễn Văn A).'
  },
  {
    id: 12,
    contractCode: 'HD-2026-MKT003',
    employeeId: 12,
    employeeName: 'Trần Thị Bích Ngọc',
    employeeCode: '68m1c53b77061e745ccc2aef',
    departmentId: '689b6178a866f56b166ee345',
    departmentName: 'Marketing',
    position: 'Trưởng phòng Marketing',
    contractType: 'Chính thức',
    termType: 'Không xác định thời hạn',
    startDate: '2026-09-01',
    endDate: null,
    status: 'Có hiệu lực',
    salary: 25000000,
    note: 'Hợp đồng quản lý cấp cao Trưởng phòng Marketing (Trần Thị Bích Ngọc).'
  },
  {
    id: 13,
    contractCode: 'HD-2026-HR001',
    employeeId: 13,
    employeeName: 'Robot Tuyển Dụng',
    employeeCode: '68b3c53b77061e745ccc2af0',
    departmentId: '68b328a6a476427c9ad17284',
    departmentName: 'HR',
    position: 'HR Phòng DEV',
    contractType: 'Chính thức',
    termType: 'Xác định thời hạn',
    startDate: '2026-09-01',
    endDate: '2027-09-01',
    status: 'Có hiệu lực',
    salary: 11000000,
    note: 'Hợp đồng lao động chính thức HR Tuyển dụng (Robot Tuyển Dụng).'
  },
  {
    id: 14,
    contractCode: 'HD-2026-HR002',
    employeeId: 14,
    employeeName: 'Hoàng Kim Chi',
    employeeCode: '68h1c53b77061e745ccc2af1',
    departmentId: '68b328a6a476427c9ad17284',
    departmentName: 'HR',
    position: 'Chuyên viên C&B',
    contractType: 'Chính thức',
    termType: 'Không xác định thời hạn',
    startDate: '2026-09-01',
    endDate: null,
    status: 'Có hiệu lực',
    salary: 13500000,
    note: 'Hợp đồng không thời hạn Chuyên viên C&B (Hoàng Kim Chi).'
  },
  {
    id: 15,
    contractCode: 'HD-2026-QL001',
    employeeId: 15,
    employeeName: 'robot Quản Lý',
    employeeCode: '68a9c53b77061e745ccc2af2',
    departmentId: '68b328b2a476427c9ad17285',
    departmentName: 'Quản Lý Bộ phận',
    position: 'Quản lý bộ phận Marketing',
    contractType: 'Chính thức',
    termType: 'Xác định thời hạn',
    startDate: '2026-09-01',
    endDate: '2027-09-01',
    status: 'Có hiệu lực',
    salary: 11000000,
    note: 'Hợp đồng Quản lý bộ phận Marketing (robot Quản Lý).'
  },
  {
    id: 16,
    contractCode: 'HD-2026-QL002',
    employeeId: 16,
    employeeName: 'Doctor',
    employeeCode: '68f1-2c53b77061e745ccc2af3',
    departmentId: '68b328b2a476427c9ad17285',
    departmentName: 'Quản Lý Bộ phận',
    position: 'Quản lý bộ phận DEV',
    contractType: 'Chính thức',
    termType: 'Không xác định thời hạn',
    startDate: '2026-09-01',
    endDate: null,
    status: 'Có hiệu lực',
    salary: 28000000,
    note: 'Hợp đồng không thời hạn Quản lý bộ phận DEV (Doctor).'
  },
  {
    id: 17,
    contractCode: 'HD-2026-KT001',
    employeeId: 17,
    employeeName: 'Trần Thị Thanh Tâm',
    employeeCode: '68k1c53b77061e745ccc2af4',
    departmentId: '689b617ca866f56b166ee346',
    departmentName: 'Kế toán',
    position: 'Kế toán trưởng',
    contractType: 'Chính thức',
    termType: 'Không xác định thời hạn',
    startDate: '2026-09-01',
    endDate: null,
    status: 'Có hiệu lực',
    salary: 26000000,
    note: 'Hợp đồng không thời hạn Kế toán trưởng (Trần Thị Thanh Tâm).'
  },
  {
    id: 18,
    contractCode: 'HD-2026-KT002',
    employeeId: 18,
    employeeName: 'Phạm Minh Thư',
    employeeCode: '68k2c53b77061e745ccc2af5',
    departmentId: '689b617ca866f56b166ee346',
    departmentName: 'Kế toán',
    position: 'Kế toán nội bộ',
    contractType: 'Chính thức',
    termType: 'Xác định thời hạn',
    startDate: '2026-09-10',
    endDate: '2027-09-10',
    status: 'Có hiệu lực',
    salary: 8500000,
    note: 'Hợp đồng lao động chính thức Kế toán nội bộ (Phạm Minh Thư).'
  },
  {
    id: 19,
    contractCode: 'HD-2026-CEO001',
    employeeId: 19,
    employeeName: 'Amiya',
    employeeCode: '68c1c53b77061e745ccc2af6',
    departmentId: '68c29752ad87a3c469f701c8',
    departmentName: 'CEO',
    position: 'Tổng Điều Hành (CEO)',
    contractType: 'Chính thức',
    termType: 'Không xác định thời hạn',
    startDate: '2026-09-01',
    endDate: null,
    status: 'Có hiệu lực',
    salary: 60000000,
    note: 'Hợp đồng điều hành Tổng Điều Hành CEO (Amiya).'
  },
  {
    id: 20,
    contractCode: 'HD-2026-TGD001',
    employeeId: 20,
    employeeName: 'Thành Danh',
    employeeCode: '68ee-2c53b77061e745ccc2af7',
    departmentId: '68e625bd7e8ecfdb596c6ecc',
    departmentName: 'Tổng Giám đốc',
    position: 'Bộ phận lãnh đạo',
    contractType: 'Chính thức',
    termType: 'Xác định thời hạn',
    startDate: '2026-09-01',
    endDate: '2027-09-01',
    status: 'Đã chấm dứt',
    salary: 10000000,
    note: 'Hợp đồng lãnh đạo bộ phận (Thành Danh).'
  },
  {
    id: 21,
    contractCode: 'HD-2026-KOC001',
    employeeId: 21,
    employeeName: 'Thành đôn',
    employeeCode: '68eec53b77061e745ccc2af8',
    departmentId: '68e625887e8ecfdb596c6ecb',
    departmentName: 'KOC/KOL',
    position: 'Nhân viên Livestream',
    contractType: 'Thử việc',
    termType: 'Xác định thời hạn',
    startDate: '2026-09-01',
    endDate: '2027-03-01',
    status: 'Có hiệu lực',
    salary: 11000000,
    note: 'Hợp đồng thử việc Livestream KOC (Thành đôn).'
  },
  {
    id: 22,
    contractCode: 'HD-2026-KOC002',
    employeeId: 22,
    employeeName: 'Võ Hà Linh',
    employeeCode: '68kol1c53b77061e745ccc2af9',
    departmentId: '68e625887e8ecfdb596c6ecb',
    departmentName: 'KOC/KOL',
    position: 'KOL Reviewer',
    contractType: 'Cộng tác viên',
    termType: 'Xác định thời hạn',
    startDate: '2026-09-01',
    endDate: '2027-12-31',
    status: 'Gia hạn',
    salary: 35000000,
    note: 'Hợp đồng đối tác KOC/KOL phát triển thương hiệu (Võ Hà Linh).'
  },
  {
    id: 23,
    contractCode: 'HD-2026-TECH001',
    employeeId: 23,
    employeeName: 'Đỗ Minh Khang (Tech)',
    employeeCode: '68tech1c53b77061e745ccc2b0',
    departmentId: '690e1b8c8893db3b2786a6d8',
    departmentName: 'Kỹ thuật',
    position: 'Kỹ sư hạ tầng IT',
    contractType: 'Chính thức',
    termType: 'Không xác định thời hạn',
    startDate: '2026-09-01',
    endDate: null,
    status: 'Có hiệu lực',
    salary: 17000000,
    note: 'Hợp đồng không thời hạn Kỹ sư hạ tầng IT (Đỗ Minh Khang).'
  },
  {
    id: 24,
    contractCode: 'HD-2026-TECH002',
    employeeId: 24,
    employeeName: 'Nguyễn Tuấn Kiệt',
    employeeCode: '68tech2c53b77061e745ccc2b1',
    departmentId: '690e1b8c8893db3b2786a6d8',
    departmentName: 'Kỹ thuật',
    position: 'Kỹ thuật viên phần cứng',
    contractType: 'Chính thức',
    termType: 'Xác định thời hạn',
    startDate: '2026-09-15',
    endDate: '2027-09-15',
    status: 'Có hiệu lực',
    salary: 9000000,
    note: 'Hợp đồng lao động Kỹ thuật viên phần cứng (Nguyễn Tuấn Kiệt).'
  },
  {
    id: 25,
    contractCode: 'HD-2026-KD001',
    employeeId: 25,
    employeeName: 'Phạm Nhật Vượng (Sales)',
    employeeCode: '68biz1c53b77061e745ccc2b2',
    departmentId: '690e1b9d8893db3b2786a6d9',
    departmentName: 'Kinh doanh',
    position: 'Trưởng phòng Kinh doanh',
    contractType: 'Chính thức',
    termType: 'Không xác định thời hạn',
    startDate: '2026-09-01',
    endDate: null,
    status: 'Có hiệu lực',
    salary: 32000000,
    note: 'Hợp đồng không thời hạn Trưởng phòng Kinh doanh (Phạm Nhật Vượng).'
  },
  {
    id: 26,
    contractCode: 'HD-2026-SALE001',
    employeeId: 26,
    employeeName: 'Nguyễn Quang Hải',
    employeeCode: '68sale1c53b77061e745ccc2b3',
    departmentId: '690e1b9d8893db3b2786a6db',
    departmentName: 'Sale',
    position: 'Chuyên viên tư vấn',
    contractType: 'Chính thức',
    termType: 'Xác định thời hạn',
    startDate: '2026-09-01',
    endDate: '2027-09-01',
    status: 'Có hiệu lực',
    salary: 10500000,
    note: 'Hợp đồng lao động chính thức Chuyên viên tư vấn Sale (Nguyễn Quang Hải).'
  },
  {
    id: 27,
    contractCode: 'HD-2026-NS001',
    employeeId: 27,
    employeeName: 'Hoàng Thị Loan',
    employeeCode: '68ns1c53b77061e745ccc2b4',
    departmentId: '690e1b9d8893db3b2786a6da',
    departmentName: 'Nhân sự',
    position: 'Chuyên viên quan hệ lao động',
    contractType: 'Chính thức',
    termType: 'Không xác định thời hạn',
    startDate: '2026-09-01',
    endDate: null,
    status: 'Có hiệu lực',
    salary: 12500000,
    note: 'Hợp đồng không thời hạn Chuyên viên quan hệ lao động (Hoàng Thị Loan).'
  }
];

export class ContractModel {
  static getLocalContracts(): Contract[] {
    try {
      const cached = localStorage.getItem('hrm_mock_contracts');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((c: Contract) => {
            if (c.employeeId === 19 || c.employeeName === 'Ngô Quốc Khiêm (CEO)' || c.employeeName === 'Amiya (CEO)') {
              return { ...c, employeeName: 'Amiya' };
            }
            if (c.employeeId === 16 || c.employeeName === 'Rô Văn Bốt') {
              return { ...c, employeeName: 'Doctor' };
            }
            return c;
          });
        }
      }
    } catch {}
    return [...MOCK_CONTRACTS];
  }

  static saveLocalContracts(list: Contract[], emitEvent: boolean = true): void {
    try {
      localStorage.setItem('hrm_mock_contracts', JSON.stringify(list));
      if (emitEvent) {
        window.dispatchEvent(new Event('storage'));
      }
    } catch {}
  }

  static async getAllContracts(): Promise<Contract[]> {
    try {
      const response = await axios.get(`${API_BASE_URL}/contracts`, {
        timeout: 5000
      });
      if (response.data && Array.isArray(response.data.data)) {
        return response.data.data as Contract[];
      }
      return [];
    } catch {
      return [];
    }
  }

  static async getContracts(criteria?: ContractFilterCriteria): Promise<Contract[]> {
    const all = await ContractModel.getAllContracts();
    if (!criteria) return all;

    return all.filter((item) => {
      // 1. Tìm kiếm (Tên nhân viên, mã HĐ, mã NV, loại HĐ, chức vụ)
      if (criteria.searchTerm?.trim()) {
        const s = criteria.searchTerm.trim().toLowerCase();
        const matchName = (item.employeeName || '').toLowerCase().includes(s);
        const matchCode = (item.contractCode || '').toLowerCase().includes(s);
        const matchEmpCode = (item.employeeCode || '').toLowerCase().includes(s);
        const matchType = (item.contractType || '').toLowerCase().includes(s);
        const matchPos = (item.position || '').toLowerCase().includes(s);
        if (!matchName && !matchCode && !matchEmpCode && !matchType && !matchPos) {
          return false;
        }
      }

      // 2. Trạng thái (Nháp, Chờ phê duyệt, Có hiệu lực, Hết hạn, Đã chấm dứt, Đã hoàn thành, Gia hạn, Tạm hoãn)
      if (criteria.status && criteria.status !== 'Tất cả') {
        if (item.status !== criteria.status) {
          return false;
        }
      }

      // 3. Loại hợp đồng (Thử việc, Chính thức, Thời vụ, Cộng tác viên, Học việc, Bán thời gian, Khoán việc, Thực tập)
      if (criteria.contractType && criteria.contractType !== 'Tất cả') {
        if (item.contractType !== criteria.contractType) {
          return false;
        }
      }

      // 4. Thời hạn (Xác định thời hạn, Không xác định thời hạn)
      if (criteria.termType && criteria.termType !== 'Tất cả') {
        if (item.termType !== criteria.termType) {
          return false;
        }
      }

      // 5. Phòng ban (Developer, Design, Marketing, HR...)
      if (criteria.department && criteria.department !== 'Tất cả') {
        const target = criteria.department.toLowerCase().replace('phòng', '').trim();
        const itemDept = (item.departmentName || '').toLowerCase().replace('phòng', '').trim();
        if (itemDept !== target && !itemDept.includes(target) && !target.includes(itemDept)) {
          return false;
        }
      }

      return true;
    });
  }

  static async getContractStats(): Promise<ContractStats> {
    const list = await ContractModel.getAllContracts();
    const total = list.length;
    const active = list.filter((c) => c.status === 'Có hiệu lực').length;
    const pending = list.filter((c) => c.status === 'Chờ phê duyệt').length;
    const expired = list.filter((c) => c.status === 'Hết hạn').length;

    return { total, active, pending, expired };
  }

  static async createContract(data: Partial<Contract>): Promise<Contract> {
    const list = ContractModel.getLocalContracts();
    const newId = Date.now();
    const newContract: Contract = {
      id: newId,
      contractCode: data.contractCode || `HD-2026-PROB${Math.floor(Math.random() * 899 + 100)}`,
      employeeId: data.employeeId || 1,
      employeeName: data.employeeName || 'Nhân viên mới',
      employeeCode: data.employeeCode || `EMP${newId}`,
      departmentId: data.departmentId || '',
      departmentName: data.departmentName || 'Developer',
      position: data.position || 'Nhân viên',
      contractType: data.contractType || 'Thử việc',
      termType: data.termType || (data.endDate ? 'Xác định thời hạn' : 'Không xác định thời hạn'),
      startDate: data.startDate || new Date().toISOString().substring(0, 10),
      endDate: data.endDate || null,
      status: data.status || 'Chờ phê duyệt',
      salary: data.salary || 8000000,
      note: data.note || ''
    };
    list.unshift(newContract);
    ContractModel.saveLocalContracts(list);

    try {
      const res = await axios.post(`${API_BASE_URL}/contracts`, {
        contract_code: newContract.contractCode,
        employee_id: newContract.employeeId,
        department_id: newContract.departmentId,
        contract_type: newContract.contractType,
        term_type: newContract.termType,
        start_date: newContract.startDate,
        end_date: newContract.endDate,
        status: newContract.status,
        salary: newContract.salary,
        note: newContract.note
      }, { timeout: 2000 });
      if (res.data && res.data.id) {
        newContract.id = res.data.id;
        ContractModel.saveLocalContracts(list);
      }
    } catch {
      // offline fallback
    }

    return newContract;
  }

  static async updateContract(id: number, data: Partial<Contract>): Promise<boolean> {
    const list = ContractModel.getLocalContracts();
    const idx = list.findIndex((c) => c.id === id);
    if (idx !== -1) {
      list[idx] = { ...list[idx], ...data };
      ContractModel.saveLocalContracts(list);
    }
    const mockIdx = MOCK_CONTRACTS.findIndex((c) => c.id === id);
    if (mockIdx !== -1) {
      MOCK_CONTRACTS[mockIdx] = { ...MOCK_CONTRACTS[mockIdx], ...data };
    }

    try {
      await axios.put(`${API_BASE_URL}/contracts/${id}`, {
        contractCode: data.contractCode,
        contractType: data.contractType,
        termType: data.termType,
        startDate: data.startDate,
        endDate: data.endDate,
        status: data.status,
        salary: data.salary,
        note: data.note
      });
      return true;
    } catch {
      // offline fallback
    }

    return idx !== -1;
  }

  static async deleteContract(id: number): Promise<boolean> {
    const list = ContractModel.getLocalContracts().filter((c) => c.id !== id);
    ContractModel.saveLocalContracts(list);

    const mockIdx = MOCK_CONTRACTS.findIndex((c) => c.id === id);
    if (mockIdx !== -1) {
      MOCK_CONTRACTS.splice(mockIdx, 1);
    }

    try {
      await axios.delete(`${API_BASE_URL}/contracts/${id}`);
      return true;
    } catch {
      // offline fallback
    }

    return true;
  }
}
