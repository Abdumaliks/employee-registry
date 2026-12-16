/**
 * Раздел анкеты, в котором сейчас находится пользователь, — для подсветки в навигации.
 *
 * Активный — последний раздел, верх которого поднялся выше линии чуть ниже края окна;
 * у самого низа страницы — последний раздел (короткие нижние разделы не дотягиваются
 * до линии). После клика в навигации выбранный раздел держится, пока идёт плавная
 * прокрутка, — иначе подсветка пробегала бы по всем промежуточным разделам.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

/** Линия активности от верха окна, px: с запасом над scroll-margin разделов (80). */
const ACTIVATION_LINE = 120;
/** Пауза в прокрутке, после которой считаем, что плавная прокрутка закончилась, мс. */
const SCROLL_IDLE_MS = 150;

export function pickActiveSection(
  tops: number[],
  atBottom: boolean,
  line = ACTIVATION_LINE,
): number {
  if (tops.length === 0) return -1;
  if (atBottom) return tops.length - 1;
  let active = 0;
  tops.forEach((top, i) => {
    if (top <= line) active = i;
  });
  return active;
}

export function useActiveSection(ids: string[]): {
  activeId: string | undefined;
  goTo: (id: string) => void;
} {
  const [activeId, setActiveId] = useState<string | undefined>(ids[0]);
  // Раздел, выбранный кликом, и таймер окончания вызванной им прокрутки.
  const lockRef = useRef<string | null>(null);
  const idleRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const key = ids.join('|');

  useEffect(() => {
    const sectionIds = key.split('|');
    let frame = 0;

    const measure = () => {
      frame = 0;
      if (lockRef.current) return;
      const tops = sectionIds.map(
        (id) => document.getElementById(id)?.getBoundingClientRect().top ?? Infinity,
      );
      const doc = document.documentElement;
      const atBottom = window.innerHeight + window.scrollY >= doc.scrollHeight - 2;
      const index = pickActiveSection(tops, atBottom);
      if (index >= 0) setActiveId(sectionIds[index]);
    };
    // Конец прокрутки после клика: выбранный раздел остаётся активным, если он на экране
    // (нижний короткий раздел не доедет до линии, но выбран именно он).
    const release = () => {
      const locked = lockRef.current ? document.getElementById(lockRef.current) : null;
      lockRef.current = null;
      const rect = locked?.getBoundingClientRect();
      if (rect && rect.top < window.innerHeight && rect.bottom > 0) return;
      measure();
    };
    const onScroll = () => {
      if (lockRef.current) {
        clearTimeout(idleRef.current);
        idleRef.current = setTimeout(release, SCROLL_IDLE_MS);
        return;
      }
      if (!frame) frame = requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      cancelAnimationFrame(frame);
      clearTimeout(idleRef.current);
    };
  }, [key]);

  const goTo = useCallback((id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    lockRef.current = id;
    setActiveId(id);
    // Если прокручивать некуда (раздел уже на месте), scroll не придёт — снимаем блокировку сами.
    clearTimeout(idleRef.current);
    idleRef.current = setTimeout(() => {
      lockRef.current = null;
    }, SCROLL_IDLE_MS * 4);
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  return { activeId, goTo };
}
