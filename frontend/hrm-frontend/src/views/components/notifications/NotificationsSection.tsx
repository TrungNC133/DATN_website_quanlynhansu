import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  NotificationItem,
  NotificationModel,
  formatRelativeTime,
  getNotificationTypeLabel,
  resolveNotificationTarget,
} from '../../../models/notification.model';

interface NotificationsSectionProps {
  onNavigateTarget: (target: NonNullable<ReturnType<typeof resolveNotificationTarget>>) => void;
}

const PAGE_SIZE = 20;

export const NotificationsSection: React.FC<NotificationsSectionProps> = ({
  onNavigateTarget,
}) => {
  const [filterMode, setFilterMode] = useState<'all' | 'unread'>('all');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [total, setTotal] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const loadNotifications = useCallback(async (targetPage: number, mode: 'all' | 'unread') => {
    setLoading(true);
    setErrorMsg(null);
    setActionError(null);
    try {
      const res = await NotificationModel.getNotifications({
        unread_only: mode === 'unread',
        limit: PAGE_SIZE,
        offset: (targetPage - 1) * PAGE_SIZE,
      });
      setItems(res.data);
      setTotal(res.total);
      setUnreadCount(res.unread_count);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không tải được danh sách thông báo.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications(page, filterMode);
  }, [page, filterMode, loadNotifications]);

  const handleSwitchFilter = (mode: 'all' | 'unread') => {
    if (mode === filterMode) return;
    setFilterMode(mode);
    setPage(1);
  };

  const handleMarkOneRead = async (item: NotificationItem) => {
    if (item.is_read || busyId === item.id) return;
    setBusyId(item.id);
    setActionError(null);
    try {
      await NotificationModel.markAsRead(item.id);
      const nextUnread = Math.max(0, unreadCount - 1);
      setUnreadCount(nextUnread);
      NotificationModel.syncUnreadCount(nextUnread);
      if (filterMode === 'unread') {
        setItems((prev) => prev.filter((n) => n.id !== item.id));
        setTotal((prev) => Math.max(0, prev - 1));
      } else {
        setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)));
      }
    } catch (err: any) {
      setActionError(err?.message || 'Không thể đánh dấu thông báo đã đọc.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteOne = async (item: NotificationItem) => {
    if (busyId === item.id) return;
    setBusyId(item.id);
    setActionError(null);
    try {
      await NotificationModel.deleteNotification(item.id);
      const nextUnread = item.is_read ? unreadCount : Math.max(0, unreadCount - 1);
      setUnreadCount(nextUnread);
      NotificationModel.syncUnreadCount(nextUnread);
      setItems((prev) => prev.filter((n) => n.id !== item.id));
      setTotal((prev) => Math.max(0, prev - 1));
    } catch (err: any) {
      setActionError(err?.message || 'Không thể xóa thông báo.');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (markingAll || unreadCount <= 0) return;
    setMarkingAll(true);
    setActionError(null);
    try {
      await NotificationModel.markAllAsRead();
      setUnreadCount(0);
      if (filterMode === 'unread') {
        setItems([]);
        setTotal(0);
        setPage(1);
      } else {
        setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      }
    } catch (err: any) {
      setActionError(err?.message || 'Không thể đánh dấu tất cả đã đọc.');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleOpenItem = async (item: NotificationItem) => {
    if (!item.is_read) {
      await handleMarkOneRead(item);
    }
    const target = resolveNotificationTarget(item.link_page, undefined, undefined, item.type);
    if (target) {
      onNavigateTarget(target);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      {/* Tiêu đề & Nút thao tác */}
      <div
        className="notif-card rounded-2xl border p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        style={{
          backgroundColor: 'var(--bg-surface, #ffffff)',
          borderColor: 'var(--border-color, #e2e8f0)',
          color: 'var(--text-primary, #0f172a)',
        }}
      >
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--bg-surface-alt, #eff6ff)',
              color: 'var(--accent, #2563eb)',
            }}
          >
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold" style={{ color: 'var(--text-primary, #0f172a)' }}>
              Thông báo của tôi
            </h1>
            <p className="text-xs" style={{ color: 'var(--text-secondary, #475569)' }}>
              {unreadCount > 0
                ? `Bạn có ${unreadCount} thông báo chưa đọc`
                : 'Tất cả thông báo đều đã được đọc'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadNotifications(page, filterMode)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
              color: 'var(--text-primary, #0f172a)',
              borderColor: 'var(--border-color, #e2e8f0)',
            }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>

          <button
            type="button"
            onClick={handleMarkAllRead}
            disabled={markingAll || unreadCount <= 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white transition-opacity cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            style={{
              backgroundColor: 'var(--accent, #2563eb)',
            }}
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>Đánh dấu đã đọc tất cả</span>
          </button>
        </div>
      </div>

      {/* Bộ lọc Tất cả / Chưa đọc */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => handleSwitchFilter('all')}
          className="px-4 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer"
          style={
            filterMode === 'all'
              ? {
                  backgroundColor: 'var(--accent, #2563eb)',
                  color: '#ffffff',
                  borderColor: 'var(--accent, #2563eb)',
                }
              : {
                  backgroundColor: 'var(--bg-surface, #ffffff)',
                  color: 'var(--text-primary, #0f172a)',
                  borderColor: 'var(--border-color, #e2e8f0)',
                }
          }
        >
          Tất cả
        </button>

        <button
          type="button"
          onClick={() => handleSwitchFilter('unread')}
          className="px-4 py-2 rounded-xl text-xs font-bold border transition-all inline-flex items-center gap-1.5 cursor-pointer"
          style={
            filterMode === 'unread'
              ? {
                  backgroundColor: 'var(--accent, #2563eb)',
                  color: '#ffffff',
                  borderColor: 'var(--accent, #2563eb)',
                }
              : {
                  backgroundColor: 'var(--bg-surface, #ffffff)',
                  color: 'var(--text-primary, #0f172a)',
                  borderColor: 'var(--border-color, #e2e8f0)',
                }
          }
        >
          <span>Chưa đọc</span>
          {unreadCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500 text-white">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
      </div>

      {actionError && (
        <div
          className="rounded-xl border px-4 py-3 text-xs font-semibold flex items-center gap-2 text-rose-500"
          style={{
            backgroundColor: 'var(--bg-surface, #ffffff)',
            borderColor: 'rgba(244, 63, 94, 0.45)',
          }}
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Danh sách thông báo */}
      <div
        className="notif-card rounded-2xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface, #ffffff)',
          borderColor: 'var(--border-color, #e2e8f0)',
        }}
      >
        {loading ? (
          <div
            className="flex items-center justify-center gap-2 py-16 text-sm"
            style={{ color: 'var(--text-muted, #64748b)' }}
          >
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>Đang tải danh sách thông báo...</span>
          </div>
        ) : errorMsg ? (
          <div className="py-14 px-6 text-center space-y-3">
            <div className="inline-flex items-center gap-2 text-sm font-bold text-rose-500">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <div>
              <button
                type="button"
                onClick={() => void loadNotifications(page, filterMode)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer"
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
          <div className="py-16 px-6 text-center space-y-2">
            <Bell
              className="w-10 h-10 mx-auto opacity-35"
              style={{ color: 'var(--text-muted, #64748b)' }}
            />
            <p className="text-sm font-semibold" style={{ color: 'var(--text-secondary, #475569)' }}>
              {filterMode === 'unread' ? 'Không có thông báo chưa đọc nào' : 'Chưa có thông báo nào'}
            </p>
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
            {items.map((item) => {
              const target = resolveNotificationTarget(item.link_page);
              return (
                <div
                  key={item.id}
                  className={`notif-item px-5 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 transition-colors ${
                    item.is_read ? 'notif-item-read' : 'notif-item-unread'
                  }`}
                  style={{ borderColor: 'var(--border-color, #e2e8f0)' }}
                >
                  <button
                    type="button"
                    onClick={() => void handleOpenItem(item)}
                    className="flex-1 min-w-0 text-left flex items-start gap-3 cursor-pointer"
                  >
                    <span
                      className="mt-1.5 w-2.5 h-2.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: item.is_read ? 'transparent' : 'var(--accent, #2563eb)',
                      }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-sm ${item.is_read ? 'font-semibold' : 'font-extrabold'}`}
                          style={{ color: 'var(--text-primary, #0f172a)' }}
                        >
                          {item.title}
                        </span>
                        <span
                          className="px-2 py-0.5 rounded-md text-[10px] font-bold border"
                          style={{
                            backgroundColor: 'var(--bg-surface-alt, #f1f5f9)',
                            color: 'var(--text-secondary, #475569)',
                            borderColor: 'var(--border-color, #e2e8f0)',
                          }}
                        >
                          {getNotificationTypeLabel(item.type)}
                        </span>
                      </div>
                      <p
                        className="text-xs leading-relaxed whitespace-pre-line break-words"
                        style={{ color: 'var(--text-secondary, #475569)' }}
                      >
                        {item.body}
                      </p>
                      <div
                        className="flex items-center gap-3 text-[11px]"
                        style={{ color: 'var(--text-muted, #64748b)' }}
                      >
                        <span>{formatRelativeTime(item.created_at)}</span>
                        {target && (
                          <span className="font-semibold" style={{ color: 'var(--accent, #2563eb)' }}>
                            Bấm để xem chi tiết
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    {!item.is_read && (
                      <button
                        type="button"
                        onClick={() => void handleMarkOneRead(item)}
                        disabled={busyId === item.id}
                        title="Đánh dấu đã đọc"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50"
                        style={{
                          backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                          color: 'var(--accent, #2563eb)',
                          borderColor: 'var(--border-color, #e2e8f0)',
                        }}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Đã đọc</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleDeleteOne(item)}
                      disabled={busyId === item.id}
                      title="Xóa thông báo"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border text-rose-500 transition-colors cursor-pointer disabled:opacity-50"
                      style={{
                        backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                        borderColor: 'var(--border-color, #e2e8f0)',
                      }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Xóa</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Phân trang */}
        {!loading && !errorMsg && total > PAGE_SIZE && (
          <div
            className="px-5 py-3 border-t flex items-center justify-between text-xs"
            style={{
              backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
              borderColor: 'var(--border-color, #e2e8f0)',
              color: 'var(--text-secondary, #475569)',
            }}
          >
            <span>
              Trang <strong>{page}</strong> / {totalPages} ({total} thông báo)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: 'var(--bg-surface, #ffffff)',
                  color: 'var(--text-primary, #0f172a)',
                  borderColor: 'var(--border-color, #e2e8f0)',
                }}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Trước</span>
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: 'var(--bg-surface, #ffffff)',
                  color: 'var(--text-primary, #0f172a)',
                  borderColor: 'var(--border-color, #e2e8f0)',
                }}
              >
                <span>Sau</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
