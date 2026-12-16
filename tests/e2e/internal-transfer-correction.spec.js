import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block' });
for (const [width, theme] of [[390, 'dark'], [1440, 'light']]) {
  test(`linked internal transfer can be reviewed and corrected at ${width}px in ${theme}`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 660 });
    const tables = structuredClone(fixtureTables);
    tables.settings[0].theme = theme;
    const w = tables.wallets[0];
    w.name = 'Compte EUR';
    tables.wallets.push({ ...w, id: 'cash', name: 'Espèces XPF', currency: 'XPF', type: 'cash' });
    const meta = { ...tables.transactions[1], label: 'Retrait test', category: 'Mouvement interne',
      internal_transfer_id: 'transfer-test', out_of_budget: true, affects_budget: false };
    tables.transactions = [
      { ...meta, id: 'transfer-debit', amount: 167.9 },
      { ...meta, id: 'transfer-credit', type: 'income', wallet_id: 'cash', currency: 'XPF', amount: 20000 },
      { ...meta, id: 'transfer-fee', amount: .3, pay_now: false, out_of_budget: false, affects_budget: true },
    ];
    tables.wallet_transfers = [{ id: 'transfer-test', from_wallet_id: w.id, to_wallet_id: 'cash',
      from_amount: 167.90, to_amount: 20000, from_currency: 'EUR', to_currency: 'XPF',
      fee_enabled: true, fee_amount: .3, fee_currency: 'EUR', transfer_date: '2026-10-02', updated_at: '2026-10-02T05:00:00Z' }];
    tables.transaction_documents = [];
    await installConnectedFixture(page, baseURL, { tables });
    await page.addInitScript(user => {
      localStorage.setItem('tb_lang_v1', 'fr');
      localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1');
    }, fixtureUser);
    const calls = [];
    await page.route('**/rest/v1/rpc/correct_wallet_transfer_v1', async route => {
      const payload = route.request().postDataJSON();
      calls.push(payload);
      if (!payload.p_preview) {
        tables.transactions[0].amount = payload.p_from_amount;
        tables.transactions.pop();
      }
      await route.fulfill({ json: { fee: 0, feeCurrency: 'EUR' } });
    });
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => window.__TB_BOOT_COMPLETED__ === true && !window.__TB_AUTH_TRANSITION_ACTIVE__)).toBe(true);
    await expect(page.locator('body')).toHaveClass(new RegExp('theme-' + theme));
    if (width < 600) await page.locator('#tb-mobile-nav-toggle').click();
    await page.locator('#tab-transactions').click();
    await page.locator('#f-wallet').selectOption(w.id);
    const row = page.locator('[data-tx-id="transfer-debit"]');
    await expect(page.locator('[data-tx-id="transfer-credit"]')).toHaveCount(0);
    await expect(row).toContainText('Compte EUR → Espèces XPF');
    await expect(row.locator('button[onclick*="openTxEditModal"]')).toHaveCount(0);
    await row.getByRole('button', { name: 'Voir le transfert' }).click();
    const dialog = page.getByRole('dialog', { name: 'Transfert interne' });
    await expect(dialog).toContainText('Espèces XPF');
    await dialog.getByRole('button', { name: 'Remplacer le transfert' }).click();
    await expect(dialog.getByLabel('Montant reçu')).toHaveValue('20000');
    await dialog.getByLabel('Montant débité').fill('167.60');
    await dialog.getByRole('button', { name: 'Calculer l’aperçu' }).click();
    await expect(dialog).toContainText('Nouveaux frais estimés');
    expect(calls).toHaveLength(1);
    await dialog.getByLabel('Montant débité').fill('167.61');
    await expect(dialog.getByRole('button', { name: 'Confirmer le remplacement' })).toHaveCount(0);
    await dialog.getByLabel('Montant débité').fill('167.60');
    await dialog.getByRole('button', { name: 'Calculer l’aperçu' }).click();
    await dialog.getByRole('button', { name: 'Confirmer le remplacement' }).click();
    await expect(dialog).toHaveCount(0);
    expect(calls.map(p => p.p_preview)).toEqual([true, true, false]);
    expect(calls.at(-1)).toMatchObject({ p_from_amount: 167.60, p_to_amount: 20000, p_expected_fee: 0 });
    await expect(row).toContainText('167,60');
  });
}
