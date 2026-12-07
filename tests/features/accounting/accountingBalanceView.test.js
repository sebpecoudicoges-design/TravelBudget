import { describe, expect, it } from 'vitest';
import { buildAccountingReport } from '../../../src/features/accounting/accountingRules.js';
import { renderAccounting } from '../../../src/features/accounting/accountingView.js';

function balance({ fx = {}, currency = 'EUR', netWallet = 100, declare = {} } = {}) {
  const today = '2026-06-30';
  const data = {
    financialPortfolio: [{ id: 'net-pension', label: 'Retraite fictive', type: 'retirement', currency,
      opening: { date: '2026-06-01', cents: 100000 }, movements: [],
      withdrawal: { eligibleFrom: '2027-01-01', taxBps: 6500, taxableShareBps: 10000 },
    }],
    wallets: [{ id: 'daily', currency: 'EUR', balance: netWallet }],
    walletBalances: [{ wallet_id: 'daily', effective_balance: netWallet }],
    transactions: [], assets: [], tripBalances: [], fx,
  };
  const settings = { balances: { EUR: declare } };
  const report = buildAccountingReport(data, { start: '2026-06-01', end: today, today, currency: 'EUR', settings });
  const html = renderAccounting({ report, previous: report, data, settings, ui: { tab: 'balance' },
    currencies: ['EUR'], scopeName: 'Budget fictif' });
  return { report, html };
}

describe('balance overview', () => {
  it('distinguishes calculated net worth, assets and liabilities without adding a retirement holding to cash', () => {
    const { report, html } = balance({ netWallet: -100 });
    expect(report).toMatchObject({ netWorth: 250, totalAssets: 350, availableCash: 0, liabilities: 100 });
    expect(html).toMatch(/data-ac-balance-kpis[\s\S]*Patrimoine net recensé<\/span><strong>250,00 EUR[\s\S]*Actif recensé<\/span><strong>350,00 EUR[\s\S]*Dettes et découverts<\/span><strong>100,00 EUR/);
    expect(html).toContain('data-ac-balance-segment="investment"');
    expect(html).not.toContain('data-ac-balance-segment="cash"');
    expect(html).toContain('Hors disponibilités Wallet');
    expect(html).toContain('data-ac-source="investment:net-pension"');
    expect(html).toContain('Écart actif − passif');
    expect(html).toContain('Ajouter une dette');
  });

  it('does not chart incomplete positions or substitute known partial assets for the full KPI', () => {
    const { report, html } = balance({ currency: 'AUD' });
    expect(report).toMatchObject({ totalAssets: null, netWorth: null, balanceStatus: 'incomplete', knownAssets: 100 });
    expect(html).toContain('Actif recensé</span><strong>Non disponible</strong>');
    expect(html).toContain('Actif recensé · part connue</span><strong>100,00 EUR</strong>');
    expect(html).not.toContain('data-ac-balance-segment=');
  });

  it('can show an overdraft without synthesizing a positive composition when net worth is negative', () => {
    const { report, html } = balance({ netWallet: -600 });
    expect(report.netWorth).toBe(-250);
    expect(html).toContain('data-ac-balance-segment="investment"');
    expect(html).not.toContain('data-ac-balance-segment="equity"');
    expect(html).not.toContain('data-ac-balance-segment="liability"');
  });
});
