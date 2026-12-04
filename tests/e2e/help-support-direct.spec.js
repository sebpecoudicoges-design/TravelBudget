import { expect, test } from '@playwright/test';
import fs from 'node:fs';

const skeleton = fs.readFileSync('public/__forms.html', 'utf8').replace('data-netlify="true"', '');
const receipt = fs.readFileSync('public/support-received.html', 'utf8');
const setup = async (page, { native = false, width = 390 } = {}) => {
  await page.setViewportSize({ width, height: 820 });
  await page.route('**/support-test', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><meta charset="utf-8"><div id="view-help"><div id="help-root"><div class="form-row"></div></div></div>',
  }));
  await page.goto('/support-test');
  await page.addStyleTag({ url: '/src/ui/premium-theme.css' });
  await page.evaluate(native => {
    window.Capacitor = { getPlatform: () => native ? 'android' : 'web' };
    document.body.classList.toggle('theme-dark', native);
    window.state = { user: { email: 'never-use@example.test' } };
    window.tbT = key => key;
    window.tbGetLang = () => 'fr';
    window.__errorBus = { get: () => [{ type: 'auth.error', message: 'private trace' }] };
  }, native);
  await page.addScriptTag({ url: '/legacy/js/31_help_faq.js' });
  await page.evaluate(() => window.renderHelpFaq());
  await page.getByRole('button', { name: 'Contacter le support', exact: true }).click();
  return page.getByRole('dialog');
};

for (const [width, addLogs] of [[390, true], [1440, false]]) {
  test(`sends a reviewed report without opening email (${width}px)`, async ({ page }) => {
    const submitted = [];
    let release;
    const wait = new Promise(resolve => { release = resolve; });
    await page.route('**/__forms.html', async route => {
      if (route.request().method() === 'GET') return route.fulfill({ contentType: 'text/html', body: skeleton });
      submitted.push(new URLSearchParams(route.request().postData()));
      await wait;
      await route.fulfill({ contentType: 'text/html', body: receipt });
    });
    const dialog = await setup(page, { width });
    const send = dialog.getByRole('button', { name: 'Envoyer au support' });
    const comment = dialog.locator('#tb-support-comment');
    const reply = dialog.locator('#tb-support-reply');
    await expect(send).toBeVisible();
    await expect(send).toBeDisabled();
    await expect(reply).toHaveValue('');
    await expect(dialog.locator('[data-support-email]')).toBeHidden();
    await comment.fill('Erreur au lancement sur cet écran.');
    if (addLogs) await reply.fill('reponse@example.test');
    else await dialog.getByRole('checkbox').uncheck();
    const preview = await dialog.locator('#tb-support-preview').inputValue();
    expect(submitted).toHaveLength(0);
    await send.click();
    await expect(send).toBeDisabled();
    await expect(dialog.getByRole('status')).toHaveText('Envoi en cours…');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    release();
    await expect(dialog.getByRole('status')).toHaveText('Demande transmise au formulaire de support.');
    expect(submitted).toHaveLength(1);
    expect(submitted[0].get('form-name')).toBe('travelbudget-support');
    expect(submitted[0].get('bot-field')).toBe('');
    expect(submitted[0].get('email')).toBe(addLogs ? 'reponse@example.test' : '');
    expect(submitted[0].get('message')).toBe(preview);
    expect(submitted[0].toString()).not.toMatch(/never-use|private.trace/);
    expect(preview.includes('auth.error')).toBe(addLogs);
    await expect(send).toBeHidden();
    await expect(dialog.getByRole('button', { name: 'Fermer' })).toBeFocused();
  });
}

test('rejects a generic 200 or HTTP failure and preserves the report until explicit retry', async ({ page }) => {
  let posts = 0;
  await page.route('**/__forms.html', route => {
    if (route.request().method() === 'GET') return route.fulfill({ contentType: 'text/html', body: skeleton });
    posts++;
    return route.fulfill({ status: posts === 1 ? 200 : 503, contentType: 'text/html', body: '<p>Not the receipt</p>' });
  });
  const dialog = await setup(page);
  const send = dialog.getByRole('button', { name: 'Envoyer au support' });
  const comment = dialog.locator('#tb-support-comment');
  await comment.fill('Erreur à vérifier.');
  for (let i = 1; i <= 2; i++) {
    await send.click();
    await expect(dialog.getByRole('status')).toHaveText(/Envoi non confirmé/);
    await expect(comment).toHaveValue('Erreur à vérifier.');
    expect(posts).toBe(i);
  }
});

test('native app uses the explicit email fallback without contacting the form', async ({ page }) => {
  let requests = 0;
  await page.route('**/__forms.html', route => { requests++; return route.abort(); });
  const dialog = await setup(page, { native: true });
  await expect(dialog.getByRole('status')).toHaveText(/disponible sur le web/);
  await expect(dialog.locator('[data-support-send]')).toBeHidden();
  await expect(dialog.getByRole('link', { name: 'Ouvrir le brouillon e-mail' })).toBeVisible();
  expect(requests).toBe(0);
});
