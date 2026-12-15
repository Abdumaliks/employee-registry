import { Button, Input, Table, Tag, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import {
  formatDateRu,
  type EmployeeListItem,
  type EmployeeSearchResult,
} from '@employee-registry/shared';
import { useAuth } from '../features/auth/auth-store.ts';
import { api } from '../shared/api/http.ts';

/** Список анкет. Расширенный поиск, курсорная пагинация и фильтры в адресе — этап 6. */
export function EmployeesListPage() {
  const { can } = useAuth();
  const [q, setQ] = useState('');
  const result = useQuery({
    queryKey: ['employees', q],
    queryFn: ({ signal }) =>
      api.get<EmployeeSearchResult>('/employees', {
        query: { q: q || undefined, limit: 20 },
        signal,
      }),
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
          {result.data && (
            <Typography.Text type="secondary">
              Найдено {result.data.total.exact ? '' : 'более '}
              {result.data.total.value}
            </Typography.Text>
          )}
        </div>
        {can('employees:write') && (
          <Link to="/employees/new">
            <Button type="primary">+ Новая анкета</Button>
          </Link>
        )}
      </div>
      <Input.Search
        placeholder="ФИО, табельный номер, ПИНФЛ или телефон"
        allowClear
        onSearch={(v) => setQ(v.trim().length >= 2 ? v.trim() : '')}
        style={{ maxWidth: 520 }}
        aria-label="Быстрый поиск"
      />
      <Table<EmployeeListItem>
        rowKey="id"
        loading={result.isFetching}
        dataSource={result.data?.items}
        pagination={false}
        scroll={{ x: 900 }}
        locale={{ emptyText: 'Ничего не найдено' }}
        columns={[
          { title: 'Таб. №', dataIndex: 'personnelNumber', width: 100 },
          {
            title: 'ФИО',
            render: (_, r) => (
              <Link to={`/employees/${r.id}`}>
                {r.lastName} {r.firstName} {r.middleName}
              </Link>
            ),
          },
          {
            title: 'Дата рождения',
            dataIndex: 'birthDate',
            render: (d: string) => formatDateRu(d),
            width: 130,
          },
          { title: 'Должность', dataIndex: 'positionName' },
          { title: 'Подразделение', dataIndex: 'departmentName' },
          {
            title: 'Статус',
            render: (_, r) => <Tag color={r.isDismissed ? 'default' : 'green'}>{r.statusName}</Tag>,
            width: 140,
          },
        ]}
      />
    </div>
  );
}
