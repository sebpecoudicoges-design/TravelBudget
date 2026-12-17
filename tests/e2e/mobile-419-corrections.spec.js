import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 440 }, hasTouch: true });

test('budget selects PF separately and period navigation remains visible on a short phone', async ({page}) => {
  await page.route('**/guided-test', route => route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main>Test</main>'}));
  await page.goto('/guided-test');
  await page.evaluate(async () => {
    const {openBudgetQuestions}=await import('/guided-setup/budget-questions.js');
    const travel={id:'a',start_date:'2026-10-10',end_date:'2026-10-31',budget_country_code:null};
    const period={id:'b',base_currency:'EUR'};
    openBudgetQuestions({language:'fr',initial:{travel,period},currencies:['EUR','XPF'],baseCurrency:'EUR',isCurrent:()=>true,save:async values=>{window.savedBudgetDraft=values;}});
  });
  const modal=page.locator('#tb-guided-budget-quiz');
  await modal.locator('[name=name]').fill('Budget de test');
  const country=modal.getByRole('combobox',{name:'Pays du budget (facultatif)'});
  await country.tap();
  await expect(modal.getByRole('listbox').getByRole('option')).toHaveCount(250);
  await country.fill('nonexistent');
  await expect(modal.getByText('Aucun pays trouvé.')).toBeVisible();
  await modal.locator('button[type=submit]').click();
  await expect(country).toHaveAttribute('aria-invalid','true');
  await country.fill('polynesie francaise');
  await expect(modal.getByRole('listbox').getByRole('option')).toHaveCount(1);
  await country.press('ArrowDown');
  await expect(country).toHaveAttribute('aria-activedescendant','tb-budget-country-options-PF');
  await country.press('Enter');
  await expect(country).toHaveValue(/Polynésie française/i);
  await expect(country).toHaveAttribute('aria-expanded','false');
  await modal.locator('button[type=submit]').click();
  await expect(modal.getByRole('heading')).toContainText('dates');
  const body=modal.locator('.tb-guided-account-body');
  expect(await body.evaluate(el => getComputedStyle(el).overflowY)).toBe('auto');
  expect(await modal.locator('button[type=submit]').evaluate(el=>el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(440);
  await modal.locator('button[type=submit]').click();
  await modal.locator('[name=daily]').fill('20');
  await modal.locator('button[type=submit]').click();
  await expect.poll(()=>page.evaluate(()=>window.savedBudgetDraft)).toMatchObject({countryCode:'PF',currency:'EUR',daily:20});
});

test('new transaction aligns budget dates once without changing cash when the budget is edited', async ({page,baseURL}) => {
  await installConnectedFixture(page,baseURL,{tables:{...fixtureTables,transaction_documents:[],inbox_items:[]}});
  await page.addInitScript(user=>{
    localStorage.setItem('tb_lang_v1','fr');
    localStorage.setItem('travelbudget_guided_tour_done_v2_'+user,'1');
  },fixtureUser);
  await page.goto('/');
  await expect.poll(()=>page.evaluate(()=>window.__TB_BOOT_COMPLETED__===true&&!window.__TB_AUTH_TRANSITION_ACTIVE__)).toBe(true);
  await page.locator('#tb-mobile-add-transaction').click();
  const modal=page.locator('#tb-transaction-modal');
  await modal.locator('summary').click();
  const cash=modal.locator('#m-cash-date'), start=modal.locator('#m-budget-start'), end=modal.locator('#m-budget-end');
  await cash.fill('2026-11-17');
  await expect(start).toHaveValue('2026-11-17');
  await expect(end).toHaveValue('2026-11-17');
  await cash.fill('2026-11-18');
  await expect(start).toHaveValue('2026-11-17');
  await expect(end).toHaveValue('2026-11-17');
  await end.fill('2026-11-22');
  await expect(cash).toHaveValue('2026-11-18');
});


test('Budget > Nouveau budget searches and saves a country from the same field on mobile', async ({page,baseURL}) => {
  const writes=[];
  await installConnectedFixture(page,baseURL,{tables:{
    ...fixtureTables,
    travels:fixtureTables.travels.map(travel=>({...travel,budget_country_code:null})),
  }});
  await page.route('**/rest/v1/travels**',async route=>{
    if(route.request().method()!=='POST')return route.fallback();
    writes.push(route.request().postDataJSON());
    await route.fulfill({json:{id:'20000000-0000-4000-8000-000000000099'}});
  });
  // Observe only the create payload; do not require a complete persistent backend.
  await page.route('**/rest/v1/periods**',async route=>{
    if(route.request().method()!=='POST')return route.fallback();
    await route.fulfill({json:{id:'30000000-0000-4000-8000-000000000099'}});
  });
  await page.route('**/rest/v1/budget_segments**',async route=>{
    if(route.request().method()!=='POST')return route.fallback();
    await route.fulfill({json:[]});
  });
  await page.addInitScript(user=>{
    localStorage.setItem('tb_lang_v1','fr');
    localStorage.setItem('travelbudget_guided_tour_done_v2_'+user,'1');
  },fixtureUser);
  await page.goto('/');
  await expect.poll(()=>page.evaluate(()=>window.__TB_BOOT_COMPLETED__===true&&!window.__TB_AUTH_TRANSITION_ACTIVE__)).toBe(true);
  await page.evaluate(()=>window.showView('budget'));
  await page.getByRole('button',{name:'Nouveau budget'}).click();
  const modal=page.getByRole('dialog',{name:'Nouveau voyage'});
  const country=modal.getByRole('combobox',{name:'Pays du budget (facultatif)'});
  await country.tap();
  await country.fill('Tahiti');
  await modal.getByRole('option',{name:'Polynésie française'}).tap();
  await expect(country).toHaveValue('Polynésie française');
  await expect(country).toHaveAttribute('aria-expanded','false');
  await modal.getByRole('button',{name:'Créer',exact:true}).click();
  await expect.poll(()=>writes).toEqual([expect.objectContaining({budget_country_code:'PF',base_currency:'EUR'})]);
});
