import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 440 }, hasTouch: true });

test('budget selects PF separately and period navigation remains visible on a short phone', async ({page,baseURL}) => {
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
  const country=modal.locator('[name=budget-country]');
  await expect(country.locator('option[value=PF]')).toHaveText(/Polynésie française/i);
  await expect(country.locator('option')).toHaveCount(250);
  await country.selectOption('PF');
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
