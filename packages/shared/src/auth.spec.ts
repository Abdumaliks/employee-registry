import { describe, expect, it } from 'vitest';
import { PERMISSION_LIST, PERMISSIONS, permissionsOf, roleHasPermission } from './auth.js';

describe('права', () => {
  it('список прав полный', () => {
    expect([...PERMISSION_LIST].toSorted()).toEqual(Object.keys(PERMISSIONS).toSorted());
  });

  it('матрица ролей', () => {
    expect(permissionsOf('ADMIN')).toEqual(PERMISSION_LIST);
    expect(permissionsOf('HR')).not.toContain('users:manage');
    expect(permissionsOf('VIEWER')).toEqual(['employees:read', 'dictionaries:read']);
    expect(roleHasPermission('VIEWER', 'employees:read-sensitive')).toBe(false);
    expect(roleHasPermission('HR', 'employees:write')).toBe(true);
  });
});
