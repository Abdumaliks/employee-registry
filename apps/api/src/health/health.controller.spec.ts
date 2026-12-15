import type { Redis } from 'ioredis';
import type { DataSource } from 'typeorm';
import { HealthController } from './health.controller.js';

const fakeRes = () => {
  const res = {
    statusCode: 200,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
  };
  return res;
};

describe('HealthController', () => {
  it('live отвечает ok и текущим временем', () => {
    const before = Date.now();
    const res = new HealthController({} as DataSource, {} as Redis).live();
    expect(res.status).toBe('ok');
    expect(Date.parse(res.time)).toBeGreaterThanOrEqual(before);
  });

  it('ready: без Redis — degraded и 200, без БД — down и 503', async () => {
    const okDb = { query: vi.fn().mockResolvedValue([{ '?column?': 1 }]) } as unknown as DataSource;
    const badDb = {
      query: vi.fn().mockRejectedValue(new Error('нет связи')),
    } as unknown as DataSource;
    const badRedis = {
      ping: vi.fn().mockRejectedValue(new Error('нет связи')),
    } as unknown as Redis;
    const okRedis = { ping: vi.fn().mockResolvedValue('PONG') } as unknown as Redis;

    const r1 = fakeRes();
    expect((await new HealthController(okDb, badRedis).ready(r1 as never)).status).toBe('degraded');
    expect(r1.statusCode).toBe(200);

    const r2 = fakeRes();
    expect((await new HealthController(badDb, okRedis).ready(r2 as never)).status).toBe('down');
    expect(r2.statusCode).toBe(503);
  });
});
