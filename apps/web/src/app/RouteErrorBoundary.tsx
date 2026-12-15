import { ErrorFallback } from '../pages/ErrorPages.tsx';

/** Непредвиденная ошибка при отрисовке страницы: понятное сообщение вместо белого экрана. */
export function RouteErrorBoundary() {
  return <ErrorFallback onRetry={() => window.location.reload()} />;
}
