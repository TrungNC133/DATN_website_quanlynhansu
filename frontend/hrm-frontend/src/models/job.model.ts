import { apiClient } from '../services/apiClient';
import { JobPosting, JobApplicationForm } from '../types/job.types';

export const MOCK_JOBS: JobPosting[] = [
  {
    id: 4,
    slug: 'ky-thuat-vien-it-4',
    title: 'Kỹ thuật viên IT',
    department: 'Phòng IT',
    employmentType: 'Toàn thời gian',
    location: 'Đại học kiến trúc Đà Nẵng',
    salaryRange: '15-22 triệu',
    headcount: 3,
    deadline: '31/12/2026',
    applicantCount: 2,
    hrInCharge: 'HR',
    description: `• Quản trị, bảo trì toàn bộ hệ thống mạng LAN/WAN, Router/Switch Mikrotik, Cisco và máy chủ văn phòng.\n• Cài đặt, cấu hình hệ điều hành Windows, Linux, phần mềm chuyên dụng và hỗ trợ kỹ thuật trực tiếp cho cán bộ nhân viên.\n• Thực hiện sao lưu dữ liệu máy chủ định kỳ, đảm bảo an toàn thông tin và khắc phục sự cố phần cứng, camera giám sát.`,
    requirements: `• Tốt nghiệp Cao đẳng/Đại học chuyên ngành CNTT, Mạng máy tính hoặc Điện tử viễn thông.\n• Có từ 1-2 năm kinh nghiệm ở vị trí IT Helpdesk, Kỹ thuật viên hệ thống.\n• Nhiệt tình, nhanh nhẹn, có khả năng xử lý sự cố độc lập và tinh thần trách nhiệm cao.`,
    benefits: `• Mức lương 15 - 22 triệu/tháng + Lương tháng 13 và thưởng dự án.\n• Chế độ BHXH, BHYT đầy đủ theo Luật Lao động.\n• Được cấp phát trang thiết bị, laptop và công cụ làm việc hiện đại.`,
    mustHave: ['Quản trị mạng LAN/WAN', 'Hỗ trợ IT Helpdesk / System Admin', 'Windows Server hoặc Linux cơ bản'],
    niceToHave: ['Router/Switch Cisco hoặc Mikrotik', 'Sao lưu dữ liệu định kỳ'],
    minExperienceYears: 1,
    status: 'Draft'
  },
  {
    id: 3,
    slug: 'ky-thuat-vien-it-3',
    title: 'Kỹ thuật viên IT',
    department: 'Phòng IT',
    employmentType: 'Toàn thời gian',
    location: 'Đà Nẵng',
    salaryRange: '10-20 triệu',
    headcount: 10,
    deadline: '31/10/2026',
    applicantCount: 3,
    hrInCharge: 'HR',
    description: `• Triển khai hạ tầng công nghệ, cấu hình mạng Wi-Fi tốc độ cao và hệ thống điện nhẹ văn phòng mới.\n• Giám sát hệ thống máy chủ, quản lý tài khoản email doanh nghiệp, phân quyền thư mục chia sẻ nội bộ.\n• Hướng dẫn nhân viên sử dụng các công cụ phần mềm công nghệ và bảo mật thông tin.`,
    requirements: `• Tối thiểu 1 năm kinh nghiệm quản trị hệ thống máy tính văn phòng.\n• Ưu tiên ứng viên có các chứng chỉ quốc tế như MCSA, CCNA.\n• Kỹ năng giao tiếp tốt, sẵn sàng hỗ trợ đồng nghiệp khi phát sinh sự cố khẩn cấp.`,
    benefits: `• Lương cứng 10 - 20 triệu + Phụ cấp ăn trưa, xăng xe.\n• Tham gia teambuilding, du lịch nghỉ dưỡng hàng năm cùng công ty.\n• Môi trường công nghệ mở, nhiều cơ hội học hỏi và thăng tiến rõ ràng.`,
    mustHave: ['Quản trị mạng doanh nghiệp', 'Triển khai hạ tầng mạng và máy tính', 'Hỗ trợ xử lý sự cố phần mềm văn phòng / ERP'],
    niceToHave: ['Chứng chỉ CCNA hoặc MCSA', 'Kiểm tra bảo mật lỗ hổng mạng'],
    minExperienceYears: 1,
    status: 'Active'
  },
  {
    id: 2,
    slug: 'fullstack-developer-2',
    title: 'Fullstack Developer',
    department: 'Phòng IT',
    employmentType: 'Toàn thời gian',
    location: 'Hà Nội',
    salaryRange: '15-22 triệu',
    headcount: 20,
    deadline: '30/11/2026',
    applicantCount: 4,
    hrInCharge: 'HR',
    description: `• Tham gia phát triển hệ thống Smart HRM nền tảng web ReactJS, tích hợp các thuật toán AI chấm công và CV Parsing.\n• Xây dựng và tối ưu RESTful API hiệu năng cao với Node.js / Python FastAPI, cơ sở dữ liệu MySQL.\n• Phối hợp chặt chẽ với UI/UX Designer và Product Manager để tạo ra trải nghiệm người dùng mượt mà nhất.`,
    requirements: `• Thành thạo ReactJS (Hooks, Context, Tailwind CSS), JavaScript/TypeScript hiện đại.\n• Có kinh nghiệm backend với Node.js (Express) hoặc Python (FastAPI/Flask).\n• Nắm vững kiến thức về Git workflow, cấu trúc dữ liệu và tối ưu truy vấn SQL.`,
    benefits: `• Thu nhập cạnh tranh 15 - 22 triệu + Thưởng nóng theo hiệu quả dự án.\n• Review lương định kỳ 2 lần/năm theo năng lực thực tế.\n• Được cấp Macbook Pro hoặc thiết bị làm việc cấu hình mạnh theo yêu cầu.`,
    mustHave: ['ReactJS (Hooks, Redux/Zustand)', 'Node.js hoặc Python FastAPI', 'MySQL hoặc MongoDB', 'Git'],
    niceToHave: ['Docker và CI/CD', 'Tailwind CSS', 'TypeScript'],
    minExperienceYears: 1,
    status: 'Active'
  },
  {
    id: 1,
    slug: 'chuyen-vien-ke-toan-tai-chinh-1',
    title: 'Chuyên viên Kế toán & Tài chính',
    department: 'Kế toán',
    employmentType: 'Toàn thời gian',
    location: 'TP.HCM',
    salaryRange: '14-18 triệu',
    headcount: 2,
    deadline: '15/12/2026',
    applicantCount: 5,
    hrInCharge: 'HR',
    description: `• Thực hiện hạch toán các nghiệp vụ kinh tế phát sinh, lập báo cáo tài chính và báo cáo thuế theo quy định.\n• Kiểm soát thu - chi, theo dõi công nợ khách hàng, đối soát dòng tiền và lập kế hoạch ngân sách quý.\n• Làm việc với cơ quan thuế, ngân hàng và các đối tác kiểm toán độc lập.`,
    requirements: `• Tốt nghiệp Đại học chuyên ngành Kế toán, Kiểm toán, Tài chính Ngân hàng.\n• Tối thiểu 2 năm kinh nghiệm làm việc ở vị trí Kế toán tổng hợp.\n• Thành thạo phần mềm MISA, Excel nâng cao. Tỉ mỉ, trung thực và cẩn trọng trong công việc.`,
    benefits: `• Mức lương 14 - 18 triệu + Thưởng KPI tài chính và lương tháng 13.\n• Chế độ bảo hiểm cao cấp, khám sức khỏe tổng quát định kỳ.\n• Môi trường làm việc chuẩn mực, chế độ đãi ngộ ổn định và lâu dài.`,
    mustHave: ['Tốt nghiệp Đại học chuyên ngành Kế toán / Tài chính', 'Lập báo cáo tài chính và báo cáo thuế', 'Thành thạo MISA và Excel nâng cao'],
    niceToHave: ['Kinh nghiệm kế toán tổng hợp', 'Am hiểu chuẩn mực VAS/IFRS'],
    minExperienceYears: 2,
    status: 'Active'
  },
  {
    id: 5,
    slug: 'marketing-executive-content-creator-5',
    title: 'Marketing Executive & Content Creator',
    department: 'Marketing',
    employmentType: 'Toàn thời gian',
    location: 'TP.HCM',
    salaryRange: '12-18 triệu',
    headcount: 5,
    deadline: '20/11/2026',
    applicantCount: 8,
    hrInCharge: 'HR',
    description: `• Lên ý tưởng và sáng tạo nội dung truyền thông đa kênh: Facebook, TikTok, LinkedIn, YouTube.\n• Trực tiếp sản xuất hình ảnh, video ngắn bắt trend và tổ chức các sự kiện hội thảo trực tuyến.\n• Quản trị các chiến dịch quảng cáo kỹ thuật số, tối ưu hóa tỷ lệ chuyển đổi và mở rộng thương hiệu.`,
    requirements: `• Có từ 1 năm kinh nghiệm trở lên trong lĩnh vực Content, Sáng tạo nội dung hoặc Digital Marketing.\n• Có khiếu thẩm mỹ tốt, sử dụng thành thạo Canva, CapCut hoặc Photoshop/Premiere cơ bản.\n• Năng động, nhạy bén xu hướng xã hội và có khả năng viết lách cuốn hút.`,
    benefits: `• Mức lương 12 - 18 triệu + Thưởng % doanh số chiến dịch Marketing.\n• Được tự do phát huy ý tưởng sáng tạo trong môi trường Gen Z năng động.\n• Tham gia các khóa học nâng cao chuyên môn được công ty tài trợ 100%.`,
    mustHave: ['Kinh nghiệm Digital Marketing / Content', 'Lên kế hoạch và triển khai chiến dịch đa kênh', 'Đo lường hiệu quả chiến dịch (ROI, CTR, CPC)'],
    niceToHave: ['Canva, CapCut hoặc Premiere', 'Viết kịch bản video viral'],
    minExperienceYears: 1,
    status: 'Active'
  }
];

function parseStringArray(raw: any): string[] {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x).trim()).filter(Boolean);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((x) => String(x).trim()).filter(Boolean);
      }
    } catch {}
  }
  return [];
}

export function normalizeJob(raw: any): JobPosting {
  return {
    id: Number(raw.id),
    slug: raw.slug || `job-${raw.id}`,
    title: raw.title || 'Vị trí tuyển dụng',
    department: raw.department || 'Phòng IT',
    employmentType: raw.employmentType || raw.employment_type || 'Toàn thời gian',
    location: raw.location || 'Đà Nẵng',
    salaryRange: raw.salaryRange || raw.salary_range || 'Thỏa thuận',
    headcount: Number(raw.headcount || 1),
    deadline: raw.deadline ? String(raw.deadline) : '31/12/2026',
    applicantCount: Number(raw.applicantCount ?? raw.applicant_count ?? 0),
    hrInCharge: raw.hrInCharge || raw.hr_in_charge || 'HR',
    description: raw.description || '',
    requirements: raw.requirements || '',
    benefits: raw.benefits || '',
    mustHave: parseStringArray(raw.mustHave ?? raw.must_have),
    niceToHave: parseStringArray(raw.niceToHave ?? raw.nice_to_have),
    minExperienceYears: Math.max(0, Number(raw.minExperienceYears ?? raw.min_experience_years ?? 0)),
    status: (raw.status === 'Active' || raw.status === 'Draft') ? raw.status : 'Draft',
  };
}

function extractJobErr(err: any, fallback: string): Error {
  const detail = err?.response?.data?.detail;
  if (Array.isArray(detail)) {
    return new Error(detail.map((d: any) => d.msg).join('; '));
  }
  return new Error(typeof detail === 'string' ? detail : fallback);
}

export const JobModel = {
  getLocalJobs(): JobPosting[] {
    return [];
  },

  saveLocalJobs(_jobs: JobPosting[], _emitEvent: boolean = true) {
    // Không lưu tin tuyển dụng giả vào localStorage
  },

  async getJobs(): Promise<JobPosting[]> {
    try {
      const res = await apiClient.get('/jobs/all', { timeout: 5000 });
      if (res.data?.data && Array.isArray(res.data.data)) {
        const dbJobs = res.data.data.map(normalizeJob);
        return dbJobs.sort((a: JobPosting, b: JobPosting) => b.id - a.id);
      }
      return [];
    } catch (err: any) {
      throw extractJobErr(err, 'Không thể tải danh sách tin tuyển dụng từ máy chủ.');
    }
  },

  async getJobBySlug(slug: string): Promise<JobPosting | null> {
    try {
      const res = await apiClient.get(`/jobs/${slug}`, { timeout: 5000 });
      if (res.data?.data) {
        return normalizeJob(res.data.data);
      }
      return null;
    } catch (err: any) {
      if (err?.response?.status === 404) {
        return null;
      }
      throw extractJobErr(err, 'Không thể tải chi tiết tin tuyển dụng.');
    }
  },

  async createJob(newJob: Partial<JobPosting>): Promise<JobPosting> {
    const mustHave = (newJob.mustHave || []).map((x) => x.trim()).filter(Boolean);
    const niceToHave = (newJob.niceToHave || []).map((x) => x.trim()).filter(Boolean);
    const minExp = Math.max(0, Number(newJob.minExperienceYears ?? 0));

    try {
      const res = await apiClient.post(
        '/jobs/',
        {
          title: newJob.title?.trim() || 'Vị trí tuyển dụng mới',
          department: newJob.department || 'Phòng IT',
          employment_type: newJob.employmentType || 'Toàn thời gian',
          location: newJob.location || 'Đà Nẵng',
          salary_range: newJob.salaryRange || '15-22 triệu',
          headcount: newJob.headcount || 3,
          deadline: newJob.deadline || '31/12/2026',
          description: newJob.description || '',
          requirements: newJob.requirements || '',
          benefits: newJob.benefits || '',
          must_have: mustHave,
          nice_to_have: niceToHave,
          min_experience_years: minExp,
          status: newJob.status || 'Draft',
        },
        { timeout: 6000 }
      );
      if (res.data?.data) {
        return normalizeJob(res.data.data);
      }
      return normalizeJob({
        ...newJob,
        id: res.data?.id || 0,
        slug: res.data?.slug || '',
        mustHave,
        niceToHave,
        minExperienceYears: minExp,
      });
    } catch (err: any) {
      throw extractJobErr(err, 'Không thể tạo tin tuyển dụng.');
    }
  },

  async updateJob(id: number, updatedData: Partial<JobPosting>): Promise<JobPosting | null> {
    const mustHave = (updatedData.mustHave || []).map((x) => x.trim()).filter(Boolean);
    const niceToHave = (updatedData.niceToHave || []).map((x) => x.trim()).filter(Boolean);
    const minExp = Math.max(0, Number(updatedData.minExperienceYears ?? 0));

    try {
      const res = await apiClient.put(
        `/jobs/${id}`,
        {
          title: updatedData.title,
          department: updatedData.department,
          employment_type: updatedData.employmentType,
          location: updatedData.location,
          salary_range: updatedData.salaryRange,
          headcount: updatedData.headcount,
          deadline: updatedData.deadline,
          description: updatedData.description,
          requirements: updatedData.requirements,
          benefits: updatedData.benefits,
          must_have: mustHave,
          nice_to_have: niceToHave,
          min_experience_years: minExp,
          status: updatedData.status,
        },
        { timeout: 6000 }
      );
      return res.data?.data ? normalizeJob(res.data.data) : normalizeJob({ id, ...updatedData, mustHave, niceToHave, minExperienceYears: minExp });
    } catch (err: any) {
      throw extractJobErr(err, 'Không thể cập nhật tin tuyển dụng.');
    }
  },

  async toggleJobStatus(id: number): Promise<JobPosting | null> {
    try {
      const res = await apiClient.patch(`/jobs/${id}/toggle-status`, null, { timeout: 5000 });
      return res.data?.data ? normalizeJob(res.data.data) : null;
    } catch (err: any) {
      throw extractJobErr(err, 'Không thể đổi trạng thái tin tuyển dụng.');
    }
  },

  async deleteJob(id: number): Promise<boolean> {
    try {
      await apiClient.delete(`/jobs/${id}`, { timeout: 5000 });
      return true;
    } catch (err: any) {
      throw extractJobErr(err, 'Không thể xóa tin tuyển dụng.');
    }
  },

  async submitApplication(
    slug: string,
    appForm: JobApplicationForm,
    currentJob?: JobPosting
  ): Promise<{ success: boolean; aiError?: boolean; message?: string }> {
    const job = currentJob || (await JobModel.getJobBySlug(slug));
    if (!job) {
      throw new Error('Không tìm thấy tin tuyển dụng hợp lệ');
    }

    if (!appForm.cvFile) {
      throw new Error('Vui lòng đính kèm tệp CV (PDF hoặc ảnh PNG, JPG, JPEG, WEBP)');
    }

    const formData = new FormData();
    formData.append('file', appForm.cvFile);
    formData.append('job_id', String(job.id));
    formData.append('full_name', appForm.fullName.trim());
    formData.append('email', appForm.email.trim());
    formData.append('phone', (appForm.phone || '').trim());
    formData.append('portfolio_url', (appForm.portfolioUrl || '').trim());

    try {
      const res = await apiClient.post('/candidates/upload-cv-with-ai', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 60000,
      });

      return {
        success: Boolean(res.data?.success),
        aiError: Boolean(res.data?.ai_error),
        message: res.data?.message,
      };
    } catch (err: any) {
      const status = err?.response?.status;
      const detail = err?.response?.data?.detail;
      if (status === 413) {
        throw new Error(
          typeof detail === 'string' && detail.trim()
            ? detail
            : 'Dung lượng tệp CV vượt quá giới hạn cho phép (tối đa 5MB).'
        );
      }
      if (status === 429) {
        throw new Error(
          typeof detail === 'string' && detail.trim()
            ? detail
            : 'Bạn đã nộp quá nhiều hồ sơ trong 1 giờ. Vui lòng thử lại sau.'
        );
      }
      if (status === 400 || status === 422) {
        throw new Error(
          typeof detail === 'string' && detail.trim()
            ? detail
            : 'Tệp CV không hợp lệ. Chỉ chấp nhận PDF hoặc ảnh thật (JPG, PNG, WEBP).'
        );
      }
      throw extractJobErr(err, 'Có lỗi xảy ra khi nộp hồ sơ. Vui lòng thử lại!');
    }
  },
};
