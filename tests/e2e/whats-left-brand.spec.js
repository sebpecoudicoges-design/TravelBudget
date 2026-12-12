import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });
test('project and signed-out app share What’s Left branding without changing onboarding links', async ({ page, request }) => {
  await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  const budgetHeadline = {
    fr: 'Combien peux-tu encore dépenser ?',
    en: 'Know what you have left.',
    es: 'Descubre cuánto te queda.',
  };
  for (const lang of ['fr', 'en', 'es']) {
    await page.goto('/projet.html?lang=' + lang);
    await expect(page).toHaveTitle(/^What’s Left/);
    await expect(page.locator('h1')).toHaveText(budgetHeadline[lang]);
    await expect(page.locator('[data-i18n="landing.try"]')).toHaveAttribute('href', '#demo-transaction');
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /budget|presupuesto/i);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    const switcher = page.locator('#project-language');
    const summary = switcher.locator('summary');
    const options = switcher.locator('[data-project-language]');
    await expect(summary).toHaveText('');
    await expect(summary.locator('img')).toHaveAttribute('src', '/flag-' + lang + '.svg');
    await expect(options.first()).toBeHidden();
    await summary.focus();
    await summary.press('Enter');
    await expect(options).toHaveText(['Français', 'English', 'Español']);
    await expect(options.locator('img')).toHaveCount(3);
    await expect(options.filter({ has: page.locator('img[src="/flag-' + lang + '.svg"]') })).toHaveAttribute('aria-current', 'true');
    await summary.press('Escape');
    await expect(options.first()).toBeHidden();
    const iphone = page.locator('#installer-iphone');
    await iphone.locator('summary').click();
    await expect(iphone.locator('p')).toContainText('Safari');
    await expect(iphone.locator('a')).toHaveAttribute('href', '/');
    await iphone.locator('summary').click();
    await expect(page.locator('header .brand')).toContainText('What’s Left');
    await expect.poll(() => page.locator('header .brand img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    await expect(page.locator('[data-i18n="landing.web"]')).toHaveAttribute('href', '/');
    await expect(page.locator('form[name="travelbudget-alpha"]')).toHaveCount(1);
    await expect(page.locator('.hero [data-i18n="landing.play"]')).toHaveAttribute('href', 'https://play.google.com/store/apps/details?id=fr.pecloud.travelbudget');
    await expect(page.locator('#apk-download')).toHaveAttribute('href', /travelbudget-10\.5\.411.*\.apk$/);
  }
  await page.locator('[data-i18n="landing.web"]').click();
  await expect(page).toHaveTitle('What’s Left');
  await expect(page.locator('#auth-overlay')).toContainText('What’s Left');
  await expect.poll(() => page.locator('#auth-overlay img[src="/pwa-icon.svg"]').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ name: 'What’s Left', short_name: 'What’s Left', start_url: '/', scope: '/' });
  expect(await (await request.get('/pwa-icon.svg')).text()).toBe(await (await request.get('/whats-left/mark.svg')).text());
});
