import { expect, test } from '@playwright/test';

async function chooseProjectLanguage(page, locale) {
  const language = page.locator('#project-language');
  await language.locator('summary').click();
  await language.locator('[data-project-language="' + locale + '"]').click();
}

test.use({ serviceWorkers: 'block' });

for (const [width, colorScheme] of [[1440, 'light'], [390, 'dark']]) {
  test(`public demo: one expense, two shares, no network writes, reset (${width} px, ${colorScheme})`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const unsafe = [];
    await page.route('**/*', route => {
      const req = route.request();
      if (new URL(req.url()).origin === baseURL && req.method() === 'GET') return route.continue();
      unsafe.push(req.method() + ' ' + req.url());
      return route.abort();
    });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/projet.html');
    await expect(page.locator('#video-demo video').first()).toHaveAttribute('controls', '');
    await expect(page.locator('#video-demo')).toBeVisible();
    await page.getByRole('link', { name: 'Essayer la démo', exact: true }).click();
    await expect(page).toHaveURL(/#demo-transaction$/);
    const demo = page.locator('#demo');
    await demo.locator('[data-scenario="trip"]').click();
    const value = name => demo.locator(`#demo-${name}`);
    await expect(value('amount')).toHaveValue('60');
    await expect(value('balance')).toHaveText('300 NZD');
    await demo.getByRole('button', { name: 'Vérifier les parts' }).click();
    await expect(value('share-title')).toBeFocused();
    await expect(value('balance')).toHaveText('300 NZD');
    await expect(value('paid')).toHaveText('—');
    await expect(value('preview-personal')).toHaveText('30 NZD');
    await expect(value('preview-alex')).toHaveText('30 NZD');
    await expect(value('owed')).toHaveText('—');
    await demo.getByRole('button', { name: 'Modifier le montant' }).click();
    await expect(value('amount')).toBeFocused();
    await expect(value('amount')).toHaveValue('60');
    await demo.getByRole('button', { name: 'Vérifier les parts' }).click();
    await demo.getByRole('button', { name: 'Enregistrer la dépense' }).click();
    await expect(value('review-title')).toBeFocused();
    await expect(value('balance')).toHaveText('240 NZD');
    await expect(value('paid')).toHaveText('60 NZD');
    await expect(value('owed')).toHaveText('30 NZD');
    await expect(value('personal')).toHaveText('30 NZD');
    await expect(value('left')).toHaveText('120 NZD');

    await chooseProjectLanguage(page, 'en');
    await expect(demo.getByRole('heading', { name: 'Dinner in Taupō, two budgets.' })).toBeVisible();
    await expect(value('left')).toHaveText('120 NZD');
    await demo.getByRole('button', { name: 'Start over' }).click();
    await expect(value('amount')).toBeFocused();
    await expect(value('balance')).toHaveText('300 NZD');
    await expect(value('left')).toHaveText('150 NZD');

    await value('amount').fill('301');
    await demo.getByRole('button', { name: 'Check shares' }).click();
    await expect(value('amount')).toBeVisible();
    await expect(value('balance')).toHaveText('300 NZD');

    await value('amount').fill('61');
    await demo.getByRole('button', { name: 'Check shares' }).click();
    await demo.getByRole('button', { name: 'Save expense' }).click();
    await expect(value('balance')).toHaveText('239 NZD');
    await expect(value('personal')).toHaveText('30.5 NZD');
    await expect(value('left')).toHaveText('119.5 NZD');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(errors).toEqual([]);
    expect(unsafe).toEqual([]);
  });
}

test('project timeline leads with verified dates and keeps version as secondary information', async ({ page }) => {
  await page.goto('/projet.html');
  const rows = page.locator('#releaseTimeline [data-release-entry]');
  const releases = await page.locator('#releaseSource .release-row[data-release-date]').evaluateAll(els =>
    els.map(el => ({ date: el.dataset.releaseDate, version: el.querySelector('strong')?.textContent })).sort((a, b) => b.date.localeCompare(a.date))
  );
  const { date, version } = releases[0];
  const formatted = date.split('-').reverse().join('/');
  await expect(rows.first().locator('.release-version')).toHaveText(formatted);
  await expect(rows.first().locator('small')).toContainText(version);
  const dates = await rows.evaluateAll(els => els.map(el => el.dataset.releaseDate).filter(Boolean));
  expect(dates.length).toBeGreaterThan(10);
  expect(dates).toEqual([...dates].sort().reverse());
  await expect(page.locator('#releaseSpotlight strong').first()).toHaveText(formatted);
  await expect(page.locator('.release-pulse-card').first()).toContainText(formatted);
});

for (const [width, lang] of [[1440, 'fr'], [390, 'en']]) {
  test(`project links to Google Play and preserves optional test requests (${width}px, ${lang})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ colorScheme: width === 390 ? 'dark' : 'light', reducedMotion: 'reduce' });
    await page.goto('/projet.html');
    await expect(page.locator('header').getByRole('link', { name: 'Se connecter' })).toHaveAttribute('href', '/');
    await expect(page.locator('.hero').getByRole('link', { name: 'Ouvrir l’app web gratuite' })).toHaveAttribute('href', '/');
    await page.goto('/projet.html#alpha-fermee');
    await expect(page).toHaveURL(/#alpha-fermee$/);
    const section = page.locator('#alpha-fermee');
    await expect(section.getByRole('heading', { name: 'What’s Left est disponible sur Google Play' })).toBeInViewport();
    const language = page.locator('#project-language');
    await chooseProjectLanguage(page, lang);
    await expect(language.locator('[data-project-language-flag]')).toHaveAttribute('src', '/flag-' + lang + '.svg');
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await expect(section).toContainText('10.5.411');
    await expect(section).not.toContainText('13 / 14');
    await expect(section.locator('time')).toHaveAttribute('datetime', '2026-12-12');
    const target = lang === 'en' ? '/alpha-request-received' : '/alpha-demande-recue';
    const submit = section.getByRole('button', { name: lang === 'en' ? 'Send my request' : 'Envoyer ma demande' });
    const email = section.locator('#alpha-email');
    const form = section.locator('form');
    await expect(form).toHaveAttribute('action', new RegExp(`${target}$`));
    await expect(form).toHaveAttribute('data-netlify', 'true');
    await expect(form).toHaveAttribute('netlify-honeypot', 'bot-field');
    await expect(section.locator('[data-alpha-privacy]')).toHaveAttribute('href', new RegExp(`#${lang}-alpha$`));
    await expect(section.locator('a[href*="play.google.com/store/apps/details"]')).toHaveAttribute('href', 'https://play.google.com/store/apps/details?id=fr.pecloud.travelbudget');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    let received;
    await page.route(`**${target}`, async route => {
      expect(route.request().method()).toBe('POST');
      received = Object.fromEntries(new URLSearchParams(route.request().postData()));
      // Netlify serves the registered success file even when the POST URL is English.
      const copy = await route.fetch({ url: new URL('/alpha-demande-recue.html', route.request().url()).href, method: 'GET' });
      await route.fulfill({ response: copy });
    });
    await submit.click();
    expect(received).toBeUndefined();
    expect(await email.evaluate(el => el.validity.valueMissing)).toBe(true);
    await email.fill('alpha-test@example.test');
    await submit.click();
    await expect(page).toHaveURL(new RegExp(`${target}$`));
    await expect(page.getByRole('heading', { name: lang === 'en' ? 'Your request has been sent' : 'Ta demande a bien été envoyée' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    expect(received).toEqual({ 'form-name': 'travelbudget-alpha', language: lang, 'bot-field': '', email: 'alpha-test@example.test' });
  });
}

test('direct English project URL carries through to the privacy notice', async ({ page }) => {
  await page.goto('/projet.html?lang=en#alpha-fermee');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.locator('[data-alpha-privacy]').click();
  await expect(page.locator('#en-alpha')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

for (const [width, colorScheme] of [[1440, 'dark'], [390, 'light']]) {
  test(`all project demos share the guided surface and keep the video together (${width}px, ${colorScheme})`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const unsafe = [];
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      if (new URL(route.request().url()).origin === baseURL && route.request().method() === 'GET') return route.continue();
      unsafe.push(route.request().method());
      return route.abort();
    });
    await page.goto('/projet.html#demo-fx');
    const hub = page.locator('#demo');
    await expect(page.locator('section#modules, a[href="#modules"]')).toHaveCount(0);
    await expect(hub.locator('#modules')).toHaveCount(1);
    const journeys = page.locator('#demo-journey');
    await expect(hub.locator('#video-demo video')).toHaveCount(3);
    for (const [id, file] of [['video-transaction', 'transaction'], ['video-voyage', 'voyage']]) {
      const video = hub.locator(`#${id} video`);
      await expect(video).toHaveAttribute('preload', 'none');
      await expect(video).toHaveAttribute('poster', `./demo-media/travelbudget-tuto-${file}-poster.jpg`);
      await expect(video.locator('source')).toHaveAttribute('src', `./demo-media/travelbudget-tuto-${file}.mp4`);
    }

    await expect(hub.getByRole('navigation', { name: 'Démonstrations' }).getByRole('link')).toHaveCount(6);
    await expect(journeys.getByRole('heading', { name: 'Convertir sans toucher à la réserve' })).toBeVisible();
    await expect(hub.locator('#demo-trip')).toBeHidden();

    const review = () => journeys.getByRole('button', { name: 'Vérifier la saisie' }).click();
    const confirm = () => journeys.getByRole('button', { name: 'Valider la simulation' }).click();
    const open = name => hub.getByRole('link', { name, exact: true }).click();
    await review();
    await expect(journeys.getByRole('heading', { name: 'Vérifier les données' })).toBeFocused();
    await journeys.getByRole('button', { name: 'Modifier la saisie' }).click();
    await journeys.getByLabel('Solde source (EUR)').fill('400');
    await review();
    await confirm();
    await expect(journeys.locator('dd')).toHaveText(['0 EUR', '0 USD', '500 EUR']);
    await journeys.getByRole('button', { name: 'Recommencer' }).click();
    await expect(journeys.getByLabel('Solde source (EUR)')).toHaveValue('1200');
    await review();
    await confirm();
    await expect(journeys.locator('dd')).toHaveText(['700 EUR', '759,5 USD', '500 EUR']);

    await open('Transaction');
    await journeys.getByLabel('Transport (EUR)').fill('90');
    await review();
    await confirm();
    await expect(journeys.locator('dd')).toHaveText(['210 EUR', '90 EUR', '-10 EUR']);

    await open('Documents');
    await journeys.getByLabel('Justificatif').selectOption('1');
    await journeys.getByLabel('Élément associé').selectOption('1');
    await review();
    await confirm();
    await expect(journeys.locator('dd')).toHaveText(['Reçu de transport', 'Dépense Trip']);
    await chooseProjectLanguage(page, 'en');
    await expect(journeys.locator('dd')).toHaveText(['Transport receipt', 'Trip expense']);
    await chooseProjectLanguage(page, 'fr');

    await open('Sport');
    await review();
    await confirm();
    await expect(journeys.locator('dd')).toHaveText(['1', '8', '240 kg']);

    await open('Alimentation');
    await journeys.getByLabel('Portion (g)').fill('80');
    await review();
    await confirm();
    await expect(journeys.locator('dd')).toHaveText(['80 g', '304 kcal', '10,4 g']);
    await expect(journeys.getByRole('heading', { name: 'Voir le résultat' })).toBeFocused();
    await expect(page).toHaveURL(/#demo-nutrition$/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.goBack();
    await expect(journeys.locator('dd')).toHaveText(['1', '8', '240 kg']);
    await page.goto('/projet.html#lab');
    await expect(hub.locator('#demo-trip')).toBeVisible();
    await expect(hub.locator('#lab')).toHaveCount(1);
    await hub.getByRole('link', { name: 'Voir la vidéo' }).click();
    await expect(page).toHaveURL(/#video-demo$/);
    expect(errors).toEqual([]);
    expect(unsafe).toEqual([]);
  });
}

test('Direct APK and public Google Play release are distinct in both languages', async ({ page }) => {
  await page.goto('/projet.html#app');
  await expect(page.locator('#app')).toContainText('Le téléchargement direct de l’APK reste une option distincte.');
  await expect(page.locator('#trust')).toContainText('Version publique Android');
  await expect(page.locator('a[data-latest-apk]').first()).toHaveAttribute('href', /(?:travelbudget-|Whats-Left-)(\d+\.\d+\.\d+)(?:-\d{8}-\d{6})?-(?:debug\.apk|APK\.apk)$/);
  await chooseProjectLanguage(page, 'en');
  await expect(page.locator('#app')).toContainText('The direct APK download remains a separate option.');
  await expect(page.locator('#trust')).toContainText('Public Android release');
  await expect(page.locator('main')).not.toContainText('BudgetPacker');
});

test('landing leads with a real product capture, with support material behind the project journal', async ({ page }) => {
  for (const [width, lang, theme] of [[1440, 'fr', 'light'], [390, 'en', 'dark']]) {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.goto('/projet.html?lang=' + lang);
    await expect(page.locator('.tb-product-shot img')).toBeVisible();
    await expect.poll(() => page.locator('.tb-product-shot img').evaluate(img => img.naturalWidth)).toBeGreaterThan(900);
    await expect(page.locator('#atlas')).toBeHidden();
    await expect(page.locator('#alpha-title')).toBeVisible();
    await page.locator('#faq summary').first().click();
    await expect(page.locator('#faq details p').first()).toBeVisible();
    await page.locator('#project-journal > summary').click();
    await page.locator('.tb-journal-links a[href="#atlas"]').click();
    await expect(page.locator('#atlas')).toBeVisible();
    await expect(page).toHaveURL(/#atlas$/);
    await page.reload();
    await expect(page.locator('#atlas')).toBeVisible();
    await expect(page.locator('#app [data-apk-shortcut]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});

for (const width of [1440, 390]) {
  test(`Spanish project page, interactive demo and Alpha receipt stay localized (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto('/projet.html');
    const language = page.locator('#project-language');
    await chooseProjectLanguage(page, 'es');
    await expect(page).toHaveURL(/lang=es/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(page.getByRole('heading', { name: 'Descubre cuánto te queda.' })).toBeVisible();
    await expect(language.locator('[data-project-language-flag]')).toHaveAttribute('src', '/flag-es.svg');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await page.getByRole('link', { name: 'Tipos de cambio', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Cambiar dinero sin tocar la reserva' })).toBeVisible();
    await page.getByRole('button', { name: 'Revisar los datos' }).click();
    await page.getByRole('button', { name: 'Confirmar la simulación' }).click();
    await expect(page.getByText('Equivalente simulado', { exact: true })).toBeVisible();

    await page.goto('/projet.html?lang=es#alpha-fermee');
    await expect(page.getByRole('heading', { name: 'What’s Left ya está en Google Play' })).toBeVisible();
    await expect(page.locator('[data-alpha-privacy]')).toHaveAttribute('href', '/privacy.html#en-alpha');
    let submitted;
    await page.route('**/alpha-solicitud-recibida', async route => {
      expect(route.request().method()).toBe('POST');
      submitted = Object.fromEntries(new URLSearchParams(route.request().postData()));
      const receipt = await route.fetch({ url: new URL('/alpha-solicitud-recibida.html',route.request().url()).href, method: 'GET' });
      await route.fulfill({ response: receipt });
    });
    await page.locator('#alpha-email').fill('alpha-test@example.test');
    await page.getByRole('button', { name: 'Enviar mi solicitud' }).click();
    await expect(page.getByRole('heading', { name: 'Hemos recibido tu solicitud' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    expect(submitted).toEqual({ 'form-name': 'travelbudget-alpha', language: 'es', 'bot-field': '', email: 'alpha-test@example.test' });
  });
}

test('French What’s Left copy keeps attribution and waitlist form values intact', async ({ page }) => {
  await page.goto('/whats-left/index.html?lang=fr&utm_source=tiktok');
  await expect(page.getByRole('heading', { name: /Combien peux-tu encore dépenser/ })).toBeVisible();
  await expect(page.locator('input[name=source]')).toHaveValue('tiktok');
  const picker = page.locator('#wl-language');
  const trigger = picker.locator('summary');
  await expect(trigger).toHaveAccessibleName('Langue de la page: Français');
  await expect(trigger.locator('img')).toHaveAttribute('src', '/flag-fr.svg');
  await expect(trigger).toHaveText('');
  await expect(picker.getByRole('button', { name: 'Français' })).toBeHidden();
  await trigger.press('Enter');
  for (const label of ['Français', 'English', 'Español']) {
    await expect(picker.getByRole('button', { name: label })).toBeVisible();
  }
  await picker.getByRole('button', { name: 'Español' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(trigger.locator('img')).toHaveAttribute('src', '/flag-es.svg');
  await expect(picker.getByRole('button', { name: 'Español' })).toBeHidden();
  await expect(page.locator('input[name=source]')).toHaveValue('tiktok');
  await expect(page.locator('form[name=whats-left-waitlist]')).toHaveAttribute('action','/whats-left/thanks/');
  expect(await page.locator('select[name=preference] option').evaluateAll(options => options.map(option => option.value))).toEqual(['','beta','launch','both']);
  await page.goto('/whats-left/privacy/index.html?lang=fr');
  await expect(page.getByRole('heading', { name: 'Confidentialité de la liste d’attente' })).toBeVisible();
});

for (const [lang, button] of [['fr', 'Installer sur Google Play'], ['en', 'Get it on Google Play'], ['es', 'Descargar en Google Play']]) {
  test(`public Google Play link on both pages (${lang})`, async ({ page }) => {
    const play = 'https://play.google.com/store/apps/details?id=fr.pecloud.travelbudget';
    await page.goto('/whats-left/index.html?lang=' + lang);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    const cta = page.locator('.hero').getByRole('link', { name: button });
    await expect(cta).toHaveAttribute('href', play);
    await expect(cta).toBeInViewport();
    await expect(page.locator('form[name="whats-left-waitlist"]')).toHaveAttribute('data-netlify', 'true');
    await page.locator('[data-project-link]').click();
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await expect(page.locator('.hero').getByRole('link', { name: button })).toHaveAttribute('href', play);
    await expect(page.locator('#alpha-fermee').getByRole('link', { name: button })).toHaveAttribute('href', play);
    await expect(page.locator('a[href*="apps/testing"]')).toHaveCount(0);
  });
}
