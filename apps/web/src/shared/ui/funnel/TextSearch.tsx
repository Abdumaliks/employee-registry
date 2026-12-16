import { useState } from 'react';
import { Button, Input } from 'antd';
import { SearchIcon } from './ValueList.tsx';

/**
 * Поле «Поиск» в воронке колонки без списка значений: у колонки, которую листает сервер,
 * все значения в браузер не загружены, поэтому поиск не отмечает строки списка, а ставит
 * условие «содержит». Применяется по Enter или OK; короче minLength — не применяется.
 */
export function TextSearch({
  value,
  minLength,
  onApply,
  onCancel,
}: {
  value: string;
  minLength: number;
  onApply: (value: string) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const [hint, setHint] = useState<string | undefined>();
  const apply = () => {
    const v = draft.trim();
    if (v && v.length < minLength) {
      setHint(`Не меньше ${minLength} символов — фильтр не применён`);
      return;
    }
    onApply(v);
  };
  return (
    <>
      <div className="xf-values">
        <Input
          size="small"
          allowClear
          autoFocus
          prefix={<SearchIcon />}
          placeholder="Поиск: содержит…"
          aria-label="Поиск по столбцу: содержит"
          data-testid="funnel-search"
          value={draft}
          status={hint ? 'warning' : undefined}
          onChange={(e) => {
            setDraft(e.target.value);
            setHint(undefined);
          }}
          onPressEnter={apply}
          style={{ height: 32, flexShrink: 0 }}
        />
        {hint && (
          <p className="xf-hint" role="status">
            {hint}
          </p>
        )}
      </div>
      <div className="xf-buttons">
        <Button size="small" type="primary" onClick={apply} data-testid="funnel-search-ok">
          OK
        </Button>
        <Button size="small" onClick={onCancel}>
          Отмена
        </Button>
      </div>
    </>
  );
}
