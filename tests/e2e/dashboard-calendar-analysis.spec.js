import { expect, test } from '@playwright/test';
import { fixtureTables, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block', timezoneId: 'Pacific/Tahiti' });

for (const [width, theme] of [[1440, 'light'], [390, 'dark']]) {
  test(`filters Dashboard analysis by current week, month and civil year at ${width}px in ${theme}`, async ({ page }) => {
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
        expense('prior-year','Année précédente','2025-12-31',3),
        expense('first-annual-day','Janvier','2026-01-01',6),
        expense('next-year','Année suivante','2027-01-01',7),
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
    const curveDates = page.locator('.tb-cashflow-toolbar > div > .muted');
    const card = page.locator('#kpi .kpi-mini-card')
      .filter({ has: page.getByText('Total wallets fin de période', { exact: true }) }).locator('.kpi-mini-value');
    const pie = () => page.evaluate(() => Array.from(window.getExpenseByCategoryBase().keys()).sort());
    await expect(scope).toBeVisible();
    await expect(scope.locator('option:has-text("Cette semaine")')).toHaveCount(1);

    await scope.selectOption('week');
    await expect(curve).toContainText('Cette semaine');
    await expect(curveDates).toHaveText(/7.?13 déc\. 2026/);
    expect(await pie()).toEqual(['Dimanche', 'Ticket']);
    await expect(card).toHaveText('1760 EUR');

    await scope.selectOption('month');
    await expect(curve).toContainText('Ce mois-ci');
    await expect(curveDates).toHaveText(/1.?31 déc\. 2026/);
    expect(await pie()).toEqual(['Après la semaine', 'Dimanche', 'Début du mois', 'Ticket']);
    await expect(card).toHaveText('1480 EUR'); // No allowance projected past 20 Dec.

    await scope.selectOption('year');
    await expect(curve).toContainText('Cette année');
    await expect(curveDates).toHaveText(/1 janv\..*31 déc\. 2026/);
    expect(await pie()).toEqual(['Après la semaine', 'Dimanche', 'Début du mois', 'Janvier', 'Novembre', 'Ticket']);
    expect(await page.evaluate(() => window.getExpenseByCategoryBase().__scope)).toEqual({
      label: 'Cette année', startISO: '2026-01-01', endISO: '2026-12-31',
    });
    await expect(card).toHaveText('1480 EUR'); // Annual view does not invent future allowances.

    await page.evaluate(() => { window.tbSetLang('es'); window.renderKPI(); });
    await expect(scope).toHaveValue('year');
    await expect(scope.locator('option:has-text("Este año")')).toHaveCount(1);
    await expect(scope.locator('option:has-text("Este mes")')).toHaveCount(1);
    await expect(scope.locator('option:has-text("Esta semana")')).toHaveCount(1);
    await scope.selectOption('seg:p2');
    await expect(curve).not.toContainText('Ce mois-ci');
    expect(await pie()).toEqual(['Après la semaine', 'Dimanche']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  });
}
