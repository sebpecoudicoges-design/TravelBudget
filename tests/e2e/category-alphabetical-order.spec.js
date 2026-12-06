import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture, projectOrigin } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block' });
test('sorts categories through Settings and persists their order after a reload', async ({ page, baseURL }, testInfo) => {
  const mobile = testInfo.project.use.isMobile;
  const width = mobile ? 390 : 1440;
  await page.setViewportSize({ width, height: 900 });
  const tables = structuredClone(fixtureTables);
  const initial = ['Travail', 'Équipement', 'Mouvement interne', 'Autre'];
  tables.categories = initial.map((name, i) => ({ id: 'synthetic-cat-' + i, user_id: fixtureUser, name, color: '#123456', sort_order: (i + 1) * 10 }));
  tables.transactions = tables.transactions.slice(0, 3).map(t => ({ ...t, category: 'Autre' }));
  await installConnectedFixture(page, baseURL, { tables });
  await page.addInitScript(user => {
    localStorage.setItem('tb_lang_v1', 'fr');
    localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1');
  }, fixtureUser);
  const writes = [];
  await page.route(url => url.origin === projectOrigin && url.pathname === '/rest/v1/categories', async route => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    const params = new URL(route.request().url()).searchParams;
    const row = tables.categories.find(c => params.get('id') === 'eq.' + c.id && params.get('user_id') === 'eq.' + c.user_id);
    if (!row) return route.fulfill({ status: 403 });
    const data = route.request().postDataJSON();
    writes.push(Object.keys(data).sort());
    Object.assign(row, data);
    return route.fulfill({ status: 204 });
  });
  const openCategories = async () => {
    await page.goto('/');
    await expect(page.locator('#tb-boot-overlay')).toHaveCount(0);
    if (mobile) await page.locator('#tb-mobile-nav-toggle').click();
    await page.locator('#tab-settings').click();
    const button = page.locator('#cat-sort-az');
    if (!(await button.isVisible())) {
      await page.locator('.tb-settings-card--categories').locator('.tb-settings-panel-head').click();
    }
    await expect(button).toBeVisible();
    return button;
  };
  const names = page.locator('#cat-list .tb-category-name');
  const button = await openCategories();
  await expect(names).toHaveText(initial);
  await button.click();
  await expect(names).toHaveText(['Autre', 'Équipement', 'Mouvement interne', 'Travail']);
  expect(writes).toEqual([['sort_order', 'updated_at'], ['sort_order', 'updated_at']]);
  await openCategories();
  await expect(names).toHaveText(['Autre', 'Équipement', 'Mouvement interne', 'Travail']);
  await page.evaluate(() => window.applyTheme('dark'));
  await expect(page.locator('body')).toHaveClass(/theme-dark/);
  await expect(button).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
});
