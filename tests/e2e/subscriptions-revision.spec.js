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
      let blockMainRemoval = true;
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
          if (name === 'delete_subscription_keep_paid') {
            if (body.p_rule_id === rid && blockMainRemoval) return { error: { code: '23503' } };
            serverRules = serverRules.filter(row => row.id !== body.p_rule_id);
            window.state.transactions = window.state.transactions.flatMap(row => row.recurringRuleId !== body.p_rule_id
              ? [row] : row.payNow ? [{ ...row, recurringRuleId: null, generatedByRule: false }] : []);
          } else if (body.p_action === 'close') {
            blockMainRemoval = false;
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
    await expect(page.getByRole('status')).toContainText('Abonnement supprimé');
    expect(await page.evaluate(() => window.lastSubscriptionCall)).toMatchObject({ name: 'delete_subscription_keep_paid', body: { p_rule_id: 'fa9671fd-0b9e-469e-b463-8f0220385137' } });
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
    await page.locator('nav [data-subscription-tab=rules]').click();
    let confirmation;
    page.once('dialog', dialog => { confirmation = dialog.message(); return dialog.dismiss(); });
    await recurring.locator('[data-rr-act=delete]').click();
    expect(confirmation).toContain('Les transactions déjà payées resteront');
    await expect(recurring).toBeVisible();
    page.once('dialog', dialog => dialog.accept());
    await recurring.locator('[data-rr-act=delete]').click();
    await expect(recurring).toHaveCount(0);
    expect(await page.evaluate(() => window.state.transactions.find(row => row.id === 'paid-row'))).toMatchObject({recurringRuleId:null, amount:50, payNow:true});
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test('edits subscription allocation with cash date unchanged and saves the rule through v4', async ({page},info) => {
  await page.route('**/subscription-spread',route=>route.fulfill({contentType:'text/html;charset=utf-8',body:`<!doctype html><html lang="fr"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${styles}</style><main id="subscriptions-root"></main></html>`}));
  await page.goto('/subscription-spread');
  await page.addStyleTag({url:'/src/ui/premium-theme.css'});
  await page.evaluate(async () => {
    const {createModal}=await import('/src/ui/components.js');
    const subscriptionView=await import('/src/features/subscriptions/subscriptionView.js');
    const recurringRules=await import('/src/core/recurringRules.js');
    const subscriptionRules=await import('/src/core/subscriptionRules.js');
    const id='7213034b-6d9a-4fe1-887f-2e62eb7571f1';
    window.demoRule={id,label:'Loyer fictif',trackingOnly:false,type:'expense',amount:600,currency:'EUR',
      walletId:'w',category:'Logement',ruleType:'monthly',startDate:'2026-12-05',nextDueAt:'2026-12-05',budgetSpreadMode:'month'};
    Object.assign(window,{
      UI:{createModal,subscriptionView},Core:{recurringRules,subscriptionRules},tbGetLang:()=> 'fr',
      escapeHTML:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),
      _tbISO:()=> '2026-11-30',_tbToastOk:s=>{window.lastToast=s;},
      _tbGetSB:()=>({rpc:async(name,args)=>{window.savedSpread={name,args};return {data:id};}}),
      state:{activeTravelId:'x',travels:[{id:'x'}],period:{baseCurrency:'EUR'},user:{baseCurrency:'EUR'},
        periods:[{id:'dec',travelId:'x',start:'2026-12-01',end:'2026-12-31'}],
        wallets:[{id:'w',travelId:'x',currency:'EUR'}],categories:['Logement'],transactions:[],recurringRules:[]},
    });
  });
  await page.addScriptTag({url:'/legacy/js/15_recurring_rules_ui.js'});
  await page.evaluate(()=>window.openRecurringRuleModal(window.demoRule));
  const dialog=page.getByRole('dialog'), spread=dialog.getByLabel('Répartition dans le budget');
  const preview=dialog.locator('#rr-spread-preview');
  await expect(spread).toHaveValue('month');
  await expect(preview).toContainText('2026-12-01 au 2026-12-31');
  await spread.selectOption('week');
  await expect(preview).toContainText('2026-12-05 au 2026-12-05');
  await expect(preview).toContainText('Période budget incomplète');
  await spread.selectOption('around');
  await dialog.getByLabel('Jours avant').fill('2');
  await dialog.getByLabel('Jours après').fill('3');
  await expect(preview).toContainText('Paiement le 2026-12-05');
  await expect(preview).toContainText('2026-12-03 au 2026-12-08');
  await expect(preview).toContainText(/100,00\s*€/);
  await dialog.locator('[data-tb-recurring-modal-action="1"]').click();
  await expect(dialog).toBeHidden();
  expect(await page.evaluate(()=>window.savedSpread)).toMatchObject({
    name:'save_subscription_rule_v4',args:{p_start_date:'2026-12-05',p_amount:600,p_budget_spread_mode:'around',p_budget_spread_before:2,p_budget_spread_after:3},
  });
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(info.project.use.viewport.width);
});
