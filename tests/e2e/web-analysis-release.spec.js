import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test('Analysis retains its filters and Sharing sits directly in Finances', async ({ page }) => {
  const html = readFileSync('index.html', 'utf8');
  await page.route('**/web-analysis-test', route => route.fulfill({ contentType: 'text/html',
    body: html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '') }));
  await page.goto('/web-analysis-test');
  const trip = page.locator('#tab-transactions + #tab-trip');
  await expect(trip).toHaveCount(1);
  await expect(trip.locator('use')).toHaveAttribute('href', '#tb-icon-sharing');
  await expect(page.locator('#tab-analysis')).toHaveAttribute('onclick', "showView('analysis')");
  await expect(page.locator('#view-analysis .analysis-hero')).toHaveCount(0);
  await expect(page.locator('#view-analysis .analysis-toolbar #analysis-refresh')).toHaveCount(1);
  await expect(page.locator('#view-analysis .analysis-toolbar #analysis-live-pill')).toHaveAttribute('role', 'status');
});
