import { Alert, Breadcrumb, Typography } from 'antd';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { EmployeeSaveResult } from '@employee-registry/shared';
import { useDictionaries } from '../features/dictionaries/use-dictionaries.ts';
import { emptyEmployee } from '../features/employees/form/empty-employee.ts';
import { EmployeeForm } from '../features/employees/form/EmployeeForm.tsx';
import { api } from '../shared/api/http.ts';
import { FullPageSpinner } from '../shared/ui/FullPageSpinner.tsx';

export function EmployeeCreatePage() {
  const navigate = useNavigate();
  const { dictionaries, lookup, isLoading, error } = useDictionaries();
  // Один ключ на попытку заполнения: повтор после обрыва сети не создаст вторую анкету.
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  if (isLoading) return <FullPageSpinner />;
  if (error || !dictionaries || !lookup) {
    return (
      <Alert type="error" showIcon title="Не удалось загрузить справочники. Обновите страницу" />
    );
  }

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
          { title: 'Новая анкета' },
        ]}
      />
      <Typography.Title level={3} style={{ margin: 0 }}>
        Новая анкета
      </Typography.Title>
      <EmployeeForm
        dict={dictionaries}
        lookup={lookup}
        employeeId={null}
        defaultValues={emptyEmployee(dictionaries)}
        submitLabel="Сохранить анкету"
        onSubmit={(data) =>
          api.post<EmployeeSaveResult>('/employees', data, {
            headers: { 'Idempotency-Key': idempotencyKey },
          })
        }
        onCancel={() => void navigate('/employees')}
      />
    </div>
  );
}
