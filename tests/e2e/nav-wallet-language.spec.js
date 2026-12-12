import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block' });

for (const width of [1440, 390]) {
  test(`English-first navigation and wallet dialogs switch to French at ${width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 900 });
    const tables = structuredClone(fixtureTables);
    tables.profiles[0].role = 'test';
    await installConnectedFixture(page, baseURL, { tables });
    await page.routeWebSocket(url => url.origin === baseURL.replace('http', 'ws'), ws => ws.connectToServer());
    await page.addInitScript(user => {
      localStorage.setItem('tb_lang_v1', 'en');
      localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1');
    }, fixtureUser);
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => window.__TB_BOOT_COMPLETED__ === true)).toBe(true);
    await expect(page.locator('#tb-boot-overlay')).toHaveCount(0);
    const nav = page.locator('#tb-app-navigation');
    const menu = page.locator('#tb-mobile-nav-toggle');
    const checkNav = async (groups, recurring, inbox) => {
      if (width === 390) await menu.click();
      await expect(nav.locator('.tab-group-label')).toHaveText(groups);
      await expect(nav.locator('#tab-subscriptions .tab-label')).toHaveText(recurring);
      await expect(nav.locator('#tab-inbox .tab-label')).toHaveText(inbox);
      await expect(nav.locator('#tab-inbox use')).toHaveAttribute('href', '#tb-icon-inbox');
      if (width === 390) await page.keyboard.press('Escape');
    };
    await checkNav(['Overview', 'Finance', 'Daily life', 'Resources'], 'Subscriptions', 'Inbox');
    await expect(page.locator('#kpi .kpi-mini-title', { hasText: 'Sport logged' })).toBeVisible();
    await expect(page.locator('#kpi .kpi-mini-title', { hasText: 'Work logged' })).toBeVisible();
    const health = page.locator('#kpi .kpi-health-card');
    await expect(health).toContainText('Today’s overview');
    await expect(health).toContainText('Sleep');
    await expect(health).toContainText('Not logged');
    await expect(health).not.toContainText('Sommeil');
    await expect(page.locator('#cf-reset-zoom')).toHaveText('Reset zoom');

    const addTransaction = page.locator('.tb-wallet-actions').getByRole('button', { name: '+ Transaction', exact: true });
    await addTransaction.click();
    const transactionDialog = page.locator('#tb-transaction-modal');
    await expect(transactionDialog).toBeVisible();
    await expect(transactionDialog.locator('#m-type')).toHaveValue('expense');
    await expect(transactionDialog.locator('#m-wallet')).toHaveValue(tables.wallets[0].id);
    await expect(transactionDialog.locator('#m-amount')).toHaveValue('');
    await transactionDialog.locator('[data-tx-cancel]').click();
    await expect(transactionDialog).toHaveCount(0);

    const create = page.locator('[data-dashboard-action="create-wallet"]');
    await create.click();
    let dialog = page.getByRole('dialog', { name: 'Create a wallet' });
    await expect(dialog.getByLabel('Name', { exact: true })).toBeVisible();
    await expect(dialog.getByLabel('Currency')).toBeVisible();
    await expect(dialog.getByLabel('Opening balance')).toBeVisible();
    await expect(dialog.getByRole('option', { name: 'Cash', exact: true })).toHaveCount(1);
    await dialog.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(dialog).toContainText('Name is required.');
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    const walletMenu = page.locator('.wallet[data-wallet-id="'+tables.wallets[0].id+'"] .tb-wallet-manage');
    const edit = walletMenu.locator('[data-wallet-action="edit"]');
    async function openWalletEdit(name) {
      const target = page.getByRole('dialog', { name });
      await expect(async () => {
        if (await target.isVisible()) return;
        if (!await edit.isVisible()) await walletMenu.locator('summary').click({timeout:1200});
        await edit.click({timeout:1200});
        await expect(target).toBeVisible({timeout:1500});
      }).toPass({timeout:9000});
      return target;
    }
    dialog = await openWalletEdit('Edit wallet');
    await expect(dialog.getByLabel('Currency')).toBeDisabled();
    await expect(dialog.getByRole('option', { name: 'Bank', exact: true })).toHaveCount(1);
    await expect(dialog.getByRole('button', { name: 'Save' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    const language = page.locator('#tbHeaderLanguage');
    await expect(language.locator('option')).toHaveText(['Français', 'English', 'Español']);
    const switcher = page.locator('#tbHeaderLanguage + .tb-flag-menu');
    await switcher.getByRole('button', {name: /English/}).click();
    await switcher.getByRole('menuitemradio', {name: 'Français'}).click();
    await checkNav(['Vue d’ensemble', 'Finances', 'Quotidien', 'Ressources'], 'Abonnements', 'À traiter');
    await addTransaction.click();
    await expect(transactionDialog.locator('#m-label')).toHaveValue('');
    await transactionDialog.locator('[data-tx-cancel]').click();
    await expect(page.locator('#kpi .kpi-mini-title', { hasText: 'Sport fait' })).toBeVisible();
    await expect(health).toContainText('Suivi du jour');
    await expect(page.locator('#cf-reset-zoom')).toHaveText('Réinitialiser le zoom');
    await create.click();
    dialog = page.getByRole('dialog', { name: 'Créer un wallet' });
    await expect(dialog.getByLabel('Solde initial')).toBeVisible();
    await dialog.getByRole('button', { name: 'Annuler' }).click();
    dialog = await openWalletEdit('Modifier wallet');
    await expect(dialog.getByRole('button', { name: 'Enregistrer' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Annuler' }).click();
  });
}

for (const theme of ['light', 'dark']) for (const { width, lang, action } of [
  { width: 1440, lang: 'fr', action: 'click' },
  { width: 390, lang: 'en', action: 'keyboard' },
]) {
  test(`wallet preview opens the exact transaction at ${width}px (${action}, ${theme})`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 900 });
    const tables = structuredClone(fixtureTables);
    tables.profiles[0].role = 'test';
    tables.settings[0].theme = theme;
    const [first, second] = tables.transactions;
    tables.transactions = [
      { ...first, label: 'Wallet preview fixture', amount: 12.5 },
      { ...second, label: 'Wallet preview fixture', amount: 27.75 },
    ];
    await installConnectedFixture(page, baseURL, { tables });
    await page.routeWebSocket(url => url.origin === baseURL.replace('http', 'ws'), ws => ws.connectToServer());
    await page.addInitScript(({ lang, user }) => {
      localStorage.setItem('tb_lang_v1', lang);
      localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1');
    }, { lang, user: fixtureUser });
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => window.__TB_BOOT_COMPLETED__ === true)).toBe(true);
    await expect(page.locator('#tb-boot-overlay')).toHaveCount(0);
    await expect(page.locator('body')).toHaveClass(new RegExp('theme-' + theme + '\\b'));
    const rows = page.locator('#view-dashboard #wallets-list button[data-wallet-tx-id]');
    await expect(rows).toHaveCount(2);
    const target = page.locator(`#view-dashboard #wallets-list button[data-wallet-tx-id="${second.id}"]`);
    await expect(target).toHaveAttribute('data-wallet-tx-id', second.id);
    expect(await target.evaluate(row => {
      const bounds = row.getBoundingClientRect();
      const wallet = row.closest('.wallet-item').getBoundingClientRect();
      return bounds.width > 0 && bounds.height >= 44 &&
        bounds.left >= wallet.left && bounds.right <= wallet.right + 1 &&
        row.scrollWidth <= row.clientWidth + 1;
    })).toBe(true);
    await expect(target).toHaveAttribute('title', lang === 'fr' ? 'Ouvrir la transaction' : 'Open transaction');
    if (action === 'click') {
      await target.getByText('Wallet preview fixture', { exact: true }).click();
    } else {
      await target.focus();
      await page.keyboard.press('Enter');
    }
    const dialog = page.locator('#tb-transaction-modal');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('#m-label')).toHaveValue('Wallet preview fixture');
    await expect(dialog.locator('#m-amount')).toHaveValue('27.75');
    await expect(dialog.locator('#m-wallet')).toHaveValue(second.wallet_id);
    await expect(dialog.locator('[data-tx-save]')).toBeEnabled();
    await dialog.locator('[data-tx-cancel]').click();
    await expect(dialog).toHaveCount(0);
    await expect(target).toBeVisible();
  });
}

test('keeps the transaction form open without replaying an unconfirmed save', async ({ page, baseURL }) => {
  const tables = structuredClone(fixtureTables);
  tables.profiles[0].role = 'test';
  tables.transactions = tables.transactions.slice(0, 2);
  await installConnectedFixture(page, baseURL, { tables });
  await page.routeWebSocket(url => url.origin === baseURL.replace('http', 'ws'), ws => ws.connectToServer());
  await page.addInitScript(user => {
    localStorage.setItem('tb_lang_v1', 'en');
    localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1');
  }, fixtureUser);
  let saves = 0;
  await page.route('**/rest/v1/rpc/apply_transaction_v2', route => {
    saves += 1;
    return route.abort('failed');
  });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => window.__TB_BOOT_COMPLETED__ === true)).toBe(true);
  await page.locator('.tb-wallet-actions [data-dashboard-action="add-transaction"]').click();
  const dialog = page.locator('#tb-transaction-modal');
  await dialog.locator('#m-label').fill('Unconfirmed fixture');
  await dialog.locator('#m-amount').fill('42');
  await dialog.locator('[data-tx-save]').click();
  await expect(dialog.getByRole('alert')).toContainText('Save not confirmed.');
  await expect(dialog.locator('#m-label')).toHaveValue('Unconfirmed fixture');
  await expect(dialog.locator('#m-amount')).toHaveValue('42');
  await expect(page.locator('#tb-errorbox-sauvegarde')).toHaveCount(0);
  expect(saves).toBe(1);
});

for (const width of [1440, 390]) {
  test(`new transaction places the wallet immediately above the amount at ${width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 850 });
    const tables = structuredClone(fixtureTables);
    tables.wallets.push({
      ...tables.wallets[0],
      id: '20000000-0000-4000-8000-000000000002',
      name: 'Synthetic NZD wallet', currency: 'NZD',
    });
    await installConnectedFixture(page, baseURL, { tables });
    await page.routeWebSocket(url => url.origin === baseURL.replace('http', 'ws'), ws => ws.connectToServer());
    await page.addInitScript(user => {
      localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1');
    }, fixtureUser);
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => window.__TB_BOOT_COMPLETED__ === true)).toBe(true);
    if (width === 390) await page.evaluate(() => document.body.classList.add('theme-dark'));
    await page.locator('#wallets-create-actions [data-dashboard-action="add-transaction"]').click();
    const dialog = page.locator('#tb-transaction-modal');
    const wallet = dialog.locator('#m-wallet');
    const amount = dialog.locator('#m-amount');
    await expect(wallet).toBeFocused();
    const [walletBounds, amountBounds] = await Promise.all([wallet.boundingBox(), amount.boundingBox()]);
    expect(walletBounds.y + walletBounds.height).toBeLessThan(amountBounds.y);
    await wallet.selectOption(tables.wallets[1].id);
    await expect(dialog.locator('#tb-tx-quick-currency')).toHaveText('NZD');
    await page.keyboard.press('Tab');
    await expect(amount).toBeFocused();
    await amount.fill('42');
    await expect(dialog.locator('#m-category')).toBeVisible();
    await expect(dialog.locator('#m-subcategory')).toBeVisible();
    await expect(dialog.locator('.tb-tx-advanced')).not.toHaveAttribute('open', '');
    await expect(amount).toHaveValue('42');
    await dialog.locator('[data-tx-cancel]').click();
    await expect(dialog).toHaveCount(0);
  });
}
