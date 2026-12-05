import React from 'react';
import {
  Users,
  Folder,
  ShieldCheck,
  Edit2,
  Trash2,
  Inbox,
  KeyRound,
} from 'lucide-react';
import { UserAccount } from '../../../types/user.types';

interface UserTableProps {
  users: UserAccount[];
  isSpaciousView: boolean;
  isAdmin?: boolean;
  currentUserId?: number | null;
  onToggleSpacious: () => void;
  onEdit: (user: UserAccount) => void;
  onDelete: (id: number) => void;
  onResetPassword?: (user: UserAccount) => void;
}

export const UserTable: React.FC<UserTableProps> = ({
  users,
  isSpaciousView,
  isAdmin = false,
  currentUserId = null,
  onToggleSpacious,
  onEdit,
  onDelete,
  onResetPassword,
}) => {
  // Hiển thị Badge cho Vai trò (Role) lấy từ bảng roles
  const renderRoleBadge = (roleName?: string) => {
    switch (roleName) {
      case 'Admin':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200 shadow-2xs">
            <ShieldCheck className="w-3.5 h-3.5 text-rose-600" />
            Admin (Quản trị viên)
          </span>
        );
      case 'HR':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 shadow-2xs">
            <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
            HR (Nhân sự)
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            Employee (Nhân viên)
          </span>
        );
    }
  };

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden space-y-3">
      {/* Table Header Controls */}
      <div className="p-4 flex flex-wrap items-center justify-between gap-3 border-b border-gray-100">
        <div className="flex items-center space-x-2.5">
          <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <ShieldCheck className="w-4 h-4 stroke-[2.2]" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-gray-800">Danh sách Tài khoản & Phân quyền</h3>
            <p className="text-[11px] text-gray-400">Tổng: {users.length} tài khoản</p>
          </div>
        </div>

        {/* Toggle switch "Hiển thị thoáng" */}
        <div className="flex items-center space-x-2">
          <span className="text-xs text-gray-500 font-medium select-none">Hiển thị thoáng</span>
          <button
            type="button"
            onClick={onToggleSpacious}
            className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${
              isSpaciousView ? 'bg-indigo-600' : 'bg-gray-300'
            }`}
          >
            <div
              className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                isSpaciousView ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Main Table */}
      {users.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-gray-400 space-y-2">
          <Inbox className="w-12 h-12 text-gray-300 stroke-1" />
          <p className="text-sm">Không tìm thấy tài khoản nào phù hợp với bộ lọc</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gradient-to-r from-[#4f46e5] via-[#5b50e6] to-[#6366f1] text-white text-[11px] font-bold uppercase tracking-wider select-none">
                <th className="py-3 px-4 w-14 text-center">STT</th>
                <th className="py-3 px-4">Tên nhân viên</th>
                <th className="py-3 px-4">Tên đăng nhập</th>
                <th className="py-3 px-4">Phòng ban</th>
                <th className="py-3 px-4">Vai trò (Role)</th>
                <th className="py-3 px-4 text-center w-32">Hành động</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100 text-xs">
              {users.map((user, idx) => {
                const pyClass = isSpaciousView ? 'py-4' : 'py-2.5';
                const roleName = user.role_name || user.roleName || 'Employee';

                return (
                  <tr
                    key={user.id}
                    className="hover:bg-slate-50/80 transition-colors group"
                  >
                    {/* STT */}
                    <td className={`${pyClass} px-4 text-center font-mono text-gray-400`}>
                      {idx + 1}
                    </td>

                    {/* 1. Tên nhân viên */}
                    <td className={`${pyClass} px-4`}>
                      <div className="flex items-center space-x-2.5">
                        <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 font-bold text-xs">
                          <Users className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <p className="font-bold text-gray-900 group-hover:text-indigo-600 transition-colors">
                            {user.employee_name}
                          </p>
                          <p className="text-[10px] text-gray-400 font-mono">
                            ID: #{user.id}
                          </p>
                        </div>
                      </div>
                    </td>

                    {/* 2. Tên đăng nhập */}
                    <td className={`${pyClass} px-4`}>
                      <div className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 font-mono text-[11px] font-semibold">
                        <KeyRound className="w-3 h-3 text-slate-500" />
                        <span>{user.username}</span>
                      </div>
                    </td>

                    {/* 3. Phòng ban */}
                    <td className={`${pyClass} px-4`}>
                      <div className="flex items-center space-x-1.5 text-gray-700">
                        <Folder className="w-3.5 h-3.5 text-purple-500 shrink-0" />
                        <span className="font-medium">{user.department}</span>
                      </div>
                    </td>

                    {/* 4. Vai trò (Role) */}
                    <td className={`${pyClass} px-4`}>
                      <div className="flex flex-col items-start gap-1">
                        {renderRoleBadge(roleName)}
                        {user.permissions && user.permissions.length > 0 && (
                          <span className="text-[10px] text-gray-400 truncate max-w-xs" title={user.permissions.join(', ')}>
                            Quyền: {user.permissions.slice(0, 3).join(', ')}
                            {user.permissions.length > 3 ? ` (+${user.permissions.length - 3})` : ''}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* 5. Hành động: Đặt lại mật khẩu (chỉ Admin), Sửa, Xóa */}
                    <td className={`${pyClass} px-4 text-center`}>
                      <div className="flex items-center justify-center space-x-2">
                        {isAdmin && onResetPassword && Number(user.id) !== Number(currentUserId) && (
                          <button
                            onClick={() => onResetPassword(user)}
                            className="p-1.5 text-sky-600 hover:text-sky-800 hover:bg-sky-50 rounded-lg transition-colors cursor-pointer"
                            title="Đặt lại mật khẩu tạm"
                          >
                            <KeyRound className="w-3.5 h-3.5 stroke-[2.2]" />
                          </button>
                        )}

                        <button
                          onClick={() => onEdit(user)}
                          className="p-1.5 text-amber-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer"
                          title="Chỉnh sửa tài khoản"
                        >
                          <Edit2 className="w-3.5 h-3.5 stroke-[2.2]" />
                        </button>

                        <button
                          onClick={() => onDelete(user.id)}
                          className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                          title="Xóa tài khoản"
                        >
                          <Trash2 className="w-3.5 h-3.5 stroke-[2.2]" />
                        </button>
                      </div>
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

