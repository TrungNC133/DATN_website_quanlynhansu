import React from 'react';
import { Filter, Users, Building2, ChevronDown, RotateCcw } from 'lucide-react';
import { ContractFilterCriteria } from '../../../types/contract.types';
import { DEPARTMENTS } from '../../../constants';

interface ContractFilterBarProps {
  filters: ContractFilterCriteria;
  onFilterChange: (field: keyof ContractFilterCriteria, value: string) => void;
  onReset: () => void;
}

const CONTRACT_STATUSES = [
  'Tất cả',
  'Nháp',
  'Chờ phê duyệt',
  'Có hiệu lực',
  'Hết hạn',
  'Đã chấm dứt',
  'Đã hoàn thành',
  'Gia hạn',
  'Tạm hoãn'
];

const CONTRACT_TYPES = [
  'Tất cả',
  'Thử việc',
  'Chính thức',
  'Thời vụ',
  'Cộng tác viên',
  'Học việc',
  'Bán thời gian',
  'Khoán việc',
  'Thực tập'
];

const CONTRACT_TERMS = [
  'Tất cả',
  'Xác định thời hạn',
  'Không xác định thời hạn'
];

export const ContractFilterBar: React.FC<ContractFilterBarProps> = ({
  filters,
  onFilterChange,
  onReset
}) => {
  const isFiltered = Boolean(
    filters.searchTerm ||
    (filters.department && filters.department !== 'Tất cả') ||
    (filters.status && filters.status !== 'Tất cả') ||
    (filters.contractType && filters.contractType !== 'Tất cả') ||
    (filters.termType && filters.termType !== 'Tất cả')
  );

  return (
    <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm space-y-3">
      {/* Filter Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-2 text-sm font-bold text-gray-800">
          <Filter className="w-4 h-4 text-sky-500 stroke-[2.2]" />
          <span>Bộ lọc</span>
        </div>
        {isFiltered && (
          <button
            onClick={onReset}
            className="flex items-center space-x-1 text-xs text-indigo-600 hover:text-indigo-800 font-medium transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Đặt lại bộ lọc</span>
          </button>
        )}
      </div>

      {/* Inputs Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
        {/* 1. Tìm kiếm theo tên / loại HĐ */}
        <div className="relative">
          <label className="absolute -top-2 left-2.5 px-1 bg-white text-[10px] text-gray-500 font-medium z-10">
            Tìm kiếm hợp đồng
          </label>
          <div className="relative flex items-center">
            <Users className="w-4 h-4 text-gray-400 absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={filters.searchTerm || ''}
              onChange={(e) => onFilterChange('searchTerm', e.target.value)}
              placeholder="Nhập tên nhân viên, loại hợp đồng..."
              className="w-full text-xs pl-9 pr-3 py-2.5 bg-white border border-gray-200 rounded-lg text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 hover:border-gray-300 transition-colors"
            />
          </div>
        </div>

        {/* 2. Phòng ban */}
        <div className="relative">
          <label className="absolute -top-2 left-2.5 px-1 bg-white text-[10px] text-gray-500 font-medium z-10">
            Phòng ban
          </label>
          <div className="relative flex items-center">
            <Building2 className="w-4 h-4 text-gray-400 absolute left-3 pointer-events-none" />
            <select
              value={filters.department || 'Tất cả'}
              onChange={(e) => onFilterChange('department', e.target.value)}
              className="w-full text-xs pl-9 pr-8 py-2.5 bg-white border border-gray-200 rounded-lg text-gray-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 hover:border-gray-300 transition-colors appearance-none cursor-pointer"
            >
              <option value="Tất cả">Tất cả phòng ban</option>
              {DEPARTMENTS.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-3 pointer-events-none" />
          </div>
        </div>

        {/* 3. Trạng thái (Ảnh 4) */}
        <div className="relative">
          <label className="absolute -top-2 left-2.5 px-1 bg-white text-[10px] text-gray-500 font-medium z-10">
            Trạng thái
          </label>
          <div className="relative flex items-center">
            <select
              value={filters.status || 'Tất cả'}
              onChange={(e) => onFilterChange('status', e.target.value)}
              className="w-full text-xs px-3 py-2.5 bg-white border border-gray-200 rounded-lg text-gray-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 hover:border-gray-300 transition-colors appearance-none cursor-pointer"
            >
              {CONTRACT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-3 pointer-events-none" />
          </div>
        </div>

        {/* 4. Loại HĐ (Ảnh 3 - đã bỏ Xác định và Không xác định thời hạn) */}
        <div className="relative">
          <label className="absolute -top-2 left-2.5 px-1 bg-white text-[10px] text-gray-500 font-medium z-10">
            Loại HĐ
          </label>
          <div className="relative flex items-center">
            <select
              value={filters.contractType || 'Tất cả'}
              onChange={(e) => onFilterChange('contractType', e.target.value)}
              className="w-full text-xs px-3 py-2.5 bg-white border border-gray-200 rounded-lg text-gray-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 hover:border-gray-300 transition-colors appearance-none cursor-pointer"
            >
              {CONTRACT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-3 pointer-events-none" />
          </div>
        </div>

        {/* 5. Cột Thời hạn (2 tags: Xác định thời hạn, Không xác định thời hạn) */}
        <div className="relative">
          <label className="absolute -top-2 left-2.5 px-1 bg-white text-[10px] text-gray-500 font-medium z-10">
            Thời hạn
          </label>
          <div className="relative flex items-center">
            <select
              value={filters.termType || 'Tất cả'}
              onChange={(e) => onFilterChange('termType', e.target.value)}
              className="w-full text-xs px-3 py-2.5 bg-white border border-gray-200 rounded-lg text-gray-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 hover:border-gray-300 transition-colors appearance-none cursor-pointer"
            >
              {CONTRACT_TERMS.map((term) => (
                <option key={term} value={term}>
                  {term}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-3 pointer-events-none" />
          </div>
        </div>
      </div>
    </div>
  );
};
