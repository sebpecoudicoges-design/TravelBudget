import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({serviceWorkers:'block'});

for (const signIn of [false, true]) test('Partage invitation opens from the landing URL, sign-in required: ' + signIn, async ({page,baseURL}) => {
  const tables = {...fixtureTables, transactions:fixtureTables.transactions.slice(0,3)};
  await installConnectedFixture(page, baseURL, {tables,signedIn:!signIn});
  const user = {id:fixtureUser,email:'startup@example.invalid',aud:'authenticated',role:'authenticated'};
  const token = ['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',Buffer.from(JSON.stringify({sub:fixtureUser,aud:'authenticated',role:'authenticated',exp:4070908800})).toString('base64url'),'synthetic'].join('.');
  if (signIn) {
    await page.route(url=>url.pathname==='/auth/v1/token' && url.searchParams.get('grant_type')==='password', route=>route.fulfill({json:{access_token:token,refresh_token:'synthetic-refresh',token_type:'bearer',expires_in:3600,expires_at:4070908800,user}}));
  }
  await page.addInitScript(uid=>localStorage.setItem('travelbudget_guided_tour_done_v2_'+uid,'1'),fixtureUser);
  let accepted;
  await page.route('**/rest/v1/rpc/trip_pending_invites_for_current_user', route => route.fulfill({json:[]}));
  await page.route('**/rest/v1/rpc/accept_trip_invite', route=>{
    accepted=route.request().postDataJSON();
    return route.fulfill({json:[{trip_id:'synthetic-trip'}]});
  });
  await page.goto('/#trip&invite=synthetic%26value');
  if (signIn) {
    await expect.poll(()=>page.evaluate(()=>window.__TB_BOOT_COMPLETED__)).toBe(true);
    expect(accepted).toBeUndefined();
    await page.getByRole('textbox',{name:'Email',exact:true}).fill('startup@example.invalid');
    await page.getByRole('textbox',{name:'Mot de passe',exact:true}).fill('synthetic-only');
    await page.getByRole('button',{name:'Se connecter',exact:true}).click();
    await expect.poll(()=>page.evaluate(()=>window.sbUser?.id)).toBe(fixtureUser);
  }
  await expect.poll(()=>accepted).toEqual({p_token:'synthetic&value'});
  await expect(page).toHaveURL(/#trip$/);
});
