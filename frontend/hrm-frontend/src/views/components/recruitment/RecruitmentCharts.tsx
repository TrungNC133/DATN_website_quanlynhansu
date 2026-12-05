import React, { useState } from 'react';
import { BarChart2, PieChart, Inbox } from 'lucide-react';

interface RecruitmentChartsProps {
  statusStats: { status: string; count: number }[];
  skillStats: { skill: string; count: number; color?: string }[];
}

export const RecruitmentCharts: React.FC<RecruitmentChartsProps> = ({ statusStats, skillStats }) => {
  const [hoveredStatus, setHoveredStatus] = useState<{ status: string; count: number } | null>(null);
  const [hoveredSkill, setHoveredSkill] = useState<{ skill: string; count: number } | null>(null);

  // Tính trục X động
  const maxStatusCount = statusStats.length > 0 ? Math.max(...statusStats.map((s) => s.count), 4) : 4;
  const statusTicks = [
    0,
    Math.round(maxStatusCount * 0.25),
    Math.round(maxStatusCount * 0.5),
    Math.round(maxStatusCount * 0.75),
    maxStatusCount
  ];

  const maxSkillCount = skillStats.length > 0 ? Math.max(...skillStats.map((s) => s.count), 4) : 4;
  const skillTicks = [
    0,
    Math.round(maxSkillCount * 0.25),
    Math.round(maxSkillCount * 0.5),
    Math.round(maxSkillCount * 0.75),
    maxSkillCount
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* 1. Biểu đồ: Số lượng ứng viên theo trạng thái (Khớp Ảnh 2) */}
      <div className="bg-white rounded-xl p-5 border border-gray-100 shadow-sm flex flex-col justify-between min-h-[260px] relative">
        <div className="flex items-center space-x-2 text-sm font-bold text-gray-800 mb-3">
          <BarChart2 className="w-4 h-4 text-emerald-600" />
          <span>Số lượng ứng viên theo trạng thái</span>
        </div>

        {statusStats.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-gray-400 py-10 space-y-1">
            <Inbox className="w-8 h-8 text-gray-300 stroke-1" />
            <p className="text-xs">Không có dữ liệu trạng thái</p>
          </div>
        ) : (
          <div className="flex-1 flex flex-col justify-center space-y-3 py-2 pr-4 relative">
            {/* Tooltip khi hover (Khớp 100% Ảnh 2) */}
            {hoveredStatus && (
              <div className="absolute top-2 left-1/4 z-30 bg-white border border-gray-200 rounded-lg px-3 py-2 shadow-xl text-xs pointer-events-none transition-all">
                <p className="font-bold text-[#0284c7]">{hoveredStatus.status}</p>
                <p className="text-gray-600 text-[11px] mt-0.5">
                  Số lượng: <span className="font-semibold text-gray-800">{hoveredStatus.count} ứng viên</span>
                </p>
              </div>
            )}

            {statusStats.map((item) => {
              const widthPercent = (item.count / maxStatusCount) * 100;
              const isHovered = hoveredStatus?.status === item.status;
              return (
                <div
                  key={item.status}
                  className="space-y-1 cursor-pointer"
                  onMouseEnter={() => setHoveredStatus(item)}
                  onMouseLeave={() => setHoveredStatus(null)}
                >
                  <div className="flex justify-between text-[11px] text-gray-600">
                    <span className={`font-medium transition-colors ${isHovered ? 'text-blue-600 font-semibold' : ''}`}>
                      {item.status}
                    </span>
                    <span className="font-mono font-semibold text-gray-700">{item.count}</span>
                  </div>

                  {/* Thanh ngang có track xám nền phía sau như trong ảnh 2 */}
                  <div className={`w-full rounded h-5 overflow-hidden flex items-center transition-colors ${isHovered ? 'bg-gray-300' : 'bg-gray-200'}`}>
                    <div
                      className="bg-[#0284c7] h-full rounded transition-all duration-500 ease-out"
                      style={{ width: `${Math.max(2, widthPercent)}%` }}
                    />
                  </div>
                </div>
              );
            })}

            {/* Trục X */}
            <div className="flex justify-between text-[10px] text-gray-400 font-mono pt-2 border-t border-gray-100 select-none">
              {statusTicks.map((val, i) => (
                <span key={i}>{val}</span>
              ))}
            </div>

            {/* Chú thích */}
            <div className="flex items-center justify-center space-x-1.5 text-xs text-gray-500 pt-1">
              <span className="w-2.5 h-2.5 rounded-full bg-[#0284c7]" />
              <span>count</span>
            </div>
          </div>
        )}
      </div>

      {/* 2. Biểu đồ: Tỷ lệ kỹ năng (Khớp Ảnh 1) */}
      <div className="bg-white rounded-xl p-5 border border-gray-100 shadow-sm flex flex-col justify-between min-h-[260px] relative">
        <div className="flex items-center space-x-2 text-sm font-bold text-gray-800 mb-3">
          <PieChart className="w-4 h-4 text-emerald-600" />
          <span>Tỷ lệ kỹ năng</span>
        </div>

        {skillStats.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-gray-400 py-10 space-y-1">
            <Inbox className="w-8 h-8 text-gray-300 stroke-1" />
            <p className="text-xs">Không có dữ liệu kỹ năng</p>
          </div>
        ) : (
          <div className="flex-1 flex flex-col justify-center space-y-2.5 py-2 pr-4 relative">
            {/* Tooltip khi hover (Khớp 100% Ảnh 1) */}
            {hoveredSkill && (
              <div className="absolute top-2 left-1/4 z-30 bg-white border border-gray-200 rounded-lg px-3 py-2 shadow-xl text-xs pointer-events-none transition-all">
                <p className="font-bold text-emerald-600">{hoveredSkill.skill}</p>
                <p className="text-gray-600 text-[11px] mt-0.5">
                  Số lượng: <span className="font-semibold text-gray-800">{hoveredSkill.count} ứng viên</span>
                </p>
              </div>
            )}

            {skillStats.map((item) => {
              const widthPercent = (item.count / maxSkillCount) * 100;
              const isHovered = hoveredSkill?.skill === item.skill;
              return (
                <div
                  key={item.skill}
                  className="space-y-0.5 cursor-pointer"
                  onMouseEnter={() => setHoveredSkill(item)}
                  onMouseLeave={() => setHoveredSkill(null)}
                >
                  <div className="flex justify-between text-[11px] text-gray-600">
                    <span className={`font-medium transition-colors truncate max-w-[200px] ${isHovered ? 'text-blue-600 font-semibold' : ''}`} title={item.skill}>
                      {item.skill}
                    </span>
                    <span className="font-mono font-semibold text-gray-700">{item.count}</span>
                  </div>

                  {/* Thanh ngang có track xám nền phía sau như trong ảnh 1 */}
                  <div className="w-full bg-gray-200 rounded h-3 overflow-hidden flex items-center">
                    <div
                      className="h-full rounded transition-all duration-500 ease-out"
                      style={{
                        width: `${Math.max(2, widthPercent)}%`,
                        backgroundColor: item.color || '#0284c7',
                      }}
                    />
                  </div>
                </div>
              );
            })}

            {/* Trục X */}
            <div className="flex justify-between text-[10px] text-gray-400 font-mono pt-2 border-t border-gray-100 select-none">
              {skillTicks.map((val, i) => (
                <span key={i}>{val}</span>
              ))}
            </div>

            {/* Chú thích */}
            <div className="flex items-center justify-center space-x-1.5 text-xs text-gray-500 pt-1">
              <span className="w-2.5 h-2.5 rounded-full bg-black" />
              <span>value</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
