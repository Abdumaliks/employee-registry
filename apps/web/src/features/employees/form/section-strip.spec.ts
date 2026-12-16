import { describe, expect, it } from 'vitest';
import { stripScrollDelta } from './section-strip.ts';

describe('stripScrollDelta', () => {
  const strip = { left: 16, width: 358 }; // лента на телефоне 390px

  it('пункт за правым краем — сдвиг вправо до центра', () => {
    expect(stripScrollDelta(strip, { left: 330, width: 120 })).toBe(195);
  });

  it('пункт левее центра — сдвиг влево', () => {
    expect(stripScrollDelta(strip, { left: 24, width: 100 })).toBe(-121);
  });

  it('пункт уже по центру — сдвига нет', () => {
    expect(stripScrollDelta(strip, { left: 145, width: 100 })).toBe(0);
  });
});
