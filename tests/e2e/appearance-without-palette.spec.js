import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block' });
for (const width of [1440, 390]) {
  test(`legacy palette stays saved without altering the theme at ${width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 900 });
    const tables = structuredClone(fixtureTables);
    const palette = { accent: '#012345', good: '#234567', warn: '#345678', bad: '#456789' };
    tables.settings[0].palette_json = palette;
    tables.settings[0].palette_preset = 'Custom';
    await installConnectedFixture(page, baseURL, { tables });
    await page.addInitScript(user => {
      localStorage.setItem('tb_lang_v1', 'fr');
      localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1');
    }, fixtureUser);
    await page.goto('/');
    await expect(page.locator('#tb-boot-overlay')).toHaveCount(0);
    if (width === 390) await page.locator('#tb-mobile-nav-toggle').click();
    await page.locator('#tab-settings').click();
    await expect(page.locator('#view-settings')).toBeVisible();
    await expect(page.locator('#tb-account-card')).toBeVisible();
    await expect(page.locator('.tb-settings-card--palette')).toBeHidden();
    const currentAppearance = () => page.evaluate(() => {
      const computed = getComputedStyle(document.body);
      return {
        stored: JSON.parse(localStorage.getItem('travelbudget_palette_v1')),
        override: document.documentElement.style.getPropertyValue('--accent'),
        accent: computed.getPropertyValue('--accent').trim().toLowerCase(),
        brand: computed.getPropertyValue('--tb-coral').trim().toLowerCase(),
      };
    });
    await expect.poll(currentAppearance).toMatchObject({ stored: palette, override: '', accent: '#ff6b4a', brand: '#ff6b4a' });
    await page.evaluate(() => window.applyTheme('dark'));
    await expect(page.locator('body')).toHaveClass(/theme-dark/);
    await expect.poll(currentAppearance).toMatchObject({ stored: palette, override: '', accent: '#ff6b4a', brand: '#ff6b4a' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
  });
}
