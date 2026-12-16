import { describe, expect, it } from 'vitest';
import {
  dateConditionRange,
  dateTree,
  foundValues,
  matchNumber,
  matchText,
  matchTextConditions,
  periodOf,
  periodRange,
  rangeCondition,
  selectionOnOk,
  type FilterOption,
} from './funnel-logic.ts';

// 16.12.2026 — среда.
const TODAY = '2026-12-16';

describe('периоды дат', () => {
  it.each([
    ['today', '2026-12-16', '2026-12-16'],
    ['yesterday', '2026-12-15', '2026-12-15'],
    ['tomorrow', '2026-12-17', '2026-12-17'],
    ['thisWeek', '2026-12-14', '2026-12-20'],
    ['lastWeek', '2026-12-07', '2026-12-13'],
    ['nextWeek', '2026-12-21', '2026-12-27'],
    ['thisMonth', '2026-12-01', '2026-12-31'],
    ['lastMonth', '2026-11-01', '2026-11-30'],
    ['nextMonth', '2027-01-01', '2027-01-31'],
    ['thisQuarter', '2026-10-01', '2026-12-31'],
    ['lastQuarter', '2026-07-01', '2026-09-30'],
    ['nextQuarter', '2027-01-01', '2027-03-31'],
    ['thisYear', '2026-01-01', '2026-12-31'],
    ['lastYear', '2025-01-01', '2025-12-31'],
    ['nextYear', '2027-01-01', '2027-12-31'],
    ['yearToDate', '2026-01-01', '2026-12-16'],
  ] as const)('%s: %s – %s', (period, from, to) => {
    expect(periodRange(period, TODAY)).toEqual({ from, to });
  });

  it('диапазон узнаётся как период', () => {
    expect(periodOf({ from: '2026-12-01', to: '2026-12-31' }, TODAY)).toBe('thisMonth');
    expect(periodOf({ from: '2026-12-02', to: '2026-12-31' }, TODAY)).toBeNull();
  });
});

describe('условия над датой', () => {
  it('«до» и «после» — строго, «между» — включительно в любом порядке', () => {
    expect(dateConditionRange({ op: 'before', a: '2026-01-10', b: null })).toEqual({
      from: null,
      to: '2026-01-09',
    });
    expect(dateConditionRange({ op: 'after', a: '2026-01-10', b: null })).toEqual({
      from: '2026-01-11',
      to: null,
    });
    expect(dateConditionRange({ op: 'between', a: '2026-02-01', b: '2026-01-01' })).toEqual({
      from: '2026-01-01',
      to: '2026-02-01',
    });
  });

  it('диапазон превращается обратно в то же условие', () => {
    for (const c of [
      { op: 'equals', a: '2026-03-01', b: null },
      { op: 'before', a: '2026-03-01', b: null },
      { op: 'after', a: '2026-03-01', b: null },
      { op: 'between', a: '2026-03-01', b: '2026-03-05' },
    ] as const) {
      expect(rangeCondition(dateConditionRange(c))).toEqual(c);
    }
  });
});

describe('текстовые условия', () => {
  it.each([
    ['Иванов', 'equals', 'иванов', true],
    ['Иванов', 'notEquals', 'иванов', false],
    ['Иванов', 'begins', 'ИВА', true],
    ['Иванов', 'ends', 'нов', true],
    ['Иванов', 'contains', 'ван', true],
    ['Иванов', 'notContains', 'ван', false],
    ['Ёлкин', 'begins', 'елк', true],
    ['Иванов', 'equals', 'И*в', true],
    ['Иванов', 'equals', 'Ив?нов', true],
    ['a.b', 'contains', '.', true],
    ['ab', 'contains', '.', false],
  ] as const)('«%s» %s «%s» → %s', (cell, op, value, expected) => {
    expect(matchText(cell, { op, value })).toBe(expected);
  });

  it('два условия: И / ИЛИ; пустое второе не мешает', () => {
    const first = { op: 'begins', value: 'ив' } as const;
    const second = { op: 'ends', value: 'ова' } as const;
    expect(matchTextConditions('Иванов', { first, second, join: 'and' })).toBe(false);
    expect(matchTextConditions('Иванов', { first, second, join: 'or' })).toBe(true);
    expect(
      matchTextConditions('Иванов', { first, second: { op: 'ends', value: ' ' }, join: 'and' }),
    ).toBe(true);
  });
});

describe('числовые условия', () => {
  it('между — включительно, границы в любом порядке', () => {
    expect(matchNumber(3, { op: 'between', a: 5, b: 1 })).toBe(true);
    expect(matchNumber(0, { op: 'gt', a: 0, b: null })).toBe(false);
    expect(matchNumber(0, { op: 'ge', a: 0, b: null })).toBe(true);
  });
});

describe('список значений', () => {
  const options: FilterOption[] = [
    { value: 'a', text: 'Кадровик' },
    { value: 'b', text: 'Администратор' },
    { value: 'c', text: 'Наблюдатель' },
  ];

  it('поиск — «содержит», со звёздочкой — по шаблону', () => {
    expect(foundValues(options, 'адм')).toEqual(['b']);
    expect(foundValues(options, '*тель')).toEqual(['c']);
    expect(foundValues(options, '')).toEqual(['a', 'b', 'c']);
  });

  it('OK при поиске берёт найденное; «добавить в фильтр» — к прежнему выбору', () => {
    const base = { draft: new Set(['b']), visible: ['b'], searching: true, previous: ['a'] };
    expect(selectionOnOk({ ...base, addToFilter: false })).toEqual(['b']);
    expect(selectionOnOk({ ...base, addToFilter: true })).toEqual(['a', 'b']);
    expect(selectionOnOk({ ...base, searching: false, addToFilter: false })).toEqual(['b']);
  });

  it('даты — деревом «год → месяц → день» с числом строк; пустые — отдельно', () => {
    const tree = dateTree(['2026-12-15', '2026-12-15', '2026-11-03', null], 'Нет даты');
    expect(tree.map((o) => o.text)).toEqual(['2026', 'Нет даты']);
    expect(tree[0]?.children?.map((m) => m.text)).toEqual(['Декабрь', 'Ноябрь']);
    expect(tree[0]?.children?.[0]?.children).toEqual([
      { value: '2026-12-15', text: '15', count: 2 },
    ]);
  });
});
