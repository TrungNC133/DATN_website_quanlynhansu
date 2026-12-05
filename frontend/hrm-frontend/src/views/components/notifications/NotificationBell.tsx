import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Bell, CheckCheck, Loader2, RefreshCw } from 'lucide-react';
import {
  NotificationItem,
  NotificationModel,
  formatBadgeCount,
  formatRelativeTime,
  resolveNotificationTarget,
  useUnreadNotificationsCount,
} from '../../../models/notification.model';

interface NotificationBellProps {
  /** Callback khi người dùng bấm thông báo có link_page hợp lệ cho vai trò hiện tại */
  onNavigateTarget: (target: NonNullable<ReturnType<typeof resolveNotificationTarget>>) => void;
  /** Callback khi bấm "Xem tất cả" */
  onViewAll: () => void;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  onNavigateTarget,
  onViewAll,
}) => {
  const { unreadCount } = useUnreadNotificationsCount();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const loadLatest = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await NotificationModel.getNotifications({ limit: 10, offset: 0 });
      setItems(res.data);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không tải được thông báo. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      void loadLatest();
    }
  };

  const handleMarkAllRead = async () => {
    if (markingAll || unreadCount <= 0) return;
    setMarkingAll(true);
    setErrorMsg(null);
    try {
      await NotificationModel.markAllAsRead();
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể đánh dấu tất cả đã đọc.');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleItemClick = async (item: NotificationItem) => {
    if (!item.is_read) {
      try {
        await NotificationModel.markAsRead(item.id);
        setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)));
        NotificationModel.syncUnreadCount(Math.max(0, unreadCount - 1));
      } catch (err: any) {
        setErrorMsg(err?.message || 'Không thể đánh dấu thông báo đã đọc.');
        return;
      }
    }

    setOpen(false);
    const target = resolveNotificationTarget(item.link_page, undefined, undefined, item.type);
    if (target) {
      onNavigateTarget(target);
    }
  };

  const badgeText = formatBadgeCount(unreadCount);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        title={unreadCount > 0 ? `Thông báo (${unreadCount} chưa đọc)` : 'Thông báo'}
        aria-label="Thông báo"
        aria-expanded={open}
        aria-haspopup="true"
        className="relative p-1.5 rounded-lg text-slate-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
      >
        <Bell className="w-4 h-4" />
        {badgeText && (
          <span
            className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold leading-[18px] text-center shadow ring-2 ring-[#132968]"
          >
            {badgeText}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Danh sách thông báo"
          className="notif-dropdown absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border shadow-2xl z-50 overflow-hidden"
          style={{
            backgroundColor: 'var(--bg-surface, #ffffff)',
            color: 'var(--text-primary, #0f172a)',
            borderColor: 'var(--border-color, #e2e8f0)',
          }}
        >
          {/* Header dropdown */}
          <div
            className="flex items-center justify-between px-4 py-3 border-b"
            style={{
              backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
              borderColor: 'var(--border-color, #e2e8f0)',
            }}
          >
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                Thông báo
              </span>
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500 text-white">
                  {badgeText}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleMarkAllRead}
              disabled={markingAll || unreadCount <= 0}
              className="inline-flex items-center gap-1 text-xs font-semibold transition-opacity disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              style={{ color: 'var(--accent, #2563eb)' }}
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Đánh dấu đã đọc tất cả</span>
            </button>
          </div>

          {/* Nội dung danh sách 10 thông báo mới nhất */}
          <div className="max-h-96 overflow-y-auto divide-y" style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
            {loading ? (
              <div
                className="flex items-center justify-center gap-2 py-10 text-xs"
                style={{ color: 'var(--text-muted, #64748b)' }}
              >
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Đang tải thông báo...</span>
              </div>
            ) : errorMsg ? (
              <div className="p-4 text-center space-y-2.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-500">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => void loadLatest()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                      color: 'var(--text-primary, #0f172a)',
                      borderColor: 'var(--border-color, #e2e8f0)',
                    }}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Thử lại</span>
                  </button>
                </div>
              </div>
            ) : items.length === 0 ? (
              <div
                className="py-10 px-4 text-center text-xs"
                style={{ color: 'var(--text-muted, #64748b)' }}
              >
                Chưa có thông báo nào
              </div>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleItemClick(item)}
                  className={`notif-item w-full text-left px-4 py-3 flex items-start gap-2.5 transition-colors cursor-pointer ${
                    item.is_read ? 'notif-item-read' : 'notif-item-unread'
                  }`}
                  style={{
                    borderColor: 'var(--border-color, #e2e8f0)',
                  }}
                >
                  <span
                    className="mt-1.5 w-2 h-2 rounded-full shrink-0"
                    style={{
                      backgroundColor: item.is_read ? 'transparent' : 'var(--accent, #2563eb)',
                    }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <p
                        className={`text-xs leading-snug ${item.is_read ? 'font-semibold' : 'font-bold'}`}
                        style={{ color: 'var(--text-primary, #0f172a)' }}
                      >
                        {item.title}
                      </p>
                      <span
                        className="text-[10px] whitespace-nowrap shrink-0"
                        style={{ color: 'var(--text-muted, #64748b)' }}
                      >
                        {formatRelativeTime(item.created_at)}
                      </span>
                    </div>
                    <p
                      className="text-xs leading-relaxed line-clamp-2"
                      style={{ color: 'var(--text-secondary, #475569)' }}
                    >
                      {item.body}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>

          {/* Footer dropdown */}
          <div
            className="px-4 py-2.5 border-t text-center"
            style={{
              backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
              borderColor: 'var(--border-color, #e2e8f0)',
            }}
          >
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onViewAll();
              }}
              className="text-xs font-bold hover:underline cursor-pointer"
              style={{ color: 'var(--accent, #2563eb)' }}
            >
              Xem tất cả thông báo
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
