import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture } from "../../scripts/fixtures/connectedStartup.mjs";

async function setup(page, {platform='android', permission='prompt', outcome='granted', enabled=true, subscribed=false} = {}) {
  await page.route('**/first-push-test', route => route.fulfill({contentType:'text/html',body:'<!doctype html><main>Transaction enregistrée.</main>'}));
  await page.goto('/first-push-test');
  await page.evaluate(async ({platform,permission,outcome,enabled,subscribed}) => {
    const {offerFirstPushPermission} = await import('/guided-setup/notification-opt-in.js');
    window.offer = () => offerFirstPushPermission('new-user');
    window.sbUser = {id:'new-user'};
    window.calls = [];
    window.tbGetLang = () => 'fr';
    window.Capacitor = {getPlatform:() => platform, Plugins:{PushNotifications:{
      checkPermissions:async () => ({receive:permission}),
      requestPermissions:async () => { window.calls.push('request'); permission=outcome; return {receive:permission}; },
      register:async () => {},
    }}};
    window.tbGetNotificationPrefs = () => ({serverPush:enabled, announcementAndroid:subscribed});
    window.tbSaveNotificationPrefs = async (prefs,uid) => { window.calls.push([uid,prefs]); };
    window.tbInitMobilePushNotifications = async () => { window.calls.push('register'); return true; };
  }, {platform,permission,outcome,enabled,subscribed});
}
const prompt = page => page.getByRole('dialog',{name:'Recevoir les notifications ?'});
const calls = page => page.evaluate(() => window.calls);

test('does not prompt Android until explicit opt-in; deduplicates and registers only on grant', async ({page}) => {
  await setup(page);
  await page.evaluate(() => Promise.all([window.offer(), window.offer()]));
  await expect(prompt(page)).toHaveCount(1);
  expect(await calls(page)).toEqual([]);
  await prompt(page).getByRole('button',{name:'Activer'}).click();
  await expect(prompt(page)).toHaveCount(0);
  expect(await calls(page)).toEqual(['request',['new-user',{serverPush:true,announcementAndroid:true}],'register']);
  await setup(page);
  await page.evaluate(() => window.offer());
  await expect(prompt(page)).toHaveCount(0);
});

test('does not persist a refused OS permission or retry later', async ({page}) => {
  await setup(page,{outcome:'denied'});
  await page.evaluate(() => window.offer());
  await prompt(page).getByRole('button',{name:'Activer'}).click();
  await expect(prompt(page).getByRole('status')).toContainText('Autorisation refusée');
  await prompt(page).getByRole('button',{name:'Fermer'}).click();
  await page.evaluate(() => window.offer());
  await expect(prompt(page)).toHaveCount(0);
  expect(await calls(page)).toEqual(['request']);
});

test('not now is durable with no OS prompt', async ({page}) => {
  await setup(page);
  await page.evaluate(() => window.offer());
  await prompt(page).getByRole('button',{name:'Plus tard'}).click();
  await setup(page);
  await page.evaluate(() => window.offer());
  await expect(prompt(page)).toHaveCount(0);
  expect(await calls(page)).toEqual([]);
});

for (const [name,options] of [
  ['web', {platform:'web'}], ['iOS', {platform:'ios'}], ['denied Android', {permission:'denied'}],
  ['server notifications disabled', {enabled:false}], ['existing Android subscription', {subscribed:true}],
]) {
  test('does not offer on '+name, async ({page}) => {
    await setup(page,options);
    await page.evaluate(() => window.offer());
    await expect(prompt(page)).toHaveCount(0);
    expect(await calls(page)).toEqual([]);
  });
}

test('manual first save offers permission only after the server confirms the transaction', async ({page, baseURL}) => {
  const tables = structuredClone(fixtureTables);
  tables.transactions = [];
  await installConnectedFixture(page, baseURL, {tables});
  await page.routeWebSocket(url => url.origin === baseURL.replace('http','ws'), ws => ws.connectToServer());
  await page.addInitScript(user => {
    localStorage.setItem('tb_lang_v1','fr');
    localStorage.setItem('travelbudget_guided_tour_done_v2_'+user,'1');
  }, fixtureUser);
  let finish;
  let saveSent;
  const sent = new Promise(resolve => {saveSent = resolve;});
  await page.route('**/rest/v1/rpc/apply_transaction_v2', async route => {
    await new Promise(resolve => {finish = resolve;saveSent();});
    await route.fulfill({json:'38baf5df-284d-4225-ab4a-4a43cab9b342'});
  });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => window.__TB_BOOT_COMPLETED__ === true)).toBe(true);
  await page.evaluate(uid => {
    tbSetFirstSteps(uid, {stage:'transaction'});
    window.Capacitor = {getPlatform:() => 'android', Plugins:{PushNotifications:{
      checkPermissions:async () => ({receive:'prompt'}),
      requestPermissions:async () => ({receive:'denied'}),
      register:async () => {},
    }}};
  }, fixtureUser);
  await page.getByRole('button',{name:'+ Transaction', exact:true}).click();
  const transaction = page.locator('#tb-transaction-modal');
  await transaction.locator('#m-label').fill('Synthetic first payment');
  await transaction.locator('#m-amount').fill('42');
  await transaction.locator('[data-tx-save]').click();
  await sent;
  await expect(prompt(page)).toHaveCount(0);
  finish();
  await expect(prompt(page)).toBeVisible();
});

test('background initialization never requests permission and registers an already granted preference', async ({page}) => {
  await setup(page);
  await page.evaluate(() => {
    window.TB_CONST = {};
    window.state = {user:{id:'new-user',notificationPrefs:{serverPush:true,localDevice:false,announcementAndroid:true}}};
    const push = window.Capacitor.Plugins.PushNotifications;
    window.permission = 'prompt';
    push.checkPermissions = async () => ({receive:window.permission});
    push.addListener = async () => {};
    push.register = async () => { window.calls.push('register'); };
  });
  await page.addScriptTag({url:'/legacy/js/44_inbox_ui.js'});
  expect(await page.evaluate(() => window.tbInitMobilePushNotifications())).toBe(false);
  expect(await calls(page)).toEqual([]);
  expect(await page.evaluate(() => {window.permission='granted';return window.tbInitMobilePushNotifications();})).toBe(true);
  expect(await calls(page)).toEqual(['register']);
});

test('a queued first expense offers permission only after successful synchronization', async ({page, baseURL}) => {
  const tables = structuredClone(fixtureTables);
  tables.transactions = [];
  await installConnectedFixture(page, baseURL, {tables});
  await page.routeWebSocket(url => url.origin === baseURL.replace('http','ws'), ws => ws.connectToServer());
  await page.addInitScript(user => {
    localStorage.setItem('tb_lang_v1','fr');
    localStorage.setItem('travelbudget_guided_tour_done_v2_'+user,'1');
  }, fixtureUser);
  let rejected = true;
  await page.route('**/rest/v1/rpc/apply_transaction_v2', route => rejected
    ? route.fulfill({status:503,json:{message:'Synthetic retryable failure'}})
    : route.fulfill({json:'38baf5df-284d-4225-ab4a-4a43cab9b342'}));
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => window.__TB_BOOT_COMPLETED__ === true)).toBe(true);
  await page.evaluate(uid => {
    tbSetFirstSteps(uid, {stage:'transaction'});
    window.Capacitor = {getPlatform:() => 'android', Plugins:{PushNotifications:{
      checkPermissions:async () => ({receive:'prompt'}),
      requestPermissions:async () => ({receive:'denied'}),
      register:async () => {},
    }}};
    window.fakeOffline = true;
    window.tbIsOfflineMode = () => window.fakeOffline;
    window.tbShouldUseOfflineMode = async () => window.fakeOffline;
  }, fixtureUser);
  await page.getByRole('button',{name:'+ Transaction', exact:true}).click();
  const transaction = page.locator('#tb-transaction-modal');
  await transaction.locator('#m-label').fill('Synthetic offline first payment');
  await transaction.locator('#m-amount').fill('42');
  await transaction.locator('[data-tx-save]').click();
  await expect.poll(() => page.evaluate(() => window.tbOfflineQueuePending().length)).toBe(1);
  await expect(prompt(page)).toHaveCount(0);
  await page.evaluate(() => {window.fakeOffline=false;});
  const sync = () => page.evaluate(() => window.tbOfflineQueueSync('manual'));
  expect(await sync()).toMatchObject({failed:1,synced:0});
  await expect(prompt(page)).toHaveCount(0);
  rejected = false;
  expect(await sync()).toMatchObject({failed:0,synced:1});
  await expect(prompt(page)).toBeVisible();
});
