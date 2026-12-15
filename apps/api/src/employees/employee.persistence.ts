/**
 * Запись анкеты в БД: главная таблица employees и дочерние таблицы
 * (документ, адреса, образование, языки, контактные лица).
 *
 * Функции принимают Queryable, чтобы вызывающий код сам управлял транзакцией:
 * анкета записывается целиком или не записывается совсем.
 */
import type { AddressData, EmployeeData } from '@employee-registry/shared';
import type { Queryable } from '../dictionaries/load-dictionaries.js';
import { queryRows } from '../database/sql.js';

type Value = string | number | boolean | null;

/** Колонки employees и значения из анкеты. Порядок задаёт порядок параметров. */
function employeeColumns(e: EmployeeData): [string, Value][] {
  return [
    ['last_name', e.lastName],
    ['first_name', e.firstName],
    ['middle_name', e.middleName],
    ['no_middle_name', e.noMiddleName],
    ['birth_date', e.birthDate],
    ['gender_id', e.genderId],
    ['citizenship_id', e.citizenshipId],
    ['birth_country_id', e.birthCountryId],
    ['birth_place', e.birthPlace],
    ['marital_status_id', e.maritalStatusId],
    ['children_count', e.childrenCount],
    ['pinfl', e.pinfl],
    ['inn', e.inn],
    ['mobile_phone', e.mobilePhone],
    ['extra_phone', e.extraPhone],
    ['personal_email', e.personalEmail],
    ['work_email', e.workEmail],
    ['actual_same_as_registration', e.actualSameAsRegistration],
    ['department_id', e.departmentId],
    ['position_id', e.positionId],
    ['employment_type_id', e.employmentTypeId],
    ['contract_type_id', e.contractTypeId],
    ['contract_number', e.contractNumber],
    ['contract_date', e.contractDate],
    ['hire_date', e.hireDate],
    ['contract_end_date', e.contractEndDate],
    ['probation_months', e.probationMonths],
    ['salary', e.salary],
    ['work_rate_id', e.workRateId],
    ['work_schedule_id', e.workScheduleId],
    ['manager_id', e.managerId],
    ['status_id', e.statusId],
    ['dismissal_date', e.dismissalDate],
    ['dismissal_reason_id', e.dismissalReasonId],
    ['military_status_id', e.military.statusId],
    ['military_rank_id', e.military.rankId],
    ['military_ticket_number', e.military.ticketNumber],
    ['bank_id', e.bank.bankId],
    ['bank_account', e.bank.accountNumber],
    ['note', e.note],
  ];
}

function placeholders(count: number, offset = 0): string {
  return Array.from({ length: count }, (_, i) => `$${i + 1 + offset}`).join(', ');
}

/** Многострочная вставка с параметрами. */
async function insertMany(
  db: Queryable,
  table: string,
  columns: string[],
  rows: Value[][],
): Promise<void> {
  if (rows.length === 0) return;
  const params: Value[] = [];
  const tuples = rows.map((row) => {
    const start = params.length;
    params.push(...row);
    return `(${placeholders(row.length, start)})`;
  });
  await db.query(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${tuples.join(', ')}`,
    params,
  );
}

async function insertAddress(
  db: Queryable,
  employeeId: string,
  typeCode: string,
  a: AddressData,
): Promise<void> {
  await db.query(
    `INSERT INTO employee_addresses
       (employee_id, address_type_id, region_id, district_id, street, house, apartment, postal_code)
     VALUES ($1, (SELECT id FROM ref_address_types WHERE code = $2), $3, $4, $5, $6, $7, $8)`,
    [employeeId, typeCode, a.regionId, a.districtId, a.street, a.house, a.apartment, a.postalCode],
  );
}

/** Дочерние строки анкеты: документ, адреса, образование, языки, контактные лица. */
export async function insertChildren(
  db: Queryable,
  employeeId: string,
  e: EmployeeData,
): Promise<void> {
  const d = e.document;
  await db.query(
    `INSERT INTO employee_documents (employee_id, type_id, series, number, issue_date, expiry_date, issued_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [employeeId, d.typeId, d.series, d.number, d.issueDate, d.expiryDate, d.issuedBy],
  );

  await insertAddress(db, employeeId, 'REGISTRATION', e.registrationAddress);
  // Если фактический адрес совпадает с адресом регистрации, вторую строку не храним.
  if (!e.actualSameAsRegistration && e.actualAddress) {
    await insertAddress(db, employeeId, 'ACTUAL', e.actualAddress);
  }

  await insertMany(
    db,
    'employee_education',
    [
      'employee_id',
      'level_id',
      'institution',
      'specialty',
      'graduation_year',
      'diploma_number',
      'sort_order',
    ],
    e.education.map((ed, i) => [
      employeeId,
      ed.levelId,
      ed.institution,
      ed.specialty,
      ed.graduationYear,
      ed.diplomaNumber,
      i,
    ]),
  );
  await insertMany(
    db,
    'employee_languages',
    ['employee_id', 'language_id', 'level_id'],
    e.languages.map((l) => [employeeId, l.languageId, l.levelId]),
  );
  await insertMany(
    db,
    'employee_emergency_contacts',
    ['employee_id', 'full_name', 'relation_type_id', 'phone', 'sort_order'],
    e.emergencyContacts.map((c, i) => [employeeId, c.fullName, c.relationTypeId, c.phone, i]),
  );
}

export interface InsertedEmployee {
  id: string;
  personnelNumber: string;
}

/**
 * Создаёт анкету. Вызывать внутри транзакции.
 * Табельный номер и id присваивает БД.
 */
export async function insertEmployee(
  db: Queryable,
  e: EmployeeData,
  userId: string | null,
): Promise<InsertedEmployee> {
  const cols = employeeColumns(e);
  const names = [...cols.map(([c]) => c), 'created_by', 'updated_by'];
  const values = [...cols.map(([, v]) => v), userId, userId];
  const rows = await db.query<InsertedEmployee[]>(
    `INSERT INTO employees (${names.join(', ')}) VALUES (${placeholders(values.length)})
     RETURNING id, personnel_number AS "personnelNumber"`,
    values,
  );
  const inserted = rows[0];
  if (!inserted) throw new Error('INSERT не вернул строку');
  await insertChildren(db, inserted.id, e);
  return inserted;
}

/**
 * Изменяет анкету, если её версия не изменилась с момента чтения
 * (оптимистичная блокировка). Вызывать внутри транзакции.
 * Возвращает новую версию или null, если версия устарела либо анкеты нет.
 *
 * Дочерние строки заменяются целиком: удаляются и вставляются заново.
 * Это просто и надёжно; у анкеты их единицы, а сама операция — в транзакции.
 */
export async function updateEmployee(
  db: Queryable,
  id: string,
  expectedVersion: number,
  e: EmployeeData,
  userId: string | null,
): Promise<{ version: number; personnelNumber: string } | null> {
  const cols = employeeColumns(e);
  const assignments = cols.map(([c], i) => `${c} = $${i + 1}`);
  const values = [...cols.map(([, v]) => v), userId, id, expectedVersion];
  const n = cols.length;
  const rows = await queryRows<{ version: number; personnelNumber: string }>(
    db,
    `UPDATE employees
        SET ${assignments.join(', ')}, updated_by = $${n + 1}, updated_at = now(), version = version + 1
      WHERE id = $${n + 2} AND version = $${n + 3}
      RETURNING version, personnel_number AS "personnelNumber"`,
    values,
  );
  const updated = rows[0];
  if (!updated) return null;
  for (const table of [
    'employee_documents',
    'employee_addresses',
    'employee_education',
    'employee_languages',
    'employee_emergency_contacts',
  ]) {
    await db.query(`DELETE FROM ${table} WHERE employee_id = $1`, [id]);
  }
  await insertChildren(db, id, e);
  return updated;
}
