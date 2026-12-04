import { it, expect, vi } from 'vitest';
import fs from 'node:fs';
import { loadAssetBudgetData } from '../../../src/features/assets/assetBudgetData.js';
import { buildAssetBudgetTransactions } from '../../../src/core/assetRules.js';
import { filterCashTransactions } from '../../../src/features/analysis/analysisCashBreakdown.js';

const asset = { id: 'van', purchase_value: 1200, residual_value: 0, depreciation_months: 12, purchase_date: '2026-01-01', currency: 'EUR' };
function client(ownersError = null) {
  return { from: vi.fn(table => ({ select: () => table === 'assets'
    ? { neq: async () => ({ data: [asset] }) }
    : { in: async () => ({ data: [{ asset_id: 'van', is_me: true, ownership_percent: 50 }], error: ownersError }) } })) };
}
it('loads depreciation before the Patrimoine UI has ever been opened', async () => {
  const state = {};
  await loadAssetBudgetData({ client: client(), state });
  const rows = buildAssetBudgetTransactions({ assets: state.assets, owners: state.assetOwners, rangeStart: '2026-09-01', rangeEnd: '2026-09-30' });
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ amount: 50, virtualBudgetOnly: true, assetBudget: true });
  expect(filterCashTransactions({ rows, paid: row => row.payNow, internal: () => false,
    out: () => false, category: row => row.category, subcategory: row => row.subcategory, tripCash: () => false })).toEqual([]);
  const analysis = fs.readFileSync('public/legacy/js/33_budget_analysis.js', 'utf8');
  expect(analysis).toContain('await window.tbLoadAssetBudgetData()');
  expect(analysis).not.toContain('await window.tbLoadAssets()');
  expect(fs.readFileSync('public/legacy/js/42_assets_ui.js', 'utf8')).not.toContain('function assetBudgetRows(');
});
it('retains real offline rows and never substitutes demo data', async () => {
  const state = { assets: [asset] }, db = client();
  await loadAssetBudgetData({ client: db, state, offline: true });
  expect(db.from).not.toHaveBeenCalled();
  expect(state.assets).toEqual([asset]);
});
it('does not overwrite another auth scope with an obsolete request', async () => {
  const state = { assets: [] };
  expect(await loadAssetBudgetData({ client: client(), state, isCurrent: () => false })).toBe(false);
  expect(state.assets).toEqual([]);
});
it('does not silently calculate full ownership when owner loading fails', async () => {
  const state = { assets: [] };
  await expect(loadAssetBudgetData({ client: client(new Error('network')), state })).rejects.toThrow();
  expect(state.assets).toEqual([]);
});
it('stops at the last day of a short final month, without an extra instalment', () => {
  const rows = buildAssetBudgetTransactions({ assets: [{ ...asset, depreciation_months: 2 }], rangeStart: '2026-01-01', rangeEnd: '2026-03-31' });
  expect(rows.map(row => row.dateStart)).toEqual(['2026-01-01', '2026-02-01']);
  expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(1200);
});

it('cold-loads a known personal disposal and keeps its former budget instalments only', async () => {
  const assets = [{ ...asset, status:'active', travel_id:'a', currency:'AUD', purchase_value:3250, residual_value:3000, depreciation_months:6, budget_day:14, purchase_date:'2026-05-14' }];
  const owner = { id:'mine', user_id:'owner', asset_id:'van', ownership_percent:0 };
  const partner = { id:'partner', user_id:'partner', asset_id:'van', ownership_percent:100 };
  const events = [
    { id:'sale', asset_id:'van', from_owner_id:'mine', to_owner_id:'partner', event_type:'sell_share', event_date:'2026-10-14', percent:50 },
    { id:'other', asset_id:'other', from_owner_id:'mine', to_owner_id:'partner', event_type:'sell_share', event_date:'2026-02-01', percent:100 },
  ];
  const db = { from: vi.fn(table => ({ select: () => {
    if (table === 'assets') return { neq: async () => ({ data:assets }) };
    if (table === 'asset_owners') return { in: async () => ({ data:[partner,owner] }) };
    return { in: (col,ids) => ({ order: () => ({ range: async () => ({ data:events.filter(e=>ids.includes(e[col])) }) }) }) };
  } })) };
  const state = {};
  await loadAssetBudgetData({ client:db, state, userId:'owner' });
  expect(state.assetBudgetDisposals).toEqual([{assetId:'van',date:'2026-10-14',percent:50}]);
  const data = { assets:state.assets, owners:state.assetOwners, disposals:state.assetBudgetDisposals, userId:'owner' };
  const rows = buildAssetBudgetTransactions({...data,rangeStart:'2026-05-01',rangeEnd:'2026-11-30'});
  expect(rows.map(r=>r.dateStart)).toEqual(['2026-05-14','2026-06-14','2026-07-14','2026-08-14','2026-09-14','2026-10-14']);
  expect(rows.reduce((sum,r)=>sum+r.amount,0)).toBeCloseTo(125);
  expect(buildAssetBudgetTransactions({...data,rangeStart:'2026-10-15',rangeEnd:'2026-12-31'})).toEqual([]);

  assets[0].status='sold'; owner.ownership_percent=50; partner.ownership_percent=50;
  events[0].to_owner_id=null; events[0].event_date='2026-08-13';
  await loadAssetBudgetData({client:db,state,userId:'owner'});
  const early = buildAssetBudgetTransactions({...data,owners:state.assetOwners,disposals:state.assetBudgetDisposals,rangeStart:'2026-05-01',rangeEnd:'2026-11-30'});
  expect(early.map(r=>r.dateStart)).toEqual(['2026-05-14','2026-06-14','2026-07-14']);
  expect(early.reduce((sum,r)=>sum+r.amount,0)).toBeCloseTo(62.5);

  await loadAssetBudgetData({client:db,state,userId:'partner'});
  expect(state.assetBudgetDisposals).toEqual([]); // no fabricated sale for the other owner
});
