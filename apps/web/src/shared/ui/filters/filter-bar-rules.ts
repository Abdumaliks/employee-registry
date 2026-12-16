/**
 * Перенесено из sarbon-frontend (src/components/shared/filters/filterBarRules.ts).
 *
 * Pure logic behind <FilterBar/>. Kept separate so the "when does a filter row collapse into the
 * «+ Filter» menu" rule is a tested constant rather than a judgement call each page makes for itself.
 */

export type FilterFieldState = {
  key: string;
  /** Раздел меню «+ Фильтр» (у анкеты 60+ фильтров — по разделам, как в форме). */
  group?: string;
  /** Human label, also used for the pill, the menu item and the window. */
  label: string;
  /** True when this filter currently narrows the list. */
  active: boolean;
  /** What the filter is set to, shown on the chip ("Status: Active"). */
  valueLabel?: string;
};

/**
 * Up to three controls stay inline in the toolbar; the fourth is what turns the row into a wall of
 * selects on a 1280px laptop, so from there the whole set moves into the «+ Filter» menu.
 */
export const FILTER_INLINE_LIMIT = 3;

export const shouldRenderFiltersInline = (fieldCount: number) => fieldCount <= FILTER_INLINE_LIMIT;

export const activeFilterFields = <T extends FilterFieldState>(fields: T[]): T[] =>
  fields.filter((f) => f.active);

export const activeFilterCount = (fields: FilterFieldState[]): number =>
  activeFilterFields(fields).length;

/**
 * The pills of the row, as in the CRM filter bar: every filter that narrows the list, plus the ones just
 * picked in the «+ Filter» menu — still empty, the pill's window is where their value gets set. A switch
 * (`flag`) has no window, so it stands in the row only while it is on. Field order, not pick order:
 * a row that reshuffled as filters were added would move the pill the user is about to click.
 */
export const rowFilterFields = <T extends FilterFieldState & { flag?: boolean }>(
  fields: T[],
  added: readonly string[],
): T[] => fields.filter((f) => f.active || (!f.flag && added.includes(f.key)));

/** Search of the «+ Filter» menu: by part of the name (or of its section), case-insensitive. */
export const matchFilterMenu = <T extends FilterFieldState>(fields: T[], query: string): T[] => {
  const q = query.trim().toLocaleLowerCase();
  return q
    ? fields.filter(
        (f) =>
          f.label.toLocaleLowerCase().includes(q) ||
          (f.group?.toLocaleLowerCase().includes(q) ?? false),
      )
    : fields;
};

/** Пункты меню подряд по разделам: заголовок раздела ставится перед первым пунктом каждой серии. */
export const groupFilterMenu = <T extends FilterFieldState>(
  fields: T[],
): { group?: string; fields: T[] }[] => {
  const runs: { group?: string; fields: T[] }[] = [];
  for (const field of fields) {
    const last = runs.at(-1);
    if (last && last.group === field.group) last.fields.push(field);
    else runs.push({ group: field.group, fields: [field] });
  }
  return runs;
};

/** "Status: Active" when the value is known, otherwise just the field name. */
export const filterChipLabel = (field: FilterFieldState): string =>
  field.valueLabel ? `${field.label}: ${field.valueLabel}` : field.label;

/**
 * Chip text for a multi-select facet: the first two labels, then "+N" for the rest. Lives here
 * because three surfaces (admin filters, analytics, company trips) each had their own copy, and a
 * truncation rule that differs per screen is the kind of drift nobody notices until a demo.
 */
export const FILTER_CHIP_VALUE_LIMIT = 2;

export const joinFilterValueLabels = (labels: string[]): string =>
  labels.slice(0, FILTER_CHIP_VALUE_LIMIT).join(', ') +
  (labels.length > FILTER_CHIP_VALUE_LIMIT ? ` +${labels.length - FILTER_CHIP_VALUE_LIMIT}` : '');
