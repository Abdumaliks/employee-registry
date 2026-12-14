import { createDictionaryLookup } from '../dictionaries.js';
import { makeValidEmployee, TEST_DICTIONARIES, TEST_TODAY } from '../testing/fixtures.js';
import type { RuleContext } from './rules.js';
import type { EmployeeFormValues } from './schema.js';
import { validateEmployee } from './validate.js';

export const ctx: RuleContext = {
  today: TEST_TODAY,
  dictionaries: createDictionaryLookup(TEST_DICTIONARIES),
};

/** Ошибки анкеты в виде «код@поле» — так проще читать ожидания в тестах. */
export function errorsOf(
  overrides: Partial<EmployeeFormValues>,
  context: RuleContext = ctx,
): string[] {
  const result = validateEmployee(makeValidEmployee(overrides), context);
  return result.ok ? [] : result.errors.map((e) => `${e.code}@${e.field}`);
}

export function warningsOf(overrides: Partial<EmployeeFormValues>): string[] {
  const result = validateEmployee(makeValidEmployee(overrides), ctx);
  return result.ok ? result.warnings.map((w) => `${w.code}@${w.field}`) : ['НЕВАЛИДНО'];
}

export function messagesOf(overrides: Partial<EmployeeFormValues>): string[] {
  const result = validateEmployee(makeValidEmployee(overrides), ctx);
  return result.ok ? [] : result.errors.map((e) => e.message);
}
