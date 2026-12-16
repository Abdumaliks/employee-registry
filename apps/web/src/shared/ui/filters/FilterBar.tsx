import { Button, Input, Popover } from 'antd';
import { ChevronDown, Plus, RotateCcw, Search, X } from 'lucide-react';
import { useContext, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { PillsSlotContext } from '../toolbar/toolbar-theme.ts';
import {
  activeFilterCount,
  filterChipLabel,
  groupFilterMenu,
  matchFilterMenu,
  rowFilterFields,
  shouldRenderFiltersInline,
  type FilterFieldState,
} from './filter-bar-rules.ts';
import './filter-bar.css';

export type FilterField = FilterFieldState & {
  /** Сам элемент — Select, Input, DatePicker. Стоит в строке или в окне пилюли. */
  control: ReactNode;
  /** Сбросить только этот фильтр. Без него у пилюли нет ×, и сбросить её можно лишь «Сбросить». */
  onClear?: () => void;
  /** Окну нужно больше места (диапазон дат, длинный список). */
  wide?: boolean;
  /**
   * Элемент — целая панель полей (пара «от/до», список), а не одно поле: окно называет его группой,
   * а не оборачивает в `<label>` (щелчок по пустому месту label уходит в ПЕРВОЕ поле внутри).
   */
  panel?: boolean;
  /** Переключатель: щёлкается прямо в меню «+ Фильтр» (окна нет), пока включён — пилюля с ×. */
  flag?: boolean;
  /** Строка под названием в меню, пока фильтр выключен: что он делает. */
  hint?: string;
};

interface FilterBarProps {
  fields: FilterField[];
  /** Сбросить все фильтры разом. */
  onReset?: () => void;
  /** Держать фильтры за кнопкой «+ Фильтр», даже если их не больше трёх. */
  collapse?: boolean;
  /** Строк при текущих фильтрах: кнопка окна читается «Показать N». */
  resultCount?: number;
}

/** Название пункта меню и строка под ним: значение фильтра или подсказка. */
const menuItemText = (field: FilterField) => {
  const sub = field.active ? field.valueLabel : field.hint;
  return (
    <span className="er-filter-menu-text">
      <b>{field.label}</b>
      {sub ? <i data-active={field.active}>{sub}</i> : null}
    </span>
  );
};

/**
 * Одна панель фильтров на всё приложение — перенос `FilterBar` sarbon-frontend (а тот — фильтр-бара CRM).
 *
 * До трёх фильтров — обычная строка. Больше — пунктирная «+ Фильтр» открывает меню всех фильтров с
 * поиском (здесь — ещё и по разделам); переключатель щёлкается прямо там, любой другой фильтр встаёт в
 * строку пилюлей и открывает своё окошко под ней (элемент, «Убрать фильтр», «Показать»). Фильтр со
 * значением стоит в строке всегда. Боковой шторки нет: она закрывала список, который фильтры сужают.
 * Состоянием владеет страница; здесь — только то, как оно показано.
 */
export function FilterBar({ fields, onReset, collapse = false, resultCount }: FilterBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuQuery, setMenuQuery] = useState('');
  const [openKey, setOpenKey] = useState<string | null>(null);
  // Выбран в меню, но ещё не задан: пилюля должна остаться, иначе её окно исчезнет из-под руки.
  const [added, setAdded] = useState<string[]>([]);
  const pillsSlot = useContext(PillsSlotContext);
  const activeCount = activeFilterCount(fields);
  // Всё сброшено мимо этой панели («Сбросить фильтры» пустой таблицы): пустые пилюли уходят тоже —
  // но не пока открыто окно, там человек в процессе правки.
  const [prevActiveCount, setPrevActiveCount] = useState(activeCount);
  if (prevActiveCount !== activeCount) {
    setPrevActiveCount(activeCount);
    if (activeCount === 0 && prevActiveCount > 0 && openKey === null) setAdded([]);
  }

  if (!fields.length) return null;

  if (!collapse && shouldRenderFiltersInline(fields.length)) {
    return (
      <div className="er-filter-inline">
        {fields.map((field) => (
          <div key={field.key} className="er-filter-inline-item">
            {field.flag ? (
              <label className="er-filter-flag">
                {field.control}
                <span>{field.label}</span>
              </label>
            ) : (
              field.control
            )}
          </div>
        ))}
        {activeCount > 0 && onReset ? (
          <Button
            type="text"
            size="small"
            icon={<RotateCcw size={16} aria-hidden />}
            onClick={onReset}
          >
            Сбросить
          </Button>
        ) : null}
      </div>
    );
  }

  // Только ключи, которые ещё есть: вкладка может дать панели другой набор фильтров.
  const liveAdded = added.filter((key) => fields.some((field) => field.key === key));
  const rowFields = rowFilterFields(fields, liveAdded);
  const menuRuns = groupFilterMenu(matchFilterMenu(fields, menuQuery));
  const inRow = new Set(rowFields.map((field) => field.key));
  const showLabel = resultCount === undefined ? 'Показать' : `Показать ${resultCount}`;

  const closeMenu = () => {
    setMenuOpen(false);
    setMenuQuery('');
  };
  const removeFromRow = (field: FilterField) => {
    setAdded((current) => current.filter((key) => key !== field.key));
    setOpenKey((current) => (current === field.key ? null : current));
    if (field.active) field.onClear?.();
  };
  const pick = (field: FilterField) => {
    setAdded((current) => (current.includes(field.key) ? current : [...current, field.key]));
    closeMenu();
    setOpenKey(field.key);
  };
  const resetAll = () => {
    setAdded([]);
    setOpenKey(null);
    onReset?.();
  };

  const renderPill = (field: FilterField) => {
    const removable = Boolean(field.onClear) || !field.active;
    const removeButton = removable ? (
      <button
        type="button"
        className="er-pill-remove"
        aria-label={`Убрать фильтр «${field.label}»`}
        title="Убрать фильтр"
        onClick={(event) => {
          // Пилюля сама открывает окно; крестик — нет.
          event.stopPropagation();
          removeFromRow(field);
        }}
      >
        <X size={14} aria-hidden />
      </button>
    ) : null;

    if (field.flag) {
      return (
        <span
          key={field.key}
          className="er-pill"
          data-active={field.active}
          data-filter-pill={field.key}
          title={field.label}
        >
          <span className="er-pill-text">{field.label}</span>
          {removeButton}
        </span>
      );
    }

    const open = openKey === field.key;
    const chipLabel = filterChipLabel(field);
    return (
      <Popover
        key={field.key}
        open={open}
        onOpenChange={(next) => {
          // Открытое окно держит пилюлю: значение, сброшенное здесь посреди правки, не уносит окно.
          if (next)
            setAdded((current) =>
              current.includes(field.key) ? current : [...current, field.key],
            );
          setOpenKey(next ? field.key : null);
        }}
        trigger="click"
        placement="bottomLeft"
        arrow={false}
        destroyOnHidden
        styles={{ container: { padding: 0, borderRadius: 12 } }}
        content={
          <div
            role="dialog"
            aria-label={field.label}
            className="er-filter-window"
            data-wide={field.wide ? 'true' : undefined}
          >
            {field.panel ? (
              <div role="group" aria-label={field.label} className="er-filter-window-body">
                <span className="er-filter-window-title">{field.label}</span>
                {field.control}
              </div>
            ) : (
              <label className="er-filter-window-body">
                <span className="er-filter-window-title">{field.label}</span>
                {field.control}
              </label>
            )}
            <div className="er-filter-window-foot">
              {removable ? (
                <Button
                  type="link"
                  style={{ paddingInline: 4 }}
                  onClick={() => removeFromRow(field)}
                >
                  Убрать фильтр
                </Button>
              ) : null}
              <span style={{ flex: 1 }} />
              <Button type="primary" onClick={() => setOpenKey(null)}>
                {showLabel}
              </Button>
            </div>
          </div>
        }
      >
        <span
          className="er-pill"
          data-active={field.active}
          data-open={open}
          data-filter-pill={field.key}
        >
          <button
            type="button"
            className="er-pill-button"
            aria-haspopup="dialog"
            aria-expanded={open}
            title={chipLabel}
          >
            <span className="er-pill-text">{chipLabel}</span>
            <ChevronDown size={14} className="er-pill-chevron" aria-hidden />
          </button>
          {removeButton}
        </span>
      </Popover>
    );
  };

  const showReset =
    (activeCount > 0 && Boolean(onReset)) || rowFields.some((field) => !field.active);
  const pills =
    rowFields.length || showReset ? (
      <div className="er-filter-pills" data-filter-pills>
        {rowFields.map(renderPill)}
        {showReset ? (
          <Button
            type="text"
            size="small"
            icon={<RotateCcw size={16} aria-hidden />}
            onClick={resetAll}
          >
            Сбросить
          </Button>
        ) : null}
      </div>
    ) : null;

  return (
    <div className="er-filter-bar">
      <Popover
        open={menuOpen}
        onOpenChange={(next) => (next ? setMenuOpen(true) : closeMenu())}
        trigger="click"
        placement="bottomLeft"
        arrow={false}
        destroyOnHidden
        styles={{ container: { padding: 0, borderRadius: 12 } }}
        content={
          <div role="dialog" aria-label="Добавить фильтр" className="er-filter-menu">
            <div className="er-filter-menu-search">
              <Input
                autoFocus
                allowClear
                value={menuQuery}
                onChange={(event) => setMenuQuery(event.target.value)}
                prefix={<Search size={16} className="er-search-icon" aria-hidden />}
                placeholder="Найти фильтр"
                aria-label="Найти фильтр"
                style={{ borderRadius: 999 }}
              />
            </div>
            <div className="er-filter-menu-list">
              {menuRuns.length ? (
                menuRuns.map((run, index) => (
                  <div
                    key={`${run.group ?? ''}:${index}`}
                    role={run.group ? 'group' : undefined}
                    aria-label={run.group}
                  >
                    {run.group ? <div className="er-filter-menu-group">{run.group}</div> : null}
                    {run.fields.map((field) =>
                      field.flag ? (
                        // <label>: щелчок по названию доходит до переключателя внутри.
                        <label
                          key={field.key}
                          className="er-filter-menu-item"
                          data-filter-menu-item={field.key}
                        >
                          {menuItemText(field)}
                          {field.control}
                        </label>
                      ) : (
                        <button
                          key={field.key}
                          type="button"
                          className="er-filter-menu-item"
                          data-filter-menu-item={field.key}
                          onClick={() => pick(field)}
                        >
                          {menuItemText(field)}
                          {inRow.has(field.key) ? (
                            <span className="er-filter-menu-inrow">в строке</span>
                          ) : null}
                        </button>
                      ),
                    )}
                  </div>
                ))
              ) : (
                <div className="er-filter-menu-empty">Такого фильтра нет</div>
              )}
            </div>
          </div>
        }
      >
        {/* Пунктирная пилюля читается как «добавить фильтр»; заданные стоят строкой залитыми пилюлями. */}
        <Button
          variant="dashed"
          color="default"
          shape="round"
          icon={<Plus size={16} aria-hidden />}
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
        >
          Фильтр
          {activeCount > 0 ? <span className="er-filter-count">{activeCount}</span> : null}
        </Button>
      </Popover>

      {/* В тулбаре страницы пилюли уходят на строку под ним (PillsSlotContext). */}
      {pillsSlot && pills ? createPortal(pills, pillsSlot) : pills}
    </div>
  );
}
