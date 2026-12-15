import { expect, test } from '@playwright/test';
import { installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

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

for (const [view, module, title] of [
  ['budget', 'budget', 'Budget'],
  ['subscriptions', 'subscriptions', 'Abonnements'],
  ['trip', 'partage', 'Partage'],
]) {
  test(`${title} presents an inline player once and stops it on exit`, async ({page,baseURL}) => {
    await installConnectedFixture(page,baseURL);
    const media = [];
    page.on('request',req=>{if(newClip.test(req.url())) media.push(req.url());});
    await page.goto('/');
    await expect(page.locator('#tab-help')).toBeEnabled({timeout:20_000});
    await page.evaluate(view => window.showView(view), view);
    const section=page.locator(`[data-module-guide-entry="${module}"]`);
    await expect(section.getByRole('heading')).toContainText(title);
    const player=section.locator('video');
    await expect(player).toBeVisible();
    await expect(player).toHaveJSProperty('paused',true);
    await expect(player).toHaveAttribute('preload','none');
    if (module === 'partage') await expect(section.getByText(/pilote web/)).toBeVisible();
    expect(media).toEqual([]);
    if (module === 'budget') {
      await section.getByRole('button',{name:'Passer la vidéo'}).click();
      await expect(section).toHaveCount(0);
    } else {
      await player.evaluate(async el=>{el.muted=true;await el.play();});
      await expect.poll(()=>player.evaluate(el=>el.currentTime)).toBeGreaterThan(0);
    }
    await page.evaluate(() => window.showView('dashboard'));
    await expect(section).toHaveCount(0);
    await page.evaluate(view => window.showView(view), view);
    await expect(section).toHaveCount(0);
  });
}

test('Android Help offers all four existing guides', async ({page,baseURL}) => {
  await page.addInitScript(() => {
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {} };
  });
  await installConnectedFixture(page,baseURL);
  await page.goto('/');
  await expect(page.locator('#tab-help')).toBeAttached({timeout:20_000});
  await page.evaluate(() => window.showView('help'));
  const section = page.locator('#help-video-guides');
  await expect(section.locator('summary')).toHaveCount(4);
  await section.locator('summary').filter({hasText:/Abonnements/}).click();
  await expect(section.locator('video')).toBeVisible();
  await expect(section.locator('video')).toHaveJSProperty('paused',true);
});
