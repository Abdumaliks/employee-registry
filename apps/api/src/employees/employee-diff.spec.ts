import { employeeBaseSchema } from '@employee-registry/shared';
import { makeValidEmployee } from '@employee-registry/shared/testing';
import { diffEmployees } from './employee-diff.js';

const base = employeeBaseSchema.parse(makeValidEmployee());

describe('diffEmployees', () => {
  it('нет изменений — пустой результат', () => {
    expect(diffEmployees(base, base)).toEqual({});
  });

  it('изменённые поля, включая вложенные и массивы', () => {
    const changed = employeeBaseSchema.parse(
      makeValidEmployee({
        salary: '30000000',
        registrationAddress: { ...makeValidEmployee().registrationAddress, house: '15' },
        languages: [{ languageId: 1, levelId: 1 }],
      }),
    );
    expect(diffEmployees(base, changed)).toEqual({
      salary: { from: '25000000.00', to: '30000000.00' },
      'registrationAddress.house': { from: '12', to: '15' },
      'languages.1.languageId': { from: 2, to: null },
      'languages.1.levelId': { from: 2, to: null },
    });
  });

  it('порядок языков не считается изменением: в БД он не хранится', () => {
    const reordered = { ...base, languages: base.languages.toReversed() };
    expect(base.languages.length).toBeGreaterThan(1);
    expect(diffEmployees(base, reordered)).toEqual({});
  });

  it('значения защищённых полей не попадают в журнал', () => {
    const changed = employeeBaseSchema.parse(
      makeValidEmployee({ document: { ...makeValidEmployee().document, number: '7654321' } }),
    );
    expect(diffEmployees(base, changed)).toEqual({
      'document.number': { from: '[изменено]', to: '[изменено]' },
    });
  });

  it('при создании — все заполненные поля', () => {
    const created = diffEmployees(null, base);
    expect(created['lastName']).toEqual({ from: null, to: 'Каримов' });
    expect(created['pinfl']).toEqual({ from: null, to: '[изменено]' });
  });
});
