/**
 * Начальные значения небольших справочников.
 *
 * Коды (code) устойчивы: по ним на записи ссылаются демо-данные и тесты.
 * Названия можно менять, код — нет. Ненужную запись деактивируют (is_active = false),
 * а не удаляют: на неё могут ссылаться существующие анкеты.
 */

export interface Row {
  code: string;
  name: string;
}

export const GENDERS: Row[] = [
  { code: 'M', name: 'Мужской' },
  { code: 'F', name: 'Женский' },
];

export const MARITAL_STATUSES: Row[] = [
  { code: 'SINGLE', name: 'Не состоит в браке' },
  { code: 'MARRIED', name: 'Состоит в браке' },
  { code: 'DIVORCED', name: 'Разведён (разведена)' },
  { code: 'WIDOWED', name: 'Вдовец (вдова)' },
];

export interface DocumentTypeRow extends Row {
  seriesPattern: string;
  seriesHint: string;
  numberPattern: string;
  numberHint: string;
  holder: 'citizen' | 'foreigner' | 'any';
  minAgeAtIssue: number | null;
}

const TWO_LETTERS = { seriesPattern: '^[A-Z]{2}$', seriesHint: '2 латинские буквы' };
const SEVEN_DIGITS = { numberPattern: '^[0-9]{7}$', numberHint: '7 цифр' };

export const DOCUMENT_TYPES: DocumentTypeRow[] = [
  {
    code: 'UZ_ID_CARD',
    name: 'ID-карта гражданина Республики Узбекистан',
    ...TWO_LETTERS,
    ...SEVEN_DIGITS,
    holder: 'citizen',
    minAgeAtIssue: null,
  },
  {
    code: 'UZ_PASSPORT',
    name: 'Паспорт гражданина Республики Узбекистан',
    ...TWO_LETTERS,
    ...SEVEN_DIGITS,
    holder: 'citizen',
    minAgeAtIssue: null,
  },
  {
    code: 'RESIDENCE_PERMIT',
    name: 'Вид на жительство в Республике Узбекистан',
    ...TWO_LETTERS,
    ...SEVEN_DIGITS,
    holder: 'foreigner',
    minAgeAtIssue: null,
  },
  {
    code: 'STATELESS_ID',
    name: 'Удостоверение личности лица без гражданства',
    ...TWO_LETTERS,
    ...SEVEN_DIGITS,
    holder: 'foreigner',
    minAgeAtIssue: null,
  },
  {
    code: 'FOREIGN_PASSPORT',
    name: 'Паспорт иностранного гражданина',
    seriesPattern: '^[A-Z0-9]{0,4}$',
    seriesHint: 'до 4 латинских букв или цифр (может отсутствовать)',
    numberPattern: '^[A-Z0-9]{5,12}$',
    numberHint: 'от 5 до 12 латинских букв или цифр',
    holder: 'foreigner',
    minAgeAtIssue: null,
  },
];

export const ADDRESS_TYPES: Row[] = [
  { code: 'REGISTRATION', name: 'Адрес постоянной регистрации' },
  { code: 'ACTUAL', name: 'Фактический адрес проживания' },
];

export interface DepartmentRow extends Row {
  parentCode: string | null;
}

/** Пример организационной структуры. Настраивается под организацию. */
export const DEPARTMENTS: DepartmentRow[] = [
  { code: 'MANAGEMENT', name: 'Руководство', parentCode: null },
  { code: 'IT', name: 'Департамент информационных технологий', parentCode: null },
  { code: 'IT_DEV', name: 'Управление разработки программного обеспечения', parentCode: 'IT' },
  { code: 'IT_OPS', name: 'Управление эксплуатации информационных систем', parentCode: 'IT' },
  { code: 'IT_DATA', name: 'Отдел баз данных', parentCode: 'IT' },
  { code: 'INFOSEC', name: 'Департамент информационной безопасности', parentCode: null },
  { code: 'HR', name: 'Отдел кадров', parentCode: null },
  { code: 'FINANCE', name: 'Бухгалтерия', parentCode: null },
  { code: 'LEGAL', name: 'Юридический отдел', parentCode: null },
  { code: 'BRANCH_SAMARKAND', name: 'Самаркандский филиал', parentCode: null },
];

export interface PositionRow extends Row {
  isExecutive: boolean;
  salaryMin: string;
  salaryMax: string;
}

/**
 * Пример штатного расписания: должности и вилки окладов (сум).
 * isExecutive — категории из ст. 130 ТК: руководитель организации, заместитель,
 * главный бухгалтер, руководитель обособленного подразделения (филиала).
 */
export const POSITIONS: PositionRow[] = [
  {
    code: 'DIRECTOR',
    name: 'Директор',
    isExecutive: true,
    salaryMin: '45000000.00',
    salaryMax: '95000000.00',
  },
  {
    code: 'DEPUTY_DIRECTOR',
    name: 'Заместитель директора',
    isExecutive: true,
    salaryMin: '38000000.00',
    salaryMax: '80000000.00',
  },
  {
    code: 'CHIEF_ACCOUNTANT',
    name: 'Главный бухгалтер',
    isExecutive: true,
    salaryMin: '28000000.00',
    salaryMax: '55000000.00',
  },
  {
    code: 'BRANCH_HEAD',
    name: 'Директор филиала',
    isExecutive: true,
    salaryMin: '30000000.00',
    salaryMax: '60000000.00',
  },
  {
    code: 'DEPARTMENT_HEAD',
    name: 'Начальник управления',
    isExecutive: false,
    salaryMin: '30000000.00',
    salaryMax: '60000000.00',
  },
  {
    code: 'TEAM_LEAD',
    name: 'Руководитель группы разработки',
    isExecutive: false,
    salaryMin: '28000000.00',
    salaryMax: '50000000.00',
  },
  {
    code: 'LEAD_DEVELOPER',
    name: 'Ведущий разработчик',
    isExecutive: false,
    salaryMin: '20000000.00',
    salaryMax: '45000000.00',
  },
  {
    code: 'SENIOR_DEVELOPER',
    name: 'Старший разработчик',
    isExecutive: false,
    salaryMin: '15000000.00',
    salaryMax: '35000000.00',
  },
  {
    code: 'DEVELOPER',
    name: 'Разработчик',
    isExecutive: false,
    salaryMin: '9000000.00',
    salaryMax: '22000000.00',
  },
  {
    code: 'JUNIOR_DEVELOPER',
    name: 'Младший разработчик',
    isExecutive: false,
    salaryMin: '5000000.00',
    salaryMax: '11000000.00',
  },
  {
    code: 'DBA',
    name: 'Администратор баз данных',
    isExecutive: false,
    salaryMin: '15000000.00',
    salaryMax: '38000000.00',
  },
  {
    code: 'SYSADMIN',
    name: 'Системный администратор',
    isExecutive: false,
    salaryMin: '8000000.00',
    salaryMax: '20000000.00',
  },
  {
    code: 'SECURITY_ENGINEER',
    name: 'Специалист по информационной безопасности',
    isExecutive: false,
    salaryMin: '12000000.00',
    salaryMax: '32000000.00',
  },
  {
    code: 'QA_ENGINEER',
    name: 'Инженер по тестированию',
    isExecutive: false,
    salaryMin: '8000000.00',
    salaryMax: '22000000.00',
  },
  {
    code: 'HR_SPECIALIST',
    name: 'Специалист по кадрам',
    isExecutive: false,
    salaryMin: '6000000.00',
    salaryMax: '14000000.00',
  },
  {
    code: 'ACCOUNTANT',
    name: 'Бухгалтер',
    isExecutive: false,
    salaryMin: '6000000.00',
    salaryMax: '15000000.00',
  },
  {
    code: 'LAWYER',
    name: 'Юрист',
    isExecutive: false,
    salaryMin: '8000000.00',
    salaryMax: '20000000.00',
  },
];

export interface EmploymentTypeRow extends Row {
  maxRate: string;
}

/** maxRate — политика организации (в ТК РУз ограничение для совместителей не найдено). */
export const EMPLOYMENT_TYPES: EmploymentTypeRow[] = [
  { code: 'MAIN', name: 'Основное место работы', maxRate: '1.00' },
  { code: 'INTERNAL_PART_TIME', name: 'Внутреннее совместительство', maxRate: '0.50' },
  { code: 'EXTERNAL_PART_TIME', name: 'Внешнее совместительство', maxRate: '0.50' },
];

export interface ContractTypeRow extends Row {
  isFixedTerm: boolean;
}

export const CONTRACT_TYPES: ContractTypeRow[] = [
  { code: 'INDEFINITE', name: 'Бессрочный трудовой договор', isFixedTerm: false },
  { code: 'FIXED_TERM', name: 'Срочный трудовой договор', isFixedTerm: true },
];

export interface WorkRateRow extends Row {
  value: string;
}

export const WORK_RATES: WorkRateRow[] = [
  { code: 'R025', name: '0,25 ставки', value: '0.25' },
  { code: 'R050', name: '0,5 ставки', value: '0.50' },
  { code: 'R075', name: '0,75 ставки', value: '0.75' },
  { code: 'R100', name: '1,0 ставка', value: '1.00' },
];

export const WORK_SCHEDULES: Row[] = [
  { code: 'FIVE_DAY', name: 'Пятидневная рабочая неделя' },
  { code: 'SIX_DAY', name: 'Шестидневная рабочая неделя' },
  { code: 'SHIFT', name: 'Сменный график' },
  { code: 'FLEXIBLE', name: 'Гибкий график' },
  { code: 'REMOTE', name: 'Дистанционная работа' },
];

export interface EmployeeStatusRow extends Row {
  isDismissed: boolean;
}

export const EMPLOYEE_STATUSES: EmployeeStatusRow[] = [
  { code: 'ACTIVE', name: 'Работает', isDismissed: false },
  { code: 'ON_LEAVE', name: 'В отпуске', isDismissed: false },
  { code: 'CHILDCARE_LEAVE', name: 'В отпуске по уходу за ребёнком', isDismissed: false },
  { code: 'DISMISSED', name: 'Уволен', isDismissed: true },
];

export const DISMISSAL_REASONS: Row[] = [
  { code: 'AGREEMENT', name: 'По соглашению сторон' },
  { code: 'EMPLOYEE_INITIATIVE', name: 'По инициативе работника' },
  { code: 'EMPLOYER_INITIATIVE', name: 'По инициативе работодателя' },
  { code: 'CONTRACT_EXPIRED', name: 'Истечение срока трудового договора' },
  { code: 'TRANSFER', name: 'Перевод к другому работодателю' },
  { code: 'INDEPENDENT_CIRCUMSTANCES', name: 'По обстоятельствам, не зависящим от воли сторон' },
];

export const EDUCATION_LEVELS: Row[] = [
  { code: 'GENERAL_SECONDARY', name: 'Общее среднее' },
  { code: 'SECONDARY_SPECIAL', name: 'Среднее специальное, профессиональное' },
  { code: 'HIGHER_BACHELOR', name: 'Высшее (бакалавриат)' },
  { code: 'HIGHER_MASTER', name: 'Высшее (магистратура)' },
  { code: 'PHD', name: 'Доктор философии (PhD)' },
  { code: 'DSC', name: 'Доктор наук (DSc)' },
];

/** Языки (ISO 639). Названия — Unicode CLDR, с заглавной буквы. */
export const LANGUAGES: Row[] = [
  { code: 'uz', name: 'Узбекский' },
  { code: 'ru', name: 'Русский' },
  { code: 'en', name: 'Английский' },
  { code: 'kaa', name: 'Каракалпакский' },
  { code: 'kk', name: 'Казахский' },
  { code: 'ky', name: 'Киргизский' },
  { code: 'tg', name: 'Таджикский' },
  { code: 'tk', name: 'Туркменский' },
  { code: 'tr', name: 'Турецкий' },
  { code: 'de', name: 'Немецкий' },
  { code: 'fr', name: 'Французский' },
  { code: 'es', name: 'Испанский' },
  { code: 'it', name: 'Итальянский' },
  { code: 'zh', name: 'Китайский' },
  { code: 'ko', name: 'Корейский' },
  { code: 'ja', name: 'Японский' },
  { code: 'ar', name: 'Арабский' },
  { code: 'fa', name: 'Персидский' },
  { code: 'hi', name: 'Хинди' },
];

export const LANGUAGE_LEVELS: Row[] = [
  { code: 'NATIVE', name: 'Родной' },
  { code: 'C2', name: 'C2 — в совершенстве' },
  { code: 'C1', name: 'C1 — продвинутый' },
  { code: 'B2', name: 'B2 — выше среднего' },
  { code: 'B1', name: 'B1 — средний' },
  { code: 'A2', name: 'A2 — элементарный' },
  { code: 'A1', name: 'A1 — начальный' },
];

export interface MilitaryStatusRow extends Row {
  isRegistered: boolean;
}

export const MILITARY_STATUSES: MilitaryStatusRow[] = [
  { code: 'RESERVIST', name: 'Военнообязанный (состоит на воинском учёте)', isRegistered: true },
  { code: 'CONSCRIPT', name: 'Призывник (состоит на воинском учёте)', isRegistered: true },
  { code: 'EXEMPT', name: 'Освобождён от воинской обязанности', isRegistered: false },
  { code: 'NOT_LIABLE', name: 'Невоеннообязанный', isRegistered: false },
];

export const MILITARY_RANKS: Row[] = [
  { code: 'PRIVATE', name: 'Рядовой' },
  { code: 'CORPORAL', name: 'Ефрейтор' },
  { code: 'JUNIOR_SERGEANT', name: 'Младший сержант' },
  { code: 'SERGEANT', name: 'Сержант' },
  { code: 'SENIOR_SERGEANT', name: 'Старший сержант' },
  { code: 'SERGEANT_MAJOR', name: 'Старшина' },
  { code: 'WARRANT_OFFICER', name: 'Прапорщик' },
  { code: 'LIEUTENANT', name: 'Лейтенант' },
  { code: 'SENIOR_LIEUTENANT', name: 'Старший лейтенант' },
  { code: 'CAPTAIN', name: 'Капитан' },
  { code: 'MAJOR', name: 'Майор' },
  { code: 'LIEUTENANT_COLONEL', name: 'Подполковник' },
  { code: 'COLONEL', name: 'Полковник' },
];

export const RELATION_TYPES: Row[] = [
  { code: 'SPOUSE', name: 'Супруг (супруга)' },
  { code: 'FATHER', name: 'Отец' },
  { code: 'MOTHER', name: 'Мать' },
  { code: 'SON', name: 'Сын' },
  { code: 'DAUGHTER', name: 'Дочь' },
  { code: 'BROTHER', name: 'Брат' },
  { code: 'SISTER', name: 'Сестра' },
  { code: 'OTHER_RELATIVE', name: 'Другой родственник' },
  { code: 'OTHER', name: 'Иное' },
];

export const ROLES: Row[] = [
  { code: 'ADMIN', name: 'Администратор' },
  { code: 'HR', name: 'Кадровик' },
  { code: 'VIEWER', name: 'Наблюдатель' },
];
