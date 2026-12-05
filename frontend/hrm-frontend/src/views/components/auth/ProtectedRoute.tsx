import React, { useEffect } from 'react';
import { AuthModel } from '../../../models/auth.model';
import { RoleName, UserAccount } from '../../../types/user.types';

interface ProtectedRouteProps {
  children: React.ReactNode;
  onRedirectLogin: () => void;
  allowedRoles?: RoleName[];
  onRedirectUnauthorized?: () => void;
}

export const resolveUserRole = (user: UserAccount | null): RoleName => {
  if (!user) return 'Employee';
  if (user.role_name === 'Admin' || user.roleName === 'Admin' || Number(user.role_id) === 1) {
    return 'Admin';
  }
  if (user.role_name === 'HR' || user.roleName === 'HR' || Number(user.role_id) === 2) {
    return 'HR';
  }
  return 'Employee';
};

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  onRedirectLogin,
  allowedRoles,
  onRedirectUnauthorized,
}) => {
  const isAuthenticated = AuthModel.isAuthenticated();
  const currentUser = AuthModel.getCurrentUser();
  const userRole = resolveUserRole(currentUser);
  const isRoleAllowed = !allowedRoles || allowedRoles.includes(userRole);

  useEffect(() => {
    if (!isAuthenticated) {
      onRedirectLogin();
      return;
    }
    if (!isRoleAllowed && onRedirectUnauthorized) {
      onRedirectUnauthorized();
    }
  }, [isAuthenticated, isRoleAllowed, onRedirectLogin, onRedirectUnauthorized]);

  if (!isAuthenticated || !isRoleAllowed) {
    return null;
  }

  return <>{children}</>;
};


