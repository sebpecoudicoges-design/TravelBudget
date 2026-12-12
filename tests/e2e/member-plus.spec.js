import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture, projectOrigin } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block' });

for (const { role, plus, access, name } of [
  { role: 'user', plus: false, access: false, name: 'standard' },
  { role: 'user', plus: true, access: true, name: 'Plus' },
  { role: 'test', plus: false, access: true, name: 'testeur' },
  { role: 'admin', plus: false, access: true, name: 'administrateur' },
]) test(`Quotidien, indicateurs et accès directs : ${name}`, async ({ page, baseURL }) => {
  const tables = structuredClone(fixtureTables);
  tables.profiles[0].role = role;
  tables.transactions = [];
  const { calls } = await installConnectedFixture(page, baseURL, { tables });
  await page.routeWebSocket(url => url.origin === baseURL.replace('http', 'ws'), ws => ws.connectToServer());
  await page.route(projectOrigin + '/rest/v1/rpc/member_plus_status', route => route.fulfill({ json: plus }));
  await page.addInitScript(({ user }) => {
    localStorage.setItem('tb_lang_v1', 'fr');
    localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1');
  }, { user: fixtureUser });
  await page.goto('/');
  await expect(page.locator('#tb-boot-overlay')).toHaveCount(0);
  await expect(page.locator('[data-tb-kpi-id="wallet"]')).toHaveCount(1);
  await expect(page.locator('.tb-kpi-budget-period[data-tb-kpi-id="today"]')).toBeVisible();
  const navToggle = page.locator('#tb-mobile-nav-toggle');
  if (await navToggle.isVisible()) await navToggle.click();
  for (const selector of ['[data-t="nav.daily"]','#tab-sport','#tab-nutrition','#tab-work']) {
    if (access) await expect(page.locator(selector)).toBeVisible();
    else await expect(page.locator(selector)).toBeHidden();
  }
  if (await navToggle.isVisible()) await navToggle.click();
  for (const id of ['sport','work','health']) {
    await expect(page.locator(`[data-tb-kpi-id="${id}"]`)).toHaveCount(access ? 1 : 0);
  }
  await page.locator('#kpiLayoutToggle').click();
  for (const id of ['sport','work','health']) {
    await expect(page.locator(`[data-kpi-setting="${id}"]`)).toHaveCount(access ? 1 : 0);
  }
  if (!access) expect(calls.filter(call => /\/(sport_sessions|nutrition_meals|work_days)$/.test(call.path))).toEqual([]);
  await page.evaluate(() => window.showView('health'));
  await expect(page.locator('body')).toHaveAttribute('data-tb-view', access ? 'nutrition' : 'dashboard');
  await page.evaluate(() => window.showView('members'));
  await expect(page.locator('body')).toHaveAttribute('data-tb-view', role === 'admin' ? 'members' : 'validation');
});

test('Membres : un admin peut accorder et retirer Plus sans changer le rôle', async ({ page, baseURL }) => {
  const tables = structuredClone(fixtureTables);
  tables.profiles[0].role = 'admin';
  tables.transactions = [];
  const memberId = '10000000-0000-4000-8000-000000000001';
  let enabled = false;
  const updates = [];
  await installConnectedFixture(page, baseURL, { tables });
  await page.routeWebSocket(url => url.origin === baseURL.replace('http', 'ws'), ws => ws.connectToServer());
  await page.route(projectOrigin + '/functions/v1/admin-list-users', route =>
    route.fulfill({ json: { users: [{ id: memberId, email: 'member@example.invalid' }] } }));
  await page.route(projectOrigin + '/rest/v1/rpc/admin_read_member_roles', route =>
    route.fulfill({ json: [{ user_id: memberId, role: 'user' }] }));
  await page.route(projectOrigin + '/rest/v1/rpc/admin_read_member_plus', route =>
    route.fulfill({ json: [{ user_id: memberId, member_plus: enabled }] }));
  await page.route(projectOrigin + '/rest/v1/rpc/admin_set_member_plus', route => {
    const payload = route.request().postDataJSON();
    updates.push(payload);
    enabled = payload.p_enabled;
    return route.fulfill({ json: enabled });
  });
  await page.route(projectOrigin + '/rest/v1/mobile_notification_campaigns?**', route => route.fulfill({ json: [] }));
  await page.addInitScript(({ user }) => {
    localStorage.setItem('tb_lang_v1', 'fr');
    localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1');
  }, { user: fixtureUser });
  await page.goto('/');
  await expect(page.locator('#tb-boot-overlay')).toHaveCount(0);
  if (await page.locator('#tb-mobile-nav-toggle').isVisible()) await page.locator('#tb-mobile-nav-toggle').click();
  await page.locator('#tab-members').click();
  page.on('dialog', dialog => dialog.type() === 'confirm' ? dialog.accept() : dialog.dismiss());
  const plusButton = page.locator('[data-member-plus]');
  await expect(plusButton).toHaveText('Passer en Membre Plus');
  await plusButton.click();
  await expect(plusButton).toHaveText('Retirer l’accès Plus');
  await expect(page.locator('#admin-users-list')).toContainText('Rôle : Membre Plus');
  await plusButton.click();
  await expect(plusButton).toHaveText('Passer en Membre Plus');
  expect(updates).toEqual([{ p_target: memberId, p_expected: false, p_enabled: true },
    { p_target: memberId, p_expected: true, p_enabled: false }]);
});
