import { useDeferredValue, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  App,
  Button,
  ConfigProvider,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Tag,
  Typography,
  type FormInstance,
  type MenuProps,
} from 'antd';
import { EditOutlined, KeyOutlined, MoreOutlined } from '@ant-design/icons';
import {
  PASSWORD_MIN_LENGTH,
  ROLE_CODES,
  ROLE_TITLES,
  type CreateUserRequest,
  type RoleCode,
  type UpdateUserRequest,
  type UserListItem,
} from '@employee-registry/shared';
import { useAuth } from '../features/auth/auth-store.ts';
import { api, ApiError } from '../shared/api/http.ts';
import { EmptyValue, PersonCell, RowActionButton } from '../shared/ui/table/cells.tsx';
import { col } from '../shared/ui/table/columns.ts';
import { DataTable, TableFooter, type DataColumn } from '../shared/ui/table/DataTable.tsx';
import { useClientPage, useTableLayout } from '../shared/ui/table/table-state.ts';
import { TableTools } from '../shared/ui/table/TableTools.tsx';

const ROLE_OPTIONS = ROLE_CODES.map((code) => ({ value: code, label: ROLE_TITLES[code] }));
const PAGE_SIZES = [25, 50, 100];

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
}

/** Ошибки сервера по полям — под полями формы; остальное — общим сообщением. */
function applyServerErrors(form: FormInstance, error: unknown): string | null {
  if (error instanceof ApiError && error.errors.length > 0) {
    form.setFields(error.errors.map((e) => ({ name: e.field, errors: [e.message] })));
    return null;
  }
  return error instanceof Error ? error.message : 'Не удалось сохранить';
}

type Dialog =
  | { kind: 'create' }
  | { kind: 'edit'; user: UserListItem }
  | { kind: 'password'; user: UserListItem }
  | null;

export function UsersPage() {
  const { state } = useAuth();
  const myId = state.status === 'authenticated' ? state.user.id : null;
  const { message, modal } = App.useApp();
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<Dialog>(null);

  const users = useQuery({
    queryKey: ['users'],
    queryFn: ({ signal }) => api.get<UserListItem[]>('/users', { signal }),
  });

  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateUserRequest }) =>
      api.patch<UserListItem>(`/users/${id}`, body),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['users'] }),
  });

  const quickUpdate = (user: UserListItem, body: UpdateUserRequest, done: string) => {
    update.mutate(
      { id: user.id, body },
      {
        onSuccess: () => void message.success(done),
        onError: (e) => void message.error(e.message),
      },
    );
  };

  const columns: DataColumn<UserListItem>[] = [
    {
      ...col.person,
      title: 'Пользователь',
      key: 'user',
      fixed: 'left',
      hideable: false,
      render: (_, u) => {
        const [last, first] = u.fullName.split(/\s+/);
        return (
          <PersonCell
            avatar={[last, first]}
            name={u.fullName}
            sub={
              <>
                {u.username}
                {u.id === myId ? ' · это вы' : ''}
              </>
            }
          />
        );
      },
    },
    {
      ...col.code,
      width: 150,
      title: 'Логин',
      dataIndex: 'username',
      key: 'username',
      // Логин уже под ФИО; отдельной колонкой — для компактной плотности, где подстрок нет.
      defaultHidden: true,
      render: (v: string) => <Typography.Text code>{v}</Typography.Text>,
    },
    {
      ...col.text,
      width: 160,
      title: 'Роль',
      dataIndex: 'role',
      key: 'role',
      render: (role: RoleCode) => ROLE_TITLES[role],
    },
    {
      ...col.text,
      width: 300,
      ellipsis: false,
      title: 'Состояние',
      key: 'state',
      render: (_, u) => (
        <Space size={4} wrap={false}>
          {u.isActive ? <Tag color="green">Активен</Tag> : <Tag color="red">Заблокирован</Tag>}
          {u.lockedUntil && (
            <Tag color="orange">Вход закрыт до {formatDateTime(u.lockedUntil)}</Tag>
          )}
          {u.mustChangePassword && <Tag>Временный пароль</Tag>}
        </Space>
      ),
    },
    {
      ...col.datetime,
      title: 'Последний вход',
      dataIndex: 'lastLoginAt',
      key: 'lastLoginAt',
      render: (v: string | null) =>
        v ? (
          <span className="er-cell-num">{formatDateTime(v)}</span>
        ) : (
          <EmptyValue text="не входил" />
        ),
    },
    {
      ...col.num,
      title: 'Сеансы',
      dataIndex: 'activeSessions',
      key: 'activeSessions',
      render: (v: number) => <span className="er-cell-num">{v}</span>,
    },
    {
      ...col.actions,
      title: 'Действия',
      key: 'actions',
      hideable: false,
      render: (_, u) => {
        const isMe = u.id === myId;
        const more: MenuProps['items'] = [
          ...(u.lockedUntil ? [{ key: 'unlock', label: 'Снять блокировку входа' }] : []),
          u.isActive
            ? { key: 'block', label: 'Заблокировать', danger: true, disabled: isMe }
            : { key: 'activate', label: 'Разблокировать' },
        ];
        const onMore: MenuProps['onClick'] = ({ key }) => {
          if (key === 'unlock') quickUpdate(u, { unlock: true }, 'Вход разрешён');
          if (key === 'activate') quickUpdate(u, { isActive: true }, 'Пользователь разблокирован');
          if (key === 'block') {
            modal.confirm({
              title: `Заблокировать ${u.username}?`,
              content: 'Все сеансы пользователя будут завершены сразу, войти он не сможет.',
              okText: 'Заблокировать',
              okButtonProps: { danger: true },
              cancelText: 'Отмена',
              autoFocusButton: 'cancel',
              onOk: () => quickUpdate(u, { isActive: false }, 'Пользователь заблокирован'),
            });
          }
        };
        return (
          <span className="er-row-actions">
            <RowActionButton
              title={`Изменить: ${u.username}`}
              icon={<EditOutlined />}
              onClick={() => setDialog({ kind: 'edit', user: u })}
            />
            <RowActionButton
              title={`Новый временный пароль: ${u.username}`}
              icon={<KeyOutlined />}
              onClick={() => setDialog({ kind: 'password', user: u })}
            />
            <RowActionButton
              title={`Ещё действия: ${u.username}`}
              icon={<MoreOutlined />}
              menu={{ items: more, onClick: onMore }}
            />
          </span>
        );
      },
    },
  ];
  const layout = useTableLayout('users', columns);

  // Список пользователей короткий и приходит целиком: поиск и страницы — в браузере.
  const [search, setSearch] = useState('');
  const query = useDeferredValue(search.trim().toLocaleLowerCase('ru-RU'));
  const found = useMemo(
    () =>
      (users.data ?? []).filter(
        (u) =>
          !query ||
          u.username.toLocaleLowerCase('ru-RU').includes(query) ||
          u.fullName.toLocaleLowerCase('ru-RU').includes(query),
      ),
    [users.data, query],
  );
  const paged = useClientPage(found, PAGE_SIZES);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 16,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <Typography.Title level={3} style={{ margin: 0 }}>
            Пользователи
          </Typography.Title>
          <Typography.Text type="secondary">
            Блокировка, смена роли и новый пароль сразу завершают все сеансы пользователя
          </Typography.Text>
        </div>
        <Button type="primary" onClick={() => setDialog({ kind: 'create' })}>
          + Новый пользователь
        </Button>
      </div>

      <ConfigProvider theme={{ token: { controlHeight: 36 } }}>
        <div className="er-toolbar">
          <Input.Search
            className="er-toolbar-search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              paged.setPage(1);
            }}
            placeholder="Логин или ФИО"
            allowClear
            aria-label="Поиск пользователя"
          />
          <TableTools layout={layout} />
        </div>
      </ConfigProvider>

      <DataTable<UserListItem>
        label="Пользователи"
        layout={layout}
        rowKey={(u) => u.id}
        columns={columns}
        dataSource={paged.rows}
        loading={users.isPending}
        refreshing={users.isFetching}
        rowNumberOffset={(paged.page - 1) * paged.pageSize}
        error={
          users.isError
            ? {
                title: 'Не удалось загрузить пользователей',
                hint: users.error.message,
                onRetry: () => void users.refetch(),
              }
            : null
        }
        empty={
          query
            ? {
                title: 'Ничего не найдено',
                hint: 'Проверьте логин или ФИО',
                action: <Button onClick={() => setSearch('')}>Сбросить поиск</Button>,
              }
            : { title: 'Пользователей нет' }
        }
        footer={
          <TableFooter
            page={paged.page}
            pageSize={paged.pageSize}
            total={paged.total}
            pageSizeOptions={PAGE_SIZES}
            onPageSizeChange={paged.setPageSize}
            navigation={{ kind: 'pages', onPage: paged.setPage }}
          />
        }
      />

      {dialog?.kind === 'create' && <CreateUserDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === 'edit' && (
        <EditUserDialog
          user={dialog.user}
          isMe={dialog.user.id === myId}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'password' && (
        <PasswordDialog user={dialog.user} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

function useSaveUser(onClose: () => void, done: string) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  return (form: FormInstance, save: () => Promise<unknown>) =>
    save().then(
      () => {
        void queryClient.invalidateQueries({ queryKey: ['users'] });
        void message.success(done);
        onClose();
      },
      (e: unknown) => {
        const text = applyServerErrors(form, e);
        if (text) void message.error(text);
      },
    );
}

const passwordRules = [
  { required: true, message: 'Введите временный пароль' },
  { min: PASSWORD_MIN_LENGTH, message: `Не короче ${PASSWORD_MIN_LENGTH} символов` },
];

function CreateUserDialog({ onClose }: { onClose: () => void }) {
  const [form] = Form.useForm<CreateUserRequest>();
  const [saving, setSaving] = useState(false);
  const save = useSaveUser(onClose, 'Пользователь создан');
  const submit = async () => {
    const values = await form.validateFields();
    setSaving(true);
    await save(form, () => api.post('/users', values));
    setSaving(false);
  };
  return (
    <Modal
      open
      title="Новый пользователь"
      okText="Создать"
      cancelText="Отмена"
      confirmLoading={saving}
      onOk={() => void submit()}
      onCancel={onClose}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" initialValues={{ role: 'HR' }} requiredMark>
        <Form.Item
          name="username"
          label="Логин"
          rules={[{ required: true, message: 'Введите логин' }]}
          extra="Латинские буквы, цифры, точка, дефис, подчёркивание; 3–50 символов"
        >
          <Input autoComplete="off" maxLength={50} />
        </Form.Item>
        <Form.Item name="fullName" label="ФИО" rules={[{ required: true, message: 'Введите ФИО' }]}>
          <Input maxLength={150} />
        </Form.Item>
        <Form.Item name="role" label="Роль" rules={[{ required: true }]}>
          <Select options={ROLE_OPTIONS} />
        </Form.Item>
        <Form.Item
          name="temporaryPassword"
          label="Временный пароль"
          rules={passwordRules}
          extra="При первом входе пользователь обязан его сменить"
        >
          <Input.Password autoComplete="new-password" maxLength={128} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

function EditUserDialog({
  user,
  isMe,
  onClose,
}: {
  user: UserListItem;
  isMe: boolean;
  onClose: () => void;
}) {
  const [form] = Form.useForm<{ fullName: string; role: RoleCode }>();
  const [saving, setSaving] = useState(false);
  const save = useSaveUser(onClose, 'Изменения сохранены');
  const submit = async () => {
    const values = await form.validateFields();
    const body: UpdateUserRequest = {};
    if (values.fullName !== user.fullName) body.fullName = values.fullName;
    if (values.role !== user.role) body.role = values.role;
    if (Object.keys(body).length === 0) return onClose();
    setSaving(true);
    await save(form, () => api.patch(`/users/${user.id}`, body));
    setSaving(false);
  };
  return (
    <Modal
      open
      title={`Пользователь ${user.username}`}
      okText="Сохранить"
      cancelText="Отмена"
      confirmLoading={saving}
      onOk={() => void submit()}
      onCancel={onClose}
      destroyOnHidden
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{ fullName: user.fullName, role: user.role }}
      >
        <Form.Item name="fullName" label="ФИО" rules={[{ required: true, message: 'Введите ФИО' }]}>
          <Input maxLength={150} />
        </Form.Item>
        <Form.Item
          name="role"
          label="Роль"
          extra={
            isMe
              ? 'Свою роль администратора снять нельзя'
              : 'После смены роли пользователь войдёт заново'
          }
        >
          <Select options={ROLE_OPTIONS} disabled={isMe} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

function PasswordDialog({ user, onClose }: { user: UserListItem; onClose: () => void }) {
  const [form] = Form.useForm<{ temporaryPassword: string }>();
  const [saving, setSaving] = useState(false);
  const save = useSaveUser(onClose, 'Временный пароль задан');
  const submit = async () => {
    const values = await form.validateFields();
    setSaving(true);
    await save(form, () =>
      api.patch(`/users/${user.id}`, { temporaryPassword: values.temporaryPassword, unlock: true }),
    );
    setSaving(false);
  };
  return (
    <Modal
      open
      title={`Новый временный пароль: ${user.username}`}
      okText="Задать"
      cancelText="Отмена"
      confirmLoading={saving}
      onOk={() => void submit()}
      onCancel={onClose}
      destroyOnHidden
    >
      <Typography.Paragraph type="secondary">
        Все сеансы пользователя завершатся, блокировка входа снимется. При входе пароль нужно будет
        сменить.
      </Typography.Paragraph>
      <Form form={form} layout="vertical">
        <Form.Item name="temporaryPassword" label="Временный пароль" rules={passwordRules}>
          <Input.Password autoComplete="new-password" maxLength={128} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
