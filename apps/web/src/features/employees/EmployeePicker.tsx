import { Select } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type {
  EmployeeListItem,
  EmployeeSearchResult,
  EmployeeView,
} from '@employee-registry/shared';
import { api } from '../../shared/api/http.ts';

function personLabel(
  i: Pick<EmployeeListItem, 'lastName' | 'firstName' | 'middleName' | 'personnelNumber'>,
): string {
  return `${i.lastName} ${i.firstName}${i.middleName ? ` ${i.middleName}` : ''} · ${i.personnelNumber}`;
}

interface Props {
  id: string;
  value: string | null;
  onChange: (id: string | null) => void;
  /** Не предлагать этого сотрудника (сам себе не руководитель). */
  excludeId?: string | null;
  /** Только работающие (для выбора руководителя). */
  activeOnly?: boolean;
  invalid?: boolean;
}

/**
 * Выбор сотрудника поиском по мере ввода (ФИО или табельный номер).
 * Список не загружается целиком: при миллионе анкет это невозможно.
 */
export function EmployeePicker({ id, value, onChange, excludeId, activeOnly, invalid }: Props) {
  const [search, setSearch] = useState('');
  const results = useQuery({
    queryKey: ['employee-picker', search, activeOnly],
    queryFn: ({ signal }) =>
      api.get<EmployeeSearchResult>('/employees', {
        query: { q: search, isDismissed: activeOnly ? false : undefined, limit: 20 },
        signal,
      }),
    enabled: search.trim().length >= 2,
    staleTime: 30_000,
  });
  const found = results.data?.items ?? [];
  // Подпись уже выбранного сотрудника, если его нет в результатах поиска.
  const selected = useQuery({
    queryKey: ['employee', value],
    queryFn: ({ signal }) => api.get<EmployeeView>(`/employees/${value}`, { signal }),
    enabled: typeof value === 'string' && !found.some((i) => i.id === value),
    staleTime: 60_000,
  });

  const options = found
    .filter((i) => i.id !== excludeId)
    .map((i) => ({ value: i.id, label: personLabel(i) }));
  if (value && selected.data && !options.some((o) => o.value === value)) {
    options.unshift({
      value,
      label: personLabel({ ...selected.data.data, personnelNumber: selected.data.personnelNumber }),
    });
  }

  return (
    <Select<string>
      id={id}
      showSearch={{ filterOption: false, onSearch: setSearch }}
      value={value ?? undefined}
      options={options}
      onChange={(v) => onChange(v ?? null)}
      allowClear
      placeholder="Начните вводить ФИО или табельный номер"
      loading={results.isFetching}
      notFoundContent={search.trim().length < 2 ? 'Введите хотя бы 2 символа' : 'Никого не найдено'}
      status={invalid ? 'error' : undefined}
      aria-invalid={invalid}
      style={{ width: '100%' }}
    />
  );
}
