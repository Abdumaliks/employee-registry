import { Badge, Button, DatePicker, Drawer, Input, Select, Space, Tabs, Typography } from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import {
  FILTER_SECTIONS,
  type DictionaryItem,
  type DictionarySet,
  type FilterDefinition,
} from '@employee-registry/shared';
import { useAuth } from '../../auth/auth-store.ts';
import { EmployeePicker } from '../EmployeePicker.tsx';
import {
  FILTERS,
  isActive,
  isDictionaryName,
  paramNames,
  type FilterValues,
} from './filter-params.ts';

interface Props {
  open: boolean;
  initial: FilterValues;
  dict: DictionarySet | undefined;
  onApply: (values: FilterValues) => void;
  onClose: () => void;
}

/**
 * Расширенный поиск по любому полю анкеты, разделы — как в форме.
 * Фильтры по защищённым данным показываются только пользователям с правом на них:
 * иначе наблюдатель мог бы подобрать скрытое значение серией поисков.
 */
export function AdvancedSearch({ open, initial, dict, onApply, onClose }: Props) {
  const { can } = useAuth();
  const [draft, setDraft] = useState<FilterValues>(initial);
  const sensitive = can('employees:read-sensitive');
  const filters = FILTERS.filter((f) => sensitive || !f.sensitive);

  const set = (name: string, value: string | null | undefined) =>
    setDraft((d) => {
      const next = { ...d };
      if (value) next[name] = value;
      else delete next[name];
      return next;
    });

  const control = (f: FilterDefinition) => {
    const id = `filter-${f.name}`;
    switch (f.kind) {
      case 'text':
      case 'exact':
        if (f.name === 'managerId') {
          return (
            <EmployeePicker
              id={id}
              value={draft[f.name] ?? null}
              onChange={(v) => set(f.name, v)}
            />
          );
        }
        return (
          <Input
            id={id}
            value={draft[f.name] ?? ''}
            onChange={(e) => set(f.name, e.target.value)}
            placeholder={f.kind === 'text' ? 'Содержит… (от 2 символов)' : 'Точное значение'}
            allowClear
          />
        );
      case 'ref': {
        const items: readonly DictionaryItem[] =
          dict && isDictionaryName(f.dictionary) ? dict[f.dictionary] : [];
        const value = (draft[f.name] ?? '').split(',').filter(Boolean).map(Number);
        return (
          <Select<number[]>
            id={id}
            mode="multiple"
            value={value}
            onChange={(v) => set(f.name, v.join(','))}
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
        const from = draft[fromKey];
        const to = draft[toKey];
        return (
          <DatePicker.RangePicker
            id={{ start: id }}
            value={[from ? dayjs(from) : null, to ? dayjs(to) : null]}
            onChange={(range) => {
              set(fromKey, range?.[0]?.format('YYYY-MM-DD'));
              set(toKey, range?.[1]?.format('YYYY-MM-DD'));
            }}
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
            <Input
              id={id}
              aria-label={`${f.label}: от`}
              placeholder="от"
              inputMode="decimal"
              value={draft[minKey] ?? ''}
              onChange={(e) => set(minKey, e.target.value.replace(/[^\d.]/g, ''))}
            />
            <Input
              aria-label={`${f.label}: до`}
              placeholder="до"
              inputMode="decimal"
              value={draft[maxKey] ?? ''}
              onChange={(e) => set(maxKey, e.target.value.replace(/[^\d.]/g, ''))}
            />
          </Space.Compact>
        );
      }
      case 'boolean':
        return (
          <Select<string>
            id={id}
            value={draft[f.name] ?? ''}
            onChange={(v) => set(f.name, v)}
            options={[
              { value: '', label: 'Не важно' },
              { value: 'true', label: 'Да' },
              { value: 'false', label: 'Нет' },
            ]}
            style={{ width: '100%' }}
          />
        );
      default:
        return null;
    }
  };

  const tabs = Object.entries(FILTER_SECTIONS).map(([section, title]) => {
    const inSection = filters.filter((f) => f.section === section);
    const active = inSection.filter((f) => isActive(f, draft)).length;
    return {
      key: section,
      label: (
        <span>
          {title} {active > 0 && <Badge count={active} size="small" color="#1677ff" />}
        </span>
      ),
      children: (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
            gap: '14px 16px',
          }}
        >
          {inSection.map((f) => (
            <div key={f.name} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label htmlFor={`filter-${f.name}`}>{f.label}</label>
              {control(f)}
            </div>
          ))}
        </div>
      ),
    };
  });

  // Текст короче 2 символов не отправляем: сервер отклонит такой фильтр.
  const cleaned = () =>
    Object.fromEntries(
      Object.entries(draft).filter(([key, value]) => {
        const f = FILTERS.find((x) => x.name === key);
        return value.trim() && !(f?.kind === 'text' && value.trim().length < 2);
      }),
    );

  return (
    <Drawer
      title="Расширенный поиск"
      open={open}
      onClose={onClose}
      size={760}
      afterOpenChange={(visible) => visible && setDraft(initial)}
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
          <Typography.Text type="secondary">Условия объединяются через «И»</Typography.Text>
          <Space>
            <Button onClick={() => setDraft({})}>Сбросить</Button>
            <Button type="primary" onClick={() => onApply(cleaned())}>
              Найти
            </Button>
          </Space>
        </div>
      }
    >
      <Tabs items={tabs} />
    </Drawer>
  );
}
