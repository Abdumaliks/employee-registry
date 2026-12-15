/**
 * Что изменилось в анкете — для журнала аудита и истории изменений.
 * Анкета разворачивается в плоский список «путь -> значение», и сравниваются пути.
 * Значения защищённых полей в журнал не пишутся: только факт изменения.
 */
import type { EmployeeData } from '@employee-registry/shared';

const PROTECTED_FIELDS = new Set([
  'pinfl',
  'inn',
  'document.series',
  'document.number',
  'bank.accountNumber',
]);
const CHANGED = '[изменено]';

type Flat = Record<string, unknown>;

function flatten(value: unknown, prefix: string, out: Flat): Flat {
  if (Array.isArray(value)) {
    if (value.length === 0) out[prefix] = [];
    value.forEach((item, i) => flatten(item, `${prefix}.${i}`, out));
  } else if (typeof value === 'object' && value !== null) {
    for (const [key, v] of Object.entries(value))
      flatten(v, prefix ? `${prefix}.${key}` : key, out);
  } else {
    out[prefix] = value ?? null;
  }
  return out;
}

/**
 * Порядок языков в БД не хранится (читаются по language_id), а язык в анкете
 * один раз (L23). Сравниваем их в одном порядке, иначе любое сохранение анкеты
 * с языками «не по порядку» записывало бы в историю ложные изменения.
 */
function canonical(e: EmployeeData): EmployeeData {
  return { ...e, languages: e.languages.toSorted((x, y) => x.languageId - y.languageId) };
}

export function diffEmployees(
  before: EmployeeData | null,
  after: EmployeeData,
): Record<string, { from: unknown; to: unknown }> {
  const a = before ? flatten(canonical(before), '', {}) : {};
  const b = flatten(canonical(after), '', {});
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const from = a[key] ?? null;
    const to = b[key] ?? null;
    if (JSON.stringify(from) === JSON.stringify(to)) continue;
    const isProtected = PROTECTED_FIELDS.has(key);
    changes[key] = {
      from: isProtected && from !== null ? CHANGED : from,
      to: isProtected && to !== null ? CHANGED : to,
    };
  }
  return changes;
}
