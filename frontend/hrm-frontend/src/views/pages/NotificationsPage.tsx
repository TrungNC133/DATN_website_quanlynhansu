import React from 'react';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { NotificationsSection } from '../components/notifications/NotificationsSection';

interface NotificationsPageProps {
  onNavigate?: (tab: string) => void;
}

export const NotificationsPage: React.FC<NotificationsPageProps> = ({ onNavigate }) => {
  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col font-sans">
      <Header />
      <div className="flex flex-1">
        <Sidebar activeTab="notifications" onNavigate={onNavigate} />
        <main className="flex-1 p-6 max-w-5xl">
          <NotificationsSection
            onNavigateTarget={(target) => {
              if (target.kind === 'admin-tab') {
                if (target.subTab) {
                  window.dispatchEvent(
                    new CustomEvent('hrm-navigate', {
                      detail: { tab: target.tab, subTab: target.subTab },
                    })
                  );
                } else if (onNavigate) {
                  onNavigate(target.tab);
                }
              }
            }}
          />
        </main>
      </div>
    </div>
  );
};
