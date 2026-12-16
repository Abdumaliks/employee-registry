/** Сдвиг ленты разделов, при котором пункт встаёт по её центру (края лента ограничит сама). */
export function stripScrollDelta(
  strip: Pick<DOMRect, 'left' | 'width'>,
  item: Pick<DOMRect, 'left' | 'width'>,
): number {
  return item.left + item.width / 2 - (strip.left + strip.width / 2);
}
