import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

for (const width of [1440, 390, 320]) for (const dark of [false, true]) {
  test(`sign-in fields fit and language switches without clearing input (${width}, dark=${dark})`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 660 });
    const origin = new URL(baseURL).origin;
    const requests = [];
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      requests.push(url.pathname);
      return route.abort();
    });
    await page.route('**/vendor/supabase-*.js', (route) => route.fulfill({
      contentType: 'application/javascript',
      body: `window.supabase = { createClient: () => ({ auth: {
        getSession: async () => ({ data: { session: null }, error: null }),
        getUser: async () => ({ data: { user: null }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      } }) };`,
    }));
    await page.goto('/');
    await expect(page.locator('#auth-overlay')).toBeVisible();
    await page.evaluate(({ dark, width }) => {
      document.body.classList.toggle('theme-dark', dark);
      if (width <= 390) document.body.classList.add('tb-capacitor-app');
    }, { dark, width });

    const overlay = page.locator('#auth-overlay');
    const fr = overlay.getByRole('button', { name: 'Français' });
    const en = overlay.getByRole('button', { name: 'English' });
    const email = overlay.locator('#auth-email');
    const pass = overlay.locator('#auth-pass');
    const confirm = overlay.locator('#auth-pass-confirm');
    await expect(fr).toHaveAttribute('aria-pressed', 'true');
    await expect(fr.locator('img')).toHaveAttribute('src', '/flag-fr.svg');
    await expect(en.locator('img')).toHaveAttribute('src', '/flag-en.svg');
    await overlay.locator('#auth-tab-signup').click();
    await email.fill('voyageur@example.test');
    await pass.fill('demo-only');
    await confirm.fill('demo-only');
    await en.focus();
    await en.press('Enter');
    await expect(en).toHaveAttribute('aria-pressed', 'true');
    await expect(en).toBeFocused();
    await expect(fr).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(overlay.getByRole('group', { name: 'Language' })).toBeVisible();
    await expect(overlay.locator('#auth-title')).toHaveText('Create your account');
    await expect(overlay.locator('#auth-msg')).toHaveText('Create your account to get started.');
    await expect(overlay.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    await expect(email).toHaveValue('voyageur@example.test');
    await expect(pass).toHaveValue('demo-only');
    await expect(confirm).toHaveValue('demo-only');

    const geometry = await overlay.evaluate((el) => {
      const panel = el.querySelector('.auth-panel').getBoundingClientRect();
      const box = el.querySelector('.auth-box').getBoundingClientRect();
      const fits = [...el.querySelectorAll('.auth-field input')].every((input) => {
        const rect = input.getBoundingClientRect();
        return rect.left >= panel.left - 1 && rect.right <= panel.right + 1;
      });
      return { fits, inViewport: box.left >= 0 && box.right <= el.clientWidth + 1,
        noHorizontalScroll: el.scrollWidth <= el.clientWidth + 1 };
    });
    expect(geometry).toEqual({ fits: true, inViewport: true, noHorizontalScroll: true });
    await confirm.fill('different');
    await overlay.locator('#auth-submit').click();
    await expect(overlay.locator('#auth-msg')).toHaveText('Passwords do not match.');
    await fr.click();
    await expect(overlay.locator('#auth-title')).toHaveText('Creer ton compte');
    await expect(overlay.locator('#auth-msg')).toHaveText('Passwords do not match.');
    await expect(confirm).toHaveValue('different');
    await en.click();
    await expect(en).toHaveAttribute('aria-pressed', 'true');
    await overlay.locator('#auth-tab-recovery').click();
    await expect(overlay.locator('#auth-submit')).toHaveText('Send reset link');
    await expect(pass).toBeHidden();
    await expect(confirm).toBeHidden();
    await expect(email).toHaveValue('voyageur@example.test');

    const es = overlay.getByRole('button', { name: 'Español' });
    await expect(es.locator('img')).toHaveAttribute('src', '/flag-es.svg');
    await es.click();
    await expect(es).toHaveAttribute('aria-pressed', 'true');
    await expect(overlay.getByRole('group', { name: 'Idioma' })).toBeVisible();
    await expect(overlay.locator('#auth-submit')).toHaveText('Enviar enlace de restablecimiento');
    await expect(email).toHaveValue('voyageur@example.test');
    await page.reload();
    await expect(es).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(overlay.locator('#auth-submit')).toHaveText('Iniciar sesión');
    await en.click();
    await expect(en).toHaveAttribute('aria-pressed', 'true');
    await expect(overlay.locator('#auth-submit')).toHaveText('Sign in');
    await fr.click();
    await expect(overlay.locator('#auth-submit')).toHaveText('Se connecter');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    expect(requests.filter((p) => p.includes('/auth/v1/'))).toEqual([]);
  });
}
