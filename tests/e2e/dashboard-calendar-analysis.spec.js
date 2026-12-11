import { expect, test } from '@playwright/test';
import { fixtureTables, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block', timezoneId: 'Pacific/Tahiti' });

for (const [width, theme] of [[1440, 'light'], [390, 'dark']]) {
  test(`filters Dashboard analysis by current week and month at ${width}px in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 880 });
    const [seedPeriod] = fixtureTables.periods;
    const start = '2026-12-01', end = '2026-12-20';
    const expense = (id, category, date, amount) => ({
      ...fixtureTables.transactions[0], id, label: category, category, amount, wallet_id: null,
      date_start: date, date_end: date, budget_date_start: date, budget_date_end: date, paid_at: date + 'T12:00:00Z',
    });
    const tables = {
      ...fixtureTables,
      periods: [{ ...seedPeriod, start_date: start, end_date: end, daily_budget_base: 40 }],
      budget_segments: [
        { ...fixtureTables.budget_segments[0], id: 'p1', start_date: start, end_date: '2026-12-09', daily_budget_base: 40 },
        { ...fixtureTables.budget_segments[0], id: 'p2', start_date: '2026-12-10', end_date: end, daily_budget_base: 40, sort_order: 1 },
      ],
      wallets: [{ ...fixtureTables.wallets[0], balance: 2000 }],
      transactions: [
        expense('before', 'Novembre', '2026-11-30', 5),
        expense('month', 'Début du mois', '2026-12-01', 10),
        expense('week', 'Ticket', '2026-12-08', 20),
        expense('week-end', 'Dimanche', '2026-12-13', 30),
        expense('after', 'Après la semaine', '2026-12-14', 40),
      ],
    };
    // Tuesday 8 December, 17:00 in Tahiti, although already Wednesday in UTC.
    await installConnectedFixture(page, 'http://127.0.0.1:8000', { tables, time: '2026-12-09T03:00:00Z' });
    await page.routeWebSocket(url => url.hostname === '127.0.0.1', ws => ws.connectToServer());
    await page.goto('/?freeze=1');
    await page.waitForFunction(() => window.__TB_BOOT_COMPLETED__ && window.__cashflowChart && window.state?.budgetSegments?.some(seg => seg.id === 'p2'));
    await page.evaluate(theme => {
      window.tbSetLang('fr');
      document.body.classList.toggle('theme-dark', theme === 'dark');
      window.renderKPI();
    }, theme);

    const scope = page.locator('#kpiScopeSelect');
    const curve = page.locator('[data-cf-scope]');
    const card = page.locator('#kpi .kpi-mini-card')
      .filter({ has: page.getByText('Total wallets fin de période', { exact: true }) }).locator('.kpi-mini-value');
    const pie = () => page.evaluate(() => Array.from(window.getExpenseByCategoryBase().keys()).sort());
    await expect(scope).toBeVisible();
    await expect(scope.locator('option:has-text("Cette semaine")')).toHaveCount(1);

    await scope.selectOption('week');
    await expect(curve).toContainText('Cette semaine');
    await expect(page.getByText('2026-12-07 → 2026-12-13', { exact: true }).last()).toBeAttached();
    expect(await pie()).toEqual(['Dimanche', 'Ticket']);
    await expect(card).toHaveText('1760 EUR');

    await scope.selectOption('month');
    await expect(curve).toContainText('Ce mois-ci');
    await expect(page.getByText('2026-12-01 → 2026-12-31', { exact: true }).last()).toBeAttached();
    expect(await pie()).toEqual(['Après la semaine', 'Dimanche', 'Début du mois', 'Ticket']);
    await expect(card).toHaveText('1480 EUR'); // No allowance projected past 20 Dec.

    await page.evaluate(() => { window.tbSetLang('es'); window.renderKPI(); });
    await expect(scope).toHaveValue('month');
    await expect(scope.locator('option:has-text("Este mes")')).toHaveCount(1);
    await expect(scope.locator('option:has-text("Esta semana")')).toHaveCount(1);
    await scope.selectOption('seg:p2');
    await expect(curve).not.toContainText('Ce mois-ci');
    expect(await pie()).toEqual(['Après la semaine', 'Dimanche']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  });
}
