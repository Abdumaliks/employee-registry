import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { ENV } from './config/config.module.js';
import type { Env } from './config/env.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    // Тело разбирается в configureApp с ограничением размера.
    bodyParser: false,
  });
  configureApp(app);
  await app.listen(app.get<Env>(ENV).PORT, '0.0.0.0');
}

await bootstrap();
