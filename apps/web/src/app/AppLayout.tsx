import { Button, Drawer, Dropdown, Grid, Layout, Menu, Tooltip } from 'antd';
import {
  ChevronDown,
  CircleUserRound,
  FileUser,
  Menu as MenuIcon,
  UserPlus,
  UsersRound,
} from 'lucide-react';
import { useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { ROLE_TITLES } from '@employee-registry/shared';
import { useAuth } from '../features/auth/auth-store.ts';
import { AppLogo } from '../shared/ui/AppLogo.tsx';
import './app-layout.css';

export function AppLayout() {
  const { state, logout, can } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const user = state.status === 'authenticated' ? state.user : null;
  // До первого замера ширины считаем экран широким: замер приходит до отрисовки.
  const wide = Grid.useBreakpoint().lg !== false;
  const [drawerOpen, setDrawerOpen] = useState(false);

  const items = [
    {
      key: '/employees',
      icon: <FileUser size={18} aria-hidden />,
      label: <Link to="/employees">Анкеты сотрудников</Link>,
    },
    ...(can('employees:write')
      ? [
          {
            key: '/employees/new',
            icon: <UserPlus size={18} aria-hidden />,
            label: <Link to="/employees/new">Новая анкета</Link>,
          },
        ]
      : []),
    ...(can('users:manage')
      ? [
          {
            key: '/users',
            icon: <UsersRound size={18} aria-hidden />,
            label: <Link to="/users">Пользователи</Link>,
          },
        ]
      : []),
  ];
  const selected = ['/employees/new', '/users'].includes(location.pathname)
    ? location.pathname
    : '/employees';

  const nav = (
    <nav aria-label="Разделы">
      <Menu
        mode="inline"
        selectedKeys={[selected]}
        items={items}
        className="er-app-menu"
        // Переход по пункту закрывает выезжающую панель на узком экране.
        onClick={() => setDrawerOpen(false)}
      />
    </nav>
  );

  const roleTitle = user ? ROLE_TITLES[user.role] : '';

  return (
    <Layout className="er-app">
      <Layout.Header className="er-app-header">
        <div className="er-app-header-start">
          {!wide && (
            <Tooltip title="Разделы" placement="bottomLeft">
              <Button
                type="text"
                className="er-app-menu-button"
                icon={<MenuIcon size={20} aria-hidden />}
                aria-label="Разделы"
                aria-expanded={drawerOpen}
                onClick={() => setDrawerOpen(true)}
              />
            </Tooltip>
          )}
          <Link to="/employees" className="er-app-brand">
            <AppLogo />
            <span className="er-app-brand-name">Кадровая программа</span>
          </Link>
        </div>
        {user && (
          <Dropdown
            trigger={['click']}
            placement="bottomRight"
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
            <Button
              type="text"
              className="er-app-user"
              aria-label={`${user.fullName}, ${roleTitle}. Меню пользователя`}
            >
              <CircleUserRound size={20} aria-hidden className="er-app-user-icon" />
              <span className="er-app-user-text">
                <span className="er-app-user-name">{user.fullName}</span>
                {/* Роль не повторяем, если она и есть имя учётной записи («Наблюдатель»). */}
                {roleTitle !== user.fullName && (
                  <span className="er-app-user-role">{roleTitle}</span>
                )}
              </span>
              <ChevronDown size={16} aria-hidden className="er-app-user-chevron" />
            </Button>
          </Dropdown>
        )}
      </Layout.Header>
      <Layout>
        {wide ? (
          <Layout.Sider width={240} theme="light" className="er-app-sider">
            {nav}
          </Layout.Sider>
        ) : (
          <Drawer
            placement="left"
            size={280}
            open={drawerOpen}
            onClose={() => setDrawerOpen(false)}
            title="Кадровая программа"
            styles={{ body: { padding: '8px 0' } }}
          >
            {nav}
          </Drawer>
        )}
        <Layout.Content className="er-app-content">
          <Outlet />
        </Layout.Content>
      </Layout>
    </Layout>
  );
}
