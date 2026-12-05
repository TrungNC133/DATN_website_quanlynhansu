import React from 'react';
import { Clock } from 'lucide-react';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { MyAttendanceSection } from '../components/attendance/MyAttendanceSection';

interface MyAttendancePageProps {
  onNavigate?: (tab: string) => void;
}

export const MyAttendancePage: React.FC<MyAttendancePageProps> = ({ onNavigate }) => {
  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col font-sans">
      <Header />
      <div className="flex flex-1">
        <Sidebar activeTab="my-attendance" onNavigate={onNavigate} />
        <main className="flex-1 p-6 space-y-5 max-w-6xl">
          <div className="bg-gradient-to-r from-[#132968] via-[#1e3a8a] to-[#0284c7] rounded-2xl p-5 text-white shadow-sm flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center border border-white/20">
              <Clock className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-wide">Chấm công của tôi</h1>
              <p className="text-xs text-sky-100 mt-0.5">
                Tự ghi nhận Check-in / Check-out hàng ngày và theo dõi lịch sử chấm công cá nhân
              </p>
            </div>
          </div>
          <MyAttendanceSection />
        </main>
      </div>
    </div>
  );
};
