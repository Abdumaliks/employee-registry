import { describe, expect, it } from 'vitest';
import { API_PREFIX } from './api.js';

describe('API_PREFIX', () => {
  it('начинается с /api и содержит версию', () => {
    expect(API_PREFIX).toMatch(/^\/api\/v\d+$/);
  });
});
