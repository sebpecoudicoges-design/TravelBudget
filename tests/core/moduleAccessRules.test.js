import { describe, expect, it } from 'vitest';
import { canAccessAppView, canAccessTestCampaign, normalizeAppRole, resolveAppView, roleUiState } from '../../src/core/moduleAccessRules.js';

describe('module access rules', () => {
  it('opens every ordinary module regardless of profile role', () => {
    const ordinary = ['dashboard', 'transactions', 'subscriptions', 'analysis', 'accounting', 'assets',
      'sport', 'nutrition', 'work', 'documents', 'inbox', 'trip', 'settings', 'help'];
    for (const role of ['admin', 'test', 'user', 'tester', 'member', '']) {
      for (const view of ordinary) expect(resolveAppView(view, role)).toBe(view);
    }
    expect(normalizeAppRole('member')).toBe('user');
    expect(roleUiState('member')).toMatchObject({ isAdmin: false, canUseTestCampaign: false });
  });

  it('reserves member and notification administration for admins, and keeps the test campaign internal', () => {
    for (const view of ['notifications', 'members']) {
      expect(canAccessAppView(view, 'admin')).toBe(true);
      for (const role of ['user', 'test', 'tester', '']) expect(resolveAppView(view, role)).toBe('validation');
    }
    for (const role of ['admin', 'test', ' TEST ']) {
      expect(canAccessTestCampaign(role)).toBe(true);
      expect(resolveAppView('testing', role)).toBe('testing');
    }
    expect(resolveAppView('testing', 'user')).toBe('validation');
    expect(resolveAppView('unknown', 'admin')).toBe('validation');
  });
});
