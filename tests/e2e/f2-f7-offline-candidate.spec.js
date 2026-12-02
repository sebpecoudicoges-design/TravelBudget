import { expect, test } from '@playwright/test';
import { existsSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { fixtureTables, fixtureUser, fixtureTime, projectOrigin, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block', timezoneId: 'UTC', locale: 'fr-FR' });

for (const atomicOffline of [...(process.env.TB_TRIP_ONLY_LOOPBACK ? [] : ['guest', 'registered', 'fx']), ...(process.env.TB_TRIP_LOOPBACK_API ? ['integrated'] : []), ...(process.env.TB_TRIP_APK_ASSETS ? ['apk-upgrade', 'apk-rollback', 'apk-untouched'] : [])]) {
test(atomicOffline ? 'Trip form: an offline ' + atomicOffline + ' advance survives a lost receipt without a cash debit'
  : 'Trip form: a 60 NZD advance debits cash once and budgets only the personal share', async ({ page, baseURL }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  const base = baseURL;
  const upgrade = atomicOffline === 'apk-upgrade';
  const rollback = atomicOffline === 'apk-rollback';
  const untouched = atomicOffline === 'apk-untouched';
  let serveApk = upgrade || untouched;
  const integrated = atomicOffline === 'integrated';
  const crossCurrency = integrated || atomicOffline === 'fx';
  const registered = integrated || atomicOffline === 'registered';
  const tripCurrency = crossCurrency ? 'AUD' : 'NZD';
  const budgetShare = crossCurrency ? 27 : 30;
  const day = fixtureTime.slice(0, 10);
  const tripId = '3e5aded3-109f-455d-af81-06a447915b2d';
  const me = '3e5aded3-109f-455d-af81-06a447915b2f';
  const friend = '3e5aded3-109f-455d-af81-06a447915b30';
  const payerAccount = '3e5aded3-109f-455d-af81-06a447915b78';
  const approvalId = '3e5aded3-109f-455d-af81-06a447915b79';
  const exp = '3e5aded3-109f-455d-af81-06a447915b31';
  const wallet = { ...fixtureTables.wallets[0], name: 'Carte voyage', currency: 'NZD', balance: 300 };
  const tables = {
   ...structuredClone(fixtureTables),
   profiles: [{ ...fixtureTables.profiles[0], role: 'test' }],
   settings: [{ ...fixtureTables.settings[0], base_currency:'NZD', theme:'dark' }],
   travels: [{ ...fixtureTables.travels[0], name: 'Week-end à Taupō', base_currency:'NZD', start_date:'2026-10-23', end_date:'2026-10-25' }],
   periods: [{ ...fixtureTables.periods[0], name:'Taupō', base_currency:'NZD', eur_base_rate:1.95, daily_budget_base:150, start_date:'2026-10-23', end_date:'2026-10-25' }],
   budget_segments: [{ ...fixtureTables.budget_segments[0], base_currency:'NZD', eur_base_rate_fixed:crossCurrency ? 1.8 : 1.95, daily_budget_base:150, start_date:'2026-10-23', end_date:'2026-10-25' }],
   categories: [{ ...fixtureTables.categories[0], name:'Repas', color:'#e77d54', icon:'🍽️' }],
   wallets:[wallet],
   fx_manual_rates:[{ user_id:fixtureUser, base_currency:'EUR', currency:'NZD', rate_to_eur:crossCurrency ? 1.8 : 1.95, as_of:day }, ...(crossCurrency ? [{user_id:fixtureUser,base_currency:'EUR',currency:'AUD',rate_to_eur:2,as_of:day}] : [])],
   transactions: [],
   trip_groups:[{ id:tripId, name:'Week-end à Taupō', base_currency:tripCurrency, user_id:fixtureUser }],
   trip_participants:[{ id:'participant-me', trip_id:tripId, auth_user_id:fixtureUser, role:'owner' }],
   trip_members:[
    { id:me, trip_id:tripId, name:'Camille', auth_user_id:fixtureUser, user_id:fixtureUser, created_at:'2026-10-01' },
    { id:friend, trip_id:tripId, name:'Alex', ...(registered ? {auth_user_id:payerAccount} : {}), created_at:'2026-10-02' },
   ],
   trip_expenses:[], trip_expense_shares:[], trip_expense_budget_links:[],
   trip_settlement_events:[], trip_expense_documents:[], trip_settlements:[], trip_payer_approvals:[],
   v_wallet_balances:[], budget_segment_budget_reference_override:[], v_country_budget_reference_latest:[], travel_budget_reference_profile:[], v_transaction_analytic_expenses:[], fx_rates:[],
  };

  const failures = [], atomicRequests = [], actualReceipts = [], legacyRequests = [];
  const permitPath='/rest/v1/rpc/trip_reserve_offline_budget_pilot_v1';
  const simulatedPermit='3e5aded3-109f-455d-af81-06a447915b89';
  async function loopback(path, args) {
    const host = new URL(process.env.TB_TRIP_LOOPBACK_API);
    expect(host.hostname).toBe('127.0.0.1');
    const response = await fetch(new URL(path,host),{
      method:args ? 'POST' : 'GET',
      headers:{authorization:'Bearer '+process.env.TB_TRIP_LOOPBACK_JWT,...(args?{'content-type':'application/json'}:{})},
      ...(args?{body:JSON.stringify(args)}:{})
    });
    const result = await response.json();
    expect(response.ok, JSON.stringify(result)).toBe(true);
    return result;
  }
  const atomicTx = '3e5aded3-109f-455d-af81-06a447915b33';
  const offlineGate = async (offline) => page.evaluate(value => {
    window.tbShouldUseOfflineMode = async () => value;
  }, offline);
  const routeFixture = await installConnectedFixture(page, base, { tables });
  if (atomicOffline) await page.route(/\/legacy\/js\/29_trip_v1\.js(?:\?|$)/, async route => {
    const response = await route.fetch();
    const text = await response.text();
    expect(text).toContain('const TRIP_ATOMIC_OFFLINE_CREATE_ENABLED = false;');
    await route.fulfill({response, body:text.replace('const TRIP_ATOMIC_OFFLINE_CREATE_ENABLED = false;',
      'const TRIP_ATOMIC_OFFLINE_CREATE_ENABLED = true;')});
  });
  if (upgrade || rollback || untouched) {
    const root=resolve(process.env.TB_TRIP_APK_ASSETS);
    await page.route(u => u.origin === base, async route => {
      if (!serveApk) return route.fallback();
      const pathname=decodeURIComponent(new URL(route.request().url()).pathname);
      const file=resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
      if (!file.startsWith(root+sep) || !existsSync(file)) return route.fulfill({status:404, body:'Not in APK'});
      return route.fulfill({path:file,headers:{'cache-control':'no-store'}});
    });
    await page.addInitScript(() => {
      const old=Object.getOwnPropertyDescriptor(window,'tbShouldUseOfflineMode');
      let actual=old?.value;
      Object.defineProperty(window,'tbShouldUseOfflineMode',{
        configurable:true,
        get:()=> (reason)=>String(reason||'').startsWith('offline-queue:') && !['offline-queue:manual','offline-queue:diagnostic'].includes(reason)
          ? Promise.resolve(true) : actual?.(reason) || Promise.resolve(false),
        set:method=>{actual=method;},
      });
    });
  }
  await page.routeWebSocket(u => u.origin === base.replace('http', 'ws'), ws => ws.connectToServer());
  await page.addInitScript(user => localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1'), fixtureUser);
  await page.route(u => u.origin === projectOrigin, async route => {
   const req = route.request(), u = new URL(req.url()), path = u.pathname, method = req.method();
   if (path === '/functions/v1/fx-latest' && method === 'POST') return route.fulfill({json:{base:'EUR', date:day, rates:{EUR:1,NZD:1.95}}});
   if (['GET','HEAD'].includes(method)) return route.fallback();
   const data = req.postDataJSON();
   if (method === 'POST' && path === permitPath) {
     const permit = integrated ? await loopback('/rpc/trip_reserve_offline_budget_pilot_v1',data) : simulatedPermit;
     return route.fulfill({json:permit});
   }
   if (method === 'POST' && path === '/rest/v1/rpc/trip_pending_invites_for_current_user') return route.fulfill({json:[]});
   if (method === 'POST' && ['/rest/v1/rpc/bind_trip_member_to_auth','/rest/v1/rpc/trip_bind_member_to_auth','/rest/v1/app_error_logs','/rest/v1/rpc/trip_request_payer_approval'].includes(path)) return route.fulfill({status:204});
   const put = (table,row) => tables[table].push(row);
   if (method === 'POST' && path === '/rest/v1/rpc/trip_create_third_party_budget_expense_v1') {
    expect(atomicOffline).toBeTruthy();
    atomicRequests.push(data);
    const d = data.p_payload;
    if (integrated) {
      const receipt = await loopback('/rpc/trip_create_third_party_budget_expense_v1',data);
      actualReceipts.push(receipt);
      const txId = receipt[0].budget_transaction_id;
      const exId = receipt[0].expense_id;
      const reads = {
        trip_expenses:'/trip_expenses?id=eq.'+exId,
        trip_expense_shares:'/trip_expense_shares?expense_id=eq.'+exId,
        transactions:'/transactions?id=eq.'+txId,
        trip_expense_budget_links:'/trip_expense_budget_links?expense_id=eq.'+exId
      };
      for (const [table,path] of Object.entries(reads)) {
        const rows = await loopback(path);
        tables[table].splice(0,tables[table].length,...rows);
      }
      if (atomicRequests.length === 1) return route.abort('connectionreset');
      return route.fulfill({json:receipt});
    }
    if (atomicRequests.length === 1) {
      put('trip_expenses', { ...d, id:exp, kind:'expense', trip_id:tripId, created_at:fixtureTime });
      d.shares.forEach((share, i)=>put('trip_expense_shares',{ ...share, id:'demo-share-'+i, trip_id:tripId, expense_id:exp }));
      put('transactions', { ...fixtureTables.wallets[0], id:atomicTx, label:'[Trip] '+d.label, wallet_id:wallet.id, type:'expense',
        currency:wallet.currency, amount:budgetShare, category:d.category, date_start:day, date_end:day, budget_date_start:day,
        budget_date_end:day, pay_now:false, affects_budget:true, out_of_budget:false, is_internal:true,
        trip_share_link_id:'demo-budget-link', created_at:fixtureTime });
      put('trip_expense_budget_links',{ id:'demo-budget-link',trip_id:tripId,expense_id:exp,member_id:me,transaction_id:atomicTx,user_id:fixtureUser });
      return route.fulfill({status:400,json:{message:'Response unavailable after persistence'}});
    }
    return route.fulfill({json:[{expense_id:exp,budget_transaction_id:atomicTx,...(registered ? {payer_approval_id:approvalId} : {})}]});
   }
   if (method === 'POST' && path === '/rest/v1/rpc/trip_apply_expense_v2') {
    if (upgrade) {
      expect(serveApk).toBe(true);
      legacyRequests.push(data);
      const d=data.p_payload;
      put('trip_expenses',{...d,id:exp,kind:'expense',trip_id:tripId,created_at:fixtureTime,user_id:fixtureUser});
      d.shares.forEach((share,i)=>put('trip_expense_shares',{...share,id:'demo-share-'+i,trip_id:tripId,expense_id:exp,user_id:fixtureUser}));
      return route.fulfill({status:400,json:{message:'Legacy response unavailable after persistence'}});
    }
    expect(untouched).toBe(true);
    expect(serveApk).toBe(false);
    legacyRequests.push(data);
    const d = data.p_payload;
    if (data.p_trip_id !== tripId || d.amount !== 60 || d.currency !== 'NZD' || d.shares?.length !== 2 || d.shares.some(s => s.share_amount !== 30)) throw Error('unexpected trip payload');
    put('trip_expenses', { ...d, id:exp, trip_id:tripId, created_at:fixtureTime });
    d.shares.forEach((s,i)=>put('trip_expense_shares',{ ...s, id:'demo-share-'+i, trip_id:tripId, expense_id:exp }));
    return route.fulfill({json:[{expense_id:exp}]});
   }
   if (method === 'POST' && path === '/rest/v1/rpc/apply_transaction_v2') {
    const id = 'c16e6845-1f2d-4c8f-9873-c9996868c20' + tables.transactions.length;
    const mapped = Object.fromEntries(Object.entries(data).map(([k,v])=>[k.slice(2),v]));
    put('transactions', { ...mapped, id, travel_id:fixtureTables.travels[0].id, period_id:fixtureTables.periods[0].id, paid_at:data.p_pay_now ? day+'T12:00:00Z' : null, created_at:fixtureTime, is_internal:false });
    return route.fulfill({json:id});
   }
   if (method === 'PATCH' && ['/rest/v1/trip_expenses','/rest/v1/transactions'].includes(path)) {
    const row = tables[path.split('/').at(-1)].find(r=>'eq.'+r.id===u.searchParams.get('id'));
    if (!row) throw Error('unexpected patch id');
    Object.assign(row,data);
    return route.fulfill({status:204});
   }
   if (method === 'POST' && path === '/rest/v1/trip_expense_budget_links') {
    const item = { ...data[0], id:'demo-budget-link' };
    put('trip_expense_budget_links',item);
    const tx = tables.transactions.find(r=>r.id===item.transaction_id);
    if (tx) tx.trip_share_link_id=item.id;
    return route.fulfill({status:204});
   }
   failures.push([method,path]);
   return route.fallback();
  });


  await page.goto(base + '/');
  const readQueue=()=>page.evaluate(()=>window.tbOfflineQueuePending());
  const sync=()=>page.evaluate(()=>window.tbOfflineQueueSync('manual'));
  if (upgrade || untouched) await expect(page.locator('script[type=module][src*="index-BL8vPvsh.js"]')).toHaveCount(1);
  const balance = page.locator(`#wallets-container [data-wallet-id="${wallet.id}"] .tb-wallet-card-main p strong`).first();
  await expect(balance).toHaveText(/^300[,.]00/);
  const navigate = async (key) => {
    await page.locator('#tab-' + key).click();
    await expect(page.locator('#view-' + key)).toBeVisible();
  };
  await navigate('transactions');
  await expect.poll(() => routeFixture.calls.some(r => r.path === '/rest/v1/categories')).toBe(true);
  await navigate('trip');
  if (!upgrade && !untouched) await expect.poll(()=>page.evaluate(uid=>{
    return JSON.parse(localStorage.getItem('travelbudget_trip_offline_pilot_v1_'+uid)||'{}').permit;
  },fixtureUser)).toMatch(/^[\da-f-]{36}$/);

  const label = page.locator('#trip-exp-label');
  if (!await label.isVisible()) await page.locator('[data-trip-open-add-exp]:visible').first().click();
  await label.fill('Dîner partagé');
  await page.locator('#trip-exp-amount').fill('60');
  await page.locator('#trip-exp-paidby').selectOption(untouched ? me : friend);
  if (!untouched) {
    await page.locator('#trip-exp-currency').selectOption(tripCurrency);
    await offlineGate(true);
  } else {
    await page.locator('#trip-exp-wallet').selectOption(wallet.id);
    await expect(page.locator('#trip-exp-currency')).toHaveValue('NZD');
    await offlineGate(true);
  }
  await page.locator('#trip-exp-category').selectOption('Repas');
  await expect(page.locator('#trip-split-mode')).toHaveValue('equal');
  await page.locator('#trip-add-exp').click();

  if (untouched) {
    await expect.poll(async ()=>(await readQueue())[0]?.kind).toBe('trip.expense.create');
    const [queued]=await readQueue();
    expect(queued.attempts).toBe(0);
    serveApk=false;
    await page.reload();
    await expect(balance).toHaveText(/^300[,.]00/);
    expect(await sync()).toMatchObject({synced:1,failed:0});
    expect(await readQueue()).toHaveLength(0);
    expect(legacyRequests).toHaveLength(1);
    expect(atomicRequests).toHaveLength(0);
    expect(tables.trip_expenses).toHaveLength(1);
    expect(tables.trip_expense_shares).toHaveLength(2);
    expect(tables.transactions).toEqual(expect.arrayContaining([
      expect.objectContaining({amount:60,currency:'NZD',pay_now:true,out_of_budget:true}),
      expect.objectContaining({amount:30,currency:'NZD',pay_now:false,affects_budget:true}),
    ]));
    return;
  }
  if (upgrade) {
    await expect.poll(async ()=>(await readQueue())[0]?.kind).toBe('trip.expense.create');
    const [legacy]=await readQueue();
    await offlineGate(false);
    expect(await sync()).toMatchObject({synced:0,failed:1});
    expect(legacyRequests).toHaveLength(1);
    serveApk=false;
    await page.reload();
    await expect(balance).toHaveText(/^300[,.]00/);
    expect(await sync()).toMatchObject({synced:0,failed:1});
    const [after]=await readQueue();
    expect(after.id).toBe(legacy.id);
    expect(after.payload).toEqual(legacy.payload);
    expect(after.error).toMatch(/Brouillon conservé/);
    expect(legacyRequests).toHaveLength(1);
    expect(atomicRequests).toHaveLength(0);
    expect(tables.trip_expenses).toHaveLength(1);
    expect(tables.transactions).toHaveLength(0);
    return;
  }

  if (atomicOffline) {
    const pending = () => page.evaluate(() => window.tbOfflineQueuePending());
    await expect.poll(async () => (await pending())[0]?.kind).toBe('trip.expense.create_atomic_v1');
    const [{payload:{atomicArgs}}] = await pending();
    expect(atomicArgs).toMatchObject({p_trip_id:tripId,p_wallet_id:wallet.id,p_payload:{
      amount:60,currency:tripCurrency,date:day,paid_by_member_id:friend,
      expected_period_id:wallet.period_id,expected_travel_id:wallet.travel_id,
      shares:[{member_id:me,share_amount:30},{member_id:friend,share_amount:30}],
    }});
    if (registered) expect(atomicArgs.p_payload.expected_payer_account_id).toBe(payerAccount);
    else expect(atomicArgs.p_payload.expected_payer_account_id).toBeUndefined();
    if (crossCurrency) expect(atomicArgs.p_payload.budget_fx).toMatchObject({from:'AUD',to:'NZD',rate:0.9,anchor_date:day});
    expect(atomicArgs.p_request_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(atomicRequests).toHaveLength(0);
    await offlineGate(false);
    expect(await page.evaluate(() => window.tbOfflineQueueSync('manual'))).toMatchObject({synced:0,failed:1});
    expect((await pending())[0].payload.atomicArgs).toEqual(atomicArgs);
    if (crossCurrency) tables.fx_manual_rates.find(rate => rate.currency === 'AUD').rate_to_eur=3;
    if (rollback) {
      const [before]=await pending();
      serveApk=true;
      await page.reload();
      await expect(page.locator('script[type=module][src*="index-BL8vPvsh.js"]')).toHaveCount(1);
      await expect(balance).toHaveText(/^300[,.]00/);
      expect(await sync()).toMatchObject({synced:0,failed:1});
      const [held]=await pending();
      expect(held.id).toBe(before.id);
      expect(held.payload).toEqual(before.payload);
      expect(held.error).toMatch(/Type de queue inconnu/);
      expect(atomicRequests).toHaveLength(1);
      serveApk=false;
    }
    await page.reload();
    await expect(balance).toHaveText(/^300[,.]00/);
    if ((await pending()).length) await page.evaluate(() => window.tbOfflineQueueSync('manual'));
    await expect.poll(async () => (await pending()).length).toBe(0);
    expect(atomicRequests).toEqual([atomicArgs,atomicArgs]);
    if (integrated) {
      expect(actualReceipts).toHaveLength(2);
      expect(actualReceipts[0]).toEqual(actualReceipts[1]);
      expect(actualReceipts[0][0].payer_approval_id).toBeTruthy();
      expect(tables.trip_expenses[0]).toMatchObject({amount:60,currency:'AUD'});
    }
    expect(tables.trip_expenses).toHaveLength(1);
    expect(tables.trip_expense_shares).toHaveLength(2);
    expect(tables.transactions).toEqual([expect.objectContaining({amount:budgetShare,currency:'NZD',pay_now:false,affects_budget:true})]);
    expect(tables.trip_expense_budget_links).toHaveLength(1);
    await navigate('dashboard');
    await expect(balance).toHaveText(/^300[,.]00/);
    const dailyBudget = page.locator('#daily-budget-container');
    await dailyBudget.locator('#db-today').click();
    await expect(dailyBudget.locator('.day').filter({ hasText:day })).toContainText((150-budgetShare)+' NZD');
    expect(failures).toEqual([]);
    expect(routeFixture.failures).toEqual([]);
    return;
  }

  await expect(page.locator('.trip-analysis-summary')).toContainText(/Alex doit 30(?:[,.]00)? NZD/);
  expect(tables.trip_expenses).toHaveLength(1);
  expect(tables.trip_expense_shares).toHaveLength(2);
  expect(tables.transactions).toHaveLength(2);
  expect(tables.transactions).toEqual(expect.arrayContaining([
    expect.objectContaining({ amount: 60, currency: 'NZD', pay_now: true, out_of_budget: true }),
    expect.objectContaining({ amount: 30, currency: 'NZD', pay_now: false, affects_budget: true }),
  ]));
  expect(tables.trip_expense_budget_links).toHaveLength(1);

  await navigate('dashboard');
  await expect(balance).toHaveText(/^240[,.]00/);
  const budget = page.locator('#daily-budget-container');
  await budget.locator('#db-today').click();
  const date = budget.locator('.day').filter({ hasText: day });
  await expect(date).toContainText('120 NZD');
  await expect(date.locator('.row b').first()).toHaveText('−30 NZD');

  await navigate('analysis');
  const summary = page.locator('#analysis-summary');
  await expect(summary.locator('.analysis-stat--glass-blue .analysis-stat-value').first()).toContainText(/^30[,.]00/);
  const categories = page.locator('#analysis-category-bars-chart');
  await expect(categories).toBeVisible();
  await expect.poll(() => categories.evaluate(element => {
    const options = window.echarts?.getInstanceByDom(element)?.getOption();
    return { labels: options?.yAxis?.[0]?.data, amounts: options?.series?.[0]?.data?.map(point => point.value) };
  })).toEqual({ labels: ['Repas'], amounts: [30] });
  expect(failures).toEqual([]);
  expect(routeFixture.failures).toEqual([]);
});
}
