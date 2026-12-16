import { Button, Result } from 'antd';
import { Lock, SearchX, TriangleAlert, type LucideIcon } from 'lucide-react';
import { LinkButton } from '../shared/ui/LinkButton.tsx';

/** Значок служебной страницы: иконка lucide в мягком круге — в стиле остального интерфейса. */
function StateIcon({ icon: Icon, tone }: { icon: LucideIcon; tone: 'neutral' | 'danger' }) {
  return (
    <span className={`er-state-icon er-state-icon-${tone}`} aria-hidden>
      <Icon size={36} strokeWidth={1.75} />
    </span>
  );
}

/** Заголовок служебной страницы — <h1>: другого заголовка на ней нет. */
function StateTitle({ children }: { children: string }) {
  return <h1 className="er-state-title">{children}</h1>;
}

export function ForbiddenPage() {
  return (
    <Result
      icon={<StateIcon icon={Lock} tone="neutral" />}
      title={<StateTitle>Недостаточно прав</StateTitle>}
      subTitle="У вашей роли нет доступа к этой странице. Если доступ нужен для работы, обратитесь к администратору."
      extra={
        <LinkButton to="/employees" type="primary">
          К списку анкет
        </LinkButton>
      }
    />
  );
}

export function NotFoundPage() {
  return (
    <Result
      icon={<StateIcon icon={SearchX} tone="neutral" />}
      title={<StateTitle>Страница не найдена</StateTitle>}
      subTitle="Возможно, ссылка устарела или в адресе опечатка."
      extra={
        <LinkButton to="/employees" type="primary">
          К списку анкет
        </LinkButton>
      }
    />
  );
}

export function ErrorFallback({ onRetry }: { onRetry: () => void }) {
  return (
    <Result
      icon={<StateIcon icon={TriangleAlert} tone="danger" />}
      title={<StateTitle>Что-то пошло не так</StateTitle>}
      subTitle="Страница не смогла отобразиться. Введённые данные на других вкладках не пострадали."
      extra={
        <Button type="primary" onClick={onRetry}>
          Обновить страницу
        </Button>
      }
    />
  );
}
