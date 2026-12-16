import { Button, Segmented, Tag, Typography } from 'antd';
import { Plus } from 'lucide-react';
import type { SortOrder } from 'antd/es/table/interface';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  formatDateRu,
  formatUzPhone,
  isQuickSearchTooShort,
  QUICK_SEARCH_TOO_SHORT,
  EMPLOYEE_EXPORT_LIMIT,
  SEARCH_DEFAULT_LIMIT,
  SORT_KEYS,
  type EmployeeExportResult,
  type EmployeeListItem,
  type EmployeeSearchResult,
  type EmployeeSortKey,
} from '@employee-registry/shared';
import { useAuth } from '../features/auth/auth-store.ts';
import { useDictionaries } from '../features/dictionaries/use-dictionaries.ts';
import { EmployeeCards } from '../features/employees/EmployeeCards.tsx';
import { FILTER_PARAM_NAMES, readFilters } from '../features/employees/search/filter-params.ts';
import {
  TAB_FILTER,
  useEmployeeFilterFields,
} from '../features/employees/search/use-filter-fields.tsx';
import { employeeListFunnels } from '../features/employees/search/list-funnels.ts';
import { api, ApiError } from '../shared/api/http.ts';
import { withFunnel } from '../shared/ui/funnel/table-funnel.tsx';
import { FilterBar } from '../shared/ui/filters/FilterBar.tsx';
import { PageTabs, PageToolbar, SearchField } from '../shared/ui/toolbar/PageToolbar.tsx';
import { OrDash, PersonCell } from '../shared/ui/table/cells.tsx';
import { col } from '../shared/ui/table/columns.ts';
import {
  DataTable,
  TableFooter,
  type DataColumn,
  type TableStateText,
} from '../shared/ui/table/DataTable.tsx';
import { sheetDay } from '../shared/ui/table/export-logic.ts';
import { TableExportModal, type ExportColumn } from '../shared/ui/table/TableExportModal.tsx';
import { useTableLayout } from '../shared/ui/table/table-state.ts';
import {
  ExcelButton,
  TableTools,
  ViewModeSwitch,
  type ViewMode,
} from '../shared/ui/table/TableTools.tsx';
import { LinkButton } from '../shared/ui/LinkButton.tsx';
import { PageTitle } from '../shared/ui/PageTitle.tsx';

const PAGE_SIZES = [20, 50, 100];
/** Строк в превью листа в окне выгрузки (столько же показывает само окно). */
const EXPORT_PREVIEW_ROWS = 6;
/** Столбцы таблицы, по которым можно сортировать, -> ключ сортировки API. */
const SORTABLE: Record<string, EmployeeSortKey | undefined> = {
  fullName: 'lastName',
  personnelNumber: 'personnelNumber',
  birthDate: 'birthDate',
  hireDate: 'hireDate',
};

/** Вкладки над тулбаром: значение параметра `isDismissed` в адресе. */
const TABS = [
  { value: '', label: 'Все' },
  { value: 'false', label: 'Работают' },
  { value: 'true', label: 'Уволенные' },
];

function isSortKey(value: string | null): value is EmployeeSortKey {
  return (SORT_KEYS as readonly string[]).includes(value ?? '');
}

const LAST_OPENED_KEY = 'employees:last-opened';
const VIEW_KEY = 'employees:view';

function readSession(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function readView(): ViewMode {
  try {
    return localStorage.getItem(VIEW_KEY) === 'cards' ? 'cards' : 'table';
  } catch {
    return 'table';
  }
}

const fullName = (r: EmployeeListItem) =>
  `${r.lastName} ${r.firstName}${r.middleName ? ` ${r.middleName}` : ''}`;
const textOrDash = (value: string | null | undefined) => <OrDash value={value} />;

/**
 * Список анкет — раскладка списка sarbon-frontend: вкладки · поиск · «+ Фильтр» · вид · инструменты
 * таблицы · Excel · главная кнопка. Фильтры, вкладка, сортировка и размер страницы — в адресной строке:
 * ссылкой можно поделиться, «назад» возвращает к предыдущему поиску. Страницы — по курсору.
 */
export function EmployeesListPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const { lookup, dictionaries } = useDictionaries();
  const [params, setParams] = useSearchParams();
  const [exportOpen, setExportOpen] = useState(false);
  const [view, setView] = useState<ViewMode>(readView);

  const allowSensitive = can('employees:read-sensitive');
  const filters = useMemo(() => readFilters(params, allowSensitive), [params, allowSensitive]);
  const tab = params.get(TAB_FILTER) ?? '';
  const q = params.get('q') ?? '';
  const sortParam = params.get('sort');
  const sort: EmployeeSortKey = isSortKey(sortParam) ? sortParam : 'lastName';
  const order = params.get('order') === 'desc' ? 'desc' : 'asc';
  const limit = PAGE_SIZES.includes(Number(params.get('limit')))
    ? Number(params.get('limit'))
    : SEARCH_DEFAULT_LIMIT;

  // Курсоры пройденных страниц привязаны к строке поиска: при её изменении список начинается заново
  // (вычисляется при отрисовке, без эффекта и лишнего прохода).
  const searchKey = params.toString();
  const [pages, setPages] = useState<{ key: string; cursors: string[] }>({
    key: searchKey,
    cursors: [],
  });
  const cursors = pages.key === searchKey ? pages.cursors : [];
  const setCursors = (change: (c: string[]) => string[]) =>
    setPages({ key: searchKey, cursors: change(cursors) });
  const cursor = cursors.at(-1);

  /** Изменение параметров поиска в адресной строке (функциональная форма: без устаревших значений). */
  const update = useCallback(
    (changes: Record<string, string | null>) =>
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      }),
    [setParams],
  );

  /** «Сбросить» панели фильтров: все пилюли; вкладка и поиск остаются. */
  const resetFilters = useCallback(
    () =>
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        for (const name of FILTER_PARAM_NAMES) if (name !== TAB_FILTER) next.delete(name);
        return next;
      }),
    [setParams],
  );

  // Быстрый поиск — с задержкой, чтобы не отправлять запрос на каждую букву.
  const [quick, setQuick] = useState(q);
  // Если q изменился снаружи (назад в браузере, «Сбросить»), поле ввода следует за ним.
  const [shownQ, setShownQ] = useState(q);
  if (shownQ !== q) {
    setShownQ(q);
    setQuick(q);
  }
  useEffect(() => {
    const value = quick.trim();
    if (value === q || isQuickSearchTooShort(value)) return undefined;
    const timer = setTimeout(() => update({ q: value || null }), 350);
    return () => clearTimeout(timer);
  }, [quick, q, update]);

  const searchQuery = { ...filters, q: q || undefined, sort, order };
  const result = useQuery({
    queryKey: ['employees', searchKey, cursor],
    queryFn: ({ signal }) =>
      api.get<EmployeeSearchResult>('/employees', {
        query: { ...searchQuery, limit, cursor },
        signal,
      }),
    placeholderData: keepPreviousData,
  });

  const filterFields = useEmployeeFilterFields({
    values: filters,
    dict: dictionaries,
    lookup,
    onChange: update,
  });
  const page = cursors.length + 1;
  // Превью листа Excel — первые строки ФАЙЛА, а не страницы на экране: файл всегда начинается с первой
  // найденной анкеты. На первой странице они уже загружены; на дальних — отдельный короткий запрос.
  const previewQuery = useQuery({
    queryKey: ['employees-export-preview', searchKey],
    queryFn: ({ signal }) =>
      api.get<EmployeeSearchResult>('/employees', {
        query: { ...searchQuery, limit: EXPORT_PREVIEW_ROWS },
        signal,
      }),
    enabled: exportOpen && page > 1,
  });
  const items = result.data?.items ?? [];
  const total = result.data?.total;
  const hasFilters = q !== '' || filterFields.some((f) => f.active);
  const [lastOpened, setLastOpened] = useState(() => readSession(LAST_OPENED_KEY));
  const open = (id: string) => {
    try {
      sessionStorage.setItem(LAST_OPENED_KEY, id);
    } catch {
      // Без хранилища подсветка просто не появится.
    }
    setLastOpened(id);
  };

  const baseColumns: DataColumn<EmployeeListItem>[] = [
    {
      ...col.person,
      width: 216,
      title: 'ФИО',
      key: 'fullName',
      fixed: 'left',
      hideable: false,
      sorter: true,
      exportValue: fullName,
      render: (_, r) => (
        <PersonCell
          avatar={[r.lastName, r.firstName]}
          name={
            <Link to={`/employees/${r.id}`} onClick={() => open(r.id)} title={fullName(r)}>
              {fullName(r)}
            </Link>
          }
          sub={r.mobilePhone ? formatUzPhone(r.mobilePhone) : undefined}
        />
      ),
    },
    {
      ...col.code,
      width: 112,
      title: 'Таб. №',
      dataIndex: 'personnelNumber',
      key: 'personnelNumber',
      sorter: true,
      exportValue: (r) => r.personnelNumber,
      render: (v: string) => <span className="er-cell-num">{v}</span>,
    },
    {
      ...col.date,
      width: 160,
      title: 'Дата рождения',
      dataIndex: 'birthDate',
      key: 'birthDate',
      sorter: true,
      exportValue: (r) => sheetDay(r.birthDate),
      render: (v: string) => <OrDash value={v ? formatDateRu(v) : null} />,
    },
    {
      ...col.text,
      width: 140,
      title: 'Должность',
      dataIndex: 'positionName',
      key: 'positionName',
      exportValue: (r) => r.positionName,
      render: textOrDash,
    },
    {
      ...col.text,
      width: 150,
      title: 'Подразделение',
      dataIndex: 'departmentName',
      key: 'departmentName',
      exportValue: (r) => r.departmentName,
      render: textOrDash,
    },
    {
      ...col.date,
      width: 148,
      title: 'Дата приёма',
      dataIndex: 'hireDate',
      key: 'hireDate',
      sorter: true,
      exportValue: (r) => sheetDay(r.hireDate),
      render: (v: string) => <OrDash value={v ? formatDateRu(v) : null} />,
    },
    {
      ...col.status,
      width: 120,
      title: 'Статус',
      key: 'status',
      exportValue: (r) => r.statusName,
      render: (_, r) => (
        <Tag
          color={r.isDismissed ? 'default' : r.statusName === 'Работает' ? 'green' : 'blue'}
          style={{ marginInlineEnd: 0 }}
        >
          {r.statusName}
        </Tag>
      ),
    },
    {
      ...col.phone,
      title: 'Телефон',
      dataIndex: 'mobilePhone',
      key: 'mobilePhone',
      // Телефон уже стоит под ФИО; отдельной колонкой — для компактной плотности, где подстрок нет.
      defaultHidden: true,
      exportValue: (r) => (r.mobilePhone ? formatUzPhone(r.mobilePhone) : null),
      render: (v: string | null) => <OrDash value={v ? formatUzPhone(v) : null} />,
    },
  ];
  // Воронки в шапке, как в Excel: пишут те же параметры поиска в адрес, что и «+ Фильтр».
  const funnels = employeeListFunnels({
    filters,
    update,
    sort,
    order,
    sortExplicit: sortParam !== null,
    dictionaries,
  });
  const columns = baseColumns.map((c) => {
    const key = SORTABLE[c.key];
    const sortOrder: SortOrder = key === sort ? (order === 'asc' ? 'ascend' : 'descend') : null;
    const sorted = key ? { ...c, sortOrder } : c;
    return { ...sorted, ...withFunnel(sorted, funnels[c.key] ?? null), key: c.key, title: c.title };
  });
  const layout = useTableLayout('employees', columns);

  const exportColumns: ExportColumn<EmployeeListItem>[] = baseColumns.flatMap((c) =>
    c.exportValue ? [{ key: c.key, title: c.title, value: c.exportValue }] : [],
  );
  /**
   * Все найденные анкеты для файла — одним запросом к серверу (`/employees/export`): те же фильтры и
   * порядок, одна запись в журнале аудита, не больше EMPLOYEE_EXPORT_LIMIT строк.
   */
  const loadAllRows = async (): Promise<EmployeeListItem[]> =>
    (await api.get<EmployeeExportResult>('/employees/export', { query: searchQuery })).items;

  const resetEverything = () => {
    setQuick('');
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const name of FILTER_PARAM_NAMES) if (name !== TAB_FILTER) next.delete(name);
      next.delete('q');
      return next;
    });
  };

  const error: (TableStateText & { onRetry: () => void }) | null = result.error
    ? {
        title:
          result.error instanceof ApiError ? result.error.message : 'Не удалось выполнить поиск',
        hint:
          result.error instanceof ApiError && result.error.errors.length > 0
            ? result.error.errors.map((e) => e.message).join('. ')
            : undefined,
        onRetry: () => void result.refetch(),
      }
    : null;
  const empty: TableStateText = hasFilters
    ? {
        title: 'Ничего не найдено',
        hint: 'Измените условия поиска или сбросьте фильтры',
        action: <Button onClick={resetEverything}>Сбросить фильтры</Button>,
      }
    : {
        title:
          tab === 'true' ? 'Уволенных нет' : tab === 'false' ? 'Работающих нет' : 'Анкет пока нет',
        hint: tab === '' ? 'Здесь появятся анкеты сотрудников' : undefined,
        action:
          can('employees:write') && tab === '' ? (
            <LinkButton to="/employees/new" type="primary" icon={<Plus size={16} aria-hidden />}>
              Новая анкета
            </LinkButton>
          ) : undefined,
      };

  const footer = (
    <TableFooter
      page={page}
      pageSize={limit}
      total={total?.value ?? 0}
      totalExact={total?.exact ?? true}
      pageItems={items.length}
      pageSizeOptions={PAGE_SIZES}
      onPageSizeChange={(v) => update({ limit: v === SEARCH_DEFAULT_LIMIT ? null : String(v) })}
      navigation={{
        kind: 'cursor',
        hasPrev: cursors.length > 0,
        hasNext: Boolean(result.data?.nextCursor),
        onPrev: () => setCursors((c) => c.slice(0, -1)),
        onNext: () => {
          const next = result.data?.nextCursor;
          if (next) setCursors((c) => [...c, next]);
        },
      }}
    />
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <PageTitle>Анкеты сотрудников</PageTitle>

      <PageTabs
        tabs={
          <Segmented<string>
            aria-label="Состояние сотрудника"
            value={tab}
            onChange={(v) => update({ [TAB_FILTER]: v || null })}
            options={TABS}
          />
        }
      />

      <PageToolbar
        search={
          <SearchField
            value={quick}
            onChange={setQuick}
            onEnter={(v) => {
              if (!isQuickSearchTooShort(v)) update({ q: v.trim() || null });
            }}
            placeholder="ФИО, табельный номер, ПИНФЛ или телефон"
            label="Быстрый поиск"
          />
        }
        filters={
          <>
            <FilterBar
              fields={filterFields}
              onReset={resetFilters}
              collapse
              resultCount={total?.exact ? total.value : undefined}
            />
            {isQuickSearchTooShort(quick) && (
              <Typography.Text type="secondary">{QUICK_SEARCH_TOO_SHORT}</Typography.Text>
            )}
          </>
        }
        actions={
          <>
            {/* Порядок правой группы, как в sarbon: вид → инструменты таблицы → Excel → главная кнопка. */}
            <ViewModeSwitch
              value={view}
              onChange={(mode) => {
                setView(mode);
                try {
                  localStorage.setItem(VIEW_KEY, mode);
                } catch {
                  // Без хранилища вид запомнится до перезагрузки.
                }
              }}
            />
            {view === 'table' && <TableTools layout={layout} />}
            <ExcelButton
              onClick={() => setExportOpen(true)}
              disabled={!total?.value}
              disabledReason="Нечего выгружать: список пуст"
            />
            {can('employees:write') && (
              <LinkButton to="/employees/new" type="primary" icon={<Plus size={16} aria-hidden />}>
                Новая анкета
              </LinkButton>
            )}
          </>
        }
      />

      {view === 'table' ? (
        <DataTable<EmployeeListItem>
          label="Анкеты сотрудников"
          layout={layout}
          rowKey={(r) => r.id}
          columns={columns}
          dataSource={items}
          loading={result.isPending}
          refreshing={result.isFetching}
          rowNumberOffset={(page - 1) * limit}
          error={error}
          empty={empty}
          isRowLast={(r) => r.id === lastOpened}
          onChange={(_p, _f, sorter) => {
            const s = Array.isArray(sorter) ? sorter[0] : sorter;
            const key = SORTABLE[String(s?.columnKey)];
            if (!key) return;
            update({
              sort: key === 'lastName' && s?.order !== 'descend' ? null : key,
              order: s?.order === 'descend' ? 'desc' : null,
            });
          }}
          onRow={(r) => ({
            onDoubleClick: () => {
              open(r.id);
              void navigate(`/employees/${r.id}`);
            },
          })}
          footer={footer}
        />
      ) : (
        <EmployeeCards
          items={items}
          loading={result.isPending}
          refreshing={result.isFetching}
          error={error}
          empty={empty}
          isLast={(r) => r.id === lastOpened}
          onOpen={open}
          footer={footer}
        />
      )}

      {exportOpen && (
        <TableExportModal<EmployeeListItem>
          open
          onClose={() => setExportOpen(false)}
          tableId="employees"
          title="Выгрузка анкет в Excel"
          columns={exportColumns}
          screenKeys={exportColumns.filter((c) => !layout.hidden.has(c.key)).map((c) => c.key)}
          previewRows={page === 1 ? items : (previewQuery.data?.items ?? [])}
          rowCount={total?.value ?? null}
          rowCountExact={total?.exact ?? true}
          limit={EMPLOYEE_EXPORT_LIMIT}
          loadRows={loadAllRows}
          fileName="ankety"
          sheetName="Анкеты сотрудников"
        />
      )}
    </div>
  );
}
