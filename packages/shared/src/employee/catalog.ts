/**
 * Каталог правил логического контроля. Источник для docs/CONTROLS.md:
 * номер, суть, поля, основание и где правило проверяется.
 */
export type ControlLevel = 'form' | 'api' | 'db';

export interface ControlRule {
  id: string;
  title: string;
  fields: string[];
  /** Норма закона или политика организации. */
  basis?: string;
  levels: ControlLevel[];
  severity: 'error' | 'warning';
}

const FAA: ControlLevel[] = ['form', 'api'];

export const EMPLOYEE_RULES: ControlRule[] = [
  {
    id: 'L00',
    title: 'Значение справочника существует и активно',
    fields: ['все поля со списком'],
    levels: ['form', 'api', 'db'],
    severity: 'error',
  },
  {
    id: 'L01',
    title: 'Дата рождения не в будущем; возраст не более 100 лет',
    fields: ['birthDate'],
    levels: ['form', 'api', 'db'],
    severity: 'error',
  },
  {
    id: 'L02',
    title: 'Дата рождения в ПИНФЛ совпадает с датой рождения',
    fields: ['pinfl', 'birthDate'],
    levels: FAA,
    severity: 'error',
  },
  {
    id: 'L03',
    title: 'Пол в ПИНФЛ совпадает с полом',
    fields: ['pinfl', 'genderId'],
    levels: FAA,
    severity: 'error',
  },
  {
    id: 'L04',
    title: 'Отчество заполнено, если не отмечено «Нет отчества», и пусто, если отмечено',
    fields: ['middleName', 'noMiddleName'],
    levels: ['form', 'api', 'db'],
    severity: 'error',
  },
  {
    id: 'L05',
    title: 'Серия и номер соответствуют формату типа документа',
    fields: ['document.series', 'document.number', 'document.typeId'],
    levels: FAA,
    severity: 'error',
  },
  {
    id: 'L06',
    title: 'Тип документа соответствует гражданству',
    fields: ['document.typeId', 'citizenshipId'],
    levels: FAA,
    severity: 'error',
  },
  {
    id: 'L07',
    title: 'Дата выдачи не в будущем, не раньше рождения и минимального возраста для документа',
    fields: ['document.issueDate', 'birthDate'],
    levels: FAA,
    severity: 'error',
  },
  {
    id: 'L08',
    title: 'Срок действия позже даты выдачи и не истёк на дату приёма',
    fields: ['document.expiryDate', 'document.issueDate', 'hireDate'],
    levels: ['form', 'api', 'db'],
    severity: 'error',
  },
  {
    id: 'L09',
    title: 'Район относится к выбранному региону',
    fields: ['*.districtId', '*.regionId'],
    levels: ['form', 'api', 'db'],
    severity: 'error',
  },
  {
    id: 'L10',
    title: 'Фактический адрес заполнен, если не совпадает с адресом регистрации',
    fields: ['actualAddress', 'actualSameAsRegistration'],
    levels: FAA,
    severity: 'error',
  },
  {
    id: 'L11',
    title: 'Дополнительный телефон не совпадает с основным',
    fields: ['extraPhone', 'mobilePhone'],
    levels: ['form', 'api', 'db'],
    severity: 'error',
  },
  {
    id: 'L12',
    title: 'Возраст на дату приёма — не меньше 16 лет',
    fields: ['hireDate', 'birthDate'],
    basis: 'ст. 118 ТК РУз',
    levels: FAA,
    severity: 'error',
  },
  {
    id: 'L13',
    title: 'Дата договора не позже даты приёма; приём не дальше чем через 6 месяцев',
    fields: ['contractDate', 'hireDate'],
    levels: ['form', 'api', 'db'],
    severity: 'error',
  },
  {
    id: 'L14',
    title:
      'Срочный договор: дата окончания обязательна, позже приёма, не более 3 лет; бессрочный — без даты окончания',
    fields: ['contractEndDate', 'contractTypeId', 'hireDate'],
    basis: 'ст. 110 ТК РУз',
    levels: FAA,
    severity: 'error',
  },
  {
    id: 'L15',
    title: 'Испытательный срок — до 3 месяцев, для руководителей — до 6',
    fields: ['probationMonths', 'positionId'],
    basis: 'ст. 130 ТК РУз',
    levels: FAA,
    severity: 'error',
  },
  {
    id: 'L16',
    title: 'Испытание не устанавливается лицам до 18 лет и при договоре до 6 месяцев',
    fields: ['probationMonths', 'birthDate', 'contractEndDate'],
    basis: 'ст. 129 ТК РУз',
    levels: FAA,
    severity: 'error',
  },
  {
    id: 'L17',
    title: 'Оклад в пределах вилки должности',
    fields: ['salary', 'positionId'],
    basis: 'штатное расписание (справочник должностей)',
    levels: FAA,
    severity: 'error',
  },
  {
    id: 'L18',
    title: 'Ставка не больше допустимой для вида занятости',
    fields: ['workRateId', 'employmentTypeId'],
    basis: 'политика организации (справочник видов занятости)',
    levels: FAA,
    severity: 'error',
  },
  {
    id: 'L19',
    title: 'Статус увольнения ↔ дата и основание увольнения',
    fields: ['statusId', 'dismissalDate', 'dismissalReasonId'],
    levels: FAA,
    severity: 'error',
  },
  {
    id: 'L20',
    title: 'Дата увольнения не раньше приёма и не в будущем',
    fields: ['dismissalDate', 'hireDate'],
    levels: ['form', 'api', 'db'],
    severity: 'error',
  },
  {
    id: 'L21',
    title: 'Сотрудник не руководитель сам себе',
    fields: ['managerId'],
    levels: ['form', 'api', 'db'],
    severity: 'error',
  },
  {
    id: 'L22',
    title: 'Год окончания учёбы — не раньше 14 лет и не в будущем',
    fields: ['education.*.graduationYear', 'birthDate'],
    levels: FAA,
    severity: 'error',
  },
  {
    id: 'L23',
    title: 'Языки без повторов',
    fields: ['languages.*.languageId'],
    levels: ['form', 'api', 'db'],
    severity: 'error',
  },
  {
    id: 'L24',
    title: 'Воинский учёт обязателен для мужчин — граждан Узбекистана',
    fields: ['military.statusId', 'genderId', 'citizenshipId'],
    levels: FAA,
    severity: 'error',
  },
  {
    id: 'L25',
    title: 'Звание и военный билет — только для состоящих на воинском учёте',
    fields: ['military.rankId', 'military.ticketNumber'],
    levels: FAA,
    severity: 'error',
  },
  {
    id: 'L26',
    title: 'Телефон контактного лица — не телефон сотрудника',
    fields: ['emergencyContacts.*.phone'],
    levels: FAA,
    severity: 'error',
  },
  {
    id: 'L27',
    title: 'Банк и расчётный счёт указываются вместе',
    fields: ['bank.bankId', 'bank.accountNumber'],
    levels: ['form', 'api', 'db'],
    severity: 'error',
  },
  {
    id: 'L28',
    title: 'Зарплатный счёт в национальной валюте (код валюты 000)',
    fields: ['bank.accountNumber'],
    levels: FAA,
    severity: 'error',
  },
  {
    id: 'S01',
    title: 'ПИНФЛ уникален',
    fields: ['pinfl'],
    levels: ['api', 'db'],
    severity: 'error',
  },
  { id: 'S02', title: 'ИНН уникален', fields: ['inn'], levels: ['api', 'db'], severity: 'error' },
  {
    id: 'S03',
    title: 'Тип, серия и номер документа уникальны',
    fields: ['document'],
    levels: ['api', 'db'],
    severity: 'error',
  },
  {
    id: 'S04',
    title: 'Мобильный телефон уникален',
    fields: ['mobilePhone'],
    levels: ['api', 'db'],
    severity: 'error',
  },
  {
    id: 'S05',
    title: 'E-mail уникален',
    fields: ['personalEmail', 'workEmail'],
    levels: ['api', 'db'],
    severity: 'error',
  },
  {
    id: 'S06',
    title: 'Номер трудового договора уникален',
    fields: ['contractNumber'],
    levels: ['api', 'db'],
    severity: 'error',
  },
  {
    id: 'S07',
    title: 'Руководитель существует, не уволен и не подчинён самому сотруднику (нет цикла)',
    fields: ['managerId'],
    levels: ['api', 'db'],
    severity: 'error',
  },
  {
    id: 'S08',
    title: 'Анкета не изменена другим пользователем (версия)',
    fields: ['version'],
    levels: ['api', 'db'],
    severity: 'error',
  },
  {
    id: 'W01',
    title: 'Срок действия документа истёк или истекает в течение 90 дней',
    fields: ['document.expiryDate'],
    levels: FAA,
    severity: 'warning',
  },
  {
    id: 'W02',
    title: 'Отчество не согласуется с полом',
    fields: ['middleName', 'genderId'],
    levels: FAA,
    severity: 'warning',
  },
  {
    id: 'W03',
    title: 'Дата приёма в будущем',
    fields: ['hireDate'],
    levels: FAA,
    severity: 'warning',
  },
];
