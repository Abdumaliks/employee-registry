import { types } from 'pg';

let configured = false;

/**
 * Тип date драйвер pg по умолчанию превращает в JS Date в часовом поясе
 * процесса — и дата рождения может сдвинуться на день. Возвращаем её как есть,
 * строкой 'ГГГГ-ММ-ДД' (см. shared/dates.ts). numeric и bigint драйвер
 * и так отдаёт строками — без потери точности.
 */
export function configurePgTypes(): void {
  if (configured) return;
  types.setTypeParser(types.builtins.DATE, (value: string) => value);
  configured = true;
}
