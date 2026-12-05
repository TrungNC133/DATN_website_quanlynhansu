import React from 'react';
import { Building2, Users, TrendingUp, Plus } from 'lucide-react';
import { DepartmentKpi } from '../../../types/department.types';

interface DepartmentKpiCardsProps {
  kpi: DepartmentKpi;
  onOpenAdd: () => void;
}

export const DepartmentKpiCards: React.FC<DepartmentKpiCardsProps> = ({ kpi, onOpenAdd }) => {
  return (
    <div className="space-y-4">
      {/* 3 Thẻ KPI */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* 1. Tổng phòng ban */}
        <div className="rounded-2xl bg-white/15 backdrop-blur-md border border-white/20 p-4 text-white shadow-sm flex items-start justify-between">
          <div className="space-y-1">
            <p className="text-xs text-white/80 font-medium">Tổng phòng ban</p>
            <h2 className="text-3xl font-bold tracking-tight">{kpi.totalDepartments}</h2>
            <p className="text-[10px] text-white/80 flex items-center space-x-1 pt-0.5">
              <span>↗ +{kpi.deptGrowth}% so với tháng trước</span>
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center">
            <Building2 className="w-5 h-5 text-white" />
          </div>
        </div>

        {/* 2. Tổng nhân viên */}
        <div className="rounded-2xl bg-white/15 backdrop-blur-md border border-white/20 p-4 text-white shadow-sm flex items-start justify-between">
          <div className="space-y-1">
            <p className="text-xs text-white/80 font-medium">Tổng nhân viên</p>
            <h2 className="text-3xl font-bold tracking-tight">{kpi.totalEmployees}</h2>
            <p className="text-[10px] text-white/80 flex items-center space-x-1 pt-0.5">
              <span>↗ +{kpi.empGrowth}% so với tháng trước</span>
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center">
            <Users className="w-5 h-5 text-white" />
          </div>
        </div>

        {/* 3. TB nhân viên/phòng */}
        <div className="rounded-2xl bg-[#10b981] p-4 text-white shadow-sm flex items-start justify-between">
          <div className="space-y-1">
            <p className="text-xs text-white/90 font-medium">TB nhân viên/phòng</p>
            <h2 className="text-3xl font-bold tracking-tight">{kpi.averagePerDepartment}</h2>
            <p className="text-[10px] text-white/90 flex items-center space-x-1 pt-0.5">
              <span>↗ +{kpi.avgGrowth}% so với tháng trước</span>
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center">
            <TrendingUp className="w-5 h-5 text-white" />
          </div>
        </div>
      </div>

      {/* Button: Thêm phòng ban mới */}
      <div className="flex justify-end pt-1">
        <button
          onClick={onOpenAdd}
          className="bg-[#8b5cf6] hover:bg-[#7c3aed] text-white font-semibold text-xs px-4 py-2 rounded-xl flex items-center gap-1.5 shadow-md transition-all active:scale-95"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          <span>Thêm phòng ban mới</span>
        </button>
      </div>
    </div>
  );
};

