import { test, expect } from '@playwright/test';
import { fixtureTables, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block', locale: 'fr-FR', hasTouch: true });

for (const [width, height, theme] of [[390, 510, 'light'], [390, 420, 'dark'], [1440, 890, 'light']]) {
  test(`account setup keeps actions reachable at ${width}x${height} ${theme}`, async ({page, baseURL}) => {
    await page.setViewportSize({width, height});
    const tables = structuredClone(fixtureTables);
    tables.settings[0].theme = theme;
    const writes = [];
    await installConnectedFixture(page, baseURL, {tables});
    await page.route(url => url.pathname === '/rest/v1/settings', route => {
      if (route.request().method() !== 'PATCH') return route.fallback();
      const patch = route.request().postDataJSON();
      writes.push(patch);
      Object.assign(tables.settings[0], patch);
      return route.fulfill({json: tables.settings[0]});
    });
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => window.__TB_BOOT_COMPLETED__ && !window.__TB_AUTH_TRANSITION_ACTIVE__)).toBeTruthy();
    await page.evaluate(() => { void window.tbOpenGuidedAccountSetup(); });
    const modal = page.locator('#tb-guided-account-quiz');
    const submit = modal.getByRole('button', {name:'Enregistrer et continuer'});
    await expect(submit).toBeInViewport({ratio:1});
    const formBody = modal.locator('.tb-guided-account-body');
    if (width < 600) {
      await modal.evaluate(el => { el.style.fontSize='1.35em'; });
      const bounds = await formBody.boundingBox();
      const session = await page.context().newCDPSession(page);
      const x = Math.round(bounds.x+bounds.width*.7);
      const y = Math.round(bounds.y+bounds.height-40);
      await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      for(let i=1;i<=6;i++) await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-i*23}]});
      await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await expect.poll(() => formBody.evaluate(el=>el.scrollTop)).toBeGreaterThan(10);
      await page.setViewportSize({width,height:310});
      await expect(submit).toBeInViewport({ratio:1});
    }
    await submit.focus();
    await page.keyboard.press('Enter');
    await expect(modal.locator('input[name="birth"]')).toBeFocused();
    await expect(modal.getByRole('alert')).not.toBeEmpty();
    await expect(modal.getByRole('button',{name:'Fermer'})).toBeInViewport({ratio:1});
    expect(writes).toEqual([]);
    await modal.locator('input[name="birth"]').fill('1990-02-01');
    await submit.click();
    await expect(modal).toHaveCount(0);
    expect(writes).toEqual([{birth_date:'1990-02-01'}]);
  });
}
