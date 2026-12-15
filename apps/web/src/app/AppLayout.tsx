import { Button, Dropdown, Layout, Menu, Typography } from 'antd';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { ROLE_TITLES } from '@employee-registry/shared';
import { useAuth } from '../features/auth/auth-store.ts';
import { AppLogo } from '../shared/ui/AppLogo.tsx';

export function AppLayout() {
  const { state, logout, can } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const user = state.status === 'authenticated' ? state.user : null;

  const items = [
    { key: '/employees', label: <Link to="/employees">Анкеты сотрудников</Link> },
    ...(can('employees:write')
      ? [{ key: '/employees/new', label: <Link to="/employees/new">Новая анкета</Link> }]
      : []),
    ...(can('users:manage')
      ? [{ key: '/users', label: <Link to="/users">Пользователи</Link> }]
      : []),
  ];
  const selected = ['/employees/new', '/users'].includes(location.pathname)
    ? location.pathname
    : '/employees';

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Layout.Header
        style={{
          background: '#fff',
          borderBottom: '1px solid #f0f0f0',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          paddingInline: 24,
          height: 56,
          lineHeight: '56px',
        }}
      >
        <Link
          to="/employees"
          style={{ display: 'flex', alignItems: 'center', gap: 12, color: 'inherit' }}
        >
          <AppLogo />
          <Typography.Text strong style={{ fontSize: 16 }}>
            Кадровая программа
          </Typography.Text>
        </Link>
        {user && (
          <Dropdown
            menu={{
              items: [
                {
                  key: 'password',
                  label: 'Сменить пароль',
                  onClick: () => void navigate('/change-password'),
                },
                { key: 'logout', label: 'Выйти', onClick: () => void logout() },
              ],
            }}
          >
            <Button type="text">
              {user.fullName} · <Typography.Text strong>{ROLE_TITLES[user.role]}</Typography.Text>
            </Button>
          </Dropdown>
        )}
      </Layout.Header>
      <Layout>
        <Layout.Sider
          width={240}
          breakpoint="lg"
          collapsedWidth={0}
          theme="light"
          style={{ borderRight: '1px solid #f0f0f0' }}
        >
          <nav aria-label="Разделы">
            <Menu
              mode="inline"
              selectedKeys={[selected]}
              items={items}
              style={{ borderInlineEnd: 0, paddingTop: 8 }}
            />
          </nav>
        </Layout.Sider>
        <Layout.Content style={{ padding: '24px 32px 48px', minWidth: 0 }}>
          <Outlet />
        </Layout.Content>
      </Layout>
    </Layout>
  );
}
