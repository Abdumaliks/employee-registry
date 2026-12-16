import { DatePicker, Input, Segmented, Select, Space } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import type { DictionaryItem, DictionarySet, FilterDefinition } from '@employee-registry/shared';
import { EmployeePicker } from '../EmployeePicker.tsx';
import { isDictionaryName, paramNames, type FilterValues } from './filter-params.ts';

/** Изменения параметров строки поиска: `null` — убрать параметр. */
export type FilterChanges = Record<string, string | null>;

interface Props {
  filter: FilterDefinition;
  values: FilterValues;
  dict: DictionarySet | undefined;
  onChange: (changes: FilterChanges) => void;
}

const TEXT_DELAY_MS = 400;

/**
 * Поле с задержкой: в адрес (и в запрос) уходит, когда человек перестал печатать, по Enter или при
 * закрытии окна. Текст короче 2 символов для «содержит» сервер отклонит — его не отправляем и прямо
 * под полем говорим, что фильтр не применён (иначе пилюля и список молча оставались со старым значением).
 */
function DelayedInput({
  value,
  onCommit,
  minLength = 0,
  ...rest
}: {
  value: string;
  onCommit: (value: string) => void;
  minLength?: number;
  placeholder?: string;
  inputMode?: 'decimal' | 'text';
  'aria-label'?: string;
  sanitize?: (raw: string) => string;
  autoFocus?: boolean;
}) {
  const { sanitize, ...inputProps } = rest;
  const [draft, setDraft] = useState(value);
  // Значение сменилось снаружи («Сбросить», «назад» в браузере) — поле следует за ним.
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setDraft(value);
  }
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flush = () => {
    clearTimeout(timer.current);
    const next = pending.current;
    pending.current = null;
    if (next === null) return;
    const trimmed = next.trim();
    if (trimmed === '' || trimmed.length >= minLength) onCommit(trimmed);
  };
  // Последняя версия `flush` — для ухода поля: окно закрыли посреди ввода, недописанное не теряется.
  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  });
  useEffect(() => () => flushRef.current(), []);

  const trimmedDraft = draft.trim();
  const tooShort = trimmedDraft.length > 0 && trimmedDraft.length < minLength;

  return (
    <>
      <Input
        {...inputProps}
        value={draft}
        status={tooShort ? 'warning' : undefined}
        allowClear
        onChange={(e) => {
          const next = sanitize ? sanitize(e.target.value) : e.target.value;
          setDraft(next);
          pending.current = next;
          clearTimeout(timer.current);
          timer.current = setTimeout(() => flushRef.current(), TEXT_DELAY_MS);
        }}
        onPressEnter={flush}
        onBlur={flush}
      />
      {tooShort && (
        <span className="er-filter-hint" role="status">
          Не меньше {minLength} символов — фильтр не применён
        </span>
      )}
    </>
  );
}

const digitsOnly = (raw: string) => raw.replace(/[^\d.]/g, '');

/** Элемент одного фильтра анкеты — в окне пилюли «+ Фильтр». Применяется сразу. */
export function FilterControl({ filter: f, values, dict, onChange }: Props) {
  switch (f.kind) {
    case 'text':
    case 'exact':
      if (f.name === 'managerId') {
        return (
          <EmployeePicker
            id={`filter-${f.name}`}
            value={values[f.name] ?? null}
            onChange={(v) => onChange({ [f.name]: v })}
          />
        );
      }
      return (
        <DelayedInput
          autoFocus
          value={values[f.name] ?? ''}
          minLength={f.kind === 'text' ? 2 : 0}
          placeholder={f.kind === 'text' ? 'Содержит… (от 2 символов)' : 'Точное значение'}
          // Условие из воронки (<имя>Op: «начинается с»…) держится, пока значение не изменили:
          // в окне пилюли поле — простое «содержит», и старое условие исказило бы новый поиск.
          onCommit={(v) =>
            onChange(
              v === (values[f.name] ?? '')
                ? { [f.name]: v || null }
                : { [f.name]: v || null, [`${f.name}Op`]: null },
            )
          }
        />
      );
    case 'ref': {
      const items: readonly DictionaryItem[] =
        dict && isDictionaryName(f.dictionary) ? dict[f.dictionary] : [];
      const value = (values[f.name] ?? '').split(',').filter(Boolean).map(Number);
      return (
        <Select<number[]>
          mode="multiple"
          autoFocus
          value={value}
          onChange={(v) => onChange({ [f.name]: v.length ? v.join(',') : null })}
          options={items.map((i) => ({ value: i.id, label: i.name }))}
          showSearch={{ optionFilterProp: 'label' }}
          placeholder="Любое значение"
          maxTagCount="responsive"
          allowClear
          style={{ width: '100%' }}
        />
      );
    }
    case 'dateRange': {
      const [fromKey = '', toKey = ''] = paramNames(f);
      const from = values[fromKey];
      const to = values[toKey];
      return (
        <DatePicker.RangePicker
          value={[from ? dayjs(from) : null, to ? dayjs(to) : null]}
          onChange={(range) =>
            onChange({
              [fromKey]: range?.[0]?.format('YYYY-MM-DD') ?? null,
              [toKey]: range?.[1]?.format('YYYY-MM-DD') ?? null,
            })
          }
          format="DD.MM.YYYY"
          placeholder={['с', 'по']}
          allowEmpty={[true, true]}
          style={{ width: '100%' }}
        />
      );
    }
    case 'numberRange': {
      const [minKey = '', maxKey = ''] = paramNames(f);
      return (
        <Space.Compact style={{ width: '100%' }}>
          <DelayedInput
            autoFocus
            aria-label={`${f.label}: от`}
            placeholder="от"
            inputMode="decimal"
            sanitize={digitsOnly}
            value={values[minKey] ?? ''}
            onCommit={(v) => onChange({ [minKey]: v || null })}
          />
          <DelayedInput
            aria-label={`${f.label}: до`}
            placeholder="до"
            inputMode="decimal"
            sanitize={digitsOnly}
            value={values[maxKey] ?? ''}
            onCommit={(v) => onChange({ [maxKey]: v || null })}
          />
        </Space.Compact>
      );
    }
    case 'boolean':
      return (
        <Segmented<string>
          block
          value={values[f.name] ?? ''}
          onChange={(v) => onChange({ [f.name]: v || null })}
          options={[
            { value: '', label: 'Не важно' },
            { value: 'true', label: 'Да' },
            { value: 'false', label: 'Нет' },
          ]}
        />
      );
    default:
      return null;
  }
}
