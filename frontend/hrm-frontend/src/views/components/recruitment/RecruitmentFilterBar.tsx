import React from 'react';
import { Filter, Sparkles, ArrowUpDown, Loader2, Square } from 'lucide-react';
import { CandidateFilterCriteria } from '../../../types/candidate.types';

interface AIBatchStats {
  processed: number;
  succeeded: number;
  failed: number;
  remaining: number;
  skippedNoCv: number;
}

interface RecruitmentFilterBarProps {
  filters: CandidateFilterCriteria;
  isAiEvaluating: boolean;
  aiProgress: number;
  aiBatchStats?: AIBatchStats | null;
  isAiSorted?: boolean;
  onFilterChange: (field: keyof CandidateFilterCriteria, value: any) => void;
  onToggleShowRejected: () => void;
  onToggleShowHired: () => void;
  onRunAiEvaluation: () => void;
  onStopAiEvaluation?: () => void;
  onToggleAiSort?: () => void;
}

export const RecruitmentFilterBar: React.FC<RecruitmentFilterBarProps> = ({
  filters,
  isAiEvaluating,
  aiProgress,
  aiBatchStats = null,
  isAiSorted = false,
  onFilterChange,
  onToggleShowRejected,
  onToggleShowHired,
  onRunAiEvaluation,
  onStopAiEvaluation,
  onToggleAiSort,
}) => {
  const inputStyle: React.CSSProperties = {
    backgroundColor: 'var(--bg-page, #f8fafc)',
    borderColor: 'var(--border-color, #cbd5e1)',
    color: 'var(--text-primary, #0f172a)',
  };

  return (
    <div className="space-y-3">
      {/* Thanh tiến trình thật khi chạy AI Semantic Matching theo lô */}
      {(isAiEvaluating || aiBatchStats) && (
        <div
          className="rounded-xl p-3 border shadow-xs space-y-1.5"
          style={{
            backgroundColor: 'var(--bg-surface, #ffffff)',
            borderColor: isAiEvaluating ? '#8b5cf6' : 'var(--border-color, #e2e8f0)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
            <span
              className="flex items-center gap-1.5"
              style={{ color: 'var(--text-primary, #0f172a)' }}
            >
              {isAiEvaluating ? (
                <Loader2 className="w-4 h-4 text-violet-600 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4 text-violet-600" />
              )}
              {isAiEvaluating
                ? 'AI Semantic đang chấm & phân tích CV ứng viên theo lô...'
                : 'Kết quả đánh giá AI (Semantic) gần nhất'}
            </span>
            <div
              className="flex items-center gap-3 text-[11px] font-mono"
              style={{ color: 'var(--text-secondary, #475569)' }}
            >
              {aiBatchStats && (
                <>
                  <span>
                    Thành công: <strong className="text-emerald-600">{aiBatchStats.succeeded}</strong>
                  </span>
                  <span>
                    Lỗi: <strong className="text-rose-600">{aiBatchStats.failed}</strong>
                  </span>
                  <span>
                    Còn lại: <strong>{aiBatchStats.remaining}</strong>
                  </span>
                  {aiBatchStats.skippedNoCv > 0 && (
                    <span>
                      Thiếu CV/tin: <strong>{aiBatchStats.skippedNoCv}</strong>
                    </span>
                  )}
                </>
              )}
              {isAiEvaluating && <span>{aiProgress}%</span>}
            </div>
          </div>
          {isAiEvaluating && (
            <div
              className="w-full rounded-full h-1.5 overflow-hidden"
              style={{ backgroundColor: 'var(--border-color, #e2e8f0)' }}
            >
              <div
                className="bg-violet-600 h-1.5 rounded-full transition-all duration-300 ease-out"
                style={{ width: `${Math.max(6, aiProgress)}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Dải công cụ lọc & AI Semantic */}
      <div
        className="rounded-xl p-3 border shadow-sm flex flex-wrap items-center gap-2.5"
        style={{
          backgroundColor: 'var(--bg-surface, #ffffff)',
          borderColor: 'var(--border-color, #e2e8f0)',
        }}
      >
        <div className="p-1" style={{ color: 'var(--accent, #0284c7)' }}>
          <Filter className="w-4 h-4" />
        </div>

        {/* Input: Tên ứng viên */}
        <input
          type="text"
          placeholder="Tên ứng viên"
          value={filters.searchName}
          onChange={(e) => onFilterChange('searchName', e.target.value)}
          className="text-xs px-3 py-1.5 border rounded-lg focus:outline-none w-36 sm:w-44"
          style={inputStyle}
        />

        {/* Input: Vị trí ứng tuyển */}
        <input
          type="text"
          placeholder="Vị trí ứng tuyển"
          value={filters.appliedPosition}
          onChange={(e) => onFilterChange('appliedPosition', e.target.value)}
          className="text-xs px-3 py-1.5 border rounded-lg focus:outline-none w-36 sm:w-44"
          style={inputStyle}
        />

        {/* Nút chạy AI Semantic chấm CV thật theo lô */}
        {!isAiEvaluating ? (
          <button
            type="button"
            onClick={onRunAiEvaluation}
            className="text-xs font-bold px-3.5 py-1.5 rounded-lg text-white bg-violet-600 hover:bg-violet-700 transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
            title="Chạy AI Gemini chấm điểm & phân tích ngữ nghĩa theo lô cho các CV chưa chấm hoặc bị lỗi"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Đánh giá AI (Semantic)</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onStopAiEvaluation}
            className="text-xs font-bold px-3.5 py-1.5 rounded-lg text-white bg-rose-600 hover:bg-rose-700 transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Square className="w-3 h-3" />
            <span>Dừng chạy AI</span>
          </button>
        )}

        {/* Nút Bật / Tắt xếp hạng theo điểm AI */}
        {onToggleAiSort && (
          <button
            type="button"
            onClick={onToggleAiSort}
            className={`text-xs font-semibold px-3 py-1.5 rounded-lg border transition-all flex items-center gap-1.5 cursor-pointer ${
              isAiSorted
                ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                : ''
            }`}
            style={
              isAiSorted
                ? undefined
                : {
                    backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                    borderColor: 'var(--border-color, #cbd5e1)',
                    color: 'var(--text-primary, #0f172a)',
                  }
            }
            title={
              isAiSorted
                ? 'Đang xếp hạng điểm AI cao nhất lên đầu. Bấm để quay về mặc định.'
                : 'Bấm để xếp hạng ứng viên theo điểm AI giảm dần'
            }
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span>{isAiSorted ? 'Đang xếp hạng AI ▾' : 'Xếp hạng theo AI'}</span>
          </button>
        )}

        {/* Top K khi đang xếp hạng AI */}
        {isAiSorted && (
          <div className="flex items-center space-x-1.5 text-xs">
            <span style={{ color: 'var(--text-muted, #64748b)' }}>Hiển thị:</span>
            <select
              value={filters.topK}
              onChange={(e) => onFilterChange('topK', Number(e.target.value))}
              className="text-xs px-2 py-1 border rounded-lg focus:outline-none cursor-pointer"
              style={inputStyle}
            >
              <option value={0}>Tất cả</option>
              <option value={10}>Top 10</option>
              <option value={20}>Top 20</option>
              <option value={50}>Top 50</option>
            </select>
          </div>
        )}

        {/* Button: Hiện / Ẩn ứng viên không đạt */}
        <button
          type="button"
          onClick={onToggleShowRejected}
          className="text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
            borderColor: 'var(--border-color, #cbd5e1)',
            color: 'var(--text-primary, #0f172a)',
          }}
        >
          {filters.showRejected ? 'Ẩn không đạt' : 'Hiện không đạt'}
        </button>

        {/* Button: Hiện / Ẩn ứng viên đã tuyển dụng */}
        <button
          type="button"
          onClick={onToggleShowHired}
          className="text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
            borderColor: 'var(--border-color, #cbd5e1)',
            color: 'var(--text-primary, #0f172a)',
          }}
        >
          {filters.showHired !== false ? 'Ẩn đã tuyển' : 'Hiện đã tuyển'}
        </button>
      </div>
    </div>
  );
};
