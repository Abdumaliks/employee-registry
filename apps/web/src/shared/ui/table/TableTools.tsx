import { Button, Checkbox, Popover, Segmented, Tooltip } from 'antd';
import { ArrowLeftRight, Layers, LayoutGrid, Rows3, Rows4, Table } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { TableDensity } from './table-logic.ts';
import { setTableDensity, useTableDensity, type TableLayoutState } from './table-state.ts';

/**
 * Значок инструмента: квадрат 36px с подсказкой, подпись — в подсказке и в имени для скринридера
 * (sarbon: ToolIconButton). Четыре текстовые кнопки «Колонки / Подогнать / Excel» сталкивали фильтры
 * на вторую строку при 1280px.
 */
export function ToolIconButton({
  label,
  icon,
  onClick,
  disabled,
  loading,
  badge,
}: {
  label: string;
  icon: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  loading?: boolean;
  badge?: number;
}) {
  return (
    <Tooltip title={label}>
      {/* Подсказка висит на обёртке: отключённая кнопка AntD не ловит указатель и не объяснила бы себя. */}
      <span className="er-tool-wrap">
        <Button
          className="er-tool-button"
          aria-label={label}
          icon={icon}
          onClick={onClick}
          disabled={disabled}
          loading={loading}
        />
        {badge ? (
          <span className="er-tool-badge" aria-hidden>
            {badge}
          </span>
        ) : null}
      </span>
    </Tooltip>
  );
}

/** Знак Excel — тот же зелёный, что у выгрузки в sarbon: узнаётся без подписи. */
export function ExcelIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 32 32" fill="none" aria-hidden>
      <rect x="8" y="2" width="24" height="28" rx="2" fill="#2FB776" />
      <path
        d="M8 23H32V28C32 29.1046 31.1046 30 30 30H10C8.89543 30 8 29.1046 8 28V23Z"
        fill="#215236"
      />
      <rect y="7" width="18" height="18" rx="2" fill="#176F3D" />
      <path
        d="M12.8 21H10.9L8.95 17.5L7 21H5.2L8 15.95L5.3 11H7.2L9 14.45L10.82 11H12.62L9.92 15.95L12.8 21Z"
        fill="white"
      />
    </svg>
  );
}

export type ViewMode = 'cards' | 'table';

/** «Карточки / Таблица» — переключатель вида списка, первым в правой группе тулбара. */
export function ViewModeSwitch({
  value,
  onChange,
}: {
  value: ViewMode;
  onChange: (mode: ViewMode) => void;
}) {
  return (
    <Segmented<ViewMode>
      className="er-icon-segmented"
      aria-label="Вид списка"
      value={value}
      onChange={onChange}
      options={[
        {
          value: 'cards',
          tooltip: 'Карточки',
          icon: <LayoutGrid size={16} role="img" aria-label="Карточки" />,
        },
        {
          value: 'table',
          tooltip: 'Таблица',
          icon: <Table size={16} role="img" aria-label="Таблица" />,
        },
      ]}
    />
  );
}

/** Кнопка «Скачать Excel» — зелёный знак, квадрат 36px. */
export function ExcelButton({
  onClick,
  disabled,
  disabledReason,
}: {
  onClick: () => void;
  disabled?: boolean;
  disabledReason?: string;
}) {
  return (
    <ToolIconButton
      label={disabled && disabledReason ? disabledReason : 'Скачать Excel'}
      icon={<ExcelIcon />}
      onClick={onClick}
      disabled={disabled}
    />
  );
}

/**
 * Инструменты таблицы в правом конце тулбара, порядок как в sarbon (`TableToolCluster`):
 * колонки · подогнать колонки · плотность.
 */
export function TableTools({ layout }: { layout: TableLayoutState }) {
  const fit = () => layout.fitRef.current?.();
  return (
    <>
      <ColumnsButton layout={layout} onFit={fit} />
      <ToolIconButton
        label="Подогнать колонки по содержимому"
        icon={<ArrowLeftRight size={16} aria-hidden />}
        onClick={fit}
      />
      <DensitySwitch />
    </>
  );
}

/**
 * «Колонки», как в CRM: число СКРЫТЫХ на значке, меню с галочкой у каждой колонки,
 * внизу «Подогнать все» и «Сбросить».
 */
function ColumnsButton({ layout, onFit }: { layout: TableLayoutState; onFit: () => void }) {
  const [open, setOpen] = useState(false);
  const hiddenCount = layout.columns.filter(
    (c) => c.hideable !== false && layout.hidden.has(c.key),
  ).length;

  const menu = (
    <div className="er-columns-menu" role="group" aria-label="Показывать колонки">
      <span className="er-columns-menu-title">Показывать колонки</span>
      <div className="er-columns-menu-list">
        {layout.columns.map((c) => (
          <Checkbox
            key={c.key}
            checked={!layout.hidden.has(c.key)}
            disabled={c.hideable === false}
            onChange={() => layout.toggle(c.key)}
          >
            {c.title}
          </Checkbox>
        ))}
      </div>
      <div className="er-columns-menu-foot">
        <Button
          type="link"
          size="small"
          onClick={() => {
            setOpen(false);
            onFit();
          }}
        >
          Подогнать все
        </Button>
        <Button type="link" size="small" disabled={layout.isDefault} onClick={layout.reset}>
          Сбросить
        </Button>
      </div>
    </div>
  );

  return (
    <Popover
      trigger="click"
      placement="bottomRight"
      arrow={false}
      open={open}
      onOpenChange={setOpen}
      content={menu}
      styles={{ container: { padding: 8, borderRadius: 12 } }}
    >
      {/* Щелчок открывает Popover, наведение — подсказку; пока меню открыто, подсказка его не заслоняет. */}
      <Tooltip
        title={hiddenCount > 0 ? `Колонки · скрыто ${hiddenCount}` : 'Колонки'}
        open={open ? false : undefined}
      >
        <span className="er-tool-wrap">
          <Button
            className="er-tool-button"
            data-active={open}
            aria-label={hiddenCount > 0 ? `Колонки, скрыто ${hiddenCount}` : 'Колонки'}
            aria-haspopup="menu"
            aria-expanded={open}
            icon={<Layers size={16} aria-hidden />}
          />
          {hiddenCount > 0 && (
            <span className="er-tool-badge" aria-hidden>
              {hiddenCount}
            </span>
          )}
        </span>
      </Tooltip>
    </Popover>
  );
}

/** «Обычная / Компактная» — один выбор на все таблицы. */
function DensitySwitch() {
  const density = useTableDensity();
  return (
    <Segmented<TableDensity>
      className="er-icon-segmented"
      aria-label="Плотность строк"
      value={density}
      onChange={setTableDensity}
      options={[
        {
          value: 'normal',
          tooltip: 'Обычная плотность',
          icon: <Rows3 size={16} role="img" aria-label="Обычная плотность" />,
        },
        {
          value: 'dense',
          tooltip: 'Компактная плотность',
          icon: <Rows4 size={16} role="img" aria-label="Компактная плотность" />,
        },
      ]}
    />
  );
}
