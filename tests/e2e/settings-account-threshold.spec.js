import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block', locale: 'fr-FR' });
const key = 'travelbudget_cashflow_threshold_eur_v1';

for (const [width, dark] of [[1440, false], [390, true]]) {
  test(`Account actions align and guided threshold is only saved on confirmation (${width}px)`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 850 });
    const settings = { ...fixtureTables.settings[0] };
    const profile = { ...fixtureTables.profiles[0], role: 'test' };
    await installConnectedFixture(page, baseURL, { tables: { ...fixtureTables, settings: [settings], profiles: [profile] } });
    await page.route('**/rest/v1/settings?*', route => {
      if (route.request().method() !== 'PATCH') return route.fallback();
      expect(new URL(route.request().url()).searchParams.get('user_id')).toBe('eq.' + fixtureUser);
      Object.assign(settings, route.request().postDataJSON());
      return route.fulfill({ json: settings });
    });
    await page.addInitScript(key => localStorage.setItem(key, '500'), key);
    await page.goto('/index.html?premiers-pas=configuration');
    const dialog = page.getByRole('dialog', { name: '1 sur 2 · Ton compte' });
    const currency = dialog.getByLabel('Devise de base du compte');
    const threshold = dialog.getByRole('spinbutton', { name: /Seuil courbe trésorerie/ });
    await expect(threshold).toHaveValue('500');
    await page.evaluate(dark => {
      document.body.classList.toggle('theme-dark', dark);
      window.safeFxConvert = (amount, from, to) => from === to ? amount : null;
    }, dark);
    await threshold.fill('400');
    await currency.selectOption('AUD');
    await expect(dialog.locator('#tb-guided-threshold-unit')).toHaveText('EUR');
    await expect(threshold).toHaveValue('400');
    await currency.selectOption('EUR');
    await threshold.fill('500');
    await currency.selectOption('AUD');
    await expect(dialog.locator('#tb-guided-threshold-unit')).toHaveText('AUD');
    await expect(threshold).toHaveValue('');
    await threshold.fill('800');
    await dialog.getByRole('button', { name: 'Enregistrer sur mon compte' }).click();
    await expect(dialog.getByRole('status')).toHaveText('Taux de change indisponible. Le seuil n’a pas été modifié.');
    expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe('500');
    await page.evaluate(() => {
      window.safeFxConvert = (amount, from, to) => from === to ? amount : from === 'EUR' ? amount * 2 : amount / 2;
    });
    await dialog.getByRole('button', { name: 'Enregistrer sur mon compte' }).click();
    await expect(page.getByRole('dialog', { name: '2 sur 2 · Tes voyages' })).toBeVisible();
    expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe('400');
    await page.getByRole('button', { name: 'Terminer', exact: true }).click();
    const box = page.locator('#tb-account-box');
    const header = page.locator('#tb-account-card .tb-settings-panel-head');
    if (!await box.isVisible()) await header.click();
    const grid = box.locator('.tb-settings-account-grid');
    await expect(grid.locator('#tb-user-cfthr')).toBeVisible();
    await expect(grid.locator('#tb-user-cfthr')).toHaveValue('800');
    await expect(grid.locator('#tb-user-cfthr-unit')).toHaveText('AUD');
    await expect(box.locator('.tb-settings-account-savebar').getByRole('button')).toHaveText('Enregistrer');
    await expect(box).not.toContainText('Tout enregistrer');
    await expect(box.locator('.tb-settings-account-danger #tb-user-delete-account')).toBeVisible();
    const actions = box.locator('.tb-settings-account-tools > .btn');
    await expect(actions).toHaveCount(3);
    const geometry = await actions.evaluateAll(nodes => nodes.map(el => ({ ...el.getBoundingClientRect().toJSON(), display: getComputedStyle(el).display, align: getComputedStyle(el).alignItems })));
    expect(geometry.every(action => action.right <= width && action.align === 'center' && ['flex', 'inline-flex'].includes(action.display) && action.height >= 44)).toBe(true);
    if (width === 1440) expect(new Set(geometry.map(action => action.top)).size).toBe(1);
    else expect(new Set(geometry.map(action => action.width)).size).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
