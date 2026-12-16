import {
  Alert,
  Avatar,
  Breadcrumb,
  Button,
  Card,
  Descriptions,
  Empty,
  Space,
  Tabs,
  Tag,
  Timeline,
  Typography,
} from 'antd';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import {
  employeeWarnings,
  formatDateRu,
  formatMoneyRu,
  formatUzPhone,
  fullYearsBetween,
  todayIn,
  type AddressData,
  type DictionaryLookup,
  type EmployeeData,
  type EmployeeHistoryEntry,
  type EmployeeView,
} from '@employee-registry/shared';
import { useAuth } from '../features/auth/auth-store.ts';
import { useDictionaries } from '../features/dictionaries/use-dictionaries.ts';
import { describePath, formatValue } from '../features/employees/field-labels.ts';
import { api, ApiError } from '../shared/api/http.ts';
import { FullPageSpinner } from '../shared/ui/FullPageSpinner.tsx';
import { NotFoundPage } from './ErrorPages.tsx';
import { LinkButton } from '../shared/ui/LinkButton.tsx';
import { PageTitle } from '../shared/ui/PageTitle.tsx';
import './employee-view.css';

const dash = (v: string | null | undefined): string => (v ? v : '—');

function SectionCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card
      title={<h2 style={{ margin: 0, fontSize: 16 }}>{title}</h2>}
      size="small"
      className="er-view-section"
      styles={{ body: { paddingTop: 8 } }}
    >
      {children}
    </Card>
  );
}

function addressText(a: AddressData | null, lookup: DictionaryLookup): string {
  if (!a) return '—';
  const region = lookup.get('regions', a.regionId)?.name;
  const district = lookup.get('districts', a.districtId)?.name;
  return [
    region,
    district,
    a.street,
    `дом ${a.house}`,
    a.apartment ? `кв. ${a.apartment}` : null,
    a.postalCode,
  ]
    .filter(Boolean)
    .join(', ');
}

/** Анкета по разделам — те же разделы, что в форме. */
function EmployeeDetails({
  data,
  lookup,
  managerName,
}: {
  data: EmployeeView['data'];
  lookup: DictionaryLookup;
  managerName: string | null;
}) {
  const name = (dict: Parameters<DictionaryLookup['get']>[0], id: number | null) =>
    id === null ? '—' : (lookup.get(dict, id)?.name ?? '—');
  const age = fullYearsBetween(data.birthDate, todayIn());
  const contractType = lookup.get('contractTypes', data.contractTypeId);
  const columns = { xs: 1, md: 2 } as const;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <SectionCard title="Личные данные">
        <Descriptions column={columns}>
          <Descriptions.Item label="Дата рождения">
            {formatDateRu(data.birthDate)} ({age}{' '}
            {age % 10 === 1 && age % 100 !== 11
              ? 'год'
              : age % 10 >= 2 && age % 10 <= 4 && (age % 100 < 12 || age % 100 > 14)
                ? 'года'
                : 'лет'}
            )
          </Descriptions.Item>
          <Descriptions.Item label="Пол">{name('genders', data.genderId)}</Descriptions.Item>
          <Descriptions.Item label="Гражданство">
            {name('countries', data.citizenshipId)}
          </Descriptions.Item>
          <Descriptions.Item label="Страна и место рождения">
            {name('countries', data.birthCountryId)}, {data.birthPlace}
          </Descriptions.Item>
          <Descriptions.Item label="Семейное положение">
            {name('maritalStatuses', data.maritalStatusId)}
          </Descriptions.Item>
          <Descriptions.Item label="Количество детей">{data.childrenCount}</Descriptions.Item>
        </Descriptions>
      </SectionCard>

      <SectionCard title="Документ">
        <Descriptions column={columns}>
          <Descriptions.Item label="ПИНФЛ">{data.pinfl}</Descriptions.Item>
          <Descriptions.Item label="ИНН">{dash(data.inn)}</Descriptions.Item>
          <Descriptions.Item label="Документ">
            {name('documentTypes', data.document.typeId)}, {data.document.series}{' '}
            {data.document.number}
          </Descriptions.Item>
          <Descriptions.Item label="Выдан">
            {formatDateRu(data.document.issueDate)}, {data.document.issuedBy}
          </Descriptions.Item>
          <Descriptions.Item label="Срок действия">
            до {formatDateRu(data.document.expiryDate)}
          </Descriptions.Item>
        </Descriptions>
      </SectionCard>

      <SectionCard title="Контакты и адреса">
        <Descriptions column={columns}>
          <Descriptions.Item label="Мобильный телефон">
            {formatUzPhone(data.mobilePhone)}
          </Descriptions.Item>
          <Descriptions.Item label="Дополнительный телефон">
            {data.extraPhone ? formatUzPhone(data.extraPhone) : '—'}
          </Descriptions.Item>
          <Descriptions.Item label="Личная электронная почта">
            {dash(data.personalEmail)}
          </Descriptions.Item>
          <Descriptions.Item label="Рабочая электронная почта">
            {dash(data.workEmail)}
          </Descriptions.Item>
          <Descriptions.Item label="Адрес регистрации" span={2}>
            {addressText(data.registrationAddress, lookup)}
          </Descriptions.Item>
          <Descriptions.Item label="Фактический адрес" span={2}>
            {data.actualSameAsRegistration
              ? 'Совпадает с адресом регистрации'
              : addressText(data.actualAddress, lookup)}
          </Descriptions.Item>
        </Descriptions>
      </SectionCard>

      <SectionCard title="Трудоустройство">
        <Descriptions column={columns}>
          <Descriptions.Item label="Подразделение">
            {name('departments', data.departmentId)}
          </Descriptions.Item>
          <Descriptions.Item label="Должность">
            {name('positions', data.positionId)}
          </Descriptions.Item>
          <Descriptions.Item label="Договор">
            {data.contractNumber} от {formatDateRu(data.contractDate)},{' '}
            {contractType?.name.toLowerCase() ?? ''}
            {data.contractEndDate ? `, до ${formatDateRu(data.contractEndDate)}` : ''}
          </Descriptions.Item>
          <Descriptions.Item label="Дата приёма">{formatDateRu(data.hireDate)}</Descriptions.Item>
          <Descriptions.Item label="Оклад">
            {data.salary === null ? 'скрыт' : `${formatMoneyRu(data.salary)} сум`}
          </Descriptions.Item>
          <Descriptions.Item label="Вид занятости, ставка">
            {name('employmentTypes', data.employmentTypeId)}, {name('workRates', data.workRateId)}
          </Descriptions.Item>
          <Descriptions.Item label="График работы">
            {name('workSchedules', data.workScheduleId)}
          </Descriptions.Item>
          <Descriptions.Item label="Испытательный срок">
            {data.probationMonths ? `${data.probationMonths} мес.` : 'нет'}
          </Descriptions.Item>
          <Descriptions.Item label="Руководитель">
            {data.managerId ? (
              <Link to={`/employees/${data.managerId}`}>{managerName ?? 'Открыть анкету'}</Link>
            ) : (
              '—'
            )}
          </Descriptions.Item>
          {data.dismissalDate && (
            <Descriptions.Item label="Увольнение">
              {formatDateRu(data.dismissalDate)}, {name('dismissalReasons', data.dismissalReasonId)}
            </Descriptions.Item>
          )}
        </Descriptions>
      </SectionCard>

      <SectionCard title="Образование">
        {data.education.map((ed, i) => (
          <Descriptions key={i} column={columns} style={{ marginTop: i ? 12 : 0 }}>
            <Descriptions.Item label="Уровень">
              {name('educationLevels', ed.levelId)}
            </Descriptions.Item>
            <Descriptions.Item label="Учебное заведение">{ed.institution}</Descriptions.Item>
            <Descriptions.Item label="Специальность">{dash(ed.specialty)}</Descriptions.Item>
            <Descriptions.Item label="Год окончания, диплом">
              {ed.graduationYear}
              {ed.diplomaNumber ? `, № ${ed.diplomaNumber}` : ''}
            </Descriptions.Item>
          </Descriptions>
        ))}
      </SectionCard>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
          gap: 16,
        }}
      >
        <SectionCard title="Языки">
          {data.languages.length === 0 ? (
            <Typography.Text type="secondary">Не указаны</Typography.Text>
          ) : (
            <Space wrap>
              {data.languages.map((l) => (
                <Tag key={l.languageId}>
                  {name('languages', l.languageId)} — {name('languageLevels', l.levelId)}
                </Tag>
              ))}
            </Space>
          )}
        </SectionCard>
        <SectionCard title="Воинский учёт">
          <Descriptions column={1}>
            <Descriptions.Item label="Отношение">
              {name('militaryStatuses', data.military.statusId)}
            </Descriptions.Item>
            {data.military.rankId !== null && (
              <Descriptions.Item label="Звание">
                {name('militaryRanks', data.military.rankId)}
              </Descriptions.Item>
            )}
            {data.military.ticketNumber && (
              <Descriptions.Item label="Военный билет">
                {data.military.ticketNumber}
              </Descriptions.Item>
            )}
          </Descriptions>
        </SectionCard>
      </div>

      <SectionCard title="Контактные лица на экстренный случай">
        <Descriptions column={1}>
          {data.emergencyContacts.map((c, i) => (
            <Descriptions.Item key={i} label={name('relationTypes', c.relationTypeId)}>
              {c.fullName}, {formatUzPhone(c.phone)}
            </Descriptions.Item>
          ))}
        </Descriptions>
      </SectionCard>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
          gap: 16,
        }}
      >
        <SectionCard title="Банковские реквизиты">
          <Descriptions column={1}>
            <Descriptions.Item label="Банк">{name('banks', data.bank.bankId)}</Descriptions.Item>
            <Descriptions.Item label="Расчётный счёт">
              {dash(data.bank.accountNumber)}
            </Descriptions.Item>
          </Descriptions>
        </SectionCard>
        <SectionCard title="Примечание">
          <Typography.Paragraph style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
            {dash(data.note)}
          </Typography.Paragraph>
        </SectionCard>
      </div>
    </div>
  );
}

/** История изменений: кто, когда, что было и что стало. */
function EmployeeHistory({ id, lookup }: { id: string; lookup: DictionaryLookup }) {
  const history = useQuery({
    queryKey: ['employee-history', id],
    queryFn: ({ signal }) =>
      api.get<EmployeeHistoryEntry[]>(`/employees/${id}/history`, { signal }),
  });
  if (history.isLoading) return <FullPageSpinner />;
  if (history.error)
    return <Alert type="error" showIcon title="Не удалось загрузить историю изменений" />;
  if (!history.data?.length) return <Empty description="Изменений нет" />;

  return (
    <Card>
      <Timeline
        items={history.data.map((entry) => {
          const changes = Object.entries(entry.changes);
          const when = new Date(entry.occurredAt).toLocaleString('ru-RU', {
            dateStyle: 'short',
            timeStyle: 'short',
          });
          const who = entry.user?.fullName ?? 'Система';
          return {
            color: entry.action === 'EMPLOYEE_CREATE' ? 'green' : 'blue',
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span>
                  <Typography.Text type="secondary">{when}</Typography.Text> · <b>{who}</b>{' '}
                  {entry.action === 'EMPLOYEE_CREATE'
                    ? 'создал анкету'
                    : `изменил анкету (полей: ${changes.length})`}
                </span>
                {entry.action === 'EMPLOYEE_UPDATE' && (
                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                    {changes.slice(0, 30).map(([path, { from, to }]) => (
                      <li key={path}>
                        {describePath(path).label}:{' '}
                        <Typography.Text delete type="secondary">
                          {formatValue(path, from, lookup)}
                        </Typography.Text>{' '}
                        → {formatValue(path, to, lookup)}
                      </li>
                    ))}
                    {changes.length > 30 && <li>и ещё {changes.length - 30}</li>}
                  </ul>
                )}
              </div>
            ),
          };
        })}
      />
    </Card>
  );
}

export function EmployeeViewPage() {
  const { id = '' } = useParams();
  const { can } = useAuth();
  const { lookup } = useDictionaries();
  const employee = useQuery({
    queryKey: ['employee', id],
    queryFn: ({ signal }) => api.get<EmployeeView>(`/employees/${id}`, { signal }),
  });
  const managerId = employee.data?.data.managerId ?? null;
  const manager = useQuery({
    queryKey: ['employee', managerId],
    queryFn: ({ signal }) => api.get<EmployeeView>(`/employees/${managerId}`, { signal }),
    enabled: managerId !== null,
    staleTime: 60_000,
  });

  if (employee.isLoading || !lookup) return <FullPageSpinner />;
  if (employee.error instanceof ApiError && employee.error.status === 404) return <NotFoundPage />;
  if (!employee.data)
    return (
      <Alert
        type="error"
        showIcon
        title="Не удалось загрузить анкету"
        action={<Button onClick={() => void employee.refetch()}>Повторить</Button>}
      />
    );

  const view = employee.data;
  const { data } = view;
  const fullName = `${data.lastName} ${data.firstName}${data.middleName ? ` ${data.middleName}` : ''}`;
  const status = lookup.get('employeeStatuses', data.statusId);
  const managerName = manager.data
    ? `${manager.data.data.lastName} ${manager.data.data.firstName} ${manager.data.data.middleName ?? ''}`.trim()
    : null;
  // Предупреждения (истекающий документ и т. п.) — тем же кодом, что на сервере; для полных данных.
  const salary = data.salary;
  const full: EmployeeData | null = view.masked || salary === null ? null : { ...data, salary };
  const warnings = full ? employeeWarnings(full, { today: todayIn(), dictionaries: lookup }) : [];

  const tabs = [
    {
      key: 'card',
      label: 'Анкета',
      children: <EmployeeDetails data={data} lookup={lookup} managerName={managerName} />,
    },
    ...(can('employees:history')
      ? [
          {
            key: 'history',
            label: 'История изменений',
            children: <EmployeeHistory id={id} lookup={lookup} />,
          },
        ]
      : []),
  ];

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
        className="no-print"
        items={[{ title: <Link to="/employees">Анкеты сотрудников</Link> }, { title: fullName }]}
      />

      <Card>
        <div className="er-view-head">
          <div className="er-view-head-person">
            <Avatar size={56} className="er-view-head-avatar" aria-hidden>
              {data.lastName[0]}
              {data.firstName[0]}
            </Avatar>
            <div className="er-view-head-text">
              <PageTitle>{fullName}</PageTitle>
              <Typography.Text type="secondary">
                Таб. № {view.personnelNumber} · {lookup.get('positions', data.positionId)?.name} ·{' '}
                {lookup.get('departments', data.departmentId)?.name}
              </Typography.Text>
            </div>
            {status && (
              <Tag
                color={status.isDismissed ? 'default' : status.code === 'ACTIVE' ? 'green' : 'blue'}
              >
                {status.name}
              </Tag>
            )}
          </div>
          <Space className="no-print">
            <Button onClick={() => window.print()}>Печать</Button>
            {can('employees:write') && (
              <LinkButton to={`/employees/${id}/edit`} type="primary">
                Изменить
              </LinkButton>
            )}
          </Space>
        </div>
      </Card>

      {view.masked && (
        <Alert
          type="info"
          showIcon
          title="Часть персональных данных скрыта"
          description="Для вашей роли ПИНФЛ, ИНН, номер документа и расчётный счёт показаны частично, оклад не показывается. Скрытые значения не передаются в браузер."
        />
      )}
      {warnings.map((w) => (
        <Alert key={w.rule + w.path.join('.')} type="warning" showIcon title={w.message} />
      ))}

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ flex: '999 1 560px', minWidth: 0 }}>
          {/* Одна вкладка (у наблюдателя нет истории) — без панели вкладок. */}
          {tabs.length > 1 ? <Tabs items={tabs} /> : tabs[0]?.children}
        </div>
        <Card
          size="small"
          title="Сведения об анкете"
          style={{ flex: '1 1 280px', maxWidth: 340, marginTop: tabs.length > 1 ? 54 : 0 }}
        >
          <Descriptions column={1} size="small">
            <Descriptions.Item label="Версия">{view.version}</Descriptions.Item>
            <Descriptions.Item label="Создана">
              {new Date(view.createdAt).toLocaleString('ru-RU', {
                dateStyle: 'short',
                timeStyle: 'short',
              })}
              {view.createdBy ? `, ${view.createdBy.fullName}` : ''}
            </Descriptions.Item>
            <Descriptions.Item label="Изменена">
              {new Date(view.updatedAt).toLocaleString('ru-RU', {
                dateStyle: 'short',
                timeStyle: 'short',
              })}
              {view.updatedBy ? `, ${view.updatedBy.fullName}` : ''}
            </Descriptions.Item>
          </Descriptions>
          <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '8px 0 0' }}>
            Просмотр анкеты записывается в журнал аудита.
          </Typography.Paragraph>
        </Card>
      </div>
    </div>
  );
}
