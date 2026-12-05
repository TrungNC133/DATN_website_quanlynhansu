import React from 'react';
import { Calendar } from 'lucide-react';
import { EmployeeFilterCriteria } from '../../types/employee.types';

interface AdvancedFilterProps {
  isOpen: boolean;
  filters: EmployeeFilterCriteria;
  isSuggestionOpen: boolean;
  setIsSuggestionOpen: (open: boolean) => void;
  onFilterChange: (field: keyof EmployeeFilterCriteria, value: string) => void;
  onImportExcel: () => void;
}

export const AdvancedFilter: React.FC<AdvancedFilterProps> = ({
  isOpen,
  filters,
  isSuggestionOpen,
  setIsSuggestionOpen,
  onFilterChange,
  onImportExcel,
}) => {
  if (!isOpen) return null;

  return (
    <div className="bg-[#eef7ff] border border-blue-100 rounded-lg p-4 space-y-3 transition-all duration-300">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        {/* 1. Giới tính */}
        <div>
          <select
            value={filters.gender}
            onChange={(e) => onFilterChange('gender', e.target.value)}
            className="w-full text-xs px-3 py-1.5 bg-white border border-gray-300 rounded text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer"
          >
            <option value="">Giới tính ▾</option>
            <option value="Nam">Nam</option>
            <option value="Nữ">Nữ</option>
          </select>
        </div>

        {/* 2. Kỹ năng */}
        <div>
          <input
            type="text"
            placeholder="Kỹ năng"
            value={filters.skill}
            onChange={(e) => onFilterChange('skill', e.target.value)}
            className="w-full text-xs px-3 py-1.5 bg-white border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500 placeholder-gray-400"
          />
        </div>

        {/* 3. Kinh nghiệm (năm) */}
        <div>
          <input
            type="number"
            min="0"
            placeholder="Kinh nghiệm (năm)"
            value={filters.experienceYears}
            onChange={(e) => onFilterChange('experienceYears', e.target.value)}
            className="w-full text-xs px-3 py-1.5 bg-white border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500 placeholder-gray-400"
          />
        </div>

        {/* 4. Giờ làm việc (Kèm Gợi ý Popup mô phỏng chính xác Ảnh 4) */}
        <div className="relative">
          <input
            type="text"
            placeholder="Giờ làm việc"
            value={filters.workSchedule}
            onFocus={() => setIsSuggestionOpen(true)}
            onBlur={() => setTimeout(() => setIsSuggestionOpen(false), 200)}
            onChange={(e) => onFilterChange('workSchedule', e.target.value)}
            className="w-full text-xs px-3 py-1.5 bg-white border border-sky-400 rounded focus:outline-none focus:ring-1 focus:ring-sky-500 placeholder-gray-400"
          />

          {/* Autocomplete Popup như trong ảnh 4 */}
          {isSuggestionOpen && (
            <div className="absolute left-0 top-full mt-1.5 z-30 w-64 bg-[#232023] text-gray-100 rounded-lg shadow-xl p-3 text-xs space-y-1.5 border border-neutral-700 animate-fadeIn">
              <div 
                className="hover:bg-neutral-700 p-1 rounded cursor-pointer font-medium"
                onMouseDown={() => onFilterChange('searchTerm', 'Ngô Quốc Khiêm')}
              >
                Ngô Quốc Khiêm
              </div>
              <div 
                className="text-gray-300 hover:bg-neutral-700 p-1 rounded cursor-pointer text-[11px]"
                onMouseDown={() => onFilterChange('searchTerm', 'czxcxz872e1@gmail.com')}
              >
                czxcxz872e1@gmail.com
              </div>
              <div 
                className="text-gray-300 hover:bg-neutral-700 p-1 rounded cursor-pointer text-[11px]"
                onMouseDown={() => onFilterChange('searchTerm', 'khiem2003@gmail.com')}
              >
                khiem2003@gmail.com
              </div>
              <div 
                className="hover:bg-neutral-700 p-1 rounded cursor-pointer font-medium pt-1 border-t border-neutral-700"
                onMouseDown={() => onFilterChange('searchTerm', 'Bùi Hải Trọng')}
              >
                Bùi Hải Trọng
              </div>
              <div 
                className="text-gray-300 hover:bg-neutral-700 p-1 rounded cursor-pointer text-[11px]"
                onMouseDown={() => onFilterChange('searchTerm', 'admin@gmail.com')}
              >
                admin@gmail.com
              </div>
              <div 
                className="text-yellow-400 hover:bg-neutral-700 p-1 rounded cursor-pointer font-mono"
                onMouseDown={() => onFilterChange('workSchedule', '11.000.000')}
              >
                11.000.000
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Date filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 pt-1">
        {/* Ngày sinh từ */}
        <div className="relative">
          <label className="block text-[10px] text-gray-500 mb-0.5">Ngày sinh từ</label>
          <div className="relative">
            <input
              type="date"
              value={filters.birthDateFrom}
              onChange={(e) => onFilterChange('birthDateFrom', e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 bg-white border border-gray-300 rounded text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Ngày sinh đến */}
        <div className="relative">
          <label className="block text-[10px] text-gray-500 mb-0.5">Ngày sinh đến</label>
          <div className="relative">
            <input
              type="date"
              value={filters.birthDateTo}
              onChange={(e) => onFilterChange('birthDateTo', e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 bg-white border border-gray-300 rounded text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Ngày tuyển từ */}
        <div className="relative">
          <label className="block text-[10px] text-gray-500 mb-0.5">Ngày tuyển từ</label>
          <div className="relative">
            <input
              type="date"
              value={filters.hireDateFrom}
              onChange={(e) => onFilterChange('hireDateFrom', e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 bg-white border border-gray-300 rounded text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Ngày tuyển đến */}
        <div className="relative">
          <label className="block text-[10px] text-gray-500 mb-0.5">Ngày tuyển đến</label>
          <div className="relative">
            <input
              type="date"
              value={filters.hireDateTo}
              onChange={(e) => onFilterChange('hireDateTo', e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 bg-white border border-gray-300 rounded text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Button: Nhập từ Excel */}
      <div className="pt-2">
        <button
          onClick={onImportExcel}
          className="text-xs font-semibold px-3 py-1.5 rounded border border-blue-400 text-blue-600 bg-white hover:bg-blue-50 transition-colors uppercase tracking-wider"
        >
          NHẬP TỪ EXCEL
        </button>
      </div>
    </div>
  );
};

