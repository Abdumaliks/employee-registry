import { describe, expect, it } from 'vitest';
import { createUserRequestSchema, updateUserRequestSchema } from './users.js';

describe('createUserRequestSchema', () => {
  const valid = {
    username: '  Ivanov.A ',
    fullName: '  Иванов   Алишер ',
    role: 'HR',
    temporaryPassword: 'Vremennyi-Parol-1',
  };

  it('нормализует логин и ФИО', () => {
    expect(createUserRequestSchema.parse(valid)).toMatchObject({
      username: 'ivanov.a',
      fullName: 'Иванов Алишер',
    });
  });

  it.each([
    ['логин с кириллицей', { username: 'иванов' }],
    ['короткий логин', { username: 'ab' }],
    ['неизвестная роль', { role: 'ROOT' }],
    ['короткий пароль', { temporaryPassword: 'korotkii' }],
    ['лишнее поле', { isAdmin: true }],
  ])('отклоняет: %s', (_title, patch) => {
    expect(createUserRequestSchema.safeParse({ ...valid, ...patch }).success).toBe(false);
  });
});

describe('updateUserRequestSchema', () => {
  it('требует хотя бы одно изменение', () => {
    expect(updateUserRequestSchema.safeParse({}).success).toBe(false);
    expect(updateUserRequestSchema.safeParse({ isActive: false }).success).toBe(true);
  });

  it('unlock — только true', () => {
    expect(updateUserRequestSchema.safeParse({ unlock: false }).success).toBe(false);
  });
});
