import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App as AntApp, ConfigProvider } from 'antd';
import ruRU from 'antd/locale/ru_RU';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router';
import dayjs from 'dayjs';
import 'dayjs/locale/ru';
import './index.css';
import { router } from './app/router.tsx';
import { AuthProvider } from './features/auth/auth-context.tsx';
import { ApiError } from './shared/api/http.ts';

dayjs.locale('ru');

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Ошибки 4xx повторять бессмысленно; сетевые и 5xx — до двух раз.
      retry: (count, error) =>
        !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
      refetchOnWindowFocus: false,
    },
  },
});

const root = document.getElementById('root');
if (!root) throw new Error('Не найден элемент #root');

createRoot(root).render(
  <StrictMode>
    <ConfigProvider
      locale={ruRU}
      theme={{
        token: {
          colorPrimary: '#1677ff',
          borderRadius: 8,
          fontFamily: "-apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
          colorTextSecondary: '#595959',
          colorError: '#cf1322',
        },
        components: {
          // Единая таблица (shared/ui/table): те же значения, что токены --er-* в index.css.
          Table: {
            cellPaddingInline: 10,
            headerBg: '#f8fafc',
            headerColor: '#475569',
            headerBorderRadius: 0,
            headerSortActiveBg: '#f6f8fd',
            headerSortHoverBg: '#f6f8fd',
            bodySortBg: 'transparent',
            rowHoverBg: '#f6f8fd',
            rowSelectedBg: '#e6f4ff',
            rowSelectedHoverBg: '#e6f4ff',
            borderColor: '#e2e8f0',
          },
        },
      }}
    >
      <AntApp>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <RouterProvider router={router} />
          </AuthProvider>
        </QueryClientProvider>
      </AntApp>
    </ConfigProvider>
  </StrictMode>,
);
