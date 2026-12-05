import React from 'react';
import { FileText, Plus } from 'lucide-react';

interface ContractBannerProps {
  onAddClick: () => void;
}

export const ContractBanner: React.FC<ContractBannerProps> = ({ onAddClick }) => {
  return (
    <div className="rounded-xl bg-gradient-to-r from-[#4f46e5] via-[#6366f1] to-[#7c3aed] text-white p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center space-x-3.5">
        <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center text-white shadow-xs">
          <FileText className="w-5 h-5 stroke-[2.2]" />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white flex items-center space-x-2">
            <span>Quản lý Hợp đồng</span>
          </h1>
          <p className="text-xs text-indigo-100 font-normal">
            Theo dõi và quản lý hợp đồng lao động
          </p>
        </div>
      </div>

      <button
        onClick={onAddClick}
        className="flex items-center space-x-1.5 bg-white text-indigo-700 hover:bg-indigo-50 font-bold px-4 py-2.5 rounded-lg text-xs uppercase tracking-wider transition-all shadow-sm active:scale-95"
      >
        <Plus className="w-4 h-4 stroke-[2.5]" />
        <span>THÊM HỢP ĐỒNG</span>
      </button>
    </div>
  );
};

