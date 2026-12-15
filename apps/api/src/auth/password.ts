/**
 * Хеширование паролей: scrypt из стандартной библиотеки Node (без сторонних
 * и нативных пакетов). Параметры — из рекомендаций OWASP Password Storage
 * Cheat Sheet: N = 2^15, r = 8, p = 3 (около 32 МБ памяти на одно вычисление).
 * scrypt выполняется в пуле потоков libuv и не блокирует обработку запросов.
 *
 * Формат хранения: scrypt$N$r$p$соль$хеш (соль и хеш — base64).
 * Параметры хранятся вместе с хешем: их можно усилить, не ломая старые пароли.
 */
import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
  type ScryptOptions,
} from 'node:crypto';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@employee-registry/shared';
import { COMMON_PASSWORDS } from './common-passwords.js';

const N = 2 ** 15;
const R = 8;
const P = 3;
const KEY_LENGTH = 32;
const SALT_LENGTH = 16;
/** Предел памяти с запасом: 128 · N · r = 32 МБ. */
const MAX_MEM = 64 * 1024 * 1024;

function scrypt(
  password: string,
  salt: Buffer,
  keyLength: number,
  options: ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password.normalize('NFKC'), salt, keyLength, options, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const hash = await scrypt(password, salt, KEY_LENGTH, { N, r: R, p: P, maxmem: MAX_MEM });
  return ['scrypt', N, R, P, salt.toString('base64'), hash.toString('base64')].join('$');
}

/** Сравнение за постоянное время: по времени ответа нельзя угадать, сколько символов совпало. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algorithm, n, r, p, saltB64, hashB64, ...rest] = stored.split('$');
  if (algorithm !== 'scrypt' || !n || !r || !p || !saltB64 || !hashB64 || rest.length > 0)
    return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: MAX_MEM,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * Хеш несуществующего пароля. Для неизвестного логина сервер всё равно
 * выполняет проверку пароля — время ответа не выдаёт, есть ли такой пользователь.
 */
let dummyHash: Promise<string> | undefined;
export function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(randomBytes(24).toString('base64'));
  return dummyHash;
}

/** Проблемы нового пароля: длина, распространённые пароли, совпадение с логином. */
export function passwordProblems(password: string, username: string): string[] {
  const problems: string[] = [];
  if (password.length < PASSWORD_MIN_LENGTH)
    problems.push(`Пароль должен быть не короче ${PASSWORD_MIN_LENGTH} символов`);
  if (password.length > PASSWORD_MAX_LENGTH)
    problems.push(`Пароль должен быть не длиннее ${PASSWORD_MAX_LENGTH} символов`);
  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower))
    problems.push('Этот пароль слишком распространён — выберите другой');
  if (username.length >= 3 && lower.includes(username.toLowerCase()))
    problems.push('Пароль не должен содержать логин');
  if (/^(.)\1+$/.test(password))
    problems.push('Пароль не должен состоять из одного повторяющегося символа');
  return problems;
}
