import type { TableColumnType } from 'antd';

/**
 * Типы колонок (выравнивание и ширина по умолчанию) — как в sarbon-frontend (`adminCol.*`, таблица типов спека):
 * числа и деньги вправо, даты и статусы по центру, действия справа и закреплены.
 *
 * Текст не влез — «…», а полный показывает общая подсказка (OverflowTooltip), и только когда он правда
 * обрезан. Нативный `title` AntD (`showTitle`) выключен: он всплывал и у целиком видимого значения.
 */
export const col = {
  text: { width: 180, ellipsis: { showTitle: false } },
  person: { width: 250, ellipsis: { showTitle: false } },
  code: { width: 96 },
  phone: { width: 160 },
  num: { width: 96, align: 'right' },
  date: { width: 112, align: 'center' },
  datetime: { width: 140, align: 'center' },
  status: { width: 140, align: 'center' },
  actions: { width: 120, align: 'right', fixed: 'right' },
} as const satisfies Record<string, Partial<TableColumnType<unknown>>>;
