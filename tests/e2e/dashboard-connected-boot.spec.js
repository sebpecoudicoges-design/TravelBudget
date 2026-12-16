import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block' });

test('renders authoritative wallet and budget data, then restores it on an offline boot', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const tables = { ...fixtureTables, inbox_items: [], profiles: [{ ...fixtureTables.profiles[0], role: 'user' }] };
  const fixture = await installConnectedFixture(page, baseURL, { tables });
  await page.routeWebSocket(url => url.origin === baseURL.replace(/^http/, 'ws'), ws => ws.connectToServer());
  await page.route(/\/rest\/v1\/rpc\/(trip_pilot_notices_v1|list_my_announcements)$/, route =>
    route.fulfill({ status: 200, json: [] }));
  await page.addInitScript(user => localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1'), fixtureUser);
  const wallet = page.locator('#wallets-container');
  await page.goto('/');
  await expect(wallet).toContainText('Synthetic EUR wallet');
  await expect(page.locator('#daily-budget-container')).not.toBeEmpty();
  await expect(page.locator('#tb-boot-overlay')).toBeHidden();
  const range = page.locator('.tb-daily-budget-range > span').last();
  const firstRange = await range.textContent();
  await page.locator('#db-next').click();
  await expect(range).not.toHaveText(firstRange);
  await expect(page.locator('#cashflowCurve svg').first()).toBeVisible();
  const state = () => page.evaluate(() => ({
    account: window.sbUser.id,
    transactions: window.state.transactions.length,
    balance: window.tbGetWalletEffectiveBalance(window.state.wallets[0].id),
    dailyBudget: window.getDailyBudgetInfoForDate('2026-10-24').daily,
    role: window.TBModuleAccess.normalizeAppRole(window.sbRole),
  }));
  const expected = { account: fixtureUser, transactions: 1200, balance: 8800, dailyBudget: 50, role: 'user' };
  expect(await state()).toEqual(expected);
  const offlineRows = await page.evaluate(user => {
    const snapshot = JSON.parse(localStorage.getItem('travelbudget_offline_snapshot_v2_' + user));
    return snapshot?.state?.transactions?.length;
  }, fixtureUser);
  expect(offlineRows).toBe(1000); // Existing snapshot retention, not the online transaction pagination limit.
  const oldCalls = fixture.calls.length;
  await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { get: () => false }));
  await page.reload();
  await expect(wallet).toContainText('Synthetic EUR wallet');
  await expect(page.locator('#tb-boot-overlay')).toBeHidden();
  expect(await state()).toEqual({ ...expected, transactions: offlineRows });
  expect(await page.evaluate(() => window.__TB_OFFLINE_SNAPSHOT__?.restored)).toBe(true);
  expect(fixture.calls.slice(oldCalls).filter(row => /\/rest\/v1\/(wallets|transactions|budget_segments)$/.test(row.path))).toEqual([]);
  expect(fixture.failures).toEqual([]);
});
