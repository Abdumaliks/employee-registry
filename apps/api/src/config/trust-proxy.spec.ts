/**
 * Адрес клиента за прокси: лимиты запросов и входа и журнал аудита берут его из req.ip.
 * Проверяется настоящий Express с тем значением 'trust proxy', которое даёт loadEnv.
 */
import 'reflect-metadata';
import { Controller, Get, Module, Req } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request } from 'express';
import request from 'supertest';
import { loadEnv } from './env.js';

const REQUIRED = { DB_HOST: 'db', DB_NAME: 'db', DB_USER: 'app', DB_PASSWORD: 'secret' };

@Controller()
class IpController {
  @Get('ip')
  ip(@Req() req: Request): { ip: string | undefined } {
    return { ip: req.ip };
  }
}

@Module({ controllers: [IpController] })
class IpModule {}

async function clientIp(trustProxy: string | undefined, xForwardedFor: string): Promise<string> {
  const env = loadEnv({
    ...REQUIRED,
    ...(trustProxy === undefined ? {} : { TRUST_PROXY: trustProxy }),
  });
  const app = await NestFactory.create<NestExpressApplication>(IpModule, { logger: false });
  app.set('trust proxy', env.TRUST_PROXY);
  await app.init();
  try {
    const res = await request(app.getHttpServer()).get('/ip').set('X-Forwarded-For', xForwardedFor);
    return (res.body as { ip: string }).ip;
  } finally {
    await app.close();
  }
}

describe('TRUST_PROXY', () => {
  it('число — количество прокси, список — адреса; по умолчанию только loopback', () => {
    expect(loadEnv(REQUIRED).TRUST_PROXY).toBe('loopback');
    expect(loadEnv({ ...REQUIRED, TRUST_PROXY: '1' }).TRUST_PROXY).toBe(1);
    expect(loadEnv({ ...REQUIRED, TRUST_PROXY: ' 2 ' }).TRUST_PROXY).toBe(2);
    expect(loadEnv({ ...REQUIRED, TRUST_PROXY: '10.0.0.0/8' }).TRUST_PROXY).toBe('10.0.0.0/8');
  });

  // Запрос приходит с 127.0.0.1 — так API видит nginx. Последний адрес в X-Forwarded-For
  // дописал nginx (адрес клиента), всё левее прислал сам клиент.
  it('один прокси: подделка клиента из частной сети не принимается за его адрес', async () => {
    expect(await clientIp('1', '6.6.6.6, 192.168.1.50')).toBe('192.168.1.50');
  });

  it('два прокси (Caddy и nginx): адрес клиента — тот, что поставил Caddy', async () => {
    expect(await clientIp('2', '6.6.6.6, 203.0.113.7, 172.18.0.3')).toBe('203.0.113.7');
  });

  it('прежнее значение по подсетям приняло бы подделку — поэтому от него отказались', async () => {
    expect(await clientIp('loopback, uniquelocal', '6.6.6.6, 192.168.1.50')).toBe('6.6.6.6');
  });
});
