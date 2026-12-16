import { Alert, Button, Input, Select, Space, Table, Tag, Typography, type TableProps } from 'antd';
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
import { employeeListFunnels } from '../features/employees/search/list-funnels.ts';
import { api, ApiError } from '../shared/api/http.ts';
import { withFunnel } from '../shared/ui/funnel/table-funnel.tsx';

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
      for (const f of FILTERS) {
        // Условие из воронки (<имя>Op) остаётся, пока значение фильтра не изменили.
        const op = prev.get(`${f.name}Op`);
        const keepOp = op && values[f.name] && values[f.name] === prev.get(f.name);
        for (const p of paramNames(f)) next.delete(p);
        if (keepOp) next.set(`${f.name}Op`, op);
      }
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
  const from = items.length ? (page - 1) * limit + 1 : 0;

  const baseColumns: NonNullable<TableProps<EmployeeListItem>['columns']> = [
    {
      title: 'Таб. №',
      dataIndex: 'personnelNumber',
      key: 'personnelNumber',
      width: 120,
      sorter: true,
    },
    {
      title: 'ФИО',
      key: 'fullName',
      sorter: true,
      render: (_, r) => (
        <Link to={`/employees/${r.id}`} style={{ fontWeight: 500 }}>
          {r.lastName} {r.firstName} {r.middleName}
        </Link>
      ),
    },
    {
      title: 'Дата рождения',
      dataIndex: 'birthDate',
      key: 'birthDate',
      width: 170,
      sorter: true,
      render: formatDateRu,
    },
    { title: 'Должность', dataIndex: 'positionName', key: 'positionName' },
    { title: 'Подразделение', dataIndex: 'departmentName', key: 'departmentName' },
    {
      title: 'Дата приёма',
      dataIndex: 'hireDate',
      key: 'hireDate',
      width: 160,
      sorter: true,
      render: formatDateRu,
    },
    {
      title: 'Статус',
      key: 'status',
      width: 130,
      render: (_, r) => (
        <Tag color={r.isDismissed ? 'default' : r.statusName === 'Работает' ? 'green' : 'blue'}>
          {r.statusName}
        </Tag>
      ),
    },
    {
      title: 'Телефон',
      dataIndex: 'mobilePhone',
      key: 'mobilePhone',
      width: 160,
      onCell: () => ({ style: { whiteSpace: 'nowrap' } }),
      render: formatUzPhone,
    },
  ];
  const funnels = employeeListFunnels({
    filters,
    update,
    sort,
    order,
    sortExplicit: sortParam !== null,
    dictionaries,
  });
  const columns = baseColumns.map((c) => {
    const key = SORTABLE[String(c.key)];
    const sortOrder: SortOrder = key === sort ? (order === 'asc' ? 'ascend' : 'descend') : null;
    return withFunnel(key ? { ...c, sortOrder } : c, funnels[String(c.key)] ?? null);
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 16,
          flexWrap: 'wrap',
          alignItems: 'flex-end',
        }}
      >
        <div>
          <Typography.Title level={3} style={{ margin: 0 }}>
            Анкеты сотрудников
          </Typography.Title>
          <Typography.Text type="secondary" aria-live="polite">
            {result.data
              ? result.data.total.value === 0
                ? 'Ничего не найдено'
                : `Найдено ${result.data.total.exact ? '' : 'более '}${result.data.total.value.toLocaleString('ru-RU')} · показаны ${from}–${from + items.length - 1}`
              : 'Загрузка…'}
          </Typography.Text>
        </div>
        {can('employees:write') && (
          <Link to="/employees/new">
            <Button type="primary" size="large">
              + Новая анкета
            </Button>
          </Link>
        )}
      </div>

      <div
        style={{
          background: '#fff',
          borderRadius: 8,
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Input.Search
            value={quick}
            onChange={(e) => setQuick(e.target.value)}
            onSearch={(v) => {
              if (!isQuickSearchTooShort(v)) update({ q: v.trim() || null });
            }}
            placeholder="ФИО, табельный номер, ПИНФЛ или телефон"
            allowClear
            size="large"
            style={{ flex: '1 1 360px' }}
            aria-label="Быстрый поиск"
          />
          {isQuickSearchTooShort(quick) && (
            <Typography.Text type="secondary" style={{ alignSelf: 'center' }}>
              {QUICK_SEARCH_TOO_SHORT}
            </Typography.Text>
          )}
          <Button size="large" onClick={() => setDrawerOpen(true)}>
            Расширенный поиск{activeFilters.length > 0 ? ` · ${activeFilters.length}` : ''}
          </Button>
        </div>
        {activeFilters.length > 0 && (
          <Space wrap size={[8, 8]}>
            {activeFilters.map((f) => (
              <Tag
                key={f.name}
                color="geekblue"
                closable
                closeIcon={<span aria-label={`Убрать фильтр «${f.label}»`}>✕</span>}
                onClose={() => update(Object.fromEntries(paramNames(f).map((p) => [p, null])))}
              >
                {f.label}: {describeFilter(f, filters, lookup)}
              </Tag>
            ))}
            <Button type="link" size="small" onClick={() => applyFilters({})}>
              Сбросить всё
            </Button>
          </Space>
        )}
      </div>

      {result.error && (
        <Alert
          type="error"
          showIcon
          title={
            result.error instanceof ApiError ? result.error.message : 'Не удалось выполнить поиск'
          }
          description={
            result.error instanceof ApiError && result.error.errors.length > 0
              ? result.error.errors.map((e) => e.message).join('. ')
              : undefined
          }
          action={<Button onClick={() => void result.refetch()}>Повторить</Button>}
        />
      )}

      <Table<EmployeeListItem>
        className="xf-table"
        rowKey="id"
        columns={columns}
        dataSource={items}
        loading={result.isFetching}
        pagination={false}
        scroll={{ x: 1100 }}
        locale={{
          emptyText: result.isLoading ? 'Загрузка…' : 'Ничего не найдено. Измените условия поиска',
        }}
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
          onDoubleClick: () => void navigate(`/employees/${r.id}`),
        })}
      />

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <Typography.Text type="secondary">Страница {page}</Typography.Text>
        <Space wrap>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            На странице
            <Select<number>
              value={limit}
              onChange={(v) => update({ limit: v === SEARCH_DEFAULT_LIMIT ? null : String(v) })}
              options={PAGE_SIZES.map((n) => ({ value: n, label: String(n) }))}
              style={{ width: 80 }}
            />
          </label>
          <Button disabled={cursors.length === 0} onClick={() => setCursors((c) => c.slice(0, -1))}>
            ← Назад
          </Button>
          <Button
            disabled={!result.data?.nextCursor}
            onClick={() => {
              const next = result.data?.nextCursor;
              if (next) setCursors((c) => [...c, next]);
            }}
          >
            Далее →
          </Button>
        </Space>
      </div>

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
