import { describe, expect, it } from 'vitest';
import { readFilters } from './filter-params.ts';

describe('readFilters', () => {
  const params = new URLSearchParams('lastName=Ив&salaryMin=5000000&pinfl=123&q=x&sort=hireDate');

  it('берёт только параметры фильтров', () => {
    expect(readFilters(params)).toEqual({ lastName: 'Ив', salaryMin: '5000000', pinfl: '123' });
  });

  it('без права на защищённые данные их фильтры отбрасываются', () => {
    expect(readFilters(params, false)).toEqual({ lastName: 'Ив' });
  });
});
