/**
 * Создаёт ключи подписи JWT, если их ещё нет. Запускается сервисом migrate.
 *   node dist/auth/generate-keys.js
 */
import { loadEnv } from '../config/env.js';
import { ensureJwtKeys } from './keys.js';

const env = loadEnv();
const created = ensureJwtKeys(env.JWT_PRIVATE_KEY_FILE, env.JWT_PUBLIC_KEY_FILE);
process.stdout.write(created ? 'Созданы ключи подписи JWT\n' : 'Ключи подписи JWT уже есть\n');
