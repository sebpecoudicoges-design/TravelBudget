import { describe, expect, it } from 'vitest';
import { canAccessAppView, canAccessTestCampaign, normalizeAppRole, resolveAppView, roleUiState } from '../../src/core/moduleAccessRules.js';

describe('module access rules', () => {
  it('keeps the finance and resources modules independent of membership', () => {
    const ordinary = ['dashboard', 'transactions', 'subscriptions', 'analysis', 'accounting', 'assets',
      'budget', 'documents', 'inbox', 'trip', 'settings', 'help'];
    for (const role of ['admin', 'test', 'user', 'tester', 'member', '']) {
      for (const view of ordinary) expect(resolveAppView(view, role)).toBe(view);
    }
    expect(normalizeAppRole('member')).toBe('user');
    expect(roleUiState('member')).toMatchObject({ isAdmin: false, canUseTestCampaign: false });
  });

  it('reserves Daily for Plus, admins and testers', () => {
    for (const view of ['sport', 'nutrition', 'work', 'health']) {
      expect(canAccessAppView(view, 'user')).toBe(false);
      expect(resolveAppView(view, 'user')).toBe('dashboard');
      expect(canAccessAppView(view, 'user', true)).toBe(true);
      expect(canAccessAppView(view, 'admin')).toBe(true);
      expect(canAccessAppView(view, 'test')).toBe(true);
      expect(canAccessAppView(view, 'user', 'true')).toBe(false);
    }
    expect(resolveAppView('health', 'user', true)).toBe('nutrition');
    expect(canAccessAppView('members', 'user', true)).toBe(false);
    expect(canAccessAppView('testing', 'user', true)).toBe(false);
  });

  it('reserves administration for admins and pauses the test campaign without changing stored roles', () => {
    for (const view of ['notifications', 'members', 'support']) {
      expect(canAccessAppView(view, 'admin')).toBe(true);
      for (const role of ['user', 'test', 'tester', '']) expect(resolveAppView(view, role)).toBe('validation');
    }
    expect(roleUiState('test')).toMatchObject({ role: 'test', isTester: true, canUseTestCampaign: false });
    for (const role of ['admin', 'test', ' TEST ', 'user', '']) {
      expect(canAccessTestCampaign(role)).toBe(false);
      expect(resolveAppView('testing', role)).toBe('validation');
    }
    expect(resolveAppView('unknown', 'admin')).toBe('validation');
  });
});
