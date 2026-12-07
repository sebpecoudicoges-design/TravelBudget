import { expect, it } from 'vitest';
import { buildAccountingReport } from '../../../src/features/accounting/accountingRules.js';
import { renderAccounting } from '../../../src/features/accounting/accountingView.js';

const today = '2026-11-30';
const months = { current: { start:'2026-11-01', end:today }, compared:{ start:'2025-11-01', end:'2025-11-30' } };
const options = { today, currency:'EUR', settings:{} };
const tx = (id, year, type, category, amount, currency = 'EUR') => ({ id, type, category, label: id, amount, currency, date_start: `${year}-11-15`, pay_now:true });
const example = [
  tx('salaire actuel', 2026, 'income', 'Salaire', 2600),
  tx('salaire précédent', 2025, 'income', 'Salaire', 2400),
  tx('<Repas actuel>', 2026, 'expense', 'Repas', 1875),
  tx('repas précédent', 2025, 'expense', 'Repas', 1825)
];
const asset = { id:'laptop', name:'Ordinateur', currency:'EUR', purchase_value:1500, residual_value:0, depreciation_months:12, purchase_date:'2025-11-01', status:'active' };
const render = (data) => renderAccounting({
  report:buildAccountingReport(data, {...options,...months.current}),
  previous:buildAccountingReport(data, {...options,...months.compared}),
  data, settings:{}, ui:{ tab:'result' }, currencies:['EUR'], scopeName:'Perso'
});

it('explains a real period change with signed effects and keeps account detail links', () => {
  const view = render({ transactions:example, assets:[{...asset,depreciation_months:24,purchase_value:3000}] });
  const clean = view.replace(/\u202f/g,' ');
  expect(clean).toContain('+600,00 EUR');
  expect(clean).toContain('+450,00 EUR');
  expect(clean).toContain('+150,00 EUR');
  const bridge = clean.split('tb-accounting-result-bridge')[1].split('</section>')[0];
  expect(bridge).toContain('+200,00 EUR');
  expect(bridge).toContain('-50,00 EUR');
  expect(bridge).toContain('Amortissements</span><strong class="">0,00 EUR');
  expect(clean).toContain('681120 · Dotations aux amortissements');
  expect(clean).toContain('data-ac-source="depreciation:laptop:2026-11-30"');
  expect(clean).toContain('&lt;Repas actuel&gt;');
  expect(clean).toContain('Rapprochements et exclusions');
});

it('preserves an unknown FX amount rather than displaying zero or an invented difference', () => {
  const view = render({ transactions:[...example, tx('sans FX', 2026, 'expense', 'Repas', 50, 'GBP')] });
  const entry = view.slice(view.indexOf('data-ac-result-account="625710"'));
  const account = entry.split('</summary>')[0];
  expect(account).toContain('Non disponible');
  expect(account).toContain('1\u202f825,00 EUR');
  expect(view).toContain('data-ac-source="tx:sans FX"');
});
