import { describe, expect, it } from 'vitest';
import { isClipped, tipText, type ClipMetrics } from './overflow-logic.ts';

const box = (over: Partial<ClipMetrics>): ClipMetrics => ({
  textOverflow: 'ellipsis',
  lineClamp: 'none',
  scrollWidth: 100,
  clientWidth: 100,
  scrollHeight: 20,
  clientHeight: 20,
  ...over,
});

describe('isClipped', () => {
  it('многоточие и текст шире ячейки — обрезан', () => {
    expect(isClipped(box({ scrollWidth: 180 }))).toBe(true);
  });

  it('текст влез целиком — подсказки нет', () => {
    expect(isClipped(box({}))).toBe(false);
  });

  it('недолёт на пиксель браузер дорисовывает без «…» — не обрезан', () => {
    expect(isClipped(box({ scrollWidth: 101 }))).toBe(false);
  });

  it('шире, но без многоточия (обычная прокрутка, перенос) — не наш случай', () => {
    expect(isClipped(box({ textOverflow: 'clip', scrollWidth: 300 }))).toBe(false);
  });

  it('скрытый элемент (ширина 0) — не обрезан', () => {
    expect(isClipped(box({ clientWidth: 0, scrollWidth: 50 }))).toBe(false);
  });

  it('line-clamp: обрезан по высоте', () => {
    expect(
      isClipped(box({ textOverflow: 'clip', lineClamp: '2', scrollHeight: 60, clientHeight: 40 })),
    ).toBe(true);
  });

  it('line-clamp: все строки видны', () => {
    expect(isClipped(box({ lineClamp: '2', scrollHeight: 40, clientHeight: 40 }))).toBe(false);
  });
});

describe('tipText', () => {
  it('схлопывает пробелы и переносы разметки', () => {
    expect(tipText('  Иванов\n   Иван  Иванович ')).toBe('Иванов Иван Иванович');
  });

  it('пусто — подсказки нет', () => {
    expect(tipText('   ')).toBeNull();
    expect(tipText(null)).toBeNull();
  });
});
