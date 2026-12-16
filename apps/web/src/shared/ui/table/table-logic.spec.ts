import { describe, expect, it } from 'vitest';
import {
  clampWidth,
  initials,
  pagerItems,
  parseTableLayout,
  sameLayout,
  shownRange,
} from './table-logic.ts';

describe('shownRange', () => {
  it('считает границы текущей страницы', () => {
    expect(shownRange(1, 20, 200)).toEqual({ from: 1, to: 20 });
    expect(shownRange(3, 20, 45)).toEqual({ from: 41, to: 45 });
  });
  it('пустой список — нули', () => {
    expect(shownRange(1, 20, 0)).toEqual({ from: 0, to: 0 });
  });
  it('страница за концом списка не даёт начало больше конца', () => {
    const { from, to } = shownRange(9, 20, 45);
    expect(from).toBeLessThanOrEqual(to);
  });
});

const pages = (current: number, total: number) =>
  pagerItems(current, total).map((i) => (i.kind === 'page' ? i.page : '…'));

describe('pagerItems', () => {
  it('одна страница — без пагинатора', () => {
    expect(pagerItems(1, 1)).toEqual([]);
  });
  it('мало страниц — все номера', () => {
    expect(pages(2, 4)).toEqual([1, 2, 3, 4]);
  });
  it('много страниц — первая, окно вокруг текущей, последняя', () => {
    expect(pages(10, 20)).toEqual([1, '…', 8, 9, 10, 11, 12, '…', 20]);
  });
  it('пропуск в одну страницу показывается числом', () => {
    expect(pages(5, 20)).toEqual([1, 2, 3, 4, 5, 6, 7, '…', 20]);
  });
});

describe('parseTableLayout', () => {
  const defaults = { hidden: ['phone'], widths: {} };
  const keys = ['name', 'phone', 'status'];

  it('нет записи — умолчание', () => {
    expect(parseTableLayout(null, keys, defaults)).toBe(defaults);
  });
  it('битая запись — умолчание', () => {
    expect(parseTableLayout('{oops', keys, defaults)).toBe(defaults);
    expect(parseTableLayout('42', keys, defaults)).toBe(defaults);
  });
  it('неизвестные колонки и мусорные ширины отбрасываются, ширина зажимается', () => {
    const raw = JSON.stringify({
      hidden: ['status', 'gone', 7],
      widths: { name: 5000, phone: 'wide', gone: 100, status: 120.4 },
    });
    expect(parseTableLayout(raw, keys, defaults)).toEqual({
      hidden: ['status'],
      widths: { name: 800, status: 120 },
    });
  });
});

describe('мелочи', () => {
  it('clampWidth', () => {
    expect(clampWidth(10)).toBe(56);
    expect(clampWidth(200.6)).toBe(201);
  });
  it('sameLayout не зависит от порядка скрытых колонок', () => {
    expect(
      sameLayout(
        { hidden: ['a', 'b'], widths: { a: 1 } },
        { hidden: ['b', 'a'], widths: { a: 1 } },
      ),
    ).toBe(true);
    expect(sameLayout({ hidden: [], widths: { a: 1 } }, { hidden: [], widths: { a: 2 } })).toBe(
      false,
    );
  });
  it('initials', () => {
    expect(initials('Иванов', 'тимур', null)).toBe('ИТ');
    expect(initials('admin')).toBe('A');
  });
});
