/**
 * Полная проверка анкеты: формат полей (schema.ts) + логический контроль (rules.ts).
 * Одна функция для формы и для API.
 */
import type { z } from 'zod';
import { pathToField, type FieldIssue } from '../errors.js';
import { checkEmployeeRules, employeeWarnings, type RuleContext, type RuleIssue } from './rules.js';
import { employeeBaseSchema, type EmployeeData } from './schema.js';

/**
 * Схема анкеты с логическим контролем. Логические правила выполняются,
 * только когда все поля прошли проверку формата: сравнивать даты, пока одна
 * из них введена с ошибкой, бессмысленно, а правила рассчитывают на
 * корректные данные.
 *
 * Условие `when` обязательно: без него Zod 4 запускает проверку объекта даже
 * после ошибок в полях (если это ошибки уточняющих проверок, а не типа).
 */
export function createEmployeeSchema(ctx: RuleContext) {
  return employeeBaseSchema.superRefine(
    (data, zctx) => {
      for (const issue of checkEmployeeRules(data, ctx)) {
        zctx.addIssue({
          code: 'custom',
          path: issue.path,
          message: issue.message,
          params: { rule: issue.rule },
        });
      }
    },
    { when: (payload) => payload.issues.length === 0 },
  );
}

export type EmployeeValidationResult =
  { ok: true; data: EmployeeData; warnings: FieldIssue[] } | { ok: false; errors: FieldIssue[] };

export function zodIssuesToFieldIssues(issues: readonly z.core.$ZodIssue[]): FieldIssue[] {
  return issues.map((issue) => {
    const rule =
      issue.code === 'custom' && issue.params && typeof issue.params['rule'] === 'string'
        ? issue.params['rule']
        : undefined;
    return { field: pathToField(issue.path), code: rule ?? issue.code, message: issue.message };
  });
}

export function ruleIssuesToFieldIssues(issues: readonly RuleIssue[]): FieldIssue[] {
  return issues.map((i) => ({ field: pathToField(i.path), code: i.rule, message: i.message }));
}

/** Проверяет анкету целиком. При успехе возвращает нормализованные данные и предупреждения. */
export function validateEmployee(input: unknown, ctx: RuleContext): EmployeeValidationResult {
  const result = createEmployeeSchema(ctx).safeParse(input);
  if (!result.success) return { ok: false, errors: zodIssuesToFieldIssues(result.error.issues) };
  return {
    ok: true,
    data: result.data,
    warnings: ruleIssuesToFieldIssues(employeeWarnings(result.data, ctx)),
  };
}
