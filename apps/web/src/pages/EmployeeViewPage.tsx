import { Alert, Breadcrumb, Button, Card, Descriptions, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { formatDateRu, type EmployeeView } from '@employee-registry/shared';
import { useAuth } from '../features/auth/auth-store.ts';
import { api, ApiError } from '../shared/api/http.ts';
import { FullPageSpinner } from '../shared/ui/FullPageSpinner.tsx';
import { NotFoundPage } from './ErrorPages.tsx';

/** Просмотр анкеты. Полная карточка по разделам и история изменений — этап 6. */
export function EmployeeViewPage() {
  const { id = '' } = useParams();
  const { can } = useAuth();
  const employee = useQuery({
    queryKey: ['employee', id],
    queryFn: ({ signal }) => api.get<EmployeeView>(`/employees/${id}`, { signal }),
  });
  if (employee.isLoading) return <FullPageSpinner />;
  if (employee.error instanceof ApiError && employee.error.status === 404) return <NotFoundPage />;
  if (!employee.data) return <Alert type="error" showIcon title="Не удалось загрузить анкету" />;
  const { data, personnelNumber, version } = employee.data;
  const fullName = `${data.lastName} ${data.firstName}${data.middleName ? ` ${data.middleName}` : ''}`;

  return (
    <div
      style={{
        maxWidth: 1280,
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
      }}
    >
      <Breadcrumb
        items={[{ title: <Link to="/employees">Анкеты сотрудников</Link> }, { title: fullName }]}
      />
      <Card>
        <div
          style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}
        >
          <div>
            <Typography.Title level={3} style={{ margin: 0 }}>
              {fullName}
            </Typography.Title>
            <Typography.Text type="secondary">
              Таб. № {personnelNumber} · версия {version}
            </Typography.Text>
          </div>
          {can('employees:write') && (
            <Link to={`/employees/${id}/edit`}>
              <Button type="primary">Изменить</Button>
            </Link>
          )}
        </div>
      </Card>
      <Card>
        <Descriptions column={{ xs: 1, md: 2 }}>
          <Descriptions.Item label="Дата рождения">
            {formatDateRu(data.birthDate)}
          </Descriptions.Item>
          <Descriptions.Item label="ПИНФЛ">{data.pinfl}</Descriptions.Item>
          <Descriptions.Item label="Мобильный телефон">{data.mobilePhone}</Descriptions.Item>
          <Descriptions.Item label="Дата приёма">{formatDateRu(data.hireDate)}</Descriptions.Item>
          <Descriptions.Item label="Оклад">{data.salary ?? 'скрыт'}</Descriptions.Item>
        </Descriptions>
      </Card>
    </div>
  );
}
