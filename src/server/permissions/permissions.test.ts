import { describe, expect, it } from 'vitest';

import type { MembershipRole } from '@/generated/prisma/client';
import {
  hasPermission,
  permissions,
  rolePermissions,
} from '@/server/permissions/permissions';

describe('permissions', () => {
  describe('RECRUITER role', () => {
    it('has access to all recruiting operations', () => {
      expect(hasPermission('RECRUITER', 'jobs:read')).toBe(true);
      expect(hasPermission('RECRUITER', 'jobs:write')).toBe(true);
      expect(hasPermission('RECRUITER', 'candidates:read')).toBe(true);
      expect(hasPermission('RECRUITER', 'candidates:write')).toBe(true);
      expect(hasPermission('RECRUITER', 'candidates:score')).toBe(true);
      expect(hasPermission('RECRUITER', 'shortlists:read')).toBe(true);
      expect(hasPermission('RECRUITER', 'shortlists:write')).toBe(true);
    });

    it('has workspace and settings read access', () => {
      expect(hasPermission('RECRUITER', 'workspace:read')).toBe(true);
      expect(hasPermission('RECRUITER', 'settings:read')).toBe(true);
    });

    it('lacks reputation-management, settings write, and ownership permissions', () => {
      expect(hasPermission('RECRUITER', 'feedback:read')).toBe(false);
      expect(hasPermission('RECRUITER', 'settings:write')).toBe(false);
      expect(hasPermission('RECRUITER', 'team:write')).toBe(false);
      expect(hasPermission('RECRUITER', 'organization:ownership')).toBe(false);
    });
  });

  it('defines a permission set for every MembershipRole', () => {
    const roles: MembershipRole[] = [
      'OWNER',
      'ADMIN',
      'MANAGER',
      'RESPONDER',
      'VIEWER',
      'RECRUITER',
    ];
    for (const role of roles) {
      expect(rolePermissions[role]).toBeDefined();
    }
  });

  it('OWNER retains every permission including the recruiting operations', () => {
    for (const permission of permissions) {
      expect(hasPermission('OWNER', permission)).toBe(true);
    }
  });
});
