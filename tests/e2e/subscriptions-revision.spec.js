import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const styles = [...fs.readFileSync('index.html', 'utf8').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(match => match[1]).join('\n');

for (const width of [1440, 390]) for (const dark of [false, true]) {
  test(`subscription filters, monthly FX and closure at ${width}, dark=${dark}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/subscriptions-fixture', route => route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<html lang="fr"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${styles}</style><body class="${dark ? 'theme-dark' : ''}"><main id="subscriptions-root"></main></body></html>`,
    }));
    await page.goto('/subscriptions-fixture');
    await page.addStyleTag({ url: '/src/ui/premium-theme.css' });
    await page.evaluate(async () => {
      const view = await import('/src/features/subscriptions/subscriptionView.js');
      const subscriptionRules = await import('/src/core/subscriptionRules.js');
      const fxRules = await import('/src/core/fxRules.js');
      const rid = '7213034b-6d9a-4fe1-887f-2e62eb7571f1';
      const rule = { id: rid, label: 'Forfait', type: 'expense', currency: 'AUD', amount: 50 };
      const emptyRuleId = 'fa9671fd-0b9e-469e-b463-8f0220385137';
      const archivedRuleId = 'dcd42ec3-cdd0-4b06-bd26-cf317450a1be';
      let serverRules = [
        rule,
        { id: emptyRuleId, label: 'Fiche vide', type: 'expense', currency: 'AUD', amount: 50 },
        { id: archivedRuleId, label: 'Historique archivé', type: 'expense', currency: 'AUD', amount: 50, archived: true, isActive: false },
      ];
      const tx = { recurringRuleId: rid, type: 'expense', currency: 'AUD', generatedByRule: true, amount: 50 };
      Object.assign(window, {
        UI: { subscriptionView: view }, Core: { subscriptionRules, fxRules },
        state: { user: { baseCurrency: 'EUR' }, period: { baseCurrency: 'NZD', start: '2026-11-01', end: '2026-12-31' }, recurringRules: serverRules.map(row => ({ ...row })), transactions: [
          { ...tx, id: 'paid-row', occurrenceDate: '2026-11-10', paidAt: '2026-11-11T10:00:00Z', payNow: true },
          { ...tx, id: 'open-row', occurrenceDate: '2026-12-10', payNow: false },
          { ...tx, id: 'archived-row', recurringRuleId: archivedRuleId, amount: 1500, occurrenceDate: '2026-11-24', payNow: true },
        ] },
        fxGetEurRates: () => ({ AUD: 2, NZD: 3 }),
        tbSubscriptionLifecycleAvailable: true, _tbISO: () => '2026-11-26', safeCall: (_label, fn) => fn(),
        refreshFromServer: async (opts) => {
          if (opts?.includeDeferredData) window.state.recurringRules = serverRules.map(row => ({ ...row }));
        },
        _tbGetSB: () => ({ rpc: async (name, body) => {
          window.lastSubscriptionCall = { name, body };
          if (body.p_action === 'delete') {
            if (body.p_rule_id === rid) return { error: { code: '23503' } };
            serverRules = serverRules.filter(row => row.id !== body.p_rule_id);
          } else if (body.p_action === 'close') {
            rule.closedAt = '2026-11-26';
            rule.isActive = false;
            window.state.transactions = window.state.transactions.filter(row => row.payNow);
          }
          return {};
        } }),
      });
    });
    await page.addScriptTag({ url: '/legacy/js/15_recurring_rules_ui.js' });
    await page.evaluate(() => window.renderRecurringRules());
    await expect(page.locator('[data-subscription-tab=associations]')).toHaveCount(0);
    await expect(page.locator('.tb-subscription-flow--expense')).toContainText(/25,00\s*€/);
    await expect(page.locator('[data-subscription-insight]').filter({ hasText: 'Historique archivé' })).toHaveCount(0);
    await expect(page.locator('[data-subscription-occurrence=archived-row]')).toHaveCount(0);
    await expect(page.locator('[data-subscription-occurrence=paid-row]')).toBeVisible();
    await page.locator('#subscriptions-month').selectOption('2026-12');
    await expect(page.locator('.tb-subscription-flow--balance')).toContainText(/0,00\s*€/);
    await expect(page.locator('[data-subscription-occurrence=open-row]')).toBeVisible();
    await expect(page.locator('[data-subscription-occurrence=paid-row]')).toHaveCount(0);
    await page.locator('nav [data-subscription-tab=occurrences]').click();
    await expect(page.locator('#subscriptions-payment')).toHaveValue('unpaid');
    await expect(page.locator('[data-subscription-open-transaction=open-row]')).toHaveCount(1);
    await expect(page.locator('[data-subscription-open-transaction=paid-row]')).toHaveCount(0);
    await page.locator('#subscriptions-payment').selectOption('paid');
    await expect(page.locator('[data-subscription-open-transaction=paid-row]')).toHaveCount(1);
    await page.locator('#subscriptions-payment').selectOption('all');
    await expect(page.locator('[data-subscription-open-transaction]')).toHaveCount(3);
    await page.locator('nav [data-subscription-tab=rules]').click();
    const recurring = page.locator('[data-rr-card]').filter({ hasText: 'Forfait' });
    const empty = page.locator('[data-rr-card]').filter({ hasText: 'Fiche vide' });
    page.once('dialog', dialog => dialog.accept());
    await recurring.locator('[data-rr-act=delete]').click();
    await expect(page.getByRole('alert')).toContainText('Rien n’a été supprimé');
    await expect(recurring).toBeVisible();
    page.once('dialog', dialog => dialog.accept());
    await empty.locator('[data-rr-act=delete]').click();
    await expect(page.getByRole('status')).toContainText('Règle supprimée');
    await expect(empty).toHaveCount(0);
    page.once('dialog', dialog => dialog.accept());
    await recurring.locator('[data-rr-act=close]').click();
    const closedGroup = page.locator('[data-subscription-group=closed]');
    await expect(closedGroup).toHaveAttribute('open', '');
    await expect(closedGroup.locator('[data-rr-card]')).toContainText('Clôturée');
    await expect(page.locator('[data-rr-act=resume]')).toHaveCount(0);
    expect(await page.evaluate(() => window.lastSubscriptionCall)).toMatchObject({ name: 'manage_subscription_lifecycle', body: { p_action: 'close' } });
    await closedGroup.locator('[data-rr-act=detail]').click();
    await expect(page.locator('[data-subscription-detail-panel]')).toContainText('Forfait');
    await page.locator('nav [data-subscription-tab=overview]').click();
    await expect(page.locator('[data-subscription-insight]')).toHaveCount(0);
    await page.locator('nav [data-subscription-tab=occurrences]').click();
    await expect(page.locator('#subscriptions-payment')).toHaveValue('unpaid');
    await page.locator('#subscriptions-payment').selectOption('paid');
    await expect(page.locator('[data-subscription-open-transaction=paid-row]')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
