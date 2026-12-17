import { Alert, Breadcrumb, Button, Empty, Timeline, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarDays,
  Hash,
  Mail,
  Pencil,
  Phone,
  Printer,
  TriangleAlert,
  UserRound,
} from 'lucide-react';
import { useState, type KeyboardEvent, type ReactNode } from 'react';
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
  type RuleIssue,
} from '@employee-registry/shared';
import { useAuth } from '../features/auth/auth-store.ts';
import { useDictionaries } from '../features/dictionaries/use-dictionaries.ts';
import { describePath, formatValue } from '../features/employees/field-labels.ts';
import { expiryText, tenureText, yearsText } from '../features/employees/view-format.ts';
import { api, ApiError } from '../shared/api/http.ts';
import { FullPageSpinner } from '../shared/ui/FullPageSpinner.tsx';
import { NotFoundPage } from './ErrorPages.tsx';
import { LinkButton } from '../shared/ui/LinkButton.tsx';
import { PageTitle } from '../shared/ui/PageTitle.tsx';
import './employee-view.css';

const dash = (v: string | null | undefined): string => (v ? v : '—');
const dateTime = (iso: string): string =>
  new Date(iso).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });

/** Раздел «Документ»: к нему ведёт переход из предупреждения. */
const DOCUMENT_SECTION_ID = 'er-view-document';

function Section({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="er-view-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** Поле анкеты: подпись над значением. `wide` — на всю ширину раздела (адреса, примечание). */
function Field({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? 'er-view-field er-view-field--wide' : 'er-view-field'}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function PhoneLink({ phone }: { phone: string }) {
  return <a href={`tel:${phone}`}>{formatUzPhone(phone)}</a>;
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

/** Анкета по разделам: сначала работа — за ней в карточку приходят чаще всего. */
function EmployeeDetails({
  data,
  lookup,
  masked,
  warnings,
}: {
  data: EmployeeView['data'];
  lookup: DictionaryLookup;
  masked: boolean;
  warnings: RuleIssue[];
}) {
  const name = (dict: Parameters<DictionaryLookup['get']>[0], id: number | null) =>
    id === null ? '—' : (lookup.get(dict, id)?.name ?? '—');
  const today = todayIn();
  const contractType = lookup.get('contractTypes', data.contractTypeId);
  const documentExpiring = warnings.some((w) => w.path.join('.') === 'document.expiryDate');

  return (
    <>
      {masked && (
        <Alert
          type="info"
          showIcon
          title="Часть персональных данных скрыта"
          description="Для вашей роли ПИНФЛ, ИНН, номер документа и расчётный счёт показаны частично, оклад не показывается. Скрытые значения не передаются в браузер."
        />
      )}
      {warnings.map((w) => (
        <div key={w.rule + w.path.join('.')} className="er-view-warning" role="alert">
          <TriangleAlert size={18} aria-hidden />
          <span className="er-view-warning-text">{w.message}</span>
          {w.path[0] === 'document' && (
            <Button
              type="link"
              className="no-print"
              onClick={() =>
                document
                  .getElementById(DOCUMENT_SECTION_ID)
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
            >
              К документу
            </Button>
          )}
        </div>
      ))}

      <Section title="Работа">
        <dl className="er-view-fields">
          <Field label="Подразделение">{name('departments', data.departmentId)}</Field>
          <Field label="Должность">{name('positions', data.positionId)}</Field>
          <Field label="Дата приёма">{formatDateRu(data.hireDate)}</Field>
          <Field label="Договор">
            № {data.contractNumber} от {formatDateRu(data.contractDate)}
          </Field>
          <Field label="Вид договора">
            {contractType?.name ?? '—'}
            {data.contractEndDate ? `, до ${formatDateRu(data.contractEndDate)}` : ''}
          </Field>
          <Field label="Оклад">
            {data.salary === null ? 'скрыт' : `${formatMoneyRu(data.salary)} сум`}
          </Field>
          <Field label="Занятость и ставка">
            {name('employmentTypes', data.employmentTypeId)}, {name('workRates', data.workRateId)}
          </Field>
          <Field label="График работы">{name('workSchedules', data.workScheduleId)}</Field>
          <Field label="Испытательный срок">
            {data.probationMonths ? `${data.probationMonths} мес.` : 'нет'}
          </Field>
          {data.dismissalDate && (
            <Field label="Увольнение">
              {formatDateRu(data.dismissalDate)}, {name('dismissalReasons', data.dismissalReasonId)}
            </Field>
          )}
        </dl>
      </Section>

      <Section title="Личные данные">
        <dl className="er-view-fields">
          <Field label="Дата рождения">
            {formatDateRu(data.birthDate)} · {yearsText(fullYearsBetween(data.birthDate, today))}
          </Field>
          <Field label="Пол">{name('genders', data.genderId)}</Field>
          <Field label="Гражданство">{name('countries', data.citizenshipId)}</Field>
          <Field label="Место рождения">
            {name('countries', data.birthCountryId)}, {data.birthPlace}
          </Field>
          <Field label="Семейное положение">{name('maritalStatuses', data.maritalStatusId)}</Field>
          <Field label="Количество детей">{data.childrenCount}</Field>
        </dl>
      </Section>

      <Section id={DOCUMENT_SECTION_ID} title="Документ">
        <dl className="er-view-fields">
          <Field label="Документ">
            {name('documentTypes', data.document.typeId)}, {data.document.series}{' '}
            {data.document.number}
          </Field>
          <Field label="Дата выдачи">{formatDateRu(data.document.issueDate)}</Field>
          <Field label="Кем выдан">{data.document.issuedBy}</Field>
          <Field label="Срок действия">
            до {formatDateRu(data.document.expiryDate)}
            {documentExpiring && (
              <span className="er-view-chip">{expiryText(today, data.document.expiryDate)}</span>
            )}
          </Field>
          <Field label="ПИНФЛ">{data.pinfl}</Field>
          <Field label="ИНН">{dash(data.inn)}</Field>
        </dl>
      </Section>

      <Section title="Контакты и адреса">
        <dl className="er-view-fields">
          <Field label="Мобильный телефон">
            <PhoneLink phone={data.mobilePhone} />
          </Field>
          <Field label="Дополнительный телефон">
            {data.extraPhone ? <PhoneLink phone={data.extraPhone} /> : '—'}
          </Field>
          <Field label="Личная электронная почта">
            {data.personalEmail ? (
              <a href={`mailto:${data.personalEmail}`}>{data.personalEmail}</a>
            ) : (
              '—'
            )}
          </Field>
          <Field label="Рабочая электронная почта">
            {data.workEmail ? <a href={`mailto:${data.workEmail}`}>{data.workEmail}</a> : '—'}
          </Field>
          <Field label="Адрес регистрации" wide>
            {addressText(data.registrationAddress, lookup)}
          </Field>
          <Field label="Фактический адрес" wide>
            {data.actualSameAsRegistration
              ? 'Совпадает с адресом регистрации'
              : addressText(data.actualAddress, lookup)}
          </Field>
        </dl>
      </Section>

      <Section title="Образование и языки">
        <ul className="er-view-edu">
          {data.education.map((ed, i) => (
            <li key={i}>
              <span className="er-view-edu-year">{ed.graduationYear}</span>
              <div className="er-view-edu-text">
                <div>
                  {name('educationLevels', ed.levelId)}
                  {ed.specialty ? ` · ${ed.specialty}` : ''}
                </div>
                <div className="er-view-muted">
                  {ed.institution}
                  {ed.diplomaNumber ? ` · диплом № ${ed.diplomaNumber}` : ''}
                </div>
              </div>
            </li>
          ))}
        </ul>
        <div className="er-view-languages">
          <span className="er-view-languages-label">Языки</span>
          {data.languages.length === 0 ? (
            <span className="er-view-muted">не указаны</span>
          ) : (
            data.languages.map((l) => (
              <span key={l.languageId} className="er-view-language">
                {name('languages', l.languageId)} — {name('languageLevels', l.levelId)}
              </span>
            ))
          )}
        </div>
      </Section>

      <Section title="Контактные лица на экстренный случай">
        <dl className="er-view-fields er-view-fields--contacts">
          {data.emergencyContacts.map((c, i) => (
            <Field key={i} label={name('relationTypes', c.relationTypeId)}>
              {c.fullName}
              <br />
              <PhoneLink phone={c.phone} />
            </Field>
          ))}
        </dl>
      </Section>

      <Section title="Дополнительно">
        <dl className="er-view-fields">
          <Field label="Воинский учёт">{name('militaryStatuses', data.military.statusId)}</Field>
          {data.military.rankId !== null && (
            <Field label="Воинское звание">{name('militaryRanks', data.military.rankId)}</Field>
          )}
          {data.military.ticketNumber && (
            <Field label="Военный билет">{data.military.ticketNumber}</Field>
          )}
          <Field label="Банк">{name('banks', data.bank.bankId)}</Field>
          <Field label="Расчётный счёт">{dash(data.bank.accountNumber)}</Field>
          <Field label="Примечание" wide>
            <span className="er-view-note">{dash(data.note)}</span>
          </Field>
        </dl>
      </Section>
    </>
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
    <section className="er-view-section">
      <Timeline
        items={history.data.map((entry) => {
          const changes = Object.entries(entry.changes);
          const who = entry.user?.fullName ?? 'Система';
          return {
            color: entry.action === 'EMPLOYEE_CREATE' ? 'green' : 'blue',
            content: (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span>
                  <Typography.Text type="secondary">{dateTime(entry.occurredAt)}</Typography.Text> ·{' '}
                  <b>{who}</b>{' '}
                  {entry.action === 'EMPLOYEE_CREATE'
                    ? 'создал анкету'
                    : `изменил анкету (полей: ${changes.length})`}
                </span>
                {entry.action === 'EMPLOYEE_UPDATE' && (
                  <ul className="er-view-history-changes">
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
    </section>
  );
}

type ViewTab = 'card' | 'history';
const VIEW_TABS: { key: ViewTab; label: string }[] = [
  { key: 'card', label: 'Анкета' },
  { key: 'history', label: 'История изменений' },
];
const tabId = (key: ViewTab) => `er-view-tab-${key}`;
const panelId = (key: ViewTab) => `er-view-panel-${key}`;

/** Переключатель «Анкета / История изменений»: вкладки со стрелками ← →, как положено tablist. */
function ViewTabs({ value, onChange }: { value: ViewTab; onChange: (tab: ViewTab) => void }) {
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const index = VIEW_TABS.findIndex((t) => t.key === value);
    const step = e.key === 'ArrowRight' ? 1 : -1;
    const next = VIEW_TABS[(index + step + VIEW_TABS.length) % VIEW_TABS.length];
    if (!next) return;
    e.preventDefault();
    onChange(next.key);
    document.getElementById(tabId(next.key))?.focus();
  };
  return (
    <div
      role="tablist"
      aria-label="Разделы карточки"
      className="er-view-tabs no-print"
      onKeyDown={onKeyDown}
    >
      {VIEW_TABS.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          id={tabId(t.key)}
          aria-selected={t.key === value}
          aria-controls={panelId(t.key)}
          tabIndex={t.key === value ? 0 : -1}
          className="er-view-tab"
          onClick={() => onChange(t.key)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function EmployeeViewPage() {
  const { id = '' } = useParams();
  const { can } = useAuth();
  const { lookup } = useDictionaries();
  const [tab, setTab] = useState<ViewTab>('card');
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
  const today = todayIn();
  const warnings = full ? employeeWarnings(full, { today, dictionaries: lookup }) : [];
  const tenure = tenureText(data.hireDate, data.dismissalDate ?? today);
  const hasHistory = can('employees:history');
  // Наблюдателю история недоступна: вкладка одна, переключатель не нужен.
  const activeTab: ViewTab = hasHistory ? tab : 'card';

  return (
    <div className="er-view">
      <Breadcrumb
        className="no-print"
        items={[{ title: <Link to="/employees">Анкеты сотрудников</Link> }, { title: fullName }]}
      />

      <div className="er-view-layout">
        <aside className="er-view-aside" aria-label="Кратко о сотруднике">
          <div className="er-view-profile">
            <div className="er-view-person">
              <div className="er-view-avatar" aria-hidden>
                {data.lastName[0]}
                {data.firstName[0]}
              </div>
              <div>
                <PageTitle>{fullName}</PageTitle>
                <p className="er-view-position">{lookup.get('positions', data.positionId)?.name}</p>
                <p className="er-view-muted">
                  {lookup.get('departments', data.departmentId)?.name}
                </p>
              </div>
              {status && (
                <span
                  className={`er-view-status${
                    status.isDismissed
                      ? ' er-view-status--dismissed'
                      : status.code === 'ACTIVE'
                        ? ' er-view-status--active'
                        : ''
                  }`}
                >
                  {status.name}
                </span>
              )}
            </div>

            <dl className="er-view-facts">
              <div>
                <dt>
                  <Hash size={16} aria-hidden />
                  Табельный номер
                </dt>
                <dd>{view.personnelNumber}</dd>
              </div>
              <div>
                <dt>
                  <Phone size={16} aria-hidden />
                  Мобильный телефон
                </dt>
                <dd>
                  <PhoneLink phone={data.mobilePhone} />
                </dd>
              </div>
              {data.workEmail && (
                <div>
                  <dt>
                    <Mail size={16} aria-hidden />
                    Рабочая почта
                  </dt>
                  <dd>
                    <a href={`mailto:${data.workEmail}`}>{data.workEmail}</a>
                  </dd>
                </div>
              )}
              {data.managerId && (
                <div>
                  <dt>
                    <UserRound size={16} aria-hidden />
                    Руководитель
                  </dt>
                  <dd>
                    <Link to={`/employees/${data.managerId}`}>
                      {managerName ?? 'Открыть анкету'}
                    </Link>
                  </dd>
                </div>
              )}
              <div>
                <dt>
                  <CalendarDays size={16} aria-hidden />
                  {data.dismissalDate ? 'Период работы' : 'В компании'}
                </dt>
                <dd>
                  {data.dismissalDate
                    ? `${formatDateRu(data.hireDate)} — ${formatDateRu(data.dismissalDate)}${tenure && ` · ${tenure}`}`
                    : `${tenure && `${tenure} · `}с ${formatDateRu(data.hireDate)}`}
                </dd>
              </div>
            </dl>

            <div className="er-view-actions no-print">
              {can('employees:write') && (
                <LinkButton
                  to={`/employees/${id}/edit`}
                  type="primary"
                  icon={<Pencil size={16} aria-hidden />}
                >
                  Изменить
                </LinkButton>
              )}
              <Button icon={<Printer size={16} aria-hidden />} onClick={() => window.print()}>
                Печать
              </Button>
            </div>
          </div>

          <p className="er-view-meta">
            Версия {view.version} · изменена {dateTime(view.updatedAt)}
            {view.updatedBy ? `, ${view.updatedBy.fullName}` : ''}
            <br />
            Создана {dateTime(view.createdAt)}
            {view.createdBy ? `, ${view.createdBy.fullName}` : ''}
            <br />
            <span className="no-print">Просмотр анкеты записывается в журнал аудита.</span>
          </p>
        </aside>

        <div className="er-view-main">
          {hasHistory && <ViewTabs value={activeTab} onChange={setTab} />}
          <div
            className="er-view-panel"
            {...(hasHistory && {
              role: 'tabpanel',
              id: panelId(activeTab),
              'aria-labelledby': tabId(activeTab),
            })}
          >
            {activeTab === 'card' ? (
              <EmployeeDetails
                data={data}
                lookup={lookup}
                masked={view.masked}
                warnings={warnings}
              />
            ) : (
              <EmployeeHistory id={id} lookup={lookup} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
