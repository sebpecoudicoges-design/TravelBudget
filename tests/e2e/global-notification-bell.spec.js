import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture, projectOrigin } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block' });

for (const [width, theme] of [[1440, 'light'], [390, 'dark']]) {
  test(`global bell and unobstructed quick actions at ${width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize({width, height: 850});
    const tables = structuredClone(fixtureTables);
    tables.transactions = tables.transactions.slice(0, 3);
    tables.inbox_items = [];
    tables.settings[0].theme = theme;
    await installConnectedFixture(page, baseURL, { tables });
    await page.route(url => url.origin === projectOrigin && url.pathname === '/rest/v1/rpc/list_my_announcements',
      route => route.fulfill({json:[]}));
    await page.addInitScript(user => {
      localStorage.setItem('tb_lang_v1', 'fr');
      localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1');
    }, fixtureUser);
    await page.goto('/');
    const bell = page.getByRole('button', { name: 'Notifications', exact: true });
    const panel = page.locator('#tb-notification-panel');
    const dot = page.locator('.tb-notification-dot');
    await expect(bell).toBeVisible();
    await expect(page.locator('body')).toHaveAttribute('data-tb-view', 'dashboard');
    await expect(page.locator('body')).toHaveClass(new RegExp('theme-' + theme));
    await expect(dot).toBeHidden();
    await expect(panel).toBeHidden();
    await bell.click();
    await expect(panel).toHaveText('Aucune notification.');
    await expect(bell).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(bell).toBeFocused();

    if (width === 390) await page.locator('#tb-mobile-nav-toggle').click();
    await page.locator('#tab-transactions').click();
    await expect(bell).toBeVisible();

    await page.evaluate(() => window.tbSetNotificationBucket('test', [
      { id:'test-bell', title:'Test notification', body:'Message de test', view:'dashboard' },
    ]));
    await expect(dot).toHaveText('1');
    await expect(dot).toBeVisible();
    await page.getByRole('button', { name: 'Notifications (1)', exact:true }).click();
    await panel.getByRole('button', { name:'Test notification Message de test' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-tb-view', 'dashboard');
    await expect(panel).toBeHidden();
    await expect(dot).toBeHidden();
    await expect(bell).toBeVisible();

    if (width === 390) {
      await page.evaluate(() => document.body.classList.add('tb-capacitor-app'));
      const add = page.locator('#tb-mobile-add-transaction');
      const aide = page.locator('#tb-assist-btn');
      await expect(add).toBeVisible();
      await expect(aide).toBeVisible();
      const assistant = await aide.boundingBox();
      const transaction = await add.boundingBox();
      expect(transaction.y - (assistant.y + assistant.height)).toBeGreaterThanOrEqual(6);
      await aide.click();
      await expect(page.locator('#tb-assist-panel')).toBeVisible();
      await page.locator('#tb-assist-close').click();
      await add.click();
      await expect(page.locator('#tb-transaction-modal').getByRole('dialog')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    }
    await page.evaluate(() => document.body.classList.add('tb-auth-visible'));
    await expect(bell).toBeHidden();
  });
}
