import { Button, Tag } from 'antd';
import { CircleAlert, SearchX } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { formatDateRu, formatUzPhone, type EmployeeListItem } from '@employee-registry/shared';
import { initials } from '../../shared/ui/table/table-logic.ts';
import type { TableStateText } from '../../shared/ui/table/DataTable.tsx';
import '../../shared/ui/table/DataTable.css';
import './employee-cards.css';

/**
 * Вид «Карточки» списка анкет: та же выборка, тот же подвал, что у таблицы, — другая раскладка.
 * Состояния (загрузка, пусто, ошибка) — те же, что в теле таблицы.
 */
export function EmployeeCards({
  items,
  loading,
  refreshing,
  error,
  empty,
  isLast,
  onOpen,
  footer,
}: {
  items: readonly EmployeeListItem[];
  loading: boolean;
  refreshing: boolean;
  error: (TableStateText & { onRetry: () => void }) | null;
  empty: TableStateText;
  isLast: (row: EmployeeListItem) => boolean;
  onOpen: (id: string) => void;
  footer: ReactNode;
}) {
  let body: ReactNode;
  if (loading) {
    body = (
      <div className="er-cards" role="status" aria-label="Загрузка">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="er-card er-card-skeleton" />
        ))}
      </div>
    );
  } else if (error) {
    body = (
      <div className="er-table-state" role="alert">
        <span className="er-table-state-icon" data-tone="danger" aria-hidden>
          <CircleAlert size={48} strokeWidth={1.5} aria-hidden />
        </span>
        <span className="er-table-state-title">{error.title}</span>
        {error.hint && <span className="er-table-state-hint">{error.hint}</span>}
        <span className="er-table-state-action">
          <Button onClick={error.onRetry}>Повторить</Button>
        </span>
      </div>
    );
  } else if (items.length === 0) {
    body = (
      <div className="er-table-state">
        <span className="er-table-state-icon" aria-hidden>
          <SearchX size={48} strokeWidth={1.5} aria-hidden />
        </span>
        <span className="er-table-state-title">{empty.title}</span>
        {empty.hint && <span className="er-table-state-hint">{empty.hint}</span>}
        {empty.action && <span className="er-table-state-action">{empty.action}</span>}
      </div>
    );
  } else {
    body = (
      <ul className="er-cards" data-refreshing={refreshing ? 'true' : undefined}>
        {items.map((r) => {
          const name = `${r.lastName} ${r.firstName}${r.middleName ? ` ${r.middleName}` : ''}`;
          return (
            <li key={r.id} className="er-card" data-last={isLast(r) ? 'true' : undefined}>
              <div className="er-card-head">
                <span className="er-person-avatar er-card-avatar" aria-hidden>
                  {initials(r.lastName, r.firstName)}
                </span>
                <div className="er-card-title">
                  <Link to={`/employees/${r.id}`} onClick={() => onOpen(r.id)} title={name}>
                    {name}
                  </Link>
                  <span>Таб. № {r.personnelNumber}</span>
                </div>
                <Tag
                  color={r.isDismissed ? 'default' : r.statusName === 'Работает' ? 'green' : 'blue'}
                  style={{ marginInlineEnd: 0 }}
                >
                  {r.statusName}
                </Tag>
              </div>
              <dl className="er-card-facts">
                <dt>Должность</dt>
                <dd title={r.positionName}>{r.positionName || '—'}</dd>
                <dt>Подразделение</dt>
                <dd title={r.departmentName}>{r.departmentName || '—'}</dd>
                <dt>Телефон</dt>
                <dd>{r.mobilePhone ? formatUzPhone(r.mobilePhone) : '—'}</dd>
                <dt>Принят</dt>
                <dd>{formatDateRu(r.hireDate)}</dd>
              </dl>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <section className="er-cards-panel" aria-label="Анкеты сотрудников" aria-busy={loading}>
      {body}
      {footer}
    </section>
  );
}
