/**
 * Генератор демонстрационных анкет. Все данные вымышлены: ФИО собираются
 * из списков, ПИНФЛ строится по алгоритму, e-mail — на зарезервированном
 * домене example.com, телефоны — последовательные.
 *
 * Генератор детерминирован (одинаковое зерно — одинаковые анкеты), а каждая
 * анкета проходит полную проверку validateEmployee — ту же, что и ввод пользователя.
 */
import {
  addDays,
  addYears,
  buildPinfl,
  compareDates,
  createDictionaryLookup,
  parseLocalDate,
  validateEmployee,
  type DictionaryItem,
  type DictionarySet,
  type EmployeeData,
  type EmployeeFormValues,
  type LocalDate,
} from '@employee-registry/shared';

/** Простой детерминированный генератор псевдослучайных чисел (mulberry32). */
export function createRandom(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T => {
      const item = items[Math.floor(next() * items.length)];
      if (item === undefined) throw new Error('Пустой список для выбора');
      return item;
    },
    chance: (p: number) => next() < p,
  };
}
type Random = ReturnType<typeof createRandom>;

const MALE_NAMES = [
  'Азиз',
  'Бобур',
  'Жасур',
  'Шерзод',
  'Рустам',
  'Улугбек',
  'Тимур',
  'Фаррух',
  'Санжар',
  'Акмал',
  'Дилшод',
  'Отабек',
  'Сардор',
  'Алишер',
  'Бахтиёр',
  'Нодир',
  'Дмитрий',
  'Алексей',
  'Сергей',
  'Андрей',
];
const FEMALE_NAMES = [
  'Нигора',
  'Дильноза',
  'Мадина',
  'Гульнора',
  'Шахноза',
  'Камола',
  'Севара',
  'Малика',
  'Зарина',
  'Феруза',
  'Нилуфар',
  'Лола',
  'Юлдуз',
  'Анна',
  'Елена',
  'Ольга',
  'Наталья',
  'Ирина',
];
/** Фамилии в мужской форме; женская — с окончанием «а». */
const SURNAMES = [
  'Каримов',
  'Рахимов',
  'Юсупов',
  'Алиев',
  'Ташкентов',
  'Мирзаев',
  'Хасанов',
  'Усманов',
  'Абдуллаев',
  'Исмаилов',
  'Назаров',
  'Турсунов',
  'Саидов',
  'Эргашев',
  'Холматов',
  'Ахмедов',
  'Султанов',
  'Иванов',
  'Петров',
  'Смирнов',
  'Ким',
  'Пак',
];
/** Имена отцов и отчества: мужское, женское. */
const FATHERS: [string, string][] = [
  ['Рустамович', 'Рустамовна'],
  ['Алишерович', 'Алишеровна'],
  ['Бахтиёрович', 'Бахтиёровна'],
  ['Шухратович', 'Шухратовна'],
  ['Абдуллаевич', 'Абдуллаевна'],
  ['Тахирович', 'Тахировна'],
  ['Улугбекович', 'Улугбековна'],
  ['Икромович', 'Икромовна'],
  ['Сергеевич', 'Сергеевна'],
  ['Александрович', 'Александровна'],
];
const STREETS = [
  'улица Амира Темура',
  'улица Мустакиллик',
  'улица Навои',
  'улица Бабура',
  'улица Шота Руставели',
  'проспект Мирзо Улугбека',
  'улица Бунёдкор',
  'махалля Ширин',
  'махалля Навбахор',
];
const INSTITUTIONS: [string, string][] = [
  ['Ташкентский университет информационных технологий', 'Программная инженерия'],
  ['Национальный университет Узбекистана', 'Прикладная математика'],
  ['Ташкентский государственный экономический университет', 'Финансы'],
  ['Ташкентский государственный юридический университет', 'Юриспруденция'],
  ['Ташкентский государственный технический университет', 'Информационные системы'],
  ['Самаркандский государственный университет', 'Информатика'],
];

const TRANSLIT: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'yo',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};
const latin = (s: string) => s.toLowerCase().replace(/[а-яё]/g, (c) => TRANSLIT[c] ?? c);

function byCode<T extends DictionaryItem>(items: readonly T[], code: string): T {
  const item = items.find((i) => i.code === code);
  if (!item) throw new Error(`В справочнике нет записи с кодом ${code}`);
  return item;
}

function between(r: Random, from: LocalDate, to: LocalDate): LocalDate {
  const a = parseLocalDate(from)!;
  const b = parseLocalDate(to)!;
  const days = Math.round(
    (Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86_400_000,
  );
  return addDays(from, r.int(0, Math.max(0, days)));
}

const maxDate = (a: LocalDate, b: LocalDate) => (compareDates(a, b) >= 0 ? a : b);

/** Сумма, округлённая до 100 000 сум, в пределах вилки должности. */
function salaryInRange(r: Random, min: string, max: string): string {
  const lo = Math.ceil(Number(min) / 100_000);
  const hi = Math.floor(Number(max) / 100_000);
  return `${r.int(lo, hi) * 100_000}.00`;
}

export interface DemoEmployee {
  values: EmployeeFormValues;
  /** Индекс анкеты-руководителя в этом же списке (или null). */
  managerIndex: number | null;
}

/**
 * Готовит count корректных анкет. Первые анкеты — руководители подразделений:
 * на них ссылаются остальные сотрудники тех же подразделений.
 */
export function generateDemoEmployees(
  dict: DictionarySet,
  today: LocalDate,
  count: number,
  seed = 20261214,
): DemoEmployee[] {
  const r = createRandom(seed);
  const uz = byCode(dict.countries, 'UZ');
  const foreignCountries = ['RU', 'KZ', 'KG'].map((c) => byCode(dict.countries, c));
  const idCard = byCode(dict.documentTypes, 'UZ_ID_CARD');
  const foreignPassport = byCode(dict.documentTypes, 'FOREIGN_PASSPORT');
  const male = byCode(dict.genders, 'M');
  const female = byCode(dict.genders, 'F');
  const indefinite = byCode(dict.contractTypes, 'INDEFINITE');
  const fixedTerm = byCode(dict.contractTypes, 'FIXED_TERM');
  const mainJob = byCode(dict.employmentTypes, 'MAIN');
  const partTime = byCode(dict.employmentTypes, 'EXTERNAL_PART_TIME');
  const fullRate = byCode(dict.workRates, 'R100');
  const halfRate = byCode(dict.workRates, 'R050');
  const active = byCode(dict.employeeStatuses, 'ACTIVE');
  const dismissed = byCode(dict.employeeStatuses, 'DISMISSED');
  const reservist = byCode(dict.militaryStatuses, 'RESERVIST');
  const notLiable = byCode(dict.militaryStatuses, 'NOT_LIABLE');
  const bachelor = byCode(dict.educationLevels, 'HIGHER_BACHELOR');
  const master = byCode(dict.educationLevels, 'HIGHER_MASTER');
  const regular = dict.positions.filter((p) => !p.isExecutive && p.code !== 'DEPARTMENT_HEAD');
  const head = byCode(dict.positions, 'DEPARTMENT_HEAD');
  const departments = dict.departments.filter((d) => d.isActive);
  const languages = ['uz', 'ru', 'en'].map((c) => byCode(dict.languages, c));
  const levels = dict.languageLevels;

  const headIndexByDepartment = new Map<number, number>();
  const result: DemoEmployee[] = [];

  for (let i = 0; i < count; i++) {
    const isHead = i < departments.length;
    const department = isHead ? departments[i]! : r.pick(departments);
    const isWoman = r.chance(0.45);
    const isCitizen = !r.chance(0.05);
    const gender = isWoman ? female : male;
    const citizenship = isCitizen ? uz : r.pick(foreignCountries);

    const birthDate = between(r, '1965-01-01', '2003-12-31');
    const birthYear = parseLocalDate(birthDate)!.year;
    const hireDate = between(r, maxDate(addYears(birthDate, 21), '2012-01-01'), addDays(today, -1));
    const contractDate = addDays(hireDate, -r.int(0, 10));

    const surname = r.pick(SURNAMES);
    const lastName = isWoman && !['Ким', 'Пак'].includes(surname) ? `${surname}а` : surname;
    const firstName = r.pick(isWoman ? FEMALE_NAMES : MALE_NAMES);
    const [patronymicM, patronymicF] = r.pick(FATHERS);

    const position = isHead ? head : r.pick(regular);
    const fixed = !isHead && r.chance(0.12);
    const contractEndDate = fixed ? addDays(addYears(hireDate, r.int(1, 3)), -1) : null;
    const partTimer = !isHead && r.chance(0.06);
    // Уволенными делаем только тех, кто проработал хотя бы два месяца (L20: дата увольнения не в будущем).
    const isDismissed =
      !isHead && compareDates(hireDate, addDays(today, -60)) < 0 && r.chance(0.08);
    const dismissalDate = isDismissed
      ? between(r, addDays(hireDate, 30), addDays(today, -1))
      : null;

    const region = r.pick(dict.regions);
    const district = r.pick(dict.districts.filter((d) => d.regionId === region.id));
    const issueDate = isCitizen
      ? between(r, maxDate(addYears(birthDate, 16), '2021-01-01'), addDays(today, -30))
      : between(r, maxDate(addYears(birthDate, 18), addYears(today, -8)), addDays(today, -30));
    const n = String(i + 1).padStart(4, '0');
    const [institution, specialty] = r.pick(INSTITUTIONS);
    const hasBank = r.chance(0.85);

    const values: EmployeeFormValues = {
      lastName,
      firstName,
      middleName: isWoman ? patronymicF : patronymicM,
      noMiddleName: false,
      birthDate,
      genderId: gender.id,
      citizenshipId: citizenship.id,
      birthCountryId: citizenship.id,
      birthPlace: isCitizen ? region.name : citizenship.name,
      maritalStatusId: r.pick(dict.maritalStatuses).id,
      childrenCount: r.int(0, 4),

      pinfl: buildPinfl(birthDate, isWoman ? 'F' : 'M', String(r.int(100, 999)), String(i % 1000)),
      inn: `5${String(10_000_000 + i).slice(-8)}`,
      document: isCitizen
        ? {
            typeId: idCard.id,
            series: r.pick(['AA', 'AB', 'AC', 'AD', 'AE']),
            number: String(1_000_000 + i * 37).padStart(7, '0'),
            issueDate,
            expiryDate: addDays(addYears(issueDate, 10), -1),
            issuedBy: `${district.name} отдел внутренних дел`,
          }
        : {
            typeId: foreignPassport.id,
            series: '',
            number: `${citizenship.code}${String(5_000_000 + i)}`,
            issueDate,
            expiryDate: addDays(addYears(issueDate, 10), -1),
            issuedBy: `Миграционная служба (${citizenship.name})`,
          },

      mobilePhone: `+99890${String(1_000_000 + i).slice(-7)}`,
      extraPhone: r.chance(0.2) ? `+99871${String(2_000_000 + i).slice(-7)}` : null,
      personalEmail: `${latin(firstName)}.${latin(surname)}.${n}@example.com`,
      workEmail: r.chance(0.7) ? `${latin(firstName)[0]}.${latin(surname)}${n}@example.com` : null,
      registrationAddress: {
        regionId: region.id,
        districtId: district.id,
        street: r.pick(STREETS),
        house: String(r.int(1, 120)),
        apartment: r.chance(0.6) ? String(r.int(1, 90)) : null,
        postalCode: r.chance(0.7) ? `1${String(r.int(0, 99_999)).padStart(5, '0')}` : null,
      },
      actualSameAsRegistration: true,
      actualAddress: null,

      departmentId: department.id,
      positionId: position.id,
      employmentTypeId: partTimer ? partTime.id : mainJob.id,
      contractTypeId: fixed ? fixedTerm.id : indefinite.id,
      contractNumber: `ТД-${parseLocalDate(hireDate)!.year}/${n}`,
      contractDate,
      hireDate,
      contractEndDate,
      probationMonths: r.pick([0, 0, 1, 2, 3]),
      salary: salaryInRange(r, position.salaryMin, position.salaryMax),
      workRateId: partTimer ? halfRate.id : fullRate.id,
      workScheduleId: r.pick(dict.workSchedules).id,
      managerId: null,
      statusId: isDismissed ? dismissed.id : active.id,
      dismissalDate,
      dismissalReasonId: isDismissed ? r.pick(dict.dismissalReasons).id : null,

      education: [
        {
          levelId: r.chance(0.3) ? master.id : bachelor.id,
          institution,
          specialty,
          graduationYear: Math.min(birthYear + r.int(21, 24), parseLocalDate(today)!.year),
          diplomaNumber: `B ${String(3_000_000 + i)}`,
        },
      ],
      languages: languages
        .filter((_, li) => li < 2 || r.chance(0.6))
        .map((l, li) => ({
          languageId: l.id,
          levelId: li === 0 ? levels[0]!.id : r.pick(levels).id,
        })),
      military:
        !isWoman && isCitizen
          ? {
              statusId: reservist.id,
              rankId: r.pick(dict.militaryRanks.slice(0, 5)).id,
              ticketNumber: `AA ${String(4_000_000 + i)}`,
            }
          : { statusId: isWoman ? null : notLiable.id, rankId: null, ticketNumber: null },
      emergencyContacts: [
        {
          fullName: `${isWoman || ['Ким', 'Пак'].includes(surname) ? surname : `${surname}а`} ${r.pick(isWoman ? MALE_NAMES : FEMALE_NAMES)}`,
          relationTypeId: r.pick(dict.relationTypes).id,
          phone: `+99893${String(3_000_000 + i).slice(-7)}`,
        },
      ],
      bank: hasBank
        ? {
            bankId: r.pick(dict.banks).id,
            accountNumber: `20206000${r.int(0, 9)}${String(10_000_000_000 + i).slice(-11)}`,
          }
        : { bankId: null, accountNumber: null },
      note: null,
    };

    let managerIndex: number | null = null;
    if (isHead) headIndexByDepartment.set(department.id, i);
    else managerIndex = headIndexByDepartment.get(department.id) ?? null;

    result.push({ values, managerIndex });
  }
  return result;
}

/** Проверяет анкету тем же кодом, что и API; при ошибке — исключение с подробностями. */
export function validateDemoEmployee(
  values: EmployeeFormValues,
  dict: DictionarySet,
  today: LocalDate,
): EmployeeData {
  const result = validateEmployee(values, { today, dictionaries: createDictionaryLookup(dict) });
  if (!result.ok) {
    const details = result.errors.map((e) => `${e.field}: ${e.message}`).join('; ');
    throw new Error(
      `Демо-анкета ${values.lastName} ${values.firstName} не прошла проверку: ${details}`,
    );
  }
  return result.data;
}
