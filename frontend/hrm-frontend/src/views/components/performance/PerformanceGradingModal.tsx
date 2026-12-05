import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Loader2,
  Lock,
  Save,
  Send,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import {
  EVALUATOR_TYPE_LABELS,
  PerformanceFormDetail,
  PerformanceModel,
  SCORE_SCALE_LABELS,
  previewTotalAndGrade,
} from '../../../models/performance.model';

interface PerformanceGradingModalProps {
  formId: number;
  /** Bắt buộc chỉ xem (vd: HR/Admin xem phiếu của nhóm khác) */
  forceReadOnly?: boolean;
  onClose: () => void;
  onSaved?: () => void;
}

const GRADE_BADGE_STYLES: Record<string, string> = {
  A: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  B: 'bg-blue-100 text-blue-800 border-blue-300',
  C: 'bg-amber-100 text-amber-800 border-amber-300',
  D: 'bg-rose-100 text-rose-800 border-rose-300',
};

export const PerformanceGradingModal: React.FC<PerformanceGradingModalProps> = ({
  formId,
  forceReadOnly = false,
  onClose,
  onSaved,
}) => {
  const [detail, setDetail] = useState<PerformanceFormDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [manualScores, setManualScores] = useState<Record<string, number>>({});
  const [strengths, setStrengths] = useState('');
  const [improvements, setImprovements] = useState('');

  const [savingDraft, setSavingDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [applyingAI, setApplyingAI] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  const loadDetail = async () => {
    setLoading(true);
    setErrorMsg(null);
    setActionError(null);
    try {
      const data = await PerformanceModel.getFormDetail(formId);
      setDetail(data);
      const initScores: Record<string, number> = {};
      if (data.scores && typeof data.scores === 'object') {
        Object.entries(data.scores).forEach(([k, v]) => {
          const num = Number(v);
          if (!Number.isNaN(num) && num >= 1 && num <= 5) {
            initScores[k] = num;
          }
        });
      }
      setManualScores(initScores);
      setStrengths(data.strengths || '');
      setImprovements(data.improvements || '');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không tải được chi tiết phiếu đánh giá.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDetail();
  }, [formId]);

  const isReadOnly = useMemo(() => {
    if (forceReadOnly) return true;
    if (!detail) return true;
    if (detail.period?.status !== 'Mở chấm') return true;
    if (detail.status === 'Đã nộp' || detail.status === 'Bỏ qua') return true;
    return false;
  }, [detail, forceReadOnly]);

  const preview = useMemo(() => {
    if (!detail) {
      return { totalScore: null, grade: null, gradeLabel: '', complete: false };
    }
    if (detail.status === 'Đã nộp' && detail.total_score !== null) {
      const matched = (detail.config?.grades || []).find((g) => g.grade === detail.grade);
      return {
        totalScore: detail.total_score,
        grade: detail.grade,
        gradeLabel: matched?.label || '',
        complete: true,
      };
    }
    return previewTotalAndGrade(
      detail.config?.criteria || [],
      manualScores,
      detail.attendance_score,
      detail.config?.grades || []
    );
  }, [detail, manualScores]);

  const minCommentLen = detail?.config?.comment_min_length ?? 10;
  const needsMandatoryComment = preview.grade === 'A' || preview.grade === 'D';

  const handleApplyAI = async () => {
    if (!detail || isReadOnly || applyingAI || savingDraft || submitting) return;
    setApplyingAI(true);
    setActionError(null);
    setSuccessMsg(null);
    try {
      const updated = await PerformanceModel.applyAISuggestionToDraft(detail.id);
      const nextScores: Record<string, number> = {};
      if (updated.scores && typeof updated.scores === 'object') {
        Object.entries(updated.scores).forEach(([k, v]) => {
          const num = Number(v);
          if (!Number.isNaN(num) && num >= 1 && num <= 5) {
            nextScores[k] = num;
          }
        });
      }
      setManualScores(nextScores);
      setStrengths(updated.strengths || '');
      setImprovements(updated.improvements || '');
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              status: 'Nháp',
              scoring_mode: updated.scoring_mode || 'ai_assisted',
              defaulted_criteria: updated.defaulted_criteria || [],
            }
          : prev
      );
      setSuccessMsg('Đã điền gợi ý AI vào bản nháp. Vui lòng xem lại, chỉnh sửa nếu cần rồi bấm Nộp phiếu.');
      onSaved?.();
    } catch (err: any) {
      setActionError(err?.message || 'Không thể áp dụng gợi ý AI vào bản nháp.');
    } finally {
      setApplyingAI(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!detail || isReadOnly || savingDraft || submitting) return;
    setSavingDraft(true);
    setActionError(null);
    setSuccessMsg(null);
    try {
      const res = await PerformanceModel.saveFormDraft(detail.id, {
        scores: manualScores,
        strengths: strengths.trim(),
        improvements: improvements.trim(),
      });
      setSuccessMsg(res.message);
      setDetail((prev) => (prev ? { ...prev, status: 'Nháp' } : prev));
      onSaved?.();
    } catch (err: any) {
      setActionError(err?.message || 'Không thể lưu nháp phiếu đánh giá.');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSubmit = async () => {
    if (!detail || isReadOnly || savingDraft || submitting) return;
    const manualCriteria = (detail.config?.criteria || []).filter((c) => c.source !== 'auto');
    const missing = manualCriteria.filter((c) => !manualScores[c.key]);
    if (missing.length > 0) {
      setActionError(`Vui lòng chấm đủ điểm cho: ${missing.map((m) => m.name).join(', ')}.`);
      setConfirmSubmit(false);
      return;
    }
    if (
      needsMandatoryComment &&
      strengths.trim().length < minCommentLen &&
      improvements.trim().length < minCommentLen
    ) {
      setActionError(
        `Xếp loại ${preview.grade} bắt buộc có nhận xét (điểm mạnh hoặc cần cải thiện) tối thiểu ${minCommentLen} ký tự.`
      );
      setConfirmSubmit(false);
      return;
    }

    setSubmitting(true);
    setActionError(null);
    setSuccessMsg(null);
    try {
      const res = await PerformanceModel.submitForm(detail.id, {
        scores: manualScores,
        strengths: strengths.trim(),
        improvements: improvements.trim(),
      });
      setConfirmSubmit(false);
      setSuccessMsg(res.message);
      await loadDetail();
      onSaved?.();
    } catch (err: any) {
      setActionError(err?.message || 'Không thể nộp phiếu đánh giá.');
      setConfirmSubmit(false);
    } finally {
      setSubmitting(false);
    }
  };

  const att = detail?.attendance_stats || {};
  const tasks = detail?.task_reference_stats;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Phiếu đánh giá hiệu suất"
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface, #ffffff)',
          color: 'var(--text-primary, #0f172a)',
          borderColor: 'var(--border-color, #e2e8f0)',
        }}
      >
        {/* Header */}
        <div
          className="px-6 py-4 border-b flex items-center justify-between gap-4"
          style={{
            backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
            borderColor: 'var(--border-color, #e2e8f0)',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-600/15 text-blue-600 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold truncate" style={{ color: 'var(--text-primary, #0f172a)' }}>
                {detail ? `Phiếu đánh giá — ${detail.full_name}` : 'Phiếu đánh giá hiệu suất'}
              </h3>
              {detail && (
                <p className="text-xs truncate" style={{ color: 'var(--text-muted, #64748b)' }}>
                  {detail.period?.name} ({detail.period?.start_date} → {detail.period?.end_date}) · Hạn chấm:{' '}
                  {detail.period?.deadline}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-black/10 transition-colors cursor-pointer"
            style={{ color: 'var(--text-secondary, #475569)' }}
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3">
              <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
              <span className="text-sm" style={{ color: 'var(--text-muted, #64748b)' }}>
                Đang tải chi tiết phiếu đánh giá...
              </span>
            </div>
          ) : errorMsg ? (
            <div className="p-4 rounded-xl border border-rose-300 bg-rose-500/10 text-rose-600 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="text-sm">{errorMsg}</div>
            </div>
          ) : detail ? (
            <>
              {/* Read-only banner */}
              {isReadOnly && (
                <div
                  className="px-4 py-2.5 rounded-xl border flex items-center gap-2 text-xs font-medium"
                  style={{
                    backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                    borderColor: 'var(--border-color, #e2e8f0)',
                    color: 'var(--text-secondary, #475569)',
                  }}
                >
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>
                    {detail.status === 'Đã nộp'
                      ? `Phiếu đã nộp lúc ${detail.submitted_at || '—'} — chế độ chỉ xem.`
                      : detail.status === 'Bỏ qua'
                      ? `Phiếu đang ở trạng thái Bỏ qua (${detail.skip_reason || 'không có lý do'}) — chế độ chỉ xem.`
                      : detail.period?.status === 'Đã chốt'
                      ? 'Kỳ đánh giá đã chốt — chế độ chỉ xem.'
                      : 'Bạn đang xem phiếu ở chế độ chỉ xem.'}
                  </span>
                </div>
              )}

              {/* Employee Info + Reference Data */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div
                  className="p-4 rounded-xl border space-y-1.5"
                  style={{
                    backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                    borderColor: 'var(--border-color, #e2e8f0)',
                  }}
                >
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-600">
                    <User className="w-3.5 h-3.5" />
                    Thông tin nhân viên
                  </div>
                  <div className="text-sm font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                    {detail.full_name}{' '}
                    {detail.employee_code && (
                      <span className="text-xs font-normal" style={{ color: 'var(--text-muted, #64748b)' }}>
                        ({detail.employee_code})
                      </span>
                    )}
                  </div>
                  <div className="text-xs" style={{ color: 'var(--text-secondary, #475569)' }}>
                    Phòng ban: <strong>{detail.department || '—'}</strong>
                  </div>
                  <div className="text-xs" style={{ color: 'var(--text-secondary, #475569)' }}>
                    Chức danh: <strong>{detail.position || '—'}</strong>
                  </div>
                  <div className="text-xs" style={{ color: 'var(--text-muted, #64748b)' }}>
                    Nhóm chấm: {EVALUATOR_TYPE_LABELS[detail.evaluator_type] || detail.evaluator_type} · Trạng thái:{' '}
                    <strong>{detail.status}</strong>
                  </div>
                </div>

                {/* Attendance reference */}
                <div
                  className="p-4 rounded-xl border space-y-2"
                  style={{
                    backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                    borderColor: 'var(--border-color, #e2e8f0)',
                  }}
                >
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-600">
                    <Clock className="w-3.5 h-3.5" />
                    Dữ liệu chấm công trong kỳ
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span style={{ color: 'var(--text-muted, #64748b)' }}>Đi làm: </span>
                      <strong>{att.present_days ?? 0}</strong> ngày
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted, #64748b)' }}>Đi muộn: </span>
                      <strong className={(att.late_days ?? 0) > 0 ? 'text-amber-600' : ''}>
                        {att.late_days ?? 0}
                      </strong>{' '}
                      lần
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted, #64748b)' }}>Vắng: </span>
                      <strong className={(att.absent_days ?? 0) > 0 ? 'text-rose-600' : ''}>
                        {att.absent_days ?? 0}
                      </strong>{' '}
                      ngày
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted, #64748b)' }}>Nghỉ phép: </span>
                      <strong>{att.leave_days ?? 0}</strong> ngày
                    </div>
                  </div>
                </div>

                {/* Task reference */}
                <div
                  className="p-4 rounded-xl border space-y-2"
                  style={{
                    backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                    borderColor: 'var(--border-color, #e2e8f0)',
                  }}
                >
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-600">
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    Công việc được giao trong kỳ
                  </div>
                  {tasks && tasks.total_assigned > 0 ? (
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <span style={{ color: 'var(--text-muted, #64748b)' }}>Tổng giao: </span>
                        <strong>{tasks.total_assigned}</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted, #64748b)' }}>Đúng hạn: </span>
                        <strong className="text-emerald-600">{tasks.completed_on_time}</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted, #64748b)' }}>Hoàn thành trễ: </span>
                        <strong className="text-amber-600">{tasks.completed_late}</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted, #64748b)' }}>Quá hạn chưa xong: </span>
                        <strong className={tasks.overdue_incomplete > 0 ? 'text-rose-600' : ''}>
                          {tasks.overdue_incomplete}
                        </strong>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs" style={{ color: 'var(--text-muted, #64748b)' }}>
                      Chưa ghi nhận công việc được giao trong khoảng thời gian kỳ đánh giá này.
                    </p>
                  )}
                </div>
              </div>

              {/* Khung Gợi ý AI */}
              {(detail.ai_status === 'Đã gợi ý' || detail.ai_status === 'Lỗi') && (
                <div
                  className="p-4 rounded-xl border space-y-3"
                  style={{
                    backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                    borderColor: detail.ai_status === 'Lỗi' ? '#f43f5e' : '#8b5cf6',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-violet-600">
                      <Sparkles className="w-4 h-4" />
                      <span>
                        Gợi ý AI {detail.ai_model ? `(${detail.ai_model})` : ''}
                      </span>
                      {detail.ai_status === 'Đã gợi ý' && detail.ai_suggestion?.preview_grade && (
                        <span className="px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-600 text-[11px] font-extrabold normal-case">
                          Dự kiến: Loại {detail.ai_suggestion.preview_grade}
                          {detail.ai_suggestion.preview_total_score != null
                            ? ` (${Number(detail.ai_suggestion.preview_total_score).toFixed(2)})`
                            : ''}
                        </span>
                      )}
                    </div>

                    {!isReadOnly && detail.ai_status === 'Đã gợi ý' && (
                      <button
                        type="button"
                        disabled={applyingAI || savingDraft || submitting}
                        onClick={() => void handleApplyAI()}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-violet-600 hover:bg-violet-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {applyingAI ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        Dùng gợi ý AI
                      </button>
                    )}
                  </div>

                  {detail.ai_status === 'Lỗi' ? (
                    <div className="text-xs text-rose-600 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        AI chấm sơ bộ gặp lỗi (giữ nguyên chấm thủ công):{' '}
                        {detail.ai_suggestion?.error || 'Không có chi tiết lỗi.'}
                      </span>
                    </div>
                  ) : detail.ai_suggestion ? (
                    <div className="space-y-2.5 text-xs">
                      {detail.ai_suggestion.narrative?.summary && (
                        <p className="font-medium" style={{ color: 'var(--text-primary, #0f172a)' }}>
                          {detail.ai_suggestion.narrative.summary}
                        </p>
                      )}

                      {/* Số liệu thật & so sánh phòng */}
                      {detail.ai_suggestion.facts && (
                        <div
                          className="flex flex-wrap gap-3 text-[11px]"
                          style={{ color: 'var(--text-secondary, #475569)' }}
                        >
                          <span>
                            Khen thưởng đã duyệt:{' '}
                            <strong>{detail.ai_suggestion.facts.approved_rewards_count ?? 0}</strong>
                          </span>
                          {detail.ai_suggestion.department_average?.avg_late_rate != null && (
                            <span>
                              TB đi muộn cùng phòng:{' '}
                              <strong>
                                {(detail.ai_suggestion.department_average.avg_late_rate * 100).toFixed(1)}%
                              </strong>
                            </span>
                          )}
                          {detail.ai_suggestion.department_average?.avg_task_completion_rate != null && (
                            <span>
                              TB hoàn thành việc cùng phòng:{' '}
                              <strong>
                                {(detail.ai_suggestion.department_average.avg_task_completion_rate * 100).toFixed(1)}%
                              </strong>
                            </span>
                          )}
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {detail.ai_suggestion.narrative?.strengths &&
                          detail.ai_suggestion.narrative.strengths.length > 0 && (
                            <div>
                              <div className="font-bold text-emerald-600 mb-1">Điểm mạnh gợi ý</div>
                              <ul className="list-disc pl-4 space-y-0.5" style={{ color: 'var(--text-secondary, #475569)' }}>
                                {detail.ai_suggestion.narrative.strengths.map((s, idx) => (
                                  <li key={idx}>{s}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                        {detail.ai_suggestion.narrative?.improvements &&
                          detail.ai_suggestion.narrative.improvements.length > 0 && (
                            <div>
                              <div className="font-bold text-amber-600 mb-1">Cần cải thiện gợi ý</div>
                              <ul className="list-disc pl-4 space-y-0.5" style={{ color: 'var(--text-secondary, #475569)' }}>
                                {detail.ai_suggestion.narrative.improvements.map((im, idx) => (
                                  <li key={idx}>{im}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                      </div>

                      {detail.ai_suggestion.narrative?.anomalies &&
                        detail.ai_suggestion.narrative.anomalies.length > 0 && (
                          <div className="p-2.5 rounded-lg border border-rose-300 bg-rose-500/10 text-rose-600 space-y-1">
                            <div className="font-bold flex items-center gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Dấu hiệu bất thường cần xem kỹ
                            </div>
                            <ul className="list-disc pl-4 space-y-0.5">
                              {detail.ai_suggestion.narrative.anomalies.map((a, idx) => (
                                <li key={idx}>{a}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                      {detail.ai_suggestion.defaulted_criteria &&
                        detail.ai_suggestion.defaulted_criteria.length > 0 && (
                          <div className="text-[11px] text-amber-700">
                            <strong>Tiêu chí chưa có nguồn dữ liệu (khi áp dụng sẽ tạm tính 3 - Đạt):</strong>{' '}
                            {detail.ai_suggestion.defaulted_criteria
                              .map((k) => {
                                const cName =
                                  (detail.config?.criteria || []).find((c) => c.key === k)?.name || k;
                                const r = detail.ai_suggestion?.criteria_reasons?.[k];
                                return r ? `${cName} (${r})` : cName;
                              })
                              .join(', ')}
                          </div>
                        )}
                    </div>
                  ) : null}
                </div>
              )}

              {/* Criteria scoring */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                    Bảng chấm điểm tiêu chí (Thang 1 – 5)
                  </h4>
                  <span className="text-xs" style={{ color: 'var(--text-muted, #64748b)' }}>
                    Tổng trọng số: 100%
                  </span>
                </div>

                {(detail.config?.criteria || []).map((c) => {
                  const isAuto = c.source === 'auto';
                  const currentVal = isAuto ? detail.attendance_score : manualScores[c.key];
                  return (
                    <div
                      key={c.key}
                      className="p-4 rounded-xl border space-y-2.5"
                      style={{
                        backgroundColor: 'var(--bg-surface, #ffffff)',
                        borderColor: 'var(--border-color, #e2e8f0)',
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                            {c.name}
                          </span>
                          <span
                            className="px-2 py-0.5 rounded-full text-[11px] font-bold border"
                            style={{
                              backgroundColor: 'var(--bg-surface-alt, #f1f5f9)',
                              borderColor: 'var(--border-color, #cbd5e1)',
                              color: 'var(--text-secondary, #475569)',
                            }}
                          >
                            Trọng số {c.weight}%
                          </span>
                        </div>
                        {isAuto && (
                          <span className="text-xs font-medium text-emerald-600">
                            {detail.status === 'Đã nộp'
                              ? 'Điểm tự động đã chốt khi nộp'
                              : 'Điểm tự động, sẽ chốt khi nộp'}
                          </span>
                        )}
                      </div>

                      {isAuto ? (
                        <div
                          className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg border"
                          style={{
                            backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                            borderColor: 'var(--border-color, #e2e8f0)',
                          }}
                        >
                          <div className="text-xs" style={{ color: 'var(--text-secondary, #475569)' }}>
                            Tính từ chấm công trong kỳ: đi muộn <strong>{att.late_days ?? 0}</strong> lần, vắng{' '}
                            <strong>{att.absent_days ?? 0}</strong> ngày.
                          </div>
                          <div className="text-base font-extrabold text-emerald-600">
                            {currentVal !== null && currentVal !== undefined ? `${Number(currentVal).toFixed(2)} / 5` : '—'}
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                          {SCORE_SCALE_LABELS.map((opt) => {
                            const selected = Number(currentVal) === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                disabled={isReadOnly}
                                onClick={() =>
                                  setManualScores((prev) => ({
                                    ...prev,
                                    [c.key]: opt.value,
                                  }))
                                }
                                className={`px-2.5 py-2 rounded-lg border text-left transition-all ${
                                  isReadOnly ? 'cursor-default opacity-85' : 'cursor-pointer hover:border-blue-500'
                                } ${
                                  selected
                                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                    : ''
                                }`}
                                style={
                                  selected
                                    ? undefined
                                    : {
                                        backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                                        borderColor: 'var(--border-color, #e2e8f0)',
                                        color: 'var(--text-primary, #0f172a)',
                                      }
                                }
                              >
                                <div className="text-xs font-extrabold">{opt.value} điểm</div>
                                <div
                                  className={`text-[11px] truncate ${selected ? 'text-blue-100' : ''}`}
                                  style={selected ? undefined : { color: 'var(--text-muted, #64748b)' }}
                                >
                                  {opt.label}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Preview total score & grade */}
              <div
                className="p-4 rounded-xl border flex flex-wrap items-center justify-between gap-4"
                style={{
                  backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                  borderColor: 'var(--border-color, #e2e8f0)',
                }}
              >
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted, #64748b)' }}>
                    {detail.status === 'Đã nộp' ? 'Kết quả đã nộp' : 'Xem trước điểm tổng & xếp loại'}
                  </div>
                  <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted, #64748b)' }}>
                    {detail.status === 'Đã nộp'
                      ? 'Điểm tổng và xếp loại đã được hệ thống chốt.'
                      : 'Hệ thống sẽ tính và chốt điểm chính thức tại thời điểm bấm Nộp.'}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-2xl font-extrabold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                      {preview.totalScore !== null ? preview.totalScore.toFixed(2) : '—'}
                      <span className="text-xs font-medium ml-1" style={{ color: 'var(--text-muted, #64748b)' }}>
                        / 5.00
                      </span>
                    </div>
                  </div>
                  {preview.grade && (
                    <span
                      className={`px-3 py-1.5 rounded-xl border text-sm font-extrabold ${
                        GRADE_BADGE_STYLES[preview.grade] || 'bg-slate-100 text-slate-700 border-slate-300'
                      }`}
                    >
                      Loại {preview.grade} {preview.gradeLabel ? `— ${preview.gradeLabel}` : ''}
                    </span>
                  )}
                </div>
              </div>

              {/* Comments */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold block" style={{ color: 'var(--text-primary, #0f172a)' }}>
                    Điểm mạnh {needsMandatoryComment && <span className="text-rose-500">*</span>}
                  </label>
                  <textarea
                    rows={3}
                    disabled={isReadOnly}
                    value={strengths}
                    onChange={(e) => setStrengths(e.target.value)}
                    placeholder="Ghi nhận điểm mạnh nổi bật trong kỳ..."
                    className="w-full rounded-xl border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-75"
                    style={{
                      backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
                      borderColor: 'var(--border-color, #cbd5e1)',
                      color: 'var(--text-primary, #0f172a)',
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold block" style={{ color: 'var(--text-primary, #0f172a)' }}>
                    Điểm cần cải thiện {needsMandatoryComment && <span className="text-rose-500">*</span>}
                  </label>
                  <textarea
                    rows={3}
                    disabled={isReadOnly}
                    value={improvements}
                    onChange={(e) => setImprovements(e.target.value)}
                    placeholder="Đề xuất điểm cần cải thiện cho kỳ tiếp theo..."
                    className="w-full rounded-xl border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-75"
                    style={{
                      backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
                      borderColor: 'var(--border-color, #cbd5e1)',
                      color: 'var(--text-primary, #0f172a)',
                    }}
                  />
                </div>
              </div>
              {needsMandatoryComment && !isReadOnly && (
                <p className="text-xs text-amber-600 font-medium">
                  Lưu ý: Xếp loại {preview.grade} bắt buộc có ít nhất {minCommentLen} ký tự ở ô Điểm mạnh hoặc Điểm cần cải thiện.
                </p>
              )}

              {/* Feedback alerts */}
              {actionError && (
                <div className="p-3 rounded-xl border border-rose-300 bg-rose-500/10 text-rose-600 text-xs font-medium flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{actionError}</span>
                </div>
              )}
              {successMsg && (
                <div className="p-3 rounded-xl border border-emerald-300 bg-emerald-500/10 text-emerald-700 text-xs font-medium flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}

              {/* Submit confirmation box */}
              {confirmSubmit && !isReadOnly && (
                <div className="p-4 rounded-xl border border-amber-400 bg-amber-500/10 space-y-3">
                  <div className="text-sm font-bold text-amber-700">
                    Xác nhận nộp phiếu đánh giá?
                  </div>
                  <p className="text-xs" style={{ color: 'var(--text-secondary, #475569)' }}>
                    Nộp xong sẽ không thể chỉnh sửa. Hệ thống sẽ chốt điểm chuyên cần và xếp loại ngay lúc nộp.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleSubmit}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                      Xác nhận nộp
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setConfirmSubmit(false)}
                      className="px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
                      style={{
                        borderColor: 'var(--border-color, #cbd5e1)',
                        color: 'var(--text-secondary, #475569)',
                      }}
                    >
                      Hủy
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div
          className="px-6 py-3.5 border-t flex items-center justify-between gap-3"
          style={{
            backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
            borderColor: 'var(--border-color, #e2e8f0)',
          }}
        >
          <div className="text-xs flex items-center gap-1.5" style={{ color: 'var(--text-muted, #64748b)' }}>
            <Calendar className="w-3.5 h-3.5" />
            <span>{detail?.period?.deadline ? `Hạn chấm: ${detail.period.deadline}` : ''}</span>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
              style={{
                borderColor: 'var(--border-color, #cbd5e1)',
                color: 'var(--text-secondary, #475569)',
              }}
            >
              Đóng
            </button>
            {!isReadOnly && (
              <>
                <button
                  type="button"
                  disabled={savingDraft || submitting}
                  onClick={handleSaveDraft}
                  className="px-4 py-2 rounded-lg border border-blue-600 text-blue-600 hover:bg-blue-600/10 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {savingDraft ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  Lưu nháp
                </button>
                <button
                  type="button"
                  disabled={savingDraft || submitting || !preview.complete}
                  onClick={() => {
                    setActionError(null);
                    setConfirmSubmit(true);
                  }}
                  title={!preview.complete ? 'Vui lòng chấm đủ tất cả tiêu chí trước khi nộp' : 'Nộp phiếu đánh giá'}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  Nộp đánh giá
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
