import { describe, expect, it } from 'vitest';
import { pickActiveSection } from './use-active-section.ts';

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
