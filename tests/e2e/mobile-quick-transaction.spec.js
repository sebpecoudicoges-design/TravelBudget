import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block' });

for (const [width, theme] of [[390, 'light'], [390, 'dark'], [1440, 'light']]) {
  test(`persistent transaction action at ${width}px in ${theme}`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 850 });
    const tables = structuredClone(fixtureTables);
    tables.settings[0].theme = theme;
    await installConnectedFixture(page, baseURL, { tables });
    await page.addInitScript(user => {
      localStorage.setItem('tb_lang_v1', 'es');
      localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1');
    }, fixtureUser);
    await page.goto('/');
    const button = page.locator('#tb-mobile-add-transaction');
    await expect.poll(() => page.evaluate(() => window.__TB_BOOT_COMPLETED__ === true && !window.__TB_AUTH_TRANSITION_ACTIVE__)).toBe(true);
    await expect(page.locator('body')).toHaveClass(new RegExp('theme-' + theme));
    if (width === 1440) {
      await expect(button).toBeHidden();
      return;
    }
    await expect(button).toHaveAccessibleName('+ Transacción');
    await expect(button).toBeVisible();
    const reportPosition = () => button.evaluate(el => {
      const box = el.getBoundingClientRect();
      return { right: window.innerWidth - box.right, bottom: window.innerHeight - box.bottom, height: box.height };
    });
    const start = await reportPosition();
    expect(start.right).toBeGreaterThanOrEqual(12);
    expect(start.bottom).toBeGreaterThanOrEqual(12);
    expect(start.height).toBeGreaterThanOrEqual(44);
    const menu = page.locator('#tb-mobile-nav-toggle');
    await menu.click();
    await expect(button).toBeHidden();
    await page.locator('#tab-transactions').click();
    await expect(button).toBeVisible();
    await page.evaluate(() => {
      document.querySelector('#view-transactions').style.minHeight = '2200px';
      window.scrollTo(0, 1000);
    });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
    expect(await reportPosition()).toEqual(start);
    await button.focus();
    await page.keyboard.press('Enter');
    const txModal = page.locator('#tb-transaction-modal');
    await expect(txModal.getByRole('dialog')).toBeVisible();
    await expect(txModal.locator('#m-type')).toHaveValue('expense');
    await expect(button).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(txModal).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect(page.locator('body')).toHaveAttribute('data-tb-view', 'transactions');
    await page.evaluate(() => {
      const documentPreview = document.createElement('div');
      documentPreview.className = 'tb-doc-preview-backdrop';
      document.body.append(documentPreview);
    });
    await expect(button).toBeHidden();
    await page.locator('.tb-doc-preview-backdrop').evaluate(el => el.remove());
    await expect(button).toBeVisible();
    await page.evaluate(() => {
      const app = document.querySelector('#app-root');
      app.removeAttribute('data-tb-nav-ready');
      document.body.classList.add('tb-auth-visible');
    });
    await expect(button).toBeHidden();
  });
}
