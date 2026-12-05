import React from 'react';
import {
  Layers,
  Code2,
  Calculator,
  Megaphone,
  Palette,
  Sparkles,
  Building2,
  Users,
  TrendingUp,
  Wrench,
  ShieldCheck,
  Headphones,
  Scale,
  Briefcase,
  LucideIcon,
} from 'lucide-react';

export interface DepartmentTabItem {
  id: string;
  name: string;
  count: number;
}

interface DepartmentRecruitmentTabsProps {
  selectedDepartment: string;
  tabs?: DepartmentTabItem[];
  departmentCounts?: Record<string, number>;
  onSelectDepartment: (dept: string) => void;
}

/**
 * Tự động gán Icon phù hợp theo từ khóa tên phòng ban
 */
const getDepartmentIcon = (deptName: string): LucideIcon => {
  const lower = deptName.toLowerCase();
  if (lower.includes('tất cả')) return Layers;
  if (lower.includes('it') || lower.includes('dev') || lower.includes('lập trình') || lower.includes('phần mềm')) return Code2;
  if (lower.includes('kế toán') || lower.includes('tài chính') || lower.includes('thuế')) return Calculator;
  if (lower.includes('marketing') || lower.includes('truyền thông') || lower.includes('quảng cáo')) return Megaphone;
  if (lower.includes('design') || lower.includes('thiết kế') || lower.includes('đồ họa') || lower.includes('ui/ux')) return Palette;
  if (lower.includes('nhân sự') || lower.includes('hr') || lower.includes('tuyển dụng')) return Users;
  if (lower.includes('kinh doanh') || lower.includes('sale') || lower.includes('bán hàng') || lower.includes('koc')) return TrendingUp;
  if (lower.includes('kỹ thuật') || lower.includes('bảo trì') || lower.includes('vận hành')) return Wrench;
  if (lower.includes('giám đốc') || lower.includes('ceo') || lower.includes('quản lý')) return ShieldCheck;
  if (lower.includes('chăm sóc') || lower.includes('cskh') || lower.includes('support')) return Headphones;
  if (lower.includes('pháp chế') || lower.includes('luật')) return Scale;
  return Building2;
};

export const DepartmentRecruitmentTabs: React.FC<DepartmentRecruitmentTabsProps> = ({
  selectedDepartment,
  tabs = [],
  departmentCounts = {},
  onSelectDepartment,
}) => {
  // Nếu chưa truyền tabs động, fallback sang danh sách từ departmentCounts
  const effectiveTabs: DepartmentTabItem[] = tabs.length > 0
    ? tabs
    : [
        { id: 'Tất cả', name: 'Tất cả phòng ban', count: departmentCounts['Tất cả'] || 0 },
        { id: 'Phòng IT', name: 'Phòng IT / Dev', count: departmentCounts['Phòng IT'] || 0 },
        { id: 'Kế toán', name: 'Phòng Kế toán', count: departmentCounts['Kế toán'] || 0 },
        { id: 'Marketing', name: 'Phòng Marketing', count: departmentCounts['Marketing'] || 0 },
        { id: 'Design', name: 'Phòng Design', count: departmentCounts['Design'] || 0 },
      ];

  return (
    <div className="bg-white rounded-xl p-3 border border-slate-200 shadow-xs space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-center space-x-2">
          <Building2 className="w-4 h-4 text-sky-600" />
          <span className="font-bold text-slate-800 uppercase tracking-wide text-[11px]">
            Phân Loại Tuyển Dụng &amp; Sàng Lọc Theo Phòng Ban
          </span>
          <span className="text-[10px] text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full font-medium">
            {effectiveTabs.length - 1} phòng ban
          </span>
        </div>
      </div>

      {/* Dải nút chuyển Tabs phòng ban - Tự động co giãn & cuộn ngang linh hoạt */}
      <div className="flex items-center gap-2 pt-1 overflow-x-auto pb-1 scrollbar-thin scrollbar-thumb-slate-200">
        {effectiveTabs.map((tab) => {
          const Icon = getDepartmentIcon(tab.name || tab.id);
          const isActive = selectedDepartment === tab.id;

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectDepartment(tab.id)}
              className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 shadow-2xs ${
                isActive
                  ? 'bg-gradient-to-r from-[#0284c7] to-[#0ea5e9] text-white shadow-md scale-[1.02]'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/80 hover:border-slate-300'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-white' : 'text-slate-500'}`} />
              <span>{tab.name}</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold shrink-0 ${
                  isActive
                    ? 'bg-white/25 text-white'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
