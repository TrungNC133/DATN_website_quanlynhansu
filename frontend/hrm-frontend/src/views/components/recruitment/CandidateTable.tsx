import React, { useState } from 'react';
import { Candidate, CandidateFilterCriteria, CandidateStatus } from '../../../types/candidate.types';
import { CandidateModel } from '../../../models/candidate.model';
import { RefreshCw, CheckCircle2, Calendar, AlertTriangle, Clock, FileText, Loader2 } from 'lucide-react';

interface CandidateTableProps {
  candidates: Candidate[];
  totalCount: number;
  filters: CandidateFilterCriteria;
  currentPage: number;
  rowsPerPage: number;
  isAiSorted?: boolean;
  rescoringCandidateId?: number | string | null;
  onPageChange: (page: number) => void;
  onFilterChange: (field: keyof CandidateFilterCriteria, value: any) => void;
  onUpdateStatus: (id: number | string, status: CandidateStatus) => void;
  onDeleteCandidate: (id: number | string) => void;
  onOpenDetail: (candidate: Candidate) => void;
  onOpenEdit: (candidate: Candidate) => void;
  onOpenSchedule?: (candidate: Candidate) => void;
  onRescore?: (id: number | string) => void;
}

export const CandidateTable: React.FC<CandidateTableProps> = ({
  candidates,
  totalCount,
  filters,
  currentPage,
  rowsPerPage,
  isAiSorted = false,
  rescoringCandidateId = null,
  onPageChange,
  onFilterChange,
  onUpdateStatus,
  onDeleteCandidate,
  onOpenDetail,
  onOpenEdit,
  onOpenSchedule,
  onRescore,
}) => {
  const [loadingCvId, setLoadingCvId] = useState<number | string | null>(null);
  const [cvErrorMsg, setCvErrorMsg] = useState<string | null>(null);

  const handleOpenCv = async (candId: number | string) => {
    if (loadingCvId !== null) return;
    setLoadingCvId(candId);
    setCvErrorMsg(null);
    try {
      await CandidateModel.openCandidateCvInNewTab(candId);
    } catch (err: any) {
      setCvErrorMsg(err?.message || 'Không tải được CV');
    } finally {
      setLoadingCvId(null);
    }
  };

  const isSkillMatched = (skillName: string) => {
    if (!filters.skillQuery) return false;
    const queries = filters.skillQuery
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return queries.some((q) => skillName.toLowerCase().includes(q));
  };

  // Badge trạng thái (chỉ ép "Không đạt tiêu chuẩn" khi có điểm AI thật và < 30)
  const renderStatusBadge = (status: CandidateStatus, aiScore?: number | null) => {
    if ((aiScore !== undefined && aiScore !== null && aiScore < 30) || status === 'Không đạt tiêu chuẩn') {
      return (
        <span className="bg-rose-500 text-white text-[11px] font-semibold px-2.5 py-1 rounded shadow-xs whitespace-nowrap">
          Không đạt tiêu chuẩn
        </span>
      );
    }
    switch (status) {
      case 'Chờ phê duyệt':
        return (
          <span className="bg-[#f59e0b] text-white text-[11px] font-semibold px-2.5 py-1 rounded shadow-xs whitespace-nowrap">
            Chờ phê duyệt
          </span>
        );
      case 'Đã tuyển dụng':
        return (
          <span className="bg-[#0284c7] text-white text-[11px] font-semibold px-2.5 py-1 rounded shadow-xs whitespace-nowrap">
            Đã tuyển dụng
          </span>
        );
      case 'Ứng viên tiềm năng':
        return (
          <span className="bg-[#16a34a] text-white text-[11px] font-semibold px-2.5 py-1 rounded shadow-xs whitespace-nowrap">
            Ứng viên tiềm năng
          </span>
        );
      default:
        return <span>{status}</span>;
    }
  };

  const totalPages = Math.ceil(totalCount / rowsPerPage) || 1;
  const startItem = totalCount > 0 ? (currentPage - 1) * rowsPerPage + 1 : 0;
  const endItem = Math.min(currentPage * rowsPerPage, totalCount);

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      {cvErrorMsg && (
        <div className="px-4 py-2.5 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{cvErrorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setCvErrorMsg(null)}
            className="text-rose-500 hover:text-rose-700 font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          {/* Header */}
          <thead className="bg-[#f0f9ff] text-sky-950 font-bold border-b border-gray-200">
            <tr>
              <th
                className="py-2.5 px-3 text-center w-12"
                title={isAiSorted ? 'Xếp hạng tiềm năng theo AI' : 'Thứ tự nộp hồ sơ (người nộp sau lên đầu)'}
              >
                STT
              </th>
              <th className="py-2.5 px-3 whitespace-nowrap">Tên nhân sự</th>
              <th className="py-2.5 px-3 whitespace-nowrap">Email</th>
              <th className="py-2.5 px-3 whitespace-nowrap">Số điện thoại</th>
              <th className="py-2.5 px-3 whitespace-nowrap">Địa chỉ</th>
              <th className="py-2.5 px-3 whitespace-nowrap min-w-[200px]">Kỹ năng</th>
              <th className="py-2.5 px-2 text-center whitespace-nowrap w-24">Kinh nghiệm</th>
              <th className="py-2.5 px-3 whitespace-nowrap">Vị trí ứng tuyển</th>
              <th className="py-2.5 px-3 whitespace-nowrap">Phòng ban</th>
              <th className="py-2.5 px-3 text-center whitespace-nowrap">Ngày sinh</th>
              <th className="py-2.5 px-3 text-center whitespace-nowrap">
                <div className="flex items-center justify-center gap-1.5">
                  <span>Điểm AI (Fit Score)</span>
                  {isAiSorted && (
                    <span className="text-[10px] bg-sky-600 text-white font-bold px-1.5 py-0.5 rounded shadow-2xs">
                      ▼ Cao nhất
                    </span>
                  )}
                </div>
              </th>
              <th className="py-2.5 px-3 text-center whitespace-nowrap">Trạng thái phân tích</th>
              <th className="py-2.5 px-3 text-center whitespace-nowrap">Trạng thái</th>
              <th className="py-2.5 px-3 text-center whitespace-nowrap">Hành động</th>
            </tr>

            {/* Sub-header Filter Row */}
            <tr className="bg-white border-b border-gray-200 font-normal">
              <th className="py-1 px-1"></th>
              <th className="py-1 px-1"></th>
              <th className="py-1 px-1"></th>
              <th className="py-1 px-1"></th>
              <th className="py-1 px-1"></th>

              <th className="py-1.5 px-2">
                <div className="flex items-center space-x-1.5">
                  <input
                    type="text"
                    placeholder="Lọc kỹ năng"
                    value={filters.skillQuery}
                    onChange={(e) => onFilterChange('skillQuery', e.target.value)}
                    className="flex-1 text-[11px] px-2.5 py-1 bg-white border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500 placeholder-gray-400"
                  />
                  <input
                    type="number"
                    min="0"
                    title="Số lượng kỹ năng tối thiểu"
                    value={filters.minSkillCount === 0 ? '' : filters.minSkillCount}
                    placeholder="0"
                    onChange={(e) => onFilterChange('minSkillCount', Number(e.target.value) || 0)}
                    className="w-12 text-[11px] px-1 py-1 bg-white border border-gray-300 rounded text-center focus:outline-none focus:ring-1 focus:ring-blue-500 placeholder-gray-400"
                  />
                </div>
              </th>

              <th className="py-1.5 px-2">
                <input
                  type="number"
                  min="0"
                  title="Kinh nghiệm tối thiểu (năm)"
                  value={filters.minExp === 0 ? '' : filters.minExp}
                  placeholder="0"
                  onChange={(e) => onFilterChange('minExp', Number(e.target.value) || 0)}
                  className="w-full text-[11px] px-1 py-1 bg-white border border-gray-300 rounded text-center focus:outline-none focus:ring-1 focus:ring-blue-500 placeholder-gray-400"
                />
              </th>

              <th className="py-1 px-1"></th>
              <th className="py-1 px-1"></th>
              <th className="py-1 px-1"></th>
              <th className="py-1 px-1"></th>
              <th className="py-1 px-1"></th>

              <th className="py-1.5 px-2 text-center">
                <select
                  value={filters.status}
                  onChange={(e) => onFilterChange('status', e.target.value)}
                  className="text-[11px] px-2 py-1 bg-white border border-gray-300 rounded text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer"
                >
                  <option value="Tất cả trạng thái">Lọc trạng thái ▾</option>
                  <option value="Chờ phê duyệt">Chờ phê duyệt</option>
                  <option value="Đã tuyển dụng">Đã tuyển dụng</option>
                  <option value="Ứng viên tiềm năng">Ứng viên tiềm năng</option>
                  <option value="Không đạt tiêu chuẩn">Không đạt tiêu chuẩn</option>
                </select>
              </th>
              <th className="py-1 px-1"></th>
            </tr>
          </thead>

          {/* Table Body */}
          <tbody className="divide-y divide-gray-100 text-gray-700">
            {candidates.length === 0 ? (
              <tr>
                <td colSpan={14} className="py-10 text-center text-gray-400">
                  Không tìm thấy ứng viên nào phù hợp với điều kiện tìm kiếm.
                </td>
              </tr>
            ) : (
              candidates.map((cand, index) => {
                const isThisRescoring =
                  rescoringCandidateId !== null &&
                  rescoringCandidateId.toString() === cand.id.toString();
                const aiStatus = isThisRescoring ? 'Đang chấm' : cand.aiStatus || 'Chờ phân tích';
                const hasScore = cand.aiScore !== undefined && cand.aiScore !== null;
                const scoreNum = hasScore ? Number(cand.aiScore) : null;

                return (
                  <tr key={cand.id} className="hover:bg-blue-50/40 transition-colors">
                    {/* STT */}
                    <td className="py-3 px-3 text-center text-gray-500">
                      {startItem + index}
                    </td>

                    {/* Tên nhân sự */}
                    <td className="py-3 px-3 font-semibold text-gray-900 whitespace-nowrap">
                      {cand.fullName || 'Ứng viên'}
                    </td>

                    {/* Email */}
                    <td className="py-3 px-3 text-gray-600 whitespace-nowrap">
                      {cand.email}
                    </td>

                    {/* Số điện thoại */}
                    <td className="py-3 px-3 text-gray-600 whitespace-nowrap">
                      {cand.phone || '-'}
                    </td>

                    {/* Địa chỉ */}
                    <td className="py-3 px-3 text-gray-600 truncate max-w-[130px]" title={cand.address}>
                      {cand.address || '-'}
                    </td>

                    {/* Kỹ năng */}
                    <td className="py-3 px-3">
                      {(() => {
                        const rawSkills = Array.isArray(cand.skills) ? cand.skills : [];
                        if (rawSkills.length === 0) {
                          return <span className="text-slate-400 italic text-[11px]">Chưa có</span>;
                        }
                        const topSkills = rawSkills.slice(0, 3);
                        const remainingCount = rawSkills.length - topSkills.length;
                        const otherTooltip = rawSkills.slice(3).join(', ');

                        return (
                          <div className="flex flex-wrap items-center gap-1 max-w-[210px]">
                            {topSkills.map((skill, sIdx) => {
                              const matched = isSkillMatched(skill);
                              return (
                                <span
                                  key={sIdx}
                                  className={`text-[10px] px-2 py-0.5 rounded-md font-medium transition-colors ${
                                    matched
                                      ? 'bg-[#0284c7] text-white font-semibold shadow-xs'
                                      : 'bg-slate-100 text-slate-700 border border-slate-200'
                                  }`}
                                >
                                  {skill}
                                </span>
                              );
                            })}
                            {remainingCount > 0 && (
                              <button
                                type="button"
                                onClick={() => onOpenDetail(cand)}
                                title={`Xem thêm các kỹ năng khác: ${otherTooltip}`}
                                className="text-[10px] px-1.5 py-0.5 rounded-md font-bold bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100 transition-colors cursor-pointer"
                              >
                                +{remainingCount}
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </td>

                    {/* Kinh nghiệm */}
                    <td className="py-3 px-2 text-center text-gray-700 whitespace-nowrap">
                      {cand.experienceYears > 0 ? `${cand.experienceYears} năm` : '0 năm'}
                    </td>

                    {/* Vị trí ứng tuyển */}
                    <td className="py-3 px-3 text-gray-700 whitespace-nowrap">
                      {cand.appliedPosition || '-'}
                    </td>

                    {/* Phòng ban */}
                    <td className="py-3 px-3 text-gray-700 whitespace-nowrap">
                      {cand.department || '-'}
                    </td>

                    {/* Ngày sinh */}
                    <td className="py-3 px-3 text-center text-gray-600 whitespace-nowrap">
                      {cand.birthDate || '-'}
                    </td>

                    {/* Điểm AI (Fit Score) */}
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      {aiStatus === 'Đang chấm' ? (
                        <span className="text-[11px] text-sky-600 font-semibold italic inline-flex items-center justify-center gap-1">
                          <RefreshCw className="w-3 h-3 animate-spin text-sky-500" />
                          <span>Đang tính...</span>
                        </span>
                      ) : scoreNum !== null ? (
                        <div className="flex flex-col items-center gap-1">
                          <span
                            className={`text-xs font-black px-2 py-0.5 rounded shadow-2xs ${
                              scoreNum >= 70
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : scoreNum >= 45
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}
                          >
                            {scoreNum}%
                          </span>
                          <div className="w-16 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                            <div
                              className={`h-full ${
                                scoreNum >= 70
                                  ? 'bg-emerald-500'
                                  : scoreNum >= 45
                                  ? 'bg-amber-500'
                                  : 'bg-rose-500'
                              }`}
                              style={{ width: `${scoreNum}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-300">
                          Chưa chấm / Lỗi
                        </span>
                      )}
                    </td>

                    {/* Trạng thái phân tích */}
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      <div className="flex flex-col items-center gap-1">
                        {aiStatus === 'Đang chấm' ? (
                          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[10px] font-bold text-sky-700 bg-sky-50 border border-sky-300 animate-pulse">
                            <RefreshCw className="w-3 h-3 animate-spin text-sky-600" />
                            <span>Đang chấm</span>
                          </span>
                        ) : aiStatus === 'Lỗi phân tích' ? (
                          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-300">
                            <AlertTriangle className="w-3 h-3 text-rose-600" />
                            <span>Lỗi phân tích</span>
                          </span>
                        ) : aiStatus === 'Chờ phân tích' ? (
                          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-300">
                            <Clock className="w-3 h-3 text-amber-600" />
                            <span>Chờ phân tích</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-300">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>Đã chấm xong</span>
                          </span>
                        )}

                        {(aiStatus === 'Lỗi phân tích' || aiStatus === 'Chờ phân tích') && onRescore && (
                          <button
                            type="button"
                            onClick={() => onRescore(cand.id)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-[10px] font-bold shadow-2xs transition-colors cursor-pointer"
                          >
                            <RefreshCw className="w-2.5 h-2.5" />
                            <span>Chấm lại</span>
                          </button>
                        )}
                      </div>
                    </td>

                    {/* Trạng thái */}
                    <td className="py-3 px-3 text-center">
                      {renderStatusBadge(cand.status, scoreNum)}
                    </td>

                    {/* Hành động */}
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      <div className="flex flex-col items-center gap-1">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenDetail(cand)}
                            className="px-2 py-0.5 border border-sky-300 text-sky-600 hover:bg-sky-50 rounded text-[10px] font-semibold transition-colors cursor-pointer"
                          >
                            CHI TIẾT
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenEdit(cand)}
                            className="px-2 py-0.5 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded text-[10px] font-semibold transition-colors cursor-pointer"
                          >
                            SỬA
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCandidate(cand.id)}
                            className="px-2 py-0.5 border border-rose-300 text-rose-500 hover:bg-rose-50 rounded text-[10px] font-semibold transition-colors cursor-pointer"
                          >
                            XÓA
                          </button>
                        </div>

                        {cand.hasCv && (
                          <button
                            type="button"
                            onClick={() => void handleOpenCv(cand.id)}
                            disabled={loadingCvId === cand.id}
                            className="w-full flex items-center justify-center space-x-1 px-2 py-1 border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-700 rounded text-[10px] font-bold transition-colors cursor-pointer disabled:opacity-60"
                            title="Mở xem tệp CV bảo mật"
                          >
                            {loadingCvId === cand.id ? (
                              <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                            ) : (
                              <FileText className="w-3 h-3 shrink-0" />
                            )}
                            <span>{loadingCvId === cand.id ? 'Đang tải CV...' : 'Xem CV'}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onOpenSchedule && onOpenSchedule(cand)}
                          className="w-full flex items-center justify-center space-x-1 px-2 py-1 bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white rounded text-[10px] font-bold shadow-2xs transition-all cursor-pointer"
                          title="Lên lịch phỏng vấn cho ứng viên"
                        >
                          <Calendar className="w-3 h-3 shrink-0" />
                          <span>Lên lịch phỏng vấn</span>
                        </button>

                        {(() => {
                          const isUnder30 = scoreNum !== null && scoreNum < 30;
                          const isRejected = isUnder30 || cand.status === 'Không đạt tiêu chuẩn';

                          if (isRejected) {
                            return (
                              <div className="pt-0.5">
                                <span className="text-[10px] text-rose-500 font-bold italic">
                                  &lt; 30đ (Không duyệt)
                                </span>
                              </div>
                            );
                          }

                          if (cand.status === 'Chờ phê duyệt') {
                            return (
                              <div className="flex items-center gap-1 pt-0.5">
                                <button
                                  onClick={() => onUpdateStatus(cand.id, 'Đã tuyển dụng')}
                                  className="px-2.5 py-1 bg-[#15803d] hover:bg-[#166534] text-white rounded text-[10px] font-bold shadow-xs transition-colors cursor-pointer"
                                >
                                  DUYỆT
                                </button>
                                <button
                                  onClick={() => onUpdateStatus(cand.id, 'Không đạt tiêu chuẩn')}
                                  className="px-2.5 py-1 bg-[#ea580c] hover:bg-[#c2410c] text-white rounded text-[10px] font-bold shadow-xs transition-colors cursor-pointer"
                                >
                                  TỪ CHỐI
                                </button>
                              </div>
                            );
                          }

                          if (cand.status === 'Ứng viên tiềm năng') {
                            return (
                              <div className="flex items-center gap-1 pt-0.5">
                                <button
                                  onClick={() => onUpdateStatus(cand.id, 'Không đạt tiêu chuẩn')}
                                  className="px-2.5 py-1 bg-[#ea580c] hover:bg-[#c2410c] text-white rounded text-[10px] font-bold shadow-xs transition-colors cursor-pointer"
                                >
                                  TỪ CHỐI
                                </button>
                                <button
                                  onClick={() => onUpdateStatus(cand.id, 'Đã tuyển dụng')}
                                  className="px-2.5 py-1 bg-[#0284c7] hover:bg-[#0369a1] text-white rounded text-[10px] font-bold shadow-xs transition-colors cursor-pointer"
                                >
                                  DUYỆT
                                </button>
                              </div>
                            );
                          }

                          return null;
                        })()}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="p-3 bg-white border-t border-gray-200 flex items-center justify-end space-x-6 text-xs text-gray-600 select-none">
        <div className="flex items-center space-x-2">
          <span>Rows per page:</span>
          <span className="font-semibold">{rowsPerPage} ▾</span>
        </div>

        <div>
          {startItem}–{endItem} of {totalCount}
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={() => onPageChange(Math.max(1, currentPage - 1))}
            disabled={currentPage === 1}
            className="p-1 rounded hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent"
          >
            &lt;
          </button>
          <button
            onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
            disabled={currentPage === totalPages}
            className="p-1 rounded hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent"
          >
            &gt;
          </button>
        </div>
      </div>
    </div>
  );
};
