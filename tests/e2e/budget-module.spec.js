import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block' });
for (const width of [1440, 390]) {
  test(`Budget follows Accounting and offers loaded countries at ${width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 900 });
    const tables = structuredClone(fixtureTables);
    tables.v_country_budget_reference_latest = [
      { country_code: 'NZ', country_name: 'Nouvelle-Zélande', region_code: '' },
      { country_code: 'PF', country_name: 'Polynésie française', region_code: '' },
    ];
    await installConnectedFixture(page, baseURL, { tables });
    await page.addInitScript(user => {
      localStorage.setItem('tb_lang_v1', 'fr');
      localStorage.setItem('travelbudget_theme_v1', 'dark');
      localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1');
    }, fixtureUser);
    await page.goto('/');
    await expect(page.locator('#tb-boot-overlay')).toHaveCount(0);
    const jump = async id => {
      if (width === 390) await page.locator('#tb-mobile-nav-toggle').click();
      await page.locator(id).click();
    };
    await expect(page.locator('#tab-accounting + #tab-budget')).toHaveCount(1);
    await jump('#tab-budget');
    await expect(page.locator('#view-budget')).toBeVisible();
    await expect(page.locator('#view-settings #tb-travel-card')).toHaveCount(0);
    const country = page.locator('#view-budget select[data-br="travel-country"]');
    await expect(country.locator('option')).toHaveText(['Choisir un pays', 'Nouvelle-Zélande (NZ)', 'Polynésie française (PF)']);
    await country.selectOption('PF|');
    await expect(country).toHaveValue('PF|');
    await jump('#tab-settings');
    await expect(page.locator('#tb-account-card')).toBeVisible();
    const flags = page.locator('.tb-flag-menu--settings');
    const button = flags.getByRole('button', {name: /Français/});
    await expect(button).not.toContainText('Français');
    await button.click();
    await expect(flags.getByRole('menuitemradio')).toHaveCount(3);
    await expect(flags.locator('[role=menuitemradio] img')).toHaveCount(3);
    await flags.getByRole('menuitemradio', {name: 'Español'}).click();
    await expect.poll(() => page.evaluate(() => document.documentElement.lang)).toBe('es');
    await jump('#tab-budget');
    await expect(page.locator('#tb-budget-heading')).toHaveText('Presupuesto');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
  });
}
