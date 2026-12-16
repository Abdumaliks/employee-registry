/**
 * Сквозные тесты API анкет: четыре функции задания (сохранение, поиск по любому
 * параметру, просмотр, изменение) и всё, что делает их надёжными.
 */
import {
  buildPinfl,
  EMPLOYEE_FILTERS,
  type DictionarySet,
  type EmployeeFilterName,
  type EmployeeFormValues,
  type EmployeeView,
} from '@employee-registry/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { seedDemoEmployees } from '../src/database/seed/seed-demo.js';
import { PASSWORDS, startStack, type TestStack } from './support/app.js';

let stack: TestStack;
let http: App;
let hr: Record<string, string>;
let viewer: Record<string, string>;
let dict: DictionarySet;

async function authHeader(username: keyof typeof PASSWORDS): Promise<Record<string, string>> {
  const res = await request(http)
    .post('/api/v1/auth/login')
    .send({ username, password: PASSWORDS[username] })
    .expect(200);
  return { Authorization: `Bearer ${res.body.accessToken as string}` };
}

function id(name: keyof DictionarySet, code: string): number {
  const items: readonly { id: number; code: string }[] = dict[name];
  const item = items.find((i) => i.code === code);
  if (!item) throw new Error(`Нет ${name}.${code}`);
  return item.id;
}

/** Анкета, в которой заполнены все необязательные реквизиты, — для проверки каждого фильтра. */
function fullEmployee(managerId: string): EmployeeFormValues {
  const birthDate = '1988-07-04';
  const bukhara = id('regions', '1706');
  const bukharaDistrict = dict.districts.find((d) => d.regionId === bukhara)!.id;
  const tashkent = id('regions', '1726');
  return {
    lastName: 'Тестова',
    firstName: 'Нодира',
    middleName: 'Рустамовна',
    noMiddleName: false,
    birthDate,
    genderId: id('genders', 'F'),
    citizenshipId: id('countries', 'UZ'),
    birthCountryId: id('countries', 'UZ'),
    birthPlace: 'город Бухара',
    maritalStatusId: id('maritalStatuses', 'MARRIED'),
    childrenCount: 2,
    pinfl: buildPinfl(birthDate, 'F', '777', '777'),
    inn: '412345678',
    document: {
      typeId: id('documentTypes', 'UZ_ID_CARD'),
      series: 'AZ',
      number: '7777777',
      issueDate: '2022-01-10',
      expiryDate: '2032-01-09',
      issuedBy: 'Бухарский городской отдел внутренних дел',
    },
    mobilePhone: '+998 99 555-11-22',
    extraPhone: '+998 71 555-11-22',
    personalEmail: 'nodira.test@example.com',
    workEmail: 'n.test@example.com',
    registrationAddress: {
      regionId: bukhara,
      districtId: bukharaDistrict,
      street: 'улица Тестовая',
      house: '7',
      apartment: '21',
      postalCode: '200100',
    },
    actualSameAsRegistration: false,
    actualAddress: {
      regionId: tashkent,
      districtId: id('districts', '1726266'),
      street: 'проспект Проверочный',
      house: '3',
      apartment: '9',
      postalCode: '100084',
    },
    departmentId: id('departments', 'IT_DEV'),
    positionId: id('positions', 'SENIOR_DEVELOPER'),
    employmentTypeId: id('employmentTypes', 'MAIN'),
    contractTypeId: id('contractTypes', 'FIXED_TERM'),
    contractNumber: 'ТД-ПОЛНАЯ/1',
    contractDate: '2024-03-01',
    hireDate: '2024-03-01',
    contractEndDate: '2027-02-28',
    probationMonths: 2,
    salary: '27 500 000',
    workRateId: id('workRates', 'R100'),
    workScheduleId: id('workSchedules', 'FLEXIBLE'),
    managerId,
    statusId: id('employeeStatuses', 'DISMISSED'),
    dismissalDate: '2026-11-30',
    dismissalReasonId: id('dismissalReasons', 'EMPLOYEE_INITIATIVE'),
    education: [
      {
        levelId: id('educationLevels', 'HIGHER_MASTER'),
        institution: 'Бухарский государственный университет',
        specialty: 'Прикладная математика',
        graduationYear: 2011,
        diplomaNumber: 'M 7654321',
      },
    ],
    languages: [
      { languageId: id('languages', 'uz'), levelId: id('languageLevels', 'NATIVE') },
      { languageId: id('languages', 'en'), levelId: id('languageLevels', 'B2') },
    ],
    military: {
      statusId: id('militaryStatuses', 'RESERVIST'),
      rankId: id('militaryRanks', 'LIEUTENANT'),
      ticketNumber: 'AB 7777777',
    },
    emergencyContacts: [
      {
        fullName: 'Тестова Мадина',
        relationTypeId: id('relationTypes', 'SISTER'),
        phone: '+998 93 555-11-22',
      },
    ],
    bank: { bankId: dict.banks[0]!.id, accountNumber: '20206000512345678901' },
    note: 'Полная тестовая анкета',
  };
}

let manager: { id: string };
let full: { id: string; personnelNumber: string; values: EmployeeFormValues };

beforeAll(async () => {
  stack = await startStack({ LOGIN_RATE_LIMIT_PER_IP: '1000', LOGIN_RATE_LIMIT_PER_USER: '1000' });
  http = stack.app.getHttpServer();
  await seedDemoEmployees(stack.owner);
  hr = await authHeader('kadrovik');
  viewer = await authHeader('viewer');
  dict = (await request(http).get('/api/v1/dictionaries').set(hr).expect(200))
    .body as DictionarySet;
  const active = await request(http)
    .get('/api/v1/employees')
    .query({ isDismissed: 'false', limit: '1' })
    .set(hr)
    .expect(200);
  manager = active.body.items[0];

  const values = fullEmployee(manager.id);
  const created = await request(http).post('/api/v1/employees').set(hr).send(values).expect(201);
  full = { id: created.body.id, personnelNumber: created.body.personnelNumber, values };
});

afterAll(async () => {
  await stack?.close();
});

beforeEach(async () => {
  await stack.redis
    .executeCliCmd('EVAL', [
      "for _, k in ipairs(redis.call('KEYS', 'throttle:*')) do redis.call('DEL', k) end",
      '0',
    ])
    .catch(() => undefined);
});

describe('Сохранение', () => {
  it('создаёт анкету: 201, Location, табельный номер, версия 1', async () => {
    const res = await request(http).get(`/api/v1/employees/${full.id}`).set(hr).expect(200);
    expect(full.personnelNumber).toBe('000201');
    expect(res.body.version).toBe(1);
    expect(res.headers['etag']).toBe('"1"');
  });

  it('данные сохраняются нормализованными и читаются без искажений', async () => {
    const view = (await request(http).get(`/api/v1/employees/${full.id}`).set(hr).expect(200))
      .body as EmployeeView;
    expect(view.data).toMatchObject({
      lastName: 'Тестова',
      birthDate: '1988-07-04',
      mobilePhone: '+998995551122',
      salary: '27500000.00',
      contractEndDate: '2027-02-28',
      document: { series: 'AZ', number: '7777777', issueDate: '2022-01-10' },
      actualAddress: { street: 'проспект Проверочный', postalCode: '100084' },
      languages: full.values.languages,
      bank: { accountNumber: '20206000512345678901' },
    });
    expect(view.createdBy?.fullName).toBe('Специалист отдела кадров');
  });

  it('ошибки формата и логики — 400 со списком по полям', async () => {
    const res = await request(http)
      .post('/api/v1/employees')
      .set(hr)
      .send({ ...fullEmployee(manager.id), pinfl: '123', lastName: '' })
      .expect(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
    expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(
      expect.arrayContaining(['pinfl', 'lastName']),
    );
  });

  it('логический контроль на сервере — тот же, что в форме', async () => {
    const res = await request(http)
      .post('/api/v1/employees')
      .set(hr)
      .send({ ...fullEmployee(manager.id), probationMonths: 5 })
      .expect(400);
    expect(res.body.errors).toContainEqual(
      expect.objectContaining({ field: 'probationMonths', code: 'L15' }),
    );
  });

  it('дубли — 409 со всеми конфликтующими полями сразу (S01, S03, S04)', async () => {
    const res = await request(http)
      .post('/api/v1/employees')
      .set(hr)
      .send(fullEmployee(manager.id))
      .expect(409);
    expect(res.body.code).toBe('DUPLICATE');
    const codes = res.body.errors.map((e: { code: string }) => e.code);
    expect(codes).toEqual(expect.arrayContaining(['S01', 'S02', 'S03', 'S04', 'S05', 'S06']));
  });

  it('руководитель должен существовать и работать (S07)', async () => {
    const res = await request(http)
      .post('/api/v1/employees')
      .set(hr)
      .send({ ...uniqueVariant(), managerId: full.id })
      .expect(422);
    expect(res.body.errors).toContainEqual(
      expect.objectContaining({ field: 'managerId', code: 'S07' }),
    );
  });

  it('Idempotency-Key: повтор запроса возвращает ту же анкету, а не создаёт вторую', async () => {
    const body = uniqueVariant('2');
    const key = 'retry-key-0001-abcdef';
    const first = await request(http)
      .post('/api/v1/employees')
      .set(hr)
      .set('Idempotency-Key', key)
      .send(body)
      .expect(201);
    const second = await request(http)
      .post('/api/v1/employees')
      .set(hr)
      .set('Idempotency-Key', key)
      .send(body)
      .expect(201);
    expect(second.body.id).toBe(first.body.id);
  });

  it('наблюдатель не может создавать анкеты', async () => {
    await request(http).post('/api/v1/employees').set(viewer).send(uniqueVariant('3')).expect(403);
  });
});

/** Вариант полной анкеты с другими уникальными реквизитами. */
function uniqueVariant(n = '1'): EmployeeFormValues {
  const base = fullEmployee(manager.id);
  const birthDate = `1990-01-1${n}`;
  return {
    ...base,
    birthDate,
    pinfl: buildPinfl(birthDate, 'F', '555', `55${n}`),
    inn: `41234560${n}`,
    mobilePhone: `+99899555330${n}`,
    personalEmail: `variant${n}@example.com`,
    workEmail: null,
    contractNumber: `ТД-ВАРИАНТ/${n}`,
    document: { ...base.document, number: `660000${n}` },
    statusId: id('employeeStatuses', 'ACTIVE'),
    dismissalDate: null,
    dismissalReasonId: null,
  };
}

describe('Изменение', () => {
  let target: { id: string; version: number };

  beforeAll(async () => {
    const created = await request(http)
      .post('/api/v1/employees')
      .set(hr)
      .send(uniqueVariant('4'))
      .expect(201);
    target = { id: created.body.id, version: created.body.version };
  });

  it('с актуальной версией — 200 и новая версия', async () => {
    const res = await request(http)
      .put(`/api/v1/employees/${target.id}`)
      .set(hr)
      .set('If-Match', `"${target.version}"`)
      .send({ ...uniqueVariant('4'), salary: '30000000' })
      .expect(200);
    expect(res.body.version).toBe(target.version + 1);
    target.version = res.body.version;
  });

  it('без If-Match — 428', async () => {
    const res = await request(http)
      .put(`/api/v1/employees/${target.id}`)
      .set(hr)
      .send(uniqueVariant('4'))
      .expect(428);
    expect(res.body.code).toBe('PRECONDITION_REQUIRED');
  });

  it('устаревшая версия — 409, чужие изменения не затираются', async () => {
    const res = await request(http)
      .put(`/api/v1/employees/${target.id}`)
      .set(hr)
      .set('If-Match', '"1"')
      .send({ ...uniqueVariant('4'), salary: '15000000' })
      .expect(409);
    expect(res.body.code).toBe('VERSION_CONFLICT');
    const view = await request(http).get(`/api/v1/employees/${target.id}`).set(hr);
    expect(view.body.data.salary).toBe('30000000.00');
  });

  it('два одновременных изменения одной версии: одно проходит, второе — 409', async () => {
    const send = (salary: string) =>
      request(http)
        .put(`/api/v1/employees/${target.id}`)
        .set(hr)
        .set('If-Match', `"${target.version}"`)
        .send({ ...uniqueVariant('4'), salary });
    const results = await Promise.all([send('20000000'), send('21000000')]);
    expect(results.map((r) => r.status).toSorted((a, b) => a - b)).toEqual([200, 409]);
    target.version += 1;
  });

  it('руководителем нельзя назначить подчинённого (цикл)', async () => {
    const sub = await request(http)
      .post('/api/v1/employees')
      .set(hr)
      .send({ ...uniqueVariant('5'), managerId: target.id })
      .expect(201);
    const res = await request(http)
      .put(`/api/v1/employees/${target.id}`)
      .set(hr)
      .set('If-Match', `"${target.version}"`)
      .send({ ...uniqueVariant('4'), managerId: sub.body.id })
      .expect(422);
    expect(res.body.errors[0].message).toMatch(/подчинён/);
  });

  it('история: кто, когда и что изменил; защищённые значения скрыты', async () => {
    const res = await request(http)
      .get(`/api/v1/employees/${target.id}/history`)
      .set(hr)
      .expect(200);
    expect(res.body[0].action).toBe('EMPLOYEE_UPDATE');
    expect(res.body[0].user.fullName).toBe('Специалист отдела кадров');
    // История — от новых к старым: первое изменение оклада — последнее в списке.
    const salaryChanges = res.body.filter(
      (h: { action: string; changes: Record<string, unknown> }) =>
        h.action === 'EMPLOYEE_UPDATE' && 'salary' in h.changes,
    );
    expect(salaryChanges.at(-1).changes.salary).toEqual({ from: '27500000.00', to: '30000000.00' });
    const created = res.body.at(-1);
    expect(created.action).toBe('EMPLOYEE_CREATE');
    expect(created.changes.pinfl.to).toBe('[изменено]');
  });

  it('наблюдатель не видит историю и не может изменять', async () => {
    await request(http).get(`/api/v1/employees/${target.id}/history`).set(viewer).expect(403);
    await request(http)
      .put(`/api/v1/employees/${target.id}`)
      .set(viewer)
      .set('If-Match', `"${target.version}"`)
      .send(uniqueVariant('4'))
      .expect(403);
  });
});

describe('Просмотр', () => {
  it('наблюдатель видит анкету с замаскированными персональными данными', async () => {
    const view = (await request(http).get(`/api/v1/employees/${full.id}`).set(viewer).expect(200))
      .body as EmployeeView;
    expect(view.masked).toBe(true);
    expect(view.data.pinfl).toMatch(/^\d{4}•{6}\d{4}$/);
    expect(view.data.document.number).toBe('••••777');
    expect(view.data.salary).toBeNull();
    expect(view.data.bank.accountNumber).toMatch(/^•{16}8901$/);
    expect(view.data.lastName).toBe('Тестова');
    // Полное значение не уходит в браузер ни в каком виде.
    expect(JSON.stringify(view)).not.toContain(full.values.pinfl);
  });

  it('просмотр записывается в журнал', async () => {
    const rows = await stack.owner.query<{ n: number }[]>(
      `SELECT count(*)::int AS n FROM audit_log WHERE action = 'EMPLOYEE_VIEW' AND entity_id = $1`,
      [full.id],
    );
    expect(rows[0]!.n).toBeGreaterThan(0);
  });

  it('несуществующая анкета — 404, неверный id — 400', async () => {
    await request(http)
      .get('/api/v1/employees/0193b0c4-1d2e-7000-8000-000000000999')
      .set(hr)
      .expect(404);
    await request(http).get('/api/v1/employees/not-a-uuid').set(hr).expect(400);
  });
});

describe('Поиск по любому параметру анкеты', () => {
  /** Значение, по которому анкета full должна находиться. */
  const matching: Record<EmployeeFilterName, () => Record<string, string>> = {
    fullName: () => ({ fullName: 'тестова нодира' }),
    lastName: () => ({ lastName: 'тесто' }),
    firstName: () => ({ firstName: 'НОДИ' }),
    middleName: () => ({ middleName: 'рустам' }),
    noMiddleName: () => ({ noMiddleName: 'false' }),
    birthDate: () => ({ birthDateFrom: '1988-07-04', birthDateTo: '1988-07-04' }),
    genderId: () => ({ genderId: String(id('genders', 'F')) }),
    citizenshipId: () => ({ citizenshipId: String(id('countries', 'UZ')) }),
    birthCountryId: () => ({ birthCountryId: String(id('countries', 'UZ')) }),
    birthPlace: () => ({ birthPlace: 'бухара' }),
    maritalStatusId: () => ({ maritalStatusId: String(id('maritalStatuses', 'MARRIED')) }),
    childrenCount: () => ({ childrenCountMin: '2', childrenCountMax: '2' }),
    pinfl: () => ({ pinfl: full.values.pinfl }),
    inn: () => ({ inn: '412345678' }),
    documentTypeId: () => ({ documentTypeId: String(id('documentTypes', 'UZ_ID_CARD')) }),
    documentSeries: () => ({ documentSeries: 'az' }),
    documentNumber: () => ({ documentNumber: '7777777' }),
    documentIssueDate: () => ({
      documentIssueDateFrom: '2022-01-10',
      documentIssueDateTo: '2022-01-10',
    }),
    documentExpiryDate: () => ({
      documentExpiryDateFrom: '2032-01-01',
      documentExpiryDateTo: '2032-12-31',
    }),
    documentIssuedBy: () => ({ documentIssuedBy: 'бухарский' }),
    mobilePhone: () => ({ mobilePhone: '99 555 11 22' }),
    extraPhone: () => ({ extraPhone: '+998715551122' }),
    email: () => ({ email: 'nodira.test' }),
    regionId: () => ({ regionId: String(id('regions', '1706')) }),
    districtId: () => ({ districtId: String(id('districts', '1726266')) }),
    street: () => ({ street: 'проверочн' }),
    house: () => ({ house: '7' }),
    apartment: () => ({ apartment: '21' }),
    postalCode: () => ({ postalCode: '200100' }),
    actualSameAsRegistration: () => ({ actualSameAsRegistration: 'false' }),
    personnelNumber: () => ({ personnelNumber: full.personnelNumber }),
    // Родительское подразделение: поиск включает вложенные.
    ownDepartmentId: () => ({ ownDepartmentId: String(id('departments', 'IT_DEV')) }),
    departmentId: () => ({ departmentId: String(id('departments', 'IT')) }),
    positionId: () => ({ positionId: String(id('positions', 'SENIOR_DEVELOPER')) }),
    employmentTypeId: () => ({ employmentTypeId: String(id('employmentTypes', 'MAIN')) }),
    contractTypeId: () => ({ contractTypeId: String(id('contractTypes', 'FIXED_TERM')) }),
    contractNumber: () => ({ contractNumber: 'ПОЛНАЯ' }),
    contractDate: () => ({ contractDateFrom: '2024-03-01', contractDateTo: '2024-03-01' }),
    hireDate: () => ({ hireDateFrom: '2024-01-01', hireDateTo: '2024-12-31' }),
    contractEndDate: () => ({ contractEndDateFrom: '2027-02-28' }),
    probationMonths: () => ({ probationMonthsMin: '2', probationMonthsMax: '2' }),
    salary: () => ({ salaryMin: '27500000', salaryMax: '27500000.00' }),
    workRateId: () => ({ workRateId: String(id('workRates', 'R100')) }),
    workScheduleId: () => ({ workScheduleId: String(id('workSchedules', 'FLEXIBLE')) }),
    managerId: () => ({ managerId: manager.id }),
    statusId: () => ({
      statusId: `${id('employeeStatuses', 'ACTIVE')},${id('employeeStatuses', 'DISMISSED')}`,
    }),
    isDismissed: () => ({ isDismissed: 'true' }),
    dismissalDate: () => ({ dismissalDateFrom: '2026-11-30', dismissalDateTo: '2026-11-30' }),
    dismissalReasonId: () => ({
      dismissalReasonId: String(id('dismissalReasons', 'EMPLOYEE_INITIATIVE')),
    }),
    educationLevelId: () => ({ educationLevelId: String(id('educationLevels', 'HIGHER_MASTER')) }),
    institution: () => ({ institution: 'Бухарский государственный' }),
    specialty: () => ({ specialty: 'прикладная' }),
    graduationYear: () => ({ graduationYearMin: '2011', graduationYearMax: '2011' }),
    diplomaNumber: () => ({ diplomaNumber: 'M 7654321' }),
    languageId: () => ({ languageId: String(id('languages', 'en')) }),
    languageLevelId: () => ({ languageLevelId: String(id('languageLevels', 'B2')) }),
    militaryStatusId: () => ({ militaryStatusId: String(id('militaryStatuses', 'RESERVIST')) }),
    militaryRankId: () => ({ militaryRankId: String(id('militaryRanks', 'LIEUTENANT')) }),
    militaryTicketNumber: () => ({ militaryTicketNumber: 'AB 7777777' }),
    emergencyContactName: () => ({ emergencyContactName: 'мадина' }),
    emergencyRelationTypeId: () => ({
      emergencyRelationTypeId: String(id('relationTypes', 'SISTER')),
    }),
    emergencyPhone: () => ({ emergencyPhone: '+998 93 555-11-22' }),
    bankId: () => ({ bankId: String(dict.banks[0]!.id) }),
    bankAccount: () => ({ bankAccount: '2020 6000 5123 4567 8901' }),
    note: () => ({ note: 'тестовая' }),
  };

  /** Значение, по которому анкета full находиться не должна. */
  function notMatching(name: EmployeeFilterName): Record<string, string> {
    const filter = EMPLOYEE_FILTERS.find((f) => f.name === name)!;
    const params = matching[name]();
    const key = Object.keys(params)[0]!;
    switch (filter.kind) {
      case 'text':
        return { [key]: 'яяяяя' };
      case 'exact':
        return { [key]: name === 'managerId' ? '0193b0c4-1d2e-7000-8000-000000000999' : '0000000' };
      case 'ref':
        return { [key]: '999999' };
      case 'dateRange':
        return { [`${name}From`]: '1901-01-01', [`${name}To`]: '1901-01-02' };
      case 'numberRange':
        return { [`${name}Min`]: '999999999' };
      case 'boolean':
        return { [key]: params[key] === 'true' ? 'false' : 'true' };
      default:
        throw new Error(`Неизвестный вид фильтра ${name}`);
    }
  }

  // Условия «как в Excel» (параметр <имя>Op). Табельный номер сужает выборку до одной анкеты.
  it.each([
    ['fullName', 'begins', 'тестова', true],
    ['fullName', 'begins', 'нодира', false],
    ['fullName', 'ends', 'рустамовна', true],
    ['fullName', 'equals', 'ТЕСТОВА НОДИРА РУСТАМОВНА', true],
    ['fullName', 'notContains', 'нодира', false],
    ['lastName', 'equals', 'тестова', true],
    ['lastName', 'equals', 'тесто', false],
    ['lastName', 'notEquals', 'тестова', false],
    ['lastName', 'notBegins', 'тест', false],
    ['lastName', 'notEnds', 'ова', false],
    ['lastName', 'notContains', 'яяя', true],
    ['middleName', 'begins', 'рустам', true],
    ['mobilePhone', 'begins', '99899', true],
    ['mobilePhone', 'contains', '555-11', true],
    ['mobilePhone', 'ends', '1122', true],
    ['mobilePhone', 'notEquals', '+998 99 555-11-22', false],
  ] as const)('%s %s «%s» → найдена: %s', async (name, op, value, found) => {
    const res = await request(http)
      .get('/api/v1/employees')
      .query({ [name]: value, [`${name}Op`]: op, personnelNumber: full.personnelNumber })
      .set(hr)
      .expect(200);
    expect(res.body.items.map((i: { id: string }) => i.id)).toEqual(found ? [full.id] : []);
  });

  it('табельный номер: «начинается с» и «не равно»', async () => {
    const prefix = full.personnelNumber.slice(0, 4);
    const begins = await request(http)
      .get('/api/v1/employees')
      .query({ personnelNumber: prefix, personnelNumberOp: 'begins', limit: '100' })
      .set(hr)
      .expect(200);
    expect(
      begins.body.items.every((i: { personnelNumber: string }) =>
        i.personnelNumber.startsWith(prefix),
      ),
    ).toBe(true);
    expect(begins.body.items.map((i: { id: string }) => i.id)).toContain(full.id);
    const notEquals = await request(http)
      .get('/api/v1/employees')
      .query({
        personnelNumber: full.personnelNumber,
        personnelNumberOp: 'notEquals',
        limit: '100',
      })
      .set(hr)
      .expect(200);
    expect(notEquals.body.items.map((i: { id: string }) => i.id)).not.toContain(full.id);
  });

  it('«не содержит» включает пустые значения (как в Excel)', async () => {
    const [{ n }] = await stack.owner.query<[{ n: number }]>(
      `SELECT count(*)::int AS n FROM employees WHERE middle_name IS NULL OR middle_name NOT ILIKE '%ова%'`,
    );
    const res = await request(http)
      .get('/api/v1/employees')
      .query({ middleName: 'ова', middleNameOp: 'notContains' })
      .set(hr)
      .expect(200);
    expect(res.body.total.value).toBe(n);
  });

  it('неизвестное условие — 400; условие защищённого фильтра — тоже под защитой', async () => {
    await request(http)
      .get('/api/v1/employees')
      .query({ lastName: 'тест', lastNameOp: 'regex' })
      .set(hr)
      .expect(400);
    await request(http)
      .get('/api/v1/employees')
      .query({ pinflOp: 'begins' })
      .set(viewer)
      .expect(403);
  });

  // Табельный номер в каждом запросе сужает выборку до одной анкеты:
  // если фильтр не совпал, результат пуст.
  it.each(EMPLOYEE_FILTERS.map((f) => f.name))(
    '%s: находит по совпадающему значению',
    async (name) => {
      const res = await request(http)
        .get('/api/v1/employees')
        .query({ ...matching[name](), personnelNumber: full.personnelNumber })
        .set(hr)
        .expect(200);
      expect(res.body.items.map((i: { id: string }) => i.id)).toEqual([full.id]);
    },
  );

  it.each(EMPLOYEE_FILTERS.map((f) => f.name).filter((n) => n !== 'personnelNumber'))(
    '%s: не находит по несовпадающему значению',
    async (name) => {
      const res = await request(http)
        .get('/api/v1/employees')
        .query({ ...notMatching(name), personnelNumber: full.personnelNumber })
        .set(hr)
        .expect(200);
      expect(res.body.items).toEqual([]);
    },
  );
});

describe('Быстрый поиск, сортировка, страницы', () => {
  it.each([
    ['фамилия, любой регистр', 'ТЕСТОВА'],
    ['часть ФИО', 'нодира рустам'],
    ['табельный номер без нулей', String(Number(full?.personnelNumber ?? '201'))],
    ['телефон в любом виде', '99 555-11-22'],
  ])('по строке «%s»', async (_title, q) => {
    const res = await request(http).get('/api/v1/employees').query({ q }).set(hr).expect(200);
    expect(res.body.items.map((i: { id: string }) => i.id)).toContain(full.id);
  });

  it('ПИНФЛ в быстром поиске — только при праве на защищённые данные', async () => {
    const asHr = await request(http)
      .get('/api/v1/employees')
      .query({ q: full.values.pinfl })
      .set(hr)
      .expect(200);
    expect(asHr.body.items.map((i: { id: string }) => i.id)).toEqual([full.id]);
    const asViewer = await request(http)
      .get('/api/v1/employees')
      .query({ q: full.values.pinfl })
      .set(viewer)
      .expect(200);
    expect(asViewer.body.items).toEqual([]);
  });

  it('все страницы по курсору: без пропусков и повторов, в правильном порядке', async () => {
    const seen: string[] = [];
    const names: string[] = [];
    let cursor: string | undefined;
    let total = 0;
    do {
      const res = await request(http)
        .get('/api/v1/employees')
        .query({ limit: '37', sort: 'lastName', ...(cursor ? { cursor } : {}) })
        .set(hr)
        .expect(200);
      total = res.body.total.value;
      for (const item of res.body.items) {
        seen.push(item.id);
        names.push(`${item.lastName} ${item.firstName}`);
      }
      cursor = res.body.nextCursor ?? undefined;
    } while (cursor);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.length).toBe(total);
    const [{ n }] = await stack.owner.query<[{ n: number }]>(
      `SELECT count(*)::int AS n FROM employees`,
    );
    expect(total).toBe(n);
    // Порядок как у PostgreSQL (сортировка по правилам сравнения БД).
    const ordered = await stack.owner.query<{ id: string }[]>(
      `SELECT id FROM employees ORDER BY last_name, first_name, id`,
    );
    expect(seen).toEqual(ordered.map((r) => r.id));
  });

  it.each([
    ['lastName', 'asc', 'last_name, first_name, id'],
    ['hireDate', 'desc', 'hire_date DESC, id DESC'],
    ['birthDate', 'asc', 'birth_date, id'],
  ] as const)(
    'поиск по части ФИО: страницы по курсору (%s, %s) совпадают с запросом к БД',
    async (sort, order, sqlOrder) => {
      const seen: string[] = [];
      let cursor: string | undefined;
      let total = 0;
      do {
        const res = await request(http)
          .get('/api/v1/employees')
          .query({ q: 'ова', sort, order, limit: '7', ...(cursor ? { cursor } : {}) })
          .set(hr)
          .expect(200);
        total = res.body.total.value;
        seen.push(...res.body.items.map((i: { id: string }) => i.id));
        cursor = res.body.nextCursor ?? undefined;
      } while (cursor);
      const expected = await stack.owner.query<{ id: string }[]>(
        `SELECT id FROM employees WHERE search_name LIKE '%ова%' ORDER BY ${sqlOrder}`,
      );
      expect(expected.length).toBeGreaterThan(7);
      expect(total).toBe(expected.length);
      expect(seen).toEqual(expected.map((r) => r.id));
    },
  );

  it('поиск по ФИО — от 3 символов; короткие цифры (табельный номер) разрешены', async () => {
    const short = await request(http)
      .get('/api/v1/employees')
      .query({ q: 'ов' })
      .set(hr)
      .expect(400);
    expect(short.body.errors[0].message).toBe('Для поиска по ФИО введите не менее 3 символов');
    await request(http).get('/api/v1/employees').query({ q: '7' }).set(hr).expect(200);
  });

  it('поиск по части ФИО без совпадений: пустая страница и ноль найденных', async () => {
    const res = await request(http)
      .get('/api/v1/employees')
      .query({ q: 'несуществующаяфамилия' })
      .set(hr)
      .expect(200);
    expect(res.body).toMatchObject({
      items: [],
      nextCursor: null,
      total: { value: 0, exact: true },
    });
  });

  it('сортировка по убыванию даты приёма', async () => {
    const res = await request(http)
      .get('/api/v1/employees')
      .query({ sort: 'hireDate', order: 'desc', limit: '50' })
      .set(hr)
      .expect(200);
    const dates = res.body.items.map((i: { hireDate: string }) => i.hireDate);
    expect(dates).toEqual(dates.toSorted().toReversed());
  });

  it('курсор от другой сортировки отклоняется', async () => {
    const first = await request(http)
      .get('/api/v1/employees')
      .query({ limit: '5' })
      .set(hr)
      .expect(200);
    await request(http)
      .get('/api/v1/employees')
      .query({ limit: '5', sort: 'hireDate', cursor: first.body.nextCursor })
      .set(hr)
      .expect(400);
    await request(http).get('/api/v1/employees').query({ cursor: 'мусор' }).set(hr).expect(400);
  });

  it('наблюдатель не может искать и сортировать по защищённым данным', async () => {
    await request(http).get('/api/v1/employees').query({ salaryMin: '1' }).set(viewer).expect(403);
    await request(http).get('/api/v1/employees').query({ sort: 'salary' }).set(viewer).expect(403);
    await request(http)
      .get('/api/v1/employees')
      .query({ pinfl: full.values.pinfl })
      .set(viewer)
      .expect(403);
    await request(http)
      .get('/api/v1/employees')
      .query({ lastName: 'тест' })
      .set(viewer)
      .expect(200);
  });
});

describe('Выгрузка найденного (Excel)', () => {
  it('всё найденное одним запросом: тот же порядок, что у поиска, без страниц', async () => {
    const res = await request(http)
      .get('/api/v1/employees/export')
      .query({ sort: 'lastName' })
      .set(hr)
      .expect(200);
    const ordered = await stack.owner.query<{ id: string }[]>(
      `SELECT id FROM employees ORDER BY last_name, first_name, id`,
    );
    expect(res.body.items.map((i: { id: string }) => i.id)).toEqual(ordered.map((r) => r.id));
    expect(res.body.total).toEqual({ value: ordered.length, exact: true });
    expect(res.body.truncated).toBe(false);
    // Только поля списка — без служебных колонок курсора.
    expect(Object.keys(res.body.items[0]).toSorted()).toEqual(
      [
        'birthDate',
        'departmentName',
        'firstName',
        'hireDate',
        'id',
        'isDismissed',
        'lastName',
        'middleName',
        'mobilePhone',
        'personnelNumber',
        'positionName',
        'statusName',
      ].toSorted(),
    );
  });

  it('фильтры и быстрый поиск — те же, что у поиска', async () => {
    const query = { lastName: 'тестова', q: 'нодира' };
    const [found, exported] = await Promise.all([
      request(http)
        .get('/api/v1/employees')
        .query({ ...query, limit: '100' })
        .set(hr)
        .expect(200),
      request(http).get('/api/v1/employees/export').query(query).set(hr).expect(200),
    ]);
    expect(exported.body.items.map((i: { id: string }) => i.id)).toEqual(
      found.body.items.map((i: { id: string }) => i.id),
    );
    expect(exported.body.items.map((i: { id: string }) => i.id)).toContain(full.id);
  });

  it('одна запись EMPLOYEE_EXPORT в журнале: имена параметров и число строк, без значений', async () => {
    const before = await stack.owner.query<{ n: number }[]>(
      `SELECT count(*)::int AS n FROM audit_log WHERE action IN ('EMPLOYEE_EXPORT', 'EMPLOYEE_SEARCH')`,
    );
    const res = await request(http)
      .get('/api/v1/employees/export')
      .query({ lastName: 'тестова' })
      .set(hr)
      .expect(200);
    const rows = await stack.owner.query<{ action: string; changes: Record<string, unknown> }[]>(
      `SELECT action, changes FROM audit_log
        WHERE action IN ('EMPLOYEE_EXPORT', 'EMPLOYEE_SEARCH')
        ORDER BY occurred_at DESC, id DESC LIMIT 1`,
    );
    const after = await stack.owner.query<{ n: number }[]>(
      `SELECT count(*)::int AS n FROM audit_log WHERE action IN ('EMPLOYEE_EXPORT', 'EMPLOYEE_SEARCH')`,
    );
    expect(after[0]!.n - before[0]!.n).toBe(1);
    expect(rows[0]).toEqual({
      action: 'EMPLOYEE_EXPORT',
      changes: { params: ['lastName'], rows: res.body.items.length },
    });
  });

  it('права — как у поиска: наблюдателю защищённые фильтры недоступны', async () => {
    await request(http)
      .get('/api/v1/employees/export')
      .query({ salaryMin: '1' })
      .set(viewer)
      .expect(403);
    await request(http)
      .get('/api/v1/employees/export')
      .query({ sort: 'salary' })
      .set(viewer)
      .expect(403);
    await request(http).get('/api/v1/employees/export').set(viewer).expect(200);
  });

  it('страницы у выгрузки нет: limit и cursor отклоняются', async () => {
    await request(http).get('/api/v1/employees/export').query({ limit: '10' }).set(hr).expect(400);
    await request(http).get('/api/v1/employees/export').query({ cursor: 'x' }).set(hr).expect(400);
  });
});

describe('Безопасность поиска', () => {
  it('SQL в параметрах — просто текст', async () => {
    const res = await request(http)
      .get('/api/v1/employees')
      .query({ lastName: "'; DROP TABLE employees; --" })
      .set(hr)
      .expect(200);
    expect(res.body.items).toEqual([]);
    const [{ n }] = await stack.owner.query<[{ n: number }]>(
      `SELECT count(*)::int AS n FROM employees`,
    );
    expect(n).toBeGreaterThan(200);
  });

  it('символы шаблона LIKE ищутся буквально', async () => {
    const res = await request(http)
      .get('/api/v1/employees')
      .query({ lastName: '%%' })
      .set(hr)
      .expect(200);
    expect(res.body.items).toEqual([]);
  });

  it('неизвестный параметр отклоняется', async () => {
    const res = await request(http)
      .get('/api/v1/employees')
      .query({ password_hash: 'x' })
      .set(hr)
      .expect(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
  });
});

describe('Проверка уникальности при вводе', () => {
  it('занятый ПИНФЛ — со ссылкой на анкету; свободный — unique', async () => {
    const taken = await request(http)
      .post('/api/v1/employees/check-unique')
      .set(hr)
      .send({ field: 'pinfl', value: full.values.pinfl })
      .expect(200);
    expect(taken.body).toMatchObject({
      unique: false,
      employee: { id: full.id, personnelNumber: full.personnelNumber },
    });
    const free = await request(http)
      .post('/api/v1/employees/check-unique')
      .set(hr)
      .send({ field: 'mobilePhone', value: '+998 99 000-00-01' })
      .expect(200);
    expect(free.body).toEqual({ unique: true });
  });

  it('при изменении анкета не считается дублем сама себе', async () => {
    const res = await request(http)
      .post('/api/v1/employees/check-unique')
      .set(hr)
      .send({ field: 'pinfl', value: full.values.pinfl, excludeId: full.id })
      .expect(200);
    expect(res.body.unique).toBe(true);
  });

  it('недоступна наблюдателю', async () => {
    await request(http)
      .post('/api/v1/employees/check-unique')
      .set(viewer)
      .send({ field: 'pinfl', value: '1' })
      .expect(403);
  });
});
