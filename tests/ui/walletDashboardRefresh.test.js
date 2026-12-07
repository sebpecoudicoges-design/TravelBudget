import fs from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { renderWalletCard } from '../../src/features/dashboard/dashboardView.js';
import * as walletBalanceRules from '../../src/core/walletBalanceRules.js';

const legacy = name => fs.readFileSync(new URL('../../public/legacy/js/' + name, import.meta.url), 'utf8');
const income = { id: 'transfer', wallet_id: 'w', travel_id: 'active', amount: 250, type: 'income', pay_now: true, created_at: '2026-11-30T05:00:00Z' };
const wallet = { id: 'w', travelId: 'active', periodId: 'p', balance: 284.01, currency: 'EUR' };

function setup(read) {
  const state = {
    activeTravelId: 'active', period: { id: 'p' }, wallets: [wallet],
    transactions: [{ travelId: 'active', id: 'old' }],
    walletBalanceMap: { w: { effectiveBalance: 284.01 } },
  };
  const order = vi.fn();
  const redraw = vi.fn();
  const runtime = { state, TB_CONST: { TABLES: { transactions: 'transactions' } }, Core: { walletBalanceRules }, console: { warn: vi.fn() }, sbUser: { id: 'u' },
    tbRefreshFinancialState: redraw, document: { readyState: 'loading', addEventListener() {} },
    sb: { from() { return { select() { return this; }, eq() { return this; }, order(col) { order(col); return this; }, range: read }; } },
  };
  runtime.window = runtime;
  vm.createContext(runtime);
  const helpers = legacy('01_helpers.js');
  vm.runInContext(helpers.slice(helpers.indexOf('window.tbApplyWalletBalanceRows ='), helpers.indexOf('/* =========================\n   Period names')), runtime);
  vm.runInContext(legacy('08_refresh.js'), runtime);
  return { runtime, state, order, redraw };
}

describe('dashboard balance after the transaction history is refreshed', () => {
  it('updates the displayed balance to 534.01 and includes tied timestamps across pages', async () => {
    const rows = Array.from({ length: 1000 }, (_, i) => ({ ...income, id: 'unpaid-' + i, pay_now: false }));
    const read = vi.fn().mockResolvedValueOnce({ data: rows }).mockResolvedValueOnce({ data: [income] });
    const { runtime, state, order, redraw } = setup(read);
    expect(runtime.tbGetWalletEffectiveBalance('w')).toBe(284.01);
    expect(await runtime.tbEnsureActiveTravelTransactions('analysis', 'active')).toBe(true);
    expect(read.mock.calls).toEqual([[0, 999], [1000, 1999]]);
    expect(order.mock.calls).toEqual([['created_at'], ['id'], ['created_at'], ['id']]);
    expect(state.transactions.some(row => row.id === 'transfer')).toBe(true);
    expect(runtime.tbGetWalletEffectiveBalance('w')).toBeCloseTo(534.01, 2);
    const balance = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(runtime.tbGetWalletEffectiveBalance('w'));
    expect(renderWalletCard({ wallet, balance })).toContain('<strong>534,01</strong>');
    expect(redraw).toHaveBeenCalledOnce();
  });

  it('does not overwrite the active wallet when a different budget was loaded', async () => {
    const { runtime, state, redraw } = setup(vi.fn().mockResolvedValue({ data: [{ ...income, travel_id: 'other' }] }));
    expect(await runtime.tbEnsureActiveTravelTransactions('analysis', 'other')).toBe(true);
    expect(state.transactions.some(row => row.travelId === 'other')).toBe(true);
    expect(runtime.tbGetWalletEffectiveBalance('w')).toBe(284.01);
    expect(redraw).not.toHaveBeenCalled();
  });

  it('keeps newer state when the earlier request completes after a full refresh', async () => {
    let resolveRead;
    const { runtime, state, redraw } = setup(vi.fn().mockImplementation(() => new Promise(resolve => { resolveRead = resolve; })));
    const pending = runtime.tbEnsureActiveTravelTransactions('analysis', 'active');
    state.walletBalanceMap = { w: { effectiveBalance: 550 } };
    resolveRead({ data: [income] });
    expect(await pending).toBe(false);
    expect(runtime.tbGetWalletEffectiveBalance('w')).toBe(550);
    expect(redraw).not.toHaveBeenCalled();
  });
});
