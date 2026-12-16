import { describe, expect, it } from 'vitest';
import { formatSheetPreview, parseExportChoice, sheetDay } from './export-logic.ts';

describe('выгрузка: выбор колонок', () => {
  const known = ['a', 'b', 'c'];
  it('нет записи или мусор — null', () => {
    expect(parseExportChoice(null, known)).toBeNull();
    expect(parseExportChoice('{', known)).toBeNull();
    expect(parseExportChoice('"a"', known)).toBeNull();
  });
  it('неизвестные колонки отбрасываются; пусто — null', () => {
    expect([...(parseExportChoice('["b","x",3]', known) ?? [])]).toEqual(['b']);
    expect(parseExportChoice('["x"]', known)).toBeNull();
  });
});

describe('выгрузка: превью ячеек', () => {
  it('дата без времени и с временем', () => {
    expect(formatSheetPreview(new Date(2003, 2, 8))).toBe('08.03.2003');
    expect(formatSheetPreview(new Date(2026, 11, 16, 10, 35))).toBe('16.12.2026 10:35');
  });
  it('пустое, число, текст', () => {
    expect(formatSheetPreview(null)).toBe('');
    expect(formatSheetPreview(12000000)).toBe((12000000).toLocaleString('ru-RU'));
    expect(formatSheetPreview('Отдел кадров')).toBe('Отдел кадров');
  });
  it('sheetDay', () => {
    expect(sheetDay('2003-03-08')?.getDate()).toBe(8);
    expect(sheetDay('08.03.2003')).toBeNull();
    expect(sheetDay(null)).toBeNull();
  });
});
