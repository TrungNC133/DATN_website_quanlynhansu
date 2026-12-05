import React, { useState } from 'react';
import {
  ShieldCheck,
  Plus,
  Users,
  Search,
  Building2,
  Filter,
  RotateCcw,
  UserCheck,
  KeyRound,
  Copy,
  Check,
  X,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { useUserController } from '../../controllers/useUserController';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import { UserTable } from '../components/users/UserTable';
import { UserModal } from '../components/users/UserModal';
import { DEPARTMENTS } from '../../constants';
import { AuthModel } from '../../models/auth.model';
import { AccountModel, ResetPasswordResult } from '../../models/account.model';
import { resolveUserRole } from '../components/auth/ProtectedRoute';
import { UserAccount } from '../../types/user.types';

interface UserManagementPageProps {
  onNavigate?: (tab: string) => void;
}

export const UserManagementPage: React.FC<UserManagementPageProps> = ({ onNavigate }) => {
  const {
    users,
    roles,
    stats,
    filters,
    isSpaciousView,
    isModalOpen,
    modalMode,
    selectedUser,
    handleFilterChange,
    handleResetFilters,
    toggleSpaciousView,
    openCreateModal,
    openEditModal,
    closeModal,
    handleSaveUser,
    handleDeleteUser,
  } = useUserController();

  const currentUser = AuthModel.getCurrentUser();
  const isAdmin = resolveUserRole(currentUser) === 'Admin';
  const currentUserId = currentUser?.id ?? null;

  const [resetTarget, setResetTarget] = useState<UserAccount | null>(null);
  const [isResetting, setIsResetting] = useState<boolean>(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetResult, setResetResult] = useState<ResetPasswordResult | null>(null);
  const [copiedReset, setCopiedReset] = useState<boolean>(false);

  const handleOpenResetModal = (target: UserAccount) => {
    setResetTarget(target);
    setResetError(null);
    setResetResult(null);
    setCopiedReset(false);
  };

  const handleCloseResetModal = () => {
    if (isResetting) return;
    setResetTarget(null);
    setResetError(null);
    setResetResult(null);
    setCopiedReset(false);
  };

  const handleConfirmResetPassword = async () => {
    if (!resetTarget || isResetting) return;
    setIsResetting(true);
    setResetError(null);
    try {
      const res = await AccountModel.adminResetPassword(resetTarget.id);
      setResetResult(res);
    } catch (err: any) {
      setResetError(err?.message || 'Không thể đặt lại mật khẩu.');
    } finally {
      setIsResetting(false);
    }
  };

  const handleCopyTempPw = async () => {
    if (!resetResult) return;
    try {
      await navigator.clipboard.writeText(
        `Tên đăng nhập: ${resetResult.username}\nMật khẩu tạm: ${resetResult.temp_password}`
      );
      setCopiedReset(true);
      setTimeout(() => setCopiedReset(false), 2500);
    } catch {}
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col font-sans">
      {/* 1. Header trên cùng */}
      <Header />

      {/* 2. Khung Body: Sidebar + Main Content */}
      <div className="flex flex-1">
        <Sidebar activeTab="users" onNavigate={onNavigate} />

        <main className="flex-1 p-6 space-y-6 overflow-x-hidden">
          {/* Banner Quản lý Tài khoản & Phân quyền */}
          <div className="bg-gradient-to-r from-[#4f46e5] via-[#6366f1] to-[#7c3aed] rounded-xl p-5 text-white shadow-md flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center space-x-3.5">
              <div className="w-11 h-11 rounded-xl bg-white/15 backdrop-blur-xs flex items-center justify-center border border-white/20">
                <ShieldCheck className="w-6 h-6 text-white stroke-[2]" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-wide">
                  Quản lý Tài khoản & Phân quyền
                </h1>
                <p className="text-xs text-indigo-100 mt-0.5">
                  Quản trị tài khoản đăng nhập và phân quyền truy cập hệ thống theo vai trò (RBAC)
                </p>
              </div>
            </div>

            <button
              onClick={openCreateModal}
              className="bg-white text-indigo-700 hover:bg-indigo-50 font-bold text-xs px-4 py-2.5 rounded-lg shadow-sm flex items-center space-x-1.5 transition-all active:scale-95 cursor-pointer uppercase tracking-wider"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>THÊM TÀI KHOẢN</span>
            </button>
          </div>

          {/* 4 Thẻ thống kê nhanh theo bảng users & roles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-gradient-to-r from-[#4f46e5] to-[#6366f1] rounded-xl p-4 text-white shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-indigo-100">Tổng tài khoản</p>
                <p className="text-2xl font-extrabold mt-1">{stats.total}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <Users className="w-5 h-5 text-white" />
              </div>
            </div>

            <div className="bg-gradient-to-r from-[#e11d48] to-[#f43f5e] rounded-xl p-4 text-white shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-rose-100">Quản trị viên (Admin)</p>
                <p className="text-2xl font-extrabold mt-1">{stats.adminCount}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5 text-white" />
              </div>
            </div>

            <div className="bg-gradient-to-r from-[#0284c7] to-[#38bdf8] rounded-xl p-4 text-white shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-sky-100">Nhân sự (HR)</p>
                <p className="text-2xl font-extrabold mt-1">{stats.hrCount}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <UserCheck className="w-5 h-5 text-white" />
              </div>
            </div>

            <div className="bg-gradient-to-r from-[#10b981] to-[#34d399] rounded-xl p-4 text-white shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-emerald-100">Nhân viên (Employee)</p>
                <p className="text-2xl font-extrabold mt-1">{stats.employeeCount}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <KeyRound className="w-5 h-5 text-white" />
              </div>
            </div>
          </div>

          {/* Thanh Bộ lọc */}
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2 text-gray-700 font-bold text-xs">
                <Filter className="w-3.5 h-3.5 text-indigo-600" />
                <span>Bộ lọc tài khoản</span>
              </div>
              <button
                onClick={handleResetFilters}
                className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold flex items-center space-x-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Đặt lại</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Tìm kiếm */}
              <div className="relative">
                <span className="absolute -top-2 left-3 bg-white px-1 text-[10px] font-semibold text-gray-500">
                  Tìm kiếm tài khoản
                </span>
                <div className="flex items-center border border-gray-200 rounded-lg px-3 py-2 focus-within:ring-1 focus-within:ring-indigo-500 focus-within:border-indigo-500">
                  <Search className="w-4 h-4 text-gray-400 mr-2 shrink-0" />
                  <input
                    type="text"
                    value={filters.searchTerm}
                    onChange={(e) => handleFilterChange('searchTerm', e.target.value)}
                    placeholder="Nhập tên nhân viên, tên đăng nhập..."
                    className="w-full text-xs text-gray-700 focus:outline-none placeholder-gray-400"
                  />
                </div>
              </div>

              {/* Lọc Phòng ban */}
              <div className="relative">
                <span className="absolute -top-2 left-3 bg-white px-1 text-[10px] font-semibold text-gray-500">
                  Phòng ban
                </span>
                <div className="flex items-center border border-gray-200 rounded-lg px-3 py-2 focus-within:ring-1 focus-within:ring-indigo-500">
                  <Building2 className="w-4 h-4 text-gray-400 mr-2 shrink-0" />
                  <select
                    value={filters.department}
                    onChange={(e) => handleFilterChange('department', e.target.value)}
                    className="w-full text-xs text-gray-700 bg-transparent focus:outline-none cursor-pointer"
                  >
                    <option value="Tất cả">Tất cả phòng ban</option>
                    {DEPARTMENTS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Lọc Vai trò (Role) từ bảng roles */}
              <div className="relative">
                <span className="absolute -top-2 left-3 bg-white px-1 text-[10px] font-semibold text-gray-500">
                  Vai trò (Role)
                </span>
                <div className="flex items-center border border-gray-200 rounded-lg px-3 py-2 focus-within:ring-1 focus-within:ring-indigo-500">
                  <ShieldCheck className="w-4 h-4 text-gray-400 mr-2 shrink-0" />
                  <select
                    value={filters.roleId}
                    onChange={(e) => handleFilterChange('roleId', e.target.value)}
                    className="w-full text-xs text-gray-700 bg-transparent focus:outline-none cursor-pointer"
                  >
                    <option value="Tất cả">Tất cả vai trò</option>
                    {roles.map((r) => (
                      <option key={r.id} value={String(r.id)}>
                        {r.role_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* Bảng Danh sách Tài khoản & Phân quyền */}
          <UserTable
            users={users}
            isSpaciousView={isSpaciousView}
            isAdmin={isAdmin}
            currentUserId={currentUserId}
            onToggleSpacious={toggleSpaciousView}
            onEdit={openEditModal}
            onDelete={handleDeleteUser}
            onResetPassword={handleOpenResetModal}
          />
        </main>
      </div>

      {/* Modal Thêm / Sửa Tài khoản */}
      <UserModal
        isOpen={isModalOpen}
        mode={modalMode}
        user={selectedUser}
        roles={roles}
        onClose={closeModal}
        onSave={handleSaveUser}
      />

      {/* Modal Đặt lại mật khẩu (chỉ Admin) */}
      {resetTarget && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 text-slate-800">
            <div className="bg-gradient-to-r from-[#4f46e5] to-[#0284c7] px-5 py-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4" />
                <h3 className="text-sm font-bold">Đặt Lại Mật Khẩu Tài Khoản</h3>
              </div>
              <button
                type="button"
                disabled={isResetting}
                onClick={handleCloseResetModal}
                className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!resetResult ? (
              <div className="p-5 space-y-4 text-xs">
                <p className="text-slate-600 leading-relaxed">
                  Bạn có chắc muốn đặt lại mật khẩu cho tài khoản{' '}
                  <strong className="text-slate-900">{resetTarget.employee_name}</strong> (
                  <span className="font-mono text-indigo-700">@{resetTarget.username}</span>)?
                  Hệ thống sẽ sinh mật khẩu tạm ngẫu nhiên 10 ký tự.
                </p>
                {resetError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{resetError}</span>
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={isResetting}
                    onClick={handleCloseResetModal}
                    className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-100 cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    disabled={isResetting}
                    onClick={handleConfirmResetPassword}
                    className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {isResetting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
                    <span>Xác nhận đặt lại</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-5 space-y-4 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Tên đăng nhập:</span>
                    <span className="font-mono font-bold text-indigo-700">{resetResult.username}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-slate-200">
                    <span className="text-slate-500">Mật khẩu tạm:</span>
                    <span className="font-mono font-black text-rose-600 text-sm bg-rose-50 px-2.5 py-1 rounded border border-rose-200">
                      {resetResult.temp_password}
                    </span>
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-medium">
                  Mật khẩu chỉ hiển thị một lần. Hãy sao chép và gửi cho nhân viên.
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleCopyTempPw}
                    className="px-4 py-2 rounded-lg bg-sky-50 border border-sky-300 text-sky-700 hover:bg-sky-100 font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedReset ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedReset ? 'Đã sao chép!' : 'Sao chép'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCloseResetModal}
                    className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  );
};

