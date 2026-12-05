import React, { useEffect, useState } from 'react';
import { X, Save, DollarSign, ShieldCheck } from 'lucide-react';
import { PayrollModel, formatVND } from '../../../models/payroll.model';
import { SalaryProfile } from '../../../types/payroll.types';

interface SalaryProfileModalProps {
  employeeId: number | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export const SalaryProfileModal: React.FC<SalaryProfileModalProps> = ({
  employeeId,
  onClose,
  onSaved,
}) => {
  const [loading, setLoading] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [profile, setProfile] = useState<SalaryProfile | null>(null);

  const [baseSalary, setBaseSalary] = useState<number>(0);
  const [allowance, setAllowance] = useState<number>(0);
  const [kpiBonusBase, setKpiBonusBase] = useState<number>(0);
  const [dependentsCount, setDependentsCount] = useState<number>(0);
  const [hasInsurance, setHasInsurance] = useState<boolean>(true);

  useEffect(() => {
    if (employeeId === null) return;
    let mounted = true;
    setLoading(true);
    setError('');
    PayrollModel.getProfile(employeeId)
      .then((data) => {
        if (!mounted) return;
        setProfile(data);
        setBaseSalary(data.base_salary);
        setAllowance(data.allowance);
        setKpiBonusBase(data.kpi_bonus_base || 0);
        setDependentsCount(data.dependents_count);
        setHasInsurance(data.has_insurance);
      })
      .catch((err: any) => {
        if (!mounted) return;
        setError(err?.message || 'Lỗi tải hồ sơ lương');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [employeeId]);

  if (employeeId === null) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await PayrollModel.updateProfile(employeeId, {
        base_salary: baseSalary,
        allowance,
        kpi_bonus_base: kpiBonusBase,
        dependents_count: dependentsCount,
        has_insurance: hasInsurance,
      });
      onSaved(res.message);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Cập nhật hồ sơ lương thất bại');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden text-slate-800">
        <div className="bg-gradient-to-r from-[#0284c7] to-[#10b981] px-5 py-4 text-white flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center">
              <DollarSign className="w-4 h-4 text-white" />
            </div>
            <div>
              <h3 className="text-sm font-bold">Hồ sơ lương nhân viên</h3>
              <p className="text-[11px] text-sky-100">
                {profile ? `${profile.full_name} • ${profile.department}` : `Mã NV #${employeeId}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/80 hover:text-white p-1 rounded cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-medium">
              {error}
            </div>
          )}

          {loading ? (
            <div className="py-8 text-center text-slate-400">Đang tải hồ sơ lương...</div>
          ) : (
            <>
              <div className="space-y-1">
                <label className="block font-bold text-slate-700">
                  Lương cơ bản hợp đồng (VND/tháng) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  required
                  value={baseSalary}
                  onChange={(e) => setBaseSalary(Math.max(0, Math.round(Number(e.target.value) || 0)))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <p className="text-[11px] text-slate-500">
                  Hiển thị: <strong className="text-sky-700">{formatVND(baseSalary)} VND</strong>
                </p>
              </div>

              <div className="space-y-1">
                <label className="block font-bold text-slate-700">
                  Phụ cấp cố định/tháng (VND)
                </label>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={allowance}
                  onChange={(e) => setAllowance(Math.max(0, Math.round(Number(e.target.value) || 0)))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <p className="text-[11px] text-slate-500">
                  Hiển thị: <strong className="text-emerald-700">{formatVND(allowance)} VND</strong>
                </p>
              </div>

              <div className="space-y-1">
                <label className="block font-bold text-slate-700">
                  Thưởng KPI chuẩn mỗi kỳ (VND)
                </label>
                <input
                  type="number"
                  min={0}
                  step={10000}
                  value={kpiBonusBase}
                  onChange={(e) => setKpiBonusBase(Math.max(0, Math.round(Number(e.target.value) || 0)))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <p className="text-[11px] text-slate-500">
                  Hiển thị: <strong className="text-indigo-700">{formatVND(kpiBonusBase)} VND</strong>{' '}
                  (nhân hệ số xếp loại A: 100%, B: 80%, C: 50%, D: 0%)
                </p>
              </div>

              <div className="space-y-1">
                <label className="block font-bold text-slate-700">
                  Số người phụ thuộc (giảm trừ thuế TNCN)
                </label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={dependentsCount}
                  onChange={(e) =>
                    setDependentsCount(Math.max(0, Math.round(Number(e.target.value) || 0)))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-bold text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <label className="flex items-center space-x-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={hasInsurance}
                  onChange={(e) => setHasInsurance(e.target.checked)}
                  className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500"
                />
                <div className="flex-1">
                  <div className="font-bold text-slate-800 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Tham gia đóng bảo hiểm bắt buộc</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Bỏ chọn đối với nhân viên Thử việc hoặc đối tượng không đóng BHXH/BHYT/BHTN.
                  </p>
                </div>
              </label>

              <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                Lưu ý: Sau khi sửa hồ sơ lương, bấm <strong>&quot;Tính lương&quot;</strong> trên kỳ đang Nháp để áp dụng số mới. Các kỳ <strong>Đã chốt</strong> không bị thay đổi.
              </p>
            </>
          )}

          <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={loading || saving}
              className="px-4 py-2 rounded-lg bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Đang lưu...' : 'Lưu hồ sơ lương'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
