import React from 'react';
import { Award, ChevronRight } from 'lucide-react';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { MyPerformanceSection } from '../components/performance/MyPerformanceSection';

interface MyPerformancePageProps {
  onNavigate?: (tab: string) => void;
}

export const MyPerformancePage: React.FC<MyPerformancePageProps> = ({ onNavigate }) => {
  return (
    <div
      className="min-h-screen flex flex-col font-sans"
      style={{
        backgroundColor: 'var(--bg-page, #f1f5f9)',
        color: 'var(--text-primary, #0f172a)',
      }}
    >
      <Header />
      <div className="flex flex-1">
        <Sidebar activeTab="my-performance" onNavigate={onNavigate} />
        <main className="flex-1 p-6 space-y-5 max-w-[calc(100vw-15rem)] overflow-y-auto">
          <div className="flex items-center space-x-2 text-xs font-medium" style={{ color: 'var(--text-muted, #64748b)' }}>
            <span>Cổng cá nhân</span>
            <ChevronRight className="w-3.5 h-3.5" />
            <span className="font-bold flex items-center gap-1" style={{ color: 'var(--text-primary, #0f172a)' }}>
              <Award className="w-3.5 h-3.5 text-blue-600" />
              Đánh giá của tôi
            </span>
          </div>
          <MyPerformanceSection />
        </main>
      </div>
    </div>
  );
};
