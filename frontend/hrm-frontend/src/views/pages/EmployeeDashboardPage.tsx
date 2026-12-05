import React, { useState, useEffect } from 'react';
import {
  Award,
  Bell,
  Clock,
  ClipboardList,
  Crown,
  LayoutDashboard,
  LogOut,
  Building2,
  User,
  Users,
  Timer,
  CalendarRange,
  DollarSign,
  Trophy,
  Briefcase,
  CalendarCheck,
  AlertCircle,
} from 'lucide-react';
import { AuthModel } from '../../models/auth.model';
import { AccountModel } from '../../models/account.model';
import { SettingsModel, getCompanyInitials, usePublicSettings } from '../../models/settings.model';
import {
  EmployeePortalTab,
  formatBadgeCount,
  useUnreadNotificationsCount,
} from '../../models/notification.model';
import { UserAccount } from '../../types/user.types';
import { MyAttendanceSection } from '../components/attendance/MyAttendanceSection';
import { MyLeavesSection } from '../components/leaves/MyLeavesSection';
import { MyOvertimeSection } from '../components/overtime/MyOvertimeSection';
import { MyRewardsSection } from '../components/rewards/MyRewardsSection';
import { MyPayslipsSection } from '../components/payroll/MyPayslipsSection';
import { AccountSubTab, MyAccountSection } from '../components/account/MyAccountSection';
import { TempPasswordBanner } from '../components/account/TempPasswordBanner';
import { NotificationBell } from '../components/notifications/NotificationBell';
import { NotificationsSection } from '../components/notifications/NotificationsSection';
import { MyTasksSection } from '../components/tasks/MyTasksSection';
import { DepartmentHeadTasksSection } from '../components/tasks/DepartmentHeadTasksSection';
import {
  DepartmentAttendanceSection,
  DepartmentMembersSection,
  DepartmentOverviewSection,
} from '../components/tasks/DepartmentHeadPortalSections';
import { MyPerformanceSection } from '../components/performance/MyPerformanceSection';
import { DepartmentEvaluationsSection } from '../components/performance/DepartmentEvaluationsSection';
import { resolveAssetUrl } from '../../constants';

const DEPT_HEAD_TABS: EmployeePortalTab[] = [
  'department-overview',
  'department-members',
  'department-attendance',
  'department-tasks',
  'department-evaluations',
];

interface EmployeeDashboardPageProps {
  onLogout: () => void;
}

export const EmployeeDashboardPage: React.FC<EmployeeDashboardPageProps> = ({
  onLogout,
}) => {
  const publicSettings = usePublicSettings();
  const brandLogoSrc = SettingsModel.resolveLogoSrc(publicSettings.logo_url);
  const brandInitials = getCompanyInitials(publicSettings.company_name, publicSettings.company_short_name);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() => AuthModel.getCurrentUser());
  const [activeTab, setActiveTab] = useState<EmployeePortalTab>('timekeeping');
  const [accountSubTab, setAccountSubTab] = useState<AccountSubTab>('profile');
  const [isDepartmentHead, setIsDepartmentHead] = useState<boolean>(false);
  const [managedDepartment, setManagedDepartment] = useState<string | null>(null);
  const [headLoaded, setHeadLoaded] = useState<boolean>(false);
  const [accessNotice, setAccessNotice] = useState<string | null>(null);
  const { unreadCount } = useUnreadNotificationsCount();
  const notifBadge = formatBadgeCount(unreadCount);

  useEffect(() => {
    let mounted = true;
    const syncProfile = () => {
      setCurrentUser(AuthModel.getCurrentUser());
      if (!AuthModel.isAuthenticated()) {
        if (mounted) {
          setIsDepartmentHead(false);
          setManagedDepartment(null);
          setHeadLoaded(true);
        }
        return;
      }
      // Luôn lấy is_department_head từ /api/account/me (không dựa vào bản sao phiên cũ)
      AccountModel.getMe()
        .then((profile) => {
          if (!mounted) return;
          setIsDepartmentHead(Boolean(profile.is_department_head));
          setManagedDepartment(profile.managed_department || null);
          setHeadLoaded(true);
        })
        .catch(() => {
          if (!mounted) return;
          setIsDepartmentHead(false);
          setManagedDepartment(null);
          setHeadLoaded(true);
        });
    };
    syncProfile();
    window.addEventListener('hrm-auth-change', syncProfile);
    return () => {
      mounted = false;
      window.removeEventListener('hrm-auth-change', syncProfile);
    };
  }, []);

  // Chặn nhân viên thường gõ đường dẫn/hash trực tiếp vào tab quản lý phòng
  useEffect(() => {
    const checkHashAccess = () => {
      const hash = window.location.hash.replace('#', '').replace('/', '').trim() as EmployeePortalTab;
      if (DEPT_HEAD_TABS.includes(hash)) {
        if (headLoaded && !isDepartmentHead) {
          setActiveTab('timekeeping');
          setAccessNotice('Bạn không phải Trưởng phòng ban hợp lệ nên không thể truy cập mục Quản lý phòng.');
          try {
            window.location.hash = '/employee-dashboard';
          } catch {}
        } else if (headLoaded && isDepartmentHead) {
          setActiveTab(hash);
        }
      } else if (hash === 'my-tasks') {
        setActiveTab('my-tasks');
      } else if (hash === 'my-performance') {
        setActiveTab('my-performance');
      }
    };
    checkHashAccess();
    window.addEventListener('hashchange', checkHashAccess);
    return () => window.removeEventListener('hashchange', checkHashAccess);
  }, [headLoaded, isDepartmentHead]);

  const handleSelectTab = (tab: EmployeePortalTab) => {
    if (DEPT_HEAD_TABS.includes(tab) && !isDepartmentHead) {
      setActiveTab('timekeeping');
      setAccessNotice('Bạn không phải Trưởng phòng ban hợp lệ nên không thể truy cập mục Quản lý phòng.');
      return;
    }
    setAccessNotice(null);
    setActiveTab(tab);
  };

  const handleLogoutClick = () => {
    AuthModel.logout();
    onLogout();
  };

  const employeeName = currentUser?.employee_name || currentUser?.username || 'Nhân viên';
  const empInitials =
    employeeName
      .split(' ')
      .filter(Boolean)
      .slice(-2)
      .map((w) => w[0]?.toUpperCase())
      .join('') || 'U';
  const empAvatarSrc = resolveAssetUrl(currentUser?.avatar_url);

  const openMyAccount = (sub: AccountSubTab = 'profile') => {
    setAccountSubTab(sub);
    setActiveTab('account');
  };

  return (
    <div className="min-h-screen bg-[#f1f5f9] flex flex-col font-sans">
      {/* 1. Header đơn giản dành riêng cho Nhân viên */}
      <div className="sticky top-0 z-40">
        <header className="h-16 bg-gradient-to-r from-[#132968] via-[#1e3a8a] to-[#312e81] text-white px-6 flex items-center justify-between shadow-md">
          {/* Logo */}
          <div className="flex items-center space-x-3">
            {brandLogoSrc ? (
              <img
                src={brandLogoSrc}
                alt={publicSettings.company_name}
                className="w-9 h-9 rounded-lg object-contain bg-white/95 p-1 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-lg bg-white/15 border border-white/25 text-white font-extrabold text-xs flex items-center justify-center shrink-0">
                {brandInitials}
              </div>
            )}
            <div>
              <span className="font-extrabold text-lg tracking-wide block leading-none">
                {publicSettings.company_short_name || publicSettings.company_name}
              </span>
              <span className="text-[11px] text-indigo-200 font-medium">
                Cổng thông tin Nhân viên • {publicSettings.company_name}
              </span>
            </div>
          </div>

          {/* Chuông thông báo, Câu chào 'Xin chào, [Tên nhân viên]' và nút Đăng xuất */}
          <div className="flex items-center space-x-3 sm:space-x-4">
            <NotificationBell
              onNavigateTarget={(target) => {
                if (target.kind === 'employee-tab') {
                  handleSelectTab(target.tab);
                }
              }}
              onViewAll={() => handleSelectTab('notifications')}
            />

            <button
              type="button"
              onClick={() => openMyAccount('profile')}
              title="Tài khoản của tôi"
              className="flex items-center space-x-2.5 bg-white/10 hover:bg-white/20 px-3.5 py-1.5 rounded-xl border border-white/15 transition-colors cursor-pointer"
            >
              {empAvatarSrc ? (
                <img
                  src={empAvatarSrc}
                  alt={employeeName}
                  className="w-8 h-8 rounded-full object-cover ring-2 ring-white/30"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-emerald-500 text-white font-bold flex items-center justify-center text-xs">
                  {empInitials}
                </div>
              )}
              <div className="text-left">
                <p className="text-xs sm:text-sm font-bold text-white leading-tight">
                  Xin chào, {employeeName}
                </p>
                <p className="text-[10px] text-indigo-200 flex items-center gap-1">
                  <Building2 className="w-3 h-3" />
                  <span>Phòng {currentUser?.department || 'Nhân sự'}</span>
                </p>
              </div>
            </button>

            <button
              onClick={handleLogoutClick}
              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center space-x-1.5 shadow-sm transition-all active:scale-95 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </header>
        <TempPasswordBanner onChangeNow={() => openMyAccount('password')} />
      </div>

      {/* 2. Nội dung chính: Thanh điều hướng Tab + Khu vực Chấm công & Nghỉ phép */}
      <main className="flex-1 max-w-6xl w-full mx-auto p-6 space-y-6">
        {accessNotice && (
          <div className="rounded-xl bg-rose-600 text-white px-4 py-3 text-xs font-bold flex items-center justify-between gap-2 shadow">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{accessNotice}</span>
            </div>
            <button type="button" onClick={() => setAccessNotice(null)} className="cursor-pointer">✕</button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="space-y-3 border-b border-slate-200/80 pb-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('timekeeping')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'timekeeping'
                  ? 'bg-gradient-to-r from-[#132968] to-[#1e3a8a] text-white shadow-md shadow-indigo-100'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>Chấm công hàng ngày</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('leaves')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'leaves'
                  ? 'bg-gradient-to-r from-[#4f46e5] to-[#6366f1] text-white shadow-md shadow-indigo-100'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <CalendarRange className="w-4 h-4" />
              <span>Nghỉ phép của tôi</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('overtime')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'overtime'
                  ? 'bg-gradient-to-r from-[#0284c7] to-[#0369a1] text-white shadow-md shadow-sky-100'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <Timer className="w-4 h-4" />
              <span>Tăng ca của tôi</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('rewards')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'rewards'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white shadow-md shadow-amber-100'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <Trophy className="w-4 h-4" />
              <span>Khen thưởng & Kỷ luật</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('payslips')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'payslips'
                  ? 'bg-gradient-to-r from-[#0284c7] to-[#10b981] text-white shadow-md shadow-sky-100'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <DollarSign className="w-4 h-4" />
              <span>Lương của tôi</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectTab('my-tasks')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'my-tasks'
                  ? 'bg-gradient-to-r from-[#0f766e] to-[#0d9488] text-white shadow-md shadow-teal-100'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <ClipboardList className="w-4 h-4" />
              <span>Công việc của tôi</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectTab('my-performance')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'my-performance'
                  ? 'bg-gradient-to-r from-[#2563eb] to-[#1d4ed8] text-white shadow-md shadow-blue-100'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <Award className="w-4 h-4" />
              <span>Đánh giá của tôi</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectTab('notifications')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'notifications'
                  ? 'bg-gradient-to-r from-[#2563eb] to-[#4f46e5] text-white shadow-md shadow-indigo-100'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <Bell className="w-4 h-4" />
              <span>Thông báo</span>
              {notifBadge && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500 text-white leading-none">
                  {notifBadge}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => openMyAccount('profile')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'account'
                  ? 'bg-gradient-to-r from-[#132968] to-[#0284c7] text-white shadow-md shadow-sky-100'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <User className="w-4 h-4" />
              <span>Tài khoản của tôi</span>
            </button>
          </div>

            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 font-medium">
              <Building2 className="w-3.5 h-3.5 text-indigo-600" />
              <span>{publicSettings.company_name}</span>
            </div>
          </div>

          {/* Nhóm tab QUẢN LÝ PHÒNG — CHỈ hiện khi is_department_head === true */}
          {isDepartmentHead && managedDepartment && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/70">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 text-white text-[11px] font-extrabold uppercase tracking-wider">
                <Crown className="w-3.5 h-3.5" />
                <span>QUẢN LÝ PHÒNG: {managedDepartment}</span>
              </span>

              <button
                type="button"
                onClick={() => handleSelectTab('department-overview')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                  activeTab === 'department-overview'
                    ? 'bg-amber-600 text-white shadow-sm'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span>Tổng quan phòng</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectTab('department-members')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                  activeTab === 'department-members'
                    ? 'bg-amber-600 text-white shadow-sm'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Nhân sự phòng</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectTab('department-attendance')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                  activeTab === 'department-attendance'
                    ? 'bg-amber-600 text-white shadow-sm'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <CalendarCheck className="w-3.5 h-3.5" />
                <span>Chấm công phòng</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectTab('department-tasks')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                  activeTab === 'department-tasks'
                    ? 'bg-amber-600 text-white shadow-sm'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <Briefcase className="w-3.5 h-3.5" />
                <span>Giao việc</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectTab('department-evaluations')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                  activeTab === 'department-evaluations'
                    ? 'bg-amber-600 text-white shadow-sm'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <Award className="w-3.5 h-3.5" />
                <span>Chấm điểm đánh giá</span>
              </button>
            </div>
          )}
        </div>

        {/* Tab 1: Chấm công (Timekeeping) */}
        {activeTab === 'timekeeping' && <MyAttendanceSection />}

        {/* Tab 2: Nghỉ phép của tôi (My Leaves) */}
        {activeTab === 'leaves' && (
          <MyLeavesSection currentUser={currentUser} />
        )}

        {/* Tab 3: Tăng ca của tôi (My Overtime) */}
        {activeTab === 'overtime' && <MyOvertimeSection />}

        {/* Tab 4: Khen thưởng & Kỷ luật của tôi */}
        {activeTab === 'rewards' && <MyRewardsSection />}

        {/* Tab 5: Lương của tôi (My Payslips) */}
        {activeTab === 'payslips' && <MyPayslipsSection />}

        {/* Tab 6: Công việc của tôi (mọi nhân viên) */}
        {activeTab === 'my-tasks' && <MyTasksSection />}

        {/* Tab 7: Đánh giá của tôi (mọi nhân viên) */}
        {activeTab === 'my-performance' && <MyPerformanceSection />}

        {/* Nhóm tab QUẢN LÝ PHÒNG (chỉ Trưởng phòng hợp lệ) */}
        {isDepartmentHead && activeTab === 'department-overview' && <DepartmentOverviewSection />}
        {isDepartmentHead && activeTab === 'department-members' && <DepartmentMembersSection />}
        {isDepartmentHead && activeTab === 'department-attendance' && <DepartmentAttendanceSection />}
        {isDepartmentHead && managedDepartment && activeTab === 'department-tasks' && (
          <DepartmentHeadTasksSection managedDepartment={managedDepartment} />
        )}
        {isDepartmentHead && managedDepartment && activeTab === 'department-evaluations' && (
          <DepartmentEvaluationsSection managedDepartment={managedDepartment} />
        )}

        {/* Tab 7: Thông báo */}
        {activeTab === 'notifications' && (
          <NotificationsSection
            onNavigateTarget={(target) => {
              if (target.kind === 'employee-tab') {
                handleSelectTab(target.tab);
              }
            }}
          />
        )}

        {/* Tab 7: Tài khoản của tôi */}
        {activeTab === 'account' && <MyAccountSection initialSubTab={accountSubTab} />}
      </main>
    </div>
  );
};

