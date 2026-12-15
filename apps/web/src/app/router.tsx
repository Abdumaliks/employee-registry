import { createBrowserRouter, Navigate } from 'react-router';
import { RequireAuth, RequirePermission } from '../features/auth/guards.tsx';
import { ChangePasswordPage } from '../pages/ChangePasswordPage.tsx';
import { NotFoundPage } from '../pages/ErrorPages.tsx';
import {
  EmployeeCreatePage,
  EmployeeEditPage,
  EmployeesListPage,
  EmployeeViewPage,
  Lazy,
  UsersPage,
} from './lazy-pages.tsx';
import { LoginPage } from '../pages/LoginPage.tsx';
import { AppLayout } from './AppLayout.tsx';
import { RouteErrorBoundary } from './RouteErrorBoundary.tsx';

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: <RequireAuth />,
    errorElement: <RouteErrorBoundary />,
    children: [
      { path: '/change-password', element: <ChangePasswordPage /> },
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <Navigate to="/employees" replace /> },
          {
            path: '/employees',
            element: (
              <Lazy>
                <EmployeesListPage />
              </Lazy>
            ),
          },
          {
            path: '/employees/new',
            element: (
              <RequirePermission permission="employees:write">
                <Lazy>
                  <EmployeeCreatePage />
                </Lazy>
              </RequirePermission>
            ),
          },
          {
            path: '/employees/:id',
            element: (
              <Lazy>
                <EmployeeViewPage />
              </Lazy>
            ),
          },
          {
            path: '/employees/:id/edit',
            element: (
              <RequirePermission permission="employees:write">
                <Lazy>
                  <EmployeeEditPage />
                </Lazy>
              </RequirePermission>
            ),
          },
          {
            path: '/users',
            element: (
              <RequirePermission permission="users:manage">
                <Lazy>
                  <UsersPage />
                </Lazy>
              </RequirePermission>
            ),
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);
