import React from 'react';
import { DollarSign, ChevronRight } from 'lucide-react';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { MyPayslipsSection } from '../components/payroll/MyPayslipsSection';

interface MyPayslipsPageProps {
  onNavigate?: (tab: string) => void;
}

export const MyPayslipsPage: React.FC<MyPayslipsPageProps> = ({ onNavigate }) => {
  return (
    <div className="min-h-screen flex flex-col font-sans bg-slate-100">
      <Header />
      <div className="flex flex-1">
        <Sidebar activeTab="my-payslips" onNavigate={onNavigate} />
        <main className="flex-1 p-6 space-y-5 max-w-[calc(100vw-15rem)] overflow-y-auto">
          <div className="flex items-center space-x-2 text-xs text-slate-500 font-medium">
            <span>Cổng cá nhân</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-800 font-bold flex items-center gap-1">
              <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
              Phiếu lương của tôi
            </span>
          </div>
          <MyPayslipsSection />
        </main>
      </div>
    </div>
  );
};
