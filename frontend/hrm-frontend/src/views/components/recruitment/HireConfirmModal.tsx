import React, { useState, useEffect } from 'react';
import { X, CheckCircle2, Copy, Check, AlertTriangle, Loader2, UserCheck, KeyRound } from 'lucide-react';
import { Candidate } from '../../../types/candidate.types';
import { HireCandidateResult } from '../../../models/candidate.model';
import { DEFAULT_PROBATION_SALARY, PROBATION_DAYS } from '../../../constants';

interface HireConfirmModalProps {
  isOpen: boolean;
  candidate: Candidate | null;
  isSubmitting: boolean;
  error: string | null;
  result: HireCandidateResult | null;
  onClose: () => void;
  onConfirm: (startDate: string, probationSalary: number) => void;
}

const getTodayISO = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const HireConfirmModal: React.FC<HireConfirmModalProps> = ({
  isOpen,
  candidate,
  isSubmitting,
  error,
  result,
  onClose,
  onConfirm,
}) => {
  const [startDate, setStartDate] = useState<string>(getTodayISO());
  const [probationSalary, setProbationSalary] = useState<number>(DEFAULT_PROBATION_SALARY);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      setStartDate(getTodayISO());
      setProbationSalary(DEFAULT_PROBATION_SALARY);
      setCopied(false);
    }
  }, [isOpen, candidate?.id]);

  if (!isOpen || !candidate) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    onConfirm(startDate, Math.max(0, Math.round(Number(probationSalary) || 0)));
  };

  const handleCopyCredentials = async () => {
    if (!result) return;
    const text = result.temp_password
      ? `Tên đăng nhập: ${result.username || ''}\nMật khẩu tạm: ${result.temp_password}`
      : `Tên đăng nhập: ${result.username || ''}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 animate-fadeIn">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 text-slate-800">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#0284c7] to-[#10b981] px-5 py-4 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center">
              {result ? <KeyRound className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                {result ? 'Kết Quả Tuyển Dụng Ứng Viên' : 'Xác Nhận Duyệt / Tuyển Dụng'}
              </h3>
              <p className="text-[11px] text-sky-100">{candidate.fullName}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        {!result ? (
          <form onSubmit={handleSubmit}>
            <div className="p-5 space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="font-bold text-slate-900 text-sm">{candidate.fullName}</div>
                <div className="text-slate-600">
                  Vị trí: <span className="font-semibold text-sky-700">{candidate.appliedPosition || '-'}</span>
                  {candidate.department ? ` · ${candidate.department}` : ''}
                </div>
                <div className="text-[11px] text-slate-500">
                  Hệ thống sẽ tự động tạo hồ sơ nhân sự (Thử việc), hợp đồng thử việc {PROBATION_DAYS} ngày, hồ sơ lương và tài khoản đăng nhập.
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">
                  Ngày bắt đầu thử việc <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={startDate}
                  disabled={isSubmitting}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7]"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">
                  Lương thử việc (VNĐ) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  required
                  min={1000}
                  step={1000}
                  value={probationSalary}
                  disabled={isSubmitting}
                  onChange={(e) => setProbationSalary(Number(e.target.value))}
                  className="w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7]"
                />
                <p className="text-[11px] text-slate-500">
                  Hiển thị: {Number(probationSalary || 0).toLocaleString('vi-VN')} VNĐ
                </p>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span className="font-medium leading-relaxed">{error}</span>
                </div>
              )}
            </div>

            <div className="bg-slate-50 px-5 py-3.5 flex items-center justify-end gap-2.5 border-t border-slate-200">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-4 py-2 rounded-lg bg-[#15803d] hover:bg-[#166534] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Đang tuyển dụng...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Xác nhận tuyển dụng</span>
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          <div>
            <div className="p-5 space-y-4 text-xs">
              {result.already_hired ? (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-semibold flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>Ứng viên này đã được tuyển trước đó.</span>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  <span>Tuyển dụng thành công! Đã tạo hồ sơ nhân sự, hợp đồng thử việc và tài khoản đăng nhập.</span>
                </div>
              )}

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                {result.employee_code && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Mã nhân viên:</span>
                    <span className="font-mono font-bold text-slate-900">{result.employee_code}</span>
                  </div>
                )}
                {result.contract_code && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Mã hợp đồng:</span>
                    <span className="font-mono font-bold text-slate-900">{result.contract_code}</span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Tên đăng nhập:</span>
                  <span className="font-mono font-bold text-sky-700 text-sm">{result.username || '-'}</span>
                </div>
                {result.temp_password && (
                  <div className="flex items-center justify-between pt-1 border-t border-slate-200">
                    <span className="text-slate-500">Mật khẩu tạm:</span>
                    <span className="font-mono font-black text-rose-600 text-sm tracking-wider bg-rose-50 px-2.5 py-1 rounded border border-rose-200">
                      {result.temp_password}
                    </span>
                  </div>
                )}
              </div>

              {result.temp_password && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-medium leading-relaxed">
                  Mật khẩu chỉ hiển thị một lần, hãy ghi lại và gửi cho nhân viên.
                </div>
              )}
            </div>

            <div className="bg-slate-50 px-5 py-3.5 flex items-center justify-end gap-2.5 border-t border-slate-200">
              {result.username && (
                <button
                  type="button"
                  onClick={handleCopyCredentials}
                  className="px-4 py-2 rounded-lg border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Đã sao chép!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Sao chép tài khoản</span>
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-lg bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
