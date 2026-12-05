import React from 'react';
import { Activity, Inbox } from 'lucide-react';
import { Department } from '../../../types/department.types';

interface DepartmentMemberChartProps {
  departments: Department[];
}

export const DepartmentMemberChart: React.FC<DepartmentMemberChartProps> = ({ departments }) => {
  // Trục Y tối đa tính toán tự động theo số thành viên lớn nhất trong cơ sở dữ liệu
  const maxVal = departments.length > 0 ? Math.max(...departments.map((d) => Number(d.memberCount) || 0), 8) : 10;
  // Làm tròn mốc chia hết cho 4 để vạch đo cân đối và biểu đồ trực quan, rõ nét
  const chartMax = Math.ceil(maxVal / 4) * 4 || 8;
  const yTicks = [chartMax, Math.round(chartMax * 0.75), Math.round(chartMax * 0.5), Math.round(chartMax * 0.25), 0];

  return (
    <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm space-y-4">
      {/* Title */}
      <div className="flex items-center space-x-2.5">
        <div className="w-7 h-7 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
          <Activity className="w-4 h-4" />
        </div>
        <h3 className="text-sm font-bold text-gray-800">
          Biểu đồ số thành viên theo phòng ban
        </h3>
      </div>

      {departments.length === 0 ? (
        <div className="flex flex-col items-center justify-center text-gray-400 py-12 space-y-2">
          <Inbox className="w-10 h-10 text-gray-300 stroke-1" />
          <p className="text-xs">Chưa có phòng ban nào trong Database</p>
        </div>
      ) : (
        <div className="relative pt-2 pb-6 pl-10 pr-4">
          {/* Nhãn trục Y xoay dọc */}
          <div className="absolute left-0 top-1/2 -translate-y-1/2 -rotate-90 text-[10px] text-gray-400 font-medium tracking-wider">
            Số Thành Viên
          </div>

          {/* Vạch lưới và số trục Y */}
          <div className="absolute inset-y-2 left-6 w-8 flex flex-col justify-between text-[10px] text-gray-400 font-mono text-right pr-2 select-none">
            {yTicks.map((val) => (
              <span key={val}>{val}</span>
            ))}
          </div>

          <div className="absolute inset-x-12 inset-y-2 flex flex-col justify-between pointer-events-none">
            {yTicks.map((val) => (
              <div key={val} className="w-full border-b border-gray-100" />
            ))}
          </div>

          {/* Các cột biểu đồ render động */}
          <div className="relative z-10 h-52 flex items-end justify-between gap-1 sm:gap-3 px-2">
            {departments.map((dept) => {
              const count = Number(dept.memberCount) || 0;
              const heightPercent = Math.min(100, (count / chartMax) * 100);
              return (
                <div
                  key={dept.id}
                  className="flex-1 flex flex-col items-center h-full justify-end group relative cursor-pointer"
                >
                  {/* Tooltip khi hover */}
                  <div className="absolute bottom-full mb-1 opacity-0 group-hover:opacity-100 transition-opacity bg-gray-900 text-white text-[10px] px-2 py-0.5 rounded shadow whitespace-nowrap pointer-events-none z-20">
                    {dept.name}: <span className="font-bold">{count} thành viên</span>
                  </div>

                  {/* Thanh cột màu tím gradient */}
                  <div
                    className="w-full max-w-[36px] rounded-t-md bg-gradient-to-t from-[#7c3aed] to-[#a855f7] transition-all duration-500 ease-out group-hover:brightness-110 shadow-xs"
                    style={{ height: `${Math.max(3, heightPercent)}%` }}
                  />

                  {/* Nhãn tên phòng ban trục X */}
                  <span
                    className="absolute top-full mt-2 text-[9px] text-gray-500 truncate max-w-[42px] group-hover:text-purple-600 select-none text-center"
                    title={dept.name}
                  >
                    {dept.name}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Nhãn giữa trục X */}
          <div className="text-center text-[10px] text-gray-400 font-medium pt-8 select-none">
            Phòng Ban
          </div>

          {/* Chú thích Legend */}
          <div className="flex items-center justify-center space-x-1.5 text-xs text-gray-600 pt-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#7c3aed]" />
            <span>Số thành viên</span>
          </div>
        </div>
      )}
    </div>
  );
};

