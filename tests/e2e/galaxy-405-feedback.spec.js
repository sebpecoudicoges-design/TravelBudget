import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block' });

async function bootMobile(page, baseURL, width) {
  await page.setViewportSize({ width, height: 900 });
  const tables = structuredClone(fixtureTables);
  tables.profiles[0].role = 'test';
  tables.transactions = tables.transactions.slice(0, 1);
  tables.document_folders = [{ id: 'invoice-folder', user_id: fixtureUser, name: 'Factures', parent_id: null }];
  tables.transaction_documents = [];
  tables.documents = [];
  await installConnectedFixture(page, baseURL, { tables });
  await page.routeWebSocket(url => url.origin === baseURL.replace('http', 'ws'), ws => ws.connectToServer());
  await page.addInitScript(user => {
    localStorage.setItem('tb_lang_v1', 'en');
    localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1');
    window.Capacitor = { getPlatform: () => 'android', Plugins: { App: { getInfo: async () => ({ id: 'fr.pecloud.travelbudget', version: '10.5.405' }) } } };
  }, fixtureUser);
  await page.goto('/');
  await expect(page.locator('#tb-mobile-nav-toggle')).toBeEnabled({ timeout: 20_000 });
  await expect(page.locator('#kpiRangeApply')).toHaveText('Apply');
  const tab = async name => {
    await page.locator('#tb-mobile-nav-toggle').click();
    await page.locator('#tb-app-navigation #tab-' + name).click();
  };
  return tab;
}

for (const width of [320, 390]) {
  test('Galaxy controls stay translated and visible at ' + width + ' px', async ({ page, baseURL }) => {
    const tab = await bootMobile(page, baseURL, width);
    await tab('transactions');
    const shortcuts = page.locator('[data-tx-shortcuts] button');
    await expect(shortcuts.first()).toHaveText('Today');
    const from = page.locator('#f-from');
    await from.fill('2026-10-01');
    await page.locator('#tbLangEs').click();
    await expect(shortcuts).toHaveText(['Hoy', '7 días', 'Viaje', 'Todas', 'Pagadas', 'Por pagar', 'Todos']);
    await expect(from).toHaveValue('2026-10-01');
    const header = page.locator('.top-actions > button:visible');
    await expect(header).toHaveText(['Tema', 'Tipos de cambio', 'Salir']);
    const actions = page.locator('#tx-list .tx-actions').first();
    const remove = actions.getByRole('button', { name: 'Eliminar', exact: true });
    await expect(remove).toBeVisible();
    expect(await actions.evaluate(el => ({
      fits: el.scrollWidth <= el.clientWidth + 1 && [...el.querySelectorAll('button')].every(button => button.getBoundingClientRect().right <= el.getBoundingClientRect().right + 1),
      mask: getComputedStyle(el).maskImage,
    }))).toEqual({ fits: true, mask: 'none' });
    await tab('dashboard');
    await expect(page.locator('#kpiRangeApply')).toHaveText('Aplicar');
    await page.locator('#tbLangFr').click();
    await expect(page.locator('#kpiRangeApply')).toHaveText('Appliquer');
    await tab('transactions');
    await expect(shortcuts).toHaveText(["Aujourd'hui", '7 jours', 'Voyage', 'Tout', 'Payé', 'À payer', 'Tous']);
    await expect(header).toHaveText(['Thème', 'Taux', 'Sortir']);
  });
}

test('a pending receipt upload cannot be started twice and recovers after failure', async ({ page, baseURL }) => {
  const tab = await bootMobile(page, baseURL, 390);
  await tab('transactions');
  await page.evaluate(() => {
    window.__qaUploadCount = 0;
    window.tbWritePersonalDocument = () => {
      window.__qaUploadCount++;
      return new Promise(resolve => {
        window.__qaFailUpload = () => resolve({ error: new Error('Simulated connection loss') });
      });
    };
  });
  await page.locator('[data-tx-doc-btn]').first().click();
  const modal = page.locator('#tb-tx-doc-modal');
  const upload = modal.locator('#tb-tx-doc-upload-btn');
  await expect(upload).toBeEnabled();
  await modal.locator('input[type=file]').setInputFiles({ name: 'test.pdf', mimeType: 'application/pdf', buffer: Buffer.from('synthetic receipt') });
  await expect(modal.getByRole('status')).toContainText('Keep this screen open');
  await expect(upload).toBeDisabled();
  await expect.poll(() => page.evaluate(() => window.__qaUploadCount)).toBe(1);
  await page.evaluate(() => window.__qaFailUpload());
  await expect(modal.getByRole('status')).toHaveText('Simulated connection loss');
  await expect(upload).toBeEnabled();
});
