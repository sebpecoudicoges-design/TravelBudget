import { expect, test } from '@playwright/test';

for (const [width, theme, lang, title, emailLabel] of [
  [1440, 'light', 'fr', 'Contacter le support', 'Ouvrir le brouillon e-mail'],
  [390, 'dark', 'en', 'Contact support', 'Open email draft'],
  [390, 'light', 'es', 'Contactar con soporte', 'Abrir borrador de correo'],
]) {
  test(`support drafts an opt-in, redacted report at ${width}px in ${theme} (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.route('**/__forms.html', route => route.fulfill({ status: 404 }));
    await page.route('**/support-test', route => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><meta charset="utf-8"><div id="view-help"><div id="help-root"><div class="form-row"></div></div></div>',
    }));
    await page.goto('/support-test');
    await page.addStyleTag({ url: '/src/ui/premium-theme.css' });
    await page.evaluate(({ lang, theme }) => {
      document.body.classList.toggle('theme-dark', theme === 'dark');
      window.state = {};
      window.tbT = k => k;
      window.tbGetLang = () => lang;
      window.TB_VERSION = '10.5.403';
      window.tbOfflineQueueCount = () => 1;
      window.tbOfflineQueuePending = () => [{ meta: { label: 'secret-item', amount: 991.05, currency: 'EUR' } }];
      window.__errorBus = {
        pending: () => [{ email: 'secret@example.test' }],
        get: () => [{
          type: 'auth.error', severity: 'warn', created_at: '2026-12-03T19:15:41.123Z',
          message: 'secret-message', url: 'https://example.test/reset?token=secret-token',
          details: { password: 'secret-password' }, stack: 'secret-stack',
        }, { type: 'secret-kind', severity: 'secret-level' }],
      };
      document.addEventListener('click', event => {
        const link = event.target.closest('a[href^="mailto:"]');
        if (link) {
          event.preventDefault();
          window.draftedMailto = link.href;
        }
      });
    }, { lang, theme });
    await page.addScriptTag({ url: '/legacy/js/31_help_faq.js' });
    await page.evaluate(() => window.renderHelpFaq());
    await page.getByRole('button', { name: title, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: title });
    const preview = dialog.locator('#tb-support-preview');
    const comment = dialog.locator('#tb-support-comment');
    const include = dialog.getByRole('checkbox');
    const draft = dialog.getByRole('link', { name: emailLabel });
    await expect(draft).toBeVisible();
    await expect(dialog.locator('[data-support-send]')).toBeHidden();
    await expect(dialog).toBeVisible();
    expect(await preview.inputValue()).toContain('TravelBudget 10.5.403');
    expect(await preview.inputValue()).toContain('auth.error (warn)');
    expect(await preview.inputValue()).not.toMatch(/secret|991.05/);
    expect(await page.evaluate(() => window.draftedMailto)).toBeUndefined();
    expect(await dialog.evaluate(el => el.scrollWidth === el.clientWidth && el.getBoundingClientRect().width < innerWidth)).toBe(true);
    await comment.fill('Erreur à l’ouverture & écran vide ?');
    await page.evaluate(() => window.dispatchEvent(new Event('tb:error_log_changed')));
    await expect(comment).toHaveValue('Erreur à l’ouverture & écran vide ?');
    expect(await preview.inputValue()).toContain('Erreur à l’ouverture & écran vide ?');
    await include.uncheck();
    await expect(preview).toHaveValue('Erreur à l’ouverture & écran vide ?');
    await include.check();
    await draft.click();
    const mailto = new URL(await page.evaluate(() => window.draftedMailto));
    expect(mailto.pathname).toBe('seb.pecoud.icoges@gmail.com');
    expect(mailto.searchParams.get('subject')).toBe(`[TravelBudget] ${title}`);
    expect(mailto.searchParams.get('body').replaceAll('\r\n', '\n')).toBe(await preview.inputValue());
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await page.getByRole('button', { name: title, exact: true }).click();
    await expect(comment).toHaveValue('');
    await expect(page.locator('[data-diag-export]')).toBeVisible();
  });
}
