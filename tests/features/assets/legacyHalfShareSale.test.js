import { describe, expect, it } from 'vitest';
import { assetBudgetDisposals, buildAssetBudgetTransactions } from '../../../src/core/assetRules.js';
import { buildAccountingReport } from '../../../src/features/accounting/accountingRules.js';
import { realizedAssetSale, realizedAssetBookSale, renderAssetCard } from '../../../src/features/assets/assetView.js';

const asset = { id: 'toy', name: 'Voiture de test', status: 'active', currency: 'AUD',
  purchase_date: '2026-05-14', purchase_value: 3600, residual_value: 3200, depreciation_months: 6, budget_day: 14 };
const owners = [
  { id: 'mine', asset_id: 'toy', user_id: 'owner', ownership_percent: 0 },
  { id: 'peer', asset_id: 'toy', user_id: 'peer', ownership_percent: 100 },
];
const shared = { asset_id: 'toy', currency: 'AUD', percent: 50, event_date: '2026-11-22', linked_transaction_id: null };
const note = 'Settlement via shared trip';
const events = [
  { ...shared, id: 'move', event_type: 'transfer_share', from_owner_id: 'mine', to_owner_id: 'peer', amount: 1600, note },
  ...owners.map(o => ({ ...shared, id: 'sale-' + o.id, event_type: 'sell_share', from_owner_id: o.id, to_owner_id: null,
    amount: 800, note: '[VENTE_TOTALE] ' + note })),
];
const period = { travelId: 'trip', currency: 'AUD', start: '2026-05-14', end: '2026-12-31', today: '2026-12-31' };
function report(asset, ownershipEvents, options = period) {
  return buildAccountingReport({ assets: [asset], owners, ownershipEvents, userId: 'owner', transactions: [], walletBalances: [] }, options);
}

describe('legacy full-sale mirrors of a single co-owner exit', () => {
  it.each(['active', 'sold'])('keeps 200 AUD in Compta and Budget and shows the closed asset history (%s)', status => {
    const car = { ...asset, status };
    const disposals = assetBudgetDisposals([car], owners, events, 'owner');
    expect(disposals).toEqual([{ assetId: 'toy', date: '2026-11-22', percent: 50 }]);
    const accounting = report(car, events);
    expect(accounting).toMatchObject({ depreciation: 200, income: 0, cashExpenses: 0 });
    expect(accounting.assetRows).toEqual([]);
    expect(accounting.entries.map(row => row.date)).toEqual([
      '2026-05-31', '2026-06-30', '2026-07-31', '2026-08-31', '2026-09-30', '2026-10-31',
    ]);
    expect(accounting.entries.every(row => row.account === '681120')).toBe(true);
    expect(report(car, events, { ...period, start: '2026-11-23' }).depreciation).toBe(0);
    const budget = buildAssetBudgetTransactions({ assets: [car], owners, disposals, userId: 'owner',
      rangeStart: period.start, rangeEnd: period.end });
    expect(budget).toHaveLength(6);
    expect(budget.every(row => row.virtualBudgetOnly && row.dateStart <= '2026-11-22')).toBe(true);
    expect(budget.reduce((total, row) => total + row.amount, 0)).toBeCloseTo(200);
    const sale = realizedAssetSale(car, owners, events, 'owner');
    expect(sale).toEqual({ cost: 1800, received: 1600, amount: -200 });
    const valueAt = () => { throw new Error('Use the historical accounting schedule'); };
    expect(realizedAssetBookSale(car, owners, events, 'owner', sale, valueAt)).toEqual({ bookValue: 1600, amount: 0 });
    expect(renderAssetCard({ asset: car, owners, events, userId: 'owner' }))
      .toContain('Amortissement cumulé à la cession : 200 AUD');
  });
  it.each([
    { note: 'different sale' }, { amount: 799 }, { event_date: '2026-11-23' },
    { from_owner_id: 'mine' }, { linked_transaction_id: 'real-cash' },
  ])('does not silently reconcile a possible second sale when %j', difference => {
    const altered = [events[0], events[1], { ...events[2], ...difference }];
    expect(assetBudgetDisposals([asset], owners, altered, 'owner')).toEqual([]);
    expect(report(asset, altered).depreciation).toBe(0);
    expect(realizedAssetSale(asset, owners, altered, 'owner')).toBeNull();
  });
});

it('replays the normalized single-sale record with the confirmed six-month schedule', () => {
  const car = { ...asset, budget_start_date: '2026-05-14', budget_end_date: '2026-11-22',
    budget_method: 'linear', include_in_budget: true };
  const cleanEvents = [{ ...events[0], event_type: 'sell_share', linked_transaction_id: 'fixture-trip-payment' }];
  const accounting = report(car, cleanEvents, { ...period, end: '2026-11-22', today: '2026-11-22' });
  expect(accounting).toMatchObject({ depreciation: 200, income: 0, cashExpenses: 0 });
  expect(accounting.assetRows).toEqual([]);
  const disposals = assetBudgetDisposals([car], owners, cleanEvents, 'owner');
  const budget = buildAssetBudgetTransactions({ assets: [car], owners, disposals, userId: 'owner',
    rangeStart: period.start, rangeEnd: period.end });
  expect(budget.map(row => row.dateStart)).toEqual([
    '2026-05-14', '2026-06-14', '2026-07-14', '2026-08-14', '2026-09-14', '2026-10-14',
  ]);
  expect(budget.reduce((sum, row) => sum + row.amount, 0)).toBeCloseTo(200);
  expect(realizedAssetSale(car, owners, cleanEvents, 'owner')).toEqual({ cost: 1800, received: 1600, amount: -200 });
});
