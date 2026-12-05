import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Database,
  Eye,
  Loader2,
  Play,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  DemoPreviewResponse,
  DemoSeedBatch,
  DemoSeedModel,
  DemoStatusResponse,
} from '../../../models/demoSeed.model';

interface DemoSeedModalProps {
  initialStatus: DemoStatusResponse;
  onClose: () => void;
}

const MODULE_LABELS: Record<string, string> = {
  attendance: 'Chấm công',
  leave: 'Nghỉ phép',
  overtime: 'Tăng ca',
};

export const DemoSeedModal: React.FC<DemoSeedModalProps> = ({
  initialStatus,
  onClose,
}) => {
  const [dateFrom, setDateFrom] = useState<string>(initialStatus.default_from || '2026-11-21');
  const [dateTo, setDateTo] = useState<string>(
    initialStatus.default_to || new Date().toISOString().slice(0, 10)
  );
  const supportedModules =
    initialStatus.supported_modules && initialStatus.supported_modules.length > 0
      ? initialStatus.supported_modules
      : ['attendance'];
  const [selectedModules, setSelectedModules] = useState<string[]>(['attendance']);

  const [previewData, setPreviewData] = useState<DemoPreviewResponse | null>(null);
  const [batches, setBatches] = useState<DemoSeedBatch[]>(initialStatus.batches || []);

  const [loadingPreview, setLoadingPreview] = useState(false);
  const [applying, setApplying] = useState(false);
  const [loadingBatches, setLoadingBatches] = useState(false);
  const [undoingBatchId, setUndoingBatchId] = useState<number | null>(null);

  const [confirmApplyOpen, setConfirmApplyOpen] = useState(false);
  const [confirmUndoBatch, setConfirmUndoBatch] = useState<DemoSeedBatch | null>(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const isBusy = loadingPreview || applying || undoingBatchId !== null;

  const refreshBatches = async () => {
    setLoadingBatches(true);
    try {
      const list = await DemoSeedModel.listBatches();
      setBatches(list);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không tải được danh sách lô dữ liệu mẫu.');
    } finally {
      setLoadingBatches(false);
    }
  };

  useEffect(() => {
    void refreshBatches();
  }, []);

  // Nếu thay đổi ngày hoặc module thì bắt buộc xem trước lại
  const invalidatePreview = () => {
    setPreviewData(null);
    setConfirmApplyOpen(false);
  };

  const toggleModule = (mod: string) => {
    invalidatePreview();
    setSelectedModules((prev) =>
      prev.includes(mod) ? prev.filter((m) => m !== mod) : [...prev, mod]
    );
  };

  const handlePreview = async () => {
    if (isBusy) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setConfirmApplyOpen(false);
    setLoadingPreview(true);
    try {
      const res = await DemoSeedModel.preview({
        from: dateFrom,
        to: dateTo,
        modules: selectedModules,
      });
      setPreviewData(res);
    } catch (err: any) {
      setPreviewData(null);
      setErrorMsg(err?.message || 'Không thể xem trước dữ liệu mẫu.');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleApplyConfirmed = async () => {
    if (isBusy || !previewData) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setApplying(true);
    try {
      const res = await DemoSeedModel.apply({
        from: dateFrom,
        to: dateTo,
        modules: selectedModules,
      });
      setConfirmApplyOpen(false);
      setPreviewData(null);
      setSuccessMsg(res.message);
      await refreshBatches();
    } catch (err: any) {
      setConfirmApplyOpen(false);
      setErrorMsg(err?.message || 'Không thể tạo dữ liệu mẫu.');
    } finally {
      setApplying(false);
    }
  };

  const handleUndoConfirmed = async () => {
    if (isBusy || !confirmUndoBatch) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setUndoingBatchId(confirmUndoBatch.id);
    try {
      const res = await DemoSeedModel.undoBatch(confirmUndoBatch.id);
      setConfirmUndoBatch(null);
      setPreviewData(null);
      setSuccessMsg(res.message);
      await refreshBatches();
    } catch (err: any) {
      setConfirmUndoBatch(null);
      setErrorMsg(err?.message || 'Không thể xóa lô dữ liệu mẫu.');
    } finally {
      setUndoingBatchId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Công cụ dữ liệu mẫu"
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden"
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
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                Công cụ dữ liệu mẫu
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted, #64748b)' }}>
                Tạo và hoàn tác dữ liệu thử nghiệm mà không ghi đè dữ liệu thật
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-black/10 transition-colors cursor-pointer disabled:opacity-40"
            style={{ color: 'var(--text-secondary, #475569)' }}
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          {/* Dòng cảnh báo cố định */}
          <div className="p-3.5 rounded-xl border border-amber-400/70 bg-amber-500/10 text-amber-700 font-bold flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Dữ liệu mẫu chỉ để thử nghiệm, nên xóa trước khi dùng dữ liệu thật.</span>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-xl border border-rose-400/60 bg-rose-500/10 text-rose-600 font-semibold flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3.5 rounded-xl border border-emerald-400/60 bg-emerald-500/10 text-emerald-700 font-semibold flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Cấu hình sinh dữ liệu */}
          <div
            className="p-4 rounded-2xl border space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
              borderColor: 'var(--border-color, #e2e8f0)',
            }}
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="font-bold block mb-1" style={{ color: 'var(--text-primary, #0f172a)' }}>
                  Từ ngày
                </label>
                <input
                  type="date"
                  disabled={isBusy}
                  value={dateFrom}
                  onChange={(e) => {
                    setDateFrom(e.target.value);
                    invalidatePreview();
                  }}
                  className="w-full px-3 py-2 rounded-lg border font-medium"
                  style={{
                    backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
                    borderColor: 'var(--border-color, #cbd5e1)',
                    color: 'var(--text-primary, #0f172a)',
                  }}
                />
              </div>

              <div>
                <label className="font-bold block mb-1" style={{ color: 'var(--text-primary, #0f172a)' }}>
                  Đến ngày
                </label>
                <input
                  type="date"
                  disabled={isBusy}
                  value={dateTo}
                  onChange={(e) => {
                    setDateTo(e.target.value);
                    invalidatePreview();
                  }}
                  className="w-full px-3 py-2 rounded-lg border font-medium"
                  style={{
                    backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
                    borderColor: 'var(--border-color, #cbd5e1)',
                    color: 'var(--text-primary, #0f172a)',
                  }}
                />
              </div>

              <div>
                <label className="font-bold block mb-1" style={{ color: 'var(--text-primary, #0f172a)' }}>
                  Module dữ liệu
                </label>
                <div className="flex flex-wrap gap-2 pt-1">
                  {supportedModules.map((mod) => {
                    const checked = selectedModules.includes(mod);
                    return (
                      <label
                        key={mod}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border cursor-pointer font-semibold select-none"
                        style={{
                          backgroundColor: checked
                            ? 'var(--accent, #2563eb)'
                            : 'var(--bg-surface, #ffffff)',
                          borderColor: checked
                            ? 'var(--accent, #2563eb)'
                            : 'var(--border-color, #cbd5e1)',
                          color: checked ? '#ffffff' : 'var(--text-primary, #0f172a)',
                        }}
                      >
                        <input
                          type="checkbox"
                          disabled={isBusy}
                          checked={checked}
                          onChange={() => toggleModule(mod)}
                          className="sr-only"
                        />
                        <span>{MODULE_LABELS[mod] || mod}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={isBusy || selectedModules.length === 0}
                onClick={handlePreview}
                className="px-4 py-2 rounded-lg border border-blue-600 text-blue-600 hover:bg-blue-600/10 font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {loadingPreview ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
                <span>Xem trước</span>
              </button>

              <button
                type="button"
                disabled={isBusy || !previewData || previewData.will_insert_count <= 0}
                onClick={() => setConfirmApplyOpen(true)}
                title={
                  !previewData
                    ? 'Vui lòng bấm Xem trước trước khi tạo dữ liệu mẫu'
                    : previewData.will_insert_count <= 0
                    ? 'Không có dòng mới cần chèn trong khoảng ngày này'
                    : 'Tạo dữ liệu mẫu'
                }
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                {applying ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                <span>Tạo dữ liệu mẫu</span>
              </button>

              {!previewData && (
                <span className="text-[11px]" style={{ color: 'var(--text-muted, #64748b)' }}>
                  Bấm &quot;Xem trước&quot; để kiểm tra số dòng trước khi tạo.
                </span>
              )}
            </div>
          </div>

          {/* Hộp xác nhận Tạo dữ liệu mẫu */}
          {confirmApplyOpen && previewData && (
            <div className="p-4 rounded-xl border border-blue-400 bg-blue-500/10 space-y-3">
              <div className="font-bold text-sm text-blue-700">
                Xác nhận tạo dữ liệu mẫu?
              </div>
              <p style={{ color: 'var(--text-secondary, #475569)' }}>
                Hệ thống sẽ chèn mới <strong>{previewData.will_insert_count}</strong> dòng chấm công
                trong khoảng <strong>{previewData.date_from}</strong> →{' '}
                <strong>{previewData.date_to}</strong> (giữ nguyên{' '}
                <strong>{previewData.skipped_existing_count}</strong> dòng đã có sẵn). Bạn có thể xóa
                sạch lô này bất cứ lúc nào.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={applying}
                  onClick={handleApplyConfirmed}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {applying && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Xác nhận chèn {previewData.will_insert_count} dòng</span>
                </button>
                <button
                  type="button"
                  disabled={applying}
                  onClick={() => setConfirmApplyOpen(false)}
                  className="px-3 py-2 rounded-lg border font-semibold cursor-pointer"
                  style={{ borderColor: 'var(--border-color, #cbd5e1)' }}
                >
                  Hủy
                </button>
              </div>
            </div>
          )}

          {/* Kết quả Xem trước */}
          {previewData && (
            <div
              className="p-4 rounded-2xl border space-y-3"
              style={{
                backgroundColor: 'var(--bg-surface, #ffffff)',
                borderColor: 'var(--border-color, #e2e8f0)',
              }}
            >
              <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                Kết quả xem trước ({previewData.date_from} → {previewData.date_to})
              </h3>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div
                  className="p-3 rounded-xl border"
                  style={{
                    backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                    borderColor: 'var(--border-color, #e2e8f0)',
                  }}
                >
                  <div style={{ color: 'var(--text-muted, #64748b)' }}>Số dòng sẽ chèn</div>
                  <div className="text-xl font-extrabold text-blue-600 mt-0.5">
                    {previewData.will_insert_count}
                  </div>
                </div>
                <div
                  className="p-3 rounded-xl border"
                  style={{
                    backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                    borderColor: 'var(--border-color, #e2e8f0)',
                  }}
                >
                  <div style={{ color: 'var(--text-muted, #64748b)' }}>Bỏ qua (đã có dữ liệu thật)</div>
                  <div className="text-xl font-extrabold text-emerald-600 mt-0.5">
                    {previewData.skipped_existing_count}
                  </div>
                </div>
                <div
                  className="p-3 rounded-xl border"
                  style={{
                    backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                    borderColor: 'var(--border-color, #e2e8f0)',
                  }}
                >
                  <div style={{ color: 'var(--text-muted, #64748b)' }}>NV đủ điều kiện</div>
                  <div className="text-xl font-extrabold mt-0.5">
                    {previewData.eligible_employee_count}
                  </div>
                </div>
                <div
                  className="p-3 rounded-xl border"
                  style={{
                    backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                    borderColor: 'var(--border-color, #e2e8f0)',
                  }}
                >
                  <div style={{ color: 'var(--text-muted, #64748b)' }}>NV bị loại</div>
                  <div className="text-xl font-extrabold text-amber-600 mt-0.5">
                    {previewData.excluded_count}
                  </div>
                </div>
              </div>

              {/* Phân bố trạng thái dự kiến */}
              {Object.keys(previewData.status_distribution || {}).length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold" style={{ color: 'var(--text-secondary, #475569)' }}>
                    Phân bố trạng thái:
                  </span>
                  {Object.entries(previewData.status_distribution).map(([st, cnt]) => (
                    <span
                      key={st}
                      className="px-2.5 py-1 rounded-full border font-semibold"
                      style={{
                        backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                        borderColor: 'var(--border-color, #cbd5e1)',
                      }}
                    >
                      {st}: <strong>{cnt}</strong>
                    </span>
                  ))}
                </div>
              )}

              {/* Ngày bỏ qua vì kỳ lương đã chốt */}
              {previewData.skipped_finalized_dates.length > 0 && (
                <div className="p-2.5 rounded-lg border border-amber-300 bg-amber-500/10 text-amber-700">
                  Bỏ qua <strong>{previewData.skipped_finalized_dates.length}</strong> ngày thuộc
                  tháng lương đã chốt ({previewData.skipped_finalized_months.join(', ')}).
                </div>
              )}

              {/* Nhân viên bị loại kèm lý do */}
              {previewData.excluded_employees.length > 0 && (
                <div>
                  <div className="font-bold mb-1.5" style={{ color: 'var(--text-secondary, #475569)' }}>
                    Nhân viên bị loại ({previewData.excluded_employees.length}):
                  </div>
                  <div
                    className="max-h-36 overflow-y-auto rounded-xl border"
                    style={{ borderColor: 'var(--border-color, #e2e8f0)' }}
                  >
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr
                          className="border-b"
                          style={{
                            backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                            borderColor: 'var(--border-color, #e2e8f0)',
                          }}
                        >
                          <th className="px-3 py-1.5 font-bold">Họ tên</th>
                          <th className="px-3 py-1.5 font-bold">Phòng ban</th>
                          <th className="px-3 py-1.5 font-bold">Lý do</th>
                        </tr>
                      </thead>
                      <tbody>
                        {previewData.excluded_employees.map((ex, idx) => (
                          <tr
                            key={`${ex.employee_id}-${idx}`}
                            className="border-b last:border-b-0"
                            style={{ borderColor: 'var(--border-color, #e2e8f0)' }}
                          >
                            <td className="px-3 py-1.5 font-semibold">{ex.full_name}</td>
                            <td className="px-3 py-1.5">{ex.department || '—'}</td>
                            <td className="px-3 py-1.5 text-amber-700">{ex.reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Hộp xác nhận Xóa lô */}
          {confirmUndoBatch && (
            <div className="p-4 rounded-xl border border-rose-400 bg-rose-500/10 space-y-3">
              <div className="font-bold text-sm text-rose-600">
                Xác nhận xóa lô dữ liệu mẫu #{confirmUndoBatch.id}?
              </div>
              <p style={{ color: 'var(--text-secondary, #475569)' }}>
                Chỉ xóa các dòng thuộc lô #{confirmUndoBatch.id} ({confirmUndoBatch.date_from} →{' '}
                {confirmUndoBatch.date_to}). Dữ liệu thật và các dòng đã bị HR/nhân viên chỉnh sửa sẽ
                được giữ nguyên.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={undoingBatchId !== null}
                  onClick={handleUndoConfirmed}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {undoingBatchId !== null && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Xác nhận xóa lô #{confirmUndoBatch.id}</span>
                </button>
                <button
                  type="button"
                  disabled={undoingBatchId !== null}
                  onClick={() => setConfirmUndoBatch(null)}
                  className="px-3 py-2 rounded-lg border font-semibold cursor-pointer"
                  style={{ borderColor: 'var(--border-color, #cbd5e1)' }}
                >
                  Hủy
                </button>
              </div>
            </div>
          )}

          {/* Bảng các lô đã tạo */}
          <div
            className="rounded-2xl border overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-surface, #ffffff)',
              borderColor: 'var(--border-color, #e2e8f0)',
            }}
          >
            <div
              className="px-4 py-3 border-b flex items-center justify-between"
              style={{
                backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                borderColor: 'var(--border-color, #e2e8f0)',
              }}
            >
              <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                Các lô dữ liệu mẫu đã tạo ({batches.length})
              </h3>
              <button
                type="button"
                disabled={loadingBatches}
                onClick={() => void refreshBatches()}
                className="px-2.5 py-1 rounded-lg border font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                style={{ borderColor: 'var(--border-color, #cbd5e1)' }}
              >
                <RefreshCw className={`w-3 h-3 ${loadingBatches ? 'animate-spin' : ''}`} />
                <span>Làm mới</span>
              </button>
            </div>

            {batches.length === 0 ? (
              <div className="py-8 text-center" style={{ color: 'var(--text-muted, #64748b)' }}>
                Chưa có lô dữ liệu mẫu nào được tạo.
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
                      <th className="px-3 py-2 font-bold">Lô</th>
                      <th className="px-3 py-2 font-bold">Thời gian tạo</th>
                      <th className="px-3 py-2 font-bold">Khoảng ngày</th>
                      <th className="px-3 py-2 font-bold">Module</th>
                      <th className="px-3 py-2 font-bold text-right">Số dòng</th>
                      <th className="px-3 py-2 font-bold">Trạng thái</th>
                      <th className="px-3 py-2 font-bold text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batches.map((b) => {
                      const isDeleted = b.status === 'Đã xóa';
                      return (
                        <tr
                          key={b.id}
                          className="border-b last:border-b-0"
                          style={{ borderColor: 'var(--border-color, #e2e8f0)' }}
                        >
                          <td className="px-3 py-2 font-bold">#{b.id}</td>
                          <td className="px-3 py-2" style={{ color: 'var(--text-secondary, #475569)' }}>
                            {b.created_at || '—'}
                          </td>
                          <td className="px-3 py-2 font-medium">
                            {b.date_from} → {b.date_to}
                          </td>
                          <td className="px-3 py-2">
                            {b.modules.map((m) => MODULE_LABELS[m] || m).join(', ')}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-bold">
                            {b.summary?.inserted_count ?? 0}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                                isDeleted
                                  ? 'bg-slate-500/15 text-slate-500 border-slate-400/40'
                                  : 'bg-emerald-500/15 text-emerald-700 border-emerald-400/40'
                              }`}
                            >
                              {b.status}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right">
                            {!isDeleted && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmUndoBatch(b)}
                                className="px-2.5 py-1 rounded-lg border border-rose-400/60 text-rose-600 hover:bg-rose-500/10 font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Xóa lô này</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
