/** Навигация по разделам анкеты: текущий раздел и счётчики ошибок. */
import { Badge, Card, theme } from 'antd';
import { FORM_SECTIONS } from './form-sections.ts';
import { useActiveSectionId, type SectionSpy } from './use-active-section.ts';

export function SectionNav({
  spy,
  errorCounts,
}: {
  spy: SectionSpy;
  errorCounts: ReadonlyMap<string, number>;
}) {
  const { token } = theme.useToken();
  const activeId = useActiveSectionId(spy);

  return (
    <nav
      aria-label="Разделы анкеты"
      style={{ flex: '1 1 220px', maxWidth: 260, position: 'sticky', top: 16 }}
    >
      <Card size="small" styles={{ body: { padding: 8 } }}>
        {FORM_SECTIONS.map((s) => {
          const count = errorCounts.get(s.id) ?? 0;
          const active = s.id === activeId;
          let color = '#1f1f1f';
          let background: string | undefined;
          // Ошибки важнее: раздел с ошибками остаётся красным и когда он текущий,
          // текущий раздел отмечен полосой слева и жирным шрифтом.
          if (count) {
            color = '#a8071a';
            background = '#fff1f0';
          } else if (active) {
            color = token.colorPrimary;
            background = token.colorPrimaryBg;
          }
          return (
            <a
              key={s.id}
              href={`#${s.id}`}
              aria-current={active ? 'location' : undefined}
              onClick={(e) => {
                e.preventDefault();
                spy.goTo(s.id);
              }}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                padding: '8px 12px',
                borderRadius: 6,
                fontWeight: active ? 600 : undefined,
                color,
                background,
                boxShadow: active ? `inset 3px 0 0 ${color}` : undefined,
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
  );
}
