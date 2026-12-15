/** Вспомогательные функции полей формы (без компонентов — для быстрой перезагрузки при разработке). */
import { useFormContext, type FieldPath } from 'react-hook-form';
import type { DictionaryItem, EmployeeFormValues } from '@employee-registry/shared';

export type EmployeePath = FieldPath<EmployeeFormValues>;

/**
 * «Значение не выбрано» для обязательного числового поля (справочник, год).
 * В типе анкеты такие поля — number, но в незаполненной форме значения ещё нет;
 * общая схема сообщит «Выберите значение».
 */
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- пустое поле формы, см. комментарий выше
export const NOT_SELECTED = undefined as unknown as number;

export function fieldId(name: string): string {
  return `field-${name.replaceAll('.', '-')}`;
}

export interface Option {
  value: number;
  label: string;
}

/**
 * Значения справочника для выбора: только активные, но текущее значение анкеты
 * показывается, даже если запись справочника с тех пор деактивирована.
 */
export function dictionaryOptions(
  items: readonly DictionaryItem[] | undefined,
  current?: unknown,
): Option[] {
  return (items ?? [])
    .filter((item) => item.isActive || item.id === current)
    .map((item) => ({
      value: item.id,
      label: item.isActive ? item.name : `${item.name} (не используется)`,
    }));
}

/** +998 90 123-45-67 по мере ввода; хранится как введено, схема приводит к E.164. */
export function formatPhoneInput(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('998')) digits = digits.slice(3);
  digits = digits.slice(0, 9);
  if (!digits) return '';
  const parts = [digits.slice(0, 2), digits.slice(2, 5), digits.slice(5, 7), digits.slice(7, 9)];
  let out = `+998 ${parts[0]}`;
  if (parts[1]) out += ` ${parts[1]}`;
  if (parts[2]) out += `-${parts[2]}`;
  if (parts[3]) out += `-${parts[3]}`;
  return out;
}

export function useEmployeeForm() {
  return useFormContext<EmployeeFormValues>();
}
