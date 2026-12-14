import type { DictionaryMap, DictionaryName, DictionarySet } from '@employee-registry/shared';
import { dictionarySelectSql } from './dictionary-tables.js';

/**
 * Минимальный интерфейс выполнения SQL: ему соответствуют DataSource,
 * EntityManager и QueryRunner из TypeORM. Функции работы с БД принимают его,
 * чтобы вызывающий код сам решал, выполнять ли их в транзакции.
 */
export interface Queryable {
  query<T = unknown>(sql: string, params?: unknown[]): Promise<T>;
}

function load<K extends DictionaryName>(db: Queryable, name: K): Promise<DictionaryMap[K][]> {
  return db.query<DictionaryMap[K][]>(dictionarySelectSql(name));
}

/** Загружает все справочники анкеты из БД (параллельно). */
export async function loadDictionaries(db: Queryable): Promise<DictionarySet> {
  const [
    genders,
    countries,
    regions,
    districts,
    maritalStatuses,
    documentTypes,
    departments,
    positions,
    employmentTypes,
    contractTypes,
    workRates,
    workSchedules,
    employeeStatuses,
    dismissalReasons,
    educationLevels,
    languages,
    languageLevels,
    militaryStatuses,
    militaryRanks,
    relationTypes,
    banks,
  ] = await Promise.all([
    load(db, 'genders'),
    load(db, 'countries'),
    load(db, 'regions'),
    load(db, 'districts'),
    load(db, 'maritalStatuses'),
    load(db, 'documentTypes'),
    load(db, 'departments'),
    load(db, 'positions'),
    load(db, 'employmentTypes'),
    load(db, 'contractTypes'),
    load(db, 'workRates'),
    load(db, 'workSchedules'),
    load(db, 'employeeStatuses'),
    load(db, 'dismissalReasons'),
    load(db, 'educationLevels'),
    load(db, 'languages'),
    load(db, 'languageLevels'),
    load(db, 'militaryStatuses'),
    load(db, 'militaryRanks'),
    load(db, 'relationTypes'),
    load(db, 'banks'),
  ]);
  return {
    genders,
    countries,
    regions,
    districts,
    maritalStatuses,
    documentTypes,
    departments,
    positions,
    employmentTypes,
    contractTypes,
    workRates,
    workSchedules,
    employeeStatuses,
    dismissalReasons,
    educationLevels,
    languages,
    languageLevels,
    militaryStatuses,
    militaryRanks,
    relationTypes,
    banks,
  };
}
