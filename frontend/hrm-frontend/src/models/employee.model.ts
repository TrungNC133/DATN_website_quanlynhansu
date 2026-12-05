import { apiClient as axios } from '../services/apiClient';
import { Employee, EmployeeFilterCriteria, ApiResponse } from '../types/employee.types';

const API_BASE_URL = (import.meta as any).env?.VITE_API_BASE_URL || 'http://localhost:8001/api';

// DANH SÁCH NHÂN SỰ MỞ RỘNG - ĐỒNG BỘ 100% VỚI DANH SÁCH 13 PHÒNG BAN
export const MOCK_EMPLOYEES: Employee[] = [
  // 1. Developer
  {
    id: 1,
    employeeCode: '68a8',
    fullName: 'Bùi Hải Trọng',
    avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=100&h=100&fit=crop&crop=faces',
    personalEmail: 'trong@gmail.com',
    companyEmail: 'trong.bui@hrm.vn',
    phone: '01837682878',
    address: 'quận 12, TP.HCM',
    department: 'Developer',
    position: 'Nhân Viên FE',
    gender: 'Nam',
    birthDate: '2000-11-11',
    hireDate: '2025-08-12',
    skills: ['html', 'css', 'react'],
    experienceYears: 2,
    salary: 10000000,
    workSchedule: 'Thứ 2-6: 8:00-17:00',
    status: 'Đang làm việc'
  },
  {
    id: 2,
    employeeCode: '68a5',
    fullName: 'Ngô Quốc Khiêm',
    avatar: 'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?w=100&h=100&fit=crop&crop=faces',
    personalEmail: 'zxcz76zx7@gmail.com',
    companyEmail: 'khiem.ngo@hrm.vn',
    phone: '08123812',
    address: 'Bình Thạnh, TP.HCM',
    department: 'Developer',
    position: 'Nhân Viên Full-Stack',
    gender: 'Nam',
    birthDate: '2000-12-31',
    hireDate: '2025-04-08',
    skills: ['html', 'css', 'node.js'],
    experienceYears: 8,
    salary: 10000000,
    workSchedule: 'Thứ 2-6: 8:00-17:00',
    status: 'Đang làm việc'
  },
  {
    id: 3,
    employeeCode: '68f1',
    fullName: 'Ngô Thanh Phát',
    avatar: null,
    personalEmail: 'zxcz123123@gmail.com',
    companyEmail: 'phat.ngo@hrm.vn',
    phone: '01230123123',
    address: 'Quận 1, TP.HCM',
    department: 'Developer',
    position: 'Nhân Viên BA',
    gender: 'Nam',
    birthDate: '2000-03-21',
    hireDate: '2024-03-12',
    skills: ['html', 'css', 'js', 'sql'],
    experienceYears: 4,
    salary: 14000000,
    workSchedule: 'Thứ 2-6: 8:00-17:00',
    status: 'Đang làm việc'
  },
  {
    id: 4,
    employeeCode: '68f1-3',
    fullName: 'Tôi là Ai Nè',
    avatar: null,
    personalEmail: 'zxic817239@gmail.com',
    companyEmail: 'ai.toi@hrm.vn',
    phone: '081273192',
    address: 'Quận 3, TP.HCM',
    department: 'Developer',
    position: 'Nhân Viên AI',
    gender: 'Nam',
    birthDate: '1999-12-31',
    hireDate: '2024-12-31',
    skills: ['AI', 'CNN', 'LLM', 'python'],
    experienceYears: 4,
    salary: 18000000,
    workSchedule: 'Thứ 2-6: 8:00-17:00',
    status: 'Đang làm việc'
  },
  {
    id: 5,
    employeeCode: '68d1',
    fullName: 'Lê Minh Quân',
    avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100&h=100&fit=crop&crop=faces',
    personalEmail: 'quan.le@gmail.com',
    companyEmail: 'quan.le@hrm.vn',
    phone: '0938112233',
    address: 'Thủ Đức, TP.HCM',
    department: 'Developer',
    position: 'Backend Golang',
    gender: 'Nam',
    birthDate: '1998-05-14',
    hireDate: '2023-01-10',
    skills: ['golang', 'docker', 'k8s'],
    experienceYears: 5,
    salary: 22000000,
    workSchedule: 'Thứ 2-6: 8:00-17:00',
    status: 'Đang làm việc'
  },
  {
    id: 6,
    employeeCode: '68d2',
    fullName: 'Trần Đức Nam',
    avatar: null,
    personalEmail: 'nam.tran@gmail.com',
    companyEmail: 'nam.tran@hrm.vn',
    phone: '0912334455',
    address: 'Gò Vấp, TP.HCM',
    department: 'Developer',
    position: 'Frontend VueJS',
    gender: 'Nam',
    birthDate: '2001-08-20',
    hireDate: '2024-06-01',
    skills: ['vuejs', 'tailwind', 'ts'],
    experienceYears: 1,
    salary: 9500000,
    workSchedule: 'Thứ 2-6: 8:00-17:00',
    status: 'Thử việc'
  },

  // 2. Design
  {
    id: 7,
    employeeCode: '68a6',
    fullName: 'Ngô Minh Nhựt',
    avatar: 'https://images.unsplash.com/photo-1527980965255-d3b416303d12?w=100&h=100&fit=crop&crop=faces',
    personalEmail: 'ciuyciux312321@gmail.com',
    companyEmail: 'nhut.ngo@hrm.vn',
    phone: '0532434434',
    address: 'Quận 7, TP.HCM',
    department: 'Design',
    position: 'Nhân viên UI/UX',
    gender: 'Nam',
    birthDate: '2000-08-21',
    hireDate: '2025-12-31',
    skills: ['thiết kế phòng', 'canva', 'figma'],
    experienceYears: 2,
    salary: 6000000,
    workSchedule: '-',
    status: 'Thử việc'
  },
  {
    id: 8,
    employeeCode: '68g1',
    fullName: 'Nguyễn Thị Mai',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&h=100&fit=crop&crop=faces',
    personalEmail: 'mai.nguyen@gmail.com',
    companyEmail: 'mai.nguyen@hrm.vn',
    phone: '0987654321',
    address: 'Quận 10, TP.HCM',
    department: 'Design',
    position: 'Lead Designer',
    gender: 'Nữ',
    birthDate: '1996-04-12',
    hireDate: '2022-03-15',
    skills: ['figma', 'photoshop', 'illustrator'],
    experienceYears: 6,
    salary: 20000000,
    workSchedule: 'Thứ 2-6: 8:00-17:00',
    status: 'Đang làm việc'
  },
  {
    id: 9,
    employeeCode: '68g2',
    fullName: 'Phan Thanh Hà',
    avatar: null,
    personalEmail: 'ha.phan@gmail.com',
    companyEmail: 'ha.phan@hrm.vn',
    phone: '0909123456',
    address: 'Phú Nhuận, TP.HCM',
    department: 'Design',
    position: 'Graphic Designer',
    gender: 'Nữ',
    birthDate: '2001-10-09',
    hireDate: '2024-02-15',
    skills: ['canva', 'premiere', 'after effect'],
    experienceYears: 2,
    salary: 11000000,
    workSchedule: 'Thứ 2-6: 8:00-17:00',
    status: 'Đang làm việc'
  },

  // 3. Marketing
  {
    id: 10,
    employeeCode: '68ee-3',
    fullName: 'Lê Thị Lu',
    avatar: null,
    personalEmail: 'zxccasld57@gmail.com',
    companyEmail: 'lu.le@hrm.vn',
    phone: '02937239',
    address: 'Tân Phú, TP.HCM',
    department: 'Marketing',
    position: 'Nhân Viên SEO',
    gender: 'Nữ',
    birthDate: '2000-12-31',
    hireDate: '2025-10-14',
    skills: ['maketing', 'seo', 'content'],
    experienceYears: 3,
    salary: 12000000,
    workSchedule: '-',
    status: 'Nghỉ phép'
  },
  {
    id: 11,
    employeeCode: '68ef',
    fullName: 'Nguyễn Văn A',
    avatar: null,
    personalEmail: 'cccd@example.com',
    companyEmail: 'a.nguyen@hrm.vn',
    phone: '0901999888',
    address: 'TP HCM',
    department: 'Marketing',
    position: 'Nhân Viên Content',
    gender: 'Nam',
    birthDate: '1990-01-01',
    hireDate: '2025-10-15',
    skills: ['copywriting', 'social media'],
    experienceYears: 0,
    salary: 8000000,
    workSchedule: '-',
    status: 'Đang làm việc'
  },
  {
    id: 12,
    employeeCode: '68m1',
    fullName: 'Trần Thị Bích Ngọc',
    avatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=100&h=100&fit=crop&crop=faces',
    personalEmail: 'ngoc.tran@gmail.com',
    companyEmail: 'ngoc.tran@hrm.vn',
    phone: '0944556677',
    address: 'Quận 4, TP.HCM',
    department: 'Marketing',
    position: 'Trưởng phòng Marketing',
    gender: 'Nữ',
    birthDate: '1993-07-25',
    hireDate: '2021-05-01',
    skills: ['digital marketing', 'branding', 'lead generation'],
    experienceYears: 7,
    salary: 25000000,
    workSchedule: 'Thứ 2-6: 8:00-17:00',
    status: 'Đang làm việc'
  },

  // 4. HR
  {
    id: 13,
    employeeCode: '68b3',
    fullName: 'Robot Tuyển Dụng',
    avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&h=100&fit=crop&crop=faces',
    personalEmail: 'robottuyendung@gmail.com',
    companyEmail: 'tuyendung@hrm.vn',
    phone: '056546456',
    address: 'Quận 1, TP.HCM',
    department: 'HR',
    position: 'HR Phòng DEV',
    gender: 'Nam',
    birthDate: '2001-12-31',
    hireDate: '2022-02-03',
    skills: ['tuyển dụng', 'headhunt', 'interview'],
    experienceYears: 3,
    salary: 11000000,
    workSchedule: 'Thứ 2-6: 8:00-15:00',
    status: 'Đang làm việc'
  },
  {
    id: 14,
    employeeCode: '68h1',
    fullName: 'Hoàng Kim Chi',
    avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=100&h=100&fit=crop&crop=faces',
    personalEmail: 'chi.hoang@gmail.com',
    companyEmail: 'chi.hoang@hrm.vn',
    phone: '0918273645',
    address: 'Bình Thạnh, TP.HCM',
    department: 'HR',
    position: 'Chuyên viên C&B',
    gender: 'Nữ',
    birthDate: '1997-09-18',
    hireDate: '2023-04-10',
    skills: ['luật lao động', 'bảo hiểm', 'chấm công'],
    experienceYears: 4,
    salary: 13500000,
    workSchedule: 'Thứ 2-6: 8:00-17:00',
    status: 'Đang làm việc'
  },

  // 5. Quản Lý Bộ phận
  {
    id: 15,
    employeeCode: '68a9',
    fullName: 'robot Quản Lý',
    avatar: 'https://images.unsplash.com/photo-1580489944761-15a19d654956?w=100&h=100&fit=crop&crop=faces',
    personalEmail: '2200002769@nttu.edu.vn',
    companyEmail: 'quanly@hrm.vn',
    phone: '0941656050',
    address: 'Quận 5, TP.HCM',
    department: 'Quản Lý Bộ phận',
    position: 'Quản lý bộ phận Marketing',
    gender: 'Nam',
    birthDate: '2000-12-31',
    hireDate: '2025-02-01',
    skills: ['tư duy hệ thống', 'tính toán', 'word'],
    experienceYears: 6,
    salary: 11000000,
    workSchedule: 'Thứ 2-7: 8h30:17:00',
    status: 'Đang làm việc'
  },
  {
    id: 16,
    employeeCode: '68f1-2',
    fullName: 'Doctor',
    avatar: null,
    personalEmail: 'zcxztzxzcx312312321@gmail.com',
    companyEmail: 'doctor@hrm.vn',
    phone: '0128312321',
    address: 'Quận 8, TP.HCM',
    department: 'Quản Lý Bộ phận',
    position: 'Quản lý bộ phận DEV',
    gender: 'Nam',
    birthDate: '1992-12-31',
    hireDate: '2022-12-31',
    skills: ['quản lý', 'manager', 'agile', 'scrum'],
    experienceYears: 8,
    salary: 28000000,
    workSchedule: 'Thứ 2-6: 8:00-17:00',
    status: 'Đang làm việc'
  },

  // 6. Kế toán
  {
    id: 17,
    employeeCode: '68k1',
    fullName: 'Trần Thị Thanh Tâm',
    avatar: 'https://images.unsplash.com/photo-1567532939604-b6b5b0db2604?w=100&h=100&fit=crop&crop=faces',
    personalEmail: 'tam.tran@gmail.com',
    companyEmail: 'tam.tran@hrm.vn',
    phone: '0903124578',
    address: 'Quận 3, TP.HCM',
    department: 'Kế toán',
    position: 'Kế toán trưởng',
    gender: 'Nữ',
    birthDate: '1989-11-03',
    hireDate: '2020-01-15',
    skills: ['thuế', 'báo cáo tài chính', 'misa'],
    experienceYears: 10,
    salary: 26000000,
    workSchedule: 'Thứ 2-6: 8:00-17:00',
    status: 'Đang làm việc'
  },
  {
    id: 18,
    employeeCode: '68k2',
    fullName: 'Phạm Minh Thư',
    avatar: null,
    personalEmail: 'thu.pham@gmail.com',
    companyEmail: 'thu.pham@hrm.vn',
    phone: '0912445566',
    address: 'Quận 6, TP.HCM',
    department: 'Kế toán',
    position: 'Kế toán nội bộ',
    gender: 'Nữ',
    birthDate: '2001-03-30',
    hireDate: '2024-07-01',
    skills: ['excel', 'hóa đơn', 'thu chi'],
    experienceYears: 1,
    salary: 8500000,
    workSchedule: 'Thứ 2-6: 8:00-17:00',
    status: 'Đang làm việc'
  },

  // 7. CEO & 8. Tổng Giám đốc
  {
    id: 19,
    employeeCode: '68c1',
    fullName: 'Amiya',
    avatar: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100&h=100&fit=crop&crop=faces',
    personalEmail: 'amiya.ceo@hrm.vn',
    companyEmail: 'ceo@hrm.vn',
    phone: '0988889999',
    address: 'Landmark 81, TP.HCM',
    department: 'CEO',
    position: 'Tổng Điều Hành (CEO)',
    gender: 'Nữ',
    birthDate: '1990-10-10',
    hireDate: '2018-01-01',
    skills: ['lãnh đạo', 'chiến lược', 'quản trị'],
    experienceYears: 12,
    salary: 60000000,
    workSchedule: 'Thứ 2-7: 8:00-18:00',
    status: 'Đang làm việc'
  },
  {
    id: 20,
    employeeCode: '68ee-2',
    fullName: 'Thành Danh',
    avatar: null,
    personalEmail: 'zczx12312@gmail.com',
    companyEmail: 'danh.thanh@hrm.vn',
    phone: '0129831892',
    address: 'Quận 2, TP.HCM',
    department: 'Tổng Giám đốc',
    position: 'Bộ phận lãnh đạo',
    gender: 'Nam',
    birthDate: '1992-12-31',
    hireDate: '2015-12-31',
    skills: ['cầm đầu', 'quản trị'],
    experienceYears: 5,
    salary: 10000000,
    workSchedule: 'Thứ 2-7: 8h00-17h00',
    status: 'Đã nghỉ việc'
  },

  // 9. KOC/KOL
  {
    id: 21,
    employeeCode: '68ee',
    fullName: 'Thành đôn',
    avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100&h=100&fit=crop&crop=faces',
    personalEmail: 'znzxc123@gmail.com',
    companyEmail: 'thanhdon@hrm.vn',
    phone: '012392322',
    address: 'Quận 1, TP.HCM',
    department: 'KOC/KOL',
    position: 'Nhân viên Livestream',
    gender: 'Nữ',
    birthDate: '2000-12-31',
    hireDate: '2022-12-31',
    skills: ['thuyết trình', 'livestream', 'tiktok'],
    experienceYears: 2,
    salary: 11000000,
    workSchedule: 'Thứ 2-6: 8h00-17h00',
    status: 'Thử việc'
  },
  {
    id: 22,
    employeeCode: '68kol1',
    fullName: 'Võ Hà Linh',
    avatar: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=100&h=100&fit=crop&crop=faces',
    personalEmail: 'halinh.vo@gmail.com',
    companyEmail: 'halinh@hrm.vn',
    phone: '0933778899',
    address: 'Hà Nội',
    department: 'KOC/KOL',
    position: 'KOL Reviewer',
    gender: 'Nữ',
    birthDate: '1992-06-22',
    hireDate: '2023-08-01',
    skills: ['review', 'truyền thông', 'video'],
    experienceYears: 6,
    salary: 35000000,
    workSchedule: 'Thoả thuận',
    status: 'Đang làm việc'
  },

  // 10. Kỹ thuật
  {
    id: 23,
    employeeCode: '68tech1',
    fullName: 'Đỗ Minh Khang (Tech)',
    avatar: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=100&h=100&fit=crop&crop=faces',
    personalEmail: 'khang.tech@hrm.vn',
    companyEmail: 'khang.tech@hrm.vn',
    phone: '0907045787',
    address: 'Bình Thạnh, TP.HCM',
    department: 'Kỹ thuật',
    position: 'Kỹ sư hạ tầng IT',
    gender: 'Nam',
    birthDate: '1995-02-17',
    hireDate: '2022-11-01',
    skills: ['network', 'cisco', 'server', 'linux'],
    experienceYears: 6,
    salary: 17000000,
    workSchedule: 'Thứ 2-6: 8:00-17:00',
    status: 'Đang làm việc'
  },
  {
    id: 24,
    employeeCode: '68tech2',
    fullName: 'Nguyễn Tuấn Kiệt',
    avatar: null,
    personalEmail: 'kiet.nguyen@gmail.com',
    companyEmail: 'kiet.nguyen@hrm.vn',
    phone: '0919334455',
    address: 'Gò Vấp, TP.HCM',
    department: 'Kỹ thuật',
    position: 'Kỹ thuật viên phần cứng',
    gender: 'Nam',
    birthDate: '2000-09-12',
    hireDate: '2024-04-15',
    skills: ['sửa chữa', 'pc', 'helpdesk'],
    experienceYears: 2,
    salary: 9000000,
    workSchedule: 'Thứ 2-6: 8:00-17:00',
    status: 'Đang làm việc'
  },

  // 11. Kinh doanh
  {
    id: 25,
    employeeCode: '68biz1',
    fullName: 'Phạm Nhật Vượng (Sales)',
    avatar: 'https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?w=100&h=100&fit=crop&crop=faces',
    personalEmail: 'vuong.biz@hrm.vn',
    companyEmail: 'biz@hrm.vn',
    phone: '0908111222',
    address: 'Quận 1, TP.HCM',
    department: 'Kinh doanh',
    position: 'Trưởng phòng Kinh doanh',
    gender: 'Nam',
    birthDate: '1988-08-08',
    hireDate: '2019-09-01',
    skills: ['đàm phán', 'bán hàng', 'b2b'],
    experienceYears: 10,
    salary: 32000000,
    workSchedule: 'Thứ 2-6: 8:00-17:00',
    status: 'Đang làm việc'
  },

  // 12. Sale
  {
    id: 26,
    employeeCode: '68sale1',
    fullName: 'Nguyễn Quang Hải',
    avatar: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=100&h=100&fit=crop&crop=faces',
    personalEmail: 'hai.quang@gmail.com',
    companyEmail: 'hai.sale@hrm.vn',
    phone: '0977889900',
    address: 'Bình Dương',
    department: 'Sale',
    position: 'Chuyên viên tư vấn',
    gender: 'Nam',
    birthDate: '1997-04-12',
    hireDate: '2023-10-01',
    skills: ['tele-sales', 'chăm sóc khách hàng'],
    experienceYears: 3,
    salary: 10500000,
    workSchedule: 'Thứ 2-6: 8:00-17:00',
    status: 'Đang làm việc'
  },

  // 13. Nhân sự
  {
    id: 27,
    employeeCode: '68ns1',
    fullName: 'Hoàng Thị Loan',
    avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=100&h=100&fit=crop&crop=faces',
    personalEmail: 'loan.hoang@hrm.vn',
    companyEmail: 'loan.ns@hrm.vn',
    phone: '0981223344',
    address: 'Quận 3, TP.HCM',
    department: 'Nhân sự',
    position: 'Chuyên viên quan hệ lao động',
    gender: 'Nữ',
    birthDate: '1996-01-20',
    hireDate: '2023-03-01',
    skills: ['văn hóa doanh nghiệp', 'gắn kết nhân viên'],
    experienceYears: 4,
    salary: 12500000,
    workSchedule: 'Thứ 2-6: 8:00-17:00',
    status: 'Đang làm việc'
  }
];

export const EmployeeModel = {
  getLocalEmployees(): Employee[] {
    try {
      const cached = localStorage.getItem('hrm_mock_employees');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((e: Employee) => {
            if (e.id === 19 || e.fullName === 'Ngô Quốc Khiêm (CEO)' || e.fullName === 'Amiya (CEO)') {
              return { ...e, fullName: 'Amiya', personalEmail: 'amiya.ceo@hrm.vn' };
            }
            if (e.id === 16 || e.fullName === 'Rô Văn Bốt') {
              return { ...e, fullName: 'Doctor', companyEmail: 'doctor@hrm.vn' };
            }
            return e;
          });
        }
      }
    } catch {}
    return [...MOCK_EMPLOYEES];
  },

  saveLocalEmployees(list: Employee[]): void {
    try {
      localStorage.setItem('hrm_mock_employees', JSON.stringify(list));
      window.dispatchEvent(new Event('storage'));
    } catch {}
  },

  async getEmployees(criteria?: Partial<EmployeeFilterCriteria>): Promise<Employee[]> {
    try {
      const response = await axios.get<ApiResponse<Employee[]>>(`${API_BASE_URL}/employees`, {
        params: criteria,
        timeout: 5000
      });
      if (response.data && Array.isArray(response.data.data)) {
        return response.data.data;
      }
      return [];
    } catch {
      return [];
    }
  },

  async createEmployee(newEmp: Partial<Employee>): Promise<Employee> {
    const list = EmployeeModel.getLocalEmployees();
    const created: Employee = {
      id: newEmp.id || Date.now(),
      employeeCode: newEmp.employeeCode || `68td${Math.floor(Math.random() * 899 + 100)}`,
      fullName: newEmp.fullName || 'Nhân viên mới',
      avatar: newEmp.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&h=100&fit=crop&crop=faces',
      personalEmail: newEmp.personalEmail || '',
      companyEmail: newEmp.companyEmail || `${(newEmp.fullName || 'nv').toLowerCase().replace(/\s+/g, '')}@hrm.vn`,
      phone: newEmp.phone || '0901234567',
      address: newEmp.address || 'TP.HCM',
      department: newEmp.department || 'Developer',
      position: newEmp.position || 'Nhân viên thử việc',
      gender: newEmp.gender || 'Nam',
      birthDate: newEmp.birthDate || '2000-01-01',
      hireDate: newEmp.hireDate || new Date().toISOString().split('T')[0],
      skills: newEmp.skills || [],
      experienceYears: newEmp.experienceYears || 0,
      salary: newEmp.salary || 8000000,
      workSchedule: newEmp.workSchedule || 'Thứ 2-6: 8:00-17:00',
      status: newEmp.status || 'Thử việc'
    };
    list.unshift(created);
    EmployeeModel.saveLocalEmployees(list);

    try {
      const payload = {
        employee_code: created.employeeCode,
        full_name: created.fullName,
        avatar: created.avatar,
        personal_email: created.personalEmail,
        company_email: created.companyEmail,
        phone: created.phone,
        address: created.address,
        department: created.department,
        position: created.position,
        gender: created.gender,
        birth_date: created.birthDate,
        hire_date: created.hireDate,
        skills: created.skills,
        experience_years: created.experienceYears,
        salary: created.salary,
        work_schedule: created.workSchedule,
        status: created.status
      };
      await axios.post<ApiResponse<Employee>>(`${API_BASE_URL}/employees`, payload, { timeout: 2000 });
    } catch {}

    return created;
  },

  async updateEmployee(id: number | string, updatedData: Partial<Employee>): Promise<Employee | null> {
    const list = EmployeeModel.getLocalEmployees();
    const idx = list.findIndex((e) => e.id.toString() === id.toString());
    if (idx !== -1) {
      list[idx] = { ...list[idx], ...updatedData };
      EmployeeModel.saveLocalEmployees(list);
    }
    const mockIdx = MOCK_EMPLOYEES.findIndex((e) => e.id.toString() === id.toString());
    if (mockIdx !== -1) {
      MOCK_EMPLOYEES[mockIdx] = { ...MOCK_EMPLOYEES[mockIdx], ...updatedData };
    }

    try {
      const payload: Record<string, any> = {};
      if (updatedData.fullName !== undefined) payload.full_name = updatedData.fullName;
      if (updatedData.avatar !== undefined) payload.avatar = updatedData.avatar;
      if (updatedData.personalEmail !== undefined) payload.personal_email = updatedData.personalEmail;
      if (updatedData.companyEmail !== undefined) payload.company_email = updatedData.companyEmail;
      if (updatedData.phone !== undefined) payload.phone = updatedData.phone;
      if (updatedData.address !== undefined) payload.address = updatedData.address;
      if (updatedData.department !== undefined) payload.department = updatedData.department;
      if (updatedData.position !== undefined) payload.position = updatedData.position;
      if (updatedData.gender !== undefined) payload.gender = updatedData.gender;
      if (updatedData.birthDate !== undefined) payload.birth_date = updatedData.birthDate;
      if (updatedData.hireDate !== undefined) payload.hire_date = updatedData.hireDate;
      if (updatedData.skills !== undefined) payload.skills = updatedData.skills;
      if (updatedData.experienceYears !== undefined) payload.experience_years = updatedData.experienceYears;
      if (updatedData.salary !== undefined) payload.salary = updatedData.salary;
      if (updatedData.workSchedule !== undefined) payload.work_schedule = updatedData.workSchedule;
      if (updatedData.status !== undefined) payload.status = updatedData.status;

      await axios.put(`${API_BASE_URL}/employees/${id}`, payload, { timeout: 2000 });
    } catch {}

    return idx !== -1 ? list[idx] : null;
  },

  async deleteEmployee(id: number | string): Promise<boolean> {
    const list = EmployeeModel.getLocalEmployees().filter((e) => e.id.toString() !== id.toString());
    EmployeeModel.saveLocalEmployees(list);

    try {
      await axios.delete(`${API_BASE_URL}/employees/${id}`, { timeout: 2000 });
    } catch {}

    return true;
  },

  async scanCCCDWithAI(file: File): Promise<Partial<Employee>> {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    return {
      fullName: 'Nguyễn Văn AI',
      gender: 'Nam',
      birthDate: '1998-05-15',
      address: 'Số 123 Đường Công Nghệ, Quận 1, TP. HCM',
      personalEmail: 'nguyenvanai@gmail.com',
      phone: '0988776655'
    };
  }
};
