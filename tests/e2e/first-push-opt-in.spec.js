import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture } from "../../scripts/fixtures/connectedStartup.mjs";

test.use({serviceWorkers:'block'});

async function setup(page, {platform='android', permission='prompt', outcome='granted', enabled=true, subscribed=false} = {}) {
  await page.route('**/first-push-test', route => route.fulfill({contentType:'text/html',body:'<!doctype html><main>Transaction enregistrée.</main>'}));
  await page.goto('/first-push-test');
  await page.evaluate(async ({platform,permission,outcome,enabled,subscribed}) => {
    const {queueFirstPushPermission, offerFirstPushPermission} = await import('/guided-setup/notification-opt-in.js');
    window.offer = () => queueFirstPushPermission('new-user');
    window.offerUnqueued = () => offerFirstPushPermission('new-user');
    window.sbUser = {id:'new-user'};
    window.calls = [];
    window.tbGetLang = () => 'fr';
    window.Capacitor = {getPlatform:() => platform, Plugins:{PushNotifications:{
      checkPermissions:async () => ({receive:permission}),
      requestPermissions:async () => { window.calls.push('request'); permission=outcome; return {receive:permission}; },
      register:async () => {},
    }}};
    window.tbGetAndroidPushPermissionAdapter = async () => window.Capacitor.Plugins.PushNotifications;
    window.tbGetNotificationPrefs = () => ({serverPush:enabled, announcementAndroid:subscribed});
    window.tbSaveNotificationPrefs = async (prefs,uid) => { window.calls.push([uid,prefs]); };
    window.tbInitMobilePushNotifications = async () => { window.calls.push('register'); return true; };
  }, {platform,permission,outcome,enabled,subscribed});
}
const prompt = page => page.getByRole('dialog',{name:'Recevoir les notifications ?'});
const calls = page => page.evaluate(() => window.calls);
async function clickNewTransaction(page) {
  const mobile = page.locator('#tb-mobile-add-transaction');
  await (await mobile.isVisible() ? mobile : page.locator('#wallets-create-actions').getByRole('button',{name:'+ Transaction', exact:true})).click();
}

test('confirmed first transaction requests Android once and registers only on grant', async ({page}) => {
  await setup(page);
  await page.evaluate(() => window.offerUnqueued());
  expect(await calls(page)).toEqual([]);
  await page.evaluate(() => Promise.all([window.offer(), window.offer()]));
  await expect(prompt(page)).toHaveCount(0);
  expect(await calls(page)).toEqual(['request',['new-user',{serverPush:true,announcementAndroid:true}],'register']);
  await setup(page);
  await page.evaluate(() => window.offer());
  expect(await calls(page)).toEqual([]);
});
test('a refused native permission does not persist or retry later', async ({page}) => {
  await setup(page,{outcome:'denied'});
  await page.evaluate(() => window.offer());
  expect(await calls(page)).toEqual(['request']);
  await setup(page);
  await page.evaluate(() => window.offer());
  expect(await calls(page)).toEqual([]);
  await expect(prompt(page)).toHaveCount(0);
});
for (const [name,options] of [
  ['web', {platform:'web'}], ['iOS', {platform:'ios'}], ['denied Android', {permission:'denied'}],
  ['server notifications disabled', {enabled:false}], ['already granted without subscription', {permission:'granted'}],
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
  await page.evaluate(() => {
    window.Capacitor = {getPlatform:() => 'android', Plugins:{PushNotifications:{
      checkPermissions:async () => ({receive:'prompt'}),
      requestPermissions:async () => { window.syntheticNativeRequests = (window.syntheticNativeRequests || 0) + 1; return {receive:'denied'}; },
      register:async () => {},
    }}};
  });
  await clickNewTransaction(page);
  const transaction = page.locator('#tb-transaction-modal');
  await transaction.locator('#m-label').fill('Synthetic first payment');
  await transaction.locator('#m-amount').fill('42');
  await transaction.locator('[data-tx-save]').click();
  await sent;
  await expect(prompt(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.syntheticNativeRequests || 0)).toBe(0);
  finish();
  await expect.poll(() => page.evaluate(() => window.syntheticNativeRequests || 0)).toBe(1);
});

test('the real step 4 attempts Android permission after the first confirmed save despite a cached denial', async ({page, baseURL}) => {
  const tables = {...structuredClone(fixtureTables), transactions:[]};
  await installConnectedFixture(page, baseURL, {tables});
  await page.routeWebSocket(url => url.origin === baseURL.replace('http','ws'), ws => ws.connectToServer());
  await page.addInitScript(user => {
    localStorage.setItem('tb_lang_v1','fr');
    localStorage.setItem('travelbudget_guided_tour_done_v2_'+user,'1');
  }, fixtureUser);

  const transactionId = '38baf5df-284d-4225-ab4a-4a43cab9b342';
  let releaseSave;
  let sent;
  const saveSent = new Promise(resolve => {sent = resolve;});
  await page.route('**/rest/v1/rpc/apply_transaction_v2', async route => {
    await new Promise(resolve => {releaseSave = resolve;sent();});
    await route.fulfill({json:transactionId});
  });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => window.__TB_BOOT_COMPLETED__ === true)).toBe(true);
  await page.evaluate(() => {
    window.syntheticNativeRequests = [];
    window.Capacitor = {getPlatform:()=> 'android', isNativePlatform:()=>true, Plugins:{TravelBudgetDistribution:{
      pushPermission:async ()=>({receive:'denied',canAttemptFirstTransactionRequest:true,canAttemptUnresolvedRequest:true}),
      requestPushPermission:async options=> {window.syntheticNativeRequests.push(options);return {receive:'denied'};},
    }}};
    void window.tbOpenGuidedAccountSetup({resume:{stage:'transaction',walletId:window.state.wallets[0].id}});
  });
  await page.getByRole('button',{name:'Ajouter ma première transaction',exact:true}).click();
  const transaction = page.locator('#tb-transaction-modal');
  await transaction.locator('#m-label').fill('Synthetic guided first expense');
  await transaction.locator('#m-amount').fill('42');
  await transaction.locator('[data-tx-save]').click();
  await saveSent;
  expect(await page.evaluate(() => window.syntheticNativeRequests)).toEqual([]);
  releaseSave();
  await expect.poll(() => page.evaluate(() => window.syntheticNativeRequests)).toEqual([{firstTransaction:true}]);
  await expect(page.locator('[data-first-transaction-result]')).toContainText('Première transaction enregistrée');
  await page.evaluate(() => { window.dispatchEvent(new Event('online')); document.dispatchEvent(new Event('visibilitychange')); });
  expect(await page.evaluate(() => window.syntheticNativeRequests)).toEqual([{firstTransaction:true}]);
});

test('background initialization never requests permission and registers an already granted preference', async ({page}) => {
  await setup(page);
  await page.evaluate(() => {
    window.TB_CONST = {};
    window.state = {user:{id:'new-user',notificationPrefs:{serverPush:true,localDevice:false,announcementAndroid:true}}};
    const push = window.Capacitor.Plugins.PushNotifications;
    window.permission = 'prompt';
    push.checkPermissions = async () => ({receive:window.permission});
    const listeners = {};
    push.addListener = async (name, fn) => { listeners[name] = fn; return {remove:() => {delete listeners[name];}}; };
    push.register = async () => { window.calls.push('register'); window.pushListeners = listeners; };
    window.sb = {from: () => ({upsert: async payload => {
      window.calls.push('save:'+payload.user_id);
      return {error:window.tokenSaveFailure};
    }})};

  });
  await page.addScriptTag({url:'/legacy/js/44_inbox_ui.js'});
  expect(await page.evaluate(() => window.tbInitMobilePushNotifications())).toBe(false);
  expect(await calls(page)).toEqual([]);
  await page.evaluate(() => {window.permission='granted';window.pushResult = window.tbInitMobilePushNotifications();});
  await expect.poll(() => calls(page)).toEqual(['register']);
  await page.evaluate(async () => {
    window.tokenSaveFailure = 'Synthetic write error';
    await window.pushListeners.registration({value:'synthetic-token'});
  });
  expect(await page.evaluate(() => window.pushResult)).toBe(false);
  await page.evaluate(() => {window.tokenSaveFailure = null;window.pushResult = window.tbInitMobilePushNotifications();});
  await expect.poll(() => calls(page)).toEqual(['register', 'save:new-user', 'register']);
  await page.evaluate(() => window.pushListeners.registration({value:'synthetic-token'}));
  expect(await page.evaluate(() => window.pushResult)).toBe(true);
  expect(await calls(page)).toEqual(['register','save:new-user','register','save:new-user']);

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
  await page.evaluate(() => {
    window.Capacitor = {getPlatform:() => 'android', Plugins:{PushNotifications:{
      checkPermissions:async () => ({receive:'prompt'}),
      requestPermissions:async () => { window.syntheticNativeRequests = (window.syntheticNativeRequests || 0) + 1; return {receive:'denied'}; },
      register:async () => {},
    }}};
    window.fakeOffline = true;
    window.tbIsOfflineMode = () => window.fakeOffline;
    window.tbShouldUseOfflineMode = async () => window.fakeOffline;
  });
  await clickNewTransaction(page);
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
  expect(await page.evaluate(() => window.syntheticNativeRequests || 0)).toBe(0);
  rejected = false;
  expect(await sync()).toMatchObject({failed:0,synced:1});
  await expect.poll(() => page.evaluate(() => window.syntheticNativeRequests || 0)).toBe(1);
});

test('the first offer waits for another modal and opens after it closes', async ({page}) => {
  await setup(page);
  await page.evaluate(async () => {
    const blocking = document.createElement('dialog');
    blocking.id = 'blocking';
    document.body.append(blocking);
    blocking.showModal();
    const {queueFirstPushPermission} = await import('/guided-setup/notification-opt-in.js');
    await queueFirstPushPermission('new-user');
  });
  await expect(prompt(page)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('tb-first-push-pending-v1:new-user'))).toBe('1');
  expect(await calls(page)).toEqual([]);
  await page.evaluate(() => document.querySelector('#blocking').close());
  await expect.poll(async () => (await calls(page))[0]).toBe('request');
  expect(await page.evaluate(() => localStorage.getItem('tb-first-push-pending-v1:new-user'))).toBeNull();
});

test('an empty Notifications bell has Android settings without opening À traiter', async ({page, baseURL}) => {
  await installConnectedFixture(page, baseURL);
  await page.routeWebSocket(url => url.origin === baseURL.replace('http','ws'), ws => ws.connectToServer());
  await page.addInitScript(user => {
    localStorage.setItem('tb_lang_v1','fr');
    localStorage.setItem('travelbudget_guided_tour_done_v2_'+user,'1');
  }, fixtureUser);
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => window.__TB_BOOT_COMPLETED__ === true)).toBe(true);
  await page.evaluate(async () => {
    window.Capacitor = {getPlatform:() => 'android',isNativePlatform:()=>true};
    await window.tbLoadLegacyDomain('inbox');
    for (const bucket of Object.keys(window.__tbNotificationState.buckets)) window.tbSetNotificationBucket(bucket, []);
    window.tbSetNotificationBucket('test', []);
  });
  const bell = page.getByRole('button',{name:/^Notifications(?: \(\d+\))?$/});
  if (await bell.getAttribute('aria-expanded') !== 'true') await bell.click();
  await expect(bell).toHaveAttribute('aria-expanded','true');
  await page.getByRole('button',{name:'Notifications Android', exact:true}).click();
  const dialog = page.getByRole('dialog',{name:'Notifications Android'});
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('checkbox')).toHaveCount(0);
  await expect(dialog.getByRole('button',{name:'Ouvrir les réglages Android',exact:true})).toBeVisible();
});

for (const [canAttempt, throws] of [[false,false],[true,false],[true,true]]) test('the bell resumes registration after Android Settings without reloading, native attempt ' + canAttempt + ", bridge error " + throws, async ({page, baseURL}) => {
  await installConnectedFixture(page, baseURL);
  await page.routeWebSocket(url => url.origin === baseURL.replace('http','ws'), ws => ws.connectToServer());
  await page.addInitScript(user => {
    localStorage.setItem('tb_lang_v1','fr');
    localStorage.setItem('travelbudget_guided_tour_done_v2_'+user,'1');
  }, fixtureUser);
  let saved;
  await page.route('**/rest/v1/settings?*', route => route.request().method() === 'POST' ? route.fulfill({status:201,body:''}) : route.fallback());
  await page.route('**/rest/v1/mobile_push_tokens?*', async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    saved = route.request().postDataJSON();
    return route.fulfill({status:201,body:''});
  });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => window.__TB_BOOT_COMPLETED__ === true)).toBe(true);
  await page.evaluate(async ({canAttempt,throws}) => {
    window.mockPermission = 'denied';
    window.mockSettingsOpens = 0;
    window.mockPrompts = 0;
    window.Capacitor = {getPlatform:()=> 'android', isNativePlatform:()=>true, Plugins:{TravelBudgetDistribution:{
      inspect:async ()=>({source:'google_play',versionName:'10.5.419'}),
      pushPermission:async ()=>({receive:window.mockPermission,canAttemptUnresolvedRequest:canAttempt}),
      requestPushPermission:async ()=>{window.mockPrompts++; if (throws) throw new Error('permission request failed'); return {receive:window.mockPermission};},
      openNotificationSettings:async ()=>{window.mockSettingsOpens++;},
      preparePushAccount:async ()=>{},
      scopedPushToken:async ()=>({value:'synthetic-bell-return-test'}),
    }}};
    await window.tbLoadLegacyDomain('inbox');
    await window.tbSaveNotificationPrefs({ ...window.tbGetNotificationPrefs(),serverPush:true,announcementAndroid:false },window.sbUser.id);
  }, {canAttempt,throws});
  const bell = page.getByRole('button',{name:/^Notifications(?: \(\d+\))?$/});
  if (await bell.getAttribute('aria-expanded') !== 'true') await bell.click();
  await page.getByRole('button',{name:'Notifications Android', exact:true}).click();
  const dialog = page.getByRole('dialog',{name:'Notifications Android'});
  await expect(dialog.getByText('Android : bloquées')).toBeVisible();
  expect(await page.evaluate(() => window.mockSettingsOpens)).toBe(0);
  if (canAttempt) {
    await dialog.getByRole('button',{name:'Activer les notifications',exact:true}).click();
    await expect.poll(() => page.evaluate(() => window.mockPrompts)).toBe(1);
    expect(await page.evaluate(() => window.mockSettingsOpens)).toBe(0);
    expect(saved).toBeUndefined();
  }
  await dialog.getByRole('button',{name:'Ouvrir les réglages Android',exact:true}).click();
  await expect.poll(() => page.evaluate(() => window.mockSettingsOpens)).toBe(1);
  await page.evaluate(() => {
    window.mockPermission = 'granted';
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(dialog.getByText('Android : autorisées')).toBeVisible();
  await expect(dialog.getByText('Cet appareil est enregistré.')).toBeVisible();
  expect(saved).toMatchObject({user_id:fixtureUser,installation_source:'google_play',app_version:'10.5.419'});
  expect(await page.evaluate(() => window.mockPrompts)).toBe(canAttempt ? 1 : 0);
});
