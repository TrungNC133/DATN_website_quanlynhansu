import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  ClipboardList,
  Megaphone,
  Users,
  LineChart,
  UserCheck,
  Clock,
  DollarSign,
  Palmtree,
  Award,
  Building,
  BarChart2,
  Trophy,
  FileText,
  Settings,
  ShieldCheck,
  ChevronRight,
  Briefcase,
  Calendar,
  Timer,
  ChevronsDownUp,
  ChevronsUpDown,
} from 'lucide-react';
import { AuthModel } from '../../models/auth.model';
import { AccountModel } from '../../models/account.model';
import { SettingsModel, getCompanyInitials, usePublicSettings } from '../../models/settings.model';
import { formatBadgeCount, useUnreadNotificationsCount } from '../../models/notification.model';
import { resolveUserRole } from './auth/ProtectedRoute';

interface SidebarProps {
  activeTab?: string;
  onNavigate?: (tab: string) => void;
}

interface NavItemConfig {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
}

interface NavGroupConfig {
  id: string;
  label: string;
  accentClass?: string;
  items: NavItemConfig[];
}

// Giữ vị trí cuộn của Sidebar xuyên suốt các lần chuyển trang (khi App mount lại từng page)
let savedSidebarScrollTop = 0;

function getStorageKey(userId: number | string | undefined): string {
  return `hrm_sidebar_groups_v1_${userId ?? 'anon'}`;
}

function loadSavedGroups(storageKey: string): Record<string, boolean> | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, boolean>;
    }
  } catch {
    return null;
  }
  return null;
}

function saveGroups(storageKey: string, state: Record<string, boolean>): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // Bỏ qua nếu trình duyệt chặn storage
  }
}

export const Sidebar: React.FC<SidebarProps> = ({ activeTab = 'departments', onNavigate }) => {
  const currentUser = AuthModel.getCurrentUser();
  const userRole = resolveUserRole(currentUser);
  const isAdmin = userRole === 'Admin';
  const isAdminOrHr = userRole === 'Admin' || userRole === 'HR';
  const storageKey = getStorageKey(currentUser?.id ?? currentUser?.username);

  const publicSettings = usePublicSettings();
  const logoSrc = SettingsModel.resolveLogoSrc(publicSettings.logo_url);
  const companyInitials = getCompanyInitials(publicSettings.company_name, publicSettings.company_short_name);

  const [hasEmployeeProfile, setHasEmployeeProfile] = useState<boolean>(
    () => AccountModel.getCachedHasEmployeeProfile() === true
  );
  const { unreadCount } = useUnreadNotificationsCount();
  const notifBadge = formatBadgeCount(unreadCount);

  const navRef = useRef<HTMLDivElement | null>(null);
  const activeItemRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isAdminOrHr) {
      setHasEmployeeProfile(false);
      return;
    }
    let mounted = true;
    AccountModel.fetchHasEmployeeProfile().then((hasEmp) => {
      if (mounted) setHasEmployeeProfile(hasEmp);
    });
    return () => {
      mounted = false;
    };
  }, [isAdminOrHr]);

  const groups: NavGroupConfig[] = useMemo(() => {
    const list: NavGroupConfig[] = [];

    if (isAdminOrHr && hasEmployeeProfile) {
      list.push({
        id: 'personal',
        label: 'CỔNG CÁ NHÂN',
        accentClass: 'text-emerald-300',
        items: [
          { id: 'my-attendance', label: 'Chấm công của tôi', icon: Clock },
          { id: 'my-leaves', label: 'Nghỉ phép của tôi', icon: Palmtree },
          { id: 'my-overtime', label: 'Tăng ca của tôi', icon: Timer },
          { id: 'my-payslips', label: 'Phiếu lương của tôi', icon: DollarSign },
          { id: 'my-rewards', label: 'Khen thưởng & Kỷ luật của tôi', icon: Trophy },
          { id: 'my-performance', label: 'Đánh giá của tôi', icon: Award },
          { id: 'notifications', label: 'Thông báo', icon: Bell, badge: notifBadge || undefined },
        ],
      });
    }

    list.push(
      {
        id: 'hr',
        label: 'NHÂN SỰ',
        items: [
          { id: 'employees', label: 'Danh sách nhân sự', icon: Users },
          { id: 'contracts', label: 'Quản lý hợp đồng', icon: FileText },
          { id: 'departments', label: 'Bộ phận phòng ban', icon: Building },
          { id: 'analytics', label: 'Phân tích nhân sự', icon: LineChart },
        ],
      },
      {
        id: 'recruitment',
        label: 'TUYỂN DỤNG',
        items: [
          { id: 'recruitment', label: 'Tuyển chọn & Sàng lọc', icon: UserCheck },
          { id: 'jobs', label: 'Tin tuyển dụng', icon: Briefcase },
          { id: 'calendar', label: 'Lịch tuyển dụng', icon: Calendar },
        ],
      },
      {
        id: 'time',
        label: 'CHẤM CÔNG & NGHỈ PHÉP',
        items: [
          { id: 'attendances', label: 'Chấm công', icon: Clock },
          { id: 'attendance-report', label: 'Thống kê & báo cáo chấm công', icon: BarChart2 },
          { id: 'leaves', label: 'Nghỉ phép', icon: Palmtree },
          { id: 'overtime', label: 'Duyệt tăng ca', icon: Timer },
        ],
      },
      {
        id: 'compensation',
        label: 'LƯƠNG & ĐÃI NGỘ',
        items: [
          { id: 'payroll', label: 'Tính lương', icon: DollarSign },
          { id: 'rewards', label: 'Khen thưởng & Kỷ luật', icon: Trophy },
        ],
      },
      {
        id: 'performance',
        label: 'HIỆU SUẤT',
        items: [
          { id: 'performance', label: 'Đánh giá hiệu suất', icon: Award },
          ...(isAdminOrHr
            ? [{ id: 'all-tasks', label: 'Công việc toàn công ty', icon: ClipboardList }]
            : []),
        ],
      }
    );

    const commItems: NavItemConfig[] = [];
    if (isAdminOrHr) {
      commItems.push({ id: 'announcements', label: 'Gửi thông báo', icon: Megaphone });
    }
    // Với sysadmin (chưa có hồ sơ NV -> không có nhóm CỔNG CÁ NHÂN), đặt Thông báo vào nhóm GIAO TIẾP
    if (!hasEmployeeProfile) {
      commItems.push({
        id: 'notifications',
        label: 'Thông báo',
        icon: Bell,
        badge: notifBadge || undefined,
      });
    }
    if (commItems.length > 0) {
      list.push({
        id: 'communication',
        label: 'GIAO TIẾP',
        items: commItems,
      });
    }

    if (isAdmin) {
      list.push({
        id: 'system',
        label: 'HỆ THỐNG',
        items: [
          { id: 'users', label: 'Tài khoản & Phân quyền', icon: ShieldCheck },
          { id: 'settings', label: 'Cài đặt chung', icon: Settings },
        ],
      });
    }

    return list.filter((g) => g.items.length > 0);
  }, [isAdmin, isAdminOrHr, hasEmployeeProfile, notifBadge]);

  const activeGroupId = useMemo(() => {
    const found = groups.find((g) => g.items.some((item) => item.id === activeTab));
    return found?.id ?? null;
  }, [groups, activeTab]);

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const saved = loadSavedGroups(storageKey);
    const initial: Record<string, boolean> = {};
    for (const g of groups) {
      initial[g.id] = saved && typeof saved[g.id] === 'boolean' ? saved[g.id] : true;
    }
    if (activeGroupId) {
      initial[activeGroupId] = true;
    }
    return initial;
  });

  // Tự mở nhóm chứa trang đang xem khi chuyển qua hash / chuông thông báo / tải lại
  useEffect(() => {
    if (!activeGroupId) return;
    setOpenGroups((prev) => {
      if (prev[activeGroupId]) return prev;
      const next = { ...prev, [activeGroupId]: true };
      saveGroups(storageKey, next);
      return next;
    });
  }, [activeGroupId, storageKey]);

  // A1: Khôi phục scrollTop trước khi trình duyệt vẽ lại; chỉ scrollIntoView nếu mục active ngoài vùng nhìn thấy
  useLayoutEffect(() => {
    const navEl = navRef.current;
    if (!navEl) return;
    navEl.scrollTop = savedSidebarScrollTop;

    const itemEl = activeItemRef.current;
    if (itemEl) {
      const navRect = navEl.getBoundingClientRect();
      const itemRect = itemEl.getBoundingClientRect();
      const isOutOfView = itemRect.top < navRect.top || itemRect.bottom > navRect.bottom;
      if (isOutOfView) {
        itemEl.scrollIntoView({ block: 'nearest' });
        savedSidebarScrollTop = navEl.scrollTop;
      }
    }
  }, [activeTab]);

  const handleNavScroll = () => {
    if (navRef.current) {
      savedSidebarScrollTop = navRef.current.scrollTop;
    }
  };

  const toggleGroup = (groupId: string) => {
    setOpenGroups((prev) => {
      const next = { ...prev, [groupId]: !(prev[groupId] ?? true) };
      saveGroups(storageKey, next);
      return next;
    });
  };

  const allExpanded = groups.length > 0 && groups.every((g) => openGroups[g.id] ?? true);

  const handleToggleAll = () => {
    const targetOpen = !allExpanded;
    const next: Record<string, boolean> = {};
    for (const g of groups) {
      next[g.id] = targetOpen;
    }
    if (!targetOpen && activeGroupId) {
      // Giữ mở nhóm đang chứa trang hiện tại khi thu gọn tất cả? Không — cho phép thu gọn hết theo yêu cầu người dùng
      // nhưng nhóm active vẫn hiện dấu chấm nhận biết "đang ở trong"
    }
    setOpenGroups(next);
    saveGroups(storageKey, next);
  };

  const handleSelectItem = (tabId: string) => {
    if (navRef.current) {
      savedSidebarScrollTop = navRef.current.scrollTop;
    }
    onNavigate?.(tabId);
  };

  return (
    <aside
      aria-label="Điều hướng chính"
      className="w-60 bg-gradient-to-b from-[#111e38] to-[#1c2e56] text-slate-300 flex flex-col h-[calc(100vh-3rem)] sticky top-12 select-none border-r border-[#1a2d52] shrink-0"
    >
      {/* Sidebar Top Title */}
      <div className="h-12 flex items-center justify-between px-3.5 gap-2 border-b border-[#22355c]">
        <div className="flex items-center space-x-2.5 min-w-0">
          {logoSrc ? (
            <img
              src={logoSrc}
              alt={publicSettings.company_name}
              className="w-6 h-6 rounded object-contain bg-white/95 p-0.5 shrink-0"
            />
          ) : (
            <div className="w-6 h-6 rounded-md bg-white text-[#111e38] flex items-center justify-center font-extrabold text-[10px] shrink-0">
              {companyInitials}
            </div>
          )}
          <span
            className="font-semibold text-white text-sm tracking-wide truncate"
            title={publicSettings.company_name}
          >
            {publicSettings.company_name}
          </span>
        </div>

        <button
          type="button"
          onClick={handleToggleAll}
          title={allExpanded ? 'Thu gọn tất cả nhóm' : 'Mở tất cả nhóm'}
          aria-label={allExpanded ? 'Thu gọn tất cả nhóm' : 'Mở tất cả nhóm'}
          className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#20345d] transition-colors motion-reduce:transition-none cursor-pointer shrink-0"
        >
          {allExpanded ? (
            <ChevronsDownUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronsUpDown className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {/* Nav List */}
      <nav
        ref={navRef}
        onScroll={handleNavScroll}
        className="flex-1 overflow-y-auto px-2 py-2.5 space-y-1.5 text-xs font-medium custom-scrollbar"
      >
        {groups.map((group) => {
          const isOpen = openGroups[group.id] ?? true;
          const hasActive = group.id === activeGroupId;
          const panelId = `sidebar-group-${group.id}`;

          return (
            <div key={group.id} className="pb-1 border-b border-[#22355c]/70 last:border-b-0">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => toggleGroup(group.id)}
                className={`w-full flex items-center justify-between px-2 py-1.5 rounded-md font-bold uppercase text-[11px] tracking-wider cursor-pointer transition-colors motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  hasActive
                    ? 'bg-[#20345d]/80 text-white'
                    : `${group.accentClass || 'text-slate-400'} hover:bg-[#20345d]/50 hover:text-white`
                }`}
              >
                <span className="flex items-center gap-1.5 truncate">
                  {hasActive && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate">{group.label}</span>
                </span>
                <ChevronRight
                  className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 motion-reduce:transition-none ${
                    isOpen ? 'rotate-90' : ''
                  }`}
                />
              </button>

              <div
                id={panelId}
                className={`grid transition-[grid-template-rows,opacity] duration-150 ease-out motion-reduce:transition-none ${
                  isOpen ? 'grid-rows-[1fr] opacity-100 mt-1' : 'grid-rows-[0fr] opacity-0'
                }`}
              >
                <div className="overflow-hidden">
                  <div className="pl-2.5 ml-1.5 border-l border-[#2a406c]/70 space-y-0.5 py-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          ref={isActive ? activeItemRef : undefined}
                          type="button"
                          aria-current={isActive ? 'page' : undefined}
                          tabIndex={isOpen ? 0 : -1}
                          onClick={() => handleSelectItem(item.id)}
                          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md font-semibold cursor-pointer text-left transition-all motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                            isActive
                              ? 'bg-white text-[#1a365d] shadow-sm'
                              : 'text-slate-300 hover:bg-[#20345d] hover:text-white'
                          }`}
                        >
                          <span className="flex items-center space-x-2.5 min-w-0">
                            <Icon
                              className={`w-4 h-4 shrink-0 ${
                                isActive ? 'text-[#1a365d]' : 'text-slate-400'
                              }`}
                            />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {item.badge && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500 text-white leading-none shrink-0">
                              {item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="p-3 text-[10px] text-slate-500 border-t border-[#1a2d52] truncate">
        © {new Date().getFullYear()} {publicSettings.company_name}
      </div>
    </aside>
  );
};
