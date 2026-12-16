/**
 * Замер ширины содержимого колонок для «Подогнать колонки» и двойного щелчка по границе — перенесено
 * из sarbon-frontend (src/components/shared/table/columnMeasure.ts).
 */

// How many body rows are sampled per column. A list of hundreds of rows would otherwise cost
// columns × rows clones; the widest value is practically always among the first few hundred.
const MAX_MEASURED_ROWS = 300;

// The scrollbar filler rc-table adds to a fixed-header table has no body counterpart.
const isFiller = (el: Element): boolean => el.classList.contains('ant-table-cell-scrollbar');

// The clone is measured OUTSIDE a <tr>, so it loses the cell's own horizontal
// padding + border. AntD columns are border-box, so the column width has to cover
// the FULL content PLUS that cell chrome — otherwise auto-fit lands ~1 cell-padding
// short and the longest row still renders an ellipsis. Read the chrome from the live
// cell (padding is set `!important` in DataTable.css) and fold it into the measurement.
const chromeX = (cell: HTMLElement): number => {
  const cs = getComputedStyle(cell);
  return (
    parseFloat(cs.paddingLeft || '0') +
    parseFloat(cs.paddingRight || '0') +
    parseFloat(cs.borderLeftWidth || '0') +
    parseFloat(cs.borderRightWidth || '0')
  );
};

/**
 * Measures, for each given caption, the narrowest width that still shows the widest cell (header +
 * body) of its column on one line — the Excel "double-click the border to auto-fit" behaviour.
 *
 * ONE pass for all of them. The costly part of measuring is layout, which the browser redoes on every
 * read that follows a DOM write; so every style is read first, then every clone is inserted, and only
 * then are the widths read — one layout in total, however many columns and rows there are. `null` for
 * a caption that could not be measured (outside a table, nothing to measure).
 */
export function measureAutofitWidths(thEls: readonly HTMLTableCellElement[]): (number | null)[] {
  const result: (number | null)[] = thEls.map(() => null);
  const first = thEls.find((th) => th.closest('.ant-table'));
  const table = first?.closest<HTMLElement>('.ant-table');
  if (!table) return result;

  const rows = Array.from(
    table.querySelectorAll<HTMLElement>('.ant-table-tbody > tr:not(.ant-table-measure-row)'),
  )
    .filter((row) => row.closest('.ant-table') === table)
    .slice(0, MAX_MEASURED_ROWS);

  const meas = document.createElement('div');
  meas.style.cssText =
    'position:absolute;left:-99999px;top:0;visibility:hidden;pointer-events:none;white-space:nowrap';
  const sampleTd = rows[0]?.querySelector<HTMLElement>('td');
  if (sampleTd) {
    const cs = getComputedStyle(sampleTd);
    meas.style.font = cs.font;
    meas.style.fontSize = cs.fontSize;
    meas.style.fontFamily = cs.fontFamily;
    meas.style.letterSpacing = cs.letterSpacing;
  }

  type Probe = { clone: HTMLElement; chrome: number; column: number };
  const probes: Probe[] = [];
  const probe = (cell: HTMLElement | null | undefined, header: boolean, column: number): void => {
    if (!cell) return;
    const clone = cell.cloneNode(true);
    if (!(clone instanceof HTMLElement)) return;
    clone.querySelectorAll('.er-col-resize').forEach((n) => n.remove());
    clone.style.display = 'inline-block';
    clone.style.width = 'auto';
    clone.style.maxWidth = 'none';
    clone.style.padding = '0';
    clone.style.whiteSpace = 'nowrap';
    if (header) clone.style.fontWeight = '700';
    // Neutralize truncation / line-clamp / fixed max-widths on every descendant so the
    // measured width reflects the FULL single-line content (Excel-style auto-fit) instead
    // of the clipped/ellipsised width the cell currently renders.
    clone.querySelectorAll<HTMLElement>('*').forEach((el) => {
      el.style.maxWidth = 'none';
      el.style.minWidth = '0';
      el.style.flexShrink = '0';
      el.style.overflow = 'visible';
      el.style.textOverflow = 'clip';
      el.style.whiteSpace = 'nowrap';
      el.style.setProperty('-webkit-line-clamp', 'unset');
    });
    probes.push({ clone, chrome: chromeX(cell), column });
  };

  thEls.forEach((th, column) => {
    const cellIndex = th.cellIndex;
    if (cellIndex < 0 || !th.closest('.ant-table')) return;
    probe(th, true, column);
    const headerCells = Array.from(th.parentElement?.children ?? []).filter(
      (c) => !isFiller(c),
    ).length;
    for (const row of rows) {
      // Rows of a table nested in an expanded row, and full-width rows (expanded body, group
      // captions), do not line up with this caption row — their Nth cell is some other column's.
      if (row.children.length !== headerCells) continue;
      const cell = row.children[cellIndex];
      probe(cell instanceof HTMLElement ? cell : null, false, column);
    }
  });

  // Styles are all read above; from here on only writes, then ONE round of reads.
  for (const { clone } of probes) meas.appendChild(clone);
  table.appendChild(meas);
  const max: number[] = thEls.map(() => 0);
  for (const { clone, chrome, column } of probes) {
    const content = Math.max(clone.scrollWidth, clone.offsetWidth);
    max[column] = Math.max(max[column] ?? 0, content + chrome);
  }
  table.removeChild(meas);

  return max.map((value) =>
    value <= 0
      ? null
      : // +4 slack so the content never sits flush against the next column border.
        Math.round(value) + 4,
  );
}

/** One column, for the border / caption double-click. */
export function measureAutofitWidth(thEl: HTMLTableCellElement): number | null {
  return measureAutofitWidths([thEl])[0] ?? null;
}
