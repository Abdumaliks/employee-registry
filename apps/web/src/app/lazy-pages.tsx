import { lazy, Suspense, type ReactNode } from 'react';
import { FullPageSpinner } from '../shared/ui/FullPageSpinner.tsx';

// Страницы загружаются по требованию: форма анкеты не нужна на странице входа.
export const EmployeesListPage = lazy(() =>
  import('../pages/EmployeesListPage.tsx').then((m) => ({ default: m.EmployeesListPage })),
);
export const EmployeeViewPage = lazy(() =>
  import('../pages/EmployeeViewPage.tsx').then((m) => ({ default: m.EmployeeViewPage })),
);
export const EmployeeCreatePage = lazy(() =>
  import('../pages/EmployeeCreatePage.tsx').then((m) => ({ default: m.EmployeeCreatePage })),
);
export const EmployeeEditPage = lazy(() =>
  import('../pages/EmployeeEditPage.tsx').then((m) => ({ default: m.EmployeeEditPage })),
);

export const UsersPage = lazy(() =>
  import('../pages/UsersPage.tsx').then((m) => ({ default: m.UsersPage })),
);

export function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<FullPageSpinner />}>{children}</Suspense>;
}
