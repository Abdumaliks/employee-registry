import { Typography } from 'antd';
import type { ReactNode } from 'react';
import { AppLogo } from './AppLogo.tsx';
import { PageTitle } from './PageTitle.tsx';

/**
 * Каркас экранов без меню — вход и смена пароля: знак, заголовок, подзаголовок, карточка
 * с формой и необязательная заметка под ней. Одинаковые отступы и ширина на обоих экранах.
 */
export function AuthShell({
  title,
  subtitle,
  note,
  children,
}: {
  title: string;
  subtitle: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{ width: '100%', maxWidth: 400, display: 'flex', flexDirection: 'column', gap: 24 }}
      >
        <div
          style={{
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <AppLogo size={48} />
          <PageTitle>{title}</PageTitle>
          <Typography.Text type="secondary">{subtitle}</Typography.Text>
        </div>
        {children}
        {note}
      </div>
    </main>
  );
}
