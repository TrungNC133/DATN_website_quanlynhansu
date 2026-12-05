import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Candidate, CandidateFilterCriteria, CandidateStatus } from '../types/candidate.types';
import { CandidateModel, HireCandidateResult, MOCK_CANDIDATES } from '../models/candidate.model';
import { DepartmentModel, DEPARTMENTS_LIST } from '../models/department.model';
import { Department } from '../types/department.types';
import { DepartmentTabItem } from '../views/components/recruitment/DepartmentRecruitmentTabs';
import { ToastMessage } from '../views/components/common/Toast';
import { InterviewModel } from '../models/interview.model';
import { InterviewFormInput } from '../types/interview.types';

const initialFilters: CandidateFilterCriteria = {
  searchName: '',
  appliedPosition: '',
  skillQuery: '',
  minSkillCount: 0,
  minExp: 0,
  status: 'Tất cả trạng thái',
  aiAssistant: false,
  topK: 0,
  showRejected: true, // Mặc định hiển thị đầy đủ ứng viên vừa nộp (kể cả không đạt để HR nhìn thấy ngay)
  showHired: true, // Mặc định hiển thị ứng viên đã tuyển dụng
};

/**
 * Thuật toán kiểm tra so khớp phòng ban thông minh (hỗ trợ từ khóa tiếng Việt / viết tắt / phân loại)
 */
export const isCandidateInDepartment = (candidateDept?: string, targetDeptId?: string): boolean => {
  if (!targetDeptId || targetDeptId === 'Tất cả') return true;
  if (!candidateDept) return false;

  const c = candidateDept.trim().toLowerCase();
  const t = targetDeptId.trim().toLowerCase();

  if (c === t) return true;

  // Xóa tiền tố "phòng", "bộ phận", "phòng ban" để so sánh cốt lõi
  const cleanC = c.replace(/^(phòng\s+ban|phòng|bộ\s+phận)\s+/i, '').trim();
  const cleanT = t.replace(/^(phòng\s+ban|phòng|bộ\s+phận)\s+/i, '').trim();

  if (cleanC === cleanT) return true;
  if (cleanC.includes(cleanT) || cleanT.includes(cleanC)) return true;

  // 1. Nhóm IT / Dev / Lập trình / Kỹ thuật viên IT
  const itKeys = ['it', 'dev', 'developer', 'công nghệ', 'lập trình', 'phần mềm', 'kỹ thuật viên it'];
  if (itKeys.some((k) => cleanC.includes(k)) && itKeys.some((k) => cleanT.includes(k))) return true;

  // 2. Nhóm Kế toán / Tài chính
  const accKeys = ['kế toán', 'tài chính', 'thuế', 'kt'];
  if (accKeys.some((k) => cleanC.includes(k)) && accKeys.some((k) => cleanT.includes(k))) return true;

  // 3. Nhóm Marketing / Truyền thông
  const mktKeys = ['marketing', 'truyền thông', 'quảng cáo', 'mkt'];
  if (mktKeys.some((k) => cleanC.includes(k)) && mktKeys.some((k) => cleanT.includes(k))) return true;

  // 4. Nhóm Design / Thiết kế
  const dsgKeys = ['design', 'thiết kế', 'đồ họa', 'ui/ux', 'dsg'];
  if (dsgKeys.some((k) => cleanC.includes(k)) && dsgKeys.some((k) => cleanT.includes(k))) return true;

  // 5. Nhóm Kinh doanh / Sale / Bán hàng
  const saleKeys = ['kinh doanh', 'sale', 'sales', 'bán hàng', 'koc', 'kol', 'kd'];
  if (saleKeys.some((k) => cleanC.includes(k)) && saleKeys.some((k) => cleanT.includes(k))) return true;

  // 6. Nhóm Nhân sự / HR / Tuyển dụng
  const hrKeys = ['nhân sự', 'hr', 'tuyển dụng', 'ns'];
  if (hrKeys.some((k) => cleanC.includes(k)) && hrKeys.some((k) => cleanT.includes(k))) return true;

  // 7. Nhóm Kỹ thuật phần cứng / Vận hành
  const techKeys = ['kỹ thuật', 'bảo trì', 'vận hành'];
  if (techKeys.some((k) => cleanC.includes(k)) && techKeys.some((k) => cleanT.includes(k))) return true;

  return false;
};

export function useRecruitmentController() {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [departmentList, setDepartmentList] = useState<Department[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [filters, setFilters] = useState<CandidateFilterCriteria>(initialFilters);
  const [selectedDepartment, setSelectedDepartment] = useState<string>('Tất cả');
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Phân trang
  const [rowsPerPage, setRowsPerPage] = useState<number>(20);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Modal Chi tiết & Chấm lại (Re-score)
  const [selectedCandidate, setSelectedCandidate] = useState<Candidate | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState<boolean>(false);
  const [isRescoring, setIsRescoring] = useState<boolean>(false);
  const [rescoringCandidateId, setRescoringCandidateId] = useState<number | string | null>(null);

  // Modal Chỉnh sửa thủ công
  const [isEditOpen, setIsEditOpen] = useState<boolean>(false);

  // Modal Lên lịch phỏng vấn (Prompt Bước 3)
  const [isScheduleOpen, setIsScheduleOpen] = useState<boolean>(false);
  const [candidateForSchedule, setCandidateForSchedule] = useState<Candidate | null>(null);

  // Modal xác nhận Duyệt / Tuyển dụng & hiển thị mật khẩu tạm 1 lần
  const [candidateToHire, setCandidateToHire] = useState<Candidate | null>(null);
  const [isHiring, setIsHiring] = useState<boolean>(false);
  const [hireError, setHireError] = useState<string | null>(null);
  const [hireResult, setHireResult] = useState<HireCandidateResult | null>(null);

  // AI Semantic Evaluation state
  const [isAiEvaluating, setIsAiEvaluating] = useState<boolean>(false);
  const [aiProgress, setAiProgress] = useState<number>(0);
  const [aiBatchStats, setAiBatchStats] = useState<{
    processed: number;
    succeeded: number;
    failed: number;
    remaining: number;
    skippedNoCv: number;
  } | null>(null);
  const stopAiBatchRef = useRef<boolean>(false);
  // Trạng thái bật/tắt sắp xếp AI (Mặc định false: người nộp sau lên đầu; khi true: ứng viên tốt nhất trở xuống)
  const [isAiSorted, setIsAiSorted] = useState<boolean>(false);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = Date.now().toString();
    setToast({ id, message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4000);
  }, []);

  // Tải danh sách phòng ban từ Database
  const fetchDepartments = useCallback(async () => {
    try {
      const data = await DepartmentModel.getDepartments();
      if (data && data.length > 0) {
        setDepartmentList(data);
      }
    } catch {
      // Fallback nếu có lỗi mạng
    }
  }, []);

  // Tải danh sách ứng viên
  const fetchCandidates = useCallback(async () => {
    setLoading(true);
    try {
      const data = await CandidateModel.getCandidates();
      setCandidates(data);
    } catch {
      setCandidates(MOCK_CANDIDATES);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCandidates();
    fetchDepartments();

    // Tự động đồng bộ ứng viên khi có hồ sơ mới nộp từ Landing Page ở tab khác hoặc khi quay lại trang
    const handleSync = () => {
      fetchCandidates();
      fetchDepartments();
    };
    window.addEventListener('storage', handleSync);
    window.addEventListener('focus', handleSync);
    return () => {
      window.removeEventListener('storage', handleSync);
      window.removeEventListener('focus', handleSync);
    };
  }, [fetchCandidates, fetchDepartments]);

  // Tự động Polling cập nhật kết quả chấm điểm AI theo thời gian thực khi có hồ sơ đang ở trạng thái "Đang chấm"
  useEffect(() => {
    const hasPendingScoring = candidates.some(
      (c) => c.aiStatus === 'Đang chấm' || (c as any).ai_status === 'Đang chấm'
    );

    if (!hasPendingScoring) return;

    const intervalId = setInterval(() => {
      CandidateModel.getCandidates().then((data) => {
        if (data && data.length > 0) {
          setCandidates(data);
        }
      }).catch(() => {});
    }, 2000);

    return () => clearInterval(intervalId);
  }, [candidates]);

  // Cập nhật trường lọc
  const handleFilterChange = (field: keyof CandidateFilterCriteria, value: any) => {
    setFilters((prev) => ({ ...prev, [field]: value }));
    setCurrentPage(1);
  };

  // Bật/tắt Ẩn/Hiện ứng viên không đạt
  const toggleShowRejected = () => {
    setFilters((prev) => ({ ...prev, showRejected: !prev.showRejected }));
    setCurrentPage(1);
  };

  // Bật/tắt Ẩn/Hiện ứng viên đã tuyển dụng
  const toggleShowHired = () => {
    setFilters((prev) => ({
      ...prev,
      showHired: prev.showHired === undefined ? false : !prev.showHired,
    }));
    setCurrentPage(1);
  };

  // Cập nhật trạng thái ứng viên (Duyệt mở modal xác nhận, các trạng thái khác gọi API trực tiếp)
  const handleUpdateStatus = async (id: number | string, newStatus: CandidateStatus) => {
    const cand = candidates.find((c) => c.id.toString() === id.toString()) || selectedCandidate;

    if (newStatus === 'Đã tuyển dụng') {
      if (cand) {
        setCandidateToHire(cand);
        setHireError(null);
        setHireResult(null);
      }
      return;
    }

    try {
      await CandidateModel.updateStatus(id, newStatus);
      setCandidates((prev) =>
        prev.map((c) => (c.id.toString() === id.toString() ? { ...c, status: newStatus } : c))
      );
      if (selectedCandidate && selectedCandidate.id.toString() === id.toString()) {
        setSelectedCandidate((prev) => (prev ? { ...prev, status: newStatus } : null));
      }
      showToast(`Đã cập nhật trạng thái ứng viên: ${newStatus}`);
    } catch (err: any) {
      showToast(err?.message || 'Không thể cập nhật trạng thái ứng viên', 'error');
    }
  };

  // Xác nhận tuyển dụng trong HireConfirmModal (chống bấm đúp bằng isHiring)
  const handleConfirmHire = async (startDate: string, probationSalary: number) => {
    if (!candidateToHire || isHiring) return;
    setIsHiring(true);
    setHireError(null);
    try {
      const res = await CandidateModel.updateStatus(candidateToHire.id, 'Đã tuyển dụng', {
        start_date: startDate,
        probation_salary: probationSalary,
      });
      setHireResult(res);
      setCandidates((prev) =>
        prev.map((c) =>
          c.id.toString() === candidateToHire.id.toString() ? { ...c, status: 'Đã tuyển dụng' } : c
        )
      );
      if (selectedCandidate && selectedCandidate.id.toString() === candidateToHire.id.toString()) {
        setSelectedCandidate((prev) => (prev ? { ...prev, status: 'Đã tuyển dụng' } : null));
      }
      if (res.already_hired) {
        showToast('Ứng viên này đã được tuyển trước đó.', 'info');
      } else {
        showToast('Tuyển dụng thành công! Đã tạo hồ sơ nhân sự, hợp đồng và tài khoản.');
      }
      fetchCandidates();
    } catch (err: any) {
      const msg = err?.message || 'Không thể tuyển dụng ứng viên. Vui lòng thử lại.';
      setHireError(msg);
      showToast(msg, 'error');
    } finally {
      setIsHiring(false);
    }
  };

  const handleCloseHireModal = () => {
    if (isHiring) return;
    setCandidateToHire(null);
    setHireError(null);
    setHireResult(null);
  };

  // Mở Popup Chi tiết ứng viên & Kết quả chấm AI
  const handleOpenDetail = (candidate: Candidate) => {
    setSelectedCandidate(candidate);
    setIsDetailOpen(true);
  };

  const handleCloseDetail = () => {
    setIsDetailOpen(false);
  };

  // Mở Popup Chỉnh sửa thông tin ứng viên thủ công
  const handleOpenEdit = (candidate: Candidate) => {
    setSelectedCandidate(candidate);
    setIsEditOpen(true);
  };

  const handleCloseEdit = () => {
    setIsEditOpen(false);
  };

  // Chấm lại CV bằng AI (Re-score) - Chỉ gọi backend, không bịa điểm khi lỗi
  const handleRescore = async (candidateId: number | string) => {
    setIsRescoring(true);
    setRescoringCandidateId(candidateId);
    try {
      const result = await CandidateModel.reScoreCandidateWithAI(candidateId);
      if (result.candidate) {
        setCandidates((prev) =>
          prev.map((c) => (c.id.toString() === candidateId.toString() ? result.candidate! : c))
        );
        if (selectedCandidate?.id.toString() === candidateId.toString()) {
          setSelectedCandidate(result.candidate);
        }
      }
      if (result.aiError) {
        showToast(result.message || 'Chấm điểm AI thất bại, vui lòng chấm lại', 'error');
      } else {
        showToast(`AI đã chấm lại thành công! Điểm mới: ${result.candidate?.aiScore}%`, 'success');
      }
    } catch (err: any) {
      showToast(err?.message || 'Có lỗi xảy ra khi chấm lại bằng AI. Vui lòng thử lại!', 'error');
    } finally {
      setIsRescoring(false);
      setRescoringCandidateId(null);
    }
  };

  // Lưu thông tin ứng viên khi HR cập nhật thủ công
  const handleSaveEdit = async (candidateId: number | string, updatedData: Partial<Candidate>) => {
    try {
      await CandidateModel.updateCandidateManual(candidateId, updatedData);
      setCandidates((prev) =>
        prev.map((c) => (c.id.toString() === candidateId.toString() ? { ...c, ...updatedData } : c))
      );
      if (selectedCandidate?.id.toString() === candidateId.toString()) {
        setSelectedCandidate((prev) => (prev ? { ...prev, ...updatedData } : null));
      }
      showToast('Cập nhật thông tin ứng viên thành công!');
      setIsEditOpen(false);
    } catch (err: any) {
      showToast(err?.message || 'Có lỗi xảy ra khi cập nhật hồ sơ', 'error');
    }
  };

  // Xóa ứng viên
  const handleDeleteCandidate = async (id: number | string) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa hồ sơ ứng viên này?')) return;
    await CandidateModel.deleteCandidate(id);
    setCandidates((prev) => prev.filter((c) => c.id !== id));
  };

  // Lên lịch phỏng vấn (Prompt Bước 3)
  const handleOpenSchedule = (cand: Candidate) => {
    setCandidateForSchedule(cand);
    setIsScheduleOpen(true);
  };

  const handleCloseSchedule = () => {
    setIsScheduleOpen(false);
    setCandidateForSchedule(null);
  };

  const handleSaveSchedule = async (data: InterviewFormInput) => {
    try {
      await InterviewModel.createInterview(data);
      showToast(`Đã lên lịch phỏng vấn cho ${data.candidateName} và gửi thông báo mockup đến ${data.candidateEmail}!`);
      setIsScheduleOpen(false);
      setCandidateForSchedule(null);
    } catch {
      showToast('Có lỗi xảy ra khi lưu lịch phỏng vấn');
    }
  };

  // Chạy AI Semantic Evaluation thật theo lô 5 CV/lần gọi backend Gemini, cập nhật tiến độ thực tế
  const handleRunAiEvaluation = async () => {
    if (isAiEvaluating) return;
    setIsAiEvaluating(true);
    stopAiBatchRef.current = false;
    setAiProgress(5);

    let totalProcessed = 0;
    let totalSucceeded = 0;
    let totalFailed = 0;
    let lastSkippedNoCv = 0;

    try {
      while (!stopAiBatchRef.current) {
        const res = await CandidateModel.evaluateBatchWithAI({
          force: false,
          department: selectedDepartment !== 'Tất cả' ? selectedDepartment : undefined,
          limit: 5,
        });
        totalProcessed += res.processed;
        totalSucceeded += res.succeeded;
        totalFailed += res.failed;
        lastSkippedNoCv = res.skipped_no_cv;

        const denom = Math.max(1, totalProcessed + res.remaining);
        const pct = res.remaining === 0 ? 100 : Math.min(99, Math.round((totalProcessed / denom) * 100));
        setAiProgress(pct);
        setAiBatchStats({
          processed: totalProcessed,
          succeeded: totalSucceeded,
          failed: totalFailed,
          remaining: res.remaining,
          skippedNoCv: lastSkippedNoCv,
        });

        const fresh = await CandidateModel.getCandidates();
        setCandidates(fresh);

        if (res.remaining <= 0 || res.processed === 0) {
          break;
        }
      }

      setIsAiSorted(true);
      setCurrentPage(1);
      if (totalProcessed === 0) {
        showToast(
          lastSkippedNoCv > 0
            ? `Tất cả hồ sơ có CV đã được AI chấm điểm (${lastSkippedNoCv} hồ sơ thiếu CV/tin tuyển). Đã bật xếp hạng AI.`
            : 'Tất cả hồ sơ hợp lệ đã được AI chấm điểm. Đã bật xếp hạng từ cao xuống thấp!',
          'info'
        );
      } else {
        showToast(
          `AI Semantic đã chấm xong ${totalSucceeded} hồ sơ${totalFailed > 0 ? `, ${totalFailed} lỗi` : ''}. Đã xếp hạng điểm cao nhất lên đầu!`,
          totalFailed > 0 ? 'info' : 'success'
        );
      }
    } catch (err: any) {
      showToast(err?.message || 'Lỗi khi chạy đánh giá AI (Semantic).', 'error');
    } finally {
      setIsAiEvaluating(false);
      setAiProgress(0);
    }
  };

  const handleStopAiEvaluation = () => {
    stopAiBatchRef.current = true;
  };

  // 1. DANH SÁCH TABS PHÒNG BAN: CHỈ HIỂN THỊ KHI PHÒNG BAN CÓ ỨNG VIÊN (count > 0)
  // Phòng ban nào có ứng viên nộp hồ sơ thì mới hiện, không có ứng viên thì ẩn đi
  const departmentTabs = useMemo<DepartmentTabItem[]>(() => {
    // Tập hợp danh sách phòng ban chuẩn
    const coreDepts = [
      { id: 'Phòng IT', name: 'Phòng IT / Dev' },
      { id: 'Kế toán', name: 'Phòng Kế toán' },
      { id: 'Marketing', name: 'Phòng Marketing' },
      { id: 'Design', name: 'Phòng Design' },
      { id: 'Kinh doanh', name: 'Phòng Kinh doanh / Sale' },
      { id: 'Nhân sự', name: 'Phòng Nhân sự' },
    ];

    const tabMap = new Map<string, DepartmentTabItem>();

    // 1. Kiểm tra các nhóm phòng ban chuẩn xem có ứng viên không (chỉ hiện khi count > 0)
    coreDepts.forEach((cd) => {
      const count = candidates.filter((c) => isCandidateInDepartment(c.department, cd.id)).length;
      if (count > 0) {
        tabMap.set(cd.id, {
          id: cd.id,
          name: cd.name,
          count,
        });
      }
    });

    // 2. Kiểm tra bất kỳ phòng ban nào khác có trong hồ sơ ứng viên (chỉ hiện khi count > 0)
    candidates.forEach((c) => {
      const rawDept = c.department?.trim();
      if (!rawDept) return;
      const alreadyHandled = Array.from(tabMap.keys()).some((k) => isCandidateInDepartment(rawDept, k));
      if (!alreadyHandled) {
        const count = candidates.filter((cand) => isCandidateInDepartment(cand.department, rawDept)).length;
        if (count > 0) {
          tabMap.set(rawDept, {
            id: rawDept,
            name: rawDept.toLowerCase().startsWith('phòng') ? rawDept : `Phòng ${rawDept}`,
            count,
          });
        }
      }
    });

    const activeTabs = Array.from(tabMap.values());

    // Tab "Tất cả phòng ban" luôn ở đầu
    return [
      { id: 'Tất cả', name: 'Tất cả phòng ban', count: candidates.length },
      ...activeTabs,
    ];
  }, [candidates]);

  // Object Record lưu số lượng tương thích ngược
  const departmentCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    departmentTabs.forEach((tab) => {
      counts[tab.id] = tab.count;
    });
    return counts;
  }, [departmentTabs]);

  // Lọc danh sách ứng viên động 100%
  const filteredCandidates = useMemo(() => {
    const list = candidates.filter((item: Candidate) => {
      // 0. Lọc theo Phòng ban tuyển dụng được chọn ở Tabs (Hoàn toàn tự động so khớp theo phòng ban)
      if (selectedDepartment && selectedDepartment !== 'Tất cả') {
        if (!isCandidateInDepartment(item.department, selectedDepartment)) {
          return false;
        }
      }

      // 1. Tên nhân sự
      if (filters.searchName) {
        if (!item.fullName.toLowerCase().includes(filters.searchName.toLowerCase())) return false;
      }
      // 2. Vị trí ứng tuyển
      if (filters.appliedPosition) {
        if (!item.appliedPosition.toLowerCase().includes(filters.appliedPosition.toLowerCase())) return false;
      }
      // 3. Lọc kỹ năng (chuỗi "CSS,html")
      if (filters.skillQuery) {
        const querySkills = filters.skillQuery
          .toLowerCase()
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

        if (querySkills.length > 0) {
          const itemSkillsLower = item.skills.map((s) => s.toLowerCase());
          const hasMatch = querySkills.some((qs) =>
            itemSkillsLower.some((is) => is.includes(qs))
          );
          if (!hasMatch) return false;
        }
      }
      // 4. Số kỹ năng tối thiểu (ô nhập số trong cột Kỹ năng)
      if (filters.minSkillCount > 0 && item.skills.length < filters.minSkillCount) {
        return false;
      }
      // 5. Kinh nghiệm tối thiểu (ô nhập số trong cột Kinh nghiệm)
      if (filters.minExp > 0 && item.experienceYears < filters.minExp) {
        return false;
      }
      // 6. Trạng thái (dropdown)
      const isUnder30 =
        item.aiScore !== undefined && item.aiScore !== null && Number(item.aiScore) < 30;
      const effectiveStatus = isUnder30 ? 'Không đạt tiêu chuẩn' : item.status;

      if (filters.status && filters.status !== 'Tất cả trạng thái') {
        if (effectiveStatus !== filters.status) return false;
      }
      // 7. Ẩn/Hiện ứng viên không đạt
      if (!filters.showRejected && effectiveStatus === 'Không đạt tiêu chuẩn') {
        return false;
      }
      // 8. Ẩn/Hiện ứng viên đã tuyển dụng
      if (filters.showHired === false && item.status === 'Đã tuyển dụng') {
        return false;
      }

      return true;
    });

    // Sắp xếp danh sách ứng viên (Mặc định: Người nộp sau lên đầu; Khi bật AI sort: có điểm AI xếp giảm dần, chưa có điểm đẩy xuống cuối)
    const sortedList = [...list].sort((a: Candidate, b: Candidate) => {
      if (isAiSorted) {
        const hasScoreA = a.aiScore !== undefined && a.aiScore !== null;
        const hasScoreB = b.aiScore !== undefined && b.aiScore !== null;

        // Ứng viên chưa có điểm (null) luôn bị đẩy xuống cuối danh sách
        if (hasScoreA !== hasScoreB) {
          return hasScoreA ? -1 : 1;
        }

        if (hasScoreA && hasScoreB) {
          const scoreA = Number(a.aiScore);
          const scoreB = Number(b.aiScore);
          if (scoreB !== scoreA) {
            return scoreB - scoreA;
          }
        }

        const isPotentialA = a.status === 'Ứng viên tiềm năng' ? 1 : 0;
        const isPotentialB = b.status === 'Ứng viên tiềm năng' ? 1 : 0;
        if (isPotentialB !== isPotentialA) {
          return isPotentialB - isPotentialA;
        }

        return Number(b.id) - Number(a.id);
      }

      // MẶC ĐỊNH: Người nào nộp sau thì lên đầu (STT 1)
      return Number(b.id) - Number(a.id);
    });

    if (isAiSorted && filters.topK > 0) {
      return sortedList.slice(0, filters.topK);
    }

    return sortedList;
  }, [candidates, filters, selectedDepartment, isAiSorted]);

  // Phân trang
  const paginatedCandidates = useMemo(() => {
    const start = (currentPage - 1) * rowsPerPage;
    return filteredCandidates.slice(start, start + rowsPerPage);
  }, [filteredCandidates, currentPage, rowsPerPage]);

  // 1. Biểu đồ số lượng ứng viên theo trạng thái (Tính toán 100% động theo kết quả lọc)
  const statusStats = useMemo(() => {
    const map: Record<string, number> = {};
    filteredCandidates.forEach((c: Candidate) => {
      map[c.status] = (map[c.status] || 0) + 1;
    });
    return Object.entries(map).map(([status, count]) => ({ status, count }));
  }, [filteredCandidates]);

  // 2. Biểu đồ tỷ lệ kỹ năng động
  const skillStats = useMemo(() => {
    const map: Record<string, number> = {};
    filteredCandidates.forEach((c: Candidate) => {
      c.skills.forEach((sk: string) => {
        const normalized = sk.trim();
        if (normalized) {
          map[normalized] = (map[normalized] || 0) + 1;
        }
      });
    });

    const palette = ['#0284c7', '#0d9488', '#eab308', '#ef4444', '#a855f7', '#16a34a', '#f97316', '#3b82f6'];
    return Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([skill, count], idx) => ({
        skill,
        count,
        color: palette[idx % palette.length],
      }));
  }, [filteredCandidates]);

  return {
    candidates: paginatedCandidates,
    totalCount: filteredCandidates.length,
    rawCount: candidates.length,
    loading,
    filters,
    selectedDepartment,
    setSelectedDepartment,
    departmentTabs,
    departmentCounts,
    currentPage,
    rowsPerPage,
    isAiEvaluating,
    aiProgress,
    aiBatchStats,
    isAiSorted,
    toggleAiSort: () => {
      setIsAiSorted((prev) => {
        const next = !prev;
        setCurrentPage(1);
        showToast(
          next
            ? 'Đã bật xếp hạng AI: Ứng viên tiềm năng từ cao xuống thấp!'
            : 'Đã tắt xếp hạng AI, quay về thứ tự mặc định (Người nộp sau lên đầu).'
        );
        return next;
      });
    },
    statusStats,
    skillStats,
    toast,
    setToast,
    selectedCandidate,
    isDetailOpen,
    isEditOpen,
    isScheduleOpen,
    candidateForSchedule,
    isRescoring,
    rescoringCandidateId,
    handleOpenDetail,
    handleCloseDetail,
    handleOpenEdit,
    handleCloseEdit,
    handleOpenSchedule,
    handleCloseSchedule,
    handleSaveSchedule,
    handleRescore,
    handleSaveEdit,
    setCurrentPage,
    setRowsPerPage,
    handleFilterChange,
    toggleShowRejected,
    toggleShowHired,
    handleUpdateStatus,
    candidateToHire,
    isHiring,
    hireError,
    hireResult,
    handleConfirmHire,
    handleCloseHireModal,
    handleDeleteCandidate,
    handleRunAiEvaluation,
    handleStopAiEvaluation,
    refreshData: fetchCandidates,
  };
}
