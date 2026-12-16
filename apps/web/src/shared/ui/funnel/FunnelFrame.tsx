import { Tooltip } from 'antd';
import { useRef, useState, type PointerEvent, type ReactNode } from 'react';

const RESIZE_HINT = 'Потяните, чтобы изменить размер; двойной щелчок — исходный размер';

/** Воронка в шапке: знак воронки, а когда отмечены значения — их число вместо него. */
export function FunnelIcon({
  active,
  count = 0,
  label,
}: {
  active: boolean;
  count?: number;
  /** Подпись колонки: из неё складывается имя кнопки-воронки для скринридера. */
  label?: string;
}) {
  const name = `Фильтр${label ? ` «${label}»` : ''}${active ? (count > 0 ? `, выбрано ${count}` : ', включён') : ''}`;
  return (
    <span data-testid="col-filter" role="img" aria-label={name} style={{ display: 'inline-flex' }}>
      {active && count > 0 ? (
        <span className="xf-count" aria-hidden>
          {count > 99 ? '99+' : count}
        </span>
      ) : (
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden>
          <path
            d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z"
            fill={active ? 'currentColor' : 'none'}
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </span>
  );
}

const SIZE_KEY = 'employee-registry:funnel-size';
const MIN_W = 240;
const MIN_H = 260;

interface Size {
  w: number;
  h: number;
}

function readSize(): Size | null {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(SIZE_KEY) ?? 'null');
    if (typeof raw !== 'object' || raw === null || !('w' in raw) || !('h' in raw)) return null;
    const { w, h } = raw;
    return typeof w === 'number' && typeof h === 'number' ? { w, h } : null;
  } catch {
    return null;
  }
}

function writeSize(size: Size | null): void {
  try {
    if (size) window.localStorage.setItem(SIZE_KEY, JSON.stringify(size));
    else window.localStorage.removeItem(SIZE_KEY);
  } catch {
    // Хранилище закрыто: размер живёт, пока окно открыто.
  }
}

/**
 * Рамка окна воронки: заголовок колонки, содержимое и ручка размера в правом нижнем углу.
 * Размер один на все воронки и запоминается в браузере; двойной щелчок по ручке — исходный.
 */
export function FunnelFrame({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size | null>(readSize);

  const startResize = (event: PointerEvent<HTMLSpanElement>) => {
    const root = ref.current;
    if (!root || event.button !== 0) return;
    event.preventDefault();
    const rect = root.getBoundingClientRect();
    const from = { x: event.clientX, y: event.clientY, w: rect.width, h: rect.height };
    let last: Size | null = null;
    const onMove = (move: globalThis.PointerEvent) => {
      last = {
        w: Math.round(
          Math.min(
            Math.max(from.w + move.clientX - from.x, MIN_W),
            window.innerWidth - rect.left - 8,
          ),
        ),
        h: Math.round(
          Math.min(
            Math.max(from.h + move.clientY - from.y, MIN_H),
            window.innerHeight - rect.top - 8,
          ),
        ),
      };
      setSize(last);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (last) writeSize(last);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      ref={ref}
      className="xf-frame"
      data-testid="column-funnel"
      data-sized={size ? 'true' : 'false'}
      style={size ? { width: size.w, height: size.h, maxHeight: 'none' } : undefined}
    >
      <p className="xf-title">{title}</p>
      {children}
      <Tooltip title={RESIZE_HINT} placement="right" mouseEnterDelay={0.5}>
        <span
          role="separator"
          aria-orientation="horizontal"
          aria-label={RESIZE_HINT}
          className="xf-resize"
          onPointerDown={startResize}
          onDoubleClick={() => {
            setSize(null);
            writeSize(null);
          }}
        >
          <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden>
            <path
              d="M9 1 1 9M9 5 5 9"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          </svg>
        </span>
      </Tooltip>
    </div>
  );
}
