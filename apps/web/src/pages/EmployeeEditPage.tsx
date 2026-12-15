import { Alert, Breadcrumb, Typography } from 'antd';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import {
  formatMoneyRu,
  type EmployeeSaveResult,
  type EmployeeView,
} from '@employee-registry/shared';
import { useDictionaries } from '../features/dictionaries/use-dictionaries.ts';
import { EmployeeForm } from '../features/employees/form/EmployeeForm.tsx';
import { api, ApiError } from '../shared/api/http.ts';
import { FullPageSpinner } from '../shared/ui/FullPageSpinner.tsx';
import { NotFoundPage } from './ErrorPages.tsx';

export function EmployeeEditPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { dictionaries, lookup, isLoading: dictLoading } = useDictionaries();
  const employee = useQuery({
    queryKey: ['employee', id],
    queryFn: ({ signal }) => api.get<EmployeeView>(`/employees/${id}`, { signal }),
    // Для изменения всегда берём свежую версию, а не кэш.
    staleTime: 0,
  });

  if (dictLoading || employee.isLoading) return <FullPageSpinner />;
  if (employee.error instanceof ApiError && employee.error.status === 404) return <NotFoundPage />;
  if (employee.error || !employee.data || !dictionaries || !lookup) {
    return <Alert type="error" showIcon title="Не удалось загрузить анкету. Обновите страницу" />;
  }
  const view = employee.data;
  if (view.masked || view.data.salary === null) {
    return (
      <Alert
        type="warning"
        showIcon
        title="Для изменения анкеты нужен доступ к персональным данным"
      />
    );
  }
  const fullName = `${view.data.lastName} ${view.data.firstName}${view.data.middleName ? ` ${view.data.middleName}` : ''}`;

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
        items={[
          { title: <Link to="/employees">Анкеты сотрудников</Link> },
          { title: <Link to={`/employees/${id}`}>{fullName}</Link> },
          { title: 'Изменение' },
        ]}
      />
      <Typography.Title level={3} style={{ margin: 0 }}>
        Изменение анкеты · таб. № {view.personnelNumber}
      </Typography.Title>
      <EmployeeForm
        dict={dictionaries}
        lookup={lookup}
        employeeId={id}
        defaultValues={{ ...view.data, salary: formatMoneyRu(view.data.salary) }}
        submitLabel="Сохранить изменения"
        onSubmit={async (data) => {
          // If-Match: версия, с которой начато изменение (защита от затирания чужих правок).
          const result = await api.put<EmployeeSaveResult>(`/employees/${id}`, data, {
            headers: { 'If-Match': `"${view.version}"` },
          });
          await queryClient.invalidateQueries({ queryKey: ['employee', id] });
          return result;
        }}
        onCancel={() => void navigate(`/employees/${id}`)}
      />
    </div>
  );
}
