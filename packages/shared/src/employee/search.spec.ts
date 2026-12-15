import { describe, expect, it } from 'vitest';
import {
  EMPLOYEE_FILTERS,
  EMPLOYEE_SORTS,
  employeeSearchQuerySchema,
  normalizeExactFilter,
  SENSITIVE_FILTERS,
  SORT_KEYS,
} from './search.js';

describe('параметры поиска', () => {
  it('список сортировок полный', () => {
    expect([...SORT_KEYS].toSorted((a, b) => a.localeCompare(b))).toEqual(
      Object.keys(EMPLOYEE_SORTS).toSorted(),
    );
  });

  it('имена фильтров уникальны', () => {
    const names = EMPLOYEE_FILTERS.map((f) => f.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('разбирает фильтры всех видов', () => {
    const result = employeeSearchQuerySchema.parse({
      q: ' Каримов ',
      lastName: 'кар',
      statusId: ['1', '2,3'],
      birthDateFrom: '1990-01-01',
      salaryMax: '30000000',
      isDismissed: 'false',
      sort: 'hireDate',
      order: 'desc',
      limit: '50',
    });
    expect(result).toMatchObject({
      q: 'Каримов',
      lastName: 'кар',
      statusId: [1, 2, 3],
      birthDateFrom: '1990-01-01',
      salaryMax: '30000000',
      isDismissed: false,
      sort: 'hireDate',
      order: 'desc',
      limit: 50,
    });
  });

  it.each<[Record<string, string>, string]>([
    [{ unknownField: 'x' }, 'неизвестный параметр'],
    [{ statusId: '1;DROP TABLE' }, 'не число в списке id'],
    [{ birthDateFrom: '01.01.1990' }, 'дата не в ISO'],
    [{ limit: '1000' }, 'слишком большая страница'],
    [{ sort: 'password_hash' }, 'сортировка не из списка'],
    [{ lastName: 'к' }, 'слишком короткий текст'],
  ])('%j — отклоняется (%s)', (query) => {
    expect(employeeSearchQuerySchema.safeParse(query).success).toBe(false);
  });

  it('защищённые фильтры отмечены', () => {
    expect([...SENSITIVE_FILTERS].toSorted()).toEqual(
      ['bankAccount', 'documentNumber', 'documentSeries', 'inn', 'pinfl', 'salary'].toSorted(),
    );
  });

  it('точные значения нормализуются так же, как при сохранении', () => {
    expect(normalizeExactFilter('mobilePhone', '90 123-45-67')).toBe('+998901234567');
    expect(normalizeExactFilter('pinfl', '3150 3951 2345 67')).toBe('31503951234567');
    expect(normalizeExactFilter('documentSeries', 'aa ')).toBe('AA');
  });
});
