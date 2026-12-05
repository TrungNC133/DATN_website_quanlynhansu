import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Globe,
  Loader2,
  Megaphone,
  RefreshCw,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import {
  AnnouncementMeta,
  AnnouncementModel,
  AnnouncementRecord,
} from '../../models/announcement.model';
import { AuthModel } from '../../models/auth.model';
import { resolveUserRole } from '../components/auth/ProtectedRoute';

interface AnnouncementsPageProps {
  onNavigate?: (tab: string) => void;
}

export const AnnouncementsPage: React.FC<AnnouncementsPageProps> = ({ onNavigate }) => {
  const userRole = resolveUserRole(AuthModel.getCurrentUser());
  const isAdmin = userRole === 'Admin';

  const [meta, setMeta] = useState<AnnouncementMeta | null>(null);
  const [history, setHistory] = useState<AnnouncementRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Form state
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [targetType, setTargetType] = useState<'all' | 'department'>(isAdmin ? 'all' : 'department');
  const [department, setDepartment] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Confirmation modal & delete state
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AnnouncementRecord | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [metaRes, listRes] = await Promise.all([
        AnnouncementModel.getMeta(),
        AnnouncementModel.listAnnouncements(),
      ]);
      setMeta(metaRes);
      setHistory(listRes.data);
      if (!metaRes.can_announce_all) {
        setTargetType('department');
      }
      if (metaRes.departments.length > 0) {
        setDepartment((prev) =>
          prev && metaRes.departments.some((d) => d.name === prev)
            ? prev
            : metaRes.departments[0].name
        );
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Không tải được dữ liệu thông báo chung.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const canAnnounceAll = meta ? meta.can_announce_all : isAdmin;

  const estimatedRecipients = useMemo(() => {
    if (!meta) return 0;
    if (targetType === 'all' && canAnnounceAll) {
      return meta.all_recipient_count;
    }
    const found = meta.departments.find((d) => d.name === department);
    return found ? found.recipient_count : 0;
  }, [meta, targetType, canAnnounceAll, department]);

  const handleRequestSend = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessMsg(null);

    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    if (cleanTitle.length < 3 || cleanTitle.length > 120) {
      setFormError('Tiêu đề phải có từ 3 đến 120 ký tự.');
      return;
    }
    if (cleanBody.length < 3 || cleanBody.length > 2000) {
      setFormError('Nội dung phải có từ 3 đến 2000 ký tự.');
      return;
    }
    if (targetType === 'department' && !department.trim()) {
      setFormError('Vui lòng chọn phòng ban nhận thông báo.');
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirmSend = async () => {
    if (sending) return;
    setSending(true);
    setFormError(null);
    try {
      const effectiveType: 'all' | 'department' = canAnnounceAll ? targetType : 'department';
      const res = await AnnouncementModel.createAnnouncement({
        title: title.trim(),
        body: body.trim(),
        target_type: effectiveType,
        target_value: effectiveType === 'department' ? department.trim() : null,
      });
      setConfirmOpen(false);
      setTitle('');
      setBody('');
      setSuccessMsg(`Đã gửi thông báo chung thành công tới ${res.recipient_count} người nhận.`);
      await loadAll();
    } catch (err: any) {
      setConfirmOpen(false);
      setFormError(err?.message || 'Gửi thông báo chung thất bại.');
    } finally {
      setSending(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deletingId !== null) return;
    setDeletingId(deleteTarget.id);
    setFormError(null);
    try {
      await AnnouncementModel.deleteAnnouncement(deleteTarget.id);
      setHistory((prev) => prev.filter((a) => a.id !== deleteTarget.id));
      setDeleteTarget(null);
      setSuccessMsg('Đã xóa thông báo chung và toàn bộ thông báo liên quan của người nhận.');
    } catch (err: any) {
      setFormError(err?.message || 'Không thể xóa thông báo chung.');
      setDeleteTarget(null);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col font-sans">
      <Header />
      <div className="flex flex-1">
        <Sidebar activeTab="announcements" onNavigate={onNavigate} />
        <main className="flex-1 p-6 max-w-6xl space-y-6">
          {/* Tiêu đề trang */}
          <div
            className="rounded-2xl border p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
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
                <Megaphone className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg font-extrabold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                  Gửi thông báo chung
                </h1>
                <p className="text-xs" style={{ color: 'var(--text-secondary, #475569)' }}>
                  {canAnnounceAll
                    ? 'Soạn và gửi thông báo tới toàn công ty hoặc một phòng ban cụ thể.'
                    : 'Soạn và gửi thông báo tới nhân sự thuộc một phòng ban cụ thể.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                color: 'var(--text-primary, #0f172a)',
                borderColor: 'var(--border-color, #e2e8f0)',
              }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Làm mới</span>
            </button>
          </div>

          {loadError && (
            <div
              className="rounded-xl border px-4 py-3 text-xs font-semibold flex items-center justify-between gap-3 text-rose-500"
              style={{
                backgroundColor: 'var(--bg-surface, #ffffff)',
                borderColor: 'rgba(244, 63, 94, 0.45)',
              }}
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{loadError}</span>
              </div>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="px-2.5 py-1 rounded-lg border text-xs font-bold cursor-pointer"
                style={{ borderColor: 'var(--border-color, #e2e8f0)' }}
              >
                Thử lại
              </button>
            </div>
          )}

          {formError && (
            <div
              className="rounded-xl border px-4 py-3 text-xs font-semibold flex items-center gap-2 text-rose-500"
              style={{
                backgroundColor: 'var(--bg-surface, #ffffff)',
                borderColor: 'rgba(244, 63, 94, 0.45)',
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {successMsg && (
            <div
              className="rounded-xl border px-4 py-3 text-xs font-semibold flex items-center gap-2 text-emerald-600"
              style={{
                backgroundColor: 'var(--bg-surface, #ffffff)',
                borderColor: 'rgba(16, 185, 129, 0.45)',
              }}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Form soạn thông báo */}
          <form
            onSubmit={handleRequestSend}
            className="rounded-2xl border p-5 space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface, #ffffff)',
              borderColor: 'var(--border-color, #e2e8f0)',
              color: 'var(--text-primary, #0f172a)',
            }}
          >
            <h2 className="text-sm font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
              Soạn thông báo mới
            </h2>

            {/* Đối tượng nhận */}
            <div className="space-y-2">
              <label className="block text-xs font-bold" style={{ color: 'var(--text-secondary, #475569)' }}>
                Đối tượng nhận thông báo
              </label>
              <div className="flex flex-wrap items-center gap-3">
                {canAnnounceAll && (
                  <button
                    type="button"
                    onClick={() => setTargetType('all')}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer"
                    style={
                      targetType === 'all'
                        ? {
                            backgroundColor: 'var(--accent, #2563eb)',
                            color: '#ffffff',
                            borderColor: 'var(--accent, #2563eb)',
                          }
                        : {
                            backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                            color: 'var(--text-primary, #0f172a)',
                            borderColor: 'var(--border-color, #e2e8f0)',
                          }
                    }
                  >
                    <Globe className="w-4 h-4" />
                    <span>
                      Toàn công ty {meta ? `(${meta.all_recipient_count} người)` : ''}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setTargetType('department')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer"
                  style={
                    targetType === 'department' || !canAnnounceAll
                      ? {
                          backgroundColor: 'var(--accent, #2563eb)',
                          color: '#ffffff',
                          borderColor: 'var(--accent, #2563eb)',
                        }
                      : {
                          backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                          color: 'var(--text-primary, #0f172a)',
                          borderColor: 'var(--border-color, #e2e8f0)',
                        }
                  }
                >
                  <Building2 className="w-4 h-4" />
                  <span>Theo phòng ban</span>
                </button>
              </div>

              {(targetType === 'department' || !canAnnounceAll) && (
                <div className="pt-1 max-w-md">
                  <select
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border text-xs font-medium focus:outline-none"
                    style={{
                      backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #ffffff))',
                      color: 'var(--text-primary, #0f172a)',
                      borderColor: 'var(--border-color, #cbd5e1)',
                    }}
                  >
                    {!meta || meta.departments.length === 0 ? (
                      <option value="">-- Chưa có phòng ban --</option>
                    ) : (
                      meta.departments.map((d) => (
                        <option key={d.name} value={d.name}>
                          {d.name} ({d.recipient_count} người nhận)
                        </option>
                      ))
                    )}
                  </select>
                </div>
              )}
            </div>

            {/* Tiêu đề */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold" style={{ color: 'var(--text-secondary, #475569)' }}>
                  Tiêu đề <span className="text-rose-500">*</span>
                </label>
                <span className="text-[11px]" style={{ color: 'var(--text-muted, #64748b)' }}>
                  {title.trim().length}/120
                </span>
              </div>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
                placeholder="Nhập tiêu đề thông báo (3–120 ký tự)..."
                className="w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none"
                style={{
                  backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #ffffff))',
                  color: 'var(--text-primary, #0f172a)',
                  borderColor: 'var(--border-color, #cbd5e1)',
                }}
              />
            </div>

            {/* Nội dung */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold" style={{ color: 'var(--text-secondary, #475569)' }}>
                  Nội dung thông báo (văn bản thuần) <span className="text-rose-500">*</span>
                </label>
                <span className="text-[11px]" style={{ color: 'var(--text-muted, #64748b)' }}>
                  {body.trim().length}/2000
                </span>
              </div>
              <textarea
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                maxLength={2000}
                placeholder="Nhập nội dung thông báo chi tiết (3–2000 ký tự)..."
                className="w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none resize-y"
                style={{
                  backgroundColor: 'var(--bg-input, var(--bg-surface-alt, #ffffff))',
                  color: 'var(--text-primary, #0f172a)',
                  borderColor: 'var(--border-color, #cbd5e1)',
                }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div
                className="inline-flex items-center gap-1.5 text-xs font-medium"
                style={{ color: 'var(--text-secondary, #475569)' }}
              >
                <Users className="w-4 h-4" />
                <span>
                  Dự kiến gửi tới <strong>{estimatedRecipients}</strong> người nhận (không tính người gửi)
                </span>
              </div>

              <button
                type="submit"
                disabled={sending || loading}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold text-white shadow-sm transition-opacity cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent, #2563eb)' }}
              >
                <Send className="w-4 h-4" />
                <span>Gửi thông báo</span>
              </button>
            </div>
          </form>

          {/* Lịch sử thông báo đã gửi */}
          <div
            className="rounded-2xl border overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-surface, #ffffff)',
              borderColor: 'var(--border-color, #e2e8f0)',
              color: 'var(--text-primary, #0f172a)',
            }}
          >
            <div
              className="px-5 py-3.5 border-b flex items-center justify-between"
              style={{
                backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                borderColor: 'var(--border-color, #e2e8f0)',
              }}
            >
              <h2 className="text-sm font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                Lịch sử thông báo đã gửi ({history.length})
              </h2>
              <span className="text-[11px]" style={{ color: 'var(--text-muted, #64748b)' }}>
                Giới hạn chống spam: tối đa {meta?.max_per_hour ?? 10} thông báo/giờ
              </span>
            </div>

            {loading ? (
              <div
                className="py-12 flex items-center justify-center gap-2 text-xs"
                style={{ color: 'var(--text-muted, #64748b)' }}
              >
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Đang tải lịch sử...</span>
              </div>
            ) : history.length === 0 ? (
              <div
                className="py-12 text-center text-xs"
                style={{ color: 'var(--text-muted, #64748b)' }}
              >
                Chưa có thông báo chung nào được gửi.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr
                      className="border-b"
                      style={{
                        backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                        borderColor: 'var(--border-color, #e2e8f0)',
                        color: 'var(--text-secondary, #475569)',
                      }}
                    >
                      <th className="px-4 py-3 font-bold">Thời gian</th>
                      <th className="px-4 py-3 font-bold">Tiêu đề & Nội dung</th>
                      <th className="px-4 py-3 font-bold">Đối tượng</th>
                      {isAdmin && <th className="px-4 py-3 font-bold">Người gửi</th>}
                      <th className="px-4 py-3 font-bold text-center">Người nhận</th>
                      <th className="px-4 py-3 font-bold text-center">Đã đọc</th>
                      <th className="px-4 py-3 font-bold text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
                    {history.map((item) => (
                      <tr key={item.id} className="notif-item" style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
                        <td
                          className="px-4 py-3 whitespace-nowrap align-top"
                          style={{ color: 'var(--text-muted, #64748b)' }}
                        >
                          {item.created_at}
                        </td>
                        <td className="px-4 py-3 max-w-md align-top">
                          <p className="font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                            {item.title}
                          </p>
                          <p
                            className="mt-0.5 line-clamp-2 whitespace-pre-line break-words"
                            style={{ color: 'var(--text-secondary, #475569)' }}
                          >
                            {item.body}
                          </p>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap align-top">
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-semibold"
                            style={{
                              backgroundColor: 'var(--bg-surface-alt, #f1f5f9)',
                              color: 'var(--text-primary, #0f172a)',
                              borderColor: 'var(--border-color, #e2e8f0)',
                            }}
                          >
                            {item.target_type === 'all'
                              ? 'Toàn công ty'
                              : `Phòng ${item.target_value || ''}`}
                          </span>
                        </td>
                        {isAdmin && (
                          <td
                            className="px-4 py-3 whitespace-nowrap align-top"
                            style={{ color: 'var(--text-secondary, #475569)' }}
                          >
                            {item.creator_name}
                          </td>
                        )}
                        <td className="px-4 py-3 text-center font-bold align-top">
                          {item.recipient_count}
                        </td>
                        <td className="px-4 py-3 text-center font-bold align-top">
                          {item.read_count} / {item.recipient_count}
                        </td>
                        <td className="px-4 py-3 text-right align-top">
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            disabled={deletingId === item.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-rose-500 font-semibold cursor-pointer disabled:opacity-50"
                            style={{
                              backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                              borderColor: 'var(--border-color, #e2e8f0)',
                            }}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Xóa</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Hộp xác nhận gửi thông báo */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div
            className="w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-surface, #ffffff)',
              borderColor: 'var(--border-color, #e2e8f0)',
              color: 'var(--text-primary, #0f172a)',
            }}
          >
            <div
              className="px-5 py-3.5 border-b flex items-center justify-between"
              style={{
                backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                borderColor: 'var(--border-color, #e2e8f0)',
              }}
            >
              <h3 className="text-sm font-extrabold">Xác nhận gửi thông báo</h3>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="p-1 rounded-lg cursor-pointer"
                style={{ color: 'var(--text-muted, #64748b)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p style={{ color: 'var(--text-secondary, #475569)' }}>
                Bạn sắp gửi thông báo tới{' '}
                <strong style={{ color: 'var(--text-primary, #0f172a)' }}>
                  {targetType === 'all' && canAnnounceAll ? 'Toàn công ty' : `Phòng ${department}`}
                </strong>{' '}
                (dự kiến{' '}
                <strong style={{ color: 'var(--accent, #2563eb)' }}>
                  {estimatedRecipients} người nhận
                </strong>
                ).
              </p>
              <div
                className="rounded-xl border p-3 space-y-1"
                style={{
                  backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                  borderColor: 'var(--border-color, #e2e8f0)',
                }}
              >
                <p className="font-bold" style={{ color: 'var(--text-primary, #0f172a)' }}>
                  {title.trim()}
                </p>
                <p
                  className="whitespace-pre-line break-words max-h-32 overflow-y-auto"
                  style={{ color: 'var(--text-secondary, #475569)' }}
                >
                  {body.trim()}
                </p>
              </div>
            </div>
            <div
              className="px-5 py-3 border-t flex items-center justify-end gap-2"
              style={{
                backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                borderColor: 'var(--border-color, #e2e8f0)',
              }}
            >
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                disabled={sending}
                className="px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface, #ffffff)',
                  color: 'var(--text-primary, #0f172a)',
                  borderColor: 'var(--border-color, #e2e8f0)',
                }}
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmSend()}
                disabled={sending}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent, #2563eb)' }}
              >
                {sending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Xác nhận gửi</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hộp xác nhận xóa thông báo chung */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div
            className="w-full max-w-sm rounded-2xl border shadow-2xl overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-surface, #ffffff)',
              borderColor: 'var(--border-color, #e2e8f0)',
              color: 'var(--text-primary, #0f172a)',
            }}
          >
            <div className="p-5 space-y-2 text-xs">
              <h3 className="text-sm font-extrabold">Xóa thông báo chung?</h3>
              <p style={{ color: 'var(--text-secondary, #475569)' }}>
                Thao tác này sẽ xóa thông báo <strong>{deleteTarget.title}</strong> và gỡ bỏ toàn bộ{' '}
                <strong>{deleteTarget.recipient_count}</strong> bản thông báo đã gửi tới người nhận.
              </p>
            </div>
            <div
              className="px-5 py-3 border-t flex items-center justify-end gap-2"
              style={{
                backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                borderColor: 'var(--border-color, #e2e8f0)',
              }}
            >
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deletingId !== null}
                className="px-3.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface, #ffffff)',
                  color: 'var(--text-primary, #0f172a)',
                  borderColor: 'var(--border-color, #e2e8f0)',
                }}
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                disabled={deletingId !== null}
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 cursor-pointer disabled:opacity-50"
              >
                Xóa vĩnh viễn
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
