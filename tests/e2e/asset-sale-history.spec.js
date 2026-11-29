import { expect, test } from '@playwright/test';

for (const kind of ['personal exit','full sale']) test(`a ${kind} separates active property from history and keeps proceeds by owner`, async ({ page }) => {
  await page.route('**/asset-sale-test', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><main id="assets-root"></main>' }));
  await page.goto('/asset-sale-test');
  await page.evaluate(async () => {
    await import('/src/app/bridge.js');
    window.UI.assetView = await import('/src/features/assets/assetView.js');
    window.state = { activeTravelId: 'journey', user: {baseCurrency:'AUD'} };
    window.sbUser = {id:'synthetic-me'};
    window.tbGetLang = () => 'fr';
    const assets = [{id:'toyota', name:'Toyota synthétique', asset_type:'car', status:'active', purchase_value:3250, residual_value:3000, depreciation_months:6, budget_day:14, purchase_date:'2026-05-14', currency:'AUD'}];
    const asset_owners = [
      {id:'me',asset_id:'toyota',user_id:'synthetic-me',display_name:'Moi',ownership_percent:50},
      {id:'other',asset_id:'toyota',display_name:'Co-owner',ownership_percent:50},
    ];
    const asset_ownership_events = [];
    window.fixture = {assets,asset_owners,asset_ownership_events, writes:[]};
    window.sb = { from(table) {
      let rows = window.fixture[table] || [], action, payload;
      const query = {
        select() { return query; }, eq(k,v) { rows=rows.filter(r=>r[k]===v); return query; }, neq(k,v) { rows=rows.filter(r=>r[k]!==v); return query; },
        or() { return query; }, order() { return query; }, limit(n) { rows=rows.slice(0,n); return query; },
        range(a,b) { rows=rows.slice(a,b+1); return query; }, in(k,v) { rows=rows.filter(r=>v.includes(r[k])); return query; },
        is(k,v) { rows=rows.filter(r=>r[k]===v); return query; },
        insert(data) { action='insert'; payload=data; return query; },
        update(data) { action='update'; payload=data; return query; },
        then(resolve) {
          if(action){ window.fixture.writes.push({table, action}); if(action==='update') rows.forEach(r=>Object.assign(r,payload));
             else window.fixture[table].push(...payload.map((r,i)=>({...r,id:'event'+i}))); }
          return Promise.resolve({data:rows}).then(resolve);
        },
      };
      return query;
    }};
  });
  await page.addScriptTag({ url: '/legacy/js/41_assets_core.js' });
  await page.addScriptTag({ url: '/legacy/js/42_assets_ui.js' });
  await page.evaluate(() => window.renderAssets('synthetic test'));
  await expect(page.getByRole('heading', { name: 'Toyota synthétique' })).toBeVisible();
  if (kind === 'personal exit') {
    await page.locator('[data-tb-asset-transfer="toyota"]').click();
    const form = page.locator('[data-tb-asset-transfer-form]');
    await form.locator('[name="event_type"]').selectOption('sell_share');
    await form.locator('[name="from_owner_id"]').selectOption('me');
    await form.locator('[name="to_owner_id"]').selectOption('other');
    await form.locator('[name="percent"]').fill('50');
    await form.locator('[name="amount"]').fill('1500');
    await form.locator('[name="event_date"]').fill('2026-11-20');
  } else {
    await page.locator('[data-tb-asset-sell="toyota"]').click();
    await page.locator('[data-tb-asset-sell-form] [name="amount"]').fill('1500');
    await page.locator('[data-tb-asset-sell-form] [name="event_date"]').fill('2026-11-20');
  }
  await page.locator('[data-tb-asset-submit]').click();
  const history = page.locator('[data-tb-asset-sales]');
  await expect(history.locator('summary')).toContainText('Historique des ventes (1)');
  await expect(page.getByRole('heading', { name: 'Toyota synthétique' })).toHaveCount(0);
  await history.locator('summary').click();
  await expect(history.getByRole('heading', { name: 'Toyota synthétique' })).toBeVisible();
  await expect(history.locator('.tb-asset-pnl').nth(0)).toContainText(kind === 'personal exit' ? '-125.00 AUD' : '-875.00 AUD');
  await expect(history.locator('.tb-asset-pnl').nth(1)).toContainText(kind === 'personal exit' ? '0.00 AUD' : '-750.00 AUD');
  await expect(history.locator('[data-tb-asset-sell]')).toHaveCount(0);
  await expect(history.locator('[data-tb-asset-docs]')).toHaveCount(1);
  const saved = await page.evaluate(() => window.fixture);
  expect(saved.asset_owners.map(r=>r.ownership_percent)).toEqual(kind === 'personal exit' ? [0,100] : [50,50]);
  expect(saved.assets[0].status).toBe(kind === 'personal exit' ? 'active' : 'sold');
  expect(saved.asset_ownership_events.map(r=>r.amount)).toEqual(kind === 'personal exit' ? [1500] : [750,750]);
  const streams = await page.evaluate(async () => {
    await window.tbLoadAssetBudgetData();
    const history = window.tbAssetBudgetTransactionsForRange('2026-05-01','2026-11-20');
    window.tbIsOfflineMode = () => true;
    await window.tbLoadAssetBudgetData();
    const offline = window.tbAssetBudgetTransactionsForRange('2026-05-01','2026-11-20');
    const future = window.tbAssetBudgetTransactionsForRange('2026-11-21','2027-02-01');
    window.dispatchEvent(new Event('tb:auth_scope_changed'));
    const cleared = window.tbAssetBudgetTransactionsForRange('2026-05-01','2026-11-20');
    return { history, offline, future, cleared };
  });
  expect(streams.history).toHaveLength(6);
  expect(streams.history.reduce((sum,r)=>sum+r.amount,0)).toBeCloseTo(125);
  expect(streams.offline).toEqual(streams.history);
  expect(streams.future).toEqual([]);
  expect(streams.cleared).toEqual([]);
  expect(saved.writes.map(r=>r.table)).toEqual(kind === 'personal exit' ? ['asset_owners','asset_owners','asset_ownership_events'] : ['asset_ownership_events','assets']);
});
