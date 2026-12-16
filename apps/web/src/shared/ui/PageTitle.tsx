import { Typography } from 'antd';
import type { ReactNode } from 'react';

/**
 * Заголовок страницы: семантически <h1> — один на страницу, по нему навигирует скринридер;
 * визуально — прежние 24 px (уровень 3 antd), на телефоне чуть меньше.
 */
export function PageTitle({ children }: { children: ReactNode }) {
  return (
    <Typography.Title level={1} className="er-page-title">
      {children}
    </Typography.Title>
  );
}
