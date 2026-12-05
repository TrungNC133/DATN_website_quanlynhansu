import React, { useEffect, useState } from 'react';
import { Candidate, MustHaveCheckItem } from '../../../types/candidate.types';
import { CandidateModel } from '../../../models/candidate.model';
import {
  X,
  Sparkles,
  RefreshCw,
  Edit3,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  FileText,
  Loader2,
  Phone,
  Calendar,
  ChevronDown,
  ChevronUp,
  ThumbsUp,
  ShieldAlert,
  Check,
  Minus,
} from 'lucide-react';

interface CandidateDetailModalProps {
  isOpen: boolean;
  candidate: Candidate | null;
  isRescoring: boolean;
  onClose: () => void;
  onRescore: (id: number | string) => void;
  onOpenEdit: (candidate: Candidate) => void;
  onApprove?: (id: number | string) => void;
}

const FIELD_MATCH_LABELS: Record<string, { label: string; style: string }> = {
  same: { label: 'Cùng chuyên ngành', style: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  related: { label: 'Ngành liên quan', style: 'bg-amber-50 text-amber-700 border-amber-200' },
  different: { label: 'Trái ngành hoàn toàn', style: 'bg-rose-50 text-rose-700 border-rose-200' },
};

export const CandidateDetailModal: React.FC<CandidateDetailModalProps> = ({
  isOpen,
  candidate,
  isRescoring,
  onClose,
  onRescore,
  onOpenEdit,
  onApprove,
}) => {
  const [showRubricDetails, setShowRubricDetails] = useState<boolean>(true);
  const [loadingCv, setLoadingCv] = useState<boolean>(false);
  const [cvError, setCvError] = useState<string | null>(null);

  useEffect(() => {
    setCvError(null);
    setLoadingCv(false);
  }, [candidate?.id, isOpen]);

  if (!isOpen || !candidate) return null;

  const handleViewCv = async () => {
    if (loadingCv) return;
    setLoadingCv(true);
    setCvError(null);
    try {
      await CandidateModel.openCandidateCvInNewTab(candidate.id);
    } catch (err: any) {
      setCvError(err?.message || 'Không tải được CV');
    } finally {
      setLoadingCv(false);
    }
  };

  const hasScore = candidate.aiScore !== undefined && candidate.aiScore !== null;
  const score = hasScore ? Number(candidate.aiScore) : null;
  const isScoring = candidate.aiStatus === 'Đang chấm' || isRescoring;
  const isUnder30 = score !== null && score < 30;
  const isRejected = isUnder30 || candidate.status === 'Không đạt tiêu chuẩn';

  const criteria = candidate.aiCriteriaScores || null;
  const scoreBreakdown = criteria?.scores || null;
  const mustHaveCheck: MustHaveCheckItem[] = Array.isArray(criteria?.must_have_check)
    ? criteria.must_have_check
    : [];
  const capNotes: string[] = Array.isArray(criteria?.notes) ? criteria.notes : [];
  const fieldMatch = criteria?.field_match;
  const candidateField = criteria?.candidate_field;
  const relevantExp = criteria?.relevant_experience_years;

  const strengths = Array.isArray(candidate.aiStrengths) ? candidate.aiStrengths : [];
  const matchedSkills = Array.isArray(candidate.aiMatchedSkills) ? candidate.aiMatchedSkills : [];
  const missingSkills = Array.isArray(candidate.aiMissingSkills) ? candidate.aiMissingSkills : [];

  const radius = 32;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = score !== null ? circumference - (score / 100) * circumference : circumference;

  const scoreItems = scoreBreakdown
    ? [
        { key: 'skills', label: 'Kỹ năng chuyên môn', value: scoreBreakdown.skills, max: 40 },
        { key: 'experience', label: 'Kinh nghiệm liên quan', value: scoreBreakdown.experience, max: 30 },
        { key: 'education', label: 'Học vấn & Chứng chỉ', value: scoreBreakdown.education, max: 15 },
        { key: 'projects', label: 'Dự án / Thành tựu', value: scoreBreakdown.projects, max: 10 },
        { key: 'soft_skills', label: 'Kỹ năng mềm', value: scoreBreakdown.soft_skills, max: 5 },
      ]
    : [];

  const getBarColor = (val: number, max: number) => {
    const pct = max > 0 ? (val / max) * 100 : 0;
    if (pct >= 70) return 'bg-emerald-500';
    if (pct >= 45) return 'bg-amber-500';
    return 'bg-rose-500';
  };

  const renderFoundBadge = (found: MustHaveCheckItem['found']) => {
    if (found === 'yes') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
          <Check className="w-3 h-3" />
          Có
        </span>
      );
    }
    if (found === 'partial') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">
          <Minus className="w-3 h-3" />
          Một phần
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
        <X className="w-3 h-3" />
        Không
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto animate-fadeIn">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl overflow-hidden border border-slate-200 my-6 text-slate-800">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#0284c7] via-[#0284c7] to-[#10b981] px-5 py-4 text-white flex items-center justify-between shadow-sm">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-white/20 backdrop-blur-xs flex items-center justify-center text-white shrink-0">
              <Sparkles className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white tracking-wide flex items-center gap-2">
                <span>Chi Tiết Đánh Giá AI Hồ Sơ Ứng Viên</span>
                <span className="text-[11px] font-mono font-normal bg-white/20 px-2 py-0.5 rounded-md">
                  #{candidate.id}
                </span>
              </h3>
              <p className="text-xs text-sky-100">
                Kỹ năng 40, Kinh nghiệm 30, Học vấn 15, Dự án 10, Kỹ năng mềm 5 (tổng 100)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 max-h-[78vh] overflow-y-auto custom-scrollbar space-y-5 text-xs">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* CỘT TRÁI: TÓM TẮT HỒ SƠ */}
            <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col justify-between space-y-4">
              <div className="space-y-4">
                <div className="text-[10px] font-bold text-sky-600 uppercase tracking-wider flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-sky-500"></span>
                  <span>Tóm Tắt Hồ Sơ Ứng Viên</span>
                </div>

                <div className="border-b border-slate-200 pb-3.5">
                  <h4 className="text-lg font-black text-slate-900 tracking-tight">
                    {candidate.fullName || 'Ứng viên'}
                  </h4>
                  <div className="text-xs text-slate-600 font-medium mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="uppercase font-bold text-sky-700">
                      {candidate.appliedPosition || 'Vị trí ứng tuyển'}
                    </span>
                    <span>·</span>
                    <span className="text-slate-500">{candidate.email}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-500 text-[11px] mt-2">
                    {candidate.phone && (
                      <span className="flex items-center gap-1">
                        <Phone className="w-3 h-3 text-slate-400" />
                        <span>{candidate.phone}</span>
                      </span>
                    )}
                    {candidate.birthDate && candidate.birthDate !== '-' && (
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-slate-400" />
                        <span>{candidate.birthDate}</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Chuyên ngành & kinh nghiệm liên quan */}
                {(candidateField || fieldMatch || relevantExp !== undefined) && (
                  <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-1.5">
                    {candidateField && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">Lĩnh vực ứng viên:</span>
                        <span className="font-bold text-slate-800 text-right">{candidateField}</span>
                      </div>
                    )}
                    {fieldMatch && FIELD_MATCH_LABELS[fieldMatch] && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">Khớp chuyên ngành:</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border ${FIELD_MATCH_LABELS[fieldMatch].style}`}
                        >
                          {FIELD_MATCH_LABELS[fieldMatch].label}
                        </span>
                      </div>
                    )}
                    {relevantExp !== undefined && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">Kinh nghiệm liên quan:</span>
                        <span className="font-bold text-slate-800">{relevantExp} năm</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Điểm mạnh */}
                <div className="space-y-2">
                  <div className="font-bold text-[11px] text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                    <ThumbsUp className="w-3.5 h-3.5 text-amber-500" />
                    <span>Điểm Mạnh Được Nhận Diện</span>
                  </div>
                  {strengths.length > 0 ? (
                    <ul className="space-y-1.5 text-slate-700 text-xs">
                      {strengths.map((str, sIdx) => (
                        <li key={sIdx} className="flex items-start gap-2">
                          <span className="text-sky-600 font-black">•</span>
                          <span className="leading-relaxed">{str}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-slate-400 italic">Chưa có dữ liệu phân tích.</p>
                  )}
                </div>

                {/* Kỹ năng trong CV */}
                <div className="space-y-2 pt-1 border-t border-slate-200">
                  <div className="font-bold text-[11px] text-slate-800 uppercase tracking-wide">
                    Kỹ Năng Được Nhận Diện Trong CV
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {candidate.skills && candidate.skills.length > 0 ? (
                      candidate.skills.map((sk, idx) => (
                        <span
                          key={idx}
                          className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-white border border-slate-200 text-slate-700 shadow-2xs"
                        >
                          {sk}
                        </span>
                      ))
                    ) : (
                      <span className="text-slate-400 italic">Chưa trích xuất được kỹ năng.</span>
                    )}
                  </div>
                </div>

                {/* Tệp CV */}
                <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="font-bold text-slate-800 block truncate text-xs">
                          {candidate.hasCv
                            ? candidate.cvFileName || `CV-${candidate.id}`
                            : 'Chưa đính kèm CV'}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {candidate.hasCv ? 'Tài liệu hồ sơ gốc (bảo mật)' : 'Ứng viên chưa tải lên tệp CV'}
                        </span>
                      </div>
                    </div>

                    {candidate.hasCv && (
                      <button
                        type="button"
                        onClick={() => void handleViewCv()}
                        disabled={loadingCv}
                        className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-sky-600 hover:bg-sky-700 text-white transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        {loadingCv ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ExternalLink className="w-3.5 h-3.5" />
                        )}
                        <span>{loadingCv ? 'Đang tải...' : 'Xem CV'}</span>
                      </button>
                    )}
                  </div>

                  {cvError && (
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{cvError}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-xs">
                <span className="text-slate-500">Trạng thái hệ thống:</span>
                <span className="px-2.5 py-0.5 rounded-full font-bold text-xs bg-amber-100 text-amber-800 border border-amber-200">
                  {isUnder30 ? 'Không đạt tiêu chuẩn' : candidate.status || 'Chờ phê duyệt'}
                </span>
              </div>
            </div>

            {/* CỘT PHẢI: ĐIỂM SỐ, RUBRIC 5 MỤC, MUST-HAVE CHECK & NOTES */}
            <div className="lg:col-span-7 space-y-4">
              {/* Card Điểm tổng hợp */}
              <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs flex flex-col sm:flex-row items-center gap-4">
                <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
                  <svg className="w-20 h-20 transform -rotate-90" viewBox="0 0 72 72">
                    <circle
                      cx="36"
                      cy="36"
                      r={radius}
                      stroke="currentColor"
                      strokeWidth="6"
                      className="text-slate-100"
                      fill="transparent"
                    />
                    <circle
                      cx="36"
                      cy="36"
                      r={radius}
                      stroke="currentColor"
                      strokeWidth="6"
                      strokeDasharray={circumference}
                      strokeDashoffset={isScoring ? circumference * 0.5 : strokeDashoffset}
                      strokeLinecap="round"
                      className={
                        score === null
                          ? 'text-slate-300'
                          : score >= 70
                          ? 'text-emerald-500'
                          : score >= 45
                          ? 'text-amber-500'
                          : 'text-rose-500'
                      }
                      fill="transparent"
                    />
                  </svg>
                  <div className="absolute flex flex-col items-center justify-center text-center">
                    <span className="text-xl font-black text-slate-900 leading-none">
                      {isScoring ? '...' : score !== null ? score : '--'}
                    </span>
                    <span className="text-[9px] font-bold text-slate-400 leading-tight">/100</span>
                  </div>
                </div>

                <div className="flex-1 text-center sm:text-left">
                  <h4 className="text-base font-bold text-slate-900">Điểm hồ sơ ứng viên</h4>
                  <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                    Kỹ năng 40, Kinh nghiệm 30, Học vấn 15, Dự án 10, Kỹ năng mềm 5 (tổng 100). Điểm cuối được hệ thống tính và áp trần theo mức độ khớp ngành &amp; must-have.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowRubricDetails(!showRubricDetails)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-600 hover:text-sky-700 mt-1.5 cursor-pointer"
                  >
                    <span>{showRubricDetails ? 'Ẩn chi tiết chấm điểm' : 'Xem chi tiết chấm điểm'}</span>
                    {showRubricDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {/* Cảnh báo giới hạn điểm (notes từ backend compute_final_score) */}
              {capNotes.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-rose-800 font-bold text-[11px] uppercase">
                    <ShieldAlert className="w-4 h-4 text-rose-600" />
                    <span>Ghi Chú Giới Hạn Điểm Hệ Thống</span>
                  </div>
                  <ul className="space-y-1 text-rose-700 text-xs">
                    {capNotes.map((note, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <span className="font-bold">•</span>
                        <span>{note}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Chi tiết 5 mục điểm */}
              {showRubricDetails && (
                <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-3">
                  <div className="text-[11px] font-bold text-slate-800 uppercase tracking-wide flex items-center justify-between">
                    <span>Điểm Chi Tiết Theo 5 Hạng Mục</span>
                    <span className="text-[10px] text-slate-400 font-normal">Tổng 100 điểm</span>
                  </div>

                  {scoreItems.length > 0 ? (
                    <div className="space-y-2.5">
                      {scoreItems.map((item) => {
                        const pct = Math.min(100, Math.round((item.value / item.max) * 100));
                        return (
                          <div key={item.key} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-slate-800">
                                {item.label} ({item.max}đ)
                              </span>
                              <span className="font-bold text-slate-700 font-mono">
                                {item.value}/{item.max}
                              </span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${getBarColor(item.value, item.max)}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-slate-500 italic">
                      {candidate.aiStatus === 'Lỗi phân tích'
                        ? 'Phân tích AI thất bại. Vui lòng bấm "Chấm lại bằng AI".'
                        : 'Hồ sơ chưa được chấm theo thang điểm mới. Bấm "Chấm lại bằng AI" để phân tích.'}
                    </p>
                  )}
                </div>
              )}

              {/* Bảng kiểm tra Must-have */}
              {mustHaveCheck.length > 0 && (
                <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-2.5">
                  <div className="text-[11px] font-bold text-slate-800 uppercase tracking-wide">
                    Đối Chiếu Yêu Cầu Bắt Buộc (Must-have)
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="py-2 px-2.5 font-bold">Yêu cầu</th>
                          <th className="py-2 px-2.5 font-bold text-center w-24">Mức độ</th>
                          <th className="py-2 px-2.5 font-bold">Bằng chứng trong CV</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {mustHaveCheck.map((item, idx) => (
                          <tr key={idx}>
                            <td className="py-2 px-2.5 font-semibold text-slate-800 align-top">
                              {item.requirement}
                            </td>
                            <td className="py-2 px-2.5 text-center align-top">
                              {renderFoundBadge(item.found)}
                            </td>
                            <td className="py-2 px-2.5 text-slate-600 align-top leading-relaxed">
                              {item.evidence}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Khối Đánh giá Gemini AI */}
              <div className="p-4 rounded-2xl bg-sky-50/60 border border-sky-200/80 space-y-3">
                <div className="font-bold text-xs text-sky-900 flex items-center space-x-1.5 uppercase tracking-wide">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  <span>Đánh Giá Gemini AI</span>
                </div>
                <p className="text-slate-700 text-xs leading-relaxed bg-white/80 p-3 rounded-xl border border-sky-100">
                  {candidate.aiEvaluation || 'Chưa có nhận xét từ hệ thống AI.'}
                </p>

                {candidate.aiExperienceMatch && (
                  <p className="text-slate-600 text-[11px] bg-white/80 px-3 py-2 rounded-xl border border-slate-200">
                    <strong className="text-slate-800">Kinh nghiệm:</strong> {candidate.aiExperienceMatch}
                  </p>
                )}

                <div className="p-3 bg-white rounded-xl border border-slate-200/80 space-y-2">
                  <div className="text-[11px] font-bold text-emerald-800 uppercase flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Kỹ Năng Phù Hợp ({matchedSkills.length})</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {matchedSkills.length > 0 ? (
                      matchedSkills.map((sk, idx) => (
                        <span
                          key={idx}
                          className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center space-x-1"
                        >
                          <span>✓</span>
                          <span>{sk}</span>
                        </span>
                      ))
                    ) : (
                      <span className="text-[11px] text-slate-500 italic">
                        Không phát hiện kỹ năng chuyên môn phù hợp với vị trí {candidate.appliedPosition || 'này'}.
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-3 bg-white rounded-xl border border-rose-100 space-y-2">
                  <div className="text-[11px] font-bold text-rose-800 uppercase flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                    <span>Điểm Còn Thiếu ({missingSkills.length})</span>
                  </div>
                  {missingSkills.length > 0 ? (
                    <ul className="space-y-1 text-slate-700 text-xs">
                      {missingSkills.map((sk, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="text-rose-500 font-bold">-</span>
                          <span>{sk}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="text-[11px] text-slate-500 italic">
                      Không ghi nhận kỹ năng còn thiếu.
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="bg-slate-50 px-5 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-200">
          <div className="text-[11px] text-slate-500">
            {isRejected
              ? 'Ứng viên có điểm AI < 30 hoặc không đạt tiêu chuẩn nên bị khóa nút duyệt.'
              : 'Dữ liệu phân tích được lưu trữ trực tiếp trong CSDL MySQL.'}
          </div>

          <div className="flex items-center space-x-2.5 self-end sm:self-auto">
            {candidate.status !== 'Đã tuyển dụng' && onApprove && !isRejected && (
              <button
                type="button"
                onClick={() => onApprove(candidate.id)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-[#15803d] hover:bg-[#166534] text-white flex items-center space-x-1.5 shadow-sm transition-all active:scale-95 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Duyệt hồ sơ (Tuyển dụng)</span>
              </button>
            )}

            <button
              type="button"
              disabled={isScoring}
              onClick={() => onRescore(candidate.id)}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-sm transition-all active:scale-95 cursor-pointer ${
                isScoring
                  ? 'bg-sky-100 text-sky-400 cursor-not-allowed'
                  : 'bg-[#0284c7] hover:bg-[#0369a1] text-white'
              }`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isScoring ? 'animate-spin' : ''}`} />
              <span>{isScoring ? 'Đang chấm lại...' : 'Chấm lại bằng AI'}</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenEdit(candidate)}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 flex items-center space-x-1.5 shadow-2xs transition-colors cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5 text-slate-600" />
              <span>Chỉnh sửa</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
