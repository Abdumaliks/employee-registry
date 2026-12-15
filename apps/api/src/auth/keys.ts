/**
 * Ключи подписи JWT (ES256 — ECDSA P-256).
 *
 * Асимметричная подпись: API подписывает токены закрытым ключом, а проверить
 * их может любой сервис, у которого есть только открытый ключ. При переходе на
 * микросервисы закрытый ключ остаётся только у сервиса авторизации.
 *
 * Ключи не хранятся в репозитории: создаются при первом запуске (generate-keys.ts)
 * в отдельном томе и доступны API только на чтение.
 */
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface JwtKeys {
  privateKey: string;
  publicKey: string;
}

export function generateJwtKeys(): JwtKeys {
  const { privateKey, publicKey } = generateKeyPairSync('ec', {
    namedCurve: 'P-256',
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  return { privateKey, publicKey };
}

export function readJwtKeys(privateKeyFile: string, publicKeyFile: string): JwtKeys {
  for (const file of [privateKeyFile, publicKeyFile]) {
    if (!existsSync(file)) {
      throw new Error(
        `Нет файла ключа ${file}. Ключи создаёт сервис migrate (node dist/auth/generate-keys.js)`,
      );
    }
  }
  return {
    privateKey: readFileSync(privateKeyFile, 'utf8'),
    publicKey: readFileSync(publicKeyFile, 'utf8'),
  };
}

/** Создаёт ключи, если их ещё нет. Возвращает true, если ключи созданы сейчас. */
export function ensureJwtKeys(privateKeyFile: string, publicKeyFile: string): boolean {
  if (existsSync(privateKeyFile) && existsSync(publicKeyFile)) return false;
  const keys = generateJwtKeys();
  mkdirSync(dirname(privateKeyFile), { recursive: true });
  // Закрытый ключ — только для владельца файла.
  writeFileSync(privateKeyFile, keys.privateKey, { mode: 0o600 });
  writeFileSync(publicKeyFile, keys.publicKey, { mode: 0o644 });
  return true;
}
