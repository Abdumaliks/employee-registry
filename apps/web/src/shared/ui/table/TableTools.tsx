import { Button, Checkbox, Popover, Segmented, Tooltip } from 'antd';
import {
  ColumnHeightOutlined,
  TableOutlined,
  VerticalAlignMiddleOutlined,
} from '@ant-design/icons';
import { useState } from 'react';
import type { TableDensity } from './table-logic.ts';
import { setTableDensity, useTableDensity, type TableLayoutState } from './table-state.ts';

/**
 * Инструменты таблицы в правом конце тулбара, как в sarbon-frontend (`TableToolCluster`):
 * «Колонки» и «Плотность» — квадратные значки 36px с подсказкой, в этом порядке.
 */
export function TableTools({ layout }: { layout: TableLayoutState }) {
  return (
    <span className="er-toolbar-end">
      <ColumnsButton layout={layout} />
      <DensitySwitch />
    </span>
  );
}

/** «Колонки»: число скрытых на значке, меню с галочкой у каждой колонки и «Сбросить» внизу. */
function ColumnsButton({ layout }: { layout: TableLayoutState }) {
  const [open, setOpen] = useState(false);
  const hideable = layout.columns.filter((c) => c.hideable !== false);
  const hiddenCount = hideable.filter((c) => layout.hidden.has(c.key)).length;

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
        <Button type="link" size="small" disabled={layout.isDefault} onClick={layout.reset}>
          Сбросить ширину и колонки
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
    >
      <span style={{ position: 'relative', display: 'inline-flex' }}>
        <Button
          aria-label={hiddenCount > 0 ? `Колонки, скрыто ${hiddenCount}` : 'Колонки'}
          aria-expanded={open}
          title="Колонки"
          icon={<TableOutlined />}
          style={{ width: 36 }}
        />
        {hiddenCount > 0 && (
          <span className="er-tool-badge" aria-hidden>
            {hiddenCount}
          </span>
        )}
      </span>
    </Popover>
  );
}

/** «Обычная / Компактная» — один выбор на все таблицы. */
function DensitySwitch() {
  const density = useTableDensity();
  return (
    <Segmented<TableDensity>
      className="er-density"
      aria-label="Плотность строк"
      value={density}
      onChange={setTableDensity}
      options={[
        {
          value: 'normal',
          title: 'Обычная плотность',
          icon: (
            <Tooltip title="Обычная плотность">
              <ColumnHeightOutlined aria-label="Обычная плотность" />
            </Tooltip>
          ),
        },
        {
          value: 'dense',
          title: 'Компактная плотность',
          icon: (
            <Tooltip title="Компактная плотность">
              <VerticalAlignMiddleOutlined aria-label="Компактная плотность" />
            </Tooltip>
          ),
        },
      ]}
    />
  );
}
