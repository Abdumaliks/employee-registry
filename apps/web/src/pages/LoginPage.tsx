import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Card, Form, Input, Typography } from 'antd';
import { Controller, useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { loginRequestSchema, type LoginRequest } from '@employee-registry/shared';
import { useState } from 'react';
import { useAuth } from '../features/auth/auth-store.ts';
import { ApiError } from '../shared/api/http.ts';
import { AppLogo } from '../shared/ui/AppLogo.tsx';

function returnPath(state: unknown): string {
  if (
    typeof state === 'object' &&
    state !== null &&
    'from' in state &&
    typeof state.from === 'string'
  ) {
    // Только внутренние пути: защита от перенаправления на чужой сайт.
    return state.from.startsWith('/') && !state.from.startsWith('//') ? state.from : '/employees';
  }
  return '/employees';
}

export function LoginPage() {
  const { state, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const { control, handleSubmit, formState } = useForm<LoginRequest>({
    resolver: zodResolver(loginRequestSchema),
    defaultValues: { username: '', password: '' },
  });

  if (state.status === 'authenticated') return <Navigate to={returnPath(location.state)} replace />;

  const onSubmit = handleSubmit(async ({ username, password }) => {
    setError(null);
    try {
      const user = await login(username, password);
      void navigate(user.mustChangePassword ? '/change-password' : returnPath(location.state), {
        replace: true,
      });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Не удалось войти. Повторите попытку');
    }
  });

  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{ width: '100%', maxWidth: 400, display: 'flex', flexDirection: 'column', gap: 24 }}
      >
        <div
          style={{
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <AppLogo size={48} />
          <Typography.Title level={3} style={{ margin: 0 }}>
            Кадровая программа
          </Typography.Title>
          <Typography.Text type="secondary">Вход в систему</Typography.Text>
        </div>
        <Card>
          <Form
            layout="vertical"
            onFinish={() => void onSubmit()}
            requiredMark={false}
            disabled={formState.isSubmitting}
          >
            {error && (
              <Alert
                type="error"
                showIcon
                message={error}
                style={{ marginBottom: 16 }}
                role="alert"
              />
            )}
            <Controller
              control={control}
              name="username"
              render={({ field, fieldState }) => (
                <Form.Item
                  label="Логин"
                  htmlFor="username"
                  validateStatus={fieldState.error ? 'error' : ''}
                  help={fieldState.error?.message}
                >
                  <Input {...field} id="username" autoComplete="username" autoFocus size="large" />
                </Form.Item>
              )}
            />
            <Controller
              control={control}
              name="password"
              render={({ field, fieldState }) => (
                <Form.Item
                  label="Пароль"
                  htmlFor="password"
                  validateStatus={fieldState.error ? 'error' : ''}
                  help={fieldState.error?.message}
                >
                  <Input.Password
                    {...field}
                    id="password"
                    autoComplete="current-password"
                    size="large"
                  />
                </Form.Item>
              )}
            />
            <Button
              type="primary"
              htmlType="submit"
              size="large"
              block
              loading={formState.isSubmitting}
            >
              Войти
            </Button>
          </Form>
        </Card>
        <Typography.Paragraph
          type="secondary"
          style={{ textAlign: 'center', fontSize: 13, margin: 0 }}
        >
          После 5 неудачных попыток вход блокируется на 15 минут.
          <br />
          Сеанс завершается после 15 минут бездействия.
        </Typography.Paragraph>
      </div>
    </main>
  );
}
