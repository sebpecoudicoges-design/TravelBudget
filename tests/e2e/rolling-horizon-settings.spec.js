import { test, expect } from '@playwright/test';
import { fixtureTables, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block', locale: 'fr-FR' });
test('Budget keeps rolling configuration after the active period is selected again', async ({page,baseURL}) => {
  const changes = [];
  await installConnectedFixture(page,baseURL,{tables:{
    ...fixtureTables,
    travels: fixtureTables.travels.map(row => ({...row, rolling_12_months: false})),
    periods: fixtureTables.periods.map(row => ({...row, rolling_12_months:false, renewal_days:null})),
  }});
  await page.route('**/rest/v1/rpc/set_rolling_budget_horizon_v1', async route => {
    changes.push(route.request().postDataJSON());
    await route.fulfill({json:true});
  });
  await page.goto('/');
  await expect(page.locator('#tab-help')).toBeEnabled({timeout:20_000});
  await page.evaluate(() => window.showView('budget'));
  const controls=page.locator('#tb-budget-horizon-settings');
  await expect(controls).toBeVisible();
  await expect(controls.getByRole('combobox',{name:'Budget',exact:true})).toHaveValue('fixed');
  await controls.getByRole('combobox',{name:'Période active',exact:true}).selectOption('rolling');
  await controls.getByRole('button',{name:'Enregistrer l’horizon'}).click();
  await expect.poll(() => changes.length).toBe(1);
  expect(changes[0]).toMatchObject({p_roll_period:true,p_roll_budget:false});
  await page.evaluate(() => window.showView('dashboard'));
  await page.evaluate(() => window.showView('budget'));
  await expect(controls).toBeVisible();
});
