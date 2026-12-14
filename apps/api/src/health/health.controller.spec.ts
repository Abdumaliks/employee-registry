import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  it('live отвечает ok и текущим временем', () => {
    const before = Date.now();
    const res = new HealthController().live();

    expect(res.status).toBe('ok');
    expect(Date.parse(res.time)).toBeGreaterThanOrEqual(before);
  });
});
