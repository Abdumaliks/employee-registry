/**
 * Поля формы анкеты: компоненты Ant Design, связанные с React Hook Form.
 *
 * Каждое поле получает id «field-<путь>» — по нему сводка ошибок переходит
 * к полю, — подпись, отметку обязательности, ошибку под полем и aria-invalid.
 * Значения хранятся в том виде, который ждёт общая Zod-схема: даты строкой
 * 'ГГГГ-ММ-ДД', суммы и телефоны строкой, ссылки на справочники числом.
 */
import { Checkbox, DatePicker, Form, Input, InputNumber, Select } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import type { ReactNode } from 'react';
import { useController } from 'react-hook-form';
import type { EmployeeFormValues } from '@employee-registry/shared';
import { fieldId, formatPhoneInput, type EmployeePath, type Option } from './field-utils.ts';

interface ShellProps {
  id: string;
  label: string;
  required?: boolean;
  help?: ReactNode;
  error?: string;
  warning?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}

/** Подпись, подсказка и ошибка поля. */
function Shell({ id, label, required, help, error, warning, children, wide }: ShellProps) {
  return (
    <Form.Item
      label={label}
      htmlFor={id}
      required={required}
      validateStatus={error ? 'error' : warning ? 'warning' : ''}
      help={
        error ? (
          <>
            {error}
            {help && <div style={{ color: '#595959' }}>{help}</div>}
          </>
        ) : (
          (warning ?? help)
        )
      }
      style={{ marginBottom: 0, gridColumn: wide ? '1 / -1' : undefined }}
    >
      {children}
    </Form.Item>
  );
}

interface BaseProps {
  name: EmployeePath;
  label: string;
  required?: boolean;
  help?: ReactNode;
  warning?: ReactNode;
  disabled?: boolean;
  wide?: boolean;
}

export function TextField({
  placeholder,
  maxLength,
  onBlur,
  inputMode,
  ...props
}: BaseProps & {
  placeholder?: string;
  maxLength?: number;
  onBlur?: () => void;
  inputMode?: 'numeric' | 'tel' | 'email' | 'text';
}) {
  const { field, fieldState } = useController<EmployeeFormValues>({ name: props.name });
  const id = fieldId(props.name);
  const value = typeof field.value === 'string' ? field.value : '';
  return (
    <Shell id={id} {...props} error={fieldState.error?.message}>
      <Input
        id={id}
        ref={field.ref}
        value={value}
        onChange={(e) => field.onChange(e.target.value)}
        onBlur={() => {
          field.onBlur();
          onBlur?.();
        }}
        placeholder={placeholder}
        maxLength={maxLength}
        disabled={props.disabled}
        inputMode={inputMode}
        aria-invalid={fieldState.invalid}
        allowClear={!props.required}
      />
    </Shell>
  );
}

export function TextAreaField(props: BaseProps & { maxLength: number }) {
  const { field, fieldState } = useController<EmployeeFormValues>({ name: props.name });
  const id = fieldId(props.name);
  return (
    <Shell id={id} {...props} error={fieldState.error?.message}>
      <Input.TextArea
        id={id}
        ref={field.ref}
        value={typeof field.value === 'string' ? field.value : ''}
        onChange={(e) => field.onChange(e.target.value)}
        onBlur={field.onBlur}
        maxLength={props.maxLength}
        showCount
        autoSize={{ minRows: 3, maxRows: 8 }}
        aria-invalid={fieldState.invalid}
      />
    </Shell>
  );
}

/** Дата: показывается ДД.ММ.ГГГГ, хранится 'ГГГГ-ММ-ДД' — без часового пояса. */
export function DateField({
  disabledDate,
  ...props
}: BaseProps & { disabledDate?: (d: Dayjs) => boolean }) {
  const { field, fieldState } = useController<EmployeeFormValues>({ name: props.name });
  const id = fieldId(props.name);
  const value =
    typeof field.value === 'string' && field.value ? dayjs(field.value, 'YYYY-MM-DD', true) : null;
  return (
    <Shell id={id} {...props} error={fieldState.error?.message}>
      <DatePicker
        id={id}
        ref={field.ref}
        value={value?.isValid() ? value : null}
        onChange={(d) => field.onChange(d ? d.format('YYYY-MM-DD') : props.required ? '' : null)}
        onBlur={field.onBlur}
        format="DD.MM.YYYY"
        placeholder="ДД.ММ.ГГГГ"
        disabled={props.disabled}
        disabledDate={disabledDate}
        style={{ width: '100%' }}
        aria-invalid={fieldState.invalid}
      />
    </Shell>
  );
}

export function SelectField({
  options,
  loading,
  ...props
}: BaseProps & { options: Option[]; loading?: boolean }) {
  const { field, fieldState } = useController<EmployeeFormValues>({ name: props.name });
  const id = fieldId(props.name);
  const value = typeof field.value === 'number' ? field.value : undefined;
  return (
    <Shell id={id} {...props} error={fieldState.error?.message}>
      <Select<number>
        id={id}
        ref={field.ref}
        value={value}
        onChange={(v) => field.onChange(v ?? (props.required ? undefined : null))}
        onBlur={field.onBlur}
        options={options}
        showSearch={{ optionFilterProp: 'label' }}
        allowClear={!props.required}
        placeholder="Выберите"
        disabled={props.disabled}
        loading={loading}
        notFoundContent="Ничего не найдено"
        aria-invalid={fieldState.invalid}
        style={{ width: '100%' }}
      />
    </Shell>
  );
}

export function NumberField({ min, max, ...props }: BaseProps & { min: number; max: number }) {
  const { field, fieldState } = useController<EmployeeFormValues>({ name: props.name });
  const id = fieldId(props.name);
  return (
    <Shell id={id} {...props} error={fieldState.error?.message}>
      <InputNumber<number>
        id={id}
        ref={field.ref}
        value={typeof field.value === 'number' ? field.value : null}
        onChange={(v) => field.onChange(v ?? undefined)}
        onBlur={field.onBlur}
        min={min}
        max={max}
        precision={0}
        style={{ width: '100%' }}
        aria-invalid={fieldState.invalid}
      />
    </Shell>
  );
}

export function CheckboxField({
  name,
  label,
  disabled,
}: {
  name: EmployeePath;
  label: string;
  disabled?: boolean;
}) {
  const { field } = useController<EmployeeFormValues>({ name });
  return (
    <Checkbox
      id={fieldId(name)}
      ref={field.ref}
      checked={field.value === true}
      onChange={(e) => field.onChange(e.target.checked)}
      disabled={disabled}
    >
      {label}
    </Checkbox>
  );
}

export function PhoneField(props: BaseProps & { onBlur?: () => void }) {
  const { field, fieldState } = useController<EmployeeFormValues>({ name: props.name });
  const id = fieldId(props.name);
  const raw = typeof field.value === 'string' ? field.value : '';
  return (
    <Shell id={id} {...props} error={fieldState.error?.message}>
      <Input
        id={id}
        ref={field.ref}
        value={formatPhoneInput(raw)}
        onChange={(e) => field.onChange(formatPhoneInput(e.target.value))}
        onBlur={() => {
          field.onBlur();
          props.onBlur?.();
        }}
        placeholder="+998 __ ___-__-__"
        inputMode="tel"
        autoComplete="off"
        allowClear={!props.required}
        aria-invalid={fieldState.invalid}
      />
    </Shell>
  );
}

/** Сумма: при выходе из поля показывается с разделителями разрядов. */
export function MoneyField(props: BaseProps) {
  const { field, fieldState } = useController<EmployeeFormValues>({ name: props.name });
  const id = fieldId(props.name);
  const raw = typeof field.value === 'string' ? field.value : '';
  return (
    <Shell id={id} {...props} error={fieldState.error?.message}>
      <Input
        id={id}
        ref={field.ref}
        value={raw}
        onChange={(e) => field.onChange(e.target.value.replace(/[^\d\s,. ]/g, ''))}
        onBlur={() => {
          const n = raw.replace(/[\s ]/g, '').replace(',', '.');
          if (/^\d+(\.\d{1,2})?$/.test(n)) {
            const [int = '0', frac] = n.split('.');
            field.onChange(
              `${int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${frac ? `,${frac.padEnd(2, '0')}` : ''}`,
            );
          }
          field.onBlur();
        }}
        suffix="сум"
        inputMode="decimal"
        aria-invalid={fieldState.invalid}
      />
    </Shell>
  );
}

/** Сетка полей раздела: столько колонок, сколько помещается (на телефоне — одна). */
export function FieldGrid({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
        gap: '16px 20px',
      }}
    >
      {children}
    </div>
  );
}
