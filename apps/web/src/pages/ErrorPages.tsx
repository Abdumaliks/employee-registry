import { Button, Result } from 'antd';
import { Link } from 'react-router';

export function ForbiddenPage() {
  return (
    <Result
      status="403"
      title="Недостаточно прав"
      subTitle="У вашей роли нет доступа к этой странице. Если доступ нужен для работы, обратитесь к администратору."
      extra={
        <Link to="/employees">
          <Button type="primary">К списку анкет</Button>
        </Link>
      }
    />
  );
}

export function NotFoundPage() {
  return (
    <Result
      status="404"
      title="Страница не найдена"
      subTitle="Возможно, ссылка устарела или в адресе опечатка."
      extra={
        <Link to="/employees">
          <Button type="primary">К списку анкет</Button>
        </Link>
      }
    />
  );
}

export function ErrorFallback({ onRetry }: { onRetry: () => void }) {
  return (
    <Result
      status="500"
      title="Что-то пошло не так"
      subTitle="Страница не смогла отобразиться. Введённые данные на других вкладках не пострадали."
      extra={
        <Button type="primary" onClick={onRetry}>
          Обновить страницу
        </Button>
      }
    />
  );
}
