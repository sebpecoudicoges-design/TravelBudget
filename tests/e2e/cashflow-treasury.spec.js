import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block' });

for (const [width, theme, lang] of [[1440, 'light', 'fr'], [390, 'dark', 'en'], [360, 'light', 'es']]) {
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
    tables.budget_segment_budget_reference_override = [{
      ...fixtureTables.budget_segments[0], budget_segment_id: fixtureTables.budget_segments[0].id,
      country_code: 'PYF', is_enabled: true,
    }];
    tables.v_country_budget_reference_latest = [{ country_code: 'PYF', country_name: 'Polynésie française' }];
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
    await expect.poll(() => chart.locator('#cashflowCurve').evaluate(el =>
      [...el.querySelectorAll('.apexcharts-rangeArea')].filter(p => p.getAttribute('d') && !p.getAttribute('d').includes('NaN')).length
    )).toBe(3);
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
        window.state.wallets[0].createdAt = '2026-10-20T07:00:00';
        window.state.wallets[0].balanceSnapshotAt = '2026-10-22T12:00:00';
        await window.renderCashflowChart();
      });
      await expect(chart.getByText('Solde réel disponible à partir du 22 oct.')).toBeVisible();
      await expect(chart.getByText('20–29 oct. 2026')).toBeVisible();
      const dates = await page.evaluate(() => window.__cashflowChart.w.config.series[0].data.slice(0, 3).map(p => [new Date(p.x).toISOString().slice(0,10),p.y]));
      expect(dates.slice(0,2)).toEqual([['2026-10-20',null],['2026-10-21',null]]);
      expect(dates[2][0]).toBe('2026-10-22');
      expect(dates[2][1]).not.toBeNull();
      await expect(chart.getByText('Solde estimé', { exact: true })).toBeVisible();
      await expect(chart.getByText(/mouvements enregistrés avant le relevé/)).toBeVisible();
      const estimation = await page.evaluate(() => {
        const config = window.__cashflowChart.w.config;
        return { points: config.series[5].data.slice(0, 3).map(p => p.y), dash: config.stroke.dashArray[5] };
      });
      expect(estimation.points.every(Number.isFinite)).toBe(true);
      expect(estimation.dash).toBeGreaterThan(0);
      await chart.screenshot({ path: testInfo.outputPath('estimated-treasury-fr.png') });

    }
    await page.evaluate(async () => {
      const segment = window.state.budgetSegments[0];
      segment.start = '2026-10-20';
      segment.dailyBudgetBase = 25;
      window.state.wallets[0].balanceSnapshotAt = null;
      await window.renderCashflowChart();
    });
    const target = chart.locator('.tb-treasury-target');
    await expect(target.locator('summary')).toHaveText(({ fr: 'Simuler un rattrapage', en: 'Simulate a catch-up', es: 'Simular un ajuste' })[lang]);
    await expect(target.locator('li')).toBeHidden();
    await target.locator('summary').click();
    const radio = target.locator('#cf-target-period');
    const month = target.locator('#cf-target-month');
    const threeMonths = target.locator('#cf-target-three_months');
    const sixMonths = target.locator('#cf-target-six_months');
    const custom = target.locator('#cf-target-custom');
    const date = target.locator('#cf-target-date');
    const results = target.locator('.tb-treasury-target-result');
    await expect(radio).toBeChecked();
    await expect(date).toBeHidden();
    await expect(target.locator('li')).toContainText(/20/);
    await expect(target.locator('li')).toContainText('Polynésie française');
    await month.focus();
    await month.press('Space');
    await expect(month).toBeChecked();
    await expect(month).toBeFocused();
    await expect(date).toBeHidden();
    await threeMonths.check();
    await expect(results.locator('p').first()).toContainText('2027');
    await expect(target.locator('li')).toHaveCount(0);
    await sixMonths.check();
    await expect(sixMonths).toBeChecked();
    await expect(date).toBeHidden();
    const expectedCutoffs = await page.evaluate(() => {
      const today = window.getDisplayDateISO().slice(0, 10);
      const [year, month, day] = today.split('-').map(Number);
      return [3,6].map(n => new Date(Date.UTC(year, month + n - 1, day)).toISOString().slice(0, 10));
    });
    // The exact date is shown even when there is no budget at that horizon.
    await expect(results.locator('p').first()).toHaveAttribute('data-cashflow-target-deadline', expectedCutoffs[1]);
    const sixCutoff = await results.locator('p').first().textContent();
    await threeMonths.check();
    await expect(results.locator('p').first()).toHaveAttribute('data-cashflow-target-deadline', expectedCutoffs[0]);
    expect(await results.locator('p').first().textContent()).not.toBe(sixCutoff);
    await custom.check();
    await expect(date).toBeVisible();
    await expect(target.locator('li')).toHaveCount(0);
    await date.fill('2026-10-25');
    await expect(date).toBeFocused();
    await expect(date).toHaveAttribute('aria-invalid', 'true');
    await expect(target.locator('li')).toHaveCount(0);
    await date.fill('2026-10-30');
    await expect(date).toHaveAttribute('aria-invalid', 'true');
    await expect(target.locator('li')).toHaveCount(0);
    await date.fill('2026-10-29');
    await expect(date).not.toHaveAttribute('aria-invalid');
    await expect(target.locator('li')).toHaveCount(1);
    await expect(target.locator('li')).toContainText(/20/);
    expect(await target.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await target.screenshot({ path: testInfo.outputPath(`cible-${width}-${theme}-${lang}.png`) });
    expect(await page.evaluate(() => window.state.budgetSegments[0].dailyBudgetBase)).toBe(25);
    if (lang === 'fr') {
      await date.fill('2026-10-27');
      await expect(target.locator('li')).toContainText('≈');
      await expect(target.locator('li')).toContainText('Polynésie française');
      await page.evaluate(async () => {
        window.state.transactions[0].amount = 5000;
        await window.renderCashflowChart();
      });
      await expect(radio).toHaveCount(0);
      await expect(month).toHaveCount(0);
      await expect(custom).toBeChecked();
      await expect(date).toBeVisible();
      await expect(date).toHaveAttribute('aria-invalid', 'true');
      await expect(target.locator('li')).toHaveCount(0);
      await expect(results).toContainText(/Essaie une date plus lointaine/);
      await target.screenshot({ path: testInfo.outputPath('cible-ecart-restant.png') });
      await page.reload();
      await expect(chart.locator('#cashflowCurve svg').first()).toBeVisible();
      await page.evaluate(async () => {
        window.state.budgetSegments[0].dailyBudgetBase = 25;
        await window.renderCashflowChart();
      });
      await target.locator('summary').click();
      await expect(custom).toBeChecked();
      await expect(date).toHaveValue('2026-10-27');
      await sixMonths.check();
      await page.reload();
      await expect(chart.locator('#cashflowCurve svg').first()).toBeVisible();
      await page.evaluate(async () => {
        window.state.budgetSegments[0].dailyBudgetBase = 25;
        await window.renderCashflowChart();
      });
      await target.locator('summary').click();
      await expect(sixMonths).toBeChecked();
      await custom.check();
      await expect(date).toHaveValue('2026-10-27');
    }
    expect(fixture.failures).toEqual([]);
  });
}
