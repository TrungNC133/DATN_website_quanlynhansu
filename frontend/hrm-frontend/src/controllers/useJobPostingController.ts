import { useState, useEffect, useMemo, useCallback } from 'react';
import { JobPosting, JobFilterCriteria } from '../types/job.types';
import { JobModel, MOCK_JOBS } from '../models/job.model';
import { ToastMessage } from '../views/components/common/Toast';

const initialFormData: Partial<JobPosting> = {
  title: '',
  department: 'Phòng IT',
  employmentType: 'Toàn thời gian',
  location: 'Đà Nẵng',
  salaryRange: '15-22 triệu',
  headcount: 3,
  deadline: '31/12/2026',
  description: '',
  requirements: '',
  benefits: '',
  mustHave: [],
  niceToHave: [],
  minExperienceYears: 0,
  status: 'Draft',
};

export function useJobPostingController() {
  const [jobs, setJobs] = useState<JobPosting[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Bộ lọc
  const [filters, setFilters] = useState<JobFilterCriteria>({
    searchTerm: '',
    department: 'Tất cả',
    status: 'Tất cả',
  });

  // Modal tạo / sửa tin
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingJob, setEditingJob] = useState<JobPosting | null>(null);
  const [formData, setFormData] = useState<Partial<JobPosting>>(initialFormData);
  const [formError, setFormError] = useState<string>('');

  // Hiển thị Landing Page xem trước
  const [activeLandingJob, setActiveLandingJob] = useState<JobPosting | null>(null);

  const showToast = useCallback((message: string) => {
    const id = Date.now().toString();
    setToast({ id, message, type: 'success' });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3500);
  }, []);

  const fetchJobs = useCallback(async () => {
    setLoading(true);
    try {
      const data = await JobModel.getJobs();
      setJobs(data);
    } catch {
      setJobs(MOCK_JOBS);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchJobs();

    const handleStorageChange = (e: StorageEvent) => {
      if (!e.key || e.key === 'hrm_mock_jobs' || e.key === 'hrm_mock_candidates') {
        fetchJobs();
      }
    };

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('focus', fetchJobs);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('focus', fetchJobs);
    };
  }, [fetchJobs]);

  // Bật / Tắt công tắc đăng tin (Draft <-> Active)
  const handleToggleStatus = async (id: number) => {
    setJobs((prev) =>
      prev.map((j) => (j.id === id ? { ...j, status: j.status === 'Draft' ? 'Active' : 'Draft' } : j))
    );

    const updated = await JobModel.toggleJobStatus(id);
    if (updated) {
      setJobs((prev) => prev.map((j) => (j.id === id ? updated : j)));
      if (updated.status === 'Active') {
        showToast(`Đã kích hoạt tin "${updated.title}" & sinh link nộp CV công khai!`);
      } else {
        showToast(`Đã ẩn tin "${updated.title}" khỏi cổng tuyển dụng`);
      }
    }
  };

  // Mở modal tạo mới
  const handleOpenCreate = () => {
    setEditingJob(null);
    setFormData(initialFormData);
    setFormError('');
    setIsModalOpen(true);
  };

  // Mở modal chỉnh sửa
  const handleOpenEdit = (job: JobPosting) => {
    setEditingJob(job);
    setFormData({
      ...job,
      mustHave: Array.isArray(job.mustHave) ? [...job.mustHave] : [],
      niceToHave: Array.isArray(job.niceToHave) ? [...job.niceToHave] : [],
      minExperienceYears: job.minExperienceYears ?? 0,
    });
    setFormError('');
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingJob(null);
    setFormData(initialFormData);
    setFormError('');
  };

  // Validate dữ liệu giống Backend
  const validateJobForm = (data: Partial<JobPosting>): string | null => {
    if (!data.title?.trim()) {
      return 'Vui lòng nhập tiêu đề vị trí tuyển dụng.';
    }
    const rawMustHave = data.mustHave || [];
    if (rawMustHave.some((item) => !String(item).trim())) {
      return 'Các mục trong Yêu cầu bắt buộc (must-have) không được để trống.';
    }
    const cleanedMustHave = rawMustHave.map((s) => s.trim()).filter(Boolean);
    if (cleanedMustHave.length < 3) {
      return 'Yêu cầu bắt buộc (must-have) phải có tối thiểu 3 mục.';
    }
    if (cleanedMustHave.length > 15) {
      return 'Yêu cầu bắt buộc (must-have) tối đa 15 mục.';
    }
    const minExp = Number(data.minExperienceYears ?? 0);
    if (Number.isNaN(minExp) || minExp < 0) {
      return 'Số năm kinh nghiệm liên quan tối thiểu không được âm.';
    }
    return null;
  };

  // Lưu tin tuyển dụng (Tạo mới hoặc Cập nhật)
  const handleSaveJob = async () => {
    const errMsg = validateJobForm(formData);
    if (errMsg) {
      setFormError(errMsg);
      return;
    }

    setFormError('');
    try {
      if (editingJob) {
        const updated = await JobModel.updateJob(editingJob.id, formData);
        if (updated) {
          setJobs((prev) => prev.map((j) => (j.id === editingJob.id ? updated : j)));
          showToast('Cập nhật tin tuyển dụng thành công');
        }
      } else {
        const created = await JobModel.createJob(formData);
        setJobs((prev) => [created, ...prev]);
        showToast('Thêm mới tin tuyển dụng thành công');
      }
      handleCloseModal();
    } catch (err: any) {
      setFormError(err?.message || 'Không thể lưu tin tuyển dụng. Vui lòng kiểm tra lại dữ liệu.');
    }
  };

  // Xóa tin tuyển dụng
  const handleDeleteJob = async (id: number) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa tin tuyển dụng này?')) return;
    await JobModel.deleteJob(id);
    setJobs((prev) => prev.filter((j) => j.id !== id));
    showToast('Xóa tin tuyển dụng thành công');
  };

  // Sao chép Link nộp CV công khai
  const handleCopyLink = (job: JobPosting) => {
    const publicUrl = `${window.location.origin}/careers/${job.slug}`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(publicUrl);
    }
    showToast('Đã sao chép link nộp CV vào bộ nhớ tạm!');
  };

  // Mở trang Landing Page cho ứng viên ở Tab mới
  const handleOpenLandingPage = (job: JobPosting) => {
    const url = `/careers/${job.slug}`;
    window.open(url, '_blank');
  };

  const handleBackToAdmin = () => {
    setActiveLandingJob(null);
    fetchJobs();
  };

  const stats = useMemo(() => {
    const activeCount = jobs.filter((j) => j.status === 'Active').length;
    const draftCount = jobs.filter((j) => j.status === 'Draft').length;
    return { activeCount, draftCount };
  }, [jobs]);

  return {
    jobs,
    loading,
    toast,
    stats,
    filters,
    isModalOpen,
    editingJob,
    formData,
    formError,
    activeLandingJob,
    setToast,
    setFormData,
    setFormError,
    setFilters,
    handleToggleStatus,
    handleOpenCreate,
    handleOpenEdit,
    handleCloseModal,
    handleSaveJob,
    handleDeleteJob,
    handleCopyLink,
    handleOpenLandingPage,
    handleBackToAdmin,
    refreshData: fetchJobs,
  };
}
