/**
 * Чтение анкеты целиком одним запросом: главная строка и дочерние таблицы
 * собираются в JSON на стороне БД (без N+1 запросов).
 */
import type { EmployeeData } from '@employee-registry/shared';
import type { Queryable } from '../dictionaries/load-dictionaries.js';

const ADDRESS_JSON = (typeCode: string) => `(
  SELECT json_build_object('regionId', a.region_id, 'districtId', a.district_id, 'street', a.street,
                           'house', a.house, 'apartment', a.apartment, 'postalCode', a.postal_code)
    FROM employee_addresses a JOIN ref_address_types t ON t.id = a.address_type_id
   WHERE a.employee_id = e.id AND t.code = '${typeCode}')`;

const SELECT_EMPLOYEE = `
SELECT e.id, e.personnel_number AS "personnelNumber", e.version,
       e.created_at AS "createdAt", e.updated_at AS "updatedAt",
       cu.id AS "createdById", cu.full_name AS "createdByName",
       uu.id AS "updatedById", uu.full_name AS "updatedByName",
       e.last_name AS "lastName", e.first_name AS "firstName", e.middle_name AS "middleName",
       e.no_middle_name AS "noMiddleName", e.birth_date AS "birthDate", e.gender_id AS "genderId",
       e.citizenship_id AS "citizenshipId", e.birth_country_id AS "birthCountryId",
       e.birth_place AS "birthPlace", e.marital_status_id AS "maritalStatusId",
       e.children_count AS "childrenCount", e.pinfl, e.inn,
       e.mobile_phone AS "mobilePhone", e.extra_phone AS "extraPhone",
       e.personal_email AS "personalEmail", e.work_email AS "workEmail",
       e.actual_same_as_registration AS "actualSameAsRegistration",
       e.department_id AS "departmentId", e.position_id AS "positionId",
       e.employment_type_id AS "employmentTypeId", e.contract_type_id AS "contractTypeId",
       e.contract_number AS "contractNumber", e.contract_date AS "contractDate", e.hire_date AS "hireDate",
       e.contract_end_date AS "contractEndDate", e.probation_months AS "probationMonths", e.salary,
       e.work_rate_id AS "workRateId", e.work_schedule_id AS "workScheduleId", e.manager_id AS "managerId",
       e.status_id AS "statusId", e.dismissal_date AS "dismissalDate",
       e.dismissal_reason_id AS "dismissalReasonId",
       e.military_status_id AS "militaryStatusId", e.military_rank_id AS "militaryRankId",
       e.military_ticket_number AS "militaryTicketNumber",
       e.bank_id AS "bankId", e.bank_account AS "bankAccount", e.note,
       (SELECT json_build_object('typeId', d.type_id, 'series', d.series, 'number', d.number,
                                 'issueDate', d.issue_date, 'expiryDate', d.expiry_date, 'issuedBy', d.issued_by)
          FROM employee_documents d WHERE d.employee_id = e.id) AS document,
       ${ADDRESS_JSON('REGISTRATION')} AS "registrationAddress",
       ${ADDRESS_JSON('ACTUAL')} AS "actualAddress",
       (SELECT coalesce(json_agg(json_build_object('levelId', ed.level_id, 'institution', ed.institution,
                                 'specialty', ed.specialty, 'graduationYear', ed.graduation_year,
                                 'diplomaNumber', ed.diploma_number) ORDER BY ed.sort_order), '[]'::json)
          FROM employee_education ed WHERE ed.employee_id = e.id) AS education,
       (SELECT coalesce(json_agg(json_build_object('languageId', l.language_id, 'levelId', l.level_id)
                                 ORDER BY l.language_id), '[]'::json)
          FROM employee_languages l WHERE l.employee_id = e.id) AS languages,
       (SELECT coalesce(json_agg(json_build_object('fullName', c.full_name, 'relationTypeId', c.relation_type_id,
                                 'phone', c.phone) ORDER BY c.sort_order), '[]'::json)
          FROM employee_emergency_contacts c WHERE c.employee_id = e.id) AS "emergencyContacts"
  FROM employees e
  LEFT JOIN users cu ON cu.id = e.created_by
  LEFT JOIN users uu ON uu.id = e.updated_by
 WHERE e.id = $1`;

interface EmployeeRow extends Omit<EmployeeData, 'military' | 'bank'> {
  id: string;
  personnelNumber: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  createdById: string | null;
  createdByName: string | null;
  updatedById: string | null;
  updatedByName: string | null;
  militaryStatusId: number | null;
  militaryRankId: number | null;
  militaryTicketNumber: string | null;
  bankId: number | null;
  bankAccount: string | null;
}

export interface StoredEmployee {
  id: string;
  personnelNumber: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  createdBy: { id: string; fullName: string } | null;
  updatedBy: { id: string; fullName: string } | null;
  data: EmployeeData;
}

/** Анкета в том же виде, в каком её принимает API (EmployeeData). */
export async function loadEmployee(
  db: Queryable,
  id: string,
  forUpdate = false,
): Promise<StoredEmployee | null> {
  if (forUpdate) {
    // Блокировка строки до конца транзакции: параллельное изменение подождёт.
    await db.query(`SELECT 1 FROM employees WHERE id = $1 FOR UPDATE`, [id]);
  }
  const rows = await db.query<EmployeeRow[]>(SELECT_EMPLOYEE, [id]);
  const r = rows[0];
  if (!r) return null;
  const data: EmployeeData = {
    lastName: r.lastName,
    firstName: r.firstName,
    middleName: r.middleName,
    noMiddleName: r.noMiddleName,
    birthDate: r.birthDate,
    genderId: r.genderId,
    citizenshipId: r.citizenshipId,
    birthCountryId: r.birthCountryId,
    birthPlace: r.birthPlace,
    maritalStatusId: r.maritalStatusId,
    childrenCount: r.childrenCount,
    pinfl: r.pinfl,
    inn: r.inn,
    document: r.document,
    mobilePhone: r.mobilePhone,
    extraPhone: r.extraPhone,
    personalEmail: r.personalEmail,
    workEmail: r.workEmail,
    registrationAddress: r.registrationAddress,
    actualSameAsRegistration: r.actualSameAsRegistration,
    actualAddress: r.actualAddress,
    departmentId: r.departmentId,
    positionId: r.positionId,
    employmentTypeId: r.employmentTypeId,
    contractTypeId: r.contractTypeId,
    contractNumber: r.contractNumber,
    contractDate: r.contractDate,
    hireDate: r.hireDate,
    contractEndDate: r.contractEndDate,
    probationMonths: r.probationMonths,
    salary: r.salary,
    workRateId: r.workRateId,
    workScheduleId: r.workScheduleId,
    managerId: r.managerId,
    statusId: r.statusId,
    dismissalDate: r.dismissalDate,
    dismissalReasonId: r.dismissalReasonId,
    education: r.education,
    languages: r.languages,
    military: {
      statusId: r.militaryStatusId,
      rankId: r.militaryRankId,
      ticketNumber: r.militaryTicketNumber,
    },
    emergencyContacts: r.emergencyContacts,
    bank: { bankId: r.bankId, accountNumber: r.bankAccount },
    note: r.note,
  };
  return {
    id: r.id,
    personnelNumber: r.personnelNumber,
    version: r.version,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    createdBy: r.createdById ? { id: r.createdById, fullName: r.createdByName ?? '' } : null,
    updatedBy: r.updatedById ? { id: r.updatedById, fullName: r.updatedByName ?? '' } : null,
    data,
  };
}
