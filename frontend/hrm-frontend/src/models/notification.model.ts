import { useEffect, useState } from 'react';
import { apiClient } from '../services/apiClient';
import { AuthModel } from './auth.model';
import { AccountModel } from './account.model';
import { resolveUserRole } from '../views/components/auth/ProtectedRoute';

export interface NotificationItem {
  id: number;
  user_id: number;
  type: string;
  title: string;
  body: string;
  link_page: string | null;
  related_type: string | null;
  related_id: number | null;
  announcement_id: number | null;
  is_read: boolean;
  created_at: string;
  read_at: string | null;
}

export interface NotificationListResponse {
  data: NotificationItem[];
  total: number;
  unread_count: number;
}

export type EmployeePortalTab =
  | 'timekeeping'
  | 'leaves'
  | 'overtime'
  | 'rewards'
  | 'payslips'
  | 'my-tasks'
  | 'my-performance'
  | 'department-overview'
  | 'department-members'
  | 'department-attendance'
  | 'department-tasks'
  | 'department-evaluations'
  | 'notifications'
  | 'account';

export type ResolvedNotificationTarget =
  | { kind: 'employee-tab'; tab: EmployeePortalTab }
  | { kind: 'admin-tab'; tab: string; subTab?: string }
  | null;

const PERSONAL_PORTAL_PAGES = new Set([
  'my-attendance',
  'my-leaves',
  'my-overtime',
  'my-payslips',
  'my-rewards',
  'my-performance',
]);

const ADMIN_ONLY_PAGES = new Set(['users', 'settings']);

const VALID_ADMIN_PAGES = new Set([
  'recruitment',
  'jobs',
  'employees',
  'analytics',
  'departments',
  'calendar',
  'contracts',
  'users',
  'settings',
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
  'my-attendance',
  'my-leaves',
  'my-overtime',
  'my-payslips',
  'my-rewards',
  'my-performance',
]);

const EMPLOYEE_LINK_MAP: Record<string, EmployeePortalTab> = {
  'my-attendance': 'timekeeping',
  'my-leaves': 'leaves',
  'my-overtime': 'overtime',
  'my-rewards': 'rewards',
  'my-payslips': 'payslips',
  'my-tasks': 'my-tasks',
  'my-performance': 'my-performance',
  'department-overview': 'department-overview',
  'department-members': 'department-members',
  'department-attendance': 'department-attendance',
  'department-tasks': 'department-tasks',
  'department-evaluations': 'department-evaluations',
  account: 'account',
  notifications: 'notifications',
};

function extractApiError(err: any, fallback: string): Error {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) {
    return new Error(detail.trim());
  }
  if (Array.isArray(detail) && detail[0]?.msg) {
    return new Error(String(detail[0].msg));
  }
  if (err?.code === 'ECONNABORTED') {
    return new Error('Hết thời gian chờ phản hồi từ máy chủ.');
  }
  if (!err?.response) {
    return new Error('Không thể kết nối máy chủ để tải thông báo.');
  }
  return new Error(fallback);
}

/**
 * Ánh xạ link_page từ backend sang tab/route hợp lệ theo vai trò hiện tại.
 * Trả về null nếu vai trò không có trang đó hoặc link_page rỗng -> chỉ đánh dấu đã đọc.
 */
export function resolveNotificationTarget(
  linkPage: string | null | undefined,
  user = AuthModel.getCurrentUser(),
  hasEmployeeProfile: boolean | null = AccountModel.getCachedHasEmployeeProfile(),
  notifType?: string | null
): ResolvedNotificationTarget {
  const clean = (linkPage || '').trim();
  if (!clean) return null;

  const role = resolveUserRole(user);
  if (role === 'Employee') {
    const mapped = EMPLOYEE_LINK_MAP[clean];
    return mapped ? { kind: 'employee-tab', tab: mapped } : null;
  }

  if (!VALID_ADMIN_PAGES.has(clean)) return null;
  if (role === 'HR' && ADMIN_ONLY_PAGES.has(clean)) return null;
  if (PERSONAL_PORTAL_PAGES.has(clean) && hasEmployeeProfile === false) return null;
  if (clean === 'performance' && notifType === 'performance_assign') {
    return { kind: 'admin-tab', tab: 'performance', subTab: 'assigned' };
  }
  return { kind: 'admin-tab', tab: clean };
}

/**
 * Định dạng thời gian tương đối tiếng Việt ("Vừa xong", "5 phút trước", "2 giờ trước"...).
 */
export function formatRelativeTime(dateInput?: string | null): string {
  if (!dateInput) return '';
  const normalized = dateInput.includes('T') ? dateInput : dateInput.replace(' ', 'T');
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    return String(dateInput).slice(0, 16);
  }

  const diffSec = Math.floor((Date.now() - parsed.getTime()) / 1000);
  if (diffSec < 45) return 'Vừa xong';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} giờ trước`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay} ngày trước`;

  const dd = String(parsed.getDate()).padStart(2, '0');
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const yyyy = parsed.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function formatBadgeCount(count: number): string {
  if (count <= 0) return '';
  return count > 99 ? '99+' : String(count);
}

export function getNotificationTypeLabel(type: string): string {
  switch (type) {
    case 'leave_request':
      return 'Đơn nghỉ phép';
    case 'leave_decision':
      return 'Kết quả nghỉ phép';
    case 'overtime_request':
      return 'Đơn tăng ca';
    case 'overtime_decision':
      return 'Kết quả tăng ca';
    case 'reward_request':
      return 'Đề xuất KT/KL';
    case 'reward_decision':
      return 'Khen thưởng & Kỷ luật';
    case 'payroll_finalized':
      return 'Phiếu lương';
    case 'announcement':
      return 'Thông báo công ty';
    case 'system':
      return 'Hệ thống';
    case 'task_assigned':
      return 'Giao việc mới';
    case 'task_update':
      return 'Cập nhật công việc';
    case 'performance_assign':
      return 'Phân công đánh giá';
    case 'performance_result':
      return 'Kết quả đánh giá';
    default:
      return 'Thông báo';
  }
}

// ============================================================================
// SINGLETON POLLING MANAGER (một bộ hẹn giờ duy nhất toàn ứng dụng — 45 giây)
// ============================================================================

const POLL_INTERVAL_MS = 45_000;

let _unreadCount = 0;
let _unreadFetchError = false;
let _intervalId: ReturnType<typeof setInterval> | null = null;
let _listenersBound = false;
let _inflightUnread: Promise<void> | null = null;
const _subscribers = new Set<() => void>();

function _emitChange(): void {
  _subscribers.forEach((cb) => {
    try {
      cb();
    } catch {}
  });
}

function _setUnreadSnapshot(count: number, hasError = false): void {
  const safe = Math.max(0, Number.isFinite(count) ? Math.floor(count) : 0);
  const changed = safe !== _unreadCount || hasError !== _unreadFetchError;
  _unreadCount = safe;
  _unreadFetchError = hasError;
  if (changed) {
    _emitChange();
  }
}

async function _fetchUnreadNow(): Promise<void> {
  if (!AuthModel.isAuthenticated()) {
    _stopTimerOnly();
    _setUnreadSnapshot(0, false);
    return;
  }
  if (_inflightUnread) return _inflightUnread;

  _inflightUnread = apiClient
    .get<{ success: boolean; unread_count: number }>('/notifications/unread-count')
    .then((res) => {
      const cnt = Number(res.data?.unread_count ?? 0);
      _setUnreadSnapshot(cnt, false);
    })
    .catch(() => {
      _setUnreadSnapshot(_unreadCount, true);
    })
    .finally(() => {
      _inflightUnread = null;
    });

  return _inflightUnread;
}

function _stopTimerOnly(): void {
  if (_intervalId !== null) {
    clearInterval(_intervalId);
    _intervalId = null;
  }
}

function _startTimerIfAuthenticated(): void {
  if (!AuthModel.isAuthenticated()) {
    _stopTimerOnly();
    _setUnreadSnapshot(0, false);
    return;
  }
  if (_intervalId === null) {
    _intervalId = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (!AuthModel.isAuthenticated()) {
        _stopTimerOnly();
        _setUnreadSnapshot(0, false);
        return;
      }
      void _fetchUnreadNow();
    }, POLL_INTERVAL_MS);
  }
}

function _handleVisibilityChange(): void {
  if (typeof document === 'undefined') return;
  if (!document.hidden && AuthModel.isAuthenticated()) {
    _startTimerIfAuthenticated();
    void _fetchUnreadNow();
  }
}

function _handleAuthChange(): void {
  if (!AuthModel.isAuthenticated()) {
    _stopTimerOnly();
    _setUnreadSnapshot(0, false);
  } else {
    _startTimerIfAuthenticated();
    if (typeof document === 'undefined' || !document.hidden) {
      void _fetchUnreadNow();
    }
  }
}

function _ensureGlobalPollingBound(): void {
  if (typeof window === 'undefined' || _listenersBound) return;
  _listenersBound = true;
  document.addEventListener('visibilitychange', _handleVisibilityChange);
  window.addEventListener('hrm-auth-change', _handleAuthChange);
  window.addEventListener('storage', _handleAuthChange);
}

export const NotificationModel = {
  /** Bắt đầu (hoặc đảm bảo) bộ polling duy nhất khi đã đăng nhập */
  startGlobalPolling(): void {
    _ensureGlobalPollingBound();
    if (!AuthModel.isAuthenticated()) {
      _stopTimerOnly();
      _setUnreadSnapshot(0, false);
      return;
    }
    const wasRunning = _intervalId !== null;
    _startTimerIfAuthenticated();
    if (!wasRunning && (typeof document === 'undefined' || !document.hidden)) {
      void _fetchUnreadNow();
    }
  },

  /** Dừng polling (khi đăng xuất) */
  stopGlobalPolling(): void {
    _stopTimerOnly();
    _setUnreadSnapshot(0, false);
  },

  /** Gọi ngay /api/notifications/unread-count */
  refreshUnreadCount(): Promise<void> {
    return _fetchUnreadNow();
  },

  /** Đồng bộ số chưa đọc cục bộ sau thao tác đọc/xóa */
  syncUnreadCount(count: number): void {
    _setUnreadSnapshot(count, false);
  },

  getUnreadSnapshot(): { unreadCount: number; hasError: boolean } {
    return { unreadCount: _unreadCount, hasError: _unreadFetchError };
  },

  subscribe(listener: () => void): () => void {
    _subscribers.add(listener);
    return () => {
      _subscribers.delete(listener);
    };
  },

  async getNotifications(params?: {
    unread_only?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<NotificationListResponse> {
    try {
      const res = await apiClient.get<{
        success: boolean;
        data: NotificationItem[];
        total: number;
        unread_count: number;
      }>('/notifications', {
        params: {
          unread_only: params?.unread_only ? true : undefined,
          limit: params?.limit ?? 20,
          offset: params?.offset ?? 0,
        },
      });
      const payload = res.data;
      if (!payload || !Array.isArray(payload.data)) {
        throw new Error('Phản hồi danh sách thông báo không hợp lệ.');
      }
      const unread = Number(payload.unread_count ?? 0);
      _setUnreadSnapshot(unread, false);
      return {
        data: payload.data,
        total: Number(payload.total ?? payload.data.length),
        unread_count: unread,
      };
    } catch (err: any) {
      if (err instanceof Error && !err.hasOwnProperty('response') && !err.hasOwnProperty('isAxiosError')) {
        throw err;
      }
      throw extractApiError(err, 'Không thể tải danh sách thông báo.');
    }
  },

  async getUnreadCount(): Promise<number> {
    try {
      const res = await apiClient.get<{ success: boolean; unread_count: number }>(
        '/notifications/unread-count'
      );
      const cnt = Number(res.data?.unread_count ?? 0);
      _setUnreadSnapshot(cnt, false);
      return cnt;
    } catch (err) {
      throw extractApiError(err, 'Không thể tải số thông báo chưa đọc.');
    }
  },

  async markAsRead(notificationId: number): Promise<void> {
    try {
      await apiClient.post(`/notifications/${notificationId}/read`);
    } catch (err) {
      throw extractApiError(err, 'Không thể đánh dấu thông báo đã đọc.');
    }
  },

  async markAllAsRead(): Promise<number> {
    try {
      const res = await apiClient.post<{ success: boolean; updated: number }>(
        '/notifications/read-all'
      );
      _setUnreadSnapshot(0, false);
      return Number(res.data?.updated ?? 0);
    } catch (err) {
      throw extractApiError(err, 'Không thể đánh dấu tất cả thông báo đã đọc.');
    }
  },

  async deleteNotification(notificationId: number): Promise<void> {
    try {
      await apiClient.delete(`/notifications/${notificationId}`);
    } catch (err) {
      throw extractApiError(err, 'Không thể xóa thông báo.');
    }
  },
};

export function useUnreadNotificationsCount(): { unreadCount: number; hasError: boolean } {
  const [snap, setSnap] = useState(() => NotificationModel.getUnreadSnapshot());

  useEffect(() => {
    NotificationModel.startGlobalPolling();
    setSnap(NotificationModel.getUnreadSnapshot());
    return NotificationModel.subscribe(() => {
      setSnap(NotificationModel.getUnreadSnapshot());
    });
  }, []);

  return snap;
}
