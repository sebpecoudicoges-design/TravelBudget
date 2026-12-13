import { test, expect } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block', locale: 'fr-FR' });

test('signup names the field to correct and does not send invalid input', async ({page, baseURL}) => {
  const origin = new URL(baseURL).origin;
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.route('**/vendor/supabase-*.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: `window.calls=0; window.supabase = { createClient: () => ({ auth: {
      getSession: async () => ({ data:{session:null}, error:null }),
      getUser: async () => ({ data:{user:null}, error:null }),
      onAuthStateChange: () => ({ data:{subscription:{unsubscribe(){}}} }),
      signUp:async()=>{window.calls++;return {data:null,error:{code:'weak_password',reasons:['pwned'],message:'weak password'}}}
    } }) };`,
  }));
  await page.goto('/?auth=signup');
  await expect(page.locator('#auth-pass-policy')).toContainText('8 caractères minimum');
  await page.locator('#auth-email').fill('tester@example.invalid');
  await page.locator('#auth-pass').fill('court');
  await page.locator('#auth-pass-confirm').fill('court');
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-pass')).toBeFocused();
  await expect(page.locator('#auth-pass-error')).toContainText('trop court');
  await page.locator('#auth-pass').fill('test_only_password');
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-pass-confirm')).toBeFocused();
  await expect(page.locator('#auth-pass-feedback')).toContainText('ne correspondent pas');
  expect(await page.evaluate(()=>window.calls)).toBe(0);
  await page.locator('#auth-pass-confirm').fill('test_only_password');
  await expect(page.locator('#auth-pass-feedback')).toBeEmpty();
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-pass-error')).toContainText('compromis');
  expect(await page.evaluate(()=>window.calls)).toBe(1);
});

test('optional phone picker is searchable and save stays reachable on short screens', async ({page, baseURL}) => {
  await page.setViewportSize({width:320,height:460});
  const profile = {...fixtureTables.profiles[0], whatsapp_phone_e164:null};
  const updates=[];
  await installConnectedFixture(page, baseURL, {tables:{...fixtureTables,profiles:[profile]}});
  await page.route(url => url.pathname === '/rest/v1/profiles', route => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    const data=route.request().postDataJSON();
    updates.push(data);
    Object.assign(profile,data);
    return route.fulfill({json:profile});
  });
  await page.goto('/');
  await expect(page.locator('#tab-help')).toBeEnabled({timeout:20_000});
  await page.evaluate(()=>{void window.tbOpenGuidedAccountSetup();});
  const dialog=page.locator('#tb-guided-account-quiz');
  await expect(dialog.getByRole('combobox',{name:'Devise de base du compte'})).toBeVisible();
  await dialog.locator('[data-account-options] > summary').click();
  await dialog.locator('.tb-phone-choice summary').click();
  const search=dialog.getByRole('searchbox',{name:'Rechercher un pays ou un indicatif'});
  await search.fill('689');
  await dialog.getByRole('button',{name:/Polynésie française.*689/}).click();
  await expect(dialog.locator('.tb-phone-choice summary')).toHaveText('🇵🇫 +689');
  await dialog.getByLabel('Numéro WhatsApp').fill('87 00 00 00');
  const size=await dialog.evaluate(el=>({fits:el.scrollWidth<=el.clientWidth+1,scrollable:el.scrollHeight>el.clientHeight}));
  expect(size).toEqual({fits:true,scrollable:true});
  const save=dialog.getByRole('button',{name:'Enregistrer et continuer'});
  await save.click();
  await expect.poll(()=>updates).toEqual([{whatsapp_phone_e164:'+68987000000'}]);
});

test('first-transaction onboarding is opt-in and can be skipped without writing', async ({page, baseURL}) => {
  await installConnectedFixture(page, baseURL);
  await page.goto('/?freeze=1');
  await expect(page.locator('#tab-help')).toBeEnabled({timeout:20_000});
  await expect.poll(() => page.evaluate(() => window.state.wallets.some(w => !w.archived))).toBe(true);
  const active=await page.evaluate(()=>({
    travelId:window.state.activeTravelId,
    walletId:window.state.wallets.find(w=>!w.archived)?.id,
  }));
  expect(active.walletId).toBeTruthy();
  await page.evaluate(({fixtureUser,active})=>{
    localStorage.setItem('tb-first-steps-pending-v1:'+fixtureUser,JSON.stringify({stage:'transaction',...active}));
    void window.tbOpenGuidedAccountSetup({resume:{stage:'transaction',...active}});
  },{fixtureUser,active});
  const intro=page.locator('.tb-start-step').filter({hasText:'Veux-tu ajouter ta première transaction ?'});
  await expect(intro).toContainText('déduite du solde du wallet');
  await expect(page.locator('#tb-transaction-modal')).not.toBeVisible();
  await intro.getByRole('button',{name:'Plus tard'}).click();
  await expect(intro).toHaveCount(0);
  expect(await page.evaluate(id=>localStorage.getItem('tb-first-steps-pending-v1:'+id),fixtureUser)).toBeNull();
  await page.evaluate(active=>{void window.tbOpenGuidedAccountSetup({resume:{stage:'transaction',...active}});},active);
  await intro.getByRole('button',{name:'Ajouter ma première transaction'}).click();
  await expect(page.locator('#tb-transaction-modal')).toBeVisible();
});
