import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block', locale: 'fr-FR' });

for (const [width, theme] of [[1440, 'light'], [390, 'dark'], [320, 'light']]) {
  test(`first steps demo resumes without touching account data (${width}px ${theme})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    const requests = [];
    page.on('request', request => requests.push([request.method(), new URL(request.url()).pathname]));
    await page.goto(`/premiers-pas/index.html?theme=${theme}`);
    const action = name => page.locator(`[data-action="${name}"]`);
    const submit = name => page.locator(`#${name} button[type=submit]`).click();
    await expect(page.getByText('Exercice · données fictives')).toBeVisible();
    await expect(page.locator('#tbGuideLanguage')).toHaveCSS('background-image', /flag-fr\.svg/);
    await page.evaluate(() => localStorage.setItem('tb-test-normal-app-sentinel', 'keep'));
    await page.getByRole('searchbox', { name: 'Rechercher une devise' }).fill('au');
    await expect(page.locator('[name=demoBase] option').first()).toHaveAttribute('value', 'AUD');
    await expect(page.locator('[name=demoBase]')).toHaveValue('EUR');
    await action('start').click();
    await submit('journey');
    await expect(page.getByLabel('Devise du moyen de paiement')).toHaveJSProperty('tagName', 'SELECT');
    await submit('wallet');
    await submit('personal');
    await submit('group');
    const currency = page.getByLabel('Devise du wallet');
    await page.getByLabel('Wallet du paiement').selectOption('local');
    await expect(currency).toHaveAttribute('readonly', '');
    await expect(currency).toHaveValue('NZD');
    await action('pause').click();
    await page.reload();
    await action('start').click();
    await expect(currency).toHaveValue('NZD');
    await submit('share');
    await action('setup').click();
    await expect(page.getByLabel(/E-mail de connexion/)).toHaveValue('');
    await page.getByLabel(/WhatsApp/).fill('+00012345678');
    await submit('profile');
    await expect(page.getByRole('heading', { name: 'Prépare ton premier voyage' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    expect(await page.evaluate(() => ({
      app: localStorage.getItem('tb-test-normal-app-sentinel'),
      stored: localStorage.getItem('travelbudget-first-steps-demo-v1')
    }))).toMatchObject({ app: 'keep', stored: expect.not.stringContaining('00012345678') });
    expect(requests.every(([method, path]) => method === 'GET' && (/^\/premiers-pas\//.test(path) || ['/pwa-icon.svg', '/language-flags.css', '/flag-fr.svg', '/flag-en.svg', '/flag-es.svg', '/guided-setup/currency-picker.js'].includes(path)))).toBe(true);
  });
}

test('a connected French account can replay from Help without resetting the profile', async ({ page, baseURL }) => {
  await installConnectedFixture(page, baseURL);
  await page.goto('/?freeze=1');
  await expect(page.locator('#tab-help')).toBeVisible({ timeout: 20_000 });
  await page.locator('#tab-help').click();
  await page.getByRole('button', { name: 'Ouvrir le tutoriel Premiers pas' }).click();
  await expect(page).toHaveURL(/\/premiers-pas\/index\.html/);
  await expect(page.getByText('Exercice · données fictives')).toBeVisible();
  await page.locator('[data-action="start"]').click();
  for (const id of ['journey', 'wallet', 'personal']) await page.locator(`#${id} button[type=submit]`).click();
  await page.locator('[data-action="finish"]').click();
  await page.locator('[data-action="setup"]').click();
  const email = page.getByLabel('E-mail de connexion');
  await expect(email).toHaveValue('startup@example.invalid');
  await expect(email).toHaveAttribute('readonly', '');
  expect(new URL(page.url()).hash).toBe('');
  expect(await page.evaluate(() => sessionStorage.getItem('tb-first-steps-handoff'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('travelbudget-first-steps-demo-v1'))).not.toContain('startup@example.invalid');
  await page.reload();
  await expect(email).toHaveValue('');
});

test('English Help opens the same first steps tutorial', async ({ page, baseURL }) => {
  await installConnectedFixture(page, baseURL);
  await page.addInitScript(() => localStorage.setItem('tb_lang_v1', 'en'));
  await page.goto('/?freeze=1');
  await expect(page.locator('#tab-help')).toBeVisible({ timeout: 20_000 });
  await page.locator('#tab-help').click();
  await page.getByRole('button', { name: 'Open the First steps tutorial' }).click();
  await expect(page).toHaveURL(/premiers-pas\/index\.html\?lang=en/);
  await expect(page.getByRole('heading', { name: 'Your trip, your budget' })).toBeVisible();
  await expect(page.locator('#tbGuideLanguage')).toHaveValue('en');
});

test('leaving the exercise saves real Settings only after explicit confirmation', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  const settings = { ...fixtureTables.settings[0], birth_date: '1990-01-01' };
  const profile = { ...fixtureTables.profiles[0], role: 'test', whatsapp_phone_e164: null };
  const updates = [];
  let rejectNext = true;
  await installConnectedFixture(page, baseURL, { tables: { ...fixtureTables, settings: [settings], profiles: [profile] } });
  await page.route('**/rest/v1/{settings,profiles}?*', async route => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    const url = new URL(route.request().url());
    const table = url.pathname.split('/').at(-1);
    const draft = route.request().postDataJSON();
    expect(url.searchParams.get(table === 'settings' ? 'user_id' : 'id')).toBe('eq.' + fixtureUser);
    if (rejectNext) {
      rejectNext = false;
      return route.fulfill({ status: 503, json: { message: 'Synthetic temporary failure' } });
    }
    updates.push([table, draft]);
    const target = table === 'settings' ? settings : profile;
    Object.assign(target, draft);
    return route.fulfill({ json: target });
  });
  await page.goto('/premiers-pas/index.html');
  await page.locator('[data-action="start"]').click();
  for (const id of ['journey', 'wallet', 'personal']) await page.locator(`#${id} button[type=submit]`).click();
  await page.locator('[data-action="finish"]').click();
  await page.locator('[data-action="setup"]').click();
  await page.locator('#profile button[type=submit]').click();
  const journey = page.locator('#journey');
  await journey.locator('[name="name"]').fill('Voyage fictif');
  await journey.locator('[name="country"]').selectOption('NZ');
  await journey.locator('[name="start"]').fill('2027-01-01');
  await journey.locator('[name="end"]').fill('2027-01-15');
  await journey.locator('[name="goal"]').fill('60');
  await journey.locator('button[type=submit]').click();
  await page.getByRole('link', { name: 'Démarrer le vrai paramétrage guidé' }).click();
  await expect(page.locator('#view-settings')).toBeVisible({ timeout: 20_000 });
  const dialog = page.getByRole('dialog', { name: '1 sur 2 · Ton compte' });
  await expect(dialog.getByLabel('E-mail de connexion')).toHaveValue('startup@example.invalid');
  await expect(dialog.getByLabel('Devise de base du compte')).toHaveValue('EUR');
  await expect(dialog.getByLabel('Date de naissance (facultatif)')).toHaveValue('1990-01-01');
  expect(updates).toEqual([]);
  await dialog.getByLabel('Devise de base du compte').selectOption('AUD');
  await dialog.getByRole('button', { name: 'Enregistrer sur mon compte' }).click();
  await expect(dialog.getByRole('status')).toContainText('n’ont pas pu être confirmées');
  expect(updates).toEqual([]);
  await dialog.getByRole('button', { name: 'Enregistrer sur mon compte' }).click();
  await expect(page.getByRole('dialog', { name: '2 sur 2 · Tes voyages' })).toBeVisible();
  expect(updates).toEqual([['settings', { base_currency: 'AUD' }]]);
  await page.getByRole('button', { name: 'Voir voyages et périodes' }).click();
  await expect(page.locator('#tb-travel-card')).toBeVisible();
  await expect(page).not.toHaveURL(/premiers-pas=configuration/);
  await page.evaluate(() => window.showView('settings'));
  const replay = page.getByRole('button', { name: 'Relancer le paramétrage guidé' });
  if (!await replay.isVisible()) await page.locator('#tb-account-card .tb-settings-panel-head').click();
  await replay.click();
  await expect(page.getByRole('dialog').getByLabel('Devise de base du compte')).toHaveValue('AUD');
  expect(updates).toHaveLength(1);
});

test('guided settings reopen in English without saving anything on cancel', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await installConnectedFixture(page, baseURL);
  await page.addInitScript(() => localStorage.setItem('tb_lang_v1', 'en'));
  const writes = [];
  page.on('request', request => {
    if (['PATCH', 'POST', 'DELETE'].includes(request.method()) && /\/rest\/v1\/(settings|profiles|wallets|travels|transactions)/.test(request.url())) writes.push(request.url());
  });
  await page.goto('/index.html?premiers-pas=configuration');
  const dialog = page.getByRole('dialog', { name: '1 of 2 · Your account', exact: true });
  await expect(dialog.getByLabel('Sign-in email')).toHaveValue('startup@example.invalid', { timeout: 20_000 });
  await expect(dialog.getByLabel('Account base currency')).toHaveValue('EUR');
  const search = dialog.getByRole('searchbox', { name: 'Search for a currency' });
  await search.fill('au');
  await expect(dialog.locator('[name=currency] option').first()).toHaveAttribute('value', 'AUD');
  await search.fill('aud');
  await search.press('Enter');
  await expect(dialog.getByLabel('Account base currency')).toHaveValue('AUD');
  expect(writes).toEqual([]);
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  const replay = page.getByRole('button', { name: 'Restart guided setup' });
  if (!await replay.isVisible()) await page.locator('#tb-account-card .tb-settings-panel-head').click();
  await replay.click();
  await expect(dialog.getByLabel('Account base currency')).toHaveValue('EUR');
  expect(writes).toEqual([]);
});

test('guided settings reopen in Spanish without saving anything on cancel', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await installConnectedFixture(page, baseURL);
  await page.addInitScript(() => localStorage.setItem('tb_lang_v1', 'es'));
  const writes = [];
  page.on('request', request => {
    if (['PATCH', 'POST', 'DELETE'].includes(request.method()) && /\/rest\/v1\/(settings|profiles|wallets|travels|transactions)/.test(request.url())) writes.push(request.url());
  });
  await page.goto('/index.html?premiers-pas=configuration');
  const dialog = page.getByRole('dialog', { name: '1 de 2 · Tu cuenta', exact: true });
  await expect(dialog.getByLabel('Correo electrónico de acceso')).toHaveValue('startup@example.invalid', { timeout: 20_000 });
  await expect(dialog.getByLabel('Moneda base de la cuenta')).toHaveValue('EUR');
  const search = dialog.getByRole('searchbox', { name: 'Buscar una moneda' });
  await search.fill('au');
  await expect(dialog.locator('[name=currency] option').first()).toHaveAttribute('value', 'AUD');
  await search.fill('aud');
  await search.press('Enter');
  await expect(dialog.getByLabel('Moneda base de la cuenta')).toHaveValue('AUD');
  expect(writes).toEqual([]);
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
  const replay = page.getByRole('button', { name: 'Reiniciar la configuración guiada' });
  if (!await replay.isVisible()) await page.locator('#tb-account-card .tb-settings-panel-head').click();
  await replay.click();
  await expect(dialog.getByLabel('Moneda base de la cuenta')).toHaveValue('EUR');
  expect(writes).toEqual([]);
});
for (const width of [1440, 390]) test('Spanish tutorial opens from Help and completes without account writes at ' + width + ' px', async ({ page, baseURL }) => {
  await page.setViewportSize({ width, height: 850 });
  await installConnectedFixture(page, baseURL);
  await page.addInitScript(() => localStorage.setItem('tb_lang_v1', 'es'));
  await page.goto('/?freeze=1');
  if (width === 390) {
    const menu = page.locator('#tb-mobile-nav-toggle');
    await expect(menu).toBeEnabled({ timeout: 20_000 });
    await menu.click();
  }
  await page.locator('#tab-help').click();
  await page.getByRole('button', { name: 'Abrir el tutorial Primeros pasos' }).click();
  await expect(page).toHaveURL(/premiers-pas\/index\.html\?lang=es/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.getByRole('heading', { name: 'Tu viaje, tu presupuesto' })).toBeVisible();
  const writes = [];
  page.on('request', request => { if (request.method() !== 'GET') writes.push(request.url()); });
  const action = name => page.locator('[data-action="' + name + '"]');
  const submit = name => page.locator('#' + name + ' button[type=submit]').click();
  await page.getByRole('searchbox', { name: 'Buscar una moneda' }).fill('australiano');
  await expect(page.locator('[name=demoBase] option').first()).toHaveAttribute('value', 'AUD');
  await action('start').click();
  await expect(page.getByRole('heading', { name: 'Define tu presupuesto' })).toBeVisible();
  await page.getByRole('button', { name: 'Calendario: Salida' }).click();
  await expect(page.getByRole('button', { name: 'Mes anterior' })).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await submit('journey');
  await expect(page.getByLabel('Moneda del medio de pago')).toBeVisible();
  await submit('wallet');
  await expect(page.getByText('¿Cuándo conviene cambiar las fechas del presupuesto?')).toBeVisible();
  await submit('personal');
  await submit('group');
  await page.getByLabel('Cartera del pago').selectOption('local');
  await expect(page.getByLabel('Moneda de la cartera')).toHaveValue('NZD');
  await submit('share');
  await expect(page.getByRole('heading', { name: 'Ya conoces lo esencial' })).toBeVisible();
  await action('setup').click();
  const email = page.getByLabel('Correo electrónico de acceso');
  await expect(email).toHaveValue('startup@example.invalid');
  await expect(email).toHaveAttribute('readonly', '');
  await submit('profile');
  await expect(page.getByRole('heading', { name: 'Prepara tu primer viaje' })).toBeVisible();
  const trip = page.locator('#journey');
  await trip.locator('[name="name"]').fill('Viaje ficticio');
  await trip.locator('[name="country"]').selectOption('NZ');
  await trip.locator('[name="start"]').fill('2027-01-01');
  await trip.locator('[name="end"]').fill('2027-01-15');
  await trip.locator('[name="goal"]').fill('60');
  await submit('journey');
  await expect(page.getByRole('link', { name: 'Iniciar la configuración guiada de mi cuenta' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  expect(writes).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('travelbudget-first-steps-demo-v1'))).not.toContain('startup@example.invalid');
});

for (const [width, theme] of [[1440, 'light'], [390, 'dark']]) {
  test(`switches first steps language without losing in-progress fields (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto(`/premiers-pas/index.html?theme=${theme}`);
    const language = page.locator('#tbGuideLanguage');
    await expect(language.locator('option')).toHaveText(['Français', 'English', 'Español']);
    await page.locator('[name=demoBase]').selectOption('AUD');
    await language.selectOption('en');
    await expect(page.getByRole('heading', { name: 'Your trip, your budget' })).toBeVisible();
    await expect(language).toHaveValue('en');
    await expect(page.locator('[name=demoBase]')).toHaveValue('AUD');
    await page.getByRole('button', { name: 'Start the demo' }).click();
    const journey = page.locator('#journey');
    await journey.locator('[name=name]').fill('Trip draft');
    await journey.locator('[name=goal]').fill('71');
    await journey.locator('summary').click();
    await language.selectOption('es');
    await expect(page.getByRole('heading', { name: 'Define tu presupuesto' })).toBeVisible();
    await expect(journey.locator('[name=name]')).toHaveValue('Trip draft');
    await expect(journey.locator('[name=goal]')).toHaveValue('71');
    await expect(journey.locator('details')).toHaveJSProperty('open', true);
    await language.selectOption('fr');
    await expect(page.getByRole('heading', { name: 'Donne un cadre à ton budget' })).toBeVisible();
    await expect(journey.locator('[name=name]')).toHaveValue('Trip draft');
    await expect(page).toHaveURL(/theme=(light|dark)&lang=fr/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await language.selectOption('en');
    for (const id of ['journey', 'wallet', 'personal']) await page.locator(`#${id} button[type=submit]`).click();
    await page.getByRole('button', { name: 'Finish without sharing costs' }).click();
    await page.getByRole('button', { name: 'Try my settings and first trip' }).click();
    await page.getByLabel('WhatsApp (optional)').fill('+00012345678');
    await language.selectOption('es');
    await expect(page.getByLabel('WhatsApp (opcional)')).toHaveValue('+00012345678');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('tb_lang_v1'))).toBe('es');
    expect(await page.evaluate(() => localStorage.getItem('travelbudget-first-steps-demo-v1'))).not.toContain('00012345678');
  });
}

test('Help links a single First steps tutorial and four independent practice guides', async ({ page, baseURL }) => {
  await installConnectedFixture(page, baseURL);
  await page.addInitScript(() => localStorage.setItem('tb_lang_v1', 'es'));
  await page.goto('/?freeze=1');
  await expect.poll(() => page.evaluate(() => window.__TB_BOOT_COMPLETED__)).toBe(true);
  await page.evaluate(() => window.showView('help'));
  await expect(page.getByRole('button',{name:'Abrir la configuración guiada'})).toHaveCount(1);
  const guides = page.locator('#help-guides');
  await expect(guides.getByRole('button',{name:'Practicar'})).toHaveCount(4);
  const search = page.locator('#help-search');
  await search.fill('budget');
  const openGuide = guides.getByRole('article').filter({hasText:'Encontrar un documento'}).getByRole('button',{name:'Practicar'});
  const appUrl = page.url();
  await openGuide.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  await openGuide.click();
  await expect(page).toHaveURL(appUrl);
  const guide = page.frameLocator('.tb-help-practice-dialog iframe');
  await expect(guide.getByRole('heading',{name:'Encontrar un documento'})).toBeVisible();
  await expect(guide.locator('.identity')).toContainText('What’s Left');
  // A message from the parent itself may not close the iframe-hosted practice.
  await page.evaluate(() => window.postMessage('whats-left:practice-close', location.origin));
  await expect(page.locator('.tb-help-practice-dialog')).toBeVisible();
  await guide.getByRole('link',{name:'Volver a Ayuda'}).click();
  await expect(page.locator('.tb-help-practice-dialog')).toHaveCount(0);
  await expect(openGuide).toBeFocused();
  await expect(search).toHaveValue('budget');
  await expect(page).toHaveURL(appUrl);
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
});

for (const width of [320, 390, 1440]) {
  test(`advanced guide lets you practise, correct an answer, switch language and retry (${width}px)`, async ({ page, baseURL }) => {
    const requests = [];
    page.on('request',r=>requests.push([r.method(),r.url()]));
    await page.setViewportSize({width,height:830});
    await page.goto('/premiers-pas/pratique.html?guide=analysis&lang=fr&theme=dark');
    await expect(page.getByRole('heading',{name:'Lire son budget'})).toBeVisible();
    await page.getByRole('button',{name:'Commencer'}).click();
    await expect(page.locator('[aria-current=step]')).toHaveText('2 · Essayer');
    const choices=page.locator('#exercise button');
    await choices.first().click();
    await expect(page.getByRole('status')).toContainText('réessaie');
    await choices.last().click();
    await expect(page.locator('[aria-current=step]')).toHaveText('3 · Comprendre');
    await expect(page.locator('#exercise')).toContainText('Il reste 160 €');
    const toggle = page.locator('#practice-language summary');
    await expect(toggle).toHaveText('');
    await expect(toggle).toHaveAccessibleName('Langue : Français');
    await expect(toggle.locator('img')).toHaveAttribute('src', /flag-fr\.svg/);
    await expect(page.getByRole('button',{name:'English'})).not.toBeVisible();
    await toggle.click();
    await expect(page.getByRole('button',{name:'Français'})).toBeVisible();
    await page.getByRole('button',{name:'English'}).click();
    await expect(toggle).toHaveAccessibleName('Language : English');
    await expect(toggle.locator('img')).toHaveAttribute('src', /flag-en\.svg/);
    await expect(toggle).toBeFocused();
    await expect(page.getByRole('heading',{name:'Read your budget'})).toBeVisible();
    await expect(page.locator('[aria-current=step]')).toHaveText('3 · Takeaway');
    await expect(page.locator('#exercise')).toContainText('You have €160 left');
    await page.getByRole('button',{name:'Start again'}).click();
    await expect(page.locator('[aria-current=step]')).toHaveText('1 · Overview');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    expect(requests.every(([method,url])=>method==='GET' && new URL(url).origin===baseURL)).toBe(true);
    expect(await page.evaluate(()=>localStorage.getItem('travelbudget-first-steps-demo-v1'))).toBeNull();
  });
}
