import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block' });

for (const [width, theme, lang] of [[1440, 'light', 'fr'], [390, 'dark', 'en']]) {
  test(`treasury displays both budget crossings and honest gaps (${width}px, ${theme})`, async ({ page, baseURL }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const dates = { start_date: '2026-10-20', end_date: '2026-10-29' };
    const transactions = [[21, 140], [23, 10]].map(([day, amount], i) => {
      const date = `2026-10-${day}`;
      return { ...fixtureTables.transactions[i], amount, date_start: date, date_end: date, budget_date_start: date, budget_date_end: date, paid_at: `${date}T12:00:00Z` };
    });
    const tables = {
      ...fixtureTables, transactions, inbox_items: [],
      profiles: [{ ...fixtureTables.profiles[0], role: 'test' }],
      settings: [{ ...fixtureTables.settings[0], theme }],
      wallets: [{ ...fixtureTables.wallets[0], balance: 850 }],
      periods: [{ ...fixtureTables.periods[0], ...dates }],
      budget_segments: [{ ...fixtureTables.budget_segments[0], ...dates }],
    };
    const fixture = await installConnectedFixture(page, baseURL, { tables });
    await page.routeWebSocket(url => url.origin === baseURL.replace(/^http/, 'ws'), ws => ws.connectToServer());
    await page.addInitScript(({ user, lang }) => {
      localStorage.setItem('tb_lang_v1', lang);
      localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1');
    }, { user: fixtureUser, lang });
    await page.goto('/?freeze=1');
    const chart = page.locator('#solde-projection-container');
    await expect(chart.locator('#cashflowCurve svg').first()).toBeVisible();
    await expect(chart.locator('.tb-treasury-status')).toHaveAttribute('data-state', 'ahead');
    await expect(chart.locator('.tb-treasury-legend li')).toHaveCount(4);
    await expect(chart.locator('.apexcharts-yaxis')).toHaveCount(1);
    const result = await chart.locator('#cashflowCurve').evaluate(el => {
      const { config } = window.__cashflowChart.w;
      const [actual, budget, forecast, favorable, unfavorable] = config.series.map(s => s.data);
      const today = actual.findLastIndex(p => p.y != null);
      return {
        bridge: [actual[today].y, forecast[today].y],
        futureBudget: budget.slice(today + 1).every(p => p.y === null),
        area: [favorable, unfavorable].map(rows => rows.some(p => p.y[0] !== null && p.y[0] !== p.y[1])),
        validPaths: [...el.querySelectorAll('.apexcharts-rangeArea')].filter(p => p.getAttribute('d') && !p.getAttribute('d').includes('NaN')).length,
        overflow: el.scrollWidth > el.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1,
      };
    });
    expect(result).toMatchObject({ bridge: [700, 700], futureBudget: true, area: [true, true], overflow: false });
    expect(result.validPaths).toBe(3);
    await chart.screenshot({ path: testInfo.outputPath(`tresorerie-${width}-${theme}.png`) });
    await page.evaluate(async () => {
      window.state.budgetSegments[0].start = '2026-10-22';
      localStorage.setItem('travelbudget_kpi_projection_scope_v1', 'period');
      await window.renderCashflowChart();
    });
    await expect(chart.locator('.tb-treasury-status p')).toBeVisible();
    await expect(chart.locator('.tb-treasury-status')).toHaveAttribute('data-state', '');
    if (lang === 'fr') {
      await page.evaluate(async () => {
        window.state.budgetSegments[0].start = '2026-10-20';
        window.state.wallets[0].balanceSnapshotAt = '2026-10-22T12:00:00';
        await window.renderCashflowChart();
      });
      await expect(chart.getByText('Solde réel disponible à partir du 22 oct.')).toBeVisible();
      await expect(chart.getByText('20–29 oct. 2026')).toBeVisible();
      const dates = await page.evaluate(() => window.__cashflowChart.w.config.series[0].data.slice(0, 3).map(p => [new Date(p.x).toISOString().slice(0,10),p.y]));
      expect(dates.slice(0,2)).toEqual([['2026-10-20',null],['2026-10-21',null]]);
      expect(dates[2][0]).toBe('2026-10-22');
      expect(dates[2][1]).not.toBeNull();
    }
    await page.evaluate(async () => {
      const segment = window.state.budgetSegments[0];
      segment.start = '2026-10-20';
      segment.dailyBudgetBase = 25;
      window.state.wallets[0].balanceSnapshotAt = null;
      await window.renderCashflowChart();
    });
    const target = chart.locator('.tb-treasury-target');
    await expect(target.locator('summary')).toHaveText(lang === 'fr' ? 'Voir ma cible' : 'See my target');
    await expect(target.locator('li')).toBeHidden();
    await target.locator('summary').click();
    await expect(target.locator('li')).toContainText(lang === 'fr' ? /Cible par jour : 20/ : /Target per day : €20/);
    expect(await page.evaluate(() => window.state.budgetSegments[0].dailyBudgetBase)).toBe(25);
    expect(fixture.failures).toEqual([]);
  });
}
