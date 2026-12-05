import React from 'react';
import { Building2 } from 'lucide-react';

export const DepartmentBanner: React.FC = () => {
  return (
    <div className="text-center py-4 text-white space-y-1">
      <div className="inline-flex items-center justify-center space-x-2.5">
        <div className="w-9 h-9 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center shadow-xs">
          <Building2 className="w-5 h-5 text-white" />
        </div>
        <h1 className="text-2xl font-bold tracking-wide">
          Quản lý phòng ban – bộ phận
        </h1>
      </div>
      <p className="text-xs text-white/80 font-normal">
        Tổng quan và quản lý tất cả phòng ban trong tổ chức
      </p>
    </div>
  );
};

