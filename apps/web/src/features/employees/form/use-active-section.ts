/**
 * Раздел анкеты, в котором сейчас находится пользователь, — для подсветки в навигации.
 *
 * Активный — последний раздел, верх которого поднялся выше линии чуть ниже края окна;
 * у самого низа страницы — последний раздел (короткие нижние разделы не дотягиваются
 * до линии). После перехода из навигации или к полю с ошибкой выбранный раздел держится,
 * пока идёт плавная прокрутка, — иначе подсветка пробегала бы по промежуточным разделам.
 * Как только пользователь прокручивает сам (колесо, касание, клавиши), удержание снимается.
 *
 * Состояние живёт во внешнем хранилище, а не в состоянии формы: при смене раздела
 * перерисовывается только навигация, а не форма на 68 полей.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';

/** Линия активности от верха окна, px: с запасом над scroll-margin разделов (80). */
const ACTIVATION_LINE = 120;
/** Высота закреплённой снизу панели с кнопками, px, — с запасом. */
const FOOTER_RESERVE = 80;
/** Пауза в прокрутке, после которой считаем, что плавная прокрутка закончилась, мс. */
const SCROLL_IDLE_MS = 150;
/** Клавиши, которыми пользователь прокручивает страницу сам. */
const SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' ']);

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

/** Страница прокручена до низа. Если прокручивать некуда, это не «низ», а начало. */
export function isAtBottom(viewportHeight: number, scrollY: number, scrollHeight: number): boolean {
  return scrollHeight > viewportHeight + 2 && viewportHeight + scrollY >= scrollHeight - 2;
}

/** Цель перехода видна в окне: не ушла вверх и не спряталась под нижней панелью. */
export function isTargetInView(top: number, viewportHeight: number): boolean {
  return top >= -4 && top <= viewportHeight - FOOTER_RESERVE;
}

function isEditable(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.closest('input, textarea, select') !== null)
  );
}

export class SectionSpy {
  private readonly ids: readonly string[];
  private active: string | undefined;
  private readonly listeners = new Set<() => void>();
  /** Цель перехода, пока идёт вызванная им прокрутка. */
  private lock: HTMLElement | null = null;
  private idle: ReturnType<typeof setTimeout> | undefined;
  private frame = 0;

  constructor(ids: readonly string[]) {
    this.ids = ids;
    this.active = ids[0];
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getActive = (): string | undefined => this.active;

  /**
   * Плавно прокрутить к разделу (или к элементу внутри него) и сразу отметить раздел.
   * block — как у scrollIntoView: 'start' для раздела, 'center' для поля.
   */
  goTo = (sectionId: string, target?: Element | null, block: ScrollLogicalPosition = 'start') => {
    const el = target ?? document.getElementById(sectionId);
    if (!(el instanceof HTMLElement)) return;
    this.lock = el;
    this.setActive(sectionId);
    // Если прокручивать некуда, scroll не придёт — удержание снимется само.
    this.scheduleRelease(SCROLL_IDLE_MS * 4);
    el.scrollIntoView({ behavior: 'smooth', block });
  };

  /** Начать следить за прокруткой; возвращает функцию остановки (для useEffect). */
  start = (): (() => void) => {
    const onScroll = () => {
      if (this.lock) this.scheduleRelease(SCROLL_IDLE_MS);
      else this.scheduleMeasure();
    };
    const onLayout = () => {
      if (!this.lock) this.scheduleMeasure();
    };
    // Пользователь прокручивает сам — удержание больше не нужно.
    const onUserScroll = () => {
      if (!this.lock) return;
      this.lock = null;
      clearTimeout(this.idle);
      this.scheduleMeasure();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (SCROLL_KEYS.has(e.key) && !isEditable(e.target)) onUserScroll();
    };

    // Высота разделов меняется без прокрутки: добавили строку, появились ошибки, сводка сверху.
    const resizeObserver = new ResizeObserver(onLayout);
    resizeObserver.observe(document.documentElement);
    for (const id of this.ids) {
      const el = document.getElementById(id);
      if (el) resizeObserver.observe(el);
    }

    const passive = { passive: true } as const;
    window.addEventListener('scroll', onScroll, passive);
    window.addEventListener('resize', onLayout, passive);
    window.addEventListener('wheel', onUserScroll, passive);
    window.addEventListener('touchstart', onUserScroll, passive);
    window.addEventListener('pointerdown', onUserScroll, passive);
    window.addEventListener('keydown', onKeyDown);
    this.measure();

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onLayout);
      window.removeEventListener('wheel', onUserScroll);
      window.removeEventListener('touchstart', onUserScroll);
      window.removeEventListener('pointerdown', onUserScroll);
      window.removeEventListener('keydown', onKeyDown);
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      clearTimeout(this.idle);
      this.lock = null;
    };
  };

  private setActive(id: string): void {
    if (id === this.active) return;
    this.active = id;
    for (const listener of this.listeners) listener();
  }

  private scheduleMeasure(): void {
    if (!this.frame) this.frame = requestAnimationFrame(this.measure);
  }

  private scheduleRelease(delay: number): void {
    clearTimeout(this.idle);
    this.idle = setTimeout(this.release, delay);
  }

  private readonly measure = (): void => {
    this.frame = 0;
    if (this.lock) return;
    const tops = this.ids.map(
      (id) => document.getElementById(id)?.getBoundingClientRect().top ?? Infinity,
    );
    const atBottom = isAtBottom(
      window.innerHeight,
      window.scrollY,
      document.documentElement.scrollHeight,
    );
    const id = this.ids[pickActiveSection(tops, atBottom)];
    if (id) this.setActive(id);
  };

  /**
   * Прокрутка после перехода закончилась. Если цель на экране, выбранный раздел остаётся
   * (нижний короткий раздел не доедет до линии, поле в начале раздела стоит по центру),
   * иначе — обычный расчёт по положению разделов.
   */
  private readonly release = (): void => {
    const target = this.lock;
    this.lock = null;
    if (target && isTargetInView(target.getBoundingClientRect().top, window.innerHeight)) return;
    this.measure();
  };
}

/** Хранилище для формы: создаётся один раз, следит за прокруткой, пока форма открыта. */
export function useSectionSpy(ids: readonly string[]): SectionSpy {
  const [spy] = useState(() => new SectionSpy(ids));
  useEffect(() => spy.start(), [spy]);
  return spy;
}

/** Текущий раздел; компонент перерисовывается только при его смене. */
export function useActiveSectionId(spy: SectionSpy): string | undefined {
  return useSyncExternalStore(spy.subscribe, spy.getActive);
}
