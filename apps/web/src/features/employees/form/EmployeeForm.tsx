/**
 * Форма анкеты — одна для создания и изменения.
 *
 * Проверка — та же Zod-схема с логическими правилами, что на сервере
 * (createEmployeeSchema из @employee-registry/shared): правила не расходятся.
 * Ошибки показываются под полями, сводкой сверху и счётчиками в разделах;
 * ошибки сервера (дубли, конфликт версий) — там же.
 */
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, App, Badge, Button, Card, Form, Typography, theme } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { FormProvider, useForm, type DefaultValues } from 'react-hook-form';
import { useBlocker, useNavigate } from 'react-router';
import {
  createEmployeeSchema,
  todayIn,
  type DictionaryLookup,
  type DictionarySet,
  type EmployeeData,
  type EmployeeFormValues,
  type EmployeeSaveResult,
  type FieldIssue,
} from '@employee-registry/shared';
import { ApiError } from '../../../shared/api/http.ts';
import { fieldId, type EmployeePath } from './field-utils.ts';
import { FORM_SECTIONS, sectionOf } from './form-sections.ts';
import {
  BankSection,
  ContactsSection,
  DocumentSection,
  EducationSection,
  EmergencySection,
  EmploymentSection,
  LanguagesSection,
  MilitarySection,
  OtherSection,
  PersonalSection,
} from './sections.tsx';
import { useActiveSection } from './use-active-section.ts';
import { useUniqueCheck } from './use-unique-check.ts';

const SECTION_IDS = FORM_SECTIONS.map((s) => s.id);

export interface EmployeeFormProps {
  dict: DictionarySet;
  lookup: DictionaryLookup;
  employeeId: string | null;
  defaultValues: DefaultValues<EmployeeFormValues>;
  submitLabel: string;
  onSubmit: (data: EmployeeData) => Promise<EmployeeSaveResult>;
  onCancel: () => void;
}

interface FlatError {
  path: string;
  message: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Ошибки React Hook Form (вложенные объекты и массивы) — плоским списком «путь: сообщение». */
function flattenErrors(errors: unknown, prefix = ''): FlatError[] {
  if (!isRecord(errors)) return [];
  const out: FlatError[] = [];
  for (const [key, value] of Object.entries(errors)) {
    if (!isRecord(value) || key === 'ref') continue;
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value['message'] === 'string' && value['message']) {
      out.push({ path: key === 'root' ? prefix : path, message: value['message'] });
    }
    // Лист ошибки содержит type и message; всё остальное — вложенные поля.
    if (!('type' in value)) out.push(...flattenErrors(value, path));
  }
  return out;
}

function goToField(path: string): void {
  const el =
    document.getElementById(fieldId(path)) ?? document.getElementById(sectionOf(path)?.id ?? '');
  el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (el instanceof HTMLElement) el.focus({ preventScroll: true });
}

export function EmployeeForm(props: EmployeeFormProps) {
  const { dict, lookup, employeeId } = props;
  const { message, modal, notification } = App.useApp();
  const navigate = useNavigate();
  const { token } = theme.useToken();
  const { activeId, goTo } = useActiveSection(SECTION_IDS);

  const schema = useMemo(
    () => createEmployeeSchema({ today: todayIn(), dictionaries: lookup, employeeId }),
    [lookup, employeeId],
  );
  const methods = useForm<EmployeeFormValues, unknown, EmployeeData>({
    resolver: zodResolver(schema),
    defaultValues: props.defaultValues,
    // Проверка поля — при уходе из него, дальше — при каждом изменении.
    mode: 'onTouched',
    reValidateMode: 'onChange',
    shouldFocusError: true,
  });
  const { formState, handleSubmit, setError } = methods;
  const unique = useUniqueCheck(employeeId, methods);
  const [generalErrors, setGeneralErrors] = useState<string[]>([]);
  // Куда перейти после сохранения (null — остаёмся на форме).
  const [leaveTo, setLeaveTo] = useState<string | null>(null);

  // Уход со страницы с несохранёнными изменениями — только после подтверждения.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      formState.isDirty && leaveTo === null && currentLocation.pathname !== nextLocation.pathname,
  );
  // Переход после сохранения — эффектом на следующей отрисовке. Порядок важен:
  // эффект объявлен ПОСЛЕ useBlocker, поэтому к моменту перехода useBlocker уже
  // зарегистрировал проверку, в которой leaveTo задан, и переход не блокируется.
  useEffect(() => {
    if (leaveTo) void navigate(leaveTo);
  }, [leaveTo, navigate]);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    modal.confirm({
      title: 'Уйти без сохранения?',
      content: 'Введённые данные будут потеряны.',
      okText: 'Уйти',
      okButtonProps: { danger: true },
      cancelText: 'Остаться',
      // По умолчанию — безопасный вариант: случайный Enter не потеряет данные.
      autoFocusButton: 'cancel',
      onOk: () => blocker.proceed(),
      onCancel: () => blocker.reset(),
    });
  }, [blocker, modal]);
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (formState.isDirty && leaveTo === null) e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [formState.isDirty, leaveTo]);

  /** Ошибки сервера — под соответствующие поля; без поля — в общий список. */
  function applyServerErrors(issues: FieldIssue[]): void {
    const general: string[] = [];
    for (const issue of issues) {
      if (!issue.field) {
        general.push(issue.message);
        continue;
      }
      // Пути полей в ответе сервера построены той же схемой анкеты, что и форма.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- см. комментарий выше
      const path = issue.field as EmployeePath;
      setError(path, { type: 'server', message: issue.message });
    }
    setGeneralErrors(general);
    const first = issues.find((i) => i.field);
    if (first) setTimeout(() => goToField(first.field), 0);
  }

  const submit = handleSubmit(
    async (data) => {
      setGeneralErrors([]);
      try {
        const result = await props.onSubmit(data);
        void message.success('Анкета сохранена');
        if (result.warnings.length > 0) {
          notification.warning({
            title: 'Сохранено с предупреждениями',
            description: result.warnings.map((w) => w.message).join('. '),
            duration: 10,
          });
        }
        setLeaveTo(`/employees/${result.id}`);
      } catch (error) {
        if (!(error instanceof ApiError)) {
          setGeneralErrors(['Не удалось сохранить анкету. Повторите попытку']);
          return;
        }
        if (error.code === 'VERSION_CONFLICT') {
          modal.warning({
            title: 'Анкета изменена другим пользователем',
            content:
              'Пока вы редактировали, анкету сохранил кто-то другой. Чтобы не затереть его изменения, откройте актуальную версию и внесите свои правки заново.',
            okText: 'Открыть актуальную версию',
            onOk: () => setLeaveTo(`/employees/${employeeId ?? ''}`),
          });
          return;
        }
        if (error.errors.length > 0) applyServerErrors(error.errors);
        else setGeneralErrors([error.message]);
      }
    },
    (errors) => {
      setGeneralErrors([]);
      const first = flattenErrors(errors)[0];
      if (first) setTimeout(() => goToField(first.path), 0);
    },
  );

  const errors = flattenErrors(formState.errors);
  const counts = new Map<string, number>();
  for (const e of errors) {
    const section = sectionOf(e.path);
    if (section) counts.set(section.id, (counts.get(section.id) ?? 0) + 1);
  }
  const showSummary = formState.submitCount > 0 && (errors.length > 0 || generalErrors.length > 0);
  const sectionProps = { dict, unique, employeeId };

  return (
    <FormProvider {...methods}>
      <Form layout="vertical" component={false}>
        <form
          noValidate
          onSubmit={(e) => void submit(e)}
          // Enter в поле не отправляет анкету: в форме на 68 полей это случайное нажатие —
          // при создании оно показывало бы ошибки всей анкеты, при изменении — сохраняло её.
          // Списки и календарь обрабатывают Enter сами (раньше, на своём элементе).
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault();
          }}
          aria-label="Анкета сотрудника"
        >
          {showSummary && (
            <Alert
              type="error"
              showIcon
              role="alert"
              style={{ marginBottom: 16 }}
              title={
                errors.length > 0
                  ? `Исправьте ошибки (${errors.length}), чтобы сохранить анкету`
                  : 'Анкета не сохранена'
              }
              description={
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {generalErrors.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                  {errors.slice(0, 12).map((e) => (
                    <li key={e.path}>
                      <Button
                        type="link"
                        style={{ padding: 0, height: 'auto' }}
                        onClick={() => goToField(e.path)}
                      >
                        {sectionOf(e.path)?.title ?? 'Анкета'} — {e.message}
                      </Button>
                    </li>
                  ))}
                  {errors.length > 12 && <li>и ещё {errors.length - 12}</li>}
                </ul>
              }
            />
          )}

          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <nav
              aria-label="Разделы анкеты"
              style={{ flex: '1 1 220px', maxWidth: 260, position: 'sticky', top: 16 }}
            >
              <Card size="small" styles={{ body: { padding: 8 } }}>
                {FORM_SECTIONS.map((s) => {
                  const count = counts.get(s.id) ?? 0;
                  const active = s.id === activeId;
                  return (
                    <a
                      key={s.id}
                      href={`#${s.id}`}
                      aria-current={active ? 'location' : undefined}
                      onClick={(e) => {
                        e.preventDefault();
                        goTo(s.id);
                      }}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        padding: '8px 12px',
                        borderRadius: 6,
                        fontWeight: active ? 600 : undefined,
                        // Ошибки важнее: раздел с ошибками остаётся красным и когда он текущий,
                        // текущий раздел отмечен полосой слева и жирным шрифтом.
                        color: count ? '#a8071a' : active ? token.colorPrimary : '#1f1f1f',
                        background: count ? '#fff1f0' : active ? token.colorPrimaryBg : undefined,
                        boxShadow: active
                          ? `inset 3px 0 0 ${count ? '#a8071a' : token.colorPrimary}`
                          : undefined,
                        transition: 'background-color 0.2s, color 0.2s, box-shadow 0.2s',
                      }}
                    >
                      {s.title}
                      {count > 0 && <Badge count={count} aria-label={`ошибок: ${count}`} />}
                    </a>
                  );
                })}
              </Card>
            </nav>

            <div
              style={{
                flex: '999 1 560px',
                minWidth: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: 16,
              }}
            >
              <PersonalSection {...sectionProps} />
              <DocumentSection {...sectionProps} />
              <ContactsSection {...sectionProps} />
              <EmploymentSection {...sectionProps} />
              <EducationSection {...sectionProps} />
              <LanguagesSection {...sectionProps} />
              <MilitarySection {...sectionProps} />
              <EmergencySection {...sectionProps} />
              <BankSection {...sectionProps} />
              <OtherSection />
            </div>
          </div>

          <div
            style={{
              position: 'sticky',
              bottom: 0,
              marginTop: 24,
              background: '#fff',
              borderTop: '1px solid #f0f0f0',
              padding: '12px 16px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
              zIndex: 10,
            }}
          >
            <Typography.Text type="secondary">
              {formState.isDirty ? 'Есть несохранённые изменения' : 'Изменений нет'}
            </Typography.Text>
            <div style={{ display: 'flex', gap: 8 }}>
              <Button onClick={props.onCancel}>Отмена</Button>
              <Button type="primary" htmlType="submit" loading={formState.isSubmitting}>
                {props.submitLabel}
              </Button>
            </div>
          </div>
        </form>
      </Form>
    </FormProvider>
  );
}
