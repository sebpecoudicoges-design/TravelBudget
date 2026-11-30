import { describe, expect, it } from 'vitest';
import { buildAccountingReport } from '../../../src/features/accounting/accountingRules.js';

const today = '2026-06-30';
const options = { start: '2026-06-01', end: today, today, currency: 'EUR' };
function report({ taxBps = 6500, taxableShareBps = 10000, currency = 'AUD', fx = {
  series: { 'AUD:EUR': [{ date: today, rate: 0.6 }] },
}, mode = 'consolidated', targetCurrency = 'EUR' } = {}) {
  const financialPortfolio = [{ id: 'rest', type: 'retirement', label: 'Test retirement portfolio', currency,
    opening: { date: '2026-06-01', cents: 240000 },
    movements: [{ kind: 'employer', date: '2026-06-04', cents: 5000 }],
    withdrawal: taxBps == null ? null : { eligibleFrom: '2027-05-09', taxBps, taxableShareBps },
  }];
  return buildAccountingReport({ financialPortfolio, fx, wallets: [{ id: 'w', currency: 'EUR', balance: 100 }],
    walletBalances: [{ wallet_id: 'w', effective_balance: 100 }], transactions: [], tripBalances: [] }, { ...options, mode, currency: targetCurrency });
}

describe('financial placements at estimated net withdrawal value', () => {
  it('uses 35% of a fully taxable balance, then applies FX; withholding is not a booked liability or expense', () => {
    const result = report();
    expect(result.investmentRows).toMatchObject([{ account: '271000', originalCurrency: 'AUD',
      grossOriginalAmount: 2450, estimatedWithholdingOriginalAmount: 1592.5,
      originalAmount: 857.5, currency: 'EUR', amount: 514.5 }]);
    expect(result.investmentRows[0].explanation).toMatch(/Net estimé au retrait.*solde brut.*retenue estimée/i);
    expect(result).toMatchObject({ cash: 100, availableCash: 100, investments: 514.5, knownAssets: 614.5,
      totalAssets: 614.5, netWorth: 614.5, debt: 0, liabilities: 0, expenses: 0, result: 0 });
  });
  it('only applies the tax rate to the taxable share and includes the estimated net before eligibility', () => {
    expect(report({ taxableShareBps: 5000, mode: 'native', targetCurrency: 'AUD' }).investmentRows).toMatchObject([
      { originalAmount: 1653.75, estimatedWithholdingOriginalAmount: 796.25, amount: 1653.75 },
    ]);
  });
  it('retains the gross without a declared estimate; preserves unavailable FX and known zero', () => {
    expect(report({ taxBps: null }).investmentRows).toMatchObject([
      { originalAmount: 2450, estimatedWithholdingOriginalAmount: null, amount: 1470 },
    ]);
    expect(report({ fx: {} })).toMatchObject({ investments: null, netWorth: null });
    expect(report({ fx: {}, taxBps: 10000 })).toMatchObject({ investments: 0, netWorth: 100 });
  });
});
