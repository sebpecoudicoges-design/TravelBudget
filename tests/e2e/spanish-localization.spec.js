import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block' });

for (const { width, dark } of [{ width: 1440, dark: false }, { width: 390, dark: true }]) {
  test('Spanish navigation and financial dialogs at ' + width + ' px', async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 900 });
    const tables = structuredClone(fixtureTables);
    tables.profiles[0].role = 'test';
    await installConnectedFixture(page, baseURL, { tables });
    await page.routeWebSocket(url => url.origin === baseURL.replace('http', 'ws'), ws => ws.connectToServer());
    await page.addInitScript(user => {
      localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1');
    }, fixtureUser);
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => window.__TB_BOOT_COMPLETED__ === true)).toBe(true);
    await page.evaluate(dark => document.body.classList.toggle('theme-dark', dark), dark);
    // The Settings selector shares the same bound control on every layout.
    const nav = page.locator('#tb-app-navigation');
    if (width === 390) {
      const menu = page.locator('#tb-mobile-nav-toggle');
      await expect(menu).toBeEnabled({ timeout: 20_000 });
      if (await menu.getAttribute('aria-expanded') !== 'true') await menu.click();
    }
    await nav.locator('#tab-settings').click();
    const language = page.locator('#tbSettingsLanguage');
    await language.selectOption('es');
    await expect(language).toHaveValue('es');
    await expect(page.locator('#tbSettingsLanguageFlag')).toHaveAttribute('src', '/flag-es.svg');
    await expect(page.locator('label[for="tbSettingsLanguage"] span')).toHaveText('Idioma');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('tb_lang_v1'))).toBe('es');
    if (width === 390) await page.locator('#tb-mobile-nav-toggle').click();
    await expect(nav.locator('#tab-transactions .tab-label')).toHaveText('Transacciones');
    await nav.locator('#tab-dashboard').click();
    await page.locator('[data-dashboard-action="create-wallet"]').click();
    const wallet = page.getByRole('dialog', { name: 'Crear una cartera' });
    await expect(wallet.getByLabel('Saldo inicial')).toBeVisible();
    await wallet.getByRole('button', { name: 'Cancelar' }).click();
    await page.locator('[data-dashboard-action="add-transaction"]').click();
    const transaction = page.locator('#tb-transaction-modal');
    await expect(transaction).toContainText('Nueva transacción');
    await expect(transaction).toContainText('Importe');
    await expect(transaction.getByRole('button', { name: 'Guardar' })).toBeVisible();
    await transaction.locator('[data-tx-cancel]').click();
    const go = async name => {
      if (width === 390) {
        const menu = page.locator('#tb-mobile-nav-toggle');
        if (await menu.getAttribute('aria-expanded') !== 'true') await menu.click();
      }
      await nav.locator('#tab-' + name).click();
    };
    await go('documents');
    const docs = page.locator('#documents-root');
    await expect(docs.getByRole('heading', { name: 'Documentos', exact: true })).toBeVisible();
    await expect(docs).toContainText('Archivo de documentos');
    await go('assets');
    await expect(page.locator('#assets-root').getByRole('heading', { name: 'Patrimonio', exact: true })).toBeVisible();
    await expect(page.locator('#assets-root').getByRole('button', { name: '+ Añadir inversión' })).toBeVisible();
  });
}
