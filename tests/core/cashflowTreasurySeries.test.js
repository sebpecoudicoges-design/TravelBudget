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

function model({ transactions = [], balance = 100, pending = true, snapshot, segment, start = 1, today = 3, end = 5 } = {}) {
  const context = vm.createContext({
    window: {
      state: { activeTravelId: 'active', wallets: [{ id: 'eur', balance, currency: 'EUR', createdAt: '2026-12-01T00:00:00', balanceSnapshotAt: snapshot }], transactions },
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
    excludedCats: new Set(['excluded']),
    includePendingExpenses: pending,
    includePendingIncomes: pending,
  });
  vm.runInContext(code.slice(code.indexOf('  function _toISODate('), code.indexOf('  let chart'))
    + code.slice(code.indexOf('  function round2('), code.indexOf('  function buildSeries(')), context);
  const result = context.buildTreasury(date(start), date(end), date(today), 'EUR');
  return { ...result, split: context.splitTreasuryCrossings(result.points) };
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

it('does not silently substitute a budget, price or pre-snapshot wallet balance', () => {
  const snapshot = '2026-12-02T10:00:00';
  const result = model({ snapshot, transactions: [expense(3, 30, { paidAt: '2026-12-02T08:00:00' })],
    segment: iso => iso === '2026-12-02' ? null : { dailyBudgetBase: 15, baseCurrency: iso >= '2026-12-04' ? 'CAD' : 'EUR' } });
  expect(result.gap).toBe(true);
  expect(result.points.map(p => p.real)).toEqual([null, 100, 100, null, null]);
  expect(result.points.every(p => p.budget === null)).toBe(true);
  expect(result.points.map(p => p.forecast)).toEqual([null, null, 100, null, null]);
});
