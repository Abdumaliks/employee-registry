/**
 * Чистая логика подсказки для обрезанного текста (OverflowTooltip.tsx): обрезан ли элемент и что показать.
 * Без DOM-раскладки — чтобы проверялась тестом.
 */

/** Размеры и стиль элемента, по которым решаем, обрезан ли его текст. */
export interface ClipMetrics {
  /** `text-overflow` из вычисленного стиля. */
  textOverflow: string;
  /** `-webkit-line-clamp` из вычисленного стиля: `none` или число строк. */
  lineClamp: string;
  scrollWidth: number;
  clientWidth: number;
  scrollHeight: number;
  clientHeight: number;
}

/**
 * Текст обрезан, только если элемент рисует многоточие и содержимое реально шире (или, при line-clamp,
 * выше) видимой части. Не влезший на долю пикселя текст браузер дорисовывает без «…» — запас в 1px.
 */
export function isClipped(m: ClipMetrics): boolean {
  if (m.clientWidth <= 0) return false;
  const clamped = m.lineClamp !== '' && m.lineClamp !== 'none';
  if (clamped) return m.scrollHeight > m.clientHeight + 1;
  return m.textOverflow === 'ellipsis' && m.scrollWidth > m.clientWidth + 1;
}

/** Текст подсказки: пробелы и переносы разметки схлопнуты, пустое — `null` (подсказки не будет). */
export function tipText(raw: string | null | undefined): string | null {
  const text = (raw ?? '').replace(/\s+/g, ' ').trim();
  return text === '' ? null : text;
}

/** Сколько предков проверяем над элементом под указателем: многоточие рисует сам текст или его рамка. */
export const MAX_CLIP_DEPTH = 6;

/**
 * Элементы, выше которых не поднимаемся: ячейка таблицы, строка списка, пункт меню — их многоточие ещё
 * имеет смысл, а у обёрток выше текст уже чужой. Ссылка и кнопка не граница: ФИО — ссылка внутри
 * `.er-cell-main`, и многоточие рисует обёртка.
 */
export const CLIP_BOUNDARY = 'td, th, li, [role="option"], [role="menuitem"], [role="dialog"]';

/** Где подсказка не нужна: поля ввода (там сам текст можно прокрутить) и уже открытые подсказки. */
export const CLIP_SKIP =
  'input, textarea, select, [contenteditable="true"], .ant-tooltip, [data-no-overflow-tip]';
