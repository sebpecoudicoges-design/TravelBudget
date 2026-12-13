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
    const language = overlay.locator('#tbAuthLanguage');
    const chooser = overlay.locator('.tb-auth-language .tb-flag-menu__trigger');
    const flag = chooser.locator('img');
    const selectLanguage = async locale => {
      await chooser.click();
      await overlay.locator('.tb-flag-menu__option[data-locale="' + locale + '"]').click();
      await expect(language).toHaveValue(locale);
    };
    const email = overlay.locator('#auth-email');
    const pass = overlay.locator('#auth-pass');
    const confirm = overlay.locator('#auth-pass-confirm');
    await expect(language).toHaveValue('fr');
    await expect(flag).toHaveAttribute('src', /flag-fr\.svg/);
    await expect(language.locator('option')).toHaveText(['Français', 'English', 'Español']);
    await overlay.locator('#auth-tab-signup').click();
    await email.fill('voyageur@example.test');
    await pass.fill('demo-only');
    await confirm.fill('demo-only');
    await chooser.focus();
    await chooser.press('ArrowDown');
    await overlay.locator('.tb-flag-menu__option[data-locale="fr"]').press('ArrowDown');
    await overlay.locator('.tb-flag-menu__option[data-locale="en"]').press('Enter');
    await expect(language).toHaveValue('en');
    await expect(flag).toHaveAttribute('src', /flag-en\.svg/);
    await expect(chooser).toBeFocused();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(overlay.getByRole('button', { name: /language/i })).toBeVisible();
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
    await expect(overlay.locator('#auth-pass-feedback')).toHaveText('Passwords do not match.');
    await selectLanguage('fr');
    await expect(overlay.locator('#auth-title')).toHaveText('Creer ton compte');
    await expect(overlay.locator('#auth-pass-feedback')).toHaveText('Les deux mots de passe ne correspondent pas.');
    await expect(confirm).toHaveValue('different');
    await selectLanguage('en');
    await expect(language).toHaveValue('en');
    await overlay.locator('#auth-tab-recovery').click();
    await expect(overlay.locator('#auth-submit')).toHaveText('Send reset link');
    await expect(pass).toBeHidden();
    await expect(confirm).toBeHidden();
    await expect(email).toHaveValue('voyageur@example.test');

    await selectLanguage('es');
    await expect(language).toHaveValue('es');
    await expect(flag).toHaveAttribute('src', /flag-es\.svg/);
    await expect(overlay.getByRole('button', { name: /idioma/i })).toBeVisible();
    await expect(overlay.locator('#auth-submit')).toHaveText('Enviar enlace de restablecimiento');
    await expect(email).toHaveValue('voyageur@example.test');
    await page.reload();
    await expect(language).toHaveValue('es');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(overlay.locator('#auth-submit')).toHaveText('Iniciar sesión');
    await selectLanguage('en');
    await expect(language).toHaveValue('en');
    await expect(overlay.locator('#auth-submit')).toHaveText('Sign in');
    await selectLanguage('fr');
    await expect(overlay.locator('#auth-submit')).toHaveText('Se connecter');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    expect(requests.filter((p) => p.includes('/auth/v1/'))).toEqual([]);
  });
}

for (const [width, theme] of [[1440, 'light'], [390, 'dark']]) {
  test(`public pages link to the project and the right auth form (${width}, ${theme})`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ colorScheme: theme });
    const origin = new URL(baseURL).origin;
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await page.route('**/vendor/supabase-*.js', route => route.fulfill({
      contentType: 'application/javascript',
      body: `window.supabase = { createClient: () => ({ auth: {
        getSession: async () => ({ data: { session: null }, error: null }),
        getUser: async () => ({ data: { user: null }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      } }) };`,
    }));
    const landing = '/whats-left/index.html?lang=fr&utm_source=tiktok';
    const project = '/projet.html?lang=fr&utm_source=tiktok';
    const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

    await page.goto(landing);
    await expect(page.getByRole('link', { name: 'Découvrir le projet' })).toBeVisible();
    expect(await noOverflow()).toBe(true);
    await page.getByRole('link', { name: 'Découvrir le projet' }).click();
    await expect(page).toHaveURL(origin + project);
    await expect(page.getByRole('heading', { name: 'À propos de What’s Left' })).toBeVisible();
    expect(await noOverflow()).toBe(true);
    for (const path of [landing, project]) {
      await page.goto(path);
      const header = page.locator('header');
      const signup = header.getByRole('link', { name: 'Créer un compte', exact: true });
      const signin = header.getByRole('link', { name: 'Se connecter', exact: true });
      await expect(signup).toBeInViewport();
      await expect(signin).toBeInViewport();
      await signup.click();
      await expect(page.locator('#auth-overlay #auth-tab-signup')).toHaveClass(/\bactive\b/);
      await expect(page.locator('#auth-pass-confirm')).toBeVisible();
      await page.goto(path);
      await signin.click();
      await expect(page.locator('#auth-overlay #auth-tab-signin')).toHaveClass(/\bactive\b/);
      await expect(page.locator('#auth-pass-confirm')).toBeHidden();
    }
  });
}
