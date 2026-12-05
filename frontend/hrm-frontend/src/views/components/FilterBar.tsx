import React from 'react';
import { Plus, ChevronDown, ChevronUp, Crown } from 'lucide-react';
import { EmployeeFilterCriteria } from '../../types/employee.types';

interface FilterBarProps {
  filters: EmployeeFilterCriteria;
  departmentOptions: string[];
  isAdvancedOpen: boolean;
  onFilterChange: (field: keyof EmployeeFilterCriteria, value: any) => void;
  onResetFilters: () => void;
  onToggleAdvanced: () => void;
  onOpenAdd: () => void;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  filters,
  departmentOptions,
  isAdvancedOpen,
  onFilterChange,
  onResetFilters,
  onToggleAdvanced,
  onOpenAdd,
}) => {
  return (
    <div className="space-y-3">
      {/* Main Filter and Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Inputs */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Tìm kiếm */}
          <input
            type="text"
            placeholder="Tìm kiếm nhân sự..."
            value={filters.searchTerm}
            onChange={(e) => onFilterChange('searchTerm', e.target.value)}
            className="w-48 sm:w-56 text-xs px-3 py-1.5 bg-white border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 placeholder-gray-400"
          />

          {/* Phòng ban dropdown */}
          <select
            value={filters.department}
            onChange={(e) => onFilterChange('department', e.target.value)}
            className="text-xs px-3 py-1.5 bg-white border border-gray-300 rounded text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer"
          >
            <option value="">Phòng ban ▾</option>
            {departmentOptions.map((dept) => (
              <option key={dept} value={dept === 'Tất cả' ? '' : dept}>
                {dept}
              </option>
            ))}
          </select>

          {/* Vị trí input */}
          <input
            type="text"
            placeholder="Vị trí"
            value={filters.position}
            onChange={(e) => onFilterChange('position', e.target.value)}
            className="w-28 sm:w-36 text-xs px-3 py-1.5 bg-white border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 placeholder-gray-400"
          />

          {/* Trạng thái dropdown */}
          <select
            value={filters.status}
            onChange={(e) => onFilterChange('status', e.target.value)}
            className="text-xs px-3 py-1.5 bg-white border border-gray-300 rounded text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer"
          >
            <option value="">Trạng thái ▾</option>
            <option value="Đang làm việc">Đang làm việc</option>
            <option value="Thử việc">Thử việc</option>
            <option value="Đã nghỉ việc">Đã nghỉ việc</option>
            <option value="Nghỉ phép">Nghỉ phép</option>
          </select>

          {/* Chỉ trưởng phòng */}
          <label
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded border cursor-pointer select-none"
            style={{
              backgroundColor: filters.onlyDepartmentHeads
                ? 'var(--accent, #2563eb)'
                : 'var(--bg-surface, #ffffff)',
              color: filters.onlyDepartmentHeads ? '#ffffff' : 'var(--text-primary, #334155)',
              borderColor: filters.onlyDepartmentHeads
                ? 'var(--accent, #2563eb)'
                : 'var(--border-color, #d1d5db)',
            }}
          >
            <input
              type="checkbox"
              checked={Boolean(filters.onlyDepartmentHeads)}
              onChange={(e) => onFilterChange('onlyDepartmentHeads', e.target.checked)}
              className="sr-only"
            />
            <Crown className="w-3.5 h-3.5 shrink-0" />
            <span>Chỉ trưởng phòng</span>
          </label>
        </div>

        {/* Right: Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Đặt lại bộ lọc */}
          <button
            onClick={onResetFilters}
            className="text-xs font-semibold px-3 py-1.5 rounded border border-indigo-200 text-indigo-700 bg-white hover:bg-indigo-50 transition-colors uppercase tracking-wider"
          >
            ĐẶT LẠI BỘ LỌC
          </button>

          {/* Thêm nhân sự thủ công */}
          <button
            onClick={onOpenAdd}
            className="text-xs font-semibold px-3.5 py-1.5 rounded bg-[#1d4ed8] hover:bg-[#1e40af] text-white flex items-center gap-1.5 shadow-sm transition-colors uppercase cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>THÊM NHÂN SỰ</span>
          </button>
        </div>
      </div>

      {/* Accordion Toggle: Bộ lọc nâng cao */}
      <div 
        onClick={onToggleAdvanced}
        className="flex items-center justify-between cursor-pointer py-1 select-none w-fit group"
      >
        <div className="flex items-center space-x-1.5">
          <span className="bg-[#0284c7] text-white text-[11px] font-semibold px-2 py-0.5 rounded-full">
            Nâng cao
          </span>
          <span className="text-xs font-medium text-[#0284c7] group-hover:underline">
            Bộ lọc nâng cao
          </span>
        </div>
        {isAdvancedOpen ? (
          <ChevronUp className="w-4 h-4 text-gray-500 ml-1" />
        ) : (
          <ChevronDown className="w-4 h-4 text-gray-500 ml-1" />
        )}
      </div>
    </div>
  );
};
