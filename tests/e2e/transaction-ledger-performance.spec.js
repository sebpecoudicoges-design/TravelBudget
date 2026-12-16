import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block' });

for (const [width, theme] of [[390, 'dark'], [1440, 'light']]) {
  test(`long transaction history remains usable at ${width}px in ${theme}`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 850 });
    const tables = structuredClone(fixtureTables);
    tables.settings[0].theme = theme;
    tables.transaction_documents = [];
    await installConnectedFixture(page, baseURL, { tables });
    await page.addInitScript(user => {
      localStorage.setItem('tb_lang_v1', 'fr');
      localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1');
    }, fixtureUser);
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => window.__TB_BOOT_COMPLETED__ === true && !window.__TB_AUTH_TRANSITION_ACTIVE__)).toBe(true);
    await expect(page.locator('body')).toHaveClass(new RegExp('theme-' + theme));
    if (width < 600) await page.locator('#tb-mobile-nav-toggle').click();
    await page.locator('#tab-transactions').click();
    const rows = page.locator('#tx-list > [data-tx-id]');
    await expect(rows).toHaveCount(1200);
    await expect(page.locator('#tx-list')).toHaveClass(/tb-tx-long-list/);
    const query = page.locator('#f-q');
    await query.fill('Synthetic expense 11');
    await expect(query).toBeFocused();
    await expect(rows).toHaveCount(111);
    await expect(page.locator('#tx-list')).not.toHaveClass(/tb-tx-long-list/);
    await query.clear();
    await expect(rows).toHaveCount(1200);
    const edit = page.locator('[data-tx-id="synthetic-tx-27"] button[onclick*="openTxEditModal"]');
    await edit.focus();
    await expect(edit).toBeFocused();
    await page.keyboard.press('Enter');
    const modal = page.locator('#tb-transaction-modal');
    await expect(modal.locator('#m-label')).toHaveValue('Synthetic expense 27');
    await expect(modal.locator('#m-amount')).toHaveValue('1');
    await page.keyboard.press('Escape');
    await expect(modal).toHaveCount(0);
  });
}
