/**
 * Справочники. Каждое значение, выбираемое в анкете из списка, хранится
 * в отдельной таблице-справочнике и передаётся в API по id.
 *
 * Логический контроль опирается на признаки записей справочника
 * (например, «договор срочный», «статус означает увольнение»), а не на
 * зашитые в код названия. Поведение меняется данными, без правки кода.
 */

export interface DictionaryItem {
  id: number;
  /** Устойчивый код записи (не меняется при переименовании). */
  code: string;
  name: string;
  /** Неактивные записи не предлагаются для выбора, но остаются в старых анкетах. */
  isActive: boolean;
  sortOrder: number;
}

export interface GenderItem extends DictionaryItem {
  /** 'M' — мужской, 'F' — женский. */
  code: 'M' | 'F';
}

export interface CountryItem extends DictionaryItem {
  /** Код ISO 3166-1 alpha-2: 'UZ', 'RU', … */
  code: string;
}

export interface DistrictItem extends DictionaryItem {
  regionId: number;
}

export type DocumentHolder = 'citizen' | 'foreigner' | 'any';

export interface DocumentTypeItem extends DictionaryItem {
  /** Регулярное выражение серии, например '^[A-Z]{2}$'. */
  seriesPattern: string;
  /** Подсказка формата серии для сообщения об ошибке: «2 латинские буквы». */
  seriesHint: string;
  numberPattern: string;
  numberHint: string;
  /** Кому выдаётся документ: гражданам РУз, иностранцам или всем. */
  holder: DocumentHolder;
  /** Минимальный возраст владельца на дату выдачи (null — без ограничения). */
  minAgeAtIssue: number | null;
}

export interface DepartmentItem extends DictionaryItem {
  parentId: number | null;
}

export interface PositionItem extends DictionaryItem {
  /**
   * Руководитель организации, заместитель, главный бухгалтер или руководитель
   * обособленного подразделения: испытательный срок до 6 месяцев (ст. 130 ТК).
   */
  isExecutive: boolean;
  /** Вилка оклада, сум: строки вида '5000000.00'. */
  salaryMin: string;
  salaryMax: string;
}

export interface EmploymentTypeItem extends DictionaryItem {
  /** Наибольшая допустимая ставка для вида занятости (политика организации). */
  maxRate: number;
}

export interface ContractTypeItem extends DictionaryItem {
  /** Срочный договор: дата окончания обязательна (ст. 110 ТК). */
  isFixedTerm: boolean;
}

export interface WorkRateItem extends DictionaryItem {
  /** Доля ставки: 0.25, 0.5, 0.75, 1. */
  value: number;
}

export interface EmployeeStatusItem extends DictionaryItem {
  /** Статус означает увольнение: нужны дата и основание. */
  isDismissed: boolean;
}

export interface MilitaryStatusItem extends DictionaryItem {
  /** Состоит на воинском учёте: можно указать звание и военный билет. */
  isRegistered: boolean;
}

export interface BankItem extends DictionaryItem {
  /** МФО — код банка (5 цифр). */
  code: string;
}

/** Все справочники анкеты и типы их записей. */
export interface DictionaryMap {
  genders: GenderItem;
  countries: CountryItem;
  regions: DictionaryItem;
  districts: DistrictItem;
  maritalStatuses: DictionaryItem;
  documentTypes: DocumentTypeItem;
  departments: DepartmentItem;
  positions: PositionItem;
  employmentTypes: EmploymentTypeItem;
  contractTypes: ContractTypeItem;
  workRates: WorkRateItem;
  workSchedules: DictionaryItem;
  employeeStatuses: EmployeeStatusItem;
  dismissalReasons: DictionaryItem;
  educationLevels: DictionaryItem;
  languages: DictionaryItem;
  languageLevels: DictionaryItem;
  militaryStatuses: MilitaryStatusItem;
  militaryRanks: DictionaryItem;
  relationTypes: DictionaryItem;
  banks: BankItem;
}

export type DictionaryName = keyof DictionaryMap;

export const DICTIONARY_NAMES = [
  'genders',
  'countries',
  'regions',
  'districts',
  'maritalStatuses',
  'documentTypes',
  'departments',
  'positions',
  'employmentTypes',
  'contractTypes',
  'workRates',
  'workSchedules',
  'employeeStatuses',
  'dismissalReasons',
  'educationLevels',
  'languages',
  'languageLevels',
  'militaryStatuses',
  'militaryRanks',
  'relationTypes',
  'banks',
] as const satisfies readonly DictionaryName[];

/** Названия справочников для сообщений и интерфейса. */
export const DICTIONARY_TITLES: Record<DictionaryName, string> = {
  genders: 'Пол',
  countries: 'Страны',
  regions: 'Регионы',
  districts: 'Районы и города',
  maritalStatuses: 'Семейное положение',
  documentTypes: 'Типы документов',
  departments: 'Подразделения',
  positions: 'Должности',
  employmentTypes: 'Виды занятости',
  contractTypes: 'Типы договоров',
  workRates: 'Ставки',
  workSchedules: 'Графики работы',
  employeeStatuses: 'Статусы сотрудников',
  dismissalReasons: 'Основания увольнения',
  educationLevels: 'Уровни образования',
  languages: 'Языки',
  languageLevels: 'Уровни владения языком',
  militaryStatuses: 'Отношение к воинской обязанности',
  militaryRanks: 'Воинские звания',
  relationTypes: 'Степени родства',
  banks: 'Банки',
};

/** Набор справочников: на клиенте — из ответа API, на сервере — из кэша. */
export type DictionarySet = { [K in DictionaryName]: readonly DictionaryMap[K][] };

/** Быстрый поиск записи справочника по id. */
export interface DictionaryLookup {
  get<K extends DictionaryName>(name: K, id: number): DictionaryMap[K] | undefined;
}

type DictionaryIndex = { [K in DictionaryName]: ReadonlyMap<number, DictionaryMap[K]> };

function byId<T extends DictionaryItem>(items: readonly T[] = []): ReadonlyMap<number, T> {
  return new Map(items.map((item) => [item.id, item]));
}

export function createDictionaryLookup(set: Partial<DictionarySet>): DictionaryLookup {
  const index: DictionaryIndex = {
    genders: byId(set.genders),
    countries: byId(set.countries),
    regions: byId(set.regions),
    districts: byId(set.districts),
    maritalStatuses: byId(set.maritalStatuses),
    documentTypes: byId(set.documentTypes),
    departments: byId(set.departments),
    positions: byId(set.positions),
    employmentTypes: byId(set.employmentTypes),
    contractTypes: byId(set.contractTypes),
    workRates: byId(set.workRates),
    workSchedules: byId(set.workSchedules),
    employeeStatuses: byId(set.employeeStatuses),
    dismissalReasons: byId(set.dismissalReasons),
    educationLevels: byId(set.educationLevels),
    languages: byId(set.languages),
    languageLevels: byId(set.languageLevels),
    militaryStatuses: byId(set.militaryStatuses),
    militaryRanks: byId(set.militaryRanks),
    relationTypes: byId(set.relationTypes),
    banks: byId(set.banks),
  };
  return {
    get: (name, id) => index[name].get(id),
  };
}
