import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  Clock,
  Loader2,
  Mail,
  Palmtree,
  Phone,
  RefreshCw,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import {
  DepartmentAttendanceRow,
  DepartmentMember,
  DepartmentOverview,
  DepartmentTaskModel,
} from '../../../models/departmentTask.model';
import { resolveAssetUrl } from '../../../constants';

export const DepartmentOverviewSection: React.FC = () => {
  const [data, setData] = useState<DepartmentOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await DepartmentTaskModel.getDepartmentOverview();
      setData(res);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không tải được tổng quan phòng ban.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  if (loading) {
    return (
      <div className="rounded-2xl border p-12 flex items-center justify-center gap-2 text-xs" style={{ backgroundColor: 'var(--bg-surface, #ffffff)', borderColor: 'var(--border-color, #e2e8f0)', color: 'var(--text-muted, #64748b)' }}>
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Đang tải tổng quan phòng ban...</span>
      </div>
    );
  }

  if (errorMsg || !data) {
    return (
      <div className="rounded-2xl border p-10 text-center space-y-3" style={{ backgroundColor: 'var(--bg-surface, #ffffff)', borderColor: 'var(--border-color, #e2e8f0)' }}>
        <div className="inline-flex items-center gap-2 text-xs font-bold text-rose-500">
          <AlertCircle className="w-4 h-4" />
          <span>{errorMsg || 'Không tải được dữ liệu tổng quan.'}</span>
        </div>
        <div>
          <button type="button" onClick={() => void loadOverview()} className="px-4 py-1.5 rounded-xl border text-xs font-bold cursor-pointer" style={{ color: 'var(--text-primary, #0f172a)', borderColor: 'var(--border-color, #e2e8f0)' }}>
            Thử lại
          </button>
        </div>
      </div>
    );
  }

  const cards = [
    { label: 'Số thành viên', value: data.member_count, icon: Users, accent: '#2563eb' },
    { label: 'Đang nghỉ phép hôm nay', value: data.on_leave_today, icon: Palmtree, accent: '#0284c7' },
    { label: 'Đi muộn hôm nay', value: data.late_today, icon: Clock, accent: '#d97706' },
    { label: 'Vắng mặt hôm nay', value: data.absent_today, icon: UserX, accent: '#dc2626' },
    { label: 'Việc quá hạn', value: data.overdue_tasks, icon: AlertTriangle, accent: '#e11d48' },
    { label: 'Việc chờ xác nhận', value: data.pending_confirm_tasks, icon: UserCheck, accent: '#16a34a' },
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border p-5 flex items-center justify-between" style={{ backgroundColor: 'var(--bg-surface, #ffffff)', borderColor: 'var(--border-color, #e2e8f0)', color: 'var(--text-primary, #0f172a)' }}>
        <div>
          <h2 className="text-lg font-extrabold">Tổng quan phòng {data.department}</h2>
          <p className="text-xs" style={{ color: 'var(--text-secondary, #475569)' }}>
            Số liệu thời gian thực ngày {data.date}
          </p>
        </div>
        <button type="button" onClick={() => void loadOverview()} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer" style={{ backgroundColor: 'var(--bg-surface-alt, #f8fafc)', color: 'var(--text-primary, #0f172a)', borderColor: 'var(--border-color, #e2e8f0)' }}>
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Làm mới</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="rounded-2xl border p-5 flex items-center justify-between" style={{ backgroundColor: 'var(--bg-surface, #ffffff)', borderColor: 'var(--border-color, #e2e8f0)' }}>
              <div>
                <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary, #475569)' }}>{c.label}</p>
                <p className="text-3xl font-black mt-1" style={{ color: 'var(--text-primary, #0f172a)' }}>{c.value}</p>
              </div>
              <div className="w-11 h-11 rounded-xl flex items-center justify-center" style={{ backgroundColor: `${c.accent}1a`, color: c.accent }}>
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const DepartmentMembersSection: React.FC = () => {
  const [department, setDepartment] = useState('');
  const [members, setMembers] = useState<DepartmentMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await DepartmentTaskModel.getDepartmentMembers();
      setDepartment(res.department);
      setMembers(res.data);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không tải được danh sách nhân sự phòng ban.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  return (
    <div className="rounded-2xl border overflow-hidden" style={{ backgroundColor: 'var(--bg-surface, #ffffff)', borderColor: 'var(--border-color, #e2e8f0)', color: 'var(--text-primary, #0f172a)' }}>
      <div className="px-5 py-4 border-b flex items-center justify-between" style={{ backgroundColor: 'var(--bg-surface-alt, #f8fafc)', borderColor: 'var(--border-color, #e2e8f0)' }}>
        <div>
          <h2 className="text-base font-extrabold">Nhân sự phòng {department} ({members.length})</h2>
          <p className="text-xs" style={{ color: 'var(--text-secondary, #475569)' }}>
            Chỉ hiển thị thông tin công việc công khai trong phòng (không bao gồm lương và thông tin riêng tư).
          </p>
        </div>
        <button type="button" onClick={() => void loadMembers()} disabled={loading} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer" style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs" style={{ color: 'var(--text-muted, #64748b)' }}>
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Đang tải danh sách nhân sự...</span>
        </div>
      ) : errorMsg ? (
        <div className="py-10 text-center text-xs font-bold text-rose-500">{errorMsg}</div>
      ) : members.length === 0 ? (
        <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted, #64748b)' }}>
          Chưa có nhân sự nào trong phòng ban.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b" style={{ backgroundColor: 'var(--bg-surface-alt, #f8fafc)', borderColor: 'var(--border-color, #e2e8f0)', color: 'var(--text-secondary, #475569)' }}>
                <th className="px-4 py-3 font-bold">Nhân viên</th>
                <th className="px-4 py-3 font-bold">Mã NV</th>
                <th className="px-4 py-3 font-bold">Chức danh</th>
                <th className="px-4 py-3 font-bold">Email công ty</th>
                <th className="px-4 py-3 font-bold">Số điện thoại</th>
                <th className="px-4 py-3 font-bold">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
              {members.map((m) => {
                const avatarSrc = resolveAssetUrl(m.avatar);
                return (
                  <tr key={m.id} style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
                    <td className="px-4 py-3 flex items-center gap-2.5 font-bold">
                      {avatarSrc ? (
                        <img src={avatarSrc} alt={m.full_name} className="w-7 h-7 rounded-full object-cover" />
                      ) : (
                        <div className="w-7 h-7 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center">
                          {(m.full_name || 'N').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <span>{m.full_name}</span>
                    </td>
                    <td className="px-4 py-3 font-mono">{m.employee_code}</td>
                    <td className="px-4 py-3">{m.position || '-'}</td>
                    <td className="px-4 py-3">
                      {m.company_email ? (
                        <span className="inline-flex items-center gap-1"><Mail className="w-3 h-3" /> {m.company_email}</span>
                      ) : '-'}
                    </td>
                    <td className="px-4 py-3">
                      {m.phone ? (
                        <span className="inline-flex items-center gap-1"><Phone className="w-3 h-3" /> {m.phone}</span>
                      ) : '-'}
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white">
                        {m.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export const DepartmentAttendanceSection: React.FC = () => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [department, setDepartment] = useState('');
  const [rows, setRows] = useState<DepartmentAttendanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAttendance = useCallback(async (d: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await DepartmentTaskModel.getDepartmentAttendance(d);
      setDepartment(res.department);
      setRows(res.data);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không tải được chấm công phòng ban.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAttendance(selectedDate);
  }, [selectedDate, loadAttendance]);

  return (
    <div className="rounded-2xl border overflow-hidden" style={{ backgroundColor: 'var(--bg-surface, #ffffff)', borderColor: 'var(--border-color, #e2e8f0)', color: 'var(--text-primary, #0f172a)' }}>
      <div className="px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3" style={{ backgroundColor: 'var(--bg-surface-alt, #f8fafc)', borderColor: 'var(--border-color, #e2e8f0)' }}>
        <div>
          <h2 className="text-base font-extrabold">Chấm công phòng {department} (Chỉ xem)</h2>
          <p className="text-xs" style={{ color: 'var(--text-secondary, #475569)' }}>
            Xem giờ vào/ra và trạng thái chuyên cần theo ngày.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <Calendar className="w-4 h-4" style={{ color: 'var(--text-muted, #64748b)' }} />
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3 py-1.5 rounded-xl border font-semibold"
            style={{
              backgroundColor: 'var(--bg-input, var(--bg-surface, #ffffff))',
              color: 'var(--text-primary, #0f172a)',
              borderColor: 'var(--border-color, #cbd5e1)',
            }}
          />
          <button type="button" onClick={() => void loadAttendance(selectedDate)} disabled={loading} className="px-3 py-1.5 rounded-xl border font-semibold cursor-pointer" style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
            Làm mới
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs" style={{ color: 'var(--text-muted, #64748b)' }}>
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Đang tải dữ liệu chấm công...</span>
        </div>
      ) : errorMsg ? (
        <div className="py-10 text-center text-xs font-bold text-rose-500">{errorMsg}</div>
      ) : rows.length === 0 ? (
        <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted, #64748b)' }}>
          Chưa có dữ liệu chấm công cho ngày {selectedDate}.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b" style={{ backgroundColor: 'var(--bg-surface-alt, #f8fafc)', borderColor: 'var(--border-color, #e2e8f0)', color: 'var(--text-secondary, #475569)' }}>
                <th className="px-4 py-3 font-bold">Mã NV</th>
                <th className="px-4 py-3 font-bold">Họ tên</th>
                <th className="px-4 py-3 font-bold">Giờ vào</th>
                <th className="px-4 py-3 font-bold">Giờ ra</th>
                <th className="px-4 py-3 font-bold">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
              {rows.map((r) => (
                <tr key={r.employee_id} style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
                  <td className="px-4 py-3 font-mono">{r.employee_code}</td>
                  <td className="px-4 py-3 font-bold">{r.full_name}</td>
                  <td className="px-4 py-3 font-mono">{r.check_in_time || '--:--:--'}</td>
                  <td className="px-4 py-3 font-mono">{r.check_out_time || '--:--:--'}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold text-white ${
                        r.status === 'Đúng giờ'
                          ? 'bg-emerald-600'
                          : r.status === 'Đi muộn' || r.status === 'Về sớm'
                          ? 'bg-amber-600'
                          : r.status === 'Nghỉ có phép'
                          ? 'bg-sky-600'
                          : 'bg-slate-500'
                      }`}
                    >
                      {r.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
