import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import {
  DepartmentTask,
  DepartmentTaskModel,
  TaskStatus,
} from '../../models/departmentTask.model';
import { DepartmentModel } from '../../models/department.model';

interface AllTasksPageProps {
  onNavigate?: (tab: string) => void;
}

const PAGE_SIZE = 20;
const STATUS_FILTERS = ['', 'Chưa làm', 'Đang làm', 'Chờ xác nhận', 'Hoàn thành', 'Đã hủy'];

export const AllTasksPage: React.FC<AllTasksPageProps> = ({ onNavigate }) => {
  const [departments, setDepartments] = useState<string[]>([]);
  const [tasks, setTasks] = useState<DepartmentTask[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [deptFilter, setDeptFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    DepartmentModel.getDepartments()
      .then((list) => setDepartments(list.map((d) => d.name).filter(Boolean)))
      .catch(() => {});
  }, []);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await DepartmentTaskModel.getAllTasks({
        department: deptFilter || undefined,
        status: statusFilter || undefined,
        overdue: overdueOnly ? true : undefined,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      });
      setTasks(res.data);
      setTotal(res.total);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không tải được danh sách công việc toàn công ty.');
    } finally {
      setLoading(false);
    }
  }, [deptFilter, statusFilter, overdueOnly, page]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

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
    <div className="min-h-screen bg-[#f8fafc] flex flex-col font-sans">
      <Header />
      <div className="flex flex-1">
        <Sidebar activeTab="all-tasks" onNavigate={onNavigate} />
        <main className="flex-1 p-6 max-w-6xl space-y-5">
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
                <h1 className="text-lg font-extrabold">Công việc toàn công ty ({total})</h1>
                <p className="text-xs" style={{ color: 'var(--text-secondary, #475569)' }}>
                  Theo dõi tiến độ giao việc của tất cả phòng ban (chỉ xem).
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={deptFilter}
                onChange={(e) => { setDeptFilter(e.target.value); setPage(1); }}
                className="px-3 py-2 rounded-xl border font-semibold"
                style={{
                  backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #ffffff))',
                  color: 'var(--text-primary, #0f172a)',
                  borderColor: 'var(--border-color, #cbd5e1)',
                }}
              >
                <option value="">Tất cả phòng ban</option>
                {departments.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                className="px-3 py-2 rounded-xl border font-semibold"
                style={{
                  backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #ffffff))',
                  color: 'var(--text-primary, #0f172a)',
                  borderColor: 'var(--border-color, #cbd5e1)',
                }}
              >
                {STATUS_FILTERS.map((s) => (
                  <option key={s} value={s}>{s || 'Tất cả trạng thái'}</option>
                ))}
              </select>

              <label
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                  color: 'var(--text-primary, #0f172a)',
                  borderColor: 'var(--border-color, #e2e8f0)',
                }}
              >
                <input
                  type="checkbox"
                  checked={overdueOnly}
                  onChange={(e) => { setOverdueOnly(e.target.checked); setPage(1); }}
                />
                <span>Quá hạn</span>
              </label>

              <button
                type="button"
                onClick={() => void loadTasks()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border font-semibold cursor-pointer"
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

          <div
            className="rounded-2xl border overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-surface, #ffffff)',
              borderColor: 'var(--border-color, #e2e8f0)',
              color: 'var(--text-primary, #0f172a)',
            }}
          >
            {loading ? (
              <div className="py-14 flex items-center justify-center gap-2 text-xs" style={{ color: 'var(--text-muted, #64748b)' }}>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Đang tải danh sách công việc...</span>
              </div>
            ) : errorMsg ? (
              <div className="py-12 text-center space-y-3">
                <div className="inline-flex items-center gap-2 text-xs font-bold text-rose-500">
                  <AlertCircle className="w-4 h-4" />
                  <span>{errorMsg}</span>
                </div>
                <div>
                  <button type="button" onClick={() => void loadTasks()} className="px-4 py-1.5 rounded-xl border text-xs font-bold cursor-pointer">
                    Thử lại
                  </button>
                </div>
              </div>
            ) : tasks.length === 0 ? (
              <div className="py-14 text-center text-xs" style={{ color: 'var(--text-muted, #64748b)' }}>
                Chưa có công việc nào phù hợp bộ lọc.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b" style={{ backgroundColor: 'var(--bg-surface-alt, #f8fafc)', borderColor: 'var(--border-color, #e2e8f0)', color: 'var(--text-secondary, #475569)' }}>
                      <th className="px-4 py-3 font-bold">Phòng ban</th>
                      <th className="px-4 py-3 font-bold">Công việc</th>
                      <th className="px-4 py-3 font-bold">Người nhận</th>
                      <th className="px-4 py-3 font-bold">Người giao</th>
                      <th className="px-4 py-3 font-bold">Ưu tiên</th>
                      <th className="px-4 py-3 font-bold">Hạn</th>
                      <th className="px-4 py-3 font-bold">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
                    {tasks.map((t) => (
                      <tr key={t.id} style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
                        <td className="px-4 py-3 whitespace-nowrap font-semibold">{t.department}</td>
                        <td className="px-4 py-3 max-w-xs">
                          <p className="font-bold">{t.title}</p>
                          {t.description && (
                            <p className="text-[11px] line-clamp-2 mt-0.5" style={{ color: 'var(--text-secondary, #475569)' }}>
                              {t.description}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="font-semibold">{t.assignee_name}</p>
                          <p className="text-[10px]" style={{ color: 'var(--text-muted, #64748b)' }}>{t.assignee_code}</p>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">{t.creator_name || '-'}</td>
                        <td className="px-4 py-3 whitespace-nowrap font-semibold">{t.priority}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span>{t.due_date}</span>
                          {t.is_overdue && (
                            <span className="ml-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                              <AlertTriangle className="w-2.5 h-2.5" /> Quá hạn
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${renderStatusStyle(t.status)}`}>
                            {t.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {total > PAGE_SIZE && (
              <div className="px-5 py-3 border-t flex items-center justify-between text-xs" style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
                <span>Trang <strong>{page}</strong> / {totalPages}</span>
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
        </main>
      </div>
    </div>
  );
};
