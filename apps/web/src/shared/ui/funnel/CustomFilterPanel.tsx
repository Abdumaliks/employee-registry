import { useState } from 'react';
import { Button, DatePicker, Input, InputNumber, Radio, Select } from 'antd';
import dayjs from 'dayjs';
import { TEXT_OP_LABELS, TEXT_OPS, type LocalDate, type TextOp } from '@employee-registry/shared';
import {
  DATE_OP_LABELS,
  DATE_OPS,
  NUMBER_OP_LABELS,
  NUMBER_OPS,
  type DateCondition,
  type DateOp,
  type NumberCondition,
  type NumberOp,
  type TextConditions,
} from './funnel-logic.ts';

const textOptions = TEXT_OPS.map((op) => ({ value: op, label: TEXT_OP_LABELS[op] }));

function Shell({
  children,
  error,
  note,
  onOk,
  onCancel,
}: {
  children: React.ReactNode;
  error: string | null;
  note?: string;
  onOk: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="xf-custom" data-testid="funnel-custom">
      <p className="xf-title" style={{ padding: 0 }}>
        Пользовательский автофильтр
      </p>
      <p className="xf-custom-lead">Показать только те строки, значения которых:</p>
      {children}
      {note && <p className="xf-custom-note">{note}</p>}
      {error && <p className="xf-error">{error}</p>}
      <div className="xf-buttons" style={{ paddingRight: 0 }}>
        <Button size="small" type="primary" onClick={onOk}>
          OK
        </Button>
        <Button size="small" onClick={onCancel}>
          Отмена
        </Button>
      </div>
    </div>
  );
}

export function TextFilterPanel({
  initial,
  twoConditions,
  wildcards,
  onApply,
  onCancel,
}: {
  initial: TextConditions;
  twoConditions: boolean;
  wildcards: boolean;
  onApply: (c: TextConditions) => void;
  onCancel: () => void;
}) {
  const [c, setC] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const second = c.second ?? { op: 'contains' as TextOp, value: '' };
  const ok = () => {
    if (!c.first.value.trim()) return setError('Введите значение для условия 1.');
    onApply({ ...c, second: c.second?.value.trim() ? c.second : null });
  };
  return (
    <Shell
      error={error}
      note={
        wildcards ? '«?» — любой один символ; «*» — любая последовательность символов.' : undefined
      }
      onOk={ok}
      onCancel={onCancel}
    >
      <div className="xf-custom-row">
        <Select
          size="small"
          aria-label="Условие 1"
          value={c.first.op}
          options={textOptions}
          onChange={(op) => setC({ ...c, first: { ...c.first, op } })}
        />
        <Input
          size="small"
          autoFocus
          aria-label="Значение условия 1"
          placeholder="значение"
          value={c.first.value}
          onChange={(e) => setC({ ...c, first: { ...c.first, value: e.target.value } })}
          onPressEnter={ok}
        />
      </div>
      {twoConditions && (
        <>
          <Radio.Group
            size="small"
            value={c.join}
            onChange={(e) => setC({ ...c, join: e.target.value === 'or' ? 'or' : 'and' })}
            options={[
              { value: 'and', label: 'И' },
              { value: 'or', label: 'ИЛИ' },
            ]}
          />
          <div className="xf-custom-row">
            <Select
              size="small"
              aria-label="Условие 2"
              value={second.op}
              options={textOptions}
              onChange={(op) => setC({ ...c, second: { ...second, op } })}
            />
            <Input
              size="small"
              aria-label="Значение условия 2"
              placeholder="значение"
              value={second.value}
              onChange={(e) => setC({ ...c, second: { ...second, value: e.target.value } })}
              onPressEnter={ok}
            />
          </div>
        </>
      )}
    </Shell>
  );
}

const toDayjs = (d: LocalDate | null) => (d ? dayjs(d) : null);
const fromDayjs = (d: dayjs.Dayjs | null): LocalDate | null => (d ? d.format('YYYY-MM-DD') : null);

export function DateFilterPanel({
  initial,
  onApply,
  onCancel,
}: {
  initial: { op: DateOp; a: LocalDate | null; b: LocalDate | null };
  onApply: (c: DateCondition) => void;
  onCancel: () => void;
}) {
  const [c, setC] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const ok = () => {
    if (!c.a) return setError('Введите дату в виде дд.мм.гггг.');
    if (c.op === 'between' && !c.b) return setError('Укажите вторую дату периода.');
    onApply({ op: c.op, a: c.a, b: c.op === 'between' ? c.b : null });
  };
  return (
    <Shell error={error} onOk={ok} onCancel={onCancel}>
      <div className="xf-custom-row">
        <Select
          size="small"
          aria-label="Условие"
          value={c.op}
          options={DATE_OPS.map((op) => ({
            value: op,
            label: DATE_OP_LABELS[op],
          }))}
          onChange={(op) => setC({ ...c, op })}
        />
        <DatePicker
          size="small"
          autoFocus
          aria-label="Дата"
          format="DD.MM.YYYY"
          placeholder="ДД.ММ.ГГГГ"
          value={toDayjs(c.a)}
          onChange={(d) => setC({ ...c, a: fromDayjs(d) })}
        />
      </div>
      {c.op === 'between' && (
        <div className="xf-custom-row">
          <span style={{ alignSelf: 'center', color: '#64748b' }}>и</span>
          <DatePicker
            size="small"
            aria-label="Вторая дата"
            format="DD.MM.YYYY"
            placeholder="ДД.ММ.ГГГГ"
            value={toDayjs(c.b)}
            onChange={(d) => setC({ ...c, b: fromDayjs(d) })}
          />
        </div>
      )}
    </Shell>
  );
}

export function NumberFilterPanel({
  initial,
  onApply,
  onCancel,
}: {
  initial: { op: NumberOp; a: number | null; b: number | null };
  onApply: (c: NumberCondition) => void;
  onCancel: () => void;
}) {
  const [c, setC] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const ok = () => {
    if (c.a === null) return setError('Введите число для условия.');
    if (c.op === 'between' && c.b === null) return setError('Укажите второе число.');
    onApply({ op: c.op, a: c.a, b: c.op === 'between' ? c.b : null });
  };
  return (
    <Shell error={error} onOk={ok} onCancel={onCancel}>
      <div className="xf-custom-row">
        <Select
          size="small"
          aria-label="Условие"
          value={c.op}
          options={NUMBER_OPS.map((op) => ({
            value: op,
            label: NUMBER_OP_LABELS[op],
          }))}
          onChange={(op) => setC({ ...c, op })}
        />
        <InputNumber
          size="small"
          autoFocus
          aria-label="Число"
          value={c.a}
          onChange={(v) => setC({ ...c, a: typeof v === 'number' ? v : null })}
          onPressEnter={ok}
          style={{ width: '100%' }}
        />
      </div>
      {c.op === 'between' && (
        <div className="xf-custom-row">
          <span style={{ alignSelf: 'center', color: '#64748b' }}>и</span>
          <InputNumber
            size="small"
            aria-label="Второе число"
            value={c.b}
            onChange={(v) => setC({ ...c, b: typeof v === 'number' ? v : null })}
            onPressEnter={ok}
            style={{ width: '100%' }}
          />
        </div>
      )}
    </Shell>
  );
}
