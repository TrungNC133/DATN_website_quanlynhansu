import React, { useState, useEffect } from 'react';
import { EmployeeListPage } from './views/pages/EmployeeListPage';
import { AnalyticsPage } from './views/pages/AnalyticsPage';
import { RecruitmentPage } from './views/pages/RecruitmentPage';
import { DepartmentPage } from './views/pages/DepartmentPage';
import { JobPostingListPage } from './views/pages/JobPostingListPage';
import { InterviewCalendarPage } from './views/pages/InterviewCalendarPage';
import { ContractListPage } from './views/pages/ContractListPage';
import { UserManagementPage } from './views/pages/UserManagementPage';
import { AttendanceManagementPage } from './views/pages/AttendanceManagementPage';
import { AttendanceReportPage } from './views/pages/AttendanceReportPage';
import { MyAttendancePage } from './views/pages/MyAttendancePage';
import { MyLeavesPage } from './views/pages/MyLeavesPage';
import { MyOvertimePage } from './views/pages/MyOvertimePage';
import { MyPayslipsPage } from './views/pages/MyPayslipsPage';
import { MyRewardsPage } from './views/pages/MyRewardsPage';
import { LeaveManagementPage } from './views/pages/LeaveManagementPage';
import { OvertimeManagementPage } from './views/pages/OvertimeManagementPage';
import { RewardDisciplinePage } from './views/pages/RewardDisciplinePage';
import { PayrollPage } from './views/pages/PayrollPage';
import { MyAccountPage } from './views/pages/MyAccountPage';
import { SettingsPage } from './views/pages/SettingsPage';
import { NotificationsPage } from './views/pages/NotificationsPage';
import { AnnouncementsPage } from './views/pages/AnnouncementsPage';
import { AllTasksPage } from './views/pages/AllTasksPage';
import { PerformancePage, PerformanceSubTab } from './views/pages/PerformancePage';
import { MyPerformancePage } from './views/pages/MyPerformancePage';
import { AccountSubTab } from './views/components/account/MyAccountSection';
import { EmployeeDashboardPage } from './views/pages/EmployeeDashboardPage';
import { LoginPage } from './views/pages/LoginPage';
import { RegisterPage } from './views/pages/RegisterPage';
import { ProtectedRoute, resolveUserRole } from './views/components/auth/ProtectedRoute';
import { CandidateJobLandingPage } from './views/components/jobs/CandidateJobLandingPage';
import { AuthModel } from './models/auth.model';
import { AccountModel } from './models/account.model';
import { SettingsModel } from './models/settings.model';
import { NotificationModel } from './models/notification.model';
import { ThemeService } from './services/theme';
import { JobModel } from './models/job.model';
import { JobPosting } from './types/job.types';
import { LEGACY_HIRE_MOCK_STORAGE_KEYS } from './constants';
import './App.css';

const PERSONAL_PORTAL_TABS = [
  'my-attendance',
  'my-leaves',
  'my-overtime',
  'my-payslips',
  'my-rewards',
  'my-performance',
];

const ADMIN_TABS = [
  'recruitment',
  'jobs',
  'employees',
  'analytics',
  'departments',
  'calendar',
  'contracts',
  'users',
  'settings',
  ...PERSONAL_PORTAL_TABS,
  'attendances',
  'attendance-report',
  'leaves',
  'overtime',
  'rewards',
  'payroll',
  'account',
  'notifications',
  'announcements',
  'all-tasks',
  'performance',
];

const ADMIN_ONLY_TABS = ['users', 'settings'];

const HR_FALLBACK_TAB = 'employees';

const notifyForbidden = (message: string) => {
  try {
    window.dispatchEvent(
      new CustomEvent('hrm-forbidden', {
        detail: { message },
      })
    );
  } catch {}
};

const notifyAdminOnlyDenied = () => {
  notifyForbidden('Bạn không có quyền truy cập trang này (chỉ dành cho Admin).');
};

const notifyNoEmployeeProfile = () => {
  notifyForbidden('Tài khoản này chưa liên kết hồ sơ nhân viên');
};

const VALID_TABS = [
  ...ADMIN_TABS,
  'employee-dashboard',
  'login',
  'register',
];

const getInitialTab = (): string => {
  // 0. Kiểm tra pathname (/login, /register, /employee-dashboard)
  const cleanPath = window.location.pathname.replace('/', '').trim();
  if (cleanPath === 'login' || cleanPath === 'register') {
    return cleanPath;
  }

  // 1. Nếu chưa đăng nhập -> điều hướng về trang login
  if (!AuthModel.isAuthenticated()) {
    return 'login';
  }

  const currentUser = AuthModel.getCurrentUser();
  const role = resolveUserRole(currentUser);

  // Nếu là Employee -> bắt buộc về /employee-dashboard, chặn mọi URL của Admin
  if (role === 'Employee') {
    return 'employee-dashboard';
  }

  if (cleanPath === 'employee-dashboard') {
    return 'employee-dashboard';
  }

  // 2. Kiểm tra hash URL (ví dụ: #users, #recruitment, #employee-dashboard...)
  const hash = window.location.hash.replace('#', '').replace('/', '').trim();
  if (VALID_TABS.includes(hash) && hash !== 'login' && hash !== 'register') {
    if (role === 'HR' && ADMIN_ONLY_TABS.includes(hash)) {
      return HR_FALLBACK_TAB;
    }
    return hash;
  }

  // 3. Kiểm tra query param (?tab=...)
  const searchParams = new URLSearchParams(window.location.search);
  const paramTab = searchParams.get('tab');
  if (paramTab && VALID_TABS.includes(paramTab) && paramTab !== 'login' && paramTab !== 'register') {
    if (role === 'HR' && ADMIN_ONLY_TABS.includes(paramTab)) {
      return HR_FALLBACK_TAB;
    }
    return paramTab;
  }

  // 4. Kiểm tra tab đã lưu gần nhất trong localStorage
  try {
    const saved = localStorage.getItem('hrm_active_tab');
    if (
      saved &&
      ADMIN_TABS.includes(saved) &&
      !(role === 'HR' && ADMIN_ONLY_TABS.includes(saved))
    ) {
      return saved;
    }
  } catch {}

  // 5. Mặc định cho Admin/HR
  return role === 'HR' ? HR_FALLBACK_TAB : 'recruitment';
};

export const App: React.FC = () => {
  const [currentTab, setCurrentTab] = useState<string>(getInitialTab);
  const [accountSubTab, setAccountSubTab] = useState<AccountSubTab>('profile');
  const [performanceSubTab, setPerformanceSubTab] = useState<PerformanceSubTab>('periods');
  const [authTick, setAuthTick] = useState<number>(0);
  const [publicJob, setPublicJob] = useState<JobPosting | null>(null);
  const [forbiddenMsg, setForbiddenMsg] = useState<string | null>(null);
  const [hasEmployeeProfile, setHasEmployeeProfile] = useState<boolean | null>(
    () => AccountModel.getCachedHasEmployeeProfile()
  );

  // Nạp cài đặt thương hiệu công khai (/api/settings/public) khi khởi động ứng dụng
  useEffect(() => {
    SettingsModel.fetchPublicSettings();
  }, []);

  // Nạp trạng thái liên kết hồ sơ nhân viên, theme cá nhân & polling thông báo
  useEffect(() => {
    if (!AuthModel.isAuthenticated()) {
      setHasEmployeeProfile(null);
      ThemeService.clearUserPreferredTheme();
      NotificationModel.stopGlobalPolling();
      return;
    }
    NotificationModel.startGlobalPolling();
    const role = resolveUserRole(AuthModel.getCurrentUser());
    let mounted = true;
    AccountModel.fetchHasEmployeeProfile().then((hasEmp) => {
      if (mounted) {
        setHasEmployeeProfile(role === 'Admin' || role === 'HR' ? hasEmp : null);
      }
    });
    return () => {
      mounted = false;
    };
  }, [authTick]);

  // Nếu tài khoản Admin/HR không có hồ sơ nhân viên mà đang đứng ở route Cổng cá nhân -> chuyển về trang chủ kèm thông báo
  useEffect(() => {
    if (hasEmployeeProfile === false && PERSONAL_PORTAL_TABS.includes(currentTab)) {
      setCurrentTab(HR_FALLBACK_TAB);
      try {
        localStorage.setItem('hrm_active_tab', HR_FALLBACK_TAB);
        window.location.hash = HR_FALLBACK_TAB;
      } catch {}
      notifyNoEmployeeProfile();
    }
  }, [hasEmployeeProfile, currentTab]);

  const handleNavigate = (tab: string) => {
    // Chặn Employee điều hướng sang các trang Admin và chặn HR vào trang chỉ Admin
    if (AuthModel.isAuthenticated() && tab !== 'login' && tab !== 'register') {
      const role = resolveUserRole(AuthModel.getCurrentUser());
      if (role === 'Employee' && ADMIN_TABS.includes(tab)) {
        setCurrentTab('employee-dashboard');
        try {
          window.location.hash = '/employee-dashboard';
        } catch {}
        notifyForbidden('Bạn không có quyền truy cập trang này.');
        return;
      }
      if (role === 'HR' && ADMIN_ONLY_TABS.includes(tab)) {
        setCurrentTab(HR_FALLBACK_TAB);
        try {
          localStorage.setItem('hrm_active_tab', HR_FALLBACK_TAB);
          window.location.hash = HR_FALLBACK_TAB;
        } catch {}
        notifyAdminOnlyDenied();
        return;
      }
      if ((role === 'Admin' || role === 'HR') && PERSONAL_PORTAL_TABS.includes(tab) && hasEmployeeProfile === false) {
        setCurrentTab(HR_FALLBACK_TAB);
        try {
          localStorage.setItem('hrm_active_tab', HR_FALLBACK_TAB);
          window.location.hash = HR_FALLBACK_TAB;
        } catch {}
        notifyNoEmployeeProfile();
        return;
      }
    }

    setCurrentTab(tab);
    try {
      if (ADMIN_TABS.includes(tab)) {
        localStorage.setItem('hrm_active_tab', tab);
      }
      window.location.hash = tab === 'employee-dashboard' ? '/employee-dashboard' : tab;
    } catch {}
  };

  // Nếu HR mở thẳng URL trang chỉ Admin (vd: #users), chuẩn hóa URL về trang chính và hiện thông báo
  useEffect(() => {
    if (!AuthModel.isAuthenticated()) return;
    const role = resolveUserRole(AuthModel.getCurrentUser());
    if (role !== 'HR') return;
    const hash = window.location.hash.replace('#', '').replace('/', '').trim();
    const paramTab = new URLSearchParams(window.location.search).get('tab') || '';
    if (ADMIN_ONLY_TABS.includes(hash) || ADMIN_ONLY_TABS.includes(paramTab)) {
      try {
        window.location.hash = HR_FALLBACK_TAB;
      } catch {}
      notifyAdminOnlyDenied();
    }
  }, []);

  // Dọn dẹp một lần toàn bộ key localStorage mock cũ khi ứng dụng khởi động
  useEffect(() => {
    try {
      const CLEANUP_FLAG = 'hrm_legacy_mock_cleaned_v2';
      if (!localStorage.getItem(CLEANUP_FLAG)) {
        LEGACY_HIRE_MOCK_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
        localStorage.setItem(CLEANUP_FLAG, '1');
      }
    } catch {}
  }, []);

  // Lắng nghe thông báo 403 toàn cục từ apiClient/apiFetch
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const handleForbidden = (evt: Event) => {
      const msg = (evt as CustomEvent)?.detail?.message || 'Bạn không có quyền thực hiện thao tác này';
      setForbiddenMsg(msg);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setForbiddenMsg(null), 4500);
    };
    window.addEventListener('hrm-forbidden', handleForbidden);
    return () => {
      window.removeEventListener('hrm-forbidden', handleForbidden);
      if (timer) clearTimeout(timer);
    };
  }, []);

  // Lắng nghe sự kiện mở trang "Tài khoản của tôi" từ Header hoặc Banner nhắc đổi mật khẩu
  useEffect(() => {
    const handleOpenAccount = (evt: Event) => {
      const detail = (evt as CustomEvent)?.detail;
      const sub: AccountSubTab = detail?.subTab === 'password' || detail?.subTab === 'avatar' ? detail.subTab : 'profile';
      setAccountSubTab(sub);
      handleNavigate('account');
    };
    window.addEventListener('hrm-open-account', handleOpenAccount);
    return () => window.removeEventListener('hrm-open-account', handleOpenAccount);
  }, []);

  // Lắng nghe sự kiện điều hướng từ Header (vd: bấm thông báo / Xem tất cả thông báo)
  useEffect(() => {
    const handleGlobalNavigate = (evt: Event) => {
      const detail = (evt as CustomEvent)?.detail;
      const targetTab = detail?.tab;
      if (typeof targetTab === 'string' && targetTab.trim()) {
        if (targetTab.trim() === 'performance') {
          const sub = detail?.subTab;
          setPerformanceSubTab(sub === 'assigned' || sub === 'progress' ? sub : 'periods');
        }
        handleNavigate(targetTab.trim());
      }
    };
    window.addEventListener('hrm-navigate', handleGlobalNavigate);
    return () => window.removeEventListener('hrm-navigate', handleGlobalNavigate);
  }, [hasEmployeeProfile]);

  // Lắng nghe thay đổi trạng thái đăng nhập / đăng xuất
  useEffect(() => {
    const handleAuthChange = () => {
      setAuthTick((n) => n + 1);
      if (!AuthModel.isAuthenticated()) {
        setCurrentTab('login');
      }
    };
    window.addEventListener('hrm-auth-change', handleAuthChange);
    return () => window.removeEventListener('hrm-auth-change', handleAuthChange);
  }, []);

  // Đồng bộ khi người dùng bấm Back / Forward hoặc tự gõ URL/hash trên trình duyệt
  useEffect(() => {
    const enforceRouteAndHash = () => {
      const hash = window.location.hash.replace('#', '').replace('/', '').trim();
      const cleanPath = window.location.pathname.replace('/', '').trim();
      const requestedTab = VALID_TABS.includes(hash)
        ? hash
        : VALID_TABS.includes(cleanPath)
        ? cleanPath
        : currentTab;

      if (!AuthModel.isAuthenticated()) {
        if (requestedTab !== 'login' && requestedTab !== 'register') {
          setCurrentTab('login');
        } else if (requestedTab !== currentTab) {
          setCurrentTab(requestedTab);
        }
        return;
      }

      const role = resolveUserRole(AuthModel.getCurrentUser());
      if (role === 'Employee' && ADMIN_TABS.includes(requestedTab)) {
        // Chặn Employee cố tình gõ URL trang Admin/HR
        setCurrentTab('employee-dashboard');
        try {
          window.location.hash = '/employee-dashboard';
        } catch {}
        notifyForbidden('Bạn không có quyền truy cập trang này.');
        return;
      }

      if (role === 'HR' && ADMIN_ONLY_TABS.includes(requestedTab)) {
        // Chặn HR tự gõ URL vào trang chỉ dành cho Admin (vd: #users)
        setCurrentTab(HR_FALLBACK_TAB);
        try {
          localStorage.setItem('hrm_active_tab', HR_FALLBACK_TAB);
          window.location.hash = HR_FALLBACK_TAB;
        } catch {}
        notifyAdminOnlyDenied();
        return;
      }

      if ((role === 'Admin' || role === 'HR') && PERSONAL_PORTAL_TABS.includes(requestedTab) && hasEmployeeProfile === false) {
        setCurrentTab(HR_FALLBACK_TAB);
        try {
          localStorage.setItem('hrm_active_tab', HR_FALLBACK_TAB);
          window.location.hash = HR_FALLBACK_TAB;
        } catch {}
        notifyNoEmployeeProfile();
        return;
      }

      if (VALID_TABS.includes(requestedTab) && requestedTab !== currentTab) {
        setCurrentTab(requestedTab);
        try {
          if (ADMIN_TABS.includes(requestedTab)) {
            localStorage.setItem('hrm_active_tab', requestedTab);
          }
        } catch {}
      }
    };

    window.addEventListener('hashchange', enforceRouteAndHash);
    window.addEventListener('popstate', enforceRouteAndHash);
    return () => {
      window.removeEventListener('hashchange', enforceRouteAndHash);
      window.removeEventListener('popstate', enforceRouteAndHash);
    };
  }, [currentTab]);

  // Kiểm tra nếu ứng viên truy cập vào Cổng tuyển dụng công khai độc lập (Public Candidate Portal)
  useEffect(() => {
    const checkRoute = () => {
      const path = window.location.pathname;
      const searchParams = new URLSearchParams(window.location.search);
      const hash = window.location.hash;

      let targetSlug = '';
      if (path.startsWith('/careers/')) {
        targetSlug = path.replace('/careers/', '').replace('/', '');
      } else if (searchParams.get('job')) {
        targetSlug = searchParams.get('job') || '';
      } else if (searchParams.get('career')) {
        targetSlug = searchParams.get('career') || '';
      } else if (hash.startsWith('#/careers/')) {
        targetSlug = hash.replace('#/careers/', '').replace('/', '');
      }

      if (targetSlug) {
        JobModel.getJobBySlug(targetSlug).then((job) => {
          if (job && job.status === 'Active') {
            setPublicJob(job);
          } else {
            setPublicJob(null);
          }
        });
      } else {
        setPublicJob(null);
      }
    };

    checkRoute();
    window.addEventListener('popstate', checkRoute);
    return () => {
      window.removeEventListener('popstate', checkRoute);
    };
  }, []);

  // Nếu là ứng viên bên ngoài truy cập trang nộp CV (Actor: Khách hàng / Ứng viên độc lập)
  if (publicJob) {
    return <CandidateJobLandingPage job={publicJob} />;
  }

  // Trang Đăng ký (/register)
  if (currentTab === 'register') {
    return (
      <RegisterPage
        onRegisterSuccess={() => handleNavigate('login')}
        onGoToLogin={() => handleNavigate('login')}
      />
    );
  }

  // Trang Đăng nhập (/login) hoặc khi chưa đăng nhập
  if (currentTab === 'login' || !AuthModel.isAuthenticated()) {
    return (
      <LoginPage
        onLoginSuccess={(loggedInUser) => {
          const role = resolveUserRole(loggedInUser);
          if (role === 'Employee') {
            handleNavigate('employee-dashboard');
            return;
          }
          const saved = localStorage.getItem('hrm_active_tab');
          const canUseSaved =
            saved &&
            ADMIN_TABS.includes(saved) &&
            !(role === 'HR' && ADMIN_ONLY_TABS.includes(saved));
          const nextTab = canUseSaved ? saved : role === 'Admin' ? 'users' : HR_FALLBACK_TAB;
          handleNavigate(nextTab);
        }}
        onGoToRegister={() => handleNavigate('register')}
      />
    );
  }

  // Giao diện dành riêng cho Nhân viên (/employee-dashboard)
  if (currentTab === 'employee-dashboard') {
    return (
      <div className="App min-h-screen">
        {forbiddenMsg && (
          <div className="fixed bottom-5 right-5 z-[100] bg-rose-600 text-white text-xs font-bold px-4 py-3 rounded-xl shadow-xl border border-rose-400 flex items-center gap-3">
            <span>{forbiddenMsg}</span>
            <button
              type="button"
              onClick={() => setForbiddenMsg(null)}
              className="text-white/80 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}
        <ProtectedRoute
          allowedRoles={['Employee', 'Admin', 'HR']}
          onRedirectLogin={() => handleNavigate('login')}
        >
          <EmployeeDashboardPage onLogout={() => handleNavigate('login')} />
        </ProtectedRoute>
      </div>
    );
  }

  return (
    <div className="App min-h-screen">
      {forbiddenMsg && (
        <div className="fixed bottom-5 right-5 z-[100] bg-rose-600 text-white text-xs font-bold px-4 py-3 rounded-xl shadow-xl border border-rose-400 flex items-center gap-3">
          <span>{forbiddenMsg}</span>
          <button
            type="button"
            onClick={() => setForbiddenMsg(null)}
            className="text-white/80 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}
      {/* Bảo vệ các Route của Admin/HR: Employee không thể gõ URL để vào được */}
      <ProtectedRoute
        allowedRoles={['Admin', 'HR']}
        onRedirectLogin={() => handleNavigate('login')}
        onRedirectUnauthorized={() => handleNavigate('employee-dashboard')}
      >
        {currentTab === 'jobs' && <JobPostingListPage onNavigate={handleNavigate} />}
        {currentTab === 'employees' && <EmployeeListPage onNavigate={handleNavigate} />}
        {currentTab === 'analytics' && <AnalyticsPage onNavigate={handleNavigate} />}
        {currentTab === 'recruitment' && <RecruitmentPage onNavigate={handleNavigate} />}
        {currentTab === 'departments' && <DepartmentPage onNavigate={handleNavigate} />}
        {currentTab === 'calendar' && <InterviewCalendarPage onNavigate={handleNavigate} />}
        {currentTab === 'contracts' && <ContractListPage onNavigate={handleNavigate} />}
        {currentTab === 'users' && (
          <ProtectedRoute
            allowedRoles={['Admin']}
            onRedirectLogin={() => handleNavigate('login')}
            onRedirectUnauthorized={() => {
              notifyAdminOnlyDenied();
              handleNavigate(HR_FALLBACK_TAB);
            }}
          >
            <UserManagementPage onNavigate={handleNavigate} />
          </ProtectedRoute>
        )}
        {currentTab === 'settings' && (
          <ProtectedRoute
            allowedRoles={['Admin']}
            onRedirectLogin={() => handleNavigate('login')}
            onRedirectUnauthorized={() => {
              notifyAdminOnlyDenied();
              handleNavigate(HR_FALLBACK_TAB);
            }}
          >
            <SettingsPage onNavigate={handleNavigate} />
          </ProtectedRoute>
        )}
        {currentTab === 'account' && (
          <MyAccountPage initialSubTab={accountSubTab} onNavigate={handleNavigate} />
        )}
        {currentTab === 'notifications' && (
          <NotificationsPage onNavigate={handleNavigate} />
        )}
        {currentTab === 'announcements' && (
          <AnnouncementsPage onNavigate={handleNavigate} />
        )}
        {currentTab === 'all-tasks' && (
          <AllTasksPage onNavigate={handleNavigate} />
        )}
        {currentTab === 'performance' && (
          <PerformancePage initialTab={performanceSubTab} onNavigate={handleNavigate} />
        )}
        {currentTab === 'my-attendance' && hasEmployeeProfile !== false && (
          <MyAttendancePage onNavigate={handleNavigate} />
        )}
        {currentTab === 'my-leaves' && hasEmployeeProfile !== false && (
          <MyLeavesPage onNavigate={handleNavigate} />
        )}
        {currentTab === 'my-overtime' && hasEmployeeProfile !== false && (
          <MyOvertimePage onNavigate={handleNavigate} />
        )}
        {currentTab === 'my-payslips' && hasEmployeeProfile !== false && (
          <MyPayslipsPage onNavigate={handleNavigate} />
        )}
        {currentTab === 'my-rewards' && hasEmployeeProfile !== false && (
          <MyRewardsPage onNavigate={handleNavigate} />
        )}
        {currentTab === 'my-performance' && hasEmployeeProfile !== false && (
          <MyPerformancePage onNavigate={handleNavigate} />
        )}
        {currentTab === 'attendances' && <AttendanceManagementPage onNavigate={handleNavigate} />}
        {currentTab === 'attendance-report' && <AttendanceReportPage onNavigate={handleNavigate} />}
        {currentTab === 'leaves' && <LeaveManagementPage onNavigate={handleNavigate} />}
        {currentTab === 'overtime' && <OvertimeManagementPage onNavigate={handleNavigate} />}
        {currentTab === 'rewards' && <RewardDisciplinePage onNavigate={handleNavigate} />}
        {currentTab === 'payroll' && <PayrollPage onNavigate={handleNavigate} />}
      </ProtectedRoute>
    </div>
  );
};

export default App;
