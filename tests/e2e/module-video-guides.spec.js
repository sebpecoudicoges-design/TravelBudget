import { expect, test } from '@playwright/test';
import { fixtureUser, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block', locale: 'fr-FR' });
const newClip = /\/media\/guides\/(budget|subscriptions|partage)-fr\.mp4$/;
const widths = { 'mobile-chromium': 390, 'desktop-chromium': 1440 };

test('the Project page offers both playable clips without downloading ahead', async ({page}, info) => {
  const width = widths[info.project.name] || 820;
  await page.setViewportSize({width, height: 850});
  const requests = [];
  page.on('request', req => { if (newClip.test(req.url())) requests.push(req.url()); });
  await page.goto('/projet.html#guides-video');
  const section = page.locator('#guides-video');
  await expect(section.getByRole('heading', {name: 'Guides vidéo'})).toBeVisible();
  await expect(section.locator('video')).toHaveCount(3);
  expect(await section.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(requests).toEqual([]);
  for (const player of await section.locator('video').all()) {
    await expect(player).toHaveJSProperty('paused', true);
    await player.evaluate(async el => { el.muted = true; await el.play(); });
    await expect.poll(() => player.evaluate(el => el.currentTime)).toBeGreaterThan(0);
    expect([105, 120]).toContain(Math.round(await player.evaluate(el => el.duration)));
    await player.evaluate(el => el.pause());
  }
});

test('both optional guides are visible before setup and skipping still opens the account quiz', async ({page, baseURL}, info) => {
  await page.setViewportSize({width: widths[info.project.name] || 820, height: 700});
  await installConnectedFixture(page, baseURL);
  await page.addInitScript(({uid, dark}) => {
    localStorage.setItem('tb-first-steps-pending-v1:' + uid, JSON.stringify({stage: 'account'}));
    if (dark) localStorage.setItem('travelbudget_theme_v1', 'dark');
  }, { uid: fixtureUser, dark: info.project.name === 'mobile-chromium' });
  const hits = [];
  page.on('request', req => { if (newClip.test(req.url())) hits.push(req.url()); });
  await page.goto('/');
  const intro = page.locator('#tb-welcome-video');
  await expect(intro.locator('summary').filter({hasText: /Budget.*1:45/})).toBeVisible({timeout:20_000});
  await expect(intro.locator('summary').filter({hasText: /Abonnements.*2:00/})).toBeVisible();
  expect(await intro.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(hits).toEqual([]);
  await intro.locator('summary').filter({hasText: /Budget.*1:45/}).click();
  const player = intro.locator('.tb-module-videos video');
  await expect(player).toHaveJSProperty('paused', true);
  await expect(player).toHaveAttribute('preload','none');
  await intro.getByRole('button', {name:'Commencer directement'}).click();
  await expect(page.locator('#tb-guided-account-quiz')).toBeVisible();
  await expect(intro).toHaveCount(0);
  expect(hits).toEqual([]);
});

test('Help replays either clip and still offers its interactive guides', async ({page, baseURL}, info) => {
  await page.setViewportSize({width: widths[info.project.name] || 820, height: 850});
  await installConnectedFixture(page, baseURL);
  await page.goto('/');
  const tab = page.locator('#tab-help');
  await expect(tab).toBeAttached({timeout:20_000});
  await page.evaluate(() => window.showView('help'));
  const section = page.locator('#help-video-guides');
  await expect(section.getByRole('heading', {name:'Guides vidéo'})).toBeVisible();
  await expect(page.getByRole('heading', {name:'Guides interactifs'})).toBeVisible();
  await expect(section.locator('video')).toHaveCount(0);
  await section.locator('summary').filter({hasText: /Abonnements/}).click();
  const player = section.locator('video');
  await player.evaluate(async el => { el.muted = true; await el.play(); });
  await expect.poll(() => player.evaluate(el => el.currentTime)).toBeGreaterThan(0);
  await page.evaluate(() => window.showView('dashboard'));
  await expect(player).toHaveJSProperty('paused', true);
});

test('Partage shows its own optional video and pauses it on navigation', async ({page,baseURL}) => {
  await installConnectedFixture(page,baseURL);
  const media = [];
  page.on('request',req=>{if(newClip.test(req.url())) media.push(req.url());});
  await page.goto('/');
  await expect(page.locator('#tab-help')).toBeEnabled({timeout:20_000});
  await page.evaluate(() => window.showView('trip'));
  const section=page.locator('#trip-video-guide');
  await expect(section.locator('summary')).toContainText('Partage');
  await expect(section.locator('video')).toHaveCount(0);
  expect(media).toEqual([]);
  await section.locator('summary').click();
  await expect(section.locator('p')).toContainText('pilote web');
  const player=section.locator('video');
  await player.evaluate(async el=>{el.muted=true;await el.play();});
  await expect.poll(()=>player.evaluate(el=>el.currentTime)).toBeGreaterThan(0);
  await page.evaluate(()=>window.showView('dashboard'));
  await expect(player).toHaveJSProperty('paused',true);
});
