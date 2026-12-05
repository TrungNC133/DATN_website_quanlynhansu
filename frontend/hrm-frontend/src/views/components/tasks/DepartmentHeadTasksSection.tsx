import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Loader2,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  X,
  XCircle,
} from 'lucide-react';
import {
  DepartmentMember,
  DepartmentTask,
  DepartmentTaskModel,
  TaskPriority,
  TaskStatus,
} from '../../../models/departmentTask.model';

interface DepartmentHeadTasksSectionProps {
  managedDepartment: string;
  headEmployeeId?: number | null;
}

const PAGE_SIZE = 15;
const PRIORITIES: TaskPriority[] = ['Thấp', 'Trung bình', 'Cao'];
const STATUS_FILTERS: Array<{ value: string; label: string }> = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'Chưa làm', label: 'Chưa làm' },
  { value: 'Đang làm', label: 'Đang làm' },
  { value: 'Chờ xác nhận', label: 'Chờ xác nhận' },
  { value: 'Hoàn thành', label: 'Hoàn thành' },
  { value: 'Đã hủy', label: 'Đã hủy' },
];

export const DepartmentHeadTasksSection: React.FC<DepartmentHeadTasksSectionProps> = ({
  managedDepartment,
  headEmployeeId,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);

  const [members, setMembers] = useState<DepartmentMember[]>([]);
  const [tasks, setTasks] = useState<DepartmentTask[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Form giao việc
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('Trung bình');
  const [dueDate, setDueDate] = useState(todayIso);
  const [creating, setCreating] = useState(false);

  // Modal sửa / trả về / hủy
  const [editTask, setEditTask] = useState<DepartmentTask | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPriority, setEditPriority] = useState<TaskPriority>('Trung bình');
  const [editDueDate, setEditDueDate] = useState('');

  const [reasonModal, setReasonModal] = useState<{
    mode: 'reject' | 'cancel';
    task: DepartmentTask;
  } | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [memRes, taskRes] = await Promise.all([
        DepartmentTaskModel.getDepartmentMembers(),
        DepartmentTaskModel.getDepartmentTasks({
          status: statusFilter || undefined,
          assignee: assigneeFilter ? Number(assigneeFilter) : undefined,
          overdue: overdueOnly ? true : undefined,
          limit: PAGE_SIZE,
          offset: (page - 1) * PAGE_SIZE,
        }),
      ]);
      const assignable = memRes.data.filter(
        (m) => m.status === 'Đang làm việc' && (headEmployeeId ? m.id !== headEmployeeId : true)
      );
      setMembers(assignable);
      setTasks(taskRes.data);
      setTotal(taskRes.total);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không tải được dữ liệu giao việc của phòng.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, assigneeFilter, overdueOnly, page, headEmployeeId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setActionMsg(null);
    if (!assigneeId) {
      setActionError('Vui lòng chọn nhân viên nhận việc.');
      return;
    }
    if (title.trim().length < 3) {
      setActionError('Tiêu đề công việc phải từ 3 đến 150 ký tự.');
      return;
    }
    setCreating(true);
    try {
      await DepartmentTaskModel.createTask({
        title: title.trim(),
        description: description.trim(),
        assignee_employee_id: Number(assigneeId),
        priority,
        due_date: dueDate,
      });
      setTitle('');
      setDescription('');
      setPriority('Trung bình');
      setDueDate(todayIso);
      setActionMsg('Đã giao việc mới thành công và gửi thông báo tới nhân viên.');
      setPage(1);
      await loadData();
    } catch (err: any) {
      setActionError(err?.message || 'Không thể giao việc mới.');
    } finally {
      setCreating(false);
    }
  };

  const handleConfirm = async (task: DepartmentTask) => {
    if (busyId !== null) return;
    setBusyId(task.id);
    setActionError(null);
    setActionMsg(null);
    try {
      await DepartmentTaskModel.confirmTask(task.id);
      setActionMsg(`Đã xác nhận hoàn thành công việc "${task.title}".`);
      await loadData();
    } catch (err: any) {
      setActionError(err?.message || 'Không thể xác nhận công việc.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveEdit = async () => {
    if (!editTask || busyId !== null) return;
    setBusyId(editTask.id);
    setActionError(null);
    setActionMsg(null);
    try {
      await DepartmentTaskModel.updateTask(editTask.id, {
        title: editTitle.trim(),
        description: editDesc.trim(),
        priority: editPriority,
        due_date: editDueDate,
      });
      setEditTask(null);
      setActionMsg('Đã cập nhật công việc thành công.');
      await loadData();
    } catch (err: any) {
      setActionError(err?.message || 'Không thể cập nhật công việc.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitReason = async () => {
    if (!reasonModal || busyId !== null) return;
    if (!reasonText.trim()) {
      setActionError('Vui lòng nhập lý do trước khi xác nhận.');
      return;
    }
    setBusyId(reasonModal.task.id);
    setActionError(null);
    setActionMsg(null);
    try {
      if (reasonModal.mode === 'reject') {
        await DepartmentTaskModel.rejectTask(reasonModal.task.id, reasonText.trim());
        setActionMsg(`Đã trả công việc "${reasonModal.task.title}" về trạng thái Đang làm.`);
      } else {
        await DepartmentTaskModel.cancelTask(reasonModal.task.id, reasonText.trim());
        setActionMsg(`Đã hủy công việc "${reasonModal.task.title}".`);
      }
      setReasonModal(null);
      setReasonText('');
      await loadData();
    } catch (err: any) {
      setActionError(err?.message || 'Thao tác thất bại.');
    } finally {
      setBusyId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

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

  return (
    <div className="space-y-5">
      {/* Form giao việc mới */}
      <form
        onSubmit={handleCreateTask}
        className="rounded-2xl border p-5 space-y-4"
        style={{
          backgroundColor: 'var(--bg-surface, #ffffff)',
          borderColor: 'var(--border-color, #e2e8f0)',
          color: 'var(--text-primary, #0f172a)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold" style={{ color: 'var(--text-primary, #0f172a)' }}>
              Giao việc mới — Phòng {managedDepartment}
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-secondary, #475569)' }}>
              Chỉ giao cho nhân viên đang làm việc thuộc phòng của bạn.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer"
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

        {actionError && (
          <div className="rounded-xl border px-3.5 py-2.5 text-xs font-semibold text-rose-500 flex items-center gap-2" style={{ borderColor: 'rgba(244,63,94,0.45)' }}>
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        )}
        {actionMsg && (
          <div className="rounded-xl border px-3.5 py-2.5 text-xs font-semibold text-emerald-600 flex items-center gap-2" style={{ borderColor: 'rgba(16,185,129,0.45)' }}>
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{actionMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
          <div className="md:col-span-5 space-y-1">
            <label className="font-bold block" style={{ color: 'var(--text-secondary, #475569)' }}>
              Tiêu đề công việc *
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={150}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Nhập tiêu đề (3–150 ký tự)..."
              className="w-full px-3 py-2 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #ffffff))',
                color: 'var(--text-primary, #0f172a)',
                borderColor: 'var(--border-color, #cbd5e1)',
              }}
            />
          </div>

          <div className="md:col-span-3 space-y-1">
            <label className="font-bold block" style={{ color: 'var(--text-secondary, #475569)' }}>
              Người nhận *
            </label>
            <select
              required
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #ffffff))',
                color: 'var(--text-primary, #0f172a)',
                borderColor: 'var(--border-color, #cbd5e1)',
              }}
            >
              <option value="">-- Chọn nhân viên --</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name} ({m.employee_code})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 space-y-1">
            <label className="font-bold block" style={{ color: 'var(--text-secondary, #475569)' }}>
              Mức ưu tiên
            </label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              className="w-full px-3 py-2 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #ffffff))',
                color: 'var(--text-primary, #0f172a)',
                borderColor: 'var(--border-color, #cbd5e1)',
              }}
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 space-y-1">
            <label className="font-bold block" style={{ color: 'var(--text-secondary, #475569)' }}>
              Hạn hoàn thành *
            </label>
            <input
              type="date"
              required
              min={todayIso}
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #ffffff))',
                color: 'var(--text-primary, #0f172a)',
                borderColor: 'var(--border-color, #cbd5e1)',
              }}
            />
          </div>

          <div className="md:col-span-10 space-y-1">
            <label className="font-bold block" style={{ color: 'var(--text-secondary, #475569)' }}>
              Mô tả chi tiết (tối đa 2000 ký tự)
            </label>
            <textarea
              rows={2}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Mô tả yêu cầu, tiêu chí nghiệm thu..."
              className="w-full px-3 py-2 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #ffffff))',
                color: 'var(--text-primary, #0f172a)',
                borderColor: 'var(--border-color, #cbd5e1)',
              }}
            />
          </div>

          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={creating}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent, #2563eb)' }}
            >
              {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlusCircle className="w-4 h-4" />}
              <span>Giao việc</span>
            </button>
          </div>
        </div>
      </form>

      {/* Bảng công việc của phòng */}
      <div
        className="rounded-2xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface, #ffffff)',
          borderColor: 'var(--border-color, #e2e8f0)',
          color: 'var(--text-primary, #0f172a)',
        }}
      >
        <div
          className="px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-3"
          style={{
            backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
            borderColor: 'var(--border-color, #e2e8f0)',
          }}
        >
          <h3 className="text-sm font-bold">Danh sách việc phòng {managedDepartment} ({total})</h3>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              className="px-2.5 py-1.5 rounded-lg border"
              style={{
                backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
                color: 'var(--text-primary, #0f172a)',
                borderColor: 'var(--border-color, #cbd5e1)',
              }}
            >
              {STATUS_FILTERS.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
            <select
              value={assigneeFilter}
              onChange={(e) => { setAssigneeFilter(e.target.value); setPage(1); }}
              className="px-2.5 py-1.5 rounded-lg border"
              style={{
                backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
                color: 'var(--text-primary, #0f172a)',
                borderColor: 'var(--border-color, #cbd5e1)',
              }}
            >
              <option value="">Tất cả nhân viên</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>{m.full_name}</option>
              ))}
            </select>
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border cursor-pointer" style={{ borderColor: 'var(--border-color, #cbd5e1)' }}>
              <input type="checkbox" checked={overdueOnly} onChange={(e) => { setOverdueOnly(e.target.checked); setPage(1); }} />
              <span>Quá hạn</span>
            </label>
          </div>
        </div>

        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs" style={{ color: 'var(--text-muted, #64748b)' }}>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Đang tải danh sách việc...</span>
          </div>
        ) : errorMsg ? (
          <div className="py-10 text-center text-xs text-rose-500 font-semibold">{errorMsg}</div>
        ) : tasks.length === 0 ? (
          <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted, #64748b)' }}>
            Chưa có công việc nào trong phòng ban.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b" style={{ backgroundColor: 'var(--bg-surface-alt, #f8fafc)', borderColor: 'var(--border-color, #e2e8f0)', color: 'var(--text-secondary, #475569)' }}>
                  <th className="px-4 py-3 font-bold">Công việc</th>
                  <th className="px-4 py-3 font-bold">Người nhận</th>
                  <th className="px-4 py-3 font-bold">Ưu tiên</th>
                  <th className="px-4 py-3 font-bold">Hạn</th>
                  <th className="px-4 py-3 font-bold">Trạng thái</th>
                  <th className="px-4 py-3 font-bold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
                {tasks.map((t) => {
                  const isClosed = t.status === 'Hoàn thành' || t.status === 'Đã hủy';
                  return (
                    <tr key={t.id} style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
                      <td className="px-4 py-3 max-w-xs align-top">
                        <p className="font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>{t.title}</p>
                        {t.description && (
                          <p className="text-[11px] line-clamp-2 mt-0.5" style={{ color: 'var(--text-secondary, #475569)' }}>
                            {t.description}
                          </p>
                        )}
                        {t.progress_note && (
                          <p className="text-[11px] mt-1 italic" style={{ color: 'var(--text-muted, #64748b)' }}>
                            Ghi chú NV: {t.progress_note}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap align-top">
                        <p className="font-semibold">{t.assignee_name}</p>
                        <p className="text-[10px]" style={{ color: 'var(--text-muted, #64748b)' }}>{t.assignee_code}</p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap align-top font-semibold">{t.priority}</td>
                      <td className="px-4 py-3 whitespace-nowrap align-top">
                        <span>{t.due_date}</span>
                        {t.is_overdue && (
                          <span className="ml-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                            <AlertTriangle className="w-2.5 h-2.5" /> Quá hạn
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap align-top">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${renderStatusStyle(t.status)}`}>
                          {t.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap align-top">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          {t.status === 'Chờ xác nhận' && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleConfirm(t)}
                                disabled={busyId === t.id}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" /> Xác nhận
                              </button>
                              <button
                                type="button"
                                onClick={() => { setReasonModal({ mode: 'reject', task: t }); setReasonText(''); }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" /> Trả về
                              </button>
                            </>
                          )}
                          {!isClosed && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditTask(t);
                                  setEditTitle(t.title);
                                  setEditDesc(t.description);
                                  setEditPriority(t.priority);
                                  setEditDueDate(t.due_date);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer"
                                style={{ borderColor: 'var(--border-color, #cbd5e1)', color: 'var(--text-primary, #0f172a)' }}
                              >
                                <Edit3 className="w-3 h-3" /> Sửa
                              </button>
                              <button
                                type="button"
                                onClick={() => { setReasonModal({ mode: 'cancel', task: t }); setReasonText(''); }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-rose-500 text-[11px] font-semibold cursor-pointer"
                                style={{ borderColor: 'var(--border-color, #cbd5e1)' }}
                              >
                                <XCircle className="w-3 h-3" /> Hủy
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {total > PAGE_SIZE && (
          <div className="px-5 py-3 border-t flex items-center justify-between text-xs" style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
            <span>Trang {page} / {totalPages}</span>
            <div className="flex gap-2">
              <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-2.5 py-1 rounded-lg border disabled:opacity-40 cursor-pointer">
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-2.5 py-1 rounded-lg border disabled:opacity-40 cursor-pointer">
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal sửa công việc */}
      {editTask && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden" style={{ backgroundColor: 'var(--bg-surface, #ffffff)', borderColor: 'var(--border-color, #e2e8f0)', color: 'var(--text-primary, #0f172a)' }}>
            <div className="px-5 py-3.5 border-b flex items-center justify-between" style={{ backgroundColor: 'var(--bg-surface-alt, #f8fafc)', borderColor: 'var(--border-color, #e2e8f0)' }}>
              <h3 className="text-sm font-extrabold">Chỉnh sửa công việc</h3>
              <button type="button" onClick={() => setEditTask(null)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <input type="text" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="w-full px-3 py-2 rounded-xl border" style={{ backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #ffffff))', color: 'var(--text-primary, #0f172a)', borderColor: 'var(--border-color, #cbd5e1)' }} />
              <textarea rows={3} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} className="w-full px-3 py-2 rounded-xl border" style={{ backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #ffffff))', color: 'var(--text-primary, #0f172a)', borderColor: 'var(--border-color, #cbd5e1)' }} />
              <div className="grid grid-cols-2 gap-3">
                <select value={editPriority} onChange={(e) => setEditPriority(e.target.value as TaskPriority)} className="px-3 py-2 rounded-xl border" style={{ backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #ffffff))', color: 'var(--text-primary, #0f172a)', borderColor: 'var(--border-color, #cbd5e1)' }}>
                  {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
                <input type="date" min={todayIso} value={editDueDate} onChange={(e) => setEditDueDate(e.target.value)} className="px-3 py-2 rounded-xl border" style={{ backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #ffffff))', color: 'var(--text-primary, #0f172a)', borderColor: 'var(--border-color, #cbd5e1)' }} />
              </div>
            </div>
            <div className="px-5 py-3 border-t flex justify-end gap-2" style={{ backgroundColor: 'var(--bg-surface-alt, #f8fafc)', borderColor: 'var(--border-color, #e2e8f0)' }}>
              <button type="button" onClick={() => setEditTask(null)} className="px-3.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer">Hủy</button>
              <button type="button" onClick={() => void handleSaveEdit()} disabled={busyId !== null} className="px-4 py-1.5 rounded-xl text-xs font-bold text-white cursor-pointer" style={{ backgroundColor: 'var(--accent, #2563eb)' }}>Lưu thay đổi</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal nhập lý do trả về / hủy */}
      {reasonModal && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden" style={{ backgroundColor: 'var(--bg-surface, #ffffff)', borderColor: 'var(--border-color, #e2e8f0)', color: 'var(--text-primary, #0f172a)' }}>
            <div className="px-5 py-3.5 border-b flex items-center justify-between" style={{ backgroundColor: 'var(--bg-surface-alt, #f8fafc)', borderColor: 'var(--border-color, #e2e8f0)' }}>
              <h3 className="text-sm font-extrabold">
                {reasonModal.mode === 'reject' ? 'Trả công việc về làm lại' : 'Hủy công việc'}
              </h3>
              <button type="button" onClick={() => setReasonModal(null)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-2 text-xs">
              <p>Công việc: <strong>{reasonModal.task.title}</strong></p>
              <textarea
                rows={3}
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                placeholder={reasonModal.mode === 'reject' ? 'Nhập lý do yêu cầu làm lại (bắt buộc)...' : 'Nhập lý do hủy công việc (bắt buộc)...'}
                className="w-full px-3 py-2 rounded-xl border"
                style={{ backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #ffffff))', color: 'var(--text-primary, #0f172a)', borderColor: 'var(--border-color, #cbd5e1)' }}
              />
            </div>
            <div className="px-5 py-3 border-t flex justify-end gap-2" style={{ backgroundColor: 'var(--bg-surface-alt, #f8fafc)', borderColor: 'var(--border-color, #e2e8f0)' }}>
              <button type="button" onClick={() => setReasonModal(null)} className="px-3.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer">Đóng</button>
              <button
                type="button"
                onClick={() => void handleSubmitReason()}
                disabled={busyId !== null}
                className={`px-4 py-1.5 rounded-xl text-xs font-bold text-white cursor-pointer ${reasonModal.mode === 'reject' ? 'bg-amber-600' : 'bg-rose-600'}`}
              >
                Xác nhận
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
