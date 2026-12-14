import { z } from 'zod';

let configured = false;

/**
 * Стандартные сообщения Zod — на русском (единый язык интерфейса и API).
 * Почти у всех полей анкеты свои сообщения; русская локаль закрывает
 * остальные случаи, например неизвестное поле в запросе.
 */
export function applyRussianZodLocale(): void {
  if (configured) return;
  z.config(z.locales.ru());
  configured = true;
}
