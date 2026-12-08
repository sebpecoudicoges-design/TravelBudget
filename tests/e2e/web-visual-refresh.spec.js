import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('the classic URL disables only the visual overlay', async ({page}) => {
  await page.route('https://*.supabase.co/**', route => route.abort());
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/(?:^|\s)wl-visual-refresh(?:\s|$)/);
  await page.goto('/?ui=classic');
  await expect(page.locator('html')).not.toHaveClass(/(?:^|\s)wl-visual-refresh(?:\s|$)/);
  await expect(page.locator('#tab-analysis')).toHaveCount(1);
  await expect(page.locator('#tab-dashboard')).toHaveCount(1);
});
