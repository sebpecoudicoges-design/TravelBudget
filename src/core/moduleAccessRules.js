const STANDARD_VIEWS = Object.freeze([
  'dashboard', 'transactions', 'subscriptions', 'analysis', 'accounting', 'budget', 'assets',
  'documents', 'inbox', 'trip', 'settings', 'help', 'validation',
]);
const DAILY_VIEWS = Object.freeze(['sport', 'nutrition', 'work', 'health']);
export const DAILY_KPI_IDS = Object.freeze(['sport', 'work', 'health']);
export const isDailyAppView = view => DAILY_VIEWS.includes(view);
const ADMIN_VIEWS = Object.freeze(['members', 'notifications', 'support']);
const TEST_CAMPAIGN_VIEW = 'testing';
// Pause the in-app campaign without changing anyone's stored role or campaign history.
const TEST_CAMPAIGN_ENABLED = false;

export function normalizeAppRole(role) {
  const value = String(role || '').trim().toLowerCase();
  return value === 'admin' || value === 'test' ? value : 'user';
}

export function canAccessTestCampaign(role) {
  const normalized = normalizeAppRole(role);
  return TEST_CAMPAIGN_ENABLED && (normalized === 'admin' || normalized === 'test');
}

export function canAccessDailyModules(role, memberPlus = false) {
  return normalizeAppRole(role) !== 'user' || memberPlus === true;
}

export function canAccessAppView(view, role, memberPlus = false) {
  const target = String(view || 'dashboard').trim().toLowerCase();
  if (isDailyAppView(target)) return canAccessDailyModules(role, memberPlus);
  if (ADMIN_VIEWS.includes(target)) return normalizeAppRole(role) === 'admin';
  if (target === TEST_CAMPAIGN_VIEW) return canAccessTestCampaign(role);
  return STANDARD_VIEWS.includes(target);
}

export function resolveAppView(view, role, memberPlus = false) {
  const target = String(view || 'dashboard').trim().toLowerCase();
  if (isDailyAppView(target)) return canAccessDailyModules(role, memberPlus) ? (target === 'health' ? 'nutrition' : target) : 'dashboard';
  return canAccessAppView(target, role, memberPlus) ? target : 'validation';
}

export function roleUiState(role) {
  const normalized = normalizeAppRole(role);
  return {
    role: normalized,
    isAdmin: normalized === 'admin',
    isTester: normalized === 'test',
    canUseTestCampaign: canAccessTestCampaign(normalized),
  };
}
