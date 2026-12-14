import { useEffect, useState } from 'react';
import { API_PREFIX, type LivenessResponse } from '@employee-registry/shared';

type ApiState =
  { kind: 'loading' } | { kind: 'ok'; time: string } | { kind: 'error'; message: string };

function isLiveness(value: unknown): value is LivenessResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    'status' in value &&
    value.status === 'ok' &&
    'time' in value &&
    typeof value.time === 'string'
  );
}

/**
 * Временная стартовая страница этапа 0: проверяет, что фронт видит API
 * через тот же origin. Будет заменена интерфейсом кадровой программы.
 */
export function App() {
  const [api, setApi] = useState<ApiState>({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_PREFIX}/health/live`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body: unknown = await res.json();
        if (!isLiveness(body)) throw new Error('неожиданный ответ сервера');
        setApi({ kind: 'ok', time: body.time });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setApi({
          kind: 'error',
          message: err instanceof Error ? err.message : 'неизвестная ошибка',
        });
      });
    return () => controller.abort();
  }, []);

  return (
    <main className="page">
      <h1>Кадровая программа</h1>
      <p>Регистрация, поиск, просмотр и изменение анкет сотрудников.</p>
      <p className={`status status-${api.kind}`} role="status">
        {api.kind === 'loading' && 'Проверка связи с сервером…'}
        {api.kind === 'ok' &&
          `Сервер доступен. Время сервера: ${new Date(api.time).toLocaleString('ru-RU')}`}
        {api.kind === 'error' && `Сервер недоступен: ${api.message}`}
      </p>
    </main>
  );
}
