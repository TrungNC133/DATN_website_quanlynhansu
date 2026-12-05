import React from 'react';
import { ClipboardList, CheckCircle2, AlertTriangle, Clock } from 'lucide-react';
import { ContractStats } from '../../../types/contract.types';

interface ContractStatsGridProps {
  stats: ContractStats;
  loading?: boolean;
}

export const ContractStatsGrid: React.FC<ContractStatsGridProps> = ({ stats, loading }) => {
  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 rounded-xl bg-gray-100 animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {/* 1. Tổng hợp đồng (Tím gradient) */}
      <div className="rounded-xl bg-gradient-to-r from-[#4338ca] via-[#4f46e5] to-[#6366f1] p-4 text-white shadow-sm flex items-center justify-between">
        <div className="space-y-1">
          <p className="text-xs text-white/90 font-medium">Tổng hợp đồng</p>
          <h3 className="text-3xl font-extrabold tracking-tight">{stats.total}</h3>
        </div>
        <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center backdrop-blur-xs">
          <ClipboardList className="w-5 h-5 text-white stroke-[2.2]" />
        </div>
      </div>

      {/* 2. Đang hiệu lực (Xanh lá gradient) */}
      <div className="rounded-xl bg-gradient-to-r from-[#059669] via-[#10b981] to-[#34d399] p-4 text-white shadow-sm flex items-center justify-between">
        <div className="space-y-1">
          <p className="text-xs text-white/90 font-medium">Đang hiệu lực</p>
          <h3 className="text-3xl font-extrabold tracking-tight">{stats.active}</h3>
        </div>
        <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center backdrop-blur-xs">
          <CheckCircle2 className="w-5 h-5 text-white stroke-[2.2]" />
        </div>
      </div>

      {/* 3. Sắp hết hạn (Hồng gradient) */}
      <div className="rounded-xl bg-gradient-to-r from-[#db2777] via-[#ec4899] to-[#f43f5e] p-4 text-white shadow-sm flex items-center justify-between">
        <div className="space-y-1">
          <p className="text-xs text-white/90 font-medium">Sắp hết hạn</p>
          <h3 className="text-3xl font-extrabold tracking-tight">{stats.pending}</h3>
        </div>
        <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center backdrop-blur-xs">
          <AlertTriangle className="w-5 h-5 text-white stroke-[2.2]" />
        </div>
      </div>

      {/* 4. Đã hết hạn (Vàng cam gradient) */}
      <div className="rounded-xl bg-gradient-to-r from-[#ea580c] via-[#f97316] to-[#fbbf24] p-4 text-white shadow-sm flex items-center justify-between">
        <div className="space-y-1">
          <p className="text-xs text-white/90 font-medium">Đã hết hạn</p>
          <h3 className="text-3xl font-extrabold tracking-tight">{stats.expired}</h3>
        </div>
        <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center backdrop-blur-xs">
          <Clock className="w-5 h-5 text-white stroke-[2.2]" />
        </div>
      </div>
    </div>
  );
};

