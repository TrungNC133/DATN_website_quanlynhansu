import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import {
  AIAcceptResult,
  PerformanceModel,
  PeriodStatus,
} from '../../../models/performance.model';

interface AIBulkControlBarProps {
  periodId: number;
  periodStatus: PeriodStatus;
  aiProgress?: { 'Chưa chạy': number; 'Đã gợi ý': number; 'Lỗi': number };
  onCompleted: () => void;
  onOpenForm: (formId: number) => void;
}

export const AIBulkControlBar: React.FC<AIBulkControlBarProps> = ({
  periodId,
  periodStatus,
  aiProgress,
  onCompleted,
  onOpenForm,
}) => {
  const [runningSuggest, setRunningSuggest] = useState(false);
  const stopRef = useRef(false);
  const [suggestStats, setSuggestStats] = useState<{
    processed: number;
    succeeded: number;
    failed: number;
    remaining: number;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<AIAcceptResult | null>(null);
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [accepting, setAccepting] = useState(false);

  if (periodStatus !== 'Mở chấm') {
    return null;
  }

  const handleRunAISuggest = async () => {
    if (runningSuggest) return;
    setRunningSuggest(true);
    stopRef.current = false;
    setErrorMsg(null);
    setSuccessMsg(null);
    let totalProcessed = 0;
    let totalSucceeded = 0;
    let totalFailed = 0;

    try {
      while (!stopRef.current) {
        const res = await PerformanceModel.runAISuggest(periodId, { force: false });
        totalProcessed += res.processed;
        totalSucceeded += res.succeeded;
        totalFailed += res.failed;
        setSuggestStats({
          processed: totalProcessed,
          succeeded: totalSucceeded,
          failed: totalFailed,
          remaining: res.remaining,
        });
        onCompleted();
        if (res.remaining <= 0 || res.processed === 0) {
          break;
        }
      }
      setSuccessMsg(
        totalProcessed === 0
          ? 'Không còn phiếu nào cần AI chấm sơ bộ (tất cả phiếu chưa chấm/nháp đã có gợi ý).'
          : `AI chấm sơ bộ hoàn tất: ${totalSucceeded} thành công, ${totalFailed} lỗi.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Lỗi khi chạy AI chấm sơ bộ.');
    } finally {
      setRunningSuggest(false);
    }
  };

  const handleOpenPreview = async () => {
    setPreviewLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setConfirmChecked(false);
    try {
      const data = await PerformanceModel.acceptAISuggestions(periodId, {
        dry_run: true,
        all: true,
      });
      setPreviewData(data);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể xem trước duyệt hàng loạt.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleBulkAccept = async () => {
    if (!previewData || !confirmChecked || accepting || previewData.accepted_count === 0) return;
    setAccepting(true);
    setErrorMsg(null);
    try {
      const res = await PerformanceModel.acceptAISuggestions(periodId, {
        dry_run: false,
        all: true,
      });
      setPreviewData(null);
      setConfirmChecked(false);
      setSuccessMsg(
        `Đã duyệt và nộp hàng loạt ${res.accepted_count} phiếu (bỏ qua ${res.skipped_count} phiếu cần xem tay).`
      );
      onCompleted();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể duyệt hàng loạt gợi ý AI.');
    } finally {
      setAccepting(false);
    }
  };

  const totalForBar =
    suggestStats ? Math.max(1, suggestStats.processed + suggestStats.remaining) : 1;
  const pct = suggestStats ? Math.round((suggestStats.processed / totalForBar) * 100) : 0;

  return (
    <div
      className="p-4 rounded-2xl border space-y-3"
      style={{
        backgroundColor: 'var(--bg-surface, #ffffff)',
        borderColor: 'var(--border-color, #e2e8f0)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div
            className="flex items-center gap-2 text-xs font-bold"
            style={{ color: 'var(--text-primary, #0f172a)' }}
          >
            <Sparkles className="w-4 h-4 text-violet-600" />
            <span>Hỗ trợ AI chấm sơ bộ & Duyệt hàng loạt</span>
          </div>
          <p className="text-[11px]" style={{ color: 'var(--text-muted, #64748b)' }}>
            AI chỉ đề xuất từ dữ liệu thật ẩn danh; điểm chính thức chỉ có khi người có quyền xác nhận.
            {aiProgress && (
              <>
                {' '}· Đã gợi ý: <strong>{aiProgress['Đã gợi ý']}</strong> · Chưa chạy:{' '}
                <strong>{aiProgress['Chưa chạy']}</strong> · Lỗi:{' '}
                <strong className={aiProgress['Lỗi'] > 0 ? 'text-rose-600' : ''}>
                  {aiProgress['Lỗi']}
                </strong>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!runningSuggest ? (
            <button
              type="button"
              onClick={() => void handleRunAISuggest()}
              className="px-3.5 py-2 rounded-lg text-xs font-bold text-white bg-violet-600 hover:bg-violet-700 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              AI chấm sơ bộ
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                stopRef.current = true;
              }}
              className="px-3.5 py-2 rounded-lg text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Square className="w-3 h-3" />
              Dừng chạy
            </button>
          )}

          <button
            type="button"
            disabled={runningSuggest || previewLoading}
            onClick={() => void handleOpenPreview()}
            className="px-3.5 py-2 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
              borderColor: 'var(--border-color, #cbd5e1)',
              color: 'var(--text-primary, #0f172a)',
            }}
          >
            {previewLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            )}
            Xem trước duyệt hàng loạt
          </button>
        </div>
      </div>

      {/* Thanh tiến độ chạy lô 15 phiếu */}
      {(runningSuggest || suggestStats) && (
        <div
          className="p-3 rounded-xl border space-y-1.5"
          style={{
            backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
            borderColor: 'var(--border-color, #e2e8f0)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--text-primary, #0f172a)' }}>
              {runningSuggest && <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-600" />}
              {runningSuggest ? 'Đang chạy AI theo lô 15 phiếu...' : 'Tiến độ lô AI gần nhất'}
            </span>
            {suggestStats && (
              <span className="font-mono" style={{ color: 'var(--text-secondary, #475569)' }}>
                Thành công: <strong className="text-emerald-600">{suggestStats.succeeded}</strong> · Lỗi:{' '}
                <strong className="text-rose-600">{suggestStats.failed}</strong> · Còn lại:{' '}
                <strong>{suggestStats.remaining}</strong> ({pct}%)
              </span>
            )}
          </div>
          <div
            className="w-full h-2 rounded-full overflow-hidden"
            style={{ backgroundColor: 'var(--border-color, #e2e8f0)' }}
          >
            <div
              className="h-full rounded-full bg-violet-600 transition-all duration-300"
              style={{ width: `${Math.min(100, Math.max(runningSuggest ? 8 : 0, pct))}%` }}
            />
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl border border-rose-300 bg-rose-500/10 text-rose-600 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-3 rounded-xl border border-emerald-300 bg-emerald-500/10 text-emerald-700 text-xs flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Modal xem trước & xác nhận duyệt hàng loạt */}
      {previewData && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Xem trước duyệt hàng loạt gợi ý AI"
        >
          <div
            className="w-full max-w-3xl max-h-[90vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-surface, #ffffff)',
              color: 'var(--text-primary, #0f172a)',
              borderColor: 'var(--border-color, #e2e8f0)',
            }}
          >
            <div
              className="px-5 py-4 border-b flex items-center justify-between"
              style={{
                backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                borderColor: 'var(--border-color, #e2e8f0)',
              }}
            >
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-violet-600" />
                <h3 className="text-sm font-bold">Xem trước duyệt hàng loạt gợi ý AI</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewData(null)}
                className="p-1.5 rounded-lg hover:bg-black/10 cursor-pointer"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {/* Thống kê số phiếu & phân bố xếp loại dự kiến */}
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
                <div
                  className="col-span-2 p-3 rounded-xl border"
                  style={{
                    backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                    borderColor: 'var(--border-color, #e2e8f0)',
                  }}
                >
                  <div style={{ color: 'var(--text-muted, #64748b)' }}>Sẽ áp dụng & nộp</div>
                  <div className="text-xl font-extrabold text-emerald-600 mt-0.5">
                    {previewData.accepted_count} phiếu
                  </div>
                </div>
                {(['A', 'B', 'C', 'D'] as const).map((g) => (
                  <div
                    key={g}
                    className="p-3 rounded-xl border text-center"
                    style={{
                      backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                      borderColor: 'var(--border-color, #e2e8f0)',
                    }}
                  >
                    <div style={{ color: 'var(--text-muted, #64748b)' }}>Loại {g}</div>
                    <div className="text-lg font-extrabold mt-0.5">
                      {previewData.grade_distribution[g] ?? 0}
                    </div>
                  </div>
                ))}
              </div>

              {/* Danh sách bị bỏ qua kèm lý do và nút mở từng phiếu */}
              <div className="space-y-2">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                  <span>
                    Phiếu bị tự động bỏ qua — cần xem tay ({previewData.skipped_count})
                  </span>
                </div>
                {previewData.skipped.length === 0 ? (
                  <p style={{ color: 'var(--text-muted, #64748b)' }}>
                    Không có phiếu nào bị bỏ qua.
                  </p>
                ) : (
                  <div
                    className="rounded-xl border divide-y max-h-60 overflow-y-auto"
                    style={{ borderColor: 'var(--border-color, #e2e8f0)' }}
                  >
                    {previewData.skipped.map((item) => (
                      <div
                        key={item.form_id}
                        className="p-3 flex flex-wrap items-center justify-between gap-2"
                        style={{ borderColor: 'var(--border-color, #e2e8f0)' }}
                      >
                        <div className="min-w-0">
                          <div className="font-bold">
                            {item.full_name}{' '}
                            {item.employee_code && (
                              <span
                                className="font-normal"
                                style={{ color: 'var(--text-muted, #64748b)' }}
                              >
                                ({item.employee_code} · {item.department})
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-amber-600 mt-0.5">{item.reason}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewData(null);
                            onOpenForm(item.form_id);
                          }}
                          className="px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                          style={{
                            borderColor: 'var(--border-color, #cbd5e1)',
                            color: 'var(--text-primary, #0f172a)',
                          }}
                        >
                          <ExternalLink className="w-3 h-3" />
                          Mở phiếu
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Hộp xác nhận bắt buộc */}
              <label
                className="flex items-start gap-2.5 p-3.5 rounded-xl border cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                  borderColor: confirmChecked ? '#10b981' : 'var(--border-color, #e2e8f0)',
                }}
              >
                <input
                  type="checkbox"
                  checked={confirmChecked}
                  onChange={(e) => setConfirmChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-emerald-600 cursor-pointer"
                />
                <span className="font-semibold leading-snug">
                  Tôi đã xem xét và chịu trách nhiệm về kết quả này
                </span>
              </label>
            </div>

            <div
              className="px-5 py-3.5 border-t flex items-center justify-end gap-2"
              style={{
                backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                borderColor: 'var(--border-color, #e2e8f0)',
              }}
            >
              <button
                type="button"
                onClick={() => setPreviewData(null)}
                className="px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
                style={{
                  borderColor: 'var(--border-color, #cbd5e1)',
                  color: 'var(--text-primary, #0f172a)',
                }}
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={!confirmChecked || accepting || previewData.accepted_count === 0}
                onClick={() => void handleBulkAccept()}
                className="px-4 py-2 rounded-lg text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {accepting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Duyệt hàng loạt ({previewData.accepted_count} phiếu)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
