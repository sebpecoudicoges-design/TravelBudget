import { expect, it } from 'vitest';
import fs from 'node:fs';
import vm from 'node:vm';
import * as dailyBudgetRules from '../../src/core/dailyBudgetRules.js';

const code = fs.readFileSync('public/legacy/js/27_cashflow_curve.js', 'utf8');
const parse = day => typeof day === 'string' ? new Date(`${day.slice(0, 10)}T00:00:00`) : null;
const date = day => parse(`2026-12-${String(day).padStart(2, '0')}`);
const expense = (day, amount, extra = {}) => ({
  walletId: 'eur', type: 'expense', amount, dateStart: `2026-12-${String(day).padStart(2, '0')}`, currency: 'EUR', ...extra,
});

function model({ transactions = [], balance = 100, pending = true, snapshot, wallets, effective, segment, cache, datePrefix = '2026-12-', start = 1, today = 3, end = 5 } = {}) {
  const context = vm.createContext({
    window: {
      state: { activeTravelId: 'active', wallets: wallets || [{ id: 'eur', balance, currency: 'EUR', createdAt: '2026-12-01T00:00:00', balanceSnapshotAt: snapshot }], transactions },
      __tbBudgetReferenceCache: cache,
      tbGetWalletEffectiveBalance: effective && (id => effective[id]),
      parseISODateOrNull: parse,
      getBudgetSegmentForDate: segment || (iso => iso >= '2026-12-03'
        ? { dailyBudgetBase: 10, baseCurrency: 'EUR' }
        : { dailyBudgetBase: 40, baseCurrency: 'AUD' }),
      fxRatesForSegment: seg => ({ AUD: seg.baseCurrency === 'AUD' ? 2 : 4 }),
      fxConvert: (amount, from, to, rates) => from === 'AUD' && to === 'EUR' ? amount / (rates?.AUD || 2) : null,
      tbIsTripBudgetShare: dailyBudgetRules.isTripBudgetShare,
      tbShouldHideFromBudgetViews: dailyBudgetRules.isInternalMovement,
      Core: { dailyBudgetRules },
    },
    targetCountryCache: null, targetBudgetKey: null,
    excludedCats: new Set(['excluded']),
    includePendingExpenses: pending,
    includePendingIncomes: pending,
  });
  vm.runInContext(code.slice(code.indexOf('  const internalCategoryNames'), code.indexOf('  function loadExcludedCats(')) + code.slice(code.indexOf('  function _toISODate('), code.indexOf('  let chart'))
    + code.slice(code.indexOf('  function round2('), code.indexOf('  function buildSeries(')), context);
  const modelDate = day => parse(datePrefix + String(day).padStart(2, '0'));
  const result = context.buildTreasury(modelDate(start), modelDate(end), modelDate(today), 'EUR');
  return { ...result, bounds: (selectedEnd, period, segments, current) => context.catchUpBounds(date(today), selectedEnd, period, segments, current), validDate: context.validateTargetDate, buildCatchUp: (gap, endDay) => context.buildCatchUp(date(today), date(endDay), gap, 'EUR'), split: context.splitTreasuryCrossings(result.points) };
}

it('uses each historical segment and only adjusts budget-eligible rows, preserving income and off-budget expenses', () => {
  const { points, current, gap } = model({ transactions: [
    expense(1, 10), expense(2, 45, { currency: 'AUD' }),
    expense(2, 30, { outOfBudget: true }), expense(2, 40, { type: 'income' }),
    expense(3, 25, { category: 'excluded' }), expense(3, 100, { travelId: 'other' }),
    expense(2, 100, { isInternal: true }),
  ] });
  expect(gap).toBe(false);
  expect(current).toBe(100);
  expect(points.map(p => p.real)).toEqual([137.5, 125, 100, null, null]);
  expect(points.map(p => p.budget)).toEqual([127.5, 117.5, 82.5, null, null]);
  expect(points.map(p => p.forecast)).toEqual([null, null, 100, 90, 80]);
});

it('splits favorable and unfavorable fills at each exact crossing, with no continuation in the future', () => {
  const { split } = model({ transactions: [expense(2, 40)] });
  expect(split.map(p => p.delta)).toEqual([20, 0, 10, null, null]);
  const crossed = model({ transactions: [expense(2, 45)] }).split;
  expect(crossed.map(p => p.delta)).toEqual([20, 0, -5, 0, 5, null, null]);
  expect(crossed.filter(p => p.delta === 0).every(p => p.real === p.budget)).toBe(true);
  expect(crossed[1].x).toBe(Date.parse('2026-12-01') + 0.8 * 86400000);
});

it('starts forecast at actual even with pending toggles, and carries overdue cash into the first projected day', () => {
  const transactions = [expense(3, 4, { payNow: false }), expense(4, 6, { payNow: false, type: 'income' })];
  expect(model({ transactions }).points.map(p => p.forecast)).toEqual([null, null, 100, 92, 82]);
  expect(model({ transactions, pending: false }).points.map(p => p.forecast)).toEqual([null, null, 100, 90, 80]);
});

it('does not double count a scheduled purchase and its budget allowance', () => {
  const pendingExpense = expense(4, 6, { payNow: false });
  const outOfBudget = { ...pendingExpense, outOfBudget: true };
  expect(model({ transactions: [pendingExpense] }).points.map(p => p.forecast)).toEqual([null, null, 100, 90, 80]);
  expect(model({ transactions: [pendingExpense], pending: false }).points.at(-1).forecast).toBe(80);
  expect(model({ transactions: [outOfBudget] }).points.at(-1).forecast).toBe(74);
  expect(model({ transactions: [{ ...pendingExpense, amount: 16 }] }).points.at(-1).forecast).toBe(74);
  expect(model({ transactions: [{ ...pendingExpense, amount: 12, dateEnd: '2026-12-06' }] }).points.at(-1).forecast).toBe(80);
});

it('does not turn a budget-only transfer fee estimate into a future cash payment', () => {
  const estimate = expense(2, 33.03, { payNow: false, internalTransferId: 'exchange', label: 'Mouvement interne — frais estimés' });
  expect(model({ transactions: [estimate] }).points.at(-1).forecast).toBe(80);
  const paidFee = { ...estimate, payNow: true, dateStart: '2026-12-03' };
  expect(model({ transactions: [paidFee] }).points[1].real).toBe(133.03);
  const ordinaryBill = { ...estimate, internalTransferId: null };
  expect(model({ transactions: [ordinaryBill] }).points.at(-1).forecast).toBe(46.97);
});

it('does not silently substitute a budget, price or pre-snapshot wallet balance', () => {
  const snapshot = '2026-12-02T10:00:00';
  const result = model({ snapshot, transactions: [expense(3, 30, { paidAt: '2026-12-02T08:00:00' })],
    segment: iso => iso === '2026-12-02' ? null : { dailyBudgetBase: 15, baseCurrency: iso >= '2026-12-04' ? 'CAD' : 'EUR' } });
  expect(result.gap).toBe(true);
  expect(result.points.map(p => p.real)).toEqual([null, 100, 100, null, null]);
  expect(result.points.every(p => p.budget === null)).toBe(true);
  expect(result.points.map(p => p.forecast)).toEqual([null, null, 100, null, null]);
});

it('keeps a complete total before a new empty wallet opens and ignores commitments in cash', () => {
  const wallets = [
    { id: 'eur', balance: 100, currency: 'EUR', createdAt: '2026-12-01T01:00:00' },
    { id: 'new', balance: 0, currency: 'EUR', createdAt: '2026-12-03T08:00:00', balanceSnapshotAt: '2026-12-03T08:00:00' },
  ];
  const transactions = [expense(2, 20), expense(3, 70, { walletId: 'new', type: 'income' }),
    expense(3, 30, { walletId: 'new', payNow: false })];
  const r = model({ wallets, transactions, effective: { eur: 80, new: 70 } });
  expect(r.points.map(p => p.real)).toEqual([100, 80, 150, null, null]);
  expect(r.firstActual).toBe(Date.parse('2026-12-01'));
  expect(r.actualGap).toBe(false);
  expect(r.current).toBe(150);
});

it('leaves a gap before an existing wallet’s only snapshot instead of passing off a subtotal as cash', () => {
  const wallets = [
    { id: 'eur', balance: 100, currency: 'EUR', createdAt: '2026-12-01T01:00:00' },
    { id: 'existing', balance: 25, currency: 'EUR', createdAt: '2026-11-01T08:00:00', balanceSnapshotAt: '2026-12-03T08:00:00' },
  ];
  const r = model({ wallets });
  expect(r.points.map(p => p.real)).toEqual([null, null, 125, null, null]);
  expect(r.firstActual).toBe(Date.parse('2026-12-03'));
  expect(r.actualGap).toBe(true);
  expect(r.budgetGap).toBe(false);
});

it('does not change earlier totals when a populated wallet is added; unknown opening stays unknown', () => {
  const populated = { id: 'existing', balance: 25, currency: 'EUR', createdAt: '2026-12-03T08:00:00' };
  const old = { id: 'eur', balance: 100, currency: 'EUR', createdAt: '2026-12-01T08:00:00' };
  expect(model({ wallets: [old, populated] }).points.slice(0, 3).map(p => p.real)).toEqual([100, 100, 125]);
  const noOpening = { id: 'unknown', balance: 0, currency: 'EUR' };
  expect(model({ wallets: [noOpening] }).points.slice(0, 3).map(p => p.real)).toEqual([null, null, 0]);
});

it('a transfer into a newly tracked wallet redistributes cash without changing the total, even if backdated', () => {
  const old = { id: 'eur', balance: 100, currency: 'EUR', createdAt: '2026-12-01T08:00:00' };
  const savings = { id: 'savings', balance: 0, currency: 'EUR', createdAt: '2026-12-03T08:00:00' };
  const effective = { eur: 75, savings: 25 };
  for (const day of [2, 3]) {
    const transactions = [expense(day, 25, { internalTransferId: 'transfer' }),
      expense(day, 25, { internal_transfer_id: 'transfer', walletId: 'savings', type: 'income' })];
    const r = model({ wallets: [old, savings], transactions, effective });
    expect(r.points.slice(0,3).map(p => p.real)).toEqual([100, 100, 100]);
    expect(r.actualGap).toBe(false);
  }
});

it('a recent reconciliation does not erase dates before a wallet joined, but leaves its unsupported days blank', () => {
  const wallet = { id:'eur', balance: 100, currency: 'EUR', createdAt: '2026-11-20T12:00:00' };
  const savings = { id: 'savings', balance: 25, currency:'EUR', createdAt:'2026-12-02T08:00:00', balanceSnapshotAt:'2026-12-04T08:00:00' };
  const r = model({ wallets:[wallet, savings], today:5 });
  expect(r.points.map(p => p.real)).toEqual([100, null, null, 125, 125]);
  expect(r.interrupted).toBe(true);
});

it('calculates the catch-up target from tomorrow through the final day, without changing the budget', () => {
  const r = model({ today: 1, end: 3, segment: day => ({ baseCurrency:'EUR', dailyBudgetBase: day.endsWith('02') ? 20 : 50 }) });
  const result = JSON.parse(JSON.stringify(r.buildCatchUp(10, 3)));
  expect(result.groups.map(({ budget, target }) => [budget,target])).toEqual([[20,15],[50,45]]);
  expect(result.gap).toBe(10);
});

it('reallocates the cut if a day has little room and accounts for each cent', () => {
  const r = model({ today: 1, end: 4, segment: day => ({ baseCurrency:'EUR', dailyBudgetBase: day.endsWith('02') ? 1 : 10 }) });
  const result = JSON.parse(JSON.stringify(r.buildCatchUp(10.01, 4)));
  expect(result.groups.map(({ budget, target, targetMax }) => [budget,target,targetMax])).toEqual([[1,0,0],[10,5.49,5.5]]);
  const unattainable = JSON.parse(JSON.stringify(r.buildCatchUp(22, 4)));
  expect(unattainable).toMatchObject({ reason: 'insufficient', remaining: 1 });
  expect(unattainable.groups.map(({ budget,target }) => [budget,target])).toEqual([[1,0],[10,0]]);
  expect(r.buildCatchUp(1, 1)).toMatchObject({ reason: 'ended' });
  expect(model({ today: 1, segment: () => null }).buildCatchUp(1, 3)).toMatchObject({ reason: 'missing' });
});

it('bounds targets to the active segment, calendar month and known scope, not unrelated periods', () => {
  const r = model({ today: 11 });
  const current = { id: 'current', periodId: 'p', end: '2026-12-14' };
  const bounds = r.bounds('2027-12-31', { id: 'p', end: '2027-01-31' }, [current, { periodId: 'other', end: '2030-01-31' }], current);
  expect(bounds).toEqual({ first: '2026-12-12', last: '2027-01-31', periodEnd: '2026-12-14', monthEnd: '2026-12-31', threeMonths: '2027-03-11', sixMonths: '2027-06-11' });
  expect(r.validDate('2027-01-09', bounds)).toBe(true);
  for (const invalid of ['2026-12-11', '2026-12-32', '2027-02-01', '', '2027-01-09T00:00:00Z']) expect(r.validDate(invalid, bounds)).toBe(false);
  expect(r.bounds('2026-12-15', null, [], null)).toMatchObject({ periodEnd: '2026-12-15', monthEnd: '2026-12-15' });
});

it('groups one-cent steps, but keeps distinct budget periods and explicit ISO3 country labels', () => {
  const r = model({ today: 1, segment: day => ({
    id: day < '2026-12-04' ? 'p1' : 'p2', label: day < '2026-12-04' ? 'Tahiti' : 'Next', baseCurrency: 'EUR', dailyBudgetBase: 20,
  }), cache: { travelId: 'active', segmentOverrides: { p1: { country_code: 'PYF' } }, countries: [{ country_code: 'PYF', country_name: 'Polynésie française' }] } });
  expect(r.buildCatchUp(9.01, 5).groups).toMatchObject([
    { label: 'Tahiti', countryName: 'Polynésie française', countryCode: 'PYF', target: 17.74, targetMax: 17.75, targetCents: 3549, dayCount: 2 },
    { label: 'Next', countryCode: '', target: 17.75, targetMax: 17.75 },
  ]);
});


it('reconstructs estimated paid history up to the day before a March 25 reference without rewriting verified totals', () => {
  const wallet = { id: 'eur', balance: 100, currency: 'EUR', createdAt: '2026-03-21T00:00:00', balanceSnapshotAt: '2026-03-25T08:00:00' };
  const move = (day, amount, extra = {}) => {
    const dayISO = `2026-03-${day}`;
    return { ...expense(day, amount), dateStart: dayISO, paidAt: dayISO + 'T06:00:00', ...extra };
  };
  const transactions = [move(23, 15), move(24, 5, { type: 'income' }), move(23, 999, { payNow: false }),
    move(26, 10), move(24, 7, { paidAt: '2026-03-26T10:00:00' })];
  const common = { wallets: [wallet], effective: { eur: 83 }, datePrefix: '2026-03-', start: 20, today: 27, end: 27 };
  const result = model({ ...common, transactions });
  expect(result.points.map(p => p.real)).toEqual([0, null, null, null, null, 93, 83, 83]);
  expect(result.points.map(p => p.estimated)).toEqual([null, 110, 110, 95, 100, null, null, null]);
  expect(result.current).toBe(83);
  expect(result.firstActual).toBe(Date.parse('2026-03-20'));
  expect(result.interrupted).toBe(true);
});

it('uses the exchange rate for each estimated day, never a fabricated rate', () => {
  const wallet = { id: 'eur', balance: 100, currency: 'AUD', createdAt: '2026-12-01T00:00:00', balanceSnapshotAt: '2026-12-04T08:00:00' };
  const result = model({ wallets:[wallet], today: 4, end: 4, segment: day => day.endsWith('02') ? null
    : { dailyBudgetBase: 10, baseCurrency: day.endsWith('01') ? 'AUD' : 'EUR' },
    transactions: [expense(3, 20, { currency:'AUD', paidAt: '2026-12-03T12:00:00' })] });
  expect(result.points.map(p => p.estimated)).toEqual([60, null, 25, null]);
  const noEvidence = model({ wallets: [wallet], today: 4, end: 4 });
  expect(noEvidence.points.every(p => p.estimated === null)).toBe(true);
});

it('keeps paired internal movements neutral in the estimated total and never applies an orphan leg', () => {
  const wallets = [
    { id: 'eur', balance: 80, currency: 'EUR', createdAt: '2026-12-01T00:00:00', balanceSnapshotAt: '2026-12-04T10:00:00' },
    { id: 'other', balance: 40, currency: 'EUR', createdAt: '2026-12-01T00:00:00', balanceSnapshotAt: '2026-12-04T10:00:00' },
  ];
  const transfer = (type, walletId) => expense(2, 20, { type, walletId, isInternal: true, internalTransferId: 'pair', paidAt:'2026-12-02T06:00:00' });
  const transactions = [transfer('expense','eur'), transfer('income','other'), expense(3, 99, { isInternal:true, internalTransferId:'orphan', paidAt:'2026-12-03T06:00:00' })];
  const result = model({ wallets, transactions, today: 4, end: 4 });
  expect(result.points.map(p => p.estimated)).toEqual([120, 120, 120, null]);
  expect(result.current).toBe(120);
});
