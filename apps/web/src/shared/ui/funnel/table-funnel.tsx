import type { ColumnType } from 'antd/es/table/interface';
import { ColumnFunnel, type ColumnFunnelProps } from './ColumnFunnel.tsx';
import { FunnelIcon } from './FunnelFrame.tsx';

export type FunnelConfig = Omit<ColumnFunnelProps, 'close' | 'title'> & {
  /** Заголовок окна; по умолчанию — подпись колонки. */
  title?: string;
  /** Число отмеченных значений — показывается в квадрате вместо воронки. */
  count?: number;
};

/**
 * Колонка таблицы Ant Design с воронкой: значок в шапке, окно меню «как в Excel».
 * Окно прижато к левому краю значка (ручка размера тянет его вправо и вниз) и
 * пересоздаётся при каждом открытии — черновик выбора не переживает «Отмену».
 */
export function withFunnel<T>(column: ColumnType<T>, funnel: FunnelConfig | null): ColumnType<T> {
  if (!funnel) return column;
  const title = funnel.title ?? (typeof column.title === 'string' ? column.title : '');
  return {
    ...column,
    // Управляемое состояние: колонка может получить воронку позже (справочники грузятся),
    // а Ant Design без filteredValue помнит состояние фильтров с первой отрисовки.
    filtered: funnel.active,
    filteredValue: funnel.active ? ['active'] : null,
    filterIcon: () => <FunnelIcon active={funnel.active} count={funnel.count} label={title} />,
    filterDropdown: ({ close }) => <ColumnFunnel {...funnel} title={title} close={close} />,
    filterDropdownProps: { placement: 'bottomLeft', destroyOnHidden: true },
  };
}
