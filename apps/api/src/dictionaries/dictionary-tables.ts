import type { DictionaryName } from '@employee-registry/shared';

/**
 * Где хранится каждый справочник и какие у него дополнительные колонки.
 * Ключ колонки — имя поля в API (camelCase), значение — SQL-выражение.
 * Список задан явно: в SQL попадают только эти имена, ввод пользователя — никогда.
 */
export interface DictionaryTable {
  table: string;
  extra: Record<string, string>;
}

export const DICTIONARY_TABLES: Record<DictionaryName, DictionaryTable> = {
  genders: { table: 'ref_genders', extra: {} },
  countries: { table: 'ref_countries', extra: {} },
  regions: { table: 'ref_regions', extra: {} },
  districts: { table: 'ref_districts', extra: { regionId: 'region_id' } },
  maritalStatuses: { table: 'ref_marital_statuses', extra: {} },
  documentTypes: {
    table: 'ref_document_types',
    extra: {
      seriesPattern: 'series_pattern',
      seriesHint: 'series_hint',
      numberPattern: 'number_pattern',
      numberHint: 'number_hint',
      holder: 'holder',
      minAgeAtIssue: 'min_age_at_issue',
    },
  },
  departments: { table: 'ref_departments', extra: { parentId: 'parent_id' } },
  positions: {
    table: 'ref_positions',
    extra: { isExecutive: 'is_executive', salaryMin: 'salary_min', salaryMax: 'salary_max' },
  },
  // numeric приходит из pg строкой: доли ставки приводим к числу (0.25, 0.5 — точны во float).
  employmentTypes: { table: 'ref_employment_types', extra: { maxRate: 'max_rate::float8' } },
  contractTypes: { table: 'ref_contract_types', extra: { isFixedTerm: 'is_fixed_term' } },
  workRates: { table: 'ref_work_rates', extra: { value: 'value::float8' } },
  workSchedules: { table: 'ref_work_schedules', extra: {} },
  employeeStatuses: { table: 'ref_employee_statuses', extra: { isDismissed: 'is_dismissed' } },
  dismissalReasons: { table: 'ref_dismissal_reasons', extra: {} },
  educationLevels: { table: 'ref_education_levels', extra: {} },
  languages: { table: 'ref_languages', extra: {} },
  languageLevels: { table: 'ref_language_levels', extra: {} },
  militaryStatuses: { table: 'ref_military_statuses', extra: { isRegistered: 'is_registered' } },
  militaryRanks: { table: 'ref_military_ranks', extra: {} },
  relationTypes: { table: 'ref_relation_types', extra: {} },
  banks: { table: 'ref_banks', extra: {} },
};

/** SELECT для справочника: общие поля + дополнительные, в порядке сортировки. */
export function dictionarySelectSql(name: DictionaryName): string {
  const { table, extra } = DICTIONARY_TABLES[name];
  const columns = [
    'id',
    'trim(code) AS code',
    'name',
    'is_active AS "isActive"',
    'sort_order AS "sortOrder"',
    ...Object.entries(extra).map(([field, sql]) => `${sql} AS "${field}"`),
  ];
  return `SELECT ${columns.join(', ')} FROM ${table} ORDER BY sort_order, name`;
}
