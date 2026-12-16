import { ConfigProvider, Input } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import { useState, type ReactNode } from 'react';
import { PillsSlotContext, TOOLBAR_THEME } from './toolbar-theme.ts';
import './toolbar.css';

/**
 * Ряд над тулбаром (sarbon: PageTabsRow): вкладки-сегменты раздела слева, главное действие справа.
 * Та же высота 36px, что у тулбара, — сегменты и поле поиска стоят по одной линии.
 */
export function PageTabs({ tabs, actions }: { tabs?: ReactNode; actions?: ReactNode }) {
  if (!tabs && !actions) return null;
  return (
    <ConfigProvider componentSize="large" theme={TOOLBAR_THEME}>
      <div className="er-tabs-row" data-chrome="tabs">
        {tabs ? <div className="er-tabs-row-tabs">{tabs}</div> : null}
        {actions ? <div className="er-tabs-row-actions">{actions}</div> : null}
      </div>
    </ConfigProvider>
  );
}

/**
 * Тулбар страницы (sarbon: PageToolbar): поиск · фильтры · действия — всегда в этом порядке.
 * Все элементы одной высоты 36px; пилюли фильтров — отдельной строкой под ним.
 */
export function PageToolbar({
  search,
  filters,
  actions,
}: {
  search?: ReactNode;
  filters?: ReactNode;
  actions?: ReactNode;
}) {
  const [pillsSlot, setPillsSlot] = useState<HTMLDivElement | null>(null);
  return (
    <ConfigProvider componentSize="large" theme={TOOLBAR_THEME}>
      <PillsSlotContext.Provider value={pillsSlot}>
        <div className="er-toolbar" data-chrome="toolbar">
          {search ? <div className="er-toolbar-search">{search}</div> : null}
          {filters ? <div className="er-toolbar-filters">{filters}</div> : null}
          {actions ? <div className="er-toolbar-actions">{actions}</div> : null}
          <div ref={setPillsSlot} className="er-toolbar-pills" data-filter-pills-slot />
        </div>
      </PillsSlotContext.Provider>
    </ConfigProvider>
  );
}

/** Поиск сайта: лупа внутри слева, без кнопки — срабатывает по мере ввода, по Enter — сразу. */
export function SearchField({
  value,
  onChange,
  onEnter,
  placeholder,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  /** Enter — искать, не дожидаясь задержки ввода. */
  onEnter?: (value: string) => void;
  placeholder: string;
  label: string;
}) {
  return (
    <Input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onPressEnter={onEnter ? () => onEnter(value) : undefined}
      placeholder={placeholder}
      aria-label={label}
      allowClear
      prefix={<SearchOutlined className="er-search-icon" aria-hidden />}
    />
  );
}
