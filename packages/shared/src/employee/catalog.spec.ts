import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EMPLOYEE_RULES } from './catalog.js';

describe('каталог правил', () => {
  const ids = EMPLOYEE_RULES.map((r) => r.id);

  it('номера правил уникальны', () => {
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('каждое правило из кода описано в каталоге, и наоборот', () => {
    const source = readFileSync(new URL('./rules.ts', import.meta.url), 'utf8');
    const used = new Set(source.match(/'[LW]\d{2}'/g)?.map((m) => m.slice(1, -1)));
    const catalogued = new Set(ids.filter((id) => /^[LW]/.test(id)));
    expect([...used].toSorted()).toEqual([...catalogued].toSorted());
  });
});
