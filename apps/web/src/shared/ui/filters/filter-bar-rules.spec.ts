import { describe, expect, it } from 'vitest';
import {
  activeFilterCount,
  filterChipLabel,
  groupFilterMenu,
  joinFilterValueLabels,
  matchFilterMenu,
  rowFilterFields,
  shouldRenderFiltersInline,
} from './filter-bar-rules.ts';

const fields = [
  { key: 'lastName', label: 'Фамилия', group: 'Личные данные', active: true, valueLabel: 'Ив' },
  { key: 'genderId', label: 'Пол', group: 'Личные данные', active: false },
  { key: 'hasTemp', label: 'Временный пароль', group: 'Вход', active: false, flag: true },
  { key: 'bankId', label: 'Банк', group: 'Банковские реквизиты', active: false },
];

describe('FilterBar: правила', () => {
  it('до трёх фильтров — в строку, больше — в меню «+ Фильтр»', () => {
    expect(shouldRenderFiltersInline(3)).toBe(true);
    expect(shouldRenderFiltersInline(4)).toBe(false);
  });
  it('в строке — активные и только что выбранные, переключатель — только включённый', () => {
    expect(rowFilterFields(fields, ['bankId', 'hasTemp']).map((f) => f.key)).toEqual([
      'lastName',
      'bankId',
    ]);
    expect(activeFilterCount(fields)).toBe(1);
  });
  it('поиск по меню — по названию и по разделу', () => {
    expect(matchFilterMenu(fields, 'пол').map((f) => f.key)).toEqual(['genderId']);
    expect(matchFilterMenu(fields, 'банков').map((f) => f.key)).toEqual(['bankId']);
    expect(matchFilterMenu(fields, '  ')).toHaveLength(4);
  });
  it('меню по разделам — серии подряд', () => {
    expect(groupFilterMenu(fields).map((r) => [r.group, r.fields.length])).toEqual([
      ['Личные данные', 2],
      ['Вход', 1],
      ['Банковские реквизиты', 1],
    ]);
  });
  it('подписи пилюль', () => {
    expect(filterChipLabel(fields[0]!)).toBe('Фамилия: Ив');
    expect(filterChipLabel(fields[1]!)).toBe('Пол');
    expect(joinFilterValueLabels(['А', 'Б', 'В', 'Г'])).toBe('А, Б +2');
  });
});
