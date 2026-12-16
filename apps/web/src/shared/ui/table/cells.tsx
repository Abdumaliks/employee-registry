import { Button, Dropdown, Tooltip, type MenuProps } from 'antd';
import type { ReactNode } from 'react';
import { initials } from './table-logic.ts';

/** Пустое значение — серое «—», никогда пустая ячейка. */
export function EmptyValue({ text = '—' }: { text?: string }) {
  return <span className="er-cell-empty">{text}</span>;
}

/** Значение или серое «—». */
export function OrDash({ value }: { value: ReactNode }) {
  return value === null || value === undefined || value === '' ? <EmptyValue /> : value;
}

/**
 * Ячейка в две строки: главное (600, в одну строку, «…» и полный текст в подсказке) и подстрока
 * (12px, приглушённая; в компактной плотности скрыта).
 */
export function CellText({
  main,
  sub,
  title,
}: {
  main: ReactNode;
  sub?: ReactNode;
  title?: string;
}) {
  return (
    <>
      <span className="er-cell-main" title={title ?? (typeof main === 'string' ? main : undefined)}>
        {main}
      </span>
      {sub ? <span className="er-cell-sub">{sub}</span> : null}
    </>
  );
}

/** Колонка «человек»: инициалы, имя, под ним — подстрока (телефон, логин). */
export function PersonCell({
  name,
  sub,
  avatar,
}: {
  name: ReactNode;
  sub?: ReactNode;
  /** Части имени для инициалов: фамилия, имя. */
  avatar: (string | null | undefined)[];
}) {
  return (
    <span className="er-person">
      <span className="er-person-avatar" aria-hidden>
        {initials(...avatar)}
      </span>
      <span className="er-person-text">
        <CellText main={name} sub={sub} />
      </span>
    </span>
  );
}

/**
 * Действие строки — только значок 32px; подпись в подсказке и в имени для скринридера.
 * Подписанные «Изменить / Ещё» занимали втрое больше ширины в закреплённой колонке.
 * С `menu` значок открывает меню («⋯» — остальные действия).
 */
export function RowActionButton({
  title,
  icon,
  onClick,
  danger,
  disabled,
  menu,
}: {
  title: string;
  icon: ReactNode;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
  menu?: MenuProps;
}) {
  const button = (
    <Button
      type="text"
      icon={icon}
      aria-label={title}
      aria-haspopup={menu ? 'menu' : undefined}
      onClick={onClick}
      danger={danger}
      disabled={disabled}
      style={{ width: 32, height: 32 }}
    />
  );
  return (
    <Tooltip title={title}>
      {menu ? (
        <Dropdown menu={menu} trigger={['click']}>
          {button}
        </Dropdown>
      ) : (
        button
      )}
    </Tooltip>
  );
}
