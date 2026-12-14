/**
 * Банковский счёт в Узбекистане — 20 цифр:
 *   БББББ ВВВ К ННННННННННН
 *   │     │   │ └ номер лицевого счёта
 *   │     │   └── контрольный ключ
 *   │     └────── код валюты (000 — национальная валюта, сум)
 *   └──────────── балансовый счёт
 */
export const ACCOUNT_LENGTH = 20;
export const UZS_CURRENCY_CODE = '000';

export function isAccountNumber(value: string): boolean {
  return /^\d{20}$/.test(value);
}

/** Код валюты счёта (позиции 6–8). */
export function accountCurrencyCode(account: string): string {
  return account.slice(5, 8);
}
