import React from 'react';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { AccountSubTab, MyAccountSection } from '../components/account/MyAccountSection';

interface MyAccountPageProps {
  initialSubTab?: AccountSubTab;
  onNavigate?: (tab: string) => void;
}

export const MyAccountPage: React.FC<MyAccountPageProps> = ({
  initialSubTab = 'profile',
  onNavigate,
}) => {
  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col font-sans">
      <Header />
      <div className="flex flex-1">
        <Sidebar activeTab="account" onNavigate={onNavigate} />
        <main className="flex-1 p-6 max-w-5xl">
          <MyAccountSection initialSubTab={initialSubTab} />
        </main>
      </div>
    </div>
  );
};
