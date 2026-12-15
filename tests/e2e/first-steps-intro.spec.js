import { test, expect } from '@playwright/test';
import { fixtureUser, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

const pendingKey = 'tb-first-steps-pending-v1:' + fixtureUser;
const introKey = 'tb-first-steps-intro-v1:' + fixtureUser;
const videoPath = '**/media/whats-left-premiers-pas-fr-v1.mp4';
test.use({ serviceWorkers: 'block', locale: 'fr-FR' });

async function openPendingFirstSteps(page, baseURL, onVideo) {
  await installConnectedFixture(page, baseURL);
  if (onVideo) await page.route(videoPath, onVideo);
  await page.addInitScript(key => localStorage.setItem(key, JSON.stringify({stage:'account'})), pendingKey);
  await page.goto('/');
  const dialog = page.locator('#tb-welcome-video');
  await expect(dialog).toBeVisible({timeout:20_000});
  await expect(page.locator('#tb-guided-account-quiz')).toHaveCount(0);
  return dialog;
}

test('shows the invitation before setup, never requests video when skipped, and remembers the choice', async ({page, baseURL}) => {
  let videoRequests = 0;
  await page.setViewportSize({width:320,height:460});
  const dialog = await openPendingFirstSteps(page, baseURL, route => { videoRequests++; return route.abort(); });
  await expect(dialog.locator('video')).toBeVisible();
  await expect(dialog.locator('video')).toHaveJSProperty('paused', true);
  await expect(dialog.locator('video')).toHaveAttribute('preload', 'none');
  await dialog.getByText('L’essentiel en texte', {exact:true}).click();
  await expect(dialog.locator('details p')).toContainText('Dans Transactions');
  await dialog.getByRole('button', {name:'Commencer directement'}).click();
  await expect(page.locator('#tb-guided-account-quiz')).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key),introKey)).toBe('1');
  expect(videoRequests).toBe(0);
  await page.reload();
  await expect(page.locator('#tb-guided-account-quiz')).toBeVisible({timeout:20_000});
  await expect(dialog).toHaveCount(0);
  expect(videoRequests).toBe(0);
});

test('starts loading only on playback; a failed video never blocks account setup', async ({page, baseURL}) => {
  let videoRequests = 0;
  const dialog = await openPendingFirstSteps(page, baseURL, route => { videoRequests++; return route.abort(); });
  expect(videoRequests).toBe(0);
  await dialog.locator('video').evaluate(el => { el.muted = true; void el.play().catch(() => {}); });
  await expect(dialog.getByRole('status')).toContainText('La vidéo n’est pas disponible');
  expect(videoRequests).toBeGreaterThan(0);
  await dialog.getByRole('button',{name:'Commencer directement'}).click();
  await expect(page.locator('#tb-guided-account-quiz')).toBeVisible();
});

test('an existing account can reopen the setup without seeing the introduction', async ({page, baseURL}) => {
  await installConnectedFixture(page, baseURL);
  await page.goto('/');
  await expect(page.locator('#tab-help')).toBeEnabled({timeout:20_000});
  await expect(page.locator('#tb-welcome-video')).toHaveCount(0);
  await page.evaluate(() => { void window.tbOpenGuidedAccountSetup(); });
  await expect(page.locator('#tb-guided-account-quiz')).toBeVisible();
  await expect(page.locator('#tb-welcome-video')).toHaveCount(0);
});

test('the hosted clip plays only after a tap and can be left before it ends', async ({page, baseURL}) => {
  const fetchVideo = page.waitForResponse(r => r.url().endsWith('/whats-left-premiers-pas-fr-v1.mp4'));
  const dialog = await openPendingFirstSteps(page, baseURL);
  await dialog.locator('video').evaluate(el => { el.muted = true; void el.play().catch(() => {}); });
  const response = await fetchVideo;
  expect([200, 206]).toContain(response.status());
  expect(response.headers()['content-type']).toContain('video/mp4');
  await expect(dialog.locator('video')).toBeVisible();
  await expect.poll(() => dialog.locator('video').evaluate(video => video.currentTime)).toBeGreaterThan(0);
  await dialog.getByRole('button',{name:'Continuer vers Premiers pas'}).click();
  await expect(dialog.locator('video')).toHaveCount(0);
  await expect(page.locator('#tb-guided-account-quiz')).toBeVisible();
});

test('offers the introduction when the account opens in the native Android shell', async ({page, baseURL}) => {
  await page.addInitScript(() => {
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {} };
  });
  let requests = 0;
  const intro = await openPendingFirstSteps(page, baseURL, route => { requests++; return route.abort(); });
  await expect(intro.locator('video')).toBeVisible();
  await expect(intro.locator('video')).toHaveJSProperty('paused', true);
  await intro.getByRole('button', {name:'Commencer directement'}).click();
  await expect(page.locator('#tb-guided-account-quiz')).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), introKey)).toBe('1');
  expect(requests).toBe(0);
});

test('minimum balance is directly below birth date and future dates get a linked error', async ({page, baseURL}) => {
  const intro = await openPendingFirstSteps(page, baseURL);
  await intro.getByRole('button', {name:'Commencer directement'}).click();
  const quiz = page.locator('#tb-guided-account-quiz');
  const date = quiz.getByLabel('Date de naissance');
  await expect(quiz.getByLabel('Montant minimum')).toBeVisible();
  expect(await date.evaluate(el => el.closest('.tb-quiz-field').nextElementSibling.querySelector('[name=threshold]') !== null)).toBe(true);
  await date.fill('2999-01-01');
  await quiz.getByRole('button', {name:'Enregistrer et continuer'}).click();
  await expect(date).toHaveAttribute('aria-invalid', 'true');
  await expect(quiz.getByRole('alert')).toHaveText('Indique une date de naissance valide, pas dans le futur.');
  await date.fill('1994-06-15');
  await expect(date).not.toHaveAttribute('aria-invalid', 'true');
});
