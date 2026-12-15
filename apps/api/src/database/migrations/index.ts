import { InitSchema1765700000000 } from './1765700000000-init-schema.js';
import { ReferenceData1765700001000 } from './1765700001000-reference-data.js';
import { AuditPartitionDefiner1765800000000 } from './1765800000000-audit-partition-definer.js';
import { PersonnelNumberOverflow1765900000000 } from './1765900000000-personnel-number-overflow.js';

/** Миграции в порядке применения. Список явный: без поиска файлов по маске. */
export const MIGRATIONS = [
  InitSchema1765700000000,
  ReferenceData1765700001000,
  AuditPartitionDefiner1765800000000,
  PersonnelNumberOverflow1765900000000,
];
