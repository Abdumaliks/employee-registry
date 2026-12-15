/**
 * Подписи реквизитов анкеты и их форматирование для показа: просмотр анкеты
 * и история изменений, где сервер отдаёт пути полей и номера записей справочников.
 */
import {
  formatDateRu,
  formatMoneyRu,
  formatUzPhone,
  isLocalDate,
  type DictionaryLookup,
  type DictionaryName,
} from '@employee-registry/shared';

interface FieldMeta {
  label: string;
  dictionary?: DictionaryName;
  kind?: 'date' | 'money' | 'phone' | 'boolean';
}

const FIELDS: Record<string, FieldMeta> = {
  lastName: { label: 'Фамилия' },
  firstName: { label: 'Имя' },
  middleName: { label: 'Отчество' },
  noMiddleName: { label: 'Нет отчества', kind: 'boolean' },
  birthDate: { label: 'Дата рождения', kind: 'date' },
  genderId: { label: 'Пол', dictionary: 'genders' },
  citizenshipId: { label: 'Гражданство', dictionary: 'countries' },
  birthCountryId: { label: 'Страна рождения', dictionary: 'countries' },
  birthPlace: { label: 'Место рождения' },
  maritalStatusId: { label: 'Семейное положение', dictionary: 'maritalStatuses' },
  childrenCount: { label: 'Количество детей' },
  pinfl: { label: 'ПИНФЛ' },
  inn: { label: 'ИНН' },
  'document.typeId': { label: 'Тип документа', dictionary: 'documentTypes' },
  'document.series': { label: 'Серия документа' },
  'document.number': { label: 'Номер документа' },
  'document.issueDate': { label: 'Дата выдачи документа', kind: 'date' },
  'document.expiryDate': { label: 'Срок действия документа', kind: 'date' },
  'document.issuedBy': { label: 'Кем выдан документ' },
  mobilePhone: { label: 'Мобильный телефон', kind: 'phone' },
  extraPhone: { label: 'Дополнительный телефон', kind: 'phone' },
  personalEmail: { label: 'Личная электронная почта' },
  workEmail: { label: 'Рабочая электронная почта' },
  actualSameAsRegistration: {
    label: 'Фактический адрес совпадает с регистрацией',
    kind: 'boolean',
  },
  regionId: { label: 'Регион', dictionary: 'regions' },
  districtId: { label: 'Район / город', dictionary: 'districts' },
  street: { label: 'Улица, махалля' },
  house: { label: 'Дом' },
  apartment: { label: 'Квартира' },
  postalCode: { label: 'Почтовый индекс' },
  departmentId: { label: 'Подразделение', dictionary: 'departments' },
  positionId: { label: 'Должность', dictionary: 'positions' },
  employmentTypeId: { label: 'Вид занятости', dictionary: 'employmentTypes' },
  contractTypeId: { label: 'Тип договора', dictionary: 'contractTypes' },
  contractNumber: { label: 'Номер трудового договора' },
  contractDate: { label: 'Дата договора', kind: 'date' },
  hireDate: { label: 'Дата приёма', kind: 'date' },
  contractEndDate: { label: 'Дата окончания договора', kind: 'date' },
  probationMonths: { label: 'Испытательный срок, мес.' },
  salary: { label: 'Оклад', kind: 'money' },
  workRateId: { label: 'Ставка', dictionary: 'workRates' },
  workScheduleId: { label: 'График работы', dictionary: 'workSchedules' },
  managerId: { label: 'Руководитель' },
  statusId: { label: 'Статус', dictionary: 'employeeStatuses' },
  dismissalDate: { label: 'Дата увольнения', kind: 'date' },
  dismissalReasonId: { label: 'Основание увольнения', dictionary: 'dismissalReasons' },
  levelId: { label: 'Уровень', dictionary: 'educationLevels' },
  institution: { label: 'Учебное заведение' },
  specialty: { label: 'Специальность' },
  graduationYear: { label: 'Год окончания' },
  diplomaNumber: { label: 'Номер диплома' },
  languageId: { label: 'Язык', dictionary: 'languages' },
  'military.statusId': {
    label: 'Отношение к воинской обязанности',
    dictionary: 'militaryStatuses',
  },
  'military.rankId': { label: 'Воинское звание', dictionary: 'militaryRanks' },
  'military.ticketNumber': { label: 'Номер военного билета' },
  fullName: { label: 'ФИО' },
  relationTypeId: { label: 'Степень родства', dictionary: 'relationTypes' },
  phone: { label: 'Телефон', kind: 'phone' },
  'bank.bankId': { label: 'Банк', dictionary: 'banks' },
  'bank.accountNumber': { label: 'Расчётный счёт' },
  note: { label: 'Примечание' },
};

const GROUPS: Record<string, string> = {
  registrationAddress: 'Адрес регистрации',
  actualAddress: 'Фактический адрес',
  education: 'Образование',
  languages: 'Язык',
  emergencyContacts: 'Контактное лицо',
};

/** Уровень владения в блоке «Языки» — свой справочник при том же имени поля levelId. */
const LANGUAGE_LEVEL: FieldMeta = { label: 'Уровень владения', dictionary: 'languageLevels' };

/** «education.0.graduationYear» -> подпись и способ показа значения. */
export function describePath(path: string): FieldMeta {
  const direct = FIELDS[path];
  if (direct) return direct;
  const parts = path.split('.');
  const group = parts[0] ?? '';
  const groupTitle = GROUPS[group];
  if (!groupTitle) return { label: path };
  const index = parts.length >= 3 && /^\d+$/.test(parts[1] ?? '') ? Number(parts[1]) + 1 : null;
  const leaf = parts.at(-1) ?? '';
  const meta =
    group === 'languages' && leaf === 'levelId'
      ? LANGUAGE_LEVEL
      : (FIELDS[leaf] ?? { label: leaf });
  return { ...meta, label: `${groupTitle}${index ? ` ${index}` : ''} — ${meta.label}` };
}

/** Значение поля для показа человеку: даты, суммы, телефоны, названия из справочников. */
export function formatValue(path: string, value: unknown, lookup: DictionaryLookup | null): string {
  if (value === null || value === undefined || value === '') return '—';
  if (Array.isArray(value)) return value.length === 0 ? '—' : `${value.length} шт.`;
  const meta = describePath(path);
  if (meta.dictionary && typeof value === 'number') {
    return lookup?.get(meta.dictionary, value)?.name ?? `№ ${value}`;
  }
  if (typeof value === 'boolean') return value ? 'да' : 'нет';
  if (typeof value === 'string') {
    if (meta.kind === 'date' && isLocalDate(value)) return formatDateRu(value);
    if (meta.kind === 'money') return `${formatMoneyRu(value)} сум`;
    if (meta.kind === 'phone') return formatUzPhone(value);
    return value;
  }
  return typeof value === 'number' ? String(value) : JSON.stringify(value);
}
