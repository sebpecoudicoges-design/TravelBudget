import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

for (const [width, theme] of [[1440, 'light'], [390, 'dark']]) {
  test(`customizes the actual dashboard KPIs at ${width}px in ${theme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height: 920 });
    await page.clock.setFixedTime(new Date('2026-12-08T12:00:00Z'));
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await page.goto('/?freeze=1');
    await page.waitForFunction(() => window.__tbBootReady && window.__TB_BOOT_COMPLETED__);
    await page.evaluate(theme => {
      window.tbSetLang('fr');
      Object.assign(window.state, {
        user: { baseCurrency: 'EUR' },
        activityDataLoaded: true, nutritionKpiDataLoaded: true, uiDateISO: '2026-12-08',
        period: { id: 'demo', start: '2026-12-01', end: '2026-12-12', baseCurrency: 'EUR', dailyBudgetBase: 60 },
        budgetSegments: [{ id: 'segment', periodId: 'demo', start: '2026-12-01', end: '2026-12-12', baseCurrency: 'EUR', dailyBudgetBase: 60 }],
        wallets: [{ id: 'demo-cash', currency: 'EUR', balance: 1000 }],
        transactions: [
          { id: 'rent', label: 'Logement test', category: 'Logement', subcategory: 'Hôtel', type: 'expense', walletId: 'demo-cash', currency: 'EUR', amount: 90,
            dateStart: '2026-12-08', dateEnd: '2026-12-08', budgetDateStart: '2026-12-07', budgetDateEnd: '2026-12-09', payNow: false },
          { id: 'camp', label: 'Camping test', category: 'Logement', subcategory: 'Camping', type: 'expense',
            walletId: 'demo-cash', currency: 'EUR', amount: 15, dateStart: '2026-12-08', dateEnd: '2026-12-08', payNow: true },
          { id: 'bus', label: 'Bus test', category: 'Transport', type: 'expense',
            walletId: 'demo-cash', currency: 'EUR', amount: 5, dateStart: '2026-12-08', dateEnd: '2026-12-08', payNow: true },
          { id: 'food', label: 'Repas test', category: 'Alimentation', subcategory: 'Restaurant', type: 'expense',
            walletId: 'demo-cash', currency: 'EUR', amount: 18, dateStart: '2026-12-02', dateEnd: '2026-12-02', payNow: true },
          { id: 'outside', label: 'Hors budget', category: 'Exclue', type: 'expense', walletId: 'demo-cash', currency: 'EUR', amount: 800,
            dateStart: '2026-12-08', dateEnd: '2026-12-08', payNow: true, outOfBudget: true },
        ],
      });
      window.recomputeAllocations();
      window.showView('dashboard');
      document.querySelector('#app-root').style.display = 'block';
      document.querySelector('#auth-overlay').style.display = 'none';
      document.body.classList.remove('tb-auth-visible');
      document.body.classList.toggle('theme-dark', theme === 'dark');
      window.renderKPI();
    }, theme);
    const root = page.locator('#kpi');
    const p = id => root.locator('.tb-kpi-budget-period[data-tb-kpi-id="' + id + '"]');
    const visible = () => root.locator('.tb-kpi-budget-period:not([hidden]) h4').allTextContents();
    await expect(p('today').locator('.tb-kpi-available strong')).toHaveText('10 EUR');
    await expect(p('week').locator('.tb-kpi-available strong')).toHaveText('250 EUR');
    await expect(p('month').locator('.tb-kpi-available strong')).toHaveText('592 EUR');
    await expect(p('today')).toHaveAttribute('data-budget-tone', 'low');
    await expect(p('week')).toHaveAttribute('data-budget-tone', 'healthy');
    await expect(p('month')).toHaveAttribute('data-budget-tone', 'healthy');
    await expect(p('today').locator('.tb-kpi-available')).toContainText('16,7');
    const available = root.locator('[data-tb-kpi-id=available]');
    await expect(available).toBeHidden();
    await expect(root.locator('[data-kpi-steering]')).toBeHidden();
    await root.getByRole('button', { name: 'Personnaliser', exact: true }).click();
    const overview = root.locator('[data-kpi-settings] fieldset').first();
    expect(await overview.locator('[data-kpi-setting] input:checked').evaluateAll(inputs =>
      inputs.map(input => input.closest('[data-kpi-setting]').dataset.kpiSetting))).toEqual(['wallet', 'projection', 'fx-rate', 'converter']);
    await overview.locator('[data-kpi-setting=available] input').check();
    const defaultSteeringSettings = root.getByRole('group', {name:'Pilotage',exact:true});
    for (const checkbox of await defaultSteeringSettings.getByRole('checkbox').all()) {
      await expect(checkbox).not.toBeChecked();
      await checkbox.check();
    }
    await root.getByRole('button', { name: 'Terminer', exact: true }).click();
    await expect(available.locator('.kpi-mini-title')).toHaveText('Budget dispo');
    await expect(available).toHaveAttribute('data-budget-tone', 'low');
    expect(await available.evaluate(el => getComputedStyle(el).boxShadow)).toMatch(/inset/);
    await expect(available.locator('.kpi-mini-value')).toHaveText('10 EUR');
    await expect(root.locator('[data-tb-kpi-id=wallet]')).not.toHaveAttribute('data-budget-tone');
    // Verify the rendered foreground against the actual tinted card surfaces.
    for (const [card, value] of [[available, '.kpi-mini-value'], [p('today'), '.tb-kpi-available strong'], [p('week'), '.tb-kpi-available strong']]) {
      const contrasts = await card.evaluate((el, selector) => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext('2d');
        const luminance = color => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
          return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).map(n => {
            const level = n / 255;
            return level <= .04045 ? level / 12.92 : ((level + .055) / 1.055) ** 2.4;
          }).reduce((sum, channel, i) => sum + channel * [.2126, .7152, .0722][i], 0);
        };
        const original = el.dataset.budgetTone;
        const results = ['healthy', 'watch', 'low', 'critical'].map(tone => {
          el.dataset.budgetTone = tone;
          const values = [luminance(getComputedStyle(el).backgroundColor), luminance(getComputedStyle(el.querySelector(selector)).color)];
          return (Math.max(...values) + .05) / (Math.min(...values) + .05);
        });
        el.dataset.budgetTone = original;
        return results;
      }, value);
      expect(Math.min(...contrasts)).toBeGreaterThanOrEqual(4.5);
    }

    const dailyColor = await p('today').locator('.tb-kpi-available strong').evaluate(el => getComputedStyle(el).color);
    const weeklyColor = await p('week').locator('.tb-kpi-available strong').evaluate(el => getComputedStyle(el).color);
    expect(dailyColor).not.toBe(weeklyColor);
    await expect(p('week')).toContainText('110 EUR');
    await p('week').locator('.tb-kpi-spend-detail > summary').click();
    const lodging = p('week').locator('.tb-kpi-category').filter({ hasText: 'Logement' });
    await expect(lodging.locator(':scope > summary')).toContainText('105 EUR');
    await expect(lodging.getByText('Camping')).toBeHidden();
    await lodging.locator(':scope > summary').click();
    await expect(lodging.getByText('Camping')).toBeVisible();
    await expect(lodging.getByText('90 EUR')).toBeVisible();
    await expect(lodging.getByText('15 EUR')).toBeVisible();
    await expect(p('week')).not.toContainText('Alimentation');
    await expect(p('month')).not.toContainText('Exclue');
    await p('month').locator('.tb-kpi-spend-detail > summary').click();
    await expect(p('month').locator('.tb-kpi-category').filter({ hasText: 'Alimentation' })).toBeVisible();
    await expect(p('month').locator('.tb-kpi-category > summary > span')).toHaveText(['Logement', 'Alimentation', 'Transport']);
    await expect(root.locator('[data-kpi-steering]')).toBeVisible();
    expect(await visible()).toEqual(['Aujourd’hui', 'Cette semaine', 'Ce mois-ci']);
    expect(await root.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await root.getByRole('button', { name: 'Personnaliser', exact: true }).click();
    const steering = root.locator('[data-kpi-steering]');
    const steeringSettings = root.getByRole('group', {name:'Pilotage',exact:true});
    const recommendation = steeringSettings.getByRole('checkbox', {name:'Recommandation',exact:true});
    await recommendation.uncheck();
    await expect(steering.locator('[data-tb-kpi-id=steering-decision]')).toBeHidden();
    await expect(steering.locator('[data-tb-kpi-id=steering-budget]')).toBeVisible();
    expect(await visible()).toEqual(['Aujourd’hui', 'Cette semaine', 'Ce mois-ci']);
    for (const checkbox of await steeringSettings.getByRole('checkbox').all()) await checkbox.uncheck();
    await expect(steering).toBeHidden();
    expect(await visible()).toEqual(['Aujourd’hui', 'Cette semaine', 'Ce mois-ci']);
    await page.evaluate(() => window.renderKPI());
    await expect(steering).toBeHidden();
    expect(await visible()).toEqual(['Aujourd’hui', 'Cette semaine', 'Ce mois-ci']);

    await root.getByRole('checkbox', { name: 'Aujourd’hui', exact: true }).uncheck();
    await root.getByRole('button', { name: 'Monter : Ce mois-ci', exact: true }).click();
    expect(await visible()).toEqual(['Ce mois-ci', 'Cette semaine']);
    await root.getByRole('checkbox', { name: 'Total wallets', exact: true }).uncheck();
    await expect(root.locator('[data-tb-kpi-id=wallet]')).toBeHidden();
    await page.evaluate(() => window.renderKPI());
    await expect(root.locator('#kpiLayoutEditor')).toBeVisible();
    expect(await visible()).toEqual(['Ce mois-ci', 'Cette semaine']);
    await expect(root.locator('[data-tb-kpi-id=wallet]')).toBeHidden();
    await expect(root.locator('#kpiFxCalcSwap')).toHaveCount(1);
    await expect(root.locator('#kpiIncludeUnpaidToggle')).toHaveCount(1);
    await root.getByRole('button', { name: 'Rétablir', exact: true }).click();
    await root.getByRole('button', { name: 'Terminer', exact: true }).click();
    expect(await visible()).toEqual(['Aujourd’hui', 'Cette semaine', 'Ce mois-ci']);
    await expect(root.locator('[data-tb-kpi-id=wallet]')).toBeVisible();
    await expect(steering).toBeHidden();
    await expect(available).toBeHidden();
    await expect(root.locator('#kpiLayoutEditor')).toBeHidden();
  });
}
