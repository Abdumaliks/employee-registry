import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import type { Permission } from '@employee-registry/shared';
import { FullPageSpinner } from '../../shared/ui/FullPageSpinner.tsx';
import { ForbiddenPage } from '../../pages/ErrorPages.tsx';
import { useAuth } from './auth-store.ts';

/** Маршруты только для вошедших. Пока пароль не сменён — только смена пароля. */
export function RequireAuth() {
  const { state } = useAuth();
  const location = useLocation();
  if (state.status === 'loading') return <FullPageSpinner />;
  if (state.status === 'anonymous') {
    return (
      <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />
    );
  }
  if (state.user.mustChangePassword && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }
  return <Outlet />;
}

/**
 * Скрывает страницу без нужного права. Это удобство интерфейса, а не защита:
 * права проверяет сервер на каждом запросе.
 */
export function RequirePermission({
  permission,
  children,
}: {
  permission: Permission;
  children: ReactNode;
}) {
  const { can } = useAuth();
  return can(permission) ? children : <ForbiddenPage />;
}
