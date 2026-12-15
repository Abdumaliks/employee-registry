/**
 * Клиент API.
 *
 * - Access-токен хранится только в памяти вкладки (не в localStorage): скрипт,
 *   внедрённый на страницу, не сможет унести его надолго; refresh-токен — в
 *   httpOnly cookie, недоступной JavaScript.
 * - Ответ 401 → тихое обновление сеанса и повтор запроса. Если параллельно
 *   пришло несколько 401, обновление выполняется один раз для всех.
 * - Ошибки сервера (RFC 9457) превращаются в ApiError с ошибками по полям.
 */
import {
  API_PREFIX,
  ERROR_CODES,
  type ApiProblem,
  type FieldIssue,
  type LoginResponse,
} from '@employee-registry/shared';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly errors: FieldIssue[];
  readonly requestId: string | undefined;

  constructor(
    status: number,
    code: string,
    message: string,
    errors: FieldIssue[] = [],
    requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.errors = errors;
    this.requestId = requestId;
  }
}

const REQUEST_TIMEOUT_MS = 20_000;

let accessToken: string | null = null;
let refreshing: Promise<LoginResponse | null> | null = null;
const sessionListeners = new Set<(session: LoginResponse | null) => void>();

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

/** Подписка на смену сеанса: обновление токена или его потеря (null). */
export function onSessionChange(listener: (session: LoginResponse | null) => void): () => void {
  sessionListeners.add(listener);
  return () => sessionListeners.delete(listener);
}

function isProblem(value: unknown): value is ApiProblem {
  return typeof value === 'object' && value !== null && 'code' in value && 'title' in value;
}

async function toApiError(res: Response): Promise<ApiError> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // Ответ не JSON (например, страница ошибки прокси).
  }
  if (isProblem(body)) {
    return new ApiError(res.status, body.code, body.title, body.errors ?? [], body.requestId);
  }
  if (res.status === 502 || res.status === 503 || res.status === 504) {
    return new ApiError(res.status, 'SERVICE_UNAVAILABLE', ERROR_CODES.SERVICE_UNAVAILABLE);
  }
  return new ApiError(res.status, 'INTERNAL_ERROR', ERROR_CODES.INTERNAL_ERROR);
}

/**
 * Обновляет сеанс по refresh-cookie. Один запрос на все одновременные вызовы.
 * null — сеанса нет (нужно войти).
 */
export function refreshSession(): Promise<LoginResponse | null> {
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${API_PREFIX}/auth/refresh`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!res.ok) {
        setAccessToken(null);
        return null;
      }
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- ответ по контракту API: LoginResponse
      const session = (await res.json()) as LoginResponse;
      setAccessToken(session.accessToken);
      return session;
    } catch {
      return null;
    } finally {
      refreshing = null;
    }
  })().then((session) => {
    for (const listener of sessionListeners) listener(session);
    return session;
  });
  return refreshing;
}

export type QueryValue =
  string | number | boolean | readonly (string | number)[] | null | undefined;

export interface RequestOptions {
  body?: unknown;
  query?: Record<string, QueryValue>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      if (value.length > 0) params.set(key, value.join(','));
    } else {
      params.set(key, String(value));
    }
  }
  const qs = params.toString();
  return `${API_PREFIX}${path}${qs ? `?${qs}` : ''}`;
}

const NO_REFRESH = ['/auth/login', '/auth/refresh'];

export async function request<T>(
  method: string,
  path: string,
  options: RequestOptions = {},
  retried = false,
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;

  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(buildUrl(path, options.query), {
      method,
      headers,
      credentials: 'same-origin',
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Нет связи с сервером. Проверьте сеть и повторите попытку',
    );
  }

  if (res.status === 401 && !retried && !NO_REFRESH.includes(path)) {
    const session = await refreshSession();
    if (session) return request<T>(method, path, options, true);
  }
  if (!res.ok) throw await toApiError(res);
  // Тип ответа задаёт контракт API (общие типы из @employee-registry/shared).
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- пустой ответ (204/304) у методов без тела
  if (res.status === 204 || res.status === 304) return undefined as T;
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- ответ по контракту API
  return (await res.json()) as T;
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => request<T>('GET', path, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>('POST', path, { ...options, body }),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>('PUT', path, { ...options, body }),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>('PATCH', path, { ...options, body }),
};
