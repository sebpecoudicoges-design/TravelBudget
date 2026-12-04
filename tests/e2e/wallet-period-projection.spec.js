import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('wallet end-of-period KPI charges only expenses beyond each budget day', async ({ page }) => {
  await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await page.goto('/?freeze=1');
  await page.waitForFunction(() => window.__tbBootReady && window.__TB_BOOT_COMPLETED__);
  await page.evaluate(() => {
    window.tbSetLang('fr');
    Object.assign(window.state, {
      user: { baseCurrency: 'EUR' },
      activityDataLoaded: true,
      nutritionKpiDataLoaded: true,
      uiDateISO: '2026-12-08',
      period: { id: 'proj-period', start: '2026-12-07', end: '2026-12-09', baseCurrency: 'EUR', dailyBudgetBase: 60 },
      budgetSegments: [{ id: 'proj-segment', periodId: 'proj-period', start: '2026-12-07', end: '2026-12-09', baseCurrency: 'EUR', dailyBudgetBase: 60 }],
      wallets: [{ id: 'proj-cash', currency: 'EUR', balance: 1000 }],
      walletBalanceMap: {},
      transactions: [],
    });
    localStorage.setItem('travelbudget_kpi_projection_scope_v1', 'period');
    localStorage.removeItem('travelbudget_kpi_projection_include_unpaid_v1');
    window.recomputeAllocations();
    window.renderKPI();
  });
  const projections = page.locator('#kpi .kpi-mini-card')
    .filter({ has: page.getByText('Total wallets fin de période', { exact: true }) }).locator('.kpi-mini-value');
  const wallet = page.locator('#kpi .kpi-mini-card')
    .filter({ has: page.getByText('Total wallets', { exact: true }) }).locator('.kpi-mini-value');
  const add = (amount, overrides = {}) => page.evaluate(({ amount, overrides }) => {
    window.state.transactions.push({
      id: 'projection-' + (window.state.transactions.length + 1), type: 'expense',
      walletId: 'proj-cash', currency: 'EUR', amount, payNow: true,
      dateStart: '2026-12-08', dateEnd: '2026-12-08',
      budgetDateStart: '2026-12-08', budgetDateEnd: '2026-12-08', ...overrides,
    });
    window.recomputeAllocations();
    window.renderKPI();
  }, { amount, overrides });
  await expect(projections).toHaveText('880 EUR');
  await add(45, { payNow: false });
  await expect(wallet).toHaveText('1000 EUR');
  const beforePayment = await projections.textContent();
  await add(25);
  await expect(wallet).toHaveText('975 EUR');
  await expect(projections).toHaveText(beforePayment);
  await expect(projections).toHaveText('880 EUR');
  await page.locator('#kpiIncludeUnpaidToggle').evaluate(el => el.click());
  await expect(projections).toHaveText('870 EUR');
  await page.locator('#kpiIncludeUnpaidToggle').evaluate(el => el.click());
  await expect(projections).toHaveText('880 EUR');
  await page.evaluate(() => {
    window.state.transactions[0].payNow = true;
    window.recomputeAllocations();
    window.renderKPI();
  });
  await expect(wallet).toHaveText('930 EUR');
  await expect(projections).toHaveText('870 EUR');
  await add(20, { budgetDateStart: '2026-12-09', budgetDateEnd: '2026-12-09' });
  await expect(projections).toHaveText('870 EUR');
  await add(15, {
    payNow: false, dateStart: '2026-12-09', dateEnd: '2026-12-09',
    budgetDateStart: '2026-12-09', budgetDateEnd: '2026-12-09',
  });
  await page.locator('#kpiIncludeUnpaidToggle').evaluate(el => el.click());
  await expect(projections).toHaveText('870 EUR');
  await page.locator('#kpiIncludeUnpaidToggle').evaluate(el => el.click());
  await add(5, { outOfBudget: true });
  await expect(projections).toHaveText('865 EUR');
  await add(12, { budgetDateStart: '2026-12-07', budgetDateEnd: '2026-12-07' });
  await expect(wallet).toHaveText('893 EUR');
  await expect(projections).toHaveText('853 EUR');
  // Neither a transaction without an included wallet nor a virtual Trip share
  // represents an extra cash debit to offset against the forecast.
  await add(20, { walletId: '', budgetDateStart: '2026-12-09', budgetDateEnd: '2026-12-09' });
  await add(20, { payNow: false, isInternal: true, tripShareLinkId: 'synthetic-trip-share' });
  await expect(wallet).toHaveText('893 EUR');
  await expect(projections).toHaveText('853 EUR');
});
