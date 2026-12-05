import React from 'react';
import { Palmtree, ChevronRight } from 'lucide-react';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { MyLeavesSection } from '../components/leaves/MyLeavesSection';
import { AuthModel } from '../../models/auth.model';

interface MyLeavesPageProps {
  onNavigate?: (tab: string) => void;
}

export const MyLeavesPage: React.FC<MyLeavesPageProps> = ({ onNavigate }) => {
  const currentUser = AuthModel.getCurrentUser();
  return (
    <div className="min-h-screen flex flex-col font-sans bg-slate-100">
      <Header />
      <div className="flex flex-1">
        <Sidebar activeTab="my-leaves" onNavigate={onNavigate} />
        <main className="flex-1 p-6 space-y-5 max-w-[calc(100vw-15rem)] overflow-y-auto">
          <div className="flex items-center space-x-2 text-xs text-slate-500 font-medium">
            <span>Cổng cá nhân</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-800 font-bold flex items-center gap-1">
              <Palmtree className="w-3.5 h-3.5 text-indigo-600" />
              Nghỉ phép của tôi
            </span>
          </div>
          <MyLeavesSection currentUser={currentUser} />
        </main>
      </div>
    </div>
  );
};
