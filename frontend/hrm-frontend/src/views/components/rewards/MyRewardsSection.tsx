import React, { useEffect, useMemo, useState } from 'react';
import { Trophy, AlertCircle, Award, ShieldAlert } from 'lucide-react';
import { RewardModel } from '../../../models/reward.model';
import { formatVND } from '../../../models/payroll.model';
import { RewardDisciplineRecord } from '../../../types/reward.types';

function formatDateDMY(isoDate?: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.slice(0, 10).split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : isoDate;
}

export const MyRewardsSection: React.FC = () => {
  const [records, setRecords] = useState<RewardDisciplineRecord[]>([]);
  const [filterType, setFilterType] = useState<'Tất cả' | 'Khen thưởng' | 'Kỷ luật'>('Tất cả');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError('');
    RewardModel.getMyRecords()
      .then((data) => {
        if (mounted) setRecords(data);
      })
      .catch((err: any) => {
        if (mounted) setError(err?.message || 'Không thể tải khen thưởng & kỷ luật của bạn');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const filtered = useMemo(() => {
    if (filterType === 'Tất cả') return records;
    return records.filter((r) => r.record_type === filterType);
  }, [records, filterType]);

  const totalCashReward = useMemo(
    () =>
      records
        .filter((r) => r.record_type === 'Khen thưởng' && r.form === 'Thưởng tiền')
        .reduce((sum, r) => sum + (r.amount || 0), 0),
    [records]
  );

  return (
    <div className="space-y-5">
      <div className="bg-gradient-to-r from-[#132968] via-[#1e3a8a] to-amber-600 rounded-2xl p-5 text-white shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center">
            <Trophy className="w-6 h-6 text-white" />
          </div>
          <div>
            <h2 className="text-lg font-bold">Khen thưởng & Kỷ luật của tôi</h2>
            <p className="text-xs text-sky-100">
              Hiển thị các quyết định khen thưởng và kỷ luật đã được phê duyệt chính thức
            </p>
          </div>
        </div>
        <div className="bg-white/15 px-4 py-2 rounded-xl text-right">
          <div className="text-[10px] uppercase text-amber-100 font-bold">Tổng thưởng tiền đã duyệt</div>
          <div className="text-base font-extrabold font-mono">{formatVND(totalCashReward)} ₫</div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-bold text-slate-800">
            Lịch sử quyết định ({filtered.length})
          </span>
          <div className="inline-flex bg-slate-100 p-1 rounded-xl text-xs font-bold">
            {(['Tất cả', 'Khen thưởng', 'Kỷ luật'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilterType(tab)}
                className={`px-3 py-1 rounded-lg cursor-pointer transition-colors ${
                  filterType === tab ? 'bg-white text-sky-700 shadow-2xs' : 'text-slate-600'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px]">
                <th className="py-3 px-4">Ngày QĐ</th>
                <th className="py-3 px-4">Loại / Hình thức</th>
                <th className="py-3 px-4">Nội dung & Lý do</th>
                <th className="py-3 px-4 text-center">Kỳ lương</th>
                <th className="py-3 px-4 text-right">Số tiền thưởng</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    Đang tải dữ liệu...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    Chưa có bản ghi khen thưởng hoặc kỷ luật nào được duyệt.
                  </td>
                </tr>
              ) : (
                filtered.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono font-bold text-slate-800 whitespace-nowrap">
                      {formatDateDMY(rec.record_date)}
                      {rec.decision_no && (
                        <div className="text-[10px] text-slate-400 font-normal">
                          Số: {rec.decision_no}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          rec.record_type === 'Khen thưởng'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : 'bg-rose-100 text-rose-800 border border-rose-200'
                        }`}
                      >
                        {rec.record_type === 'Khen thưởng' ? (
                          <Award className="w-3 h-3" />
                        ) : (
                          <ShieldAlert className="w-3 h-3" />
                        )}
                        {rec.form}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{rec.title}</div>
                      {rec.reason && <div className="text-[11px] text-slate-500">{rec.reason}</div>}
                    </td>
                    <td className="py-3 px-4 text-center font-mono whitespace-nowrap">
                      {rec.effective_month && rec.effective_year
                        ? `${String(rec.effective_month).padStart(2, '0')}/${rec.effective_year}`
                        : '-'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono whitespace-nowrap">
                      {rec.amount > 0 ? (
                        <div>
                          <span className="font-extrabold text-emerald-700">
                            +{formatVND(rec.amount)} ₫
                          </span>
                          <div className="text-[10px] text-slate-400">
                            {rec.is_taxable ? 'Chịu thuế TNCN' : 'Miễn thuế TNCN'}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
