/** Навигация по разделам анкеты: текущий раздел и счётчики ошибок. */
import { Badge, Card, theme } from 'antd';
import { FORM_SECTIONS } from './form-sections.ts';
import { useActiveSectionId, type SectionSpy } from './use-active-section.ts';
import './section-nav.css';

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
    <nav aria-label="Разделы анкеты" className="er-section-nav">
      <Card size="small" styles={{ body: { padding: 8 } }}>
        {FORM_SECTIONS.map((s) => {
          const count = errorCounts.get(s.id) ?? 0;
          const active = s.id === activeId;
          let color = 'var(--er-text)';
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
              className="er-section-nav-item"
              href={`#${s.id}`}
              aria-current={active ? 'location' : undefined}
              onClick={(e) => {
                e.preventDefault();
                spy.goTo(s.id);
              }}
              style={{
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
