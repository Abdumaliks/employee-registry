/**
 * Перенесено из sarbon-frontend (src/utils/tableXlsxExport.ts) без листов с группировкой.
 *
 * «Выгрузить то, что на экране» — настоящая книга Excel (.xlsx) из строк таблицы, теми колонками и
 * в том порядке, в котором их видит читатель.
 *
 * Почему не CSV: у получателей файла .csv открывался чем угодно, только не таблицей — расширение не
 * привязано к Excel, а веб-почта и мессенджеры отдают его как простой текст. .xlsx опознаётся как
 * книга везде, включая мобильные просмотрщики и Google Sheets.
 *
 * Почему без библиотеки: xlsx — это zip с несколькими XML внутри. Книге «шапка + строки» нужен один
 * стиль (формат даты) и не нужны sharedStrings, поэтому zip пишется методом STORE (без сжатия)
 * прямо здесь — это дешевле, чем класть в бандл SheetJS ради одной кнопки.
 *
 * Значение ячейки берётся НЕ из `render` колонки: там React-узел, из которого текст не достать. Его
 * даёт вызывающий — как правило, теми же функциями-аксессорами, которыми уже питаются колоночные
 * фильтры, так что выгрузка и фильтр всегда согласованы.
 */

import { downloadBlobAsFile } from './download.ts';

export type SheetValue = string | number | Date | null | undefined;

export type SheetColumn<Row> = {
  /** Заголовок столбца — ровно та подпись, что стоит в шапке таблицы. */
  title: string;
  /**
   * Значение ячейки. Число и `Date` пишутся типизированно — их можно суммировать, сортировать и
   * группировать в автофильтре; строка ложится текстом. `null`/`undefined`/`''` — пустая ячейка.
   */
  value: (row: Row) => SheetValue;
};

/**
 * Экранирование текста для XML. Помимо пяти обязательных сущностей вырезаются символы, запрещённые
 * в XML 1.0 (управляющие C0, U+FFFE, U+FFFF): Excel считает книгу с ними повреждённой и отказывается
 * открывать файл целиком, а приходят они из пользовательских данных (комментарий к офферу, имя из
 * чужой системы).
 */
export function escapeXml(raw: string): string {
  return (
    raw
      // oxlint-disable-next-line no-control-regex -- вырезаем как раз запрещённые в XML управляющие символы
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;')
  );
}

/** `0 → A`, `25 → Z`, `26 → AA` — буквенный адрес столбца в формате A1. */
export function columnLetter(index: number): string {
  let rest = index;
  let letters = '';
  do {
    letters = String.fromCharCode(65 + (rest % 26)) + letters;
    rest = Math.floor(rest / 26) - 1;
  } while (rest >= 0);
  return letters;
}

/** Индекс стиля даты в `cellXfs` из `STYLES_XML`: формат `dd.mm.yyyy hh:mm`. */
const DATE_STYLE_INDEX = 1;
/** Жирный текст и жирная дата — строка группы и подзаголовки листа с группировкой. */
const BOLD_STYLE_INDEX = 2;
const BOLD_DATE_STYLE_INDEX = 3;
/** Дата без времени (`dd.mm.yyyy`): даты рождения, приёма, документов — у них нет часов. */
const DAY_STYLE_INDEX = 4;
/** Длина `dd.mm.yyyy hh:mm` — по ней считается ширина столбца дат. */
const DATE_TEXT_LENGTH = 16;
const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);
const DAY_MS = 86_400_000;

const isValidDate = (value: unknown): value is Date =>
  value instanceof Date && !Number.isNaN(value.getTime());

/**
 * Дата как серийный номер Excel. Берутся ЛОКАЛЬНЫЕ компоненты `Date` — ровно те часы, что таблица
 * печатала на экране: часовых поясов у Excel нет, в ячейке лежит «настенное» время.
 */
export function excelDateSerial(date: Date): number {
  const wallClock = Date.UTC(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
  );
  return (wallClock - EXCEL_EPOCH_MS) / DAY_MS;
}

/** ISO → `Date` в поясе браузера, как печатает `formatDateTime`. Пустое и мусор → `null`. */
export function sheetDate(iso: string | null | undefined): Date | null {
  if (!iso || !iso.trim()) return null;
  const date = new Date(iso);
  return isValidDate(date) ? date : null;
}

/**
 * ISO → `Date` по часам, записанным в самой строке, без пересчёта смещения — как печатает
 * `formatDateTimeIsoClock`: `2026-06-10T00:00:00+05:00` остаётся полночью в любом поясе.
 */
export function sheetDateWallClock(iso: string | null | undefined): Date | null {
  const match = iso?.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match;
  return new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute));
}

/**
 * Число, пришедшее строкой (`"12345.67"` в полезной нагрузке отчёта), — числом, иначе оно ляжет в
 * ячейку текстом: Excel пометит «число сохранено как текст», SUM даст 0, сортировка станет
 * лексической. Всё прочее — `null`, и вызывающий пишет исходную строку.
 *
 * Ведущий ноль и больше 15 значащих цифр — не число, а идентификатор (ИНН, код, номер): `Number`
 * съел бы ноль или последние цифры.
 */
export function sheetNumber(raw: string): number | null {
  const value = raw.trim();
  if (!/^-?(0|[1-9]\d*)(\.\d+)?$/.test(value)) return null;
  if (value.replace(/[-.]/g, '').replace(/^0+/, '').length > 15) return null;
  return Number(value);
}

/**
 * Ячейка листа. Число пишется числом (`<v>`), дата — серийным номером со стилем даты (иначе
 * столбец «Создан» сортировался бы по дню месяца), всё остальное — строкой прямо в ячейке
 * (`t="inlineStr"`), без таблицы общих строк.
 *
 * Защита от формул здесь не нужна и не делается: `inlineStr` — это текст по типу ячейки, а не по
 * первому символу, поэтому `=HYPERLINK(...)` из комментария остаётся текстом сам по себе. В CSV
 * ровно это и приходилось лечить апострофом, портившим отрицательные суммы.
 */
function sheetCell(ref: string, raw: SheetValue, bold = false): string {
  const style = bold ? ` s="${BOLD_STYLE_INDEX}"` : '';
  if (typeof raw === 'number' && Number.isFinite(raw))
    return `<c r="${ref}"${style}><v>${raw}</v></c>`;
  if (raw instanceof Date) {
    const dayOnly = raw.getHours() === 0 && raw.getMinutes() === 0 && raw.getSeconds() === 0;
    const dateStyle = bold ? BOLD_DATE_STYLE_INDEX : dayOnly ? DAY_STYLE_INDEX : DATE_STYLE_INDEX;
    return isValidDate(raw)
      ? `<c r="${ref}" s="${dateStyle}"><v>${excelDateSerial(raw)}</v></c>`
      : `<c r="${ref}"${style}/>`;
  }
  const text = raw === null || raw === undefined ? '' : String(raw);
  if (text === '') return `<c r="${ref}"${style}/>`;
  return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`;
}

const displayLength = (value: SheetValue): number => {
  if (value === null || value === undefined) return 0;
  if (value instanceof Date) return isValidDate(value) ? DATE_TEXT_LENGTH : 0;
  return String(value).length;
};

/**
 * Ширина столбца по самому длинному значению — иначе даты и телефоны приезжают как `####`.
 *
 * Без столбцов — пустая строка, а не пустой `<cols>`: схема требует в нём хотя бы один `<col>`, и
 * Excel открывает такой лист с предложением «восстановить» книгу.
 */
function columnWidths(header: readonly string[], body: readonly (readonly SheetValue[])[]): string {
  const widths = header.map((title, index) => {
    const longest = body.reduce(
      (max, row) => Math.max(max, displayLength(row[index])),
      title.length,
    );
    return Math.min(Math.max(longest + 2, 8), 60);
  });
  const cols = widths
    .map(
      (width, index) =>
        `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`,
    )
    .join('');
  return cols ? `<cols>${cols}</cols>` : '';
}

type SheetRange = { lastColumn: string; lastRow: number };

/**
 * Занятый диапазон «шапка + строки» или `null`, когда столбцов нет.
 *
 * Столбцов нет, когда читатель снял все галочки в «Колонках», а строки при этом есть — кнопка
 * выгрузки активна. Такой лист пуст целиком: ни шапки, ни автофильтра по несуществующей ячейке.
 */
export function sheetRange(rowCount: number, columnCount: number): SheetRange | null {
  if (columnCount <= 0) return null;
  return { lastColumn: columnLetter(columnCount - 1), lastRow: rowCount + 1 };
}

export function buildSheetXml<Row>(
  rows: readonly Row[],
  columns: readonly SheetColumn<Row>[],
): string {
  const header = columns.map((column) => column.title);
  const body = rows.map((row) => columns.map((column) => column.value(row)));
  const range = sheetRange(rows.length, columns.length);
  const ref = range ? `A1:${range.lastColumn}${range.lastRow}` : 'A1';
  const lines = range
    ? [header, ...body]
        .map((values, rowIndex) => {
          const cells = values
            .map((value, index) => sheetCell(`${columnLetter(index)}${rowIndex + 1}`, value))
            .join('');
          return `<row r="${rowIndex + 1}">${cells}</row>`;
        })
        .join('')
    : '';
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<dimension ref="${ref}"/>` +
    // Шапка закреплена: у выгрузки на сотни строк без этого не видно, что за столбец читаешь.
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    columnWidths(header, body) +
    `<sheetData>${lines}</sheetData>` +
    // Автофильтр по шапке — то, ради чего файл и открывают в Excel.
    (range ? `<autoFilter ref="${ref}"/>` : '') +
    '</worksheet>'
  );
}

type SheetBody = { xml: string; filterRef: string | null };

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let value = i;
    for (let bit = 0; bit < 8; bit += 1)
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[i] = value >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export type ZipEntry = { name: string; bytes: Uint8Array };

/**
 * Время и дата записи в формате DOS: 1980-01-01 00:00. Нули в поле даты — это «месяц 0, день 0»,
 * несуществующая дата, и строгие распаковщики и почтовые сканеры считают такой архив подозрительным.
 * Настоящее время не пишется намеренно: одна и та же выгрузка даёт побайтно одинаковый файл.
 */
const DOS_TIME = 0;
const DOS_DATE = (1 << 5) | 1;

/**
 * Минимальный zip: одна запись = один файл, метод STORE (`0`), без папок и без Zip64. Для книги из
 * пяти XML этого достаточно, а deflate потребовал бы своей реализации.
 */
export function buildZip(entries: readonly ZipEntry[]): Uint8Array<ArrayBuffer> {
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  const encoder = new TextEncoder();
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const sum = crc32(entry.bytes);

    const local = new Uint8Array(30 + name.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0x0800, true); // имена в UTF-8
    localView.setUint16(8, 0, true); // STORE
    localView.setUint16(10, DOS_TIME, true);
    localView.setUint16(12, DOS_DATE, true);
    localView.setUint32(14, sum, true);
    localView.setUint32(18, entry.bytes.length, true);
    localView.setUint32(22, entry.bytes.length, true);
    localView.setUint16(26, name.length, true);
    local.set(name, 30);

    const header = new Uint8Array(46 + name.length);
    const headerView = new DataView(header.buffer);
    headerView.setUint32(0, 0x02014b50, true);
    headerView.setUint16(4, 20, true);
    headerView.setUint16(6, 20, true);
    headerView.setUint16(8, 0x0800, true);
    headerView.setUint16(10, 0, true);
    headerView.setUint16(12, DOS_TIME, true);
    headerView.setUint16(14, DOS_DATE, true);
    headerView.setUint32(16, sum, true);
    headerView.setUint32(20, entry.bytes.length, true);
    headerView.setUint32(24, entry.bytes.length, true);
    headerView.setUint16(28, name.length, true);
    headerView.setUint32(42, offset, true);
    header.set(name, 46);

    chunks.push(local, entry.bytes);
    central.push(header);
    offset += local.length + entry.bytes.length;
  }

  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, entries.length, true);
  endView.setUint16(10, entries.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);

  const total = offset + centralSize + end.length;
  const result = new Uint8Array(total);
  let cursor = 0;
  for (const part of [...chunks, ...central, end]) {
    result.set(part, cursor);
    cursor += part.length;
  }
  return result;
}

const trimSheetName = (value: string): string =>
  value
    .trim()
    .replace(/^'+|'+$/g, '')
    .trim();

/**
 * Имя листа по правилам Excel: не длиннее 31 символа, без `: \ / ? * [ ]`, без апострофа в начале и
 * в конце и не «History» (имя занято журналом изменений). Нарушение любого из них Excel считает
 * повреждением книги. Апостроф на краю — не экзотика: узбекская латиница пишет им `o'`/`g'`, и после
 * обрезки до 31 символа он легко оказывается последним.
 */
const SHEET_NAME_MAX = 31;

/**
 * Первые 31 UTF-16-единицы, но без половины суррогатной пары на конце: одинокий старший суррогат
 * `TextEncoder` превращает в U+FFFD, и имя вкладки молча портится.
 */
const cutSheetName = (value: string): string => {
  const cut = value.slice(0, SHEET_NAME_MAX);
  return /[\ud800-\udbff]$/.test(cut) ? cut.slice(0, -1) : cut;
};

export function sanitizeSheetName(name: string): string {
  const cleaned = trimSheetName(cutSheetName(trimSheetName(name.replace(/[:\\/?*[\]]/g, ' '))));
  if (!cleaned) return 'Sheet1';
  return cleaned.toLowerCase() === 'history' ? `${cleaned} 1` : cleaned;
}

/**
 * Скрытое имя диапазона автофильтра. Excel и XlsxWriter всегда пишут его в паре с `<autoFilter>`:
 * сам Excel достроит его и без нас, а LibreOffice, Numbers и импорт Google Sheets без него стрелок
 * фильтра не показывают. Ссылка на лист — в одинарных кавычках, апостроф внутри удваивается.
 */
function filterDatabaseName(sheetName: string, filterRef: string | null): string {
  if (!filterRef) return '';
  const absolute = filterRef.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2');
  const target = `'${sheetName.replace(/'/g, "''")}'!${absolute}`;
  return (
    '<definedNames>' +
    `<definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">${escapeXml(target)}</definedName>` +
    '</definedNames>'
  );
}

/**
 * Минимальная таблица стилей: `xf` 0 — обычная ячейка, `xf` 1 — дата `dd.mm.yyyy hh:mm` (свой
 * формат 164; встроенный 22 в разных локалях Excel рисуется по-разному, а таблица на экране пишет
 * именно так). Шрифт, заливка и рамка — по одному обязательному «пустому» элементу.
 */
const STYLES_XML =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<numFmts count="2"><numFmt numFmtId="164" formatCode="dd\\.mm\\.yyyy\\ hh:mm"/><numFmt numFmtId="165" formatCode="dd\\.mm\\.yyyy"/></numFmts>' +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="5">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
  '<xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>' +
  '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '</cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  '</styleSheet>';

function buildWorkbook(sheet: SheetBody, sheetName: string): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const name = sanitizeSheetName(sheetName);
  const files: ZipEntry[] = [
    {
      name: '[Content_Types].xml',
      bytes: encoder.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
          '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
          '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
          '</Types>',
      ),
    },
    {
      name: '_rels/.rels',
      bytes: encoder.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
          '</Relationships>',
      ),
    },
    {
      name: 'xl/workbook.xml',
      bytes: encoder.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
          `<sheets><sheet name="${escapeXml(name)}" sheetId="1" r:id="rId1"/></sheets>` +
          filterDatabaseName(name, sheet.filterRef) +
          '</workbook>',
      ),
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      bytes: encoder.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
          '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
          '</Relationships>',
      ),
    },
    { name: 'xl/styles.xml', bytes: encoder.encode(STYLES_XML) },
    { name: 'xl/worksheets/sheet1.xml', bytes: encoder.encode(sheet.xml) },
  ];
  return buildZip(files);
}

export function buildXlsx<Row>(
  rows: readonly Row[],
  columns: readonly SheetColumn<Row>[],
  sheetName = 'Sheet1',
): Uint8Array<ArrayBuffer> {
  const range = sheetRange(rows.length, columns.length);
  const filterRef = range ? `A1:${range.lastColumn}${range.lastRow}` : null;
  return buildWorkbook({ xml: buildSheetXml(rows, columns), filterRef }, sheetName);
}

const pad = (value: number) => String(value).padStart(2, '0');

/** Имя файла: `<префикс>-YYYY-MM-DD.xlsx`, дата — локальная, как её читает человек. */
export function xlsxFileName(prefix: string, now: Date = new Date()): string {
  return `${prefix}-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.xlsx`;
}

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Отдаёт книгу браузеру как файл. Ничего не возвращает — это побочный эффект, а не данные. */
export function downloadXlsx(filename: string, content: Uint8Array<ArrayBuffer>): void {
  downloadBlobAsFile(new Blob([content], { type: XLSX_MIME }), filename);
}

/**
 * Собрать и отдать одним вызовом — то, что нужно кнопке «Выгрузить Excel».
 *
 * `sheetName` обязателен и приходит переведённым: имя файла техническое (`sarbon-trips`), а вкладку
 * в Excel читает человек — на своём языке, как и шапку столбцов.
 */
export function exportRowsToXlsx<Row>(
  rows: readonly Row[],
  columns: readonly SheetColumn<Row>[],
  filenamePrefix: string,
  sheetName: string,
): void {
  downloadXlsx(xlsxFileName(filenamePrefix), buildXlsx(rows, columns, sheetName));
}
