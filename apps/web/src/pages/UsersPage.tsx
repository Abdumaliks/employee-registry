import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Dropdown,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  type FormInstance,
  type MenuProps,
  type TableProps,
} from 'antd';
import {
  ORG_TIME_ZONE,
  PASSWORD_MIN_LENGTH,
  ROLE_CODES,
  ROLE_TITLES,
  type CreateUserRequest,
  type RoleCode,
  type UpdateUserRequest,
  type UserListItem,
  todayIn,
} from '@employee-registry/shared';
import { useAuth } from '../features/auth/auth-store.ts';
import { api, ApiError } from '../shared/api/http.ts';
import { useClientFunnels, type ClientColumn } from '../shared/ui/funnel/client-funnels.ts';
import { withFunnel } from '../shared/ui/funnel/table-funnel.tsx';

/** Метки состояния — те же, что в колонке «Состояние». */
function stateLabels(u: UserListItem): string[] {
  return [
    u.isActive ? 'Активен' : 'Заблокирован',
    ...(u.lockedUntil ? ['Вход закрыт'] : []),
    ...(u.mustChangePassword ? ['Временный пароль'] : []),
  ];
}

/** Колонки с воронкой: все пользователи загружены, отбор и порядок — в браузере. */
const USER_COLUMNS: ClientColumn<UserListItem>[] = [
  { key: 'username', kind: 'text', values: (u) => [u.username], sortValue: (u) => u.username },
  { key: 'fullName', kind: 'text', values: (u) => [u.fullName], sortValue: (u) => u.fullName },
  {
    key: 'role',
    kind: 'text',
    values: (u) => [ROLE_TITLES[u.role]],
    sortValue: (u) => ROLE_TITLES[u.role],
  },
  { key: 'state', kind: 'text', values: stateLabels },
  {
    key: 'lastLoginAt',
    kind: 'date',
    values: (u) => [u.lastLoginAt ? todayIn(ORG_TIME_ZONE, new Date(u.lastLoginAt)) : ''],
    sortValue: (u) => u.lastLoginAt,
  },
  {
    key: 'activeSessions',
    kind: 'number',
    values: (u) => [String(u.activeSessions)],
    sortValue: (u) => u.activeSessions,
  },
];

const ROLE_OPTIONS = ROLE_CODES.map((code) => ({ value: code, label: ROLE_TITLES[code] }));

function formatDateTime(value: string | null): string {
  return value
    ? new Date(value).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })
    : '—';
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

  const funnels = useClientFunnels(users.data ?? [], USER_COLUMNS);
  const columns: NonNullable<TableProps<UserListItem>['columns']> = [
    {
      title: 'Логин',
      key: 'username',
      dataIndex: 'username',
      onCell: () => ({ style: { whiteSpace: 'nowrap' } }),
      render: (v: string) => <Typography.Text code>{v}</Typography.Text>,
    },
    { title: 'ФИО', key: 'fullName', dataIndex: 'fullName' },
    {
      title: 'Роль',
      key: 'role',
      dataIndex: 'role',
      render: (role: RoleCode) => ROLE_TITLES[role],
    },
    {
      title: 'Состояние',
      key: 'state',
      render: (_, u) => (
        <Space size={4} wrap>
          {u.isActive ? <Tag color="green">Активен</Tag> : <Tag color="red">Заблокирован</Tag>}
          {u.lockedUntil && (
            <Tag color="orange">Вход закрыт до {formatDateTime(u.lockedUntil)}</Tag>
          )}
          {u.mustChangePassword && <Tag>Временный пароль</Tag>}
        </Space>
      ),
    },
    {
      title: 'Последний вход',
      key: 'lastLoginAt',
      dataIndex: 'lastLoginAt',
      onCell: () => ({ style: { whiteSpace: 'nowrap' } }),
      render: formatDateTime,
    },
    { title: 'Сеансы', key: 'activeSessions', dataIndex: 'activeSessions', align: 'right' },
    {
      title: 'Действия',
      key: 'actions',
      render: (_, u) => {
        const isMe = u.id === myId;
        const more: MenuProps['items'] = [
          { key: 'password', label: 'Новый временный пароль' },
          ...(u.lockedUntil ? [{ key: 'unlock', label: 'Снять блокировку входа' }] : []),
          u.isActive
            ? { key: 'block', label: 'Заблокировать', danger: true, disabled: isMe }
            : { key: 'activate', label: 'Разблокировать' },
        ];
        const onMore: MenuProps['onClick'] = ({ key }) => {
          if (key === 'password') setDialog({ kind: 'password', user: u });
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
          <Space size={0}>
            <Button type="link" onClick={() => setDialog({ kind: 'edit', user: u })}>
              Изменить
            </Button>
            <Dropdown menu={{ items: more, onClick: onMore }} trigger={['click']}>
              <Button type="link" aria-label={`Ещё действия: ${u.username}`}>
                Ещё
              </Button>
            </Dropdown>
          </Space>
        );
      },
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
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
      {users.isError && <Alert type="error" showIcon title={users.error.message} />}
      {funnels.anyActive && (
        <Typography.Text type="secondary">
          Показано {funnels.rows.length} из {users.data?.length ?? 0} ·{' '}
          <Typography.Link onClick={funnels.clearAll}>Сбросить фильтры колонок</Typography.Link>
        </Typography.Text>
      )}
      <Card styles={{ body: { padding: 0 } }}>
        <Table
          className="xf-table"
          rowKey="id"
          columns={columns.map((c) => withFunnel(c, funnels.funnelFor(String(c.key))))}
          dataSource={funnels.rows}
          locale={{
            emptyText: funnels.anyActive
              ? 'Под фильтры колонок ничего не подходит'
              : 'Нет пользователей',
          }}
          loading={users.isPending}
          pagination={false}
        />
      </Card>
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
