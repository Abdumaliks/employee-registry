/**
 * Разделы формы анкеты. Условные поля следуют тем же правилам, что проверяет
 * сервер: дата окончания — только у срочного договора (L14), увольнение — только
 * при соответствующем статусе (L19), звание — только состоящим на учёте (L25) и т. д.
 * Признаки берутся из справочников, а не из названий.
 */
import { Button, Card, Divider, Select, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { useFieldArray, useWatch } from 'react-hook-form';
import dayjs from 'dayjs';
import {
  analyzePinfl,
  formatMoneyRu,
  LABOR_LAW,
  type DictionarySet,
  type EmployeeListItem,
  type EmployeeSearchResult,
  type EmployeeView,
} from '@employee-registry/shared';
import { api } from '../../../shared/api/http.ts';
import {
  dictionaryOptions,
  fieldId,
  NOT_SELECTED,
  useEmployeeForm,
  type EmployeePath,
} from './field-utils.ts';
import {
  CheckboxField,
  DateField,
  FieldGrid,
  MoneyField,
  NumberField,
  PhoneField,
  SelectField,
  TextAreaField,
  TextField,
} from './fields.tsx';
import type { UniqueCheck } from './use-unique-check.ts';

export interface SectionProps {
  dict: DictionarySet;
  unique: UniqueCheck;
  employeeId: string | null;
}

const future = (d: dayjs.Dayjs) => d.isAfter(dayjs(), 'day');

export function Section({
  id,
  title,
  children,
  extra,
}: {
  id: string;
  title: string;
  children: ReactNode;
  extra?: ReactNode;
}) {
  return (
    <Card
      id={id}
      title={<h2 style={{ margin: 0, fontSize: 16 }}>{title}</h2>}
      extra={extra}
      style={{ scrollMarginTop: 80 }}
    >
      {children}
    </Card>
  );
}

/** Значение справочника по id из наблюдаемого поля. */
function find<K extends keyof DictionarySet>(
  dict: DictionarySet,
  name: K,
  id: unknown,
): DictionarySet[K][number] | undefined {
  return dict[name].find((item) => item.id === id);
}

// ---------- А. Личные данные ----------

export function PersonalSection({ dict }: SectionProps) {
  const { setValue } = useEmployeeForm();
  const noMiddleName = useWatch<{ noMiddleName: boolean }>({ name: 'noMiddleName' });
  useEffect(() => {
    if (noMiddleName) setValue('middleName', null, { shouldDirty: true });
  }, [noMiddleName, setValue]);

  return (
    <Section id="section-personal" title="А. Личные данные">
      <FieldGrid>
        <TextField name="lastName" label="Фамилия" required maxLength={50} />
        <TextField name="firstName" label="Имя" required maxLength={50} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <TextField
            name="middleName"
            label="Отчество"
            required={!noMiddleName}
            disabled={noMiddleName}
            maxLength={50}
          />
          <CheckboxField name="noMiddleName" label="Нет отчества" />
        </div>
        <DateField
          name="birthDate"
          label="Дата рождения"
          required
          disabledDate={future}
          help="Подставляется из ПИНФЛ"
        />
        <SelectField
          name="genderId"
          label="Пол"
          required
          options={dictionaryOptions(dict.genders)}
        />
        <SelectField
          name="citizenshipId"
          label="Гражданство"
          required
          options={dictionaryOptions(dict.countries)}
        />
        <SelectField
          name="birthCountryId"
          label="Страна рождения"
          required
          options={dictionaryOptions(dict.countries)}
        />
        <TextField name="birthPlace" label="Место рождения" required maxLength={150} />
        <SelectField
          name="maritalStatusId"
          label="Семейное положение"
          required
          options={dictionaryOptions(dict.maritalStatuses)}
        />
        <NumberField name="childrenCount" label="Количество детей" required min={0} max={20} />
      </FieldGrid>
    </Section>
  );
}

// ---------- Б. Документ ----------

export function DocumentSection({ dict, unique }: SectionProps) {
  const { setValue, getValues } = useEmployeeForm();
  const pinfl = useWatch<{ pinfl: string }>({ name: 'pinfl' });
  const typeId = useWatch<{ document: { typeId?: number } }>({ name: 'document.typeId' });
  const docType = find(dict, 'documentTypes', typeId);

  // ПИНФЛ содержит дату рождения и пол: подставляем их, если они ещё не заполнены.
  useEffect(() => {
    const digits = (pinfl ?? '').replace(/\D/g, '');
    if (digits.length !== 14) return;
    const result = analyzePinfl(digits);
    if (!result.ok) return;
    if (!getValues('birthDate'))
      setValue('birthDate', result.info.birthDate, { shouldDirty: true });
    if (getValues('genderId') === undefined) {
      const gender = dict.genders.find((g) => g.code === result.info.gender);
      if (gender) setValue('genderId', gender.id, { shouldDirty: true });
    }
  }, [pinfl, dict.genders, getValues, setValue]);

  return (
    <Section id="section-document" title="Б. Документ, удостоверяющий личность">
      <FieldGrid>
        <TextField
          name="pinfl"
          label="ПИНФЛ"
          required
          maxLength={17}
          inputMode="numeric"
          onBlur={() => unique.check('pinfl')}
          help={unique.hint('pinfl') ?? '14 цифр. Дата рождения и пол подставятся автоматически'}
        />
        <TextField
          name="inn"
          label="ИНН"
          maxLength={11}
          inputMode="numeric"
          onBlur={() => unique.check('inn')}
          help={unique.hint('inn') ?? '9 цифр'}
        />
        <SelectField
          name="document.typeId"
          label="Тип документа"
          required
          options={dictionaryOptions(dict.documentTypes, typeId)}
        />
        <TextField
          name="document.series"
          label="Серия"
          maxLength={10}
          required={docType?.seriesPattern.includes('{2}')}
          help={docType?.seriesHint}
        />
        <TextField
          name="document.number"
          label="Номер"
          required
          maxLength={20}
          onBlur={() => unique.check('document')}
          help={unique.hint('document') ?? docType?.numberHint}
        />
        <DateField name="document.issueDate" label="Дата выдачи" required disabledDate={future} />
        <DateField name="document.expiryDate" label="Срок действия" required />
        <TextField name="document.issuedBy" label="Кем выдан" required maxLength={200} wide />
      </FieldGrid>
    </Section>
  );
}

// ---------- В. Контакты и адреса ----------

function AddressFields({
  prefix,
  dict,
}: {
  prefix: 'registrationAddress' | 'actualAddress';
  dict: DictionarySet;
}) {
  const { setValue, getValues } = useEmployeeForm();
  const regionId = useWatch<Record<string, number | undefined>>({ name: `${prefix}.regionId` });
  // При смене региона район из другого региона сбрасывается (правило L09).
  useEffect(() => {
    const districtId = getValues(`${prefix}.districtId`);
    const district = find(dict, 'districts', districtId);
    if (district && district.regionId !== regionId) setValue(`${prefix}.districtId`, NOT_SELECTED);
  }, [regionId, prefix, dict, getValues, setValue]);

  const districts = dict.districts.filter((d) => d.regionId === regionId);
  return (
    <FieldGrid>
      <SelectField
        name={`${prefix}.regionId`}
        label="Регион"
        required
        options={dictionaryOptions(dict.regions)}
      />
      <SelectField
        name={`${prefix}.districtId`}
        label="Район / город"
        required
        options={dictionaryOptions(districts)}
        disabled={regionId === undefined}
        help={regionId === undefined ? 'Сначала выберите регион' : undefined}
      />
      <TextField name={`${prefix}.street`} label="Улица, махалля" required maxLength={200} />
      <TextField name={`${prefix}.house`} label="Дом" required maxLength={20} />
      <TextField name={`${prefix}.apartment`} label="Квартира" maxLength={20} />
      <TextField
        name={`${prefix}.postalCode`}
        label="Почтовый индекс"
        maxLength={6}
        inputMode="numeric"
      />
    </FieldGrid>
  );
}

export function ContactsSection({ dict, unique }: SectionProps) {
  const { setValue, getValues } = useEmployeeForm();
  const same = useWatch<{ actualSameAsRegistration: boolean }>({
    name: 'actualSameAsRegistration',
  });
  // Переключатель «совпадает» очищает фактический адрес или открывает пустой.
  // Уже заполненный адрес (при изменении анкеты) не затирается.
  useEffect(() => {
    if (same) {
      if (getValues('actualAddress') !== null)
        setValue('actualAddress', null, { shouldDirty: true });
    } else if (!getValues('actualAddress')) {
      setValue(
        'actualAddress',
        {
          regionId: NOT_SELECTED,
          districtId: NOT_SELECTED,
          street: '',
          house: '',
          apartment: '',
          postalCode: '',
        },
        { shouldDirty: true },
      );
    }
  }, [same, getValues, setValue]);

  return (
    <Section id="section-contacts" title="В. Контакты и адреса">
      <FieldGrid>
        <PhoneField
          name="mobilePhone"
          label="Мобильный телефон"
          required
          onBlur={() => unique.check('mobilePhone')}
          help={unique.hint('mobilePhone')}
        />
        <PhoneField name="extraPhone" label="Дополнительный телефон" />
        <TextField
          name="personalEmail"
          label="Личный e-mail"
          inputMode="email"
          maxLength={254}
          onBlur={() => unique.check('personalEmail')}
          help={unique.hint('personalEmail')}
        />
        <TextField
          name="workEmail"
          label="Рабочий e-mail"
          inputMode="email"
          maxLength={254}
          onBlur={() => unique.check('workEmail')}
          help={unique.hint('workEmail')}
        />
      </FieldGrid>
      <Divider titlePlacement="start" plain>
        Адрес постоянной регистрации
      </Divider>
      <AddressFields prefix="registrationAddress" dict={dict} />
      <div style={{ margin: '16px 0' }}>
        <CheckboxField
          name="actualSameAsRegistration"
          label="Фактический адрес совпадает с адресом регистрации"
        />
      </div>
      {!same && (
        <>
          <Divider titlePlacement="start" plain>
            Фактический адрес проживания
          </Divider>
          <AddressFields prefix="actualAddress" dict={dict} />
        </>
      )}
    </Section>
  );
}

// ---------- Г. Трудоустройство ----------

function personLabel(
  i: Pick<EmployeeListItem, 'lastName' | 'firstName' | 'middleName' | 'personnelNumber'>,
): string {
  return `${i.lastName} ${i.firstName}${i.middleName ? ` ${i.middleName}` : ''} · ${i.personnelNumber}`;
}

/** Выбор руководителя: поиск работающих сотрудников по мере ввода, а не загрузка всего списка. */
function ManagerField({ employeeId }: { employeeId: string | null }) {
  const { setValue, getValues, formState } = useEmployeeForm();
  const [search, setSearch] = useState('');
  const current = useWatch<{ managerId: string | null }>({ name: 'managerId' });

  const results = useQuery({
    queryKey: ['manager-search', search],
    queryFn: ({ signal }) =>
      api.get<EmployeeSearchResult>('/employees', {
        query: { q: search, isDismissed: false, limit: 20 },
        signal,
      }),
    enabled: search.trim().length >= 2,
    staleTime: 30_000,
  });
  const selected = useQuery({
    queryKey: ['employee', current],
    queryFn: ({ signal }) => api.get<EmployeeView>(`/employees/${current}`, { signal }),
    enabled:
      typeof current === 'string' && !(results.data?.items ?? []).some((i) => i.id === current),
    staleTime: 60_000,
  });

  const options = (results.data?.items ?? [])
    .filter((i) => i.id !== employeeId)
    .map((i) => ({ value: i.id, label: personLabel(i) }));
  if (current && selected.data && !options.some((o) => o.value === current)) {
    options.unshift({
      value: current,
      label: personLabel({ ...selected.data.data, personnelNumber: selected.data.personnelNumber }),
    });
  }
  const error = formState.errors.managerId?.message;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <label htmlFor={fieldId('managerId')}>Руководитель</label>
      <Select<string>
        id={fieldId('managerId')}
        showSearch={{ filterOption: false, onSearch: setSearch }}
        value={current ?? undefined}
        options={options}
        onChange={(v) =>
          setValue('managerId', v ?? null, {
            shouldDirty: true,
            shouldValidate: getValues('managerId') !== v,
          })
        }
        allowClear
        placeholder="Начните вводить ФИО или табельный номер"
        loading={results.isFetching}
        notFoundContent={search.length < 2 ? 'Введите хотя бы 2 символа' : 'Никого не найдено'}
        status={error ? 'error' : undefined}
        aria-invalid={Boolean(error)}
      />
      {error && <Typography.Text type="danger">{error}</Typography.Text>}
    </div>
  );
}

export function EmploymentSection({ dict, unique, employeeId }: SectionProps) {
  const { setValue } = useEmployeeForm();
  const [contractTypeId, statusId, positionId, employmentTypeId, hireDate] = useWatch<
    Record<string, unknown>,
    ['contractTypeId', 'statusId', 'positionId', 'employmentTypeId', 'hireDate']
  >({ name: ['contractTypeId', 'statusId', 'positionId', 'employmentTypeId', 'hireDate'] });

  const contractType = find(dict, 'contractTypes', contractTypeId);
  const status = find(dict, 'employeeStatuses', statusId);
  const position = find(dict, 'positions', positionId);
  const employmentType = find(dict, 'employmentTypes', employmentTypeId);

  useEffect(() => {
    if (contractType && !contractType.isFixedTerm)
      setValue('contractEndDate', null, { shouldDirty: true });
  }, [contractType, setValue]);
  useEffect(() => {
    if (status && !status.isDismissed) {
      setValue('dismissalDate', null, { shouldDirty: true });
      setValue('dismissalReasonId', null, { shouldDirty: true });
    }
  }, [status, setValue]);

  const maxProbation = position?.isExecutive
    ? LABOR_LAW.maxProbationMonthsExecutive
    : LABOR_LAW.maxProbationMonths;
  const rates = dict.workRates.filter((r) => !employmentType || r.value <= employmentType.maxRate);

  return (
    <Section id="section-employment" title="Г. Трудоустройство">
      <FieldGrid>
        <SelectField
          name="departmentId"
          label="Подразделение"
          required
          options={dictionaryOptions(dict.departments)}
        />
        <SelectField
          name="positionId"
          label="Должность"
          required
          options={dictionaryOptions(dict.positions)}
        />
        <SelectField
          name="employmentTypeId"
          label="Вид занятости"
          required
          options={dictionaryOptions(dict.employmentTypes)}
        />
        <SelectField
          name="contractTypeId"
          label="Тип договора"
          required
          options={dictionaryOptions(dict.contractTypes)}
        />
        <TextField
          name="contractNumber"
          label="Номер трудового договора"
          required
          maxLength={30}
          onBlur={() => unique.check('contractNumber')}
          help={unique.hint('contractNumber')}
        />
        <DateField name="contractDate" label="Дата договора" required />
        <DateField name="hireDate" label="Дата приёма" required />
        {contractType?.isFixedTerm && (
          <DateField
            name="contractEndDate"
            label="Дата окончания договора"
            required
            help={`Не более ${LABOR_LAW.maxFixedTermYears} лет с даты приёма (ст. 110 ТК)`}
            disabledDate={
              typeof hireDate === 'string' && hireDate
                ? (d) =>
                    !d.isAfter(dayjs(hireDate)) ||
                    d.isAfter(dayjs(hireDate).add(LABOR_LAW.maxFixedTermYears, 'year'))
                : undefined
            }
          />
        )}
        <NumberField
          name="probationMonths"
          label="Испытательный срок, мес."
          required
          min={0}
          max={maxProbation}
          help={`До ${maxProbation} мес.${position?.isExecutive ? ' для руководителя' : ''} (ст. 130 ТК)`}
        />
        <MoneyField
          name="salary"
          label="Оклад"
          required
          help={
            position
              ? `Вилка должности: ${formatMoneyRu(position.salaryMin)} – ${formatMoneyRu(position.salaryMax)} сум`
              : undefined
          }
        />
        <SelectField
          name="workRateId"
          label="Ставка"
          required
          options={dictionaryOptions(rates)}
          help={
            employmentType && employmentType.maxRate < 1
              ? `Для этого вида занятости — не более ${String(employmentType.maxRate).replace('.', ',')}`
              : undefined
          }
        />
        <SelectField
          name="workScheduleId"
          label="График работы"
          required
          options={dictionaryOptions(dict.workSchedules)}
        />
        <SelectField
          name="statusId"
          label="Статус"
          required
          options={dictionaryOptions(dict.employeeStatuses)}
        />
        {status?.isDismissed && (
          <>
            <DateField
              name="dismissalDate"
              label="Дата увольнения"
              required
              disabledDate={future}
            />
            <SelectField
              name="dismissalReasonId"
              label="Основание увольнения"
              required
              options={dictionaryOptions(dict.dismissalReasons)}
            />
          </>
        )}
      </FieldGrid>
      <div style={{ marginTop: 16, maxWidth: 520 }}>
        <ManagerField employeeId={employeeId} />
      </div>
    </Section>
  );
}

// ---------- Д. Образование ----------

export function EducationSection({ dict }: SectionProps) {
  const { control } = useEmployeeForm();
  const { fields, append, remove } = useFieldArray({ control, name: 'education' });
  return (
    <Section
      id="section-education"
      title="Д. Образование"
      extra={
        <Button
          onClick={() =>
            append({
              levelId: NOT_SELECTED,
              institution: '',
              specialty: '',
              graduationYear: NOT_SELECTED,
              diplomaNumber: '',
            })
          }
          disabled={fields.length >= 10}
        >
          + Добавить
        </Button>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {fields.map((f, i) => (
          <div key={f.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {i > 0 && <Divider style={{ margin: '4px 0' }} />}
            <FieldGrid>
              <SelectField
                name={`education.${i}.levelId`}
                label="Уровень образования"
                required
                options={dictionaryOptions(dict.educationLevels)}
              />
              <TextField
                name={`education.${i}.institution`}
                label="Учебное заведение"
                required
                maxLength={200}
              />
              <TextField name={`education.${i}.specialty`} label="Специальность" maxLength={200} />
              <NumberField
                name={`education.${i}.graduationYear`}
                label="Год окончания"
                required
                min={1900}
                max={2100}
              />
              <TextField
                name={`education.${i}.diplomaNumber`}
                label="Номер диплома"
                maxLength={30}
              />
            </FieldGrid>
            {fields.length > 1 && (
              <Button
                type="link"
                danger
                onClick={() => remove(i)}
                style={{ alignSelf: 'flex-start', paddingInline: 0 }}
              >
                Удалить запись об образовании
              </Button>
            )}
          </div>
        ))}
      </div>
    </Section>
  );
}

// ---------- Е. Языки ----------

export function LanguagesSection({ dict }: SectionProps) {
  const { control } = useEmployeeForm();
  const { fields, append, remove } = useFieldArray({ control, name: 'languages' });
  return (
    <Section
      id="section-languages"
      title="Е. Языки"
      extra={
        <Button
          onClick={() => append({ languageId: NOT_SELECTED, levelId: NOT_SELECTED })}
          disabled={fields.length >= 15}
        >
          + Добавить
        </Button>
      }
    >
      {fields.length === 0 && <Typography.Text type="secondary">Языки не указаны</Typography.Text>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {fields.map((f, i) => (
          <div
            key={f.id}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
              gap: 16,
              alignItems: 'end',
            }}
          >
            <SelectField
              name={`languages.${i}.languageId`}
              label="Язык"
              required
              options={dictionaryOptions(dict.languages)}
            />
            <SelectField
              name={`languages.${i}.levelId`}
              label="Уровень владения"
              required
              options={dictionaryOptions(dict.languageLevels)}
            />
            <Button
              type="link"
              danger
              onClick={() => remove(i)}
              style={{ justifySelf: 'start', paddingInline: 0 }}
            >
              Удалить
            </Button>
          </div>
        ))}
      </div>
    </Section>
  );
}

// ---------- Ж. Воинский учёт ----------

export function MilitarySection({ dict }: SectionProps) {
  const { setValue } = useEmployeeForm();
  const [statusId, genderId, citizenshipId] = useWatch<
    Record<string, unknown>,
    ['military.statusId', 'genderId', 'citizenshipId']
  >({ name: ['military.statusId', 'genderId', 'citizenshipId'] });
  const status = find(dict, 'militaryStatuses', statusId);
  const required =
    find(dict, 'genders', genderId)?.code === 'M' &&
    find(dict, 'countries', citizenshipId)?.code === 'UZ';

  useEffect(() => {
    if (!status?.isRegistered) {
      setValue('military.rankId', null, { shouldDirty: true });
      setValue('military.ticketNumber', null, { shouldDirty: true });
    }
  }, [status, setValue]);

  return (
    <Section id="section-military" title="Ж. Воинский учёт">
      <FieldGrid>
        <SelectField
          name="military.statusId"
          label="Отношение к воинской обязанности"
          required={required}
          options={dictionaryOptions(dict.militaryStatuses)}
          help={required ? 'Обязательно для мужчин — граждан Узбекистана' : undefined}
        />
        {status?.isRegistered && (
          <>
            <SelectField
              name="military.rankId"
              label="Воинское звание"
              options={dictionaryOptions(dict.militaryRanks)}
            />
            <TextField name="military.ticketNumber" label="Номер военного билета" maxLength={20} />
          </>
        )}
      </FieldGrid>
    </Section>
  );
}

// ---------- З. Контактные лица ----------

export function EmergencySection({ dict }: SectionProps) {
  const { control } = useEmployeeForm();
  const { fields, append, remove } = useFieldArray({ control, name: 'emergencyContacts' });
  return (
    <Section
      id="section-emergency"
      title="З. Контактные лица на экстренный случай"
      extra={
        <Button
          onClick={() => append({ fullName: '', relationTypeId: NOT_SELECTED, phone: '' })}
          disabled={fields.length >= 5}
        >
          + Добавить
        </Button>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {fields.map((f, i) => (
          <div
            key={f.id}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
              gap: 16,
              alignItems: 'end',
            }}
          >
            <TextField
              name={`emergencyContacts.${i}.fullName` as EmployeePath}
              label="ФИО"
              required
              maxLength={150}
            />
            <SelectField
              name={`emergencyContacts.${i}.relationTypeId`}
              label="Степень родства"
              required
              options={dictionaryOptions(dict.relationTypes)}
            />
            <PhoneField name={`emergencyContacts.${i}.phone`} label="Телефон" required />
            {fields.length > 1 && (
              <Button
                type="link"
                danger
                onClick={() => remove(i)}
                style={{ justifySelf: 'start', paddingInline: 0 }}
              >
                Удалить
              </Button>
            )}
          </div>
        ))}
      </div>
    </Section>
  );
}

// ---------- И. Банк, К. Прочее ----------

export function BankSection({ dict }: SectionProps) {
  const bankId = useWatch<{ bank: { bankId: number | null } }>({ name: 'bank.bankId' });
  return (
    <Section id="section-bank" title="И. Банковские реквизиты">
      <FieldGrid>
        <SelectField
          name="bank.bankId"
          label="Банк"
          options={dictionaryOptions(dict.banks, bankId).map((o) => ({
            ...o,
            label: `${o.label} · МФО ${dict.banks.find((b) => b.id === o.value)?.code ?? ''}`,
          }))}
        />
        <TextField
          name="bank.accountNumber"
          label="Расчётный счёт"
          required={bankId !== null && bankId !== undefined}
          maxLength={24}
          inputMode="numeric"
          help="20 цифр, счёт в сумах (цифры 6–8 — 000)"
        />
      </FieldGrid>
    </Section>
  );
}

export function OtherSection() {
  return (
    <Section id="section-other" title="К. Прочее">
      <TextAreaField name="note" label="Примечание" maxLength={1000} />
    </Section>
  );
}
