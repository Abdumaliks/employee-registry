import { describe, expect, it } from 'vitest';
import { isAtBottom, isTargetInView, pickActiveSection } from './use-active-section.ts';

describe('pickActiveSection', () => {
  it('в начале страницы активен первый раздел', () => {
    expect(pickActiveSection([200, 900, 1600], false)).toBe(0);
  });

  it('активен последний раздел, чей верх поднялся выше линии', () => {
    expect(pickActiveSection([-900, -100, 80, 700], false)).toBe(2);
  });

  it('у низа страницы активен последний раздел, даже если он не дошёл до линии', () => {
    expect(pickActiveSection([-900, -100, 300, 600], true)).toBe(3);
  });

  it('без разделов — нет активного', () => {
    expect(pickActiveSection([], false)).toBe(-1);
  });
});

describe('isAtBottom', () => {
  it('прокручено до низа', () => {
    expect(isAtBottom(800, 1200, 2000)).toBe(true);
  });

  it('не до низа', () => {
    expect(isAtBottom(800, 600, 2000)).toBe(false);
  });

  it('страница помещается в окно — это начало, а не низ', () => {
    expect(isAtBottom(1600, 0, 1600)).toBe(false);
  });
});

describe('isTargetInView', () => {
  it('раздел у верха окна (scroll-margin) или поле по центру — на месте', () => {
    expect(isTargetInView(80, 800)).toBe(true);
    expect(isTargetInView(400, 800)).toBe(true);
  });

  it('ушёл вверх или спрятан под нижней панелью — не на месте', () => {
    expect(isTargetInView(-300, 800)).toBe(false);
    expect(isTargetInView(760, 800)).toBe(false);
  });
});
