import { Button, ConfigProvider, Input, Space, Tag, Typography } from 'antd';
import type { SortOrder } from 'antd/es/table/interface';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  formatDateRu,
  formatUzPhone,
  isQuickSearchTooShort,
  QUICK_SEARCH_TOO_SHORT,
  SEARCH_DEFAULT_LIMIT,
  SORT_KEYS,
  type EmployeeListItem,
  type EmployeeSearchResult,
  type EmployeeSortKey,
} from '@employee-registry/shared';
import { useAuth } from '../features/auth/auth-store.ts';
import { useDictionaries } from '../features/dictionaries/use-dictionaries.ts';
import { AdvancedSearch } from '../features/employees/search/AdvancedSearch.tsx';
import {
  describeFilter,
  FILTERS,
  isActive,
  paramNames,
  readFilters,
  type FilterValues,
} from '../features/employees/search/filter-params.ts';
import { api, ApiError } from '../shared/api/http.ts';
import { OrDash, PersonCell } from '../shared/ui/table/cells.tsx';
import { col } from '../shared/ui/table/columns.ts';
import { DataTable, TableFooter, type DataColumn } from '../shared/ui/table/DataTable.tsx';
import { useTableLayout } from '../shared/ui/table/table-state.ts';
import { TableTools } from '../shared/ui/table/TableTools.tsx';

const PAGE_SIZES = [20, 50, 100];
/** Столбцы таблицы, по которым можно сортировать, -> ключ сортировки API. */
const SORTABLE: Record<string, EmployeeSortKey | undefined> = {
  fullName: 'lastName',
  personnelNumber: 'personnelNumber',
  birthDate: 'birthDate',
  hireDate: 'hireDate',
};

function isSortKey(value: string | null): value is EmployeeSortKey {
  return (SORT_KEYS as readonly string[]).includes(value ?? '');
}

/** Анкета, которую открывали из списка последней: после «Назад» строка подсвечена. */
const LAST_OPENED_KEY = 'employees:last-opened';

function readLastOpened(): string | null {
  try {
    return sessionStorage.getItem(LAST_OPENED_KEY);
  } catch {
    return null;
  }
}

function rememberOpened(id: string): void {
  try {
    sessionStorage.setItem(LAST_OPENED_KEY, id);
  } catch {
    // Без хранилища подсветка просто не появится.
  }
}

/** Пустой ответ сервера (нет должности у уволенного и т. п.) — серое «—». */
const textOrDash = (value: string | null | undefined) => <OrDash value={value} />;

/**
 * Список анкет с быстрым и расширенным поиском.
 * Фильтры, сортировка и размер страницы — в адресной строке: ссылкой можно поделиться,
 * «назад» в браузере возвращает к предыдущему поиску. Страницы — по курсору (без OFFSET).
 */
export function EmployeesListPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const { lookup, dictionaries } = useDictionaries();
  const [params, setParams] = useSearchParams();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const filters = useMemo(() => readFilters(params), [params]);
  const q = params.get('q') ?? '';
  const sortParam = params.get('sort');
  const sort: EmployeeSortKey = isSortKey(sortParam) ? sortParam : 'lastName';
  const order = params.get('order') === 'desc' ? 'desc' : 'asc';
  const limit = PAGE_SIZES.includes(Number(params.get('limit')))
    ? Number(params.get('limit'))
    : SEARCH_DEFAULT_LIMIT;

  // Курсоры пройденных страниц: «Назад» — предыдущий, сброс — при любом изменении поиска.
  // Курсоры привязаны к строке поиска: при её изменении список считается пустым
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

  function applyFilters(values: FilterValues): void {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const f of FILTERS) for (const p of paramNames(f)) next.delete(p);
      for (const [key, value] of Object.entries(values)) next.set(key, value);
      return next;
    });
    setDrawerOpen(false);
  }

  const result = useQuery({
    queryKey: ['employees', searchKey, cursor],
    queryFn: ({ signal }) =>
      api.get<EmployeeSearchResult>('/employees', {
        query: { ...filters, q: q || undefined, sort, order, limit, cursor },
        signal,
      }),
    placeholderData: keepPreviousData,
  });

  const activeFilters = FILTERS.filter((f) => isActive(f, filters));
  const page = cursors.length + 1;
  const items = result.data?.items ?? [];
  const [lastOpened, setLastOpened] = useState(readLastOpened);
  const open = (id: string) => {
    rememberOpened(id);
    setLastOpened(id);
  };

  const baseColumns: DataColumn<EmployeeListItem>[] = [
    {
      ...col.person,
      width: 240,
      title: 'ФИО',
      key: 'fullName',
      fixed: 'left',
      hideable: false,
      sorter: true,
      render: (_, r) => (
        <PersonCell
          avatar={[r.lastName, r.firstName]}
          name={
            <Link to={`/employees/${r.id}`} onClick={() => open(r.id)}>
              {r.lastName} {r.firstName} {r.middleName}
            </Link>
          }
          sub={r.mobilePhone ? formatUzPhone(r.mobilePhone) : undefined}
        />
      ),
    },
    {
      ...col.code,
      width: 90,
      title: 'Таб. №',
      dataIndex: 'personnelNumber',
      key: 'personnelNumber',
      sorter: true,
      render: (v: string) => <span className="er-cell-num">{v}</span>,
    },
    {
      ...col.date,
      width: 136,
      title: 'Дата рождения',
      dataIndex: 'birthDate',
      key: 'birthDate',
      sorter: true,
      render: (v: string) => <OrDash value={v ? formatDateRu(v) : null} />,
    },
    {
      ...col.text,
      width: 160,
      title: 'Должность',
      dataIndex: 'positionName',
      key: 'positionName',
      render: textOrDash,
    },
    {
      ...col.text,
      width: 170,
      title: 'Подразделение',
      dataIndex: 'departmentName',
      key: 'departmentName',
      render: textOrDash,
    },
    {
      ...col.date,
      width: 124,
      title: 'Дата приёма',
      dataIndex: 'hireDate',
      key: 'hireDate',
      sorter: true,
      render: (v: string) => <OrDash value={v ? formatDateRu(v) : null} />,
    },
    {
      ...col.status,
      width: 130,
      title: 'Статус',
      key: 'status',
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
      render: (v: string | null) => <OrDash value={v ? formatUzPhone(v) : null} />,
    },
  ];
  const columns = baseColumns.map((c) => {
    const key = SORTABLE[c.key];
    const sortOrder: SortOrder = key === sort ? (order === 'asc' ? 'ascend' : 'descend') : null;
    return key ? { ...c, sortOrder } : c;
  });
  const layout = useTableLayout('employees', columns);
  const total = result.data?.total;
  const hasFilters = q !== '' || activeFilters.length > 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 16,
          flexWrap: 'wrap',
          alignItems: 'center',
        }}
      >
        <Typography.Title level={3} style={{ margin: 0 }}>
          Анкеты сотрудников
        </Typography.Title>
        {can('employees:write') && (
          <Link to="/employees/new">
            <Button type="primary">+ Новая анкета</Button>
          </Link>
        )}
      </div>

      {/* Тулбар над таблицей, как в sarbon: поиск первым · фильтры · инструменты таблицы справа; 36px. */}
      <ConfigProvider theme={{ token: { controlHeight: 36 } }}>
        <div className="er-toolbar">
          <Input.Search
            className="er-toolbar-search"
            value={quick}
            onChange={(e) => setQuick(e.target.value)}
            onSearch={(v) => {
              if (!isQuickSearchTooShort(v)) update({ q: v.trim() || null });
            }}
            placeholder="ФИО, табельный номер, ПИНФЛ или телефон"
            allowClear
            aria-label="Быстрый поиск"
          />
          <Button onClick={() => setDrawerOpen(true)}>
            Расширенный поиск{activeFilters.length > 0 ? ` · ${activeFilters.length}` : ''}
          </Button>
          {isQuickSearchTooShort(quick) && (
            <Typography.Text type="secondary">{QUICK_SEARCH_TOO_SHORT}</Typography.Text>
          )}
          <TableTools layout={layout} />
        </div>
      </ConfigProvider>

      {activeFilters.length > 0 && (
        <Space wrap size={[8, 8]}>
          {activeFilters.map((f) => (
            <Tag
              key={f.name}
              color="geekblue"
              closable
              closeIcon={<span aria-label={`Убрать фильтр «${f.label}»`}>✕</span>}
              onClose={() => update(Object.fromEntries(paramNames(f).map((p) => [p, null])))}
              style={{ marginInlineEnd: 0 }}
            >
              {f.label}: {describeFilter(f, filters, lookup)}
            </Tag>
          ))}
          <Button type="link" size="small" onClick={() => applyFilters({})}>
            Сбросить всё
          </Button>
        </Space>
      )}

      <DataTable<EmployeeListItem>
        label="Анкеты сотрудников"
        layout={layout}
        rowKey={(r) => r.id}
        columns={columns}
        dataSource={items}
        loading={result.isPending}
        refreshing={result.isFetching}
        rowNumberOffset={(page - 1) * limit}
        error={
          result.error
            ? {
                title:
                  result.error instanceof ApiError
                    ? result.error.message
                    : 'Не удалось выполнить поиск',
                hint:
                  result.error instanceof ApiError && result.error.errors.length > 0
                    ? result.error.errors.map((e) => e.message).join('. ')
                    : undefined,
                onRetry: () => void result.refetch(),
              }
            : null
        }
        empty={
          hasFilters
            ? {
                title: 'Ничего не найдено',
                hint: 'Измените условия поиска или сбросьте фильтры',
                action: (
                  <Button
                    onClick={() => {
                      setQuick('');
                      applyFilters({});
                      update({ q: null });
                    }}
                  >
                    Сбросить фильтры
                  </Button>
                ),
              }
            : {
                title: 'Анкет пока нет',
                hint: 'Здесь появятся анкеты сотрудников',
                action: can('employees:write') ? (
                  <Link to="/employees/new">
                    <Button type="primary">+ Новая анкета</Button>
                  </Link>
                ) : undefined,
              }
        }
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
        footer={
          <TableFooter
            page={page}
            pageSize={limit}
            total={total?.value ?? 0}
            totalExact={total?.exact ?? true}
            pageItems={items.length}
            pageSizeOptions={PAGE_SIZES}
            onPageSizeChange={(v) =>
              update({ limit: v === SEARCH_DEFAULT_LIMIT ? null : String(v) })
            }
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
        }
      />

      <AdvancedSearch
        open={drawerOpen}
        initial={filters}
        dict={dictionaries}
        onApply={applyFilters}
        onClose={() => setDrawerOpen(false)}
      />
    </div>
  );
}
