import { useState, useEffect, useMemo, useCallback } from 'react';
import { InterviewSchedule, CalendarViewMode, InterviewStatus } from '../types/interview.types';
import { InterviewModel } from '../models/interview.model';
import { ToastMessage } from '../views/components/common/Toast';

export function useInterviewCalendarController() {
  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [interviews, setInterviews] = useState<InterviewSchedule[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Filters
  const [filterDepartment, setFilterDepartment] = useState<string>('Tất cả');
  const [filterType, setFilterType] = useState<string>('Tất cả');

  // Detail Modal
  const [selectedInterview, setSelectedInterview] = useState<InterviewSchedule | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState<boolean>(false);

  // Toast
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'info' | 'error' = 'success') => {
    const id = Date.now().toString();
    setToast({ id, message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3500);
  }, []);

  // Fetch interviews
  const fetchInterviews = useCallback(async () => {
    setLoading(true);
    try {
      const data = await InterviewModel.getInterviews();
      setInterviews(data);
    } catch {
      setInterviews(InterviewModel.getLocalInterviews());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInterviews();

    const handleCustomUpdate = () => {
      setInterviews(InterviewModel.getLocalInterviews());
    };

    window.addEventListener('interview_updated', handleCustomUpdate);
    window.addEventListener('storage', handleCustomUpdate);

    return () => {
      window.removeEventListener('interview_updated', handleCustomUpdate);
      window.removeEventListener('storage', handleCustomUpdate);
    };
  }, [fetchInterviews]);

  // Điều hướng lịch
  const goToToday = () => {
    setCurrentDate(new Date());
  };

  const goToPrevious = () => {
    setCurrentDate((prev) => {
      const d = new Date(prev);
      if (viewMode === 'month') {
        d.setMonth(d.getMonth() - 1);
      } else if (viewMode === 'week') {
        d.setDate(d.getDate() - 7);
      } else {
        d.setDate(d.getDate() - 1);
      }
      return d;
    });
  };

  const goToNext = () => {
    setCurrentDate((prev) => {
      const d = new Date(prev);
      if (viewMode === 'month') {
        d.setMonth(d.getMonth() + 1);
      } else if (viewMode === 'week') {
        d.setDate(d.getDate() + 7);
      } else {
        d.setDate(d.getDate() + 1);
      }
      return d;
    });
  };

  // Danh sách phỏng vấn sau khi lọc
  const filteredInterviews = useMemo(() => {
    return interviews.filter((item) => {
      if (filterDepartment !== 'Tất cả' && item.department !== filterDepartment) {
        return false;
      }
      if (filterType !== 'Tất cả' && item.interviewType !== filterType) {
        return false;
      }
      return true;
    });
  }, [interviews, filterDepartment, filterType]);

  // Thống kê nhanh
  const stats = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    const total = filteredInterviews.length;
    const todayCount = filteredInterviews.filter((i) => i.interviewDate === todayStr).length;
    const onlineCount = filteredInterviews.filter((i) => i.interviewType === 'Online').length;
    const offlineCount = filteredInterviews.filter((i) => i.interviewType === 'Trực tiếp').length;
    return { total, todayCount, onlineCount, offlineCount };
  }, [filteredInterviews]);

  // Xử lý mở/đóng modal chi tiết
  const handleOpenDetail = (interview: InterviewSchedule) => {
    setSelectedInterview(interview);
    setIsDetailOpen(true);
  };

  const handleCloseDetail = () => {
    setIsDetailOpen(false);
    setSelectedInterview(null);
  };

  // Cập nhật trạng thái
  const handleUpdateStatus = async (id: number | string, status: InterviewStatus) => {
    const updated = await InterviewModel.updateInterview(id, { status });
    if (updated) {
      setInterviews((prev) => prev.map((item) => (item.id === id ? { ...item, status } : item)));
      if (selectedInterview?.id === id) {
        setSelectedInterview({ ...selectedInterview, status });
      }
      showToast(`Đã chuyển trạng thái buổi phỏng vấn sang "${status}"`);
    }
  };

  // Xóa lịch
  const handleDeleteInterview = async (id: number | string) => {
    await InterviewModel.deleteInterview(id);
    setInterviews((prev) => prev.filter((item) => item.id !== id));
    showToast('Đã xóa lịch phỏng vấn');
  };

  return {
    currentDate,
    viewMode,
    setViewMode,
    interviews: filteredInterviews,
    allInterviews: interviews,
    loading,
    filterDepartment,
    setFilterDepartment,
    filterType,
    setFilterType,
    stats,
    selectedInterview,
    isDetailOpen,
    toast,
    setToast,
    goToToday,
    goToPrevious,
    goToNext,
    handleOpenDetail,
    handleCloseDetail,
    handleUpdateStatus,
    handleDeleteInterview,
    refreshData: fetchInterviews
  };
}

