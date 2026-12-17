import { test, expect } from '@playwright/test';
import { fixtureTables, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block', locale: 'fr-FR' });
test('Budget keeps rolling configuration after the active period is selected again', async ({page,baseURL}) => {
  const changes = [];
  const periods=fixtureTables.periods.map(row => ({...row, rolling_12_months:false, renewal_days:null}));
  await installConnectedFixture(page,baseURL,{tables:{
    ...fixtureTables,
    travels: fixtureTables.travels.map(row => ({...row, rolling_12_months: false})),
    periods,
  }});
  await page.route('**/rest/v1/rpc/set_rolling_budget_horizon_v1', async route => {
    const change=route.request().postDataJSON();
    changes.push(change);
    for(const period of periods) if(period.id===change.p_period_id)period.rolling_12_months=change.p_roll_period;
    await route.fulfill({json:true});
  });
  await page.goto('/');
  await expect(page.locator('#tab-help')).toBeEnabled({timeout:20_000});
  await page.evaluate(() => window.showView('budget'));
  const budget=page.getByRole('combobox',{name:'Fin du budget',exact:true});
  const period=page.getByRole('combobox',{name:'Fin de la période active',exact:true});
  await expect(budget).toHaveValue('fixed');
  await expect(period).toHaveValue('fixed');
  await period.selectOption('rolling');
  await expect.poll(() => changes.length).toBe(1);
  expect(changes[0]).toMatchObject({p_roll_period:true,p_roll_budget:false});
  await expect(period).toHaveValue('rolling');
  await page.reload();
  await expect(page.locator('#tab-help')).toBeEnabled({timeout:20_000});
  await page.evaluate(() => window.showView('budget'));
  await expect(budget).toHaveValue('fixed');
  await expect(period).toHaveValue('rolling');
  await expect(page.getByText('Horizon du budget et de la période',{exact:true})).toHaveCount(0);
  await page.evaluate(() => window.showView('settings'));
  await expect(page.locator('[data-settings-open-budget-horizon]')).toHaveCount(0);
  await expect(page.locator('#tb-ad-privacy + a[href="/privacy.html"]')).toHaveCount(1);
});

test('the guided target shows weekly and monthly amounts for both date modes and an exact total only for fixed dates', async ({page,baseURL})=>{
  await installConnectedFixture(page,baseURL);
  await page.goto('/');
  await expect(page.locator('#tab-help')).toBeEnabled({timeout:20_000});
  await page.evaluate(async()=>{
    const {openBudgetQuestions}=await import('/guided-setup/budget-questions.js');
    openBudgetQuestions({language:'fr',initial:{travel:{start_date:'2026-12-01',end_date:'2026-12-10',rolling_12_months:false},period:{base_currency:'EUR',rolling_12_months:false}},baseCurrency:'EUR',isCurrent:()=>true,save:async()=>{}});
  });
  const dialog=page.locator('.tb-guided-budget');
  await dialog.getByLabel('Nom du budget').fill('Quotidien');
  await dialog.getByRole('button',{name:'Continuer'}).click();
  await dialog.getByLabel('12 mois glissants').check();
  await dialog.getByRole('button',{name:'Continuer'}).click();
  await dialog.getByLabel('Objectif par jour').fill('40');
  const total=dialog.locator('[data-budget-total]');
  await expect(total).toContainText(/280.*EUR par semaine.*1.200.*EUR par mois \(30 jours\)/);
  await expect(total).not.toContainText(/36[56] jours/);
  await dialog.getByRole('button',{name:'Retour',exact:true}).click();
  await dialog.getByLabel('Date de fin fixe').check();
  await dialog.getByRole('button',{name:'Continuer'}).click();
  await expect(total).toContainText(/Objectif sur la période.*10 jours.*400.*EUR/);
  await expect(total).toContainText(/280.*EUR par semaine.*1.200.*EUR par mois \(30 jours\)/);
  await dialog.getByLabel('Objectif par jour').fill('0');
  await expect(total).toBeEmpty();
});
