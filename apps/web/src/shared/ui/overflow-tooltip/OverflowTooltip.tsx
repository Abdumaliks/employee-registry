import { Tooltip } from 'antd';
import { useEffect, useState } from 'react';
import { CLIP_BOUNDARY, CLIP_SKIP, isClipped, MAX_CLIP_DEPTH, tipText } from './overflow-logic.ts';

/** Задержка перед показом: при быстром проходе мышью по таблице подсказки не мелькают. */
const SHOW_DELAY_MS = 350;

/** Сколько предков над обрезанным элементом проверяем на нативный `title` (у AntD он бывает на ячейке). */
const TITLE_DEPTH = 3;

interface Tip {
  id: number;
  text: string;
  rect: DOMRect;
}

/** Обрезанный элемент под указателем (или в фокусе) и его полный текст. */
function findClipped(start: Element): { el: Element; text: string } | null {
  if (start.closest(CLIP_SKIP)) return null;
  let el: Element | null = start;
  for (let depth = 0; el && el !== document.body && depth < MAX_CLIP_DEPTH; depth += 1) {
    if (el instanceof HTMLElement) {
      const style = getComputedStyle(el);
      const clipped = isClipped({
        textOverflow: style.textOverflow,
        lineClamp: style.getPropertyValue('-webkit-line-clamp'),
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
      });
      if (clipped) {
        const text = tipText(el.textContent);
        return text ? { el, text } : null;
      }
    }
    if (el.matches(CLIP_BOUNDARY)) return null;
    el = el.parentElement;
  }
  return null;
}

/**
 * Снимает нативные `title` от элемента под указателем до обрезанного и чуть выше: иначе через секунду
 * поверх нашей подсказки всплыла бы ещё и серая системная. Возвращает, что вернуть на место.
 */
function stripTitles(from: Element, clipped: Element): [Element, string][] {
  const stripped: [Element, string][] = [];
  let el: Element | null = from;
  let above = 0;
  while (el && el !== document.body && above <= TITLE_DEPTH) {
    const title = el.getAttribute('title');
    if (title !== null) {
      stripped.push([el, title]);
      el.removeAttribute('title');
    }
    if (el === clipped || above > 0) above += 1;
    el = el.parentElement;
  }
  return stripped;
}

/**
 * Подсказка с полным текстом для любого обрезанного многоточием места: ячейки и шапки таблиц, чипы
 * фильтров, списки воронок, карточки, подписи полей, выбранное в списках. Показывается, только если
 * текст действительно не влез, — сузили колонку, и подсказка появилась; расширили — пропала.
 *
 * Один обработчик на документ и одна подсказка AntD, привязанная к прямоугольнику элемента: страницам
 * ничего оборачивать не нужно, новые таблицы и поля получают подсказки сами. Отключить для места —
 * атрибут `data-no-overflow-tip`. Ставится один раз, внутри ConfigProvider (main.tsx).
 */
export function OverflowTooltip() {
  const [tip, setTip] = useState<Tip | null>(null);

  useEffect(() => {
    let seq = 0;
    let timer = 0;
    let current: Element | null = null;
    let stripped: [Element, string][] = [];

    const hide = () => {
      window.clearTimeout(timer);
      for (const [el, title] of stripped)
        if (!el.hasAttribute('title')) el.setAttribute('title', title);
      stripped = [];
      current = null;
      setTip(null);
    };

    const track = (target: EventTarget | null) => {
      const found = target instanceof Element ? findClipped(target) : null;
      if (found && found.el === current) return;
      hide();
      if (!found || !(target instanceof Element)) return;
      current = found.el;
      stripped = stripTitles(target, found.el);
      timer = window.setTimeout(() => {
        if (current !== found.el || !found.el.isConnected) return;
        seq += 1;
        setTip({ id: seq, text: found.text, rect: found.el.getBoundingClientRect() });
      }, SHOW_DELAY_MS);
    };

    const onPointerOver = (e: PointerEvent) => {
      // На касание подсказка не нужна: палец закрывает её, а долгое нажатие — уже другое действие.
      if (e.pointerType !== 'touch') track(e.target);
    };
    const onPointerOut = (e: PointerEvent) => {
      if (!current) return;
      if (e.relatedTarget instanceof Node && current.contains(e.relatedTarget)) return;
      hide();
    };
    // С клавиатуры то же самое: Tab на обрезанную ссылку или пункт показывает полный текст. Фокус от
    // щелчка мышью (не :focus-visible) не в счёт — щелчок и так закрыл подсказку.
    const onFocusIn = (e: FocusEvent) => {
      if (e.target instanceof Element && e.target.matches(':focus-visible')) track(e.target);
    };
    const onFocusOut = (e: FocusEvent) => {
      if (current && !(e.relatedTarget instanceof Node && current.contains(e.relatedTarget)))
        hide();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && current) hide();
    };
    // Прокрутка, щелчок, уход из окна — подсказка больше не стоит над своим текстом.
    const onDismiss = () => {
      if (current) hide();
    };

    document.addEventListener('pointerover', onPointerOver);
    document.addEventListener('pointerout', onPointerOut);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onDismiss, true);
    window.addEventListener('scroll', onDismiss, true);
    window.addEventListener('resize', onDismiss);
    window.addEventListener('blur', onDismiss);
    return () => {
      hide();
      document.removeEventListener('pointerover', onPointerOver);
      document.removeEventListener('pointerout', onPointerOut);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onDismiss, true);
      window.removeEventListener('scroll', onDismiss, true);
      window.removeEventListener('resize', onDismiss);
      window.removeEventListener('blur', onDismiss);
    };
  }, []);

  if (!tip) return null;
  const { rect } = tip;
  return (
    <Tooltip
      // Новый ключ — новая привязка: подсказка встаёт над следующим элементом, а не над прошлым.
      key={tip.id}
      open
      title={tip.text}
      placement="top"
      styles={{
        root: { maxWidth: 'min(480px, calc(100vw - 32px))' },
        container: { overflowWrap: 'anywhere' },
      }}
    >
      {/* Невидимый двойник обрезанного элемента: к нему AntD и прикладывает подсказку. Текст уже есть
          в самом элементе, поэтому для скринридера двойник скрыт. */}
      <span
        aria-hidden
        style={{
          position: 'fixed',
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          pointerEvents: 'none',
        }}
      />
    </Tooltip>
  );
}
