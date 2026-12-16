import { Alert, App, Button, Checkbox, Modal } from 'antd';
import { Download } from 'lucide-react';
import { useState } from 'react';
import {
  buildXlsx,
  columnLetter,
  downloadXlsx,
  xlsxFileName,
  type SheetColumn,
} from '../../lib/xlsx.ts';
import { formatSheetPreview, readExportChoice, writeExportChoice } from './export-logic.ts';
import { ExcelIcon } from './TableTools.tsx';
import './TableExportModal.css';

export interface ExportColumn<Row> extends SheetColumn<Row> {
  key: string;
}

interface Props<Row> {
  open: boolean;
  onClose: () => void;
  /** Ключ хранения выбора колонок (у каждой таблицы свой). */
  tableId: string;
  title: string;
  /** Все колонки, которые можно выгрузить, в порядке таблицы. */
  columns: readonly ExportColumn<Row>[];
  /** Колонки, видимые сейчас на экране, — выбор «Как на экране». */
  screenKeys: readonly string[];
  /** Первые строки для превью листа. */
  previewRows: readonly Row[];
  /** Сколько строк уйдёт в файл; `null` — ещё неизвестно. */
  rowCount: number | null;
  /** `false` — сервер дал оценку сверху ограниченного подсчёта, а не точное число: «более N». */
  rowCountExact?: boolean;
  /** Больше лимита — в файл уйдут только первые `limit` строк. */
  limit?: number;
  /** Все строки для файла (может догружать страницы с сервера). */
  loadRows: () => Promise<readonly Row[]>;
  fileName: string;
  sheetName: string;
}

const PREVIEW_ROWS = 6;

/**
 * Окно перед скачиванием Excel (по образцу TableExportModal sarbon-frontend): какие колонки уйдут в файл —
 * слева, справа — лист с первыми строками, каким он ляжет; пересчитывается на каждый щелчок. Выбор
 * запоминается для таблицы. Файл — настоящий .xlsx с закреплённой шапкой и автофильтром.
 */
export function TableExportModal<Row>({
  open,
  onClose,
  tableId,
  title,
  columns,
  screenKeys,
  previewRows,
  rowCount,
  rowCountExact = true,
  limit,
  loadRows,
  fileName,
  sheetName,
}: Props<Row>) {
  const { message } = App.useApp();
  const allKeys = columns.map((c) => c.key);
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    () => readExportChoice(tableId, allKeys) ?? new Set(screenKeys),
  );
  const [busy, setBusy] = useState(false);

  const choose = (next: ReadonlySet<string>) => {
    setSelected(next);
    writeExportChoice(tableId, next);
  };
  const toggle = (key: string) => {
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    choose(next);
  };

  const fileColumns = columns.filter((c) => selected.has(c.key));
  const preview = previewRows.slice(0, PREVIEW_ROWS);
  const truncated = limit !== undefined && rowCount !== null && rowCount > limit;
  const fileRows = rowCount === null ? null : truncated ? limit : rowCount;
  const isScreen =
    selected.size === screenKeys.length && screenKeys.every((key) => selected.has(key));

  const download = async () => {
    setBusy(true);
    try {
      const rows = await loadRows();
      downloadXlsx(xlsxFileName(fileName), buildXlsx(rows, fileColumns, sheetName));
      void message.success(`Файл готов: ${rows.length.toLocaleString('ru-RU')} строк`);
      onClose();
    } catch (error) {
      void message.error(error instanceof Error ? error.message : 'Не удалось собрать файл');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={busy ? undefined : onClose}
      mask={{ closable: !busy }}
      title={
        <span className="er-export-title">
          <ExcelIcon /> {title}
        </span>
      }
      width="min(1040px, calc(100vw - 32px))"
      destroyOnHidden
      footer={
        <div className="er-export-foot">
          <span className="er-export-count">
            {fileRows === null
              ? 'Считаем строки…'
              : `${fileRows.toLocaleString('ru-RU')} строк · ${fileColumns.length} столбцов`}
          </span>
          <Button onClick={onClose} disabled={busy}>
            Отмена
          </Button>
          <Button
            type="primary"
            icon={<Download size={16} aria-hidden />}
            loading={busy}
            disabled={fileColumns.length === 0 || fileRows === 0}
            onClick={() => void download()}
          >
            Скачать .xlsx
          </Button>
        </div>
      }
    >
      <div className="er-export">
        <div className="er-export-columns" role="group" aria-label="Колонки в файле">
          <div className="er-export-columns-head">
            <span>Колонки</span>
            <span className="er-export-columns-actions">
              <Button
                type="link"
                size="small"
                disabled={isScreen}
                onClick={() => choose(new Set(screenKeys))}
              >
                Как на экране
              </Button>
              <Button
                type="link"
                size="small"
                disabled={selected.size === allKeys.length}
                onClick={() => choose(new Set(allKeys))}
              >
                Все
              </Button>
            </span>
          </div>
          <div className="er-export-columns-list">
            {columns.map((c) => (
              <Checkbox key={c.key} checked={selected.has(c.key)} onChange={() => toggle(c.key)}>
                {c.title}
              </Checkbox>
            ))}
          </div>
        </div>

        <div className="er-export-preview">
          {truncated && limit !== undefined && rowCount !== null && (
            <Alert
              type="warning"
              showIcon
              title={`Найдено ${rowCountExact ? '' : 'более '}${rowCount.toLocaleString('ru-RU')} строк — в файл уйдут первые ${limit.toLocaleString('ru-RU')}. Сузьте поиск фильтрами.`}
              style={{ marginBottom: 12 }}
            />
          )}
          {fileColumns.length === 0 ? (
            <div className="er-export-empty">Отметьте хотя бы одну колонку</div>
          ) : (
            <div className="er-sheet" aria-label="Превью листа Excel">
              <table>
                <thead>
                  <tr>
                    <th className="er-sheet-corner" aria-hidden />
                    {fileColumns.map((c, i) => (
                      <th key={c.key} className="er-sheet-letter">
                        {columnLetter(i)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th className="er-sheet-rownum">1</th>
                    {fileColumns.map((c) => (
                      <td key={c.key} className="er-sheet-head">
                        {c.title}
                      </td>
                    ))}
                  </tr>
                  {preview.map((row, r) => (
                    <tr key={r}>
                      <th className="er-sheet-rownum">{r + 2}</th>
                      {fileColumns.map((c) => (
                        <td key={c.key}>{formatSheetPreview(c.value(row))}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {rowCount !== null && rowCount > preview.length && fileColumns.length > 0 && (
            <div className="er-export-note">
              Первые {preview.length} из {(fileRows ?? rowCount).toLocaleString('ru-RU')} строк.
              Шапка закреплена, по ней стоит автофильтр.
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
