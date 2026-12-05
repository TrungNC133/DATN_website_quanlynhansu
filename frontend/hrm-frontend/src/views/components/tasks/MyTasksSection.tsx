import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Loader2,
  Play,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';
import {
  DepartmentTask,
  DepartmentTaskModel,
  TaskStatus,
} from '../../../models/departmentTask.model';

const STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'Chưa làm', label: 'Chưa làm' },
  { value: 'Đang làm', label: 'Đang làm' },
  { value: 'Chờ xác nhận', label: 'Chờ xác nhận' },
  { value: 'Hoàn thành', label: 'Hoàn thành' },
  { value: 'Đã hủy', label: 'Đã hủy' },
];

export const MyTasksSection: React.FC = () => {
  const [tasks, setTasks] = useState<DepartmentTask[]>([]);
  const [total, setTotal] = useState(0);
  const [statusFilter, setStatusFilter] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  // Modal báo hoàn thành kèm ghi chú tiến độ
  const [submitModalTask, setSubmitModalTask] = useState<DepartmentTask | null>(null);
  const [progressNote, setProgressNote] = useState('');

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    setActionError(null);
    try {
      const res = await DepartmentTaskModel.getMyTasks({
        status: statusFilter || undefined,
        overdue: overdueOnly ? true : undefined,
        limit: 50,
        offset: 0,
      });
      setTasks(res.data);
      setTotal(res.total);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không tải được danh sách công việc của bạn.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, overdueOnly]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const handleStartTask = async (task: DepartmentTask) => {
    if (busyId !== null) return;
    setBusyId(task.id);
    setActionError(null);
    try {
      await DepartmentTaskModel.updateMyTaskProgress(task.id, 'Đang làm');
      await loadTasks();
    } catch (err: any) {
      setActionError(err?.message || 'Không thể bắt đầu công việc.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmSubmit = async () => {
    if (!submitModalTask || busyId !== null) return;
    setBusyId(submitModalTask.id);
    setActionError(null);
    try {
      await DepartmentTaskModel.updateMyTaskProgress(
        submitModalTask.id,
        'Chờ xác nhận',
        progressNote.trim()
      );
      setSubmitModalTask(null);
      setProgressNote('');
      await loadTasks();
    } catch (err: any) {
      setActionError(err?.message || 'Không thể báo hoàn thành công việc.');
    } finally {
      setBusyId(null);
    }
  };

  const renderStatusStyle = (st: TaskStatus) => {
    switch (st) {
      case 'Hoàn thành':
        return 'bg-emerald-600 text-white';
      case 'Chờ xác nhận':
        return 'bg-amber-500 text-white';
      case 'Đang làm':
        return 'bg-sky-600 text-white';
      case 'Đã hủy':
        return 'bg-slate-500 text-white';
      default:
        return 'bg-indigo-600 text-white';
    }
  };

  const renderPriorityStyle = (p: string) => {
    if (p === 'Cao') return 'bg-rose-600 text-white';
    if (p === 'Trung bình') return 'bg-amber-600 text-white';
    return 'bg-slate-600 text-white';
  };

  return (
    <div className="space-y-4">
      {/* Header + Bộ lọc */}
      <div
        className="rounded-2xl border p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        style={{
          backgroundColor: 'var(--bg-surface, #ffffff)',
          borderColor: 'var(--border-color, #e2e8f0)',
          color: 'var(--text-primary, #0f172a)',
        }}
      >
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--bg-surface-alt, #eff6ff)',
              color: 'var(--accent, #2563eb)',
            }}
          >
            <ClipboardList className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold" style={{ color: 'var(--text-primary, #0f172a)' }}>
              Công việc của tôi ({total})
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-secondary, #475569)' }}>
              Theo dõi và cập nhật tiến độ công việc được giao trong phòng ban.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border text-xs font-semibold"
            style={{
              backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #ffffff))',
              color: 'var(--text-primary, #0f172a)',
              borderColor: 'var(--border-color, #cbd5e1)',
            }}
          >
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>

          <label
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
              color: 'var(--text-primary, #0f172a)',
              borderColor: 'var(--border-color, #e2e8f0)',
            }}
          >
            <input
              type="checkbox"
              checked={overdueOnly}
              onChange={(e) => setOverdueOnly(e.target.checked)}
            />
            <span>Chỉ việc quá hạn</span>
          </label>

          <button
            type="button"
            onClick={() => void loadTasks()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
              color: 'var(--text-primary, #0f172a)',
              borderColor: 'var(--border-color, #e2e8f0)',
            }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {actionError && (
        <div
          className="rounded-xl border px-4 py-3 text-xs font-semibold flex items-center gap-2 text-rose-500"
          style={{
            backgroundColor: 'var(--bg-surface, #ffffff)',
            borderColor: 'rgba(244, 63, 94, 0.45)',
          }}
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Danh sách công việc */}
      <div
        className="rounded-2xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface, #ffffff)',
          borderColor: 'var(--border-color, #e2e8f0)',
        }}
      >
        {loading ? (
          <div
            className="py-14 flex items-center justify-center gap-2 text-xs"
            style={{ color: 'var(--text-muted, #64748b)' }}
          >
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Đang tải danh sách công việc...</span>
          </div>
        ) : errorMsg ? (
          <div className="py-12 px-6 text-center space-y-3">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-rose-500">
              <AlertCircle className="w-4 h-4" />
              <span>{errorMsg}</span>
            </div>
            <div>
              <button
                type="button"
                onClick={() => void loadTasks()}
                className="px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                  color: 'var(--text-primary, #0f172a)',
                  borderColor: 'var(--border-color, #e2e8f0)',
                }}
              >
                Thử lại
              </button>
            </div>
          </div>
        ) : tasks.length === 0 ? (
          <div
            className="py-14 text-center text-xs font-medium"
            style={{ color: 'var(--text-muted, #64748b)' }}
          >
            Chưa có công việc nào phù hợp.
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
            {tasks.map((task) => (
              <div
                key={task.id}
                className="p-5 flex flex-col md:flex-row md:items-start justify-between gap-4"
                style={{ borderColor: 'var(--border-color, #e2e8f0)' }}
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="text-sm font-extrabold"
                      style={{ color: 'var(--text-primary, #0f172a)' }}
                    >
                      {task.title}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${renderStatusStyle(task.status)}`}>
                      {task.status}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${renderPriorityStyle(task.priority)}`}>
                      Ưu tiên: {task.priority}
                    </span>
                    {task.is_overdue && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-600 text-white">
                        <AlertTriangle className="w-3 h-3" />
                        Quá hạn
                      </span>
                    )}
                  </div>

                  {task.description && (
                    <p
                      className="text-xs leading-relaxed whitespace-pre-line break-words"
                      style={{ color: 'var(--text-secondary, #475569)' }}
                    >
                      {task.description}
                    </p>
                  )}

                  <div
                    className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]"
                    style={{ color: 'var(--text-muted, #64748b)' }}
                  >
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      Hạn: <strong style={{ color: task.is_overdue ? '#e11d48' : 'inherit' }}>{task.due_date}</strong>
                    </span>
                    <span>Phòng: {task.department}</span>
                    {task.creator_name && <span>Người giao: {task.creator_name}</span>}
                  </div>

                  {task.progress_note && (
                    <div
                      className="text-xs rounded-lg border px-3 py-2 mt-1"
                      style={{
                        backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                        borderColor: 'var(--border-color, #e2e8f0)',
                        color: 'var(--text-secondary, #475569)',
                      }}
                    >
                      <strong>Ghi chú tiến độ của bạn:</strong> {task.progress_note}
                    </div>
                  )}

                  {task.review_note && (
                    <div
                      className="text-xs rounded-lg border px-3 py-2 mt-1 text-rose-600"
                      style={{
                        backgroundColor: 'rgba(244, 63, 94, 0.08)',
                        borderColor: 'rgba(244, 63, 94, 0.35)',
                      }}
                    >
                      <strong>
                        {task.status === 'Đã hủy'
                          ? 'Lý do hủy:'
                          : task.status === 'Hoàn thành'
                          ? 'Nhận xét trưởng phòng:'
                          : 'Yêu cầu làm lại từ trưởng phòng:'}
                      </strong>{' '}
                      {task.review_note}
                    </div>
                  )}
                </div>

                {/* Nút thao tác đúng luồng */}
                <div className="flex items-center gap-2 shrink-0">
                  {task.status === 'Chưa làm' && (
                    <button
                      type="button"
                      onClick={() => void handleStartTask(task)}
                      disabled={busyId === task.id}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                      style={{ backgroundColor: 'var(--accent, #2563eb)' }}
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Bắt đầu làm</span>
                    </button>
                  )}

                  {task.status === 'Đang làm' && (
                    <button
                      type="button"
                      onClick={() => {
                        setSubmitModalTask(task);
                        setProgressNote(task.progress_note || '');
                      }}
                      disabled={busyId === task.id}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Báo hoàn thành</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal báo hoàn thành kèm ghi chú */}
      {submitModalTask && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div
            className="w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-surface, #ffffff)',
              borderColor: 'var(--border-color, #e2e8f0)',
              color: 'var(--text-primary, #0f172a)',
            }}
          >
            <div
              className="px-5 py-3.5 border-b flex items-center justify-between"
              style={{
                backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                borderColor: 'var(--border-color, #e2e8f0)',
              }}
            >
              <h3 className="text-sm font-extrabold">Báo hoàn thành công việc</h3>
              <button
                type="button"
                onClick={() => setSubmitModalTask(null)}
                className="p-1 rounded-lg cursor-pointer"
                style={{ color: 'var(--text-muted, #64748b)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p style={{ color: 'var(--text-secondary, #475569)' }}>
                Công việc: <strong style={{ color: 'var(--text-primary, #0f172a)' }}>{submitModalTask.title}</strong>
              </p>
              <div className="space-y-1">
                <label className="font-bold block" style={{ color: 'var(--text-secondary, #475569)' }}>
                  Ghi chú kết quả / tiến độ (tùy chọn)
                </label>
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={progressNote}
                  onChange={(e) => setProgressNote(e.target.value)}
                  placeholder="Mô tả ngắn gọn kết quả đã hoàn thành..."
                  className="w-full px-3 py-2 rounded-xl border text-xs"
                  style={{
                    backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #ffffff))',
                    color: 'var(--text-primary, #0f172a)',
                    borderColor: 'var(--border-color, #cbd5e1)',
                  }}
                />
              </div>
            </div>
            <div
              className="px-5 py-3 border-t flex items-center justify-end gap-2"
              style={{
                backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                borderColor: 'var(--border-color, #e2e8f0)',
              }}
            >
              <button
                type="button"
                onClick={() => setSubmitModalTask(null)}
                className="px-3.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface, #ffffff)',
                  color: 'var(--text-primary, #0f172a)',
                  borderColor: 'var(--border-color, #e2e8f0)',
                }}
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmSubmit()}
                disabled={busyId !== null}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Gửi chờ xác nhận</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
