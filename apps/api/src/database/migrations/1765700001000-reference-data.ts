import type { MigrationInterface, QueryRunner } from 'typeorm';
import { BANKS } from '../reference-data/banks.js';
import * as ref from '../reference-data/basic.js';
import { COUNTRIES } from '../reference-data/countries.js';
import { REGIONS } from '../reference-data/regions.js';

type Value = string | number | boolean | null;

/**
 * Вставляет строки одним запросом с параметрами ($1, $2, …).
 * Значения никогда не подставляются в текст SQL — только как параметры.
 */
async function insertRows(
  q: QueryRunner,
  table: string,
  columns: string[],
  rows: Value[][],
): Promise<void> {
  if (rows.length === 0) return;
  const params: Value[] = [];
  const tuples = rows.map((row) => {
    const placeholders = row.map((value) => {
      params.push(value);
      return `$${params.length}`;
    });
    return `(${placeholders.join(', ')})`;
  });
  await q.query(`INSERT INTO ${table} (${columns.join(', ')}) VALUES ${tuples.join(', ')}`, params);
}

const withOrder = <T>(rows: T[]) => rows.map((row, i) => ({ row, order: (i + 1) * 10 }));

/**
 * Начальные значения справочников: страны, регионы и районы, банки,
 * а также небольшие справочники анкеты. Данные — в каталоге reference-data.
 */
export class ReferenceData1765700001000 implements MigrationInterface {
  name = 'ReferenceData1765700001000';

  async up(q: QueryRunner): Promise<void> {
    const simple: [string, ref.Row[]][] = [
      ['ref_genders', ref.GENDERS],
      ['ref_marital_statuses', ref.MARITAL_STATUSES],
      ['ref_address_types', ref.ADDRESS_TYPES],
      ['ref_work_schedules', ref.WORK_SCHEDULES],
      ['ref_education_levels', ref.EDUCATION_LEVELS],
      ['ref_languages', ref.LANGUAGES],
      ['ref_language_levels', ref.LANGUAGE_LEVELS],
      ['ref_military_ranks', ref.MILITARY_RANKS],
      ['ref_relation_types', ref.RELATION_TYPES],
      ['ref_roles', ref.ROLES],
      ['ref_dismissal_reasons', ref.DISMISSAL_REASONS],
    ];
    for (const [table, rows] of simple) {
      await insertRows(
        q,
        table,
        ['code', 'name', 'sort_order'],
        withOrder(rows).map(({ row, order }) => [row.code, row.name, order]),
      );
    }

    await insertRows(
      q,
      'ref_countries',
      ['code', 'name', 'sort_order'],
      withOrder([...COUNTRIES]).map(({ row, order }) => [row.code, row.name, order]),
    );

    await insertRows(
      q,
      'ref_document_types',
      [
        'code',
        'name',
        'series_pattern',
        'series_hint',
        'number_pattern',
        'number_hint',
        'holder',
        'min_age_at_issue',
        'sort_order',
      ],
      withOrder(ref.DOCUMENT_TYPES).map(({ row, order }) => [
        row.code,
        row.name,
        row.seriesPattern,
        row.seriesHint,
        row.numberPattern,
        row.numberHint,
        row.holder,
        row.minAgeAtIssue,
        order,
      ]),
    );

    await insertRows(
      q,
      'ref_positions',
      ['code', 'name', 'is_executive', 'salary_min', 'salary_max', 'sort_order'],
      withOrder(ref.POSITIONS).map(({ row, order }) => [
        row.code,
        row.name,
        row.isExecutive,
        row.salaryMin,
        row.salaryMax,
        order,
      ]),
    );

    await insertRows(
      q,
      'ref_employment_types',
      ['code', 'name', 'max_rate', 'sort_order'],
      withOrder(ref.EMPLOYMENT_TYPES).map(({ row, order }) => [
        row.code,
        row.name,
        row.maxRate,
        order,
      ]),
    );

    await insertRows(
      q,
      'ref_contract_types',
      ['code', 'name', 'is_fixed_term', 'sort_order'],
      withOrder(ref.CONTRACT_TYPES).map(({ row, order }) => [
        row.code,
        row.name,
        row.isFixedTerm,
        order,
      ]),
    );

    await insertRows(
      q,
      'ref_work_rates',
      ['code', 'name', 'value', 'sort_order'],
      withOrder(ref.WORK_RATES).map(({ row, order }) => [row.code, row.name, row.value, order]),
    );

    await insertRows(
      q,
      'ref_employee_statuses',
      ['code', 'name', 'is_dismissed', 'sort_order'],
      withOrder(ref.EMPLOYEE_STATUSES).map(({ row, order }) => [
        row.code,
        row.name,
        row.isDismissed,
        order,
      ]),
    );

    await insertRows(
      q,
      'ref_military_statuses',
      ['code', 'name', 'is_registered', 'sort_order'],
      withOrder(ref.MILITARY_STATUSES).map(({ row, order }) => [
        row.code,
        row.name,
        row.isRegistered,
        order,
      ]),
    );

    // Подразделения: сначала корневые, затем дочерние (ссылка на родителя по коду).
    for (const { row, order } of withOrder(ref.DEPARTMENTS)) {
      await q.query(
        `INSERT INTO ref_departments (code, name, parent_id, sort_order)
         VALUES ($1, $2, (SELECT id FROM ref_departments WHERE code = $3), $4)`,
        [row.code, row.name, row.parentCode, order],
      );
    }

    // Регионы и их районы.
    for (const { row: region, order } of withOrder([...REGIONS])) {
      const [inserted] = await q.manager.query<{ id: number }[]>(
        `INSERT INTO ref_regions (code, name, sort_order) VALUES ($1, $2, $3) RETURNING id`,
        [region.code, region.name, order],
      );
      if (!inserted) throw new Error(`Не удалось добавить регион ${region.code}`);
      const { id } = inserted;
      await insertRows(
        q,
        'ref_districts',
        ['code', 'name', 'region_id', 'sort_order'],
        withOrder(region.districts).map(({ row, order: o }) => [row.code, row.name, id, o]),
      );
    }

    await insertRows(
      q,
      'ref_banks',
      ['code', 'name', 'sort_order'],
      withOrder([...BANKS]).map(({ row, order }) => [row.mfo, row.name, order]),
    );
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      TRUNCATE ref_banks, ref_districts, ref_regions, ref_departments, ref_military_statuses,
        ref_employee_statuses, ref_work_rates, ref_contract_types, ref_employment_types,
        ref_positions, ref_document_types, ref_countries, ref_dismissal_reasons, ref_roles,
        ref_relation_types, ref_military_ranks, ref_language_levels, ref_languages,
        ref_education_levels, ref_work_schedules, ref_address_types, ref_marital_statuses,
        ref_genders RESTART IDENTITY CASCADE
    `);
  }
}
