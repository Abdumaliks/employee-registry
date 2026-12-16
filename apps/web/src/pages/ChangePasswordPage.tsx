import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Card, Form, Input } from 'antd';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import {
  changePasswordRequestSchema,
  PASSWORD_MIN_LENGTH,
  type ChangePasswordRequest,
} from '@employee-registry/shared';
import { useAuth } from '../features/auth/auth-store.ts';
import { ApiError } from '../shared/api/http.ts';
import { AuthShell } from '../shared/ui/AuthShell.tsx';

export function ChangePasswordPage() {
  const { state, changePassword, logout } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const {
    control,
    handleSubmit,
    setError: setFieldError,
    formState,
  } = useForm<ChangePasswordRequest>({
    resolver: zodResolver(changePasswordRequestSchema),
    defaultValues: { currentPassword: '', newPassword: '' },
  });
  const forced = state.status === 'authenticated' && state.user.mustChangePassword;

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    try {
      await changePassword(values.currentPassword, values.newPassword);
      void navigate('/employees', { replace: true });
    } catch (e) {
      if (e instanceof ApiError && e.errors.length > 0) {
        for (const issue of e.errors) {
          if (issue.field === 'currentPassword' || issue.field === 'newPassword') {
            setFieldError(issue.field, { type: 'server', message: issue.message });
          }
        }
      } else {
        setError(e instanceof ApiError ? e.message : 'Не удалось сменить пароль');
      }
    }
  });

  return (
    <AuthShell title="Смена пароля" subtitle="Кадровая программа">
      <Card>
        {forced && (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
            message="Пароль выдан администратором. Перед началом работы задайте собственный."
          />
        )}
        {error && (
          <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} role="alert" />
        )}
        <Form layout="vertical" onFinish={() => void onSubmit()} disabled={formState.isSubmitting}>
          <Controller
            control={control}
            name="currentPassword"
            render={({ field, fieldState }) => (
              <Form.Item
                label="Текущий пароль"
                htmlFor="currentPassword"
                validateStatus={fieldState.error ? 'error' : ''}
                help={fieldState.error?.message}
              >
                <Input.Password
                  {...field}
                  id="currentPassword"
                  autoComplete="current-password"
                  size="large"
                />
              </Form.Item>
            )}
          />
          <Controller
            control={control}
            name="newPassword"
            render={({ field, fieldState }) => (
              <Form.Item
                label="Новый пароль"
                htmlFor="newPassword"
                validateStatus={fieldState.error ? 'error' : ''}
                help={
                  fieldState.error?.message ??
                  `Не короче ${PASSWORD_MIN_LENGTH} символов. Длинная фраза надёжнее сложного короткого пароля.`
                }
              >
                <Input.Password
                  {...field}
                  id="newPassword"
                  autoComplete="new-password"
                  size="large"
                />
              </Form.Item>
            )}
          />
          {/* Как на входе: главное действие на всю ширину, второе — под ним. */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16 }}>
            <Button
              type="primary"
              htmlType="submit"
              size="large"
              block
              loading={formState.isSubmitting}
            >
              Сменить пароль
            </Button>
            {forced ? (
              <Button type="text" block onClick={() => void logout()}>
                Выйти
              </Button>
            ) : (
              <Button type="text" block onClick={() => void navigate(-1)}>
                Отмена
              </Button>
            )}
          </div>
        </Form>
      </Card>
    </AuthShell>
  );
}
