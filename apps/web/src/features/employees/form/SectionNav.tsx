/** Навигация по разделам анкеты: текущий раздел и счётчики ошибок. */
import { Badge, Card, theme } from 'antd';
import { useEffect, useRef } from 'react';
import { FORM_SECTIONS } from './form-sections.ts';
import { stripScrollDelta } from './section-strip.ts';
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
  const navRef = useRef<HTMLElement>(null);

  // На узком экране разделы — горизонтальная лента (section-nav.css): текущий раздел
  // докручивается к её середине, иначе он уходит за край. Прокручивается только лента,
  // не страница; на широком экране лента не шире окна — сдвигать нечего.
  useEffect(() => {
    if (!activeId) return;
    const item = navRef.current?.querySelector<HTMLElement>(`a[href="#${activeId}"]`);
    const strip = item?.parentElement;
    if (!item || !strip || strip.scrollWidth <= strip.clientWidth + 1) return;
    const delta = stripScrollDelta(strip.getBoundingClientRect(), item.getBoundingClientRect());
    if (Math.abs(delta) < 1) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    strip.scrollBy({ left: delta, behavior: reduce ? 'auto' : 'smooth' });
  }, [activeId]);

  return (
    <nav aria-label="Разделы анкеты" className="er-section-nav" ref={navRef}>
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
