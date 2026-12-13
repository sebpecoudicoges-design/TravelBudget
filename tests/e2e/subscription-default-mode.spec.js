import { test, expect } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({serviceWorkers:'block',locale:'fr-FR'});

test('new subscriptions start automatic; the manual option and existing rules keep their behavior', async ({page,baseURL}) => {
  const tables = structuredClone(fixtureTables);
  tables.transactions = [];
  const wallet = tables.wallets[0];
  const manual = {id:'55555555-5555-4555-8555-555555555555',user_id:fixtureUser,travel_id:wallet.travel_id,wallet_id:wallet.id,label:'Suivi démo',tracking_only:true,type:'expense',amount:0,currency:'EUR',rule_type:'monthly',start_date:'2026-10-24',is_active:false,archived:false,created_at:'2026-10-24T00:00:00Z'};
  tables.recurring_rules = [manual];
  await installConnectedFixture(page,baseURL,{tables});
  await page.goto('/');
  await expect(page.locator('#tb-boot-overlay')).toBeHidden({timeout:20000});
  await page.evaluate(()=>window.showView('subscriptions'));
  await page.locator('#subscriptions-root nav [data-subscription-tab=rules]').click();
  await page.locator('#tb-recurring-add-btn').click();
  const mode = page.locator('#rr-tracking-mode'), fields=page.locator('#rr-automatic-fields');
  await expect(mode).toHaveValue('automatic');
  await expect(mode.locator('option').first()).toHaveAttribute('value','automatic');
  await expect(fields).toBeVisible();
  await mode.selectOption('tracking');
  await expect(fields).toBeHidden();
  await page.locator('[data-tb-recurring-modal-action="0"]').click();
  await page.locator('[data-rr-card="'+manual.id+'"] [data-rr-act=edit]').click();
  await expect(mode).toHaveValue('tracking');
  await expect(fields).toBeHidden();
});
