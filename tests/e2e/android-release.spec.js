import { test, expect } from '@playwright/test';
import fs from 'node:fs';

async function chooseProjectLanguage(page, locale) {
  const language = page.locator('#project-language');
  await language.locator('summary').click();
  await language.locator('[data-project-language="' + locale + '"]').click();
}

const { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const projectPage = fs.readFileSync('public/projet.html', 'utf8');
const apkVersion = projectPage.match(/(?:travelbudget-|Whats-Left-)(\d+\.\d+\.\d+)(?:-\d{8}-\d{6})?-(?:debug\.apk|APK\.apk)/)[1];

for (const width of [1440, 390]) for (const theme of ['light', 'dark']) {
  test(`Android release link stays accessible ${width}px ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/projet.html');
    const download = page.locator('[data-latest-apk]');
    await expect(download).toHaveAttribute('href', /\/app-downloads\/apk\/(?:travelbudget-|Whats-Left-)(\d+\.\d+\.\d+)(?:-\d{8}-\d{6})?-(?:debug\.apk|APK\.apk)$/);
    await expect(download).toContainText(apkVersion);
    await expect(page.locator('.hero [data-latest-apk]')).toBeInViewport();
    await expect(page.locator('.hero-actions a[href="/"]')).toBeVisible();
    const direct = await download.getAttribute('href');
    await expect(page.locator('#app [data-apk-shortcut]')).toHaveAttribute('href', direct);

    const journal = page.locator('#project-journal');
    await expect(journal).not.toHaveAttribute('open', '');
    await journal.locator(':scope > summary').click();
    await journal.locator('.tb-journal-links a[href="#app"]').click();
    await expect(page).toHaveURL(/#app$/);
    await page.reload();
    await expect(download).toBeVisible();
    await expect(page.locator('[data-i18n="release.uploadSafety"]')).toContainText('sans suppression');
    await expect(page.locator('[data-i18n="release.edgeTypes"]')).toContainText('aucun déploiement serveur');
    await expect(journal.locator('.tb-journal-version strong')).toContainText(version);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await chooseProjectLanguage(page, 'en');
    await expect(download).toContainText(`APK ${apkVersion}`);
    await expect(page.locator('[data-i18n="release.uploadSafety"]')).toContainText('no longer deletes');
    await expect(page.locator('[data-i18n="release.edgeTypes"]')).toContainText('no server deployment');
    await expect(page.locator('[data-i18n^="app.cta.body."]')).toContainText(apkVersion);
  });
}
