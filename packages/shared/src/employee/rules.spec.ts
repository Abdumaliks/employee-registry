import { describe, expect, it } from 'vitest';
import { createDictionaryLookup, type DictionarySet } from '../dictionaries.js';
import { makeValidEmployee, TEST_DICTIONARIES, TEST_TODAY } from '../testing/fixtures.js';
import { buildPinfl } from '../validators/pinfl.js';
import { collectRefKeys, type RuleContext } from './rules.js';
import { employeeBaseSchema } from './schema.js';
import { ctx, errorsOf, messagesOf, warningsOf } from './test-helpers.js';

const base = makeValidEmployee();
const doc = base.document;
const address = base.registrationAddress;

/** Анкета сотрудника, родившегося `birthDate`, с согласованным ПИНФЛ. */
const bornOn = (birthDate: string, gender: 'M' | 'F' = 'M') => ({
  birthDate,
  pinfl: buildPinfl(birthDate, gender),
  genderId: gender === 'M' ? 1 : 2,
});

describe('L00 — значения справочников', () => {
  it('несуществующее значение', () => {
    expect(errorsOf({ maritalStatusId: 99 })).toEqual(['L00@maritalStatusId']);
  });

  it('путь указывает на вложенное поле', () => {
    expect(errorsOf({ registrationAddress: { ...address, districtId: 99 } })).toEqual([
      'L00@registrationAddress.districtId',
    ]);
  });

  it('неактивное значение нельзя выбрать в новой анкете, но можно сохранить в старой', () => {
    const dictionaries: DictionarySet = {
      ...TEST_DICTIONARIES,
      maritalStatuses: TEST_DICTIONARIES.maritalStatuses.map((m) =>
        m.id === 2 ? { ...m, isActive: false } : m,
      ),
    };
    const context: RuleContext = {
      today: TEST_TODAY,
      dictionaries: createDictionaryLookup(dictionaries),
    };
    expect(errorsOf({}, context)).toEqual(['L00@maritalStatusId']);

    const saved = employeeBaseSchema.parse(makeValidEmployee());
    expect(errorsOf({}, { ...context, previousRefIds: collectRefKeys(saved) })).toEqual([]);
  });
});

describe('Личные данные', () => {
  it('L01 — дата рождения в будущем', () => {
    expect(errorsOf(bornOn('2027-01-01'))).toContain('L01@birthDate');
  });

  it('L01 — возраст больше 100 лет', () => {
    expect(errorsOf(bornOn('1899-12-31'))).toContain('L01@birthDate');
  });

  it('L02 — дата рождения не совпадает с ПИНФЛ (с подсказкой правильной даты)', () => {
    expect(errorsOf({ birthDate: '1995-03-16' })).toContain('L02@pinfl');
    expect(messagesOf({ birthDate: '1995-03-16' })).toContain(
      'ПИНФЛ не соответствует дате рождения: по ПИНФЛ — 15.03.1995',
    );
  });

  it('L03 — пол не совпадает с ПИНФЛ', () => {
    expect(errorsOf({ genderId: 2, middleName: 'Рустамовна' })).toContain('L03@pinfl');
  });

  it('L04 — отчество обязательно, если не отмечено «Нет отчества»', () => {
    expect(errorsOf({ middleName: '' })).toEqual(['L04@middleName']);
    expect(errorsOf({ middleName: null, noMiddleName: true })).toEqual([]);
  });

  it('L04 — отмечено «Нет отчества», но отчество заполнено', () => {
    expect(errorsOf({ noMiddleName: true })).toEqual(['L04@middleName']);
  });
});

describe('Документ', () => {
  it('L05 — пустая серия у паспорта гражданина РУз', () => {
    expect(errorsOf({ document: { ...doc, series: '' } })).toEqual(['L05@document.series']);
  });

  it('L05 — серия и номер по формату типа документа', () => {
    expect(errorsOf({ document: { ...doc, series: 'A1', number: '123456' } })).toEqual([
      'L05@document.series',
      'L05@document.number',
    ]);
  });

  it('L06 — паспорт гражданина РУз у иностранца', () => {
    expect(
      errorsOf({
        citizenshipId: 2,
        military: { statusId: null, rankId: null, ticketNumber: null },
      }),
    ).toContain('L06@document.typeId');
  });

  it('L06 — паспорт иностранца у гражданина РУз', () => {
    expect(errorsOf({ document: { ...doc, typeId: 3, series: '', number: 'X1234567' } })).toContain(
      'L06@document.typeId',
    );
  });

  it('L07 — дата выдачи в будущем', () => {
    expect(
      errorsOf({ document: { ...doc, issueDate: '2027-01-01', expiryDate: '2037-01-01' } }),
    ).toContain('L07@document.issueDate');
  });

  it('L07 — паспорт выдан раньше 16 лет', () => {
    expect(errorsOf({ document: { ...doc, issueDate: '2010-03-14' } })).toContain(
      'L07@document.issueDate',
    );
  });

  it('L07 — дата выдачи раньше рождения', () => {
    expect(errorsOf({ document: { ...doc, typeId: 2, issueDate: '1990-01-01' } })).toContain(
      'L07@document.issueDate',
    );
  });

  it('L08 — срок действия раньше даты выдачи', () => {
    expect(errorsOf({ document: { ...doc, expiryDate: '2020-05-31' } })).toContain(
      'L08@document.expiryDate',
    );
  });

  it('L08 — документ истёк к дате приёма', () => {
    expect(errorsOf({ document: { ...doc, expiryDate: '2026-11-30' } })).toContain(
      'L08@document.expiryDate',
    );
  });
});

describe('Контакты и адреса', () => {
  it('L09 — район не из выбранного региона', () => {
    expect(errorsOf({ registrationAddress: { ...address, districtId: 3 } })).toEqual([
      'L09@registrationAddress.districtId',
    ]);
  });

  it('L09 — проверяется и для фактического адреса', () => {
    expect(
      errorsOf({
        actualSameAsRegistration: false,
        actualAddress: { ...address, regionId: 2, districtId: 1 },
      }),
    ).toEqual(['L09@actualAddress.districtId']);
  });

  it('L10 — фактический адрес обязателен, если не совпадает', () => {
    expect(errorsOf({ actualSameAsRegistration: false, actualAddress: null })).toEqual([
      'L10@actualAddress',
    ]);
  });

  it('L11 — дополнительный телефон совпадает с основным (после нормализации)', () => {
    expect(errorsOf({ extraPhone: '901234567' })).toEqual(['L11@extraPhone']);
  });
});

describe('Трудоустройство', () => {
  it('L12 — на дату приёма меньше 16 лет (ст. 118)', () => {
    expect(
      errorsOf({
        ...bornOn('2010-12-02'),
        document: { ...doc, typeId: 2 },
        probationMonths: 0,
        education: [{ ...base.education[0]!, graduationYear: 2026 }],
      }),
    ).toEqual(['L12@hireDate']);
  });

  it('L12 — ровно 16 лет в день приёма допустимо', () => {
    const errors = errorsOf({
      ...bornOn('2010-12-01'),
      document: { ...doc, typeId: 2 },
      probationMonths: 0,
      education: [{ ...base.education[0]!, graduationYear: 2026 }],
    });
    expect(errors.filter((e) => e.startsWith('L12'))).toEqual([]);
  });

  it('L13 — дата договора позже даты приёма', () => {
    expect(errorsOf({ contractDate: '2026-12-02' })).toEqual(['L13@contractDate']);
  });

  it('L13 — приём больше чем через 6 месяцев', () => {
    expect(errorsOf({ hireDate: '2027-06-15', contractDate: '2026-12-01' })).toContain(
      'L13@hireDate',
    );
  });

  it('L14 — срочный договор без даты окончания', () => {
    expect(errorsOf({ contractTypeId: 2 })).toEqual(['L14@contractEndDate']);
  });

  it('L14 — срочный договор дольше 3 лет (ст. 110)', () => {
    expect(errorsOf({ contractTypeId: 2, contractEndDate: '2029-12-02' })).toEqual([
      'L14@contractEndDate',
    ]);
    expect(errorsOf({ contractTypeId: 2, contractEndDate: '2029-12-01' })).toEqual([]);
  });

  it('L14 — дата окончания раньше приёма', () => {
    expect(errorsOf({ contractTypeId: 2, contractEndDate: '2026-11-30' })).toContain(
      'L14@contractEndDate',
    );
  });

  it('L14 — у бессрочного договора нет даты окончания', () => {
    expect(errorsOf({ contractEndDate: '2027-12-01' })).toEqual(['L14@contractEndDate']);
  });

  it('L15 — испытание больше 3 месяцев для специалиста (ст. 130)', () => {
    expect(errorsOf({ probationMonths: 4 })).toEqual(['L15@probationMonths']);
  });

  it('L15 — руководителю можно до 6 месяцев', () => {
    expect(errorsOf({ positionId: 2, salary: '50000000', probationMonths: 6 })).toEqual([]);
  });

  it('L16 — испытание лицу до 18 лет (ст. 129)', () => {
    expect(
      errorsOf({
        ...bornOn('2009-06-01'),
        document: { ...doc, typeId: 2 },
        education: [{ ...base.education[0]!, graduationYear: 2025 }],
      }),
    ).toEqual(['L16@probationMonths']);
  });

  it('L16 — испытание при договоре до 6 месяцев (ст. 129)', () => {
    expect(errorsOf({ contractTypeId: 2, contractEndDate: '2027-05-31' })).toEqual([
      'L16@probationMonths',
    ]);
    expect(errorsOf({ contractTypeId: 2, contractEndDate: '2027-06-01' })).toEqual([]);
  });

  it('L17 — оклад вне вилки должности', () => {
    expect(errorsOf({ salary: '14999999.99' })).toEqual(['L17@salary']);
    expect(errorsOf({ salary: '40000000.01' })).toEqual(['L17@salary']);
    expect(errorsOf({ salary: '15000000' })).toEqual([]);
  });

  it('L18 — ставка больше допустимой для вида занятости', () => {
    expect(errorsOf({ employmentTypeId: 2 })).toEqual(['L18@workRateId']);
    expect(errorsOf({ employmentTypeId: 2, workRateId: 2 })).toEqual([]);
  });

  it('L19 — статус «Уволен» без даты и основания', () => {
    expect(errorsOf({ statusId: 2 })).toEqual(['L19@dismissalDate', 'L19@dismissalReasonId']);
  });

  it('L19 — дата увольнения у работающего', () => {
    expect(errorsOf({ dismissalDate: '2026-12-10', dismissalReasonId: 1 })).toEqual([
      'L19@dismissalDate',
      'L19@dismissalReasonId',
    ]);
  });

  it('L20 — увольнение раньше приёма или в будущем', () => {
    const dismissed = { statusId: 2, dismissalReasonId: 1 };
    expect(errorsOf({ ...dismissed, dismissalDate: '2026-11-30' })).toEqual(['L20@dismissalDate']);
    expect(errorsOf({ ...dismissed, dismissalDate: '2026-12-15' })).toEqual(['L20@dismissalDate']);
    expect(errorsOf({ ...dismissed, dismissalDate: '2026-12-14' })).toEqual([]);
  });

  it('L21 — сотрудник руководитель сам себе', () => {
    const id = '0193b0c4-1d2e-7000-8000-000000000001';
    expect(errorsOf({ managerId: id }, { ...ctx, employeeId: id })).toEqual(['L21@managerId']);
    expect(errorsOf({ managerId: id })).toEqual([]);
  });
});

describe('Образование, языки, воинский учёт, контакты, банк', () => {
  it('L22 — год окончания в будущем или слишком рано', () => {
    const ed = base.education[0]!;
    expect(errorsOf({ education: [{ ...ed, graduationYear: 2027 }] })).toEqual([
      'L22@education.0.graduationYear',
    ]);
    expect(errorsOf({ education: [{ ...ed, graduationYear: 2008 }] })).toEqual([
      'L22@education.0.graduationYear',
    ]);
  });

  it('L23 — язык указан дважды', () => {
    expect(
      errorsOf({
        languages: [
          { languageId: 1, levelId: 1 },
          { languageId: 1, levelId: 2 },
        ],
      }),
    ).toEqual(['L23@languages.1.languageId']);
  });

  it('L24 — мужчина — гражданин РУз без воинского учёта', () => {
    expect(errorsOf({ military: { statusId: null, rankId: null, ticketNumber: null } })).toEqual([
      'L24@military.statusId',
    ]);
  });

  it('L24 — для женщин воинский учёт необязателен', () => {
    expect(
      errorsOf({
        ...bornOn('1995-03-15', 'F'),
        middleName: 'Рустамовна',
        military: { statusId: null, rankId: null, ticketNumber: null },
      }),
    ).toEqual([]);
  });

  it('L25 — звание у невоеннообязанного', () => {
    expect(errorsOf({ military: { statusId: 2, rankId: 1, ticketNumber: 'AB 1' } })).toEqual([
      'L25@military.rankId',
      'L25@military.ticketNumber',
    ]);
  });

  it('L26 — телефон контактного лица — это телефон сотрудника', () => {
    expect(
      errorsOf({
        emergencyContacts: [
          { fullName: 'Каримова Нигора', relationTypeId: 1, phone: '+998901234567' },
        ],
      }),
    ).toEqual(['L26@emergencyContacts.0.phone']);
  });

  it('L27 — банк без счёта и счёт без банка', () => {
    expect(errorsOf({ bank: { bankId: 1, accountNumber: null } })).toEqual([
      'L27@bank.accountNumber',
    ]);
    expect(errorsOf({ bank: { bankId: null, accountNumber: '20206000900123456001' } })).toEqual([
      'L27@bank.bankId',
    ]);
    expect(errorsOf({ bank: { bankId: null, accountNumber: null } })).toEqual([]);
  });

  it('L28 — счёт в валюте', () => {
    expect(errorsOf({ bank: { bankId: 1, accountNumber: '20206840900123456001' } })).toEqual([
      'L28@bank.accountNumber',
    ]);
  });
});

describe('Предупреждения (не блокируют сохранение)', () => {
  it('W01 — документ истекает в течение 90 дней', () => {
    expect(warningsOf({ document: { ...doc, expiryDate: '2027-03-01' } })).toEqual([
      'W01@document.expiryDate',
    ]);
    expect(warningsOf({ document: { ...doc, expiryDate: '2027-03-15' } })).toEqual([]);
  });

  it('W01 — документ истёк после приёма', () => {
    expect(
      warningsOf({
        hireDate: '2026-01-10',
        contractDate: '2026-01-10',
        document: { ...doc, expiryDate: '2026-12-13' },
      }),
    ).toEqual(['W01@document.expiryDate']);
  });

  it('W02 — отчество не согласуется с полом', () => {
    expect(warningsOf({ middleName: 'Рустамовна' })).toEqual(['W02@middleName']);
    expect(warningsOf({ middleName: "Rustam o'g'li" })).toEqual([]);
  });

  it('W03 — приём в будущем', () => {
    expect(warningsOf({ hireDate: '2027-01-10' })).toEqual(['W03@hireDate']);
  });
});

describe('Независимость правил', () => {
  it('показывает все логические ошибки сразу, а не по одной', () => {
    expect(
      errorsOf({
        extraPhone: '+998901234567',
        contractDate: '2026-12-05',
        probationMonths: 5,
        salary: '1000000',
      }),
    ).toEqual(['L11@extraPhone', 'L13@contractDate', 'L15@probationMonths', 'L17@salary']);
  });
});
