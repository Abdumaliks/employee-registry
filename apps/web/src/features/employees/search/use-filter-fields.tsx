import {
  FILTER_SECTIONS,
  type DictionaryLookup,
  type DictionarySet,
} from '@employee-registry/shared';
import { useAuth } from '../../auth/auth-store.ts';
import type { FilterField } from '../../../shared/ui/filters/FilterBar.tsx';
import { FilterControl, type FilterChanges } from './FilterControl.tsx';
import {
  describeFilter,
  FILTERS,
  isActive,
  paramNames,
  type FilterValues,
} from './filter-params.ts';

/** «Уволен» — это вкладки над тулбаром («Все / Работают / Уволенные»), а не пилюля. */
export const TAB_FILTER = 'isDismissed';

/**
 * Поля панели «+ Фильтр» для анкеты: каждый фильтр поиска по разделам формы. Фильтры по защищённым
 * данным — только с правом на них: иначе наблюдатель подобрал бы скрытое значение серией поисков.
 */
export function useEmployeeFilterFields({
  values,
  dict,
  lookup,
  onChange,
}: {
  values: FilterValues;
  dict: DictionarySet | undefined;
  lookup: DictionaryLookup | null;
  onChange: (changes: FilterChanges) => void;
}): FilterField[] {
  const { can } = useAuth();
  const sensitive = can('employees:read-sensitive');
  return FILTERS.filter((f) => f.name !== TAB_FILTER && (sensitive || !f.sensitive)).map((f) => {
    const active = isActive(f, values);
    return {
      key: f.name,
      label: f.label,
      group: FILTER_SECTIONS[f.section],
      active,
      valueLabel: active ? describeFilter(f, values, lookup) : undefined,
      // Группа, а не <label>: щелчок по названию или пустому месту label отдаёт ПЕРВОМУ полю внутри —
      // у «да/нет» это радиокнопка «Не важно», и фильтр молча сбрасывался.
      panel: f.kind === 'numberRange' || f.kind === 'dateRange' || f.kind === 'boolean',
      wide: f.kind === 'ref' || f.kind === 'dateRange',
      onClear: () => onChange(Object.fromEntries(paramNames(f).map((p) => [p, null]))),
      control: <FilterControl filter={f} values={values} dict={dict} onChange={onChange} />,
    };
  });
}
