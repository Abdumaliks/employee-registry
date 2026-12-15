import { describe, expect, it } from 'vitest';
import {
  EMPLOYEE_FILTERS,
  employeeSearchQuerySchema,
  normalizeExactFilter,
  SENSITIVE_FILTERS,
} from './search.js';

describe('параметры поиска', () => {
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

  it.each<{ query: Record<string, string>; reason: string }>([
    { query: { unknownField: 'x' }, reason: 'неизвестный параметр' },
    { query: { statusId: '1;DROP TABLE' }, reason: 'не число в списке id' },
    { query: { birthDateFrom: '01.01.1990' }, reason: 'дата не в ISO' },
    { query: { limit: '1000' }, reason: 'слишком большая страница' },
    { query: { sort: 'password_hash' }, reason: 'сортировка не из списка' },
    { query: { lastName: 'к' }, reason: 'слишком короткий текст' },
  ])('$query — отклоняется ($reason)', ({ query }) => {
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
