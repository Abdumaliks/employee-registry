/**
 * Логический контроль анкеты: согласованность реквизитов между собой.
 *
 * Правила — обычные функции над уже проверенными по формату данными.
 * Они не знают ни о форме, ни о базе: на клиенте и на сервере работает
 * один и тот же код. Всё, что зависит от справочников (срочный ли договор,
 * означает ли статус увольнение), читается из признаков записей справочника.
 *
 * Каждое правило имеет номер (L01…): по нему ошибку находят в документации
 * (docs/CONTROLS.md) и в тестах.
 */
import {
  addMonths,
  addYears,
  compareDates,
  formatDateRu,
  fullYearsBetween,
  parseLocalDate,
  type LocalDate,
} from '../dates.js';
import type { DictionaryLookup, DictionaryName } from '../dictionaries.js';
import { LABOR_LAW } from '../labor-law.js';
import { compareMoney, formatMoneyRu } from '../money.js';
import { accountCurrencyCode, UZS_CURRENCY_CODE } from '../validators/account.js';
import { analyzePinfl } from '../validators/pinfl.js';
import type { AddressData, EmployeeData } from './schema.js';

export type IssuePath = (string | number)[];

export interface RuleIssue {
  /** Номер правила: L01…, W01… */
  rule: string;
  path: IssuePath;
  message: string;
}

export interface RuleContext {
  /** «Сегодня» в часовом поясе организации (см. todayIn). */
  today: LocalDate;
  dictionaries: DictionaryLookup;
  /** id анкеты при изменении (null при создании). */
  employeeId?: string | null;
  /**
   * Значения справочников, уже сохранённые в анкете. При изменении анкеты
   * они допустимы, даже если запись справочника с тех пор деактивирована.
   */
  previousRefIds?: ReadonlySet<string>;
}

/** Самая ранняя допустимая дата рождения и наибольший возраст. */
export const MIN_BIRTH_YEAR = 1900;
export const MAX_AGE = 100;
/** Насколько вперёд можно оформить будущий приём на работу. */
export const MAX_HIRE_AHEAD_MONTHS = 6;

/** Ссылки анкеты на справочники: путь поля -> справочник. */
function refFields(
  e: EmployeeData,
): { path: IssuePath; dictionary: DictionaryName; id: number | null }[] {
  const refs: { path: IssuePath; dictionary: DictionaryName; id: number | null }[] = [
    { path: ['genderId'], dictionary: 'genders', id: e.genderId },
    { path: ['citizenshipId'], dictionary: 'countries', id: e.citizenshipId },
    { path: ['birthCountryId'], dictionary: 'countries', id: e.birthCountryId },
    { path: ['maritalStatusId'], dictionary: 'maritalStatuses', id: e.maritalStatusId },
    { path: ['document', 'typeId'], dictionary: 'documentTypes', id: e.document.typeId },
    { path: ['departmentId'], dictionary: 'departments', id: e.departmentId },
    { path: ['positionId'], dictionary: 'positions', id: e.positionId },
    { path: ['employmentTypeId'], dictionary: 'employmentTypes', id: e.employmentTypeId },
    { path: ['contractTypeId'], dictionary: 'contractTypes', id: e.contractTypeId },
    { path: ['workRateId'], dictionary: 'workRates', id: e.workRateId },
    { path: ['workScheduleId'], dictionary: 'workSchedules', id: e.workScheduleId },
    { path: ['statusId'], dictionary: 'employeeStatuses', id: e.statusId },
    { path: ['dismissalReasonId'], dictionary: 'dismissalReasons', id: e.dismissalReasonId },
    { path: ['military', 'statusId'], dictionary: 'militaryStatuses', id: e.military.statusId },
    { path: ['military', 'rankId'], dictionary: 'militaryRanks', id: e.military.rankId },
    { path: ['bank', 'bankId'], dictionary: 'banks', id: e.bank.bankId },
  ];
  const addresses: [string, AddressData | null][] = [
    ['registrationAddress', e.registrationAddress],
    ['actualAddress', e.actualAddress],
  ];
  for (const [key, a] of addresses) {
    if (!a) continue;
    refs.push({ path: [key, 'regionId'], dictionary: 'regions', id: a.regionId });
    refs.push({ path: [key, 'districtId'], dictionary: 'districts', id: a.districtId });
  }
  e.education.forEach((ed, i) =>
    refs.push({ path: ['education', i, 'levelId'], dictionary: 'educationLevels', id: ed.levelId }),
  );
  e.languages.forEach((l, i) => {
    refs.push({ path: ['languages', i, 'languageId'], dictionary: 'languages', id: l.languageId });
    refs.push({ path: ['languages', i, 'levelId'], dictionary: 'languageLevels', id: l.levelId });
  });
  e.emergencyContacts.forEach((c, i) =>
    refs.push({
      path: ['emergencyContacts', i, 'relationTypeId'],
      dictionary: 'relationTypes',
      id: c.relationTypeId,
    }),
  );
  return refs;
}

/** Ключ «справочник:id» для previousRefIds. */
export function refKey(dictionary: DictionaryName, id: number): string {
  return `${dictionary}:${id}`;
}

/** Все пары «справочник:id», на которые ссылается анкета. */
export function collectRefKeys(e: EmployeeData): Set<string> {
  const keys = new Set<string>();
  for (const r of refFields(e)) if (r.id !== null) keys.add(refKey(r.dictionary, r.id));
  return keys;
}

/**
 * Проверяет анкету и возвращает список нарушений (пустой — всё в порядке).
 * Каждое правило проверяется независимо, поэтому пользователь сразу видит все ошибки.
 */
export function checkEmployeeRules(e: EmployeeData, ctx: RuleContext): RuleIssue[] {
  const issues: RuleIssue[] = [];
  const add = (rule: string, path: IssuePath, message: string) =>
    issues.push({ rule, path, message });
  const dict = ctx.dictionaries;
  const { today } = ctx;

  // ---------- L00. Значения справочников существуют и активны ----------
  let refsOk = true;
  for (const r of refFields(e)) {
    if (r.id === null) continue;
    const item = dict.get(r.dictionary, r.id);
    const keptFromBefore = ctx.previousRefIds?.has(refKey(r.dictionary, r.id)) ?? false;
    if (!item || (!item.isActive && !keptFromBefore)) {
      add('L00', r.path, 'Значение не найдено в справочнике или больше не используется');
      refsOk = false;
    }
  }
  // Остальные правила читают признаки справочников; без них проверять нечего.
  if (!refsOk) return issues;

  const gender = dict.get('genders', e.genderId)!;
  const citizenship = dict.get('countries', e.citizenshipId)!;
  const docType = dict.get('documentTypes', e.document.typeId)!;
  const position = dict.get('positions', e.positionId)!;
  const employmentType = dict.get('employmentTypes', e.employmentTypeId)!;
  const contractType = dict.get('contractTypes', e.contractTypeId)!;
  const workRate = dict.get('workRates', e.workRateId)!;
  const status = dict.get('employeeStatuses', e.statusId)!;
  const isCitizen = citizenship.code === 'UZ';

  // ---------- Личные данные ----------

  // L01. Дата рождения: не в будущем, не раньше 1900 года, возраст не больше 100 лет.
  if (compareDates(e.birthDate, today) > 0) {
    add('L01', ['birthDate'], 'Дата рождения не может быть в будущем');
  } else if (
    parseLocalDate(e.birthDate)!.year < MIN_BIRTH_YEAR ||
    fullYearsBetween(e.birthDate, today) > MAX_AGE
  ) {
    add('L01', ['birthDate'], `Проверьте дату рождения: возраст больше ${MAX_AGE} лет`);
  }

  // L02, L03. ПИНФЛ содержит дату рождения и пол — они должны совпадать с анкетой.
  const pinfl = analyzePinfl(e.pinfl);
  if (pinfl.ok) {
    if (pinfl.info.birthDate !== e.birthDate) {
      add(
        'L02',
        ['pinfl'],
        `ПИНФЛ не соответствует дате рождения: по ПИНФЛ — ${formatDateRu(pinfl.info.birthDate)}`,
      );
    }
    if (pinfl.info.gender !== gender.code) {
      add('L03', ['pinfl'], 'ПИНФЛ не соответствует полу сотрудника');
    }
  }

  // L04. Отчество: обязательно, если не отмечено «Нет отчества»; иначе — пусто.
  if (!e.noMiddleName && e.middleName === null) {
    add('L04', ['middleName'], 'Заполните отчество или отметьте «Нет отчества»');
  }
  if (e.noMiddleName && e.middleName !== null) {
    add('L04', ['middleName'], 'Отмечено «Нет отчества», но отчество заполнено');
  }

  // ---------- Документ ----------

  // L05. Серия и номер — в формате, установленном для типа документа.
  if (!new RegExp(docType.seriesPattern).test(e.document.series)) {
    add('L05', ['document', 'series'], `Серия документа «${docType.name}»: ${docType.seriesHint}`);
  }
  if (!new RegExp(docType.numberPattern).test(e.document.number)) {
    add('L05', ['document', 'number'], `Номер документа «${docType.name}»: ${docType.numberHint}`);
  }

  // L06. Тип документа соответствует гражданству.
  if (docType.holder === 'citizen' && !isCitizen) {
    add(
      'L06',
      ['document', 'typeId'],
      `Документ «${docType.name}» выдаётся только гражданам Узбекистана`,
    );
  }
  if (docType.holder === 'foreigner' && isCitizen) {
    add(
      'L06',
      ['document', 'typeId'],
      `Документ «${docType.name}» не выдаётся гражданам Узбекистана`,
    );
  }

  // L07. Дата выдачи: не в будущем, не раньше рождения (и минимального возраста для документа).
  if (compareDates(e.document.issueDate, today) > 0) {
    add('L07', ['document', 'issueDate'], 'Дата выдачи документа не может быть в будущем');
  } else if (compareDates(e.document.issueDate, e.birthDate) < 0) {
    add('L07', ['document', 'issueDate'], 'Дата выдачи документа раньше даты рождения');
  } else if (
    docType.minAgeAtIssue !== null &&
    fullYearsBetween(e.birthDate, e.document.issueDate) < docType.minAgeAtIssue
  ) {
    add(
      'L07',
      ['document', 'issueDate'],
      `Документ «${docType.name}» выдаётся с ${docType.minAgeAtIssue} лет`,
    );
  }

  // L08. Срок действия позже даты выдачи и не истёк на дату приёма.
  if (compareDates(e.document.expiryDate, e.document.issueDate) <= 0) {
    add('L08', ['document', 'expiryDate'], 'Срок действия должен быть позже даты выдачи');
  } else if (compareDates(e.document.expiryDate, e.hireDate) < 0) {
    add('L08', ['document', 'expiryDate'], 'На дату приёма срок действия документа уже истёк');
  }

  // ---------- Контакты и адреса ----------

  // L09. Район принадлежит выбранному региону.
  const checkDistrict = (key: 'registrationAddress' | 'actualAddress', a: AddressData) => {
    const district = dict.get('districts', a.districtId)!;
    if (district.regionId !== a.regionId) {
      add('L09', [key, 'districtId'], 'Район не относится к выбранному региону');
    }
  };
  checkDistrict('registrationAddress', e.registrationAddress);
  if (e.actualAddress) checkDistrict('actualAddress', e.actualAddress);

  // L10. Фактический адрес обязателен, если он не совпадает с адресом регистрации.
  if (!e.actualSameAsRegistration && e.actualAddress === null) {
    add(
      'L10',
      ['actualAddress'],
      'Заполните фактический адрес или отметьте, что он совпадает с адресом регистрации',
    );
  }

  // L11. Дополнительный телефон не совпадает с основным.
  if (e.extraPhone !== null && e.extraPhone === e.mobilePhone) {
    add('L11', ['extraPhone'], 'Дополнительный телефон совпадает с основным');
  }

  // ---------- Трудоустройство ----------

  // L12. Возраст на дату приёма — не меньше 16 лет (ст. 118 ТК).
  const ageAtHire = fullYearsBetween(e.birthDate, e.hireDate);
  if (ageAtHire < LABOR_LAW.minHiringAge) {
    add(
      'L12',
      ['hireDate'],
      `На дату приёма сотруднику меньше ${LABOR_LAW.minHiringAge} лет (ст. 118 Трудового кодекса)`,
    );
  }

  // L13. Дата договора не позже даты приёма; приём — не дальше чем на 6 месяцев вперёд.
  if (compareDates(e.contractDate, e.hireDate) > 0) {
    add('L13', ['contractDate'], 'Дата договора не может быть позже даты приёма');
  }
  if (compareDates(e.hireDate, addMonths(today, MAX_HIRE_AHEAD_MONTHS)) > 0) {
    add(
      'L13',
      ['hireDate'],
      `Дата приёма не может быть позже чем через ${MAX_HIRE_AHEAD_MONTHS} месяцев`,
    );
  }

  // L14. Срочный договор: дата окончания обязательна, позже приёма, не более 3 лет (ст. 110 ТК).
  //      Бессрочный договор: даты окончания нет.
  if (contractType.isFixedTerm) {
    if (e.contractEndDate === null) {
      add('L14', ['contractEndDate'], 'Для срочного договора укажите дату окончания');
    } else if (compareDates(e.contractEndDate, e.hireDate) <= 0) {
      add('L14', ['contractEndDate'], 'Дата окончания договора должна быть позже даты приёма');
    } else if (
      compareDates(e.contractEndDate, addYears(e.hireDate, LABOR_LAW.maxFixedTermYears)) > 0
    ) {
      add(
        'L14',
        ['contractEndDate'],
        `Срочный договор заключается не более чем на ${LABOR_LAW.maxFixedTermYears} года (ст. 110 Трудового кодекса)`,
      );
    }
  } else if (e.contractEndDate !== null) {
    add('L14', ['contractEndDate'], 'У бессрочного договора нет даты окончания');
  }

  // L15. Испытательный срок: до 3 месяцев, для руководителей — до 6 (ст. 130 ТК).
  const maxProbation = position.isExecutive
    ? LABOR_LAW.maxProbationMonthsExecutive
    : LABOR_LAW.maxProbationMonths;
  if (e.probationMonths > maxProbation) {
    add(
      'L15',
      ['probationMonths'],
      position.isExecutive
        ? `Испытательный срок для руководителя — не более ${maxProbation} месяцев (ст. 130 Трудового кодекса)`
        : `Испытательный срок — не более ${maxProbation} месяцев (ст. 130 Трудового кодекса)`,
    );
  }

  // L16. Испытание не устанавливается: при договоре на срок до 6 месяцев и лицам до 18 лет (ст. 129 ТК).
  if (e.probationMonths > 0) {
    if (ageAtHire < LABOR_LAW.noProbationUnderAge) {
      add(
        'L16',
        ['probationMonths'],
        `Испытание не устанавливается лицам до ${LABOR_LAW.noProbationUnderAge} лет (ст. 129 Трудового кодекса)`,
      );
    }
    if (
      contractType.isFixedTerm &&
      e.contractEndDate !== null &&
      compareDates(
        e.contractEndDate,
        addMonths(e.hireDate, LABOR_LAW.noProbationIfContractShorterThanMonths),
      ) < 0
    ) {
      add(
        'L16',
        ['probationMonths'],
        'Испытание не устанавливается при договоре на срок до 6 месяцев (ст. 129 Трудового кодекса)',
      );
    }
  }

  // L17. Оклад — в пределах вилки должности.
  if (
    compareMoney(e.salary, position.salaryMin) < 0 ||
    compareMoney(e.salary, position.salaryMax) > 0
  ) {
    add(
      'L17',
      ['salary'],
      `Оклад для должности «${position.name}»: от ${formatMoneyRu(position.salaryMin)} до ${formatMoneyRu(position.salaryMax)} сум`,
    );
  }

  // L18. Ставка — не больше допустимой для вида занятости.
  if (workRate.value > employmentType.maxRate) {
    add(
      'L18',
      ['workRateId'],
      `Для вида занятости «${employmentType.name}» ставка — не более ${String(employmentType.maxRate).replace('.', ',')}`,
    );
  }

  // L19. Статус «Уволен» требует даты и основания увольнения; другие статусы — запрещают их.
  if (status.isDismissed) {
    if (e.dismissalDate === null) add('L19', ['dismissalDate'], 'Укажите дату увольнения');
    if (e.dismissalReasonId === null)
      add('L19', ['dismissalReasonId'], 'Укажите основание увольнения');
  } else {
    if (e.dismissalDate !== null) {
      add('L19', ['dismissalDate'], `Дата увольнения указывается только при статусе увольнения`);
    }
    if (e.dismissalReasonId !== null) {
      add(
        'L19',
        ['dismissalReasonId'],
        'Основание увольнения указывается только при статусе увольнения',
      );
    }
  }

  // L20. Дата увольнения: не раньше даты приёма и не в будущем.
  if (e.dismissalDate !== null) {
    if (compareDates(e.dismissalDate, e.hireDate) < 0) {
      add('L20', ['dismissalDate'], 'Дата увольнения не может быть раньше даты приёма');
    } else if (compareDates(e.dismissalDate, today) > 0) {
      add('L20', ['dismissalDate'], 'Дата увольнения не может быть в будущем');
    }
  }

  // L21. Сотрудник не может быть руководителем сам себе.
  if (e.managerId !== null && ctx.employeeId && e.managerId === ctx.employeeId) {
    add('L21', ['managerId'], 'Сотрудник не может быть руководителем сам себе');
  }

  // ---------- Образование и языки ----------

  // L22. Год окончания учёбы: не раньше, чем в 14 лет, и не позже текущего года.
  const birthYear = parseLocalDate(e.birthDate)!.year;
  const currentYear = parseLocalDate(today)!.year;
  e.education.forEach((ed, i) => {
    if (ed.graduationYear < birthYear + 14) {
      add(
        'L22',
        ['education', i, 'graduationYear'],
        'Год окончания слишком близок к году рождения',
      );
    } else if (ed.graduationYear > currentYear) {
      add('L22', ['education', i, 'graduationYear'], 'Год окончания не может быть в будущем');
    }
  });

  // L23. Один язык указывается один раз.
  const seenLanguages = new Set<number>();
  e.languages.forEach((l, i) => {
    if (seenLanguages.has(l.languageId)) {
      add('L23', ['languages', i, 'languageId'], 'Этот язык уже указан');
    }
    seenLanguages.add(l.languageId);
  });

  // ---------- Воинский учёт ----------

  // L24. Для мужчин — граждан Узбекистана отношение к воинской обязанности обязательно.
  if (gender.code === 'M' && isCitizen && e.military.statusId === null) {
    add(
      'L24',
      ['military', 'statusId'],
      'Для мужчин — граждан Узбекистана укажите отношение к воинской обязанности',
    );
  }

  // L25. Звание и военный билет — только для состоящих на воинском учёте.
  const militaryStatus =
    e.military.statusId === null ? null : dict.get('militaryStatuses', e.military.statusId)!;
  if (!militaryStatus?.isRegistered) {
    if (e.military.rankId !== null) {
      add(
        'L25',
        ['military', 'rankId'],
        'Воинское звание указывается только для состоящих на воинском учёте',
      );
    }
    if (e.military.ticketNumber !== null) {
      add(
        'L25',
        ['military', 'ticketNumber'],
        'Военный билет указывается только для состоящих на воинском учёте',
      );
    }
  }

  // ---------- Контактные лица ----------

  // L26. Телефон контактного лица — не телефон самого сотрудника.
  const ownPhones = new Set([e.mobilePhone, e.extraPhone].filter((p): p is string => p !== null));
  e.emergencyContacts.forEach((c, i) => {
    if (ownPhones.has(c.phone)) {
      add(
        'L26',
        ['emergencyContacts', i, 'phone'],
        'Это телефон самого сотрудника — укажите телефон контактного лица',
      );
    }
  });

  // ---------- Банковские реквизиты ----------

  // L27. Банк и счёт указываются вместе.
  if (e.bank.bankId !== null && e.bank.accountNumber === null) {
    add('L27', ['bank', 'accountNumber'], 'Укажите расчётный счёт в выбранном банке');
  }
  if (e.bank.bankId === null && e.bank.accountNumber !== null) {
    add('L27', ['bank', 'bankId'], 'Выберите банк, в котором открыт счёт');
  }

  // L28. Зарплатный счёт — в национальной валюте (код валюты 000).
  if (
    e.bank.accountNumber !== null &&
    accountCurrencyCode(e.bank.accountNumber) !== UZS_CURRENCY_CODE
  ) {
    add(
      'L28',
      ['bank', 'accountNumber'],
      'Зарплатный счёт должен быть в сумах: цифры 6–8 номера — 000',
    );
  }

  return issues;
}

/** Окно предупреждения об истечении документа. */
export const DOCUMENT_EXPIRY_WARNING_DAYS = 90;

const MALE_PATRONYMIC = /(вич|ич|ўғли|угли|оглы|o'g'li|ogli|ugli|ovich|evich)$/i;
const FEMALE_PATRONYMIC = /(вна|чна|ична|қизи|кизи|кызы|qizi|kizi|ovna|evna)$/i;

/**
 * Предупреждения: не блокируют сохранение, но обращают внимание
 * на вероятную ошибку или на то, что скоро потребует действий.
 */
export function employeeWarnings(e: EmployeeData, ctx: RuleContext): RuleIssue[] {
  const warnings: RuleIssue[] = [];
  const add = (rule: string, path: IssuePath, message: string) =>
    warnings.push({ rule, path, message });

  // W01. Документ истёк или скоро истечёт.
  if (compareDates(e.document.expiryDate, ctx.today) < 0) {
    add(
      'W01',
      ['document', 'expiryDate'],
      'Срок действия документа истёк — обновите данные документа',
    );
  } else if (fullDaysBetween(ctx.today, e.document.expiryDate) <= DOCUMENT_EXPIRY_WARNING_DAYS) {
    add(
      'W01',
      ['document', 'expiryDate'],
      `Срок действия документа истекает ${formatDateRu(e.document.expiryDate)}`,
    );
  }

  // W02. Отчество не согласуется с полом.
  const gender = ctx.dictionaries.get('genders', e.genderId);
  if (gender && e.middleName) {
    const name = e.middleName.toLowerCase();
    if (gender.code === 'F' && MALE_PATRONYMIC.test(name)) {
      add('W02', ['middleName'], 'Отчество похоже на мужское — проверьте пол и отчество');
    }
    if (gender.code === 'M' && FEMALE_PATRONYMIC.test(name)) {
      add('W02', ['middleName'], 'Отчество похоже на женское — проверьте пол и отчество');
    }
  }

  // W03. Приём на работу в будущем.
  if (compareDates(e.hireDate, ctx.today) > 0) {
    add('W03', ['hireDate'], `Дата приёма в будущем: ${formatDateRu(e.hireDate)}`);
  }

  return warnings;
}

function fullDaysBetween(from: LocalDate, to: LocalDate): number {
  const a = parseLocalDate(from)!;
  const b = parseLocalDate(to)!;
  return Math.round(
    (Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86_400_000,
  );
}
