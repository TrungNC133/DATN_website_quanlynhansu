import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  Calendar,
  CheckCircle2,
  ClipboardEdit,
  Eye,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  PerformanceForm,
  PerformanceModel,
} from '../../../models/performance.model';
import { PerformanceGradingModal } from './PerformanceGradingModal';

interface DepartmentEvaluationsSectionProps {
  managedDepartment?: string | null;
}

const STATUS_BADGE: Record<string, string> = {
  'Chưa chấm': 'bg-slate-500/15 text-slate-600 border-slate-400/40',
  'Nháp': 'bg-amber-500/15 text-amber-700 border-amber-400/40',
  'Đã nộp': 'bg-emerald-500/15 text-emerald-700 border-emerald-400/40',
  'Bỏ qua': 'bg-rose-500/15 text-rose-600 border-rose-400/40',
};

export const DepartmentEvaluationsSection: React.FC<DepartmentEvaluationsSectionProps> = ({
  managedDepartment,
}) => {
  const [forms, setForms] = useState<PerformanceForm[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [periodFilter, setPeriodFilter] = useState<string>('');
  const [selectedFormId, setSelectedFormId] = useState<number | null>(null);

  const loadAssigned = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await PerformanceModel.getAssignedForms(statusFilter || undefined);
      setForms(res.data);
      setNotice(res.notice || null);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không tải được danh sách phiếu cần chấm.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAssigned();
  }, [statusFilter]);

  const periodOptions = useMemo(() => {
    const map = new Map<string, string>();
    forms.forEach((f) => {
      if (f.period_name) {
        map.set(String(f.period_id), f.period_name);
      }
    });
    return Array.from(map.entries());
  }, [forms]);

  const visibleForms = useMemo(() => {
    if (!periodFilter) return forms;
    return forms.filter((f) => String(f.period_id) === periodFilter);
  }, [forms, periodFilter]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div
        className="p-5 rounded-2xl border flex flex-wrap items-center justify-between gap-4"
        style={{
          backgroundColor: 'var(--bg-surface, #ffffff)',
          borderColor: 'var(--border-color, #e2e8f0)',
        }}
      >
        <div>
          <h2 className="text-lg font-extrabold flex items-center gap-2" style={{ color: 'var(--text-primary, #0f172a)' }}>
            <Award className="w-5 h-5 text-blue-600" />
            Chấm điểm đánh giá hiệu suất
            {managedDepartment ? ` — ${managedDepartment}` : ''}
          </h2>
          <p className="text-xs mt-1" style={{ color: 'var(--text-muted, #64748b)' }}>
            Danh sách phiếu đánh giá được phân công cho Trưởng phòng trong các kỳ đang mở chấm.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {periodOptions.length > 1 && (
            <select
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border text-xs font-medium"
              style={{
                backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #f8fafc))',
                borderColor: 'var(--border-color, #cbd5e1)',
                color: 'var(--text-primary, #0f172a)',
              }}
            >
              <option value="">Tất cả kỳ mở chấm</option>
              {periodOptions.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          )}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border text-xs font-medium"
            style={{
              backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #f8fafc))',
              borderColor: 'var(--border-color, #cbd5e1)',
              color: 'var(--text-primary, #0f172a)',
            }}
          >
            <option value="">Tất cả trạng thái</option>
            <option value="Chưa chấm">Chưa chấm</option>
            <option value="Nháp">Nháp</option>
            <option value="Đã nộp">Đã nộp</option>
          </select>
          <button
            type="button"
            onClick={() => void loadAssigned()}
            className="px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
              borderColor: 'var(--border-color, #cbd5e1)',
              color: 'var(--text-primary, #0f172a)',
            }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Tải lại
          </button>
        </div>
      </div>

      {/* Revoked head notice */}
      {notice && (
        <div className="p-4 rounded-xl border border-amber-400 bg-amber-500/10 text-amber-700 text-sm font-medium flex items-start gap-2.5">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {/* Error */}
      {errorMsg && (
        <div className="p-4 rounded-xl border border-rose-300 bg-rose-500/10 text-rose-600 text-sm font-medium flex items-start gap-2.5">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Table / Empty */}
      <div
        className="rounded-2xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface, #ffffff)',
          borderColor: 'var(--border-color, #e2e8f0)',
        }}
      >
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm" style={{ color: 'var(--text-muted, #64748b)' }}>
            <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
            Đang tải phiếu đánh giá...
          </div>
        ) : visibleForms.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-500 opacity-70" />
            <p className="text-sm font-semibold" style={{ color: 'var(--text-primary, #0f172a)' }}>
              {notice ? 'Không có phiếu đánh giá khả dụng.' : 'Hiện không có phiếu đánh giá nào cần chấm.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr
                  className="border-b"
                  style={{
                    backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                    borderColor: 'var(--border-color, #e2e8f0)',
                    color: 'var(--text-secondary, #475569)',
                  }}
                >
                  <th className="px-4 py-3 font-bold">Nhân viên</th>
                  <th className="px-4 py-3 font-bold">Kỳ đánh giá</th>
                  <th className="px-4 py-3 font-bold">Hạn chấm</th>
                  <th className="px-4 py-3 font-bold">Trạng thái</th>
                  <th className="px-4 py-3 font-bold">Điểm / Xếp loại</th>
                  <th className="px-4 py-3 font-bold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {visibleForms.map((f) => {
                  const isSubmitted = f.status === 'Đã nộp';
                  return (
                    <tr
                      key={f.id}
                      className="border-b last:border-b-0"
                      style={{ borderColor: 'var(--border-color, #e2e8f0)' }}
                    >
                      <td className="px-4 py-3">
                        <div className="font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                          {f.full_name}
                        </div>
                        <div className="text-[11px]" style={{ color: 'var(--text-muted, #64748b)' }}>
                          {f.employee_code ? `${f.employee_code} · ` : ''}
                          {f.position || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-medium" style={{ color: 'var(--text-primary, #0f172a)' }}>
                        {f.period_name || `Kỳ #${f.period_id}`}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1" style={{ color: 'var(--text-secondary, #475569)' }}>
                          <Calendar className="w-3.5 h-3.5" />
                          {f.period_deadline || '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                            STATUS_BADGE[f.status] || ''
                          }`}
                        >
                          {f.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                        {f.total_score !== null ? `${f.total_score.toFixed(2)} (${f.grade || '—'})` : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedFormId(f.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                            isSubmitted
                              ? 'border'
                              : 'bg-blue-600 hover:bg-blue-700 text-white'
                          }`}
                          style={
                            isSubmitted
                              ? {
                                  borderColor: 'var(--border-color, #cbd5e1)',
                                  color: 'var(--text-primary, #0f172a)',
                                }
                              : undefined
                          }
                        >
                          {isSubmitted ? (
                            <>
                              <Eye className="w-3.5 h-3.5" />
                              Xem chi tiết
                            </>
                          ) : (
                            <>
                              <ClipboardEdit className="w-3.5 h-3.5" />
                              Chấm điểm
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedFormId !== null && (
        <PerformanceGradingModal
          formId={selectedFormId}
          onClose={() => setSelectedFormId(null)}
          onSaved={() => void loadAssigned()}
        />
      )}
    </div>
  );
};
