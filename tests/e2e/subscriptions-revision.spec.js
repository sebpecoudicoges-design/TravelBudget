import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const styles = [...fs.readFileSync('index.html', 'utf8').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(match => match[1]).join('\n');

for (const width of [1440, 390]) for (const dark of [false, true]) {
  test(`subscription filters, monthly FX and closure at ${width}, dark=${dark}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/subscriptions-fixture', route => route.fulfill({
      contentType: 'text/html',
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
      const tx = { recurringRuleId: rid, type: 'expense', currency: 'AUD', generatedByRule: true, amount: 50 };
      Object.assign(window, {
        UI: { subscriptionView: view }, Core: { subscriptionRules, fxRules },
        state: { user: { baseCurrency: 'EUR' }, period: { baseCurrency: 'NZD', start: '2026-11-01', end: '2026-12-31' }, recurringRules: [rule], transactions: [
          { ...tx, id: 'paid-row', occurrenceDate: '2026-11-10', paidAt: '2026-11-11T10:00:00Z', payNow: true },
          { ...tx, id: 'open-row', occurrenceDate: '2026-12-10', payNow: false },
        ] },
        fxGetEurRates: () => ({ AUD: 2, NZD: 3 }),
        tbSubscriptionLifecycleAvailable: true, _tbISO: () => '2026-11-26', safeCall: (_label, fn) => fn(),
        _tbGetSB: () => ({ rpc: async (name, body) => {
          window.lastSubscriptionCall = { name, body };
          rule.closedAt = '2026-11-26';
          rule.isActive = false;
          window.state.transactions = window.state.transactions.filter(row => row.payNow);
          return {};
        } }),
      });
    });
    await page.addScriptTag({ url: '/legacy/js/15_recurring_rules_ui.js' });
    await page.evaluate(() => window.renderRecurringRules());
    await expect(page.locator('[data-subscription-tab=associations]')).toHaveCount(0);
    await expect(page.locator('.tb-subscription-flow--expense')).toContainText(/25,00\s*€/);
    await page.locator('#subscriptions-month').selectOption('2026-12');
    await expect(page.locator('.tb-subscription-flow--balance')).toContainText(/0,00\s*€/);
    await page.locator('nav [data-subscription-tab=occurrences]').click();
    await expect(page.locator('#subscriptions-payment')).toHaveValue('unpaid');
    await expect(page.locator('[data-subscription-open-transaction=open-row]')).toHaveCount(1);
    await expect(page.locator('[data-subscription-open-transaction=paid-row]')).toHaveCount(0);
    await page.locator('#subscriptions-payment').selectOption('paid');
    await expect(page.locator('[data-subscription-open-transaction=paid-row]')).toHaveCount(1);
    await page.locator('#subscriptions-payment').selectOption('all');
    await expect(page.locator('[data-subscription-open-transaction]')).toHaveCount(2);
    await page.locator('nav [data-subscription-tab=rules]').click();
    await expect(page.locator('[data-rr-act=delete]')).toBeVisible();
    page.once('dialog', dialog => dialog.accept());
    await page.locator('[data-rr-act=close]').click();
    await expect(page.locator('[data-rr-card]')).toContainText('Clôturée');
    await expect(page.locator('[data-rr-act=resume]')).toHaveCount(0);
    expect(await page.evaluate(() => window.lastSubscriptionCall)).toMatchObject({ name: 'manage_subscription_lifecycle', body: { p_action: 'close' } });
    await page.locator('nav [data-subscription-tab=occurrences]').click();
    await expect(page.locator('#subscriptions-payment')).toHaveValue('unpaid');
    await page.locator('#subscriptions-payment').selectOption('paid');
    await expect(page.locator('[data-subscription-open-transaction=paid-row]')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
