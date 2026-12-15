import { Global, Module } from '@nestjs/common';
import { env, type Env } from './env.js';

/** Токен внедрения проверенных переменных окружения. */
export const ENV = Symbol('ENV');

/** Доступ к конфигурации в любом модуле: constructor(@Inject(ENV) env: Env). */
@Global()
@Module({
  providers: [{ provide: ENV, useFactory: (): Env => env() }],
  exports: [ENV],
})
export class ConfigModule {}
