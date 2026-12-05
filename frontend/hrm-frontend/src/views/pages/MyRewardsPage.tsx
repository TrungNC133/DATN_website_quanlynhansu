import React from 'react';
import { Trophy, ChevronRight } from 'lucide-react';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { MyRewardsSection } from '../components/rewards/MyRewardsSection';

interface MyRewardsPageProps {
  onNavigate?: (tab: string) => void;
}

export const MyRewardsPage: React.FC<MyRewardsPageProps> = ({ onNavigate }) => {
  return (
    <div className="min-h-screen flex flex-col font-sans bg-slate-100">
      <Header />
      <div className="flex flex-1">
        <Sidebar activeTab="my-rewards" onNavigate={onNavigate} />
        <main className="flex-1 p-6 space-y-5 max-w-[calc(100vw-15rem)] overflow-y-auto">
          <div className="flex items-center space-x-2 text-xs text-slate-500 font-medium">
            <span>Cổng cá nhân</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-800 font-bold flex items-center gap-1">
              <Trophy className="w-3.5 h-3.5 text-amber-600" />
              Khen thưởng & Kỷ luật của tôi
            </span>
          </div>
          <MyRewardsSection />
        </main>
      </div>
    </div>
  );
};
