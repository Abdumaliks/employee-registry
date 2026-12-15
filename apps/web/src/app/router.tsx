import { createBrowserRouter, Navigate } from 'react-router';
import { RequireAuth, RequirePermission } from '../features/auth/guards.tsx';
import { ChangePasswordPage } from '../pages/ChangePasswordPage.tsx';
import { EmployeeCreatePage } from '../pages/EmployeeCreatePage.tsx';
import { EmployeeEditPage } from '../pages/EmployeeEditPage.tsx';
import { EmployeesListPage } from '../pages/EmployeesListPage.tsx';
import { EmployeeViewPage } from '../pages/EmployeeViewPage.tsx';
import { NotFoundPage } from '../pages/ErrorPages.tsx';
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
          { path: '/employees', element: <EmployeesListPage /> },
          {
            path: '/employees/new',
            element: (
              <RequirePermission permission="employees:write">
                <EmployeeCreatePage />
              </RequirePermission>
            ),
          },
          { path: '/employees/:id', element: <EmployeeViewPage /> },
          {
            path: '/employees/:id/edit',
            element: (
              <RequirePermission permission="employees:write">
                <EmployeeEditPage />
              </RequirePermission>
            ),
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);
