import React, { useEffect, useState } from 'react';
import {
  DollarSign,
  Calendar,
  Eye,
  X,
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
} from 'lucide-react';
import { PayrollModel, formatVND } from '../../../models/payroll.model';
import { PayrollRecord } from '../../../types/payroll.types';

export const MyPayslipsSection: React.FC = () => {
  const [payslips, setPayslips] = useState<PayrollRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [selectedSlip, setSelectedSlip] = useState<PayrollRecord | null>(null);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError('');
    PayrollModel.getMyPayslips()
      .then((data) => {
        if (mounted) setPayslips(data);
      })
      .catch((err: any) => {
        if (mounted) setError(err?.message || 'Không thể tải phiếu lương của bạn');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="space-y-5">
      {/* Banner */}
      <div className="bg-gradient-to-r from-[#0284c7] via-[#0369a1] to-[#10b981] rounded-2xl p-5 text-white shadow-sm flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center">
            <DollarSign className="w-6 h-6 text-white" />
          </div>
          <div>
            <h2 className="text-lg font-bold">Lương của tôi</h2>
            <p className="text-xs text-sky-100">
              Danh sách phiếu lương các kỳ đã chốt chính thức của cá nhân bạn
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-14 text-center text-slate-400 text-sm">
            Đang tải phiếu lương của bạn...
          </div>
        ) : payslips.length === 0 ? (
          <div className="py-14 text-center space-y-2">
            <FileSpreadsheet className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-600">
              Chưa có phiếu lương nào được chốt
            </p>
            <p className="text-xs text-slate-400">
              Phiếu lương sẽ hiển thị tại đây ngay sau khi bộ phận Quản trị chốt kỳ lương hàng tháng.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold uppercase">
                  <th className="py-3.5 px-4">Kỳ lương</th>
                  <th className="py-3.5 px-4 text-center">Ngày công</th>
                  <th className="py-3.5 px-4 text-right">Tổng Gross</th>
                  <th className="py-3.5 px-4 text-right">Bảo hiểm (NLĐ)</th>
                  <th className="py-3.5 px-4 text-right">Thuế TNCN</th>
                  <th className="py-3.5 px-4 text-right">Thực nhận</th>
                  <th className="py-3.5 px-4 text-center">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {payslips.map((slip) => (
                  <tr key={slip.id} className="hover:bg-sky-50/40 transition-colors">
                    <td className="py-3.5 px-4 font-bold text-slate-900">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-sky-600" />
                        <span>
                          Tháng {String(slip.month).padStart(2, '0')}/{slip.year}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] bg-emerald-100 text-emerald-700 font-bold">
                          <CheckCircle2 className="w-3 h-3" />
                          Đã chốt
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-center font-semibold">
                      {slip.work_days}/{slip.standard_days}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold">
                      {formatVND(slip.gross)} ₫
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-amber-700">
                      -{formatVND(slip.insurance)} ₫
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-rose-700">
                      -{formatVND(slip.tax)} ₫
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-extrabold text-emerald-700 text-sm">
                      {formatVND(slip.net_pay)} ₫
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => setSelectedSlip(slip)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs cursor-pointer shadow-2xs"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Xem chi tiết</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal chi tiết phiếu lương */}
      {selectedSlip && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden text-slate-800">
            <div className="bg-gradient-to-r from-[#132968] to-[#0284c7] px-5 py-4 text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">
                  Phiếu lương chi tiết — Tháng {String(selectedSlip.month).padStart(2, '0')}/
                  {selectedSlip.year}
                </h3>
                <p className="text-[11px] text-sky-200">
                  {selectedSlip.full_name} ({selectedSlip.employee_code}) • {selectedSlip.department}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSlip(null)}
                className="text-white/80 hover:text-white p-1 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <span className="text-slate-500 block">Công thực tế / Chuẩn</span>
                  <span className="font-bold text-slate-900 text-sm">
                    {selectedSlip.work_days} / {selectedSlip.standard_days} ngày
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Lương cơ bản hợp đồng</span>
                  <span className="font-mono font-bold text-slate-900 text-sm">
                    {formatVND(selectedSlip.base_salary)} ₫
                  </span>
                </div>
              </div>

              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-slate-600">1. Lương theo ngày công</span>
                  <span className="font-mono font-bold">{formatVND(selectedSlip.base_pay)} ₫</span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-slate-600">2. Phụ cấp cố định</span>
                  <span className="font-mono font-semibold text-emerald-700">
                    +{formatVND(selectedSlip.allowance)} ₫
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-slate-600">
                    3. Tiền tăng ca ({selectedSlip.ot_hours || 0} giờ)
                  </span>
                  <span className="font-mono font-semibold text-sky-700">
                    +{formatVND(selectedSlip.ot_pay || 0)} ₫
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-slate-600">4. Thưởng (khen thưởng)</span>
                  <span className="font-mono font-semibold text-emerald-700">
                    +{formatVND((selectedSlip.reward_pay || 0) + (selectedSlip.reward_pay_nontaxable || 0))} ₫
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-slate-600">5. Thưởng KPI</span>
                  <span className="font-mono font-semibold text-indigo-700">
                    +{formatVND(selectedSlip.kpi_pay || 0)} ₫
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-slate-600">6. Thưởng khác (nhập tay)</span>
                  <span className="font-mono font-semibold text-emerald-700">
                    +{formatVND(selectedSlip.bonus)} ₫
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-slate-600">7. Khấu trừ khác</span>
                  <span className="font-mono font-semibold text-rose-600">
                    -{formatVND(selectedSlip.deduction)} ₫
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5 bg-slate-50 font-bold">
                  <span className="text-slate-800">Tổng thu nhập (Gross)</span>
                  <span className="font-mono text-slate-900">{formatVND(selectedSlip.gross)} ₫</span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-slate-600">8. Bảo hiểm bắt buộc (NLĐ)</span>
                  <span className="font-mono font-semibold text-amber-700">
                    -{formatVND(selectedSlip.insurance)} ₫
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-slate-600">9. Thu nhập tính thuế TNCN</span>
                  <span className="font-mono text-slate-700">
                    {formatVND(selectedSlip.taxable_income)} ₫
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-slate-600">10. Thuế TNCN</span>
                  <span className="font-mono font-semibold text-rose-700">
                    -{formatVND(selectedSlip.tax)} ₫
                  </span>
                </div>
                <div className="flex justify-between px-4 py-3 bg-emerald-50 border-t border-emerald-200">
                  <span className="font-extrabold text-emerald-900 text-sm">
                    THỰC NHẬN (NET PAY)
                  </span>
                  <span className="font-mono font-extrabold text-emerald-700 text-base">
                    {formatVND(selectedSlip.net_pay)} ₫
                  </span>
                </div>
              </div>

              {selectedSlip.kpi_detail && selectedSlip.kpi_detail.length > 0 && (
                <div className="border border-indigo-200 rounded-xl overflow-hidden">
                  <div className="bg-indigo-50 px-3 py-2 font-bold text-indigo-900">
                    Chi tiết Thưởng KPI ({formatVND(selectedSlip.kpi_pay || 0)} ₫)
                  </div>
                  <div className="divide-y divide-slate-100">
                    {selectedSlip.kpi_detail.map((kd, idx) => (
                      <div key={`${kd.period_id}-${idx}`} className="flex justify-between px-3 py-2 text-[11px]">
                        <span>
                          <strong>{kd.period_name || `Kỳ #${kd.period_id}`}</strong> — Xếp loại{' '}
                          <strong className="text-indigo-700">{kd.grade}</strong> (Chuẩn{' '}
                          {formatVND(kd.kpi_bonus_base)} ₫ × {Math.round(kd.factor * 100)}%)
                        </span>
                        <span className="font-mono font-bold text-indigo-700">
                          +{formatVND(kd.amount)} ₫
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedSlip.ot_detail && selectedSlip.ot_detail.length > 0 && (
                <div className="border border-sky-200 rounded-xl overflow-hidden">
                  <div className="bg-sky-50 px-3 py-2 font-bold text-sky-900">
                    Chi tiết tăng ca từng ngày (Miễn thuế: {formatVND(selectedSlip.ot_exempt || 0)} ₫)
                  </div>
                  <div className="divide-y divide-slate-100">
                    {selectedSlip.ot_detail.map((d, idx) => (
                      <div key={`${d.work_date}-${idx}`} className="flex justify-between px-3 py-2 text-[11px]">
                        <span>
                          <strong className="font-mono">{d.work_date}</strong> ({d.ot_type}) — duyệt{' '}
                          {d.approved_hours}h / thực tế {d.actual_hours}h → tính{' '}
                          <strong>{d.payable_hours}h</strong>
                        </span>
                        <span className="font-mono font-bold text-sky-700">
                          {formatVND(d.ot_pay)} ₫
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedSlip.reward_detail && selectedSlip.reward_detail.length > 0 && (
                <div className="border border-emerald-200 rounded-xl overflow-hidden">
                  <div className="bg-emerald-50 px-3 py-2 font-bold text-emerald-900">
                    Chi tiết Thưởng (khen thưởng) — Miễn thuế:{' '}
                    {formatVND(selectedSlip.reward_pay_nontaxable || 0)} ₫
                  </div>
                  <div className="divide-y divide-slate-100">
                    {selectedSlip.reward_detail.map((d, idx) => (
                      <div key={`${d.record_date}-${idx}`} className="flex justify-between px-3 py-2 text-[11px]">
                        <span>
                          <strong className="font-mono">{d.record_date}</strong> — {d.title} (
                          {d.is_taxable ? 'Chịu thuế' : 'Miễn thuế'})
                        </span>
                        <span className="font-mono font-bold text-emerald-700">
                          +{formatVND(d.amount)} ₫
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedSlip.note && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                  <span className="font-bold block mb-0.5">Ghi chú từ Nhân sự:</span>
                  <span>{selectedSlip.note}</span>
                </div>
              )}

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedSlip(null)}
                  className="px-4 py-2 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold cursor-pointer"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
