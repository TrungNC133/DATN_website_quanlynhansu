import React from 'react';
import { Users } from 'lucide-react';

export const RecruitmentBanner: React.FC = () => {
  return (
    <div className="rounded-xl bg-gradient-to-r from-[#0284c7] via-[#0284c7] to-[#10b981] p-3.5 text-white flex items-center justify-center shadow-sm">
      <div className="flex items-center space-x-2.5">
        <Users className="w-6 h-6 text-white" />
        <h1 className="text-base sm:text-lg font-bold tracking-wide">
          Tuyển chọn & Sàng lọc ứng viên
        </h1>
      </div>
    </div>
  );
};

