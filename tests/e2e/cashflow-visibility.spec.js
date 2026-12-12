import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block' });

for (const [width, theme] of [[1440, 'light'], [390, 'dark']]) {
  test(`remembers treasury chart visibility from Customize (${width}px, ${theme})`, async ({ page, baseURL }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height: 900 });
    const tables = {
      ...fixtureTables,
      profiles: [{ ...fixtureTables.profiles[0], role: 'test' }],
      settings: [{ ...fixtureTables.settings[0], theme }],
      transactions: fixtureTables.transactions.slice(0, 20),
    };
    await installConnectedFixture(page, baseURL, { tables });
    await page.routeWebSocket(url => url.origin === baseURL.replace(/^http/, 'ws'), ws => ws.connectToServer());
    await page.addInitScript(({ user, mobile }) => {
      localStorage.setItem('tb_lang_v1', 'fr');
      localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1');
      if (mobile) window.Capacitor = { getPlatform: () => 'android', Plugins: { App: { getInfo: async () => ({ id: 'fr.pecloud.travelbudget' }) } } };
    }, { user: fixtureUser, mobile: width === 390 });
    await page.goto('/?freeze=1');
    if (width === 390) await expect(page.locator('body')).toHaveClass(/tb-capacitor-app/);
    const chart = page.locator('#solde-projection-container');
    const controls = page.locator('#kpiLayoutEditor');
    const customize = page.getByRole('button', { name: 'Personnaliser', exact: true });
    const visibility = controls.getByRole('checkbox', { name: 'Évolution de la trésorerie' });
    await expect(chart.locator('#cashflowCurve svg').first()).toBeVisible();
    await expect(chart.getByRole('heading', { name: 'Évolution de la trésorerie' })).toBeVisible();
    await chart.getByText('Filtres', { exact: true }).click();
    await chart.locator('#cf-pending-exp').uncheck();
    await expect(chart.locator('#cf-pending-exp')).not.toBeChecked();
    await page.evaluate(() => window.renderCashflowChart());
    const zoom = await page.evaluate(async () => {
      const chart = window.__cashflowChart;
      await chart.zoomX(Date.parse('2026-10-05'), Date.parse('2026-10-10'));
      window.__cashflowVisibilityQA = chart;
      return [chart.w.config.xaxis.min, chart.w.config.xaxis.max];
    });
    expect(zoom).toEqual([Date.parse('2026-10-05'), Date.parse('2026-10-10')]);

    await customize.click();
    await expect(visibility).toBeChecked();
    await visibility.uncheck();
    await expect(chart).toBeHidden();
    await expect(page.locator('#daily-budget-container')).toBeVisible();
    await visibility.check();
    await expect(chart.locator('#cashflowCurve svg').first()).toBeVisible();
    expect(await page.evaluate(() => {
      const chart = window.__cashflowChart;
      return [chart === window.__cashflowVisibilityQA, chart.w.config.xaxis.min, chart.w.config.xaxis.max];
    })).toEqual([true, ...zoom]);
    await expect(chart.locator('#cf-pending-exp')).not.toBeChecked();

    await visibility.uncheck();
    // A normal visual refresh while hidden must not destroy/paint a chart at width zero.
    await page.evaluate(() => window.renderCashflowChart());
    expect(await page.evaluate(() => window.__cashflowChart === window.__cashflowVisibilityQA)).toBe(true);
    await visibility.check();
    await expect.poll(() => page.evaluate(() => {
      const chart = window.__cashflowChart;
      return [chart !== window.__cashflowVisibilityQA, chart.w.config.xaxis.min, chart.w.config.xaxis.max];
    })).toEqual([true, ...zoom]);

    await visibility.uncheck();
    await page.reload();
    await customize.click();
    await expect(visibility).not.toBeChecked();
    await expect(chart).toBeHidden();
    expect(await page.evaluate(() => window.tbFinalizeDashboardFirstPaint('qa:hidden-chart', 19))).toBe(true);
    await controls.getByRole('button', { name: 'Rétablir' }).click();
    await expect(visibility).toBeChecked();
    await expect(chart.locator('#cashflowCurve svg').first()).toBeVisible();
    await expect(chart.locator('#cf-pending-exp')).not.toBeChecked();
  });
}
