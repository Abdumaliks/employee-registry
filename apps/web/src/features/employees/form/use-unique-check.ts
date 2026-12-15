import { useCallback, useState, type ReactNode } from 'react';
import { createElement } from 'react';
import { Link } from 'react-router';
import type { UseFormReturn } from 'react-hook-form';
import type {
  CheckUniqueResponse,
  EmployeeData,
  EmployeeFormValues,
  UniqueField,
} from '@employee-registry/shared';
import { api } from '../../../shared/api/http.ts';
import type { EmployeePath } from './field-utils.ts';

const FIELD_PATH: Record<UniqueField, EmployeePath> = {
  pinfl: 'pinfl',
  inn: 'inn',
  mobilePhone: 'mobilePhone',
  personalEmail: 'personalEmail',
  workEmail: 'workEmail',
  contractNumber: 'contractNumber',
  document: 'document.number',
};

const MESSAGES: Record<UniqueField, string> = {
  pinfl: 'Сотрудник с таким ПИНФЛ уже зарегистрирован',
  inn: 'Сотрудник с таким ИНН уже зарегистрирован',
  mobilePhone: 'Этот номер телефона уже указан в другой анкете',
  personalEmail: 'Этот адрес электронной почты уже указан в другой анкете',
  workEmail: 'Этот адрес электронной почты уже указан в другой анкете',
  contractNumber: 'Трудовой договор с таким номером уже зарегистрирован',
  document: 'Документ с такими серией и номером уже указан в другой анкете',
};

export interface UniqueCheck {
  check: (field: UniqueField) => void;
  hint: (field: UniqueField) => ReactNode;
}

/**
 * Проверка уникальности при выходе из поля: пользователь узнаёт о дубле сразу,
 * а не после заполнения всей анкеты, и может открыть найденную анкету.
 * Окончательная проверка всё равно на сервере при сохранении.
 */
export function useUniqueCheck(
  employeeId: string | null,
  form: UseFormReturn<EmployeeFormValues, unknown, EmployeeData>,
): UniqueCheck {
  const { getValues, setError, getFieldState } = form;
  const [found, setFound] = useState<Partial<Record<UniqueField, CheckUniqueResponse['employee']>>>(
    {},
  );

  const check = useCallback(
    (field: UniqueField) => {
      const path = FIELD_PATH[field];
      const raw = getValues(path);
      const value = typeof raw === 'string' ? raw.trim() : '';
      // Проверяем только значения, прошедшие проверку формата.
      if (!value || getFieldState(path).invalid) {
        setFound((f) => ({ ...f, [field]: undefined }));
        return;
      }
      const body = {
        field,
        value,
        ...(employeeId ? { excludeId: employeeId } : {}),
        ...(field === 'document'
          ? {
              documentTypeId: getValues('document.typeId'),
              documentSeries: getValues('document.series') ?? '',
            }
          : {}),
      };
      if (field === 'document' && typeof body.documentTypeId !== 'number') return;
      api
        .post<CheckUniqueResponse>('/employees/check-unique', body)
        .then((res) => {
          setFound((f) => ({ ...f, [field]: res.unique ? undefined : res.employee }));
          if (!res.unique) setError(path, { type: 'unique', message: MESSAGES[field] });
        })
        .catch(() => {
          // Сбой проверки не мешает вводу: сервер проверит при сохранении.
        });
    },
    [employeeId, getValues, getFieldState, setError],
  );

  const hint = useCallback(
    (field: UniqueField): ReactNode => {
      const employee = found[field];
      if (!employee) return undefined;
      return createElement(
        Link,
        { to: `/employees/${employee.id}`, target: '_blank' },
        `Открыть анкету: ${employee.fullName}, таб. № ${employee.personnelNumber}`,
      );
    },
    [found],
  );

  return { check, hint };
}
