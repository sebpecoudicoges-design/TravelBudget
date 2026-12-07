import { describe, expect, it } from 'vitest';
import { accountingMonthRanges, buildAccountingMonthly, renderAccountingMonthly } from '../../../src/features/accounting/accountingMonthly.js';

const tx = (id, patch = {}) => ({ id, travel_id: 't', date_start: '2026-01-05', type: 'expense', amount: 100, currency: 'EUR', pay_now: true, category: 'Repas', ...patch });
const asset = { id: 'a', travel_id: 't', currency: 'EUR', purchase_date: '2026-01-01', purchase_value: 1200, residual_value: 0, depreciation_months: 12, status: 'active' };
const options = { today: '2026-02-14', currency: 'EUR', travelId: 't' };

describe('accounting month chart', () => {
  it('uses six calendar months across New Year and marks the clipped latest month', () => {
    expect(accountingMonthRanges(options.today)).toEqual([
      { key: '2025-09', start: '2025-09-01', end: '2025-09-30', partial: false },
      { key: '2025-10', start: '2025-10-01', end: '2025-10-31', partial: false },
      { key: '2025-11', start: '2025-11-01', end: '2025-11-30', partial: false },
      { key: '2025-12', start: '2025-12-01', end: '2025-12-31', partial: false },
      { key: '2026-01', start: '2026-01-01', end: '2026-01-31', partial: false },
      { key: '2026-02', start: '2026-02-01', end: '2026-02-14', partial: true },
    ]);
    expect(accountingMonthRanges('2024-02-29').at(-1)).toMatchObject({ end: '2024-02-29', partial: false });
    expect(accountingMonthRanges('2026-02-30')).toEqual([]);
  });

  it('reuses accrual allocation and depreciation and excludes transfers, other travel and future charges', () => {
    const data = {
      transactions: [
        tx('purchase', { amount: 1200 }),
        tx('multi', { amount: 62, date_start: '2026-01-31', budget_date_end: '2026-02-01' }),
        tx('salary', { type: 'income', amount: 300 }),
        tx('transfer', { internal_transfer_id: 'transfer' }),
        tx('other', { travel_id: 'another' }),
        tx('future', { date_start: '2026-02-15' }),
      ],
      assets: [asset],
      links: [{ asset_id: 'a', transaction_id: 'purchase', relation_type: 'purchase' }],
      owners: [],
    };
    const months = buildAccountingMonthly(data, options);
    expect(months.at(-2)).toMatchObject({ income: 300, cashExpenses: 31, depreciation: 100, result: 169 });
    expect(months.at(-1)).toMatchObject({ income: 0, cashExpenses: 31, depreciation: 0, result: -31 });
    expect(months.at(-2)).not.toHaveProperty('cash');
    expect(months.at(-2)).not.toHaveProperty('netWorth');
  });

  it('keeps missing FX null without hiding a known zero or changing the native-currency filter', () => {
    const data = { transactions: [tx('foreign', { currency: 'AUD' })], partial: true };
    const months = buildAccountingMonthly(data, options);
    expect(months.at(-2)).toMatchObject({ income: 0, cashExpenses: null, depreciation: 0, result: null, stale: true });
    expect(months.at(-1)).toMatchObject({ result: 0 });
    expect(buildAccountingMonthly(data, { ...options, mode: 'native', currency: 'AUD' }).at(-2).result).toBe(-100);
  });

  it('provides six native interactive controls, an explicitly partial month and a visible unavailable state', () => {
    const months = buildAccountingMonthly({ transactions: [tx('foreign', { currency: 'AUD' })] }, options);
    const markup = renderAccountingMonthly(months, { start: '2026-01-01', end: '2026-01-31', currency: 'EUR', locale: 'fr-FR' });
    expect(markup.match(/data-ac-month=/g)).toHaveLength(6);
    expect(markup).toContain('data-ac-month="2026-01" aria-pressed="true"');
    expect(markup).toContain('Mois partiel');
    expect(markup).toContain('Les valeurs indisponibles ne sont pas tracées.');
    expect(markup).not.toContain('NaN');
    expect(renderAccountingMonthly(months, { currency: 'EUR', locale: 'es' })).toContain('Mes parcial');
  });
});
