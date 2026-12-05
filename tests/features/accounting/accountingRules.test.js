import { describe, it, expect } from 'vitest';
import { buildAccountingReport, depreciationSchedule, categoryKey, validDate } from '../../../src/features/accounting/accountingRules.js';

const options = { start: '2026-01-01', end: '2026-01-31', today: '2026-01-31', currency: 'EUR', travelId: 't', settings: { balances: { EUR: { debt: 0, receivable: 0, asOf: '2026-01-31' } } } };
const tx = (id, patch = {}) => ({ id, travel_id: 't', date_start: '2026-01-05', type: 'expense', amount: 100, currency: 'EUR', pay_now: true, category: 'Repas', ...patch });
const asset = { id: 'a', travel_id: 't', currency: 'EUR', purchase_date: '2026-01-01', purchase_value: 1200, residual_value: 0, depreciation_months: 12, status: 'active' };
const base = () => ({ transactions: [tx('purchase', { amount: 1200 })], assets: [asset], owners: [], links: [{ asset_id: 'a', transaction_id: 'purchase', relation_type: 'purchase' }], wallets: [{ id: 'w', currency: 'EUR', travel_id: 't' }], walletBalances: [{ wallet_id: 'w', effective_balance: 800 }] });

describe('personal accounting statements', () => {
  it('reconciles acquisition versus depreciation without double expense', () => {
    const report = buildAccountingReport(base(), options);
    expect(report).toMatchObject({ cash: 800, result: -100, netAssets: 1100, netWorth: 1900, depreciation: 100 });
    expect(report.entries).toHaveLength(1);
    expect(report.assetRows[0]).toMatchObject({ gross: 1200, accumulated: 100, amount: 1100 });
    expect(report.excluded[0].reason).toContain('Achat immobilisé');
  });
  it('recognizes the personal Trip share once, excluding the gross payment and disabled share', () => {
    const data = { transactions: [tx('cash', { amount: 99.70, trip_expense_id: 'trip-e', out_of_budget: true }), tx('share', { amount: 49.85, label: '[Trip] Repas', is_internal: true, pay_now: false, affects_budget: true }), tx('old', { label: '[Trip] Repas', is_internal: true, pay_now: false, affects_budget: false, out_of_budget: true })] };
    const report = buildAccountingReport(data, options);
    expect(report.expenses).toBe(49.85);
    expect(report.entries.map(e => e.sourceId)).toEqual(['share']);
    expect(report.accrualRows).toEqual([]);
  });
  it('retains a fully personal Trip payment if it affects the budget', () => {
    expect(buildAccountingReport({ transactions: [tx('own', { trip_expense_id: 'e', affects_budget: true, out_of_budget: false })] }, options).expenses).toBe(100);
  });
  it('ignores internal and simulated rows but accrues unpaid budgeted charges', () => {
    const data = { transactions: [tx('transfer', { internal_transfer_id: 'i' }), tx('adjust', { category: 'Ajustement wallet' }), tx('unpaid', { pay_now: false }), tx('future', { date_start: '2026-02-01' }), tx('virtual', { virtualBudgetOnly: true })] };
    expect(buildAccountingReport(data, { ...options, end: '2026-12-31' }).result).toBe(-100);
  });
  it('filters travel and currency and deduplicates source IDs', () => {
    const rows = [tx('yes'), tx('yes'), tx('other', { travel_id: 'other' }), tx('foreign', { currency: 'AUD' })];
    expect(buildAccountingReport({ transactions: rows }, { ...options, mode: 'native' }).expenses).toBe(100);
  });
  it('does not treat out-of-budget as an accounting exclusion', () => {
    expect(buildAccountingReport({ transactions: [tx('one', { out_of_budget: true, affects_budget: false })] }, options).expenses).toBe(100);
  });
  it('supports classification and manual capital exclusions without reversing income/expense', () => {
    const t = tx('x');
    const settings = { mapping: { [categoryKey(t)]: '613220' } };
    expect(buildAccountingReport({ transactions: [t] }, { ...options, settings }).entries[0].account).toBe('613220');
    settings.mapping[categoryKey(t)] = '701';
    expect(buildAccountingReport({ transactions: [t] }, { ...options, settings }).entries[0].account).toBe('625710');
    settings.mapping[categoryKey(t)] = '471';
    expect(buildAccountingReport({ transactions: [t] }, { ...options, settings }).expenses).toBe(0);
  });
  it('defaults absent complements to zero but preserves unknown source balances', () => {
    expect(buildAccountingReport({ ...base(), walletBalances: [] }, { ...options, settings: {} })).toMatchObject({ debt: 0, receivable: 0, cash: null, netWorth: null });
    expect(buildAccountingReport(base(), { ...options, today: '2026-02-01' })).toMatchObject({ netWorth: 1900, totalAssets: 1900, totalFunding: 1900 });
  });
  it('preserves residual value, ownership and rounding over a full schedule', () => {
    const schedule = depreciationSchedule({ ...asset, purchase_value: 100, residual_value: 1, depreciation_months: 7 }, 0.5);
    expect(schedule.reduce((n, r) => n + Math.round(r.amount * 100), 0)).toBe(4950);
    expect(schedule.at(-1).date).toBe('2026-07-31');
    expect(depreciationSchedule({ ...asset, purchase_date: '2024-01-31' })[1].date).toBe('2024-02-29');
  });
  it('does not confuse budget opt-out or manual budget with accounting depreciation', () => {
    const data = { ...base(), assets: [{ ...asset, include_in_budget: false, budget_method: 'manual', monthly_budget_override: 1 }], owners: [{ asset_id: 'a', is_me: true, ownership_percent: 50 }] };
    expect(buildAccountingReport(data, options)).toMatchObject({ depreciation: 50, netAssets: 550 });
  });
  it('signals unknown ownership and invalid depreciation rather than assuming the first owner is me', () => {
    const data = { ...base(), owners: [{ asset_id: 'a', display_name: 'Autre personne', ownership_percent: 80 }] };
    const report = buildAccountingReport(data, options);
    expect(report.assetRows).toEqual([]);
    expect(report.warnings.join(' ')).toContain('Quote-part');
    expect(depreciationSchedule({ ...asset, depreciation_months: 0 })).toBeNull();
    expect(validDate('2026-02-31')).toBe(false);
  });
  it('computes saving rate before depreciation and refuses division by zero', () => {
    const data = { ...base(), transactions: [...base().transactions, tx('salary', { type: 'income', amount: 2000 }), tx('food', { amount: 500 })] };
    expect(buildAccountingReport(data, options)).toMatchObject({ income: 2000, expenses: 600, result: 1400, savingRate: 75 });
    expect(buildAccountingReport(base(), options).savingRate).toBeNull();
  });
  it.each(['active', 'sold'])('keeps a 40% car stake amortized at 120 AUD after disposal (%s)', status => {
    const car = { ...asset, id: 'car', name: 'Voiture de test', currency: 'AUD', status, purchase_date: '2026-04-07',
      purchase_value: 3800, residual_value: 3500, depreciation_months: 6 };
    const data = { assets: [car], userId: 'u', owners: [{ asset_id: 'car', id: 'me', user_id: 'u', ownership_percent: status === 'sold' ? 40 : 0 }],
      ownershipEvents: [{ asset_id: 'car', from_owner_id: 'me', to_owner_id: status === 'sold' ? null : 'partner',
        event_type: 'sell_share', event_date: '2026-10-19', percent: 40 }] };
    const period = { ...options, start: '2026-04-07', end: '2026-12-31', today: '2026-12-31', currency: 'AUD', settings: {} };
    const report = buildAccountingReport(data, period);
    expect(report).toMatchObject({ depreciation: 120, netAssets: 0, income: 0, cashExpenses: 0 });
    expect(report.assetRows).toEqual([]);
    expect(report.entries).toHaveLength(6);
    expect(report.entries.every(row => row.account === '681120' && row.date < '2026-10-19')).toBe(true);
    expect(buildAccountingReport(data, { ...period, start: '2026-10-20' }).depreciation).toBe(0);
    expect(buildAccountingReport(data, { ...period, today: '2026-09-30' }).assetRows[0]).toMatchObject({ amount: 1400, gross: 1520, share: 0.4 });
  });
  it('prorates the final month without duplicating a month-end disposal', () => {
    const car = { ...asset, status: 'sold' };
    const data = { assets: [car], owners: [{ asset_id: 'a', id: 'me', is_me: true, ownership_percent: 100 }],
      ownershipEvents: [{ asset_id: 'a', from_owner_id: 'me', to_owner_id: null, event_type: 'sell_share', event_date: '2026-02-14', percent: 100 }] };
    const period = { ...options, end: '2026-03-31', today: '2026-03-31' };
    expect(buildAccountingReport(data, period).entries.map(r => [r.date, r.amount])).toEqual([['2026-01-31', 100], ['2026-02-14', 50]]);
    data.ownershipEvents[0].event_date = '2026-02-28';
    expect(buildAccountingReport(data, period).entries.map(r => [r.date, r.amount])).toEqual([['2026-01-31', 100], ['2026-02-28', 100]]);
    data.ownershipEvents.push({ ...data.ownershipEvents[0] });
    const report = buildAccountingReport(data, period);
    expect(report.depreciation).toBe(0);
    expect(report.warnings.join(' ')).toContain('historique de sortie');
  });
  it('flags unsupported disposals and does not count sale proceeds as full income', () => {
    const data = { ...base(), assets: [{ ...asset, status: 'sold' }], transactions: [tx('sale', { type: 'income' })], links: [{ asset_id: 'a', transaction_id: 'sale', relation_type: 'sale' }] };
    const report = buildAccountingReport(data, options);
    expect(report.income).toBe(0);
    expect(report.warnings.join(' ')).toContain('rapprocher');
  });
  it('consolidates daily flows, closing cash and historical asset cost at distinct rates', () => {
    const data = { ...base(), assets: [{ ...asset, currency: 'AUD' }], transactions: [tx('eur'), tx('aud1', { currency: 'AUD' }), tx('aud2', { currency: 'AUD', date_start: '2026-01-06' })], wallets: [{ id: 'w', currency: 'AUD' }], walletBalances: [{ wallet_id: 'w', effective_balance: 100 }], fx: { series: { 'AUD:EUR': [{ date: '2026-01-01', rate: 0.5 }, { date: '2026-01-05', rate: 0.5 }, { date: '2026-01-06', rate: 0.6 }, { date: '2026-01-30', rate: 0.7 }] } } };
    const settings = { balances: { EUR: { debt: 0, receivable: 0, asOf: options.today }, AUD: { debt: 10, receivable: 20, asOf: options.today } } };
    const report = buildAccountingReport(data, { ...options, settings });
    expect(report).toMatchObject({ expenses: 260, depreciation: 50, cash: 70, netAssets: 550, debt: 7, receivable: 14, netWorth: 627 });
    expect(report.entries.find(e => e.sourceId === 'aud2')).toMatchObject({ originalAmount: 100, originalCurrency: 'AUD', amount: 60, fxDate: '2026-01-06' });
    expect(report.assetRows[0]).toMatchObject({ gross: 600, accumulated: 50, fxDate: '2026-01-01' });
  });
  it('keeps missing-rate movements visible and invalidates affected totals', () => {
    const report = buildAccountingReport({ ...base(), transactions: [tx('foreign', { currency: 'AUD' })] }, options);
    expect(report).toMatchObject({ expenses: null, result: null, savingRate: null });
    expect(report.entries.find(e => e.sourceId === 'foreign')).toMatchObject({ originalAmount: 100, originalCurrency: 'AUD', amount: null });
    expect(report.warnings.join(' ')).toContain('sans taux FX');
  });
});

it('nets signed reversals in cents and sorts accounts, categories and dates ascending', () => {
  const report = buildAccountingReport({ transactions: [tx('b', { amount: -1 }), tx('a', { amount: 1 }), tx('c', { amount: 0.1 }), tx('d', { amount: 0.2 }), tx('e', { amount: -0.3 }), tx('salary', { type: 'income', amount: 1 }), tx('reversal', { type: 'income', amount: -1 }), tx('zero', { amount: 0 })] }, options);
  expect(report).toMatchObject({ income: 0, expenses: 0, result: 0 });
  expect(report.entries).toHaveLength(8);
  expect(report.excluded).toHaveLength(0);
  expect(report.entries.map(e => e.account)).toEqual(['625710', '625710', '625710', '625710', '625710', '625710', '758900', '758900']);
});
it('balances positive wallets, overdrafts, debts and negative net worth without plugging an asset', () => {
  const report = buildAccountingReport({ wallets: [{ id: 'p', currency: 'EUR' }, { id: 'n', currency: 'EUR' }], walletBalances: [{ wallet_id: 'p', effective_balance: 100 }, { wallet_id: 'n', effective_balance: -200 }] }, { ...options, settings: { balances: { EUR: { debt: 50, receivable: 10, asOf: '2025-12-01' } } } });
  expect(report).toMatchObject({ cash: -100, netWorth: -140, totalAssets: 110, liabilities: 250, totalFunding: 110, confirmedEquity: -140 });
  expect(report.unconfirmed).toEqual([]);
});
it('calculates performance using elapsed days and keeps undefined ratios null', () => {
  const data = { transactions: [tx('salary', { type: 'income', amount: 2000 }), tx('food', { amount: 1000 })], wallets: [{ id: 'w', currency: 'EUR' }], walletBalances: [{ wallet_id: 'w', effective_balance: 3000 }] };
  const report = buildAccountingReport(data, { ...options, end: '2026-12-31' });
  expect(report).toMatchObject({ savingRate: 50, autonomyMonths: 3.06, debtRatio: 0, totalAssets: 3000, totalFunding: 3000 });
  expect(buildAccountingReport({}, { ...options, settings: {} })).toMatchObject({ netWorth: 0, totalAssets: 0, totalFunding: 0, savingRate: null, debtRatio: null, autonomyMonths: null });
});

it('does not mistake missing transaction amounts for signed zero', () => {
  const report = buildAccountingReport({ transactions: [tx('missing', { amount: null }), tx('blank', { amount: '' }), tx('zero', { amount: 0 })] }, options);
  expect(report.entries.map(e => e.sourceId)).toEqual(['zero']);
  expect(report.excluded.map(e => e.reason)).toEqual(['Montant invalide', 'Montant invalide']);
});

it('attaches results to budget dates even when cash dates lie outside the selected period', () => {
  const report=buildAccountingReport({transactions:[tx('rent',{amount:310,cashDate:'2025-12-15',budget_date_start:'2026-01-01',budget_date_end:'2026-01-31'})]}, {...options,start:'2026-01-11',end:'2026-01-20'});
  expect(report.expenses).toBe(100);
  expect(report.entries[0]).toMatchObject({amount:100,sourceAmount:310,cashDate:'2025-12-15',budgetStart:'2026-01-01',budgetEnd:'2026-01-31'});
});
it('creates prepaid charges and accrued liabilities from budget recognition without counting them twice', () => {
  const data={transactions:[tx('prepaid',{amount:590,date_start:'2026-01-01',budget_date_start:'2026-01-01',budget_date_end:'2026-02-28'}),tx('unpaid',{amount:100,pay_now:false})],wallets:[{id:'w',currency:'EUR'}],walletBalances:[{wallet_id:'w',effective_balance:410}]};
  const settings={equityMode:'declared',balances:{EUR:{debt:0,receivable:0,equity:590,evidence:'Situation vérifiée',asOf:options.today}}};
  const report=buildAccountingReport(data,{...options,settings});
  expect(report).toMatchObject({expenses:410,accrualAssets:280,accrualLiabilities:100,totalAssets:690,totalFunding:690,balanceGap:0,balanceStatus:'balanced'});
  expect(report.accrualRows.map(r=>r.account).sort()).toEqual(['401000','486000']);
  const wrong=buildAccountingReport(data,{...options,settings:{equityMode:'declared',balances:{EUR:{...settings.balances.EUR,equity:500}}}});
  expect(wrong).toMatchObject({balanceGap:90,balanceStatus:'unbalanced'});
});
it('accrues unpaid income and defers prepaid income on budget dates', () => {
  const data={transactions:[tx('unpaidIncome',{type:'income',category:'Salaire',amount:200,pay_now:false}),tx('advance',{type:'income',category:'Salaire',amount:590,budget_date_start:'2026-01-01',budget_date_end:'2026-02-28'})]};
  const report=buildAccountingReport(data,options);
  expect(report).toMatchObject({income:510,accrualAssets:200,accrualLiabilities:280});
  expect(report.accrualRows.map(r=>r.account).sort()).toEqual(['411000','487000']);
});
it('records a categorized refund as negative expense and preserves cash direction', () => {
  const data={transactions:[tx('pharmacy',{amount:10,category:'Santé',subcategory:'Pharmacie'}),tx('refund',{type:'income',amount:10,category:'Remboursement',subcategory:'Pharmacie'})]};
  const report=buildAccountingReport(data,options);
  expect(report).toMatchObject({income:0,expenses:0,result:0});
  expect(report.entries.every(e=>e.account==='606330')).toBe(true);
});
it('uses budget start of an asset for its depreciation period', () => {
  const report=buildAccountingReport({...base(),assets:[{...asset,budget_start_date:'2026-02-01'}]},options);
  expect(report).toMatchObject({depreciation:0,netAssets:1200});
});

it('adds current Trip claims and debts separately, including FX, without internal expenses',()=>{
 const data={transactions:[tx('internal',{amount:900,is_internal:true})],tripBalances:[{trip_id:'one',trip_name:'A',currency:'EUR',net:100},{trip_id:'two',trip_name:'B',currency:'EUR',net:-40},{trip_id:'three',currency:'AUD',net:20}],fx:{series:{'AUD:EUR':[{date:options.today,rate:0.5}]}}};
 const r=buildAccountingReport(data,{...options,settings:{}});
 expect(r).toMatchObject({tripDebt:40,tripReceivable:110,netWorth:70,confirmedEquity:70,totalAssets:110,totalFunding:110,result:0,balanceGap:0});
 expect(r.tripRows).toHaveLength(3);
 expect(buildAccountingReport({...data,tripBalances:null},{...options,settings:{}})).toMatchObject({netWorth:null,tripDebt:null,tripReceivable:null,balanceStatus:'incomplete'});
 expect(buildAccountingReport({...data,fx:{}},{...options,settings:{}}).netWorth).toBeNull();
});
it('keeps manual balance classification out of P&L without inventing an asset',()=>{
 const t=tx('asset'); const r=buildAccountingReport({transactions:[t]}, {...options,settings:{mapping:{[categoryKey(t)]:'218310'}}});
 expect(r.expenses).toBe(0);expect(r.netAssets).toBe(0);expect(r.warnings.join(' ')).toContain('affectées au bilan');
});

it('adds the dated portfolio to assets, not cash or profit, and excludes a matching Wallet transfer', () => {
  const source = tx('wallet-deposit', { amount: 50, wallet_id: 'cash', out_of_budget: true });
  const envelope = { id:'rest', label:'Rest fictif', type:'retirement', currency:'EUR',
    opening:{date:'2026-01-01',cents:200000}, movements:[
      {kind:'wallet-in',date:'2026-01-05',cents:5000,txId:source.id},
      {kind:'employer',date:'2026-01-06',cents:10000},
      {kind:'snapshot',date:'2026-02-01',cents:999999},
    ] };
  const data = { transactions:[source], financialPortfolio:[envelope], wallets:[{id:'cash',currency:'EUR'}],
    walletBalances:[{wallet_id:'cash',effective_balance:950}] };
  const report = buildAccountingReport(data,options);
  expect(report).toMatchObject({cash:950,investments:2150,netWorth:3100,result:0});
  expect(report.investmentRows).toMatchObject([{id:'investment:rest',account:'271000',originalCurrency:'EUR',amount:2150}]);
  expect(report.excluded[0].reason).toContain('Transfert Wallet / placement');
  const stale = buildAccountingReport({...data,transactions:[{...source,amount:51}]}, options);
  expect(stale.expenses).toBe(51);
  expect(stale.warnings.join(' ')).toContain('ne correspondent plus');
  expect(buildAccountingReport({...data,financialPortfolio:null},options)).toMatchObject({investments:null,netWorth:null});
});

it('counts a linked financial placement once, preserves unrelated identical names and leaves liquidity unchanged', () => {
  const userId='owner';
  const fixture=(id,value) => ({id,user_id:userId,travel_id:'trip',name:'Rest',currency:'AUD',asset_type:'equipment',
    status:'active',include_in_budget:false,purchase_date:'2026-01-01',purchase_value:value,residual_value:value,depreciation_months:12});
  const data={userId,assets:[fixture('legacy',2400),fixture('homonym',110)],owners:[{asset_id:'legacy',is_me:true,ownership_percent:35}],
    financialPortfolio:[{id:'new',type:'retirement',label:'Rest',currency:'AUD',opening:{date:'2026-06-01',cents:240000},movements:[],legacyAssetId:'legacy'}],
    wallets:[{id:'wallet',travel_id:'trip',currency:'AUD',balance:900}],transactions:[],fx:{}};
  const options={start:'2026-06-01',end:'2026-06-30',today:'2026-06-30',currency:'AUD',travelId:'trip'};
  const report=buildAccountingReport(data,options);
  expect(report.assetRows.map(x=>x.sourceId)).toEqual(['homonym']);
  expect(report.netAssets).toBe(2510);
  expect(report.cash).toBe(buildAccountingReport({...data,financialPortfolio:[]},options).cash);
  expect(data.assets).toHaveLength(2);
});

it('nets Trip currencies like the Trip screen; shows one line, hides settled Trips, preserves native detail', () => {
 const data = {
   tripCurrency:'EUR',
   tripRate:(from,to)=>({'AUD:EUR':0.55,'NZD:EUR':1/2.0015}[`${from}:${to}`] ?? null),
   tripBalances:[
     {trip_id:'nz',trip_name:'Régularisé',currency:'EUR',net:20.03},
     {trip_id:'nz',trip_name:'Régularisé',currency:'NZD',net:-40.09},
     {trip_id:'au',trip_name:'Partagé',currency:'AUD',net:1200},
     {trip_id:'au',trip_name:'Partagé',currency:'EUR',net:-60},
     {trip_id:'zero',currency:'EUR',net:0},
   ],
   fx:{series:{'EUR:AUD':[{date:options.today,rate:1.8}]}},
 };
 const r = buildAccountingReport(data,options);
 expect(r.tripRows).toHaveLength(1);
 expect(r.tripRows[0]).toMatchObject({sourceId:'au',amount:600,side:'asset',tripParts:[{currency:'AUD',net:1200},{currency:'EUR',net:-60}]});
 expect(r).toMatchObject({tripReceivable:600,tripDebt:0});
 expect(buildAccountingReport(data,{...options,currency:'AUD'}).tripRows.map(row=>row.amount)).toEqual([1080]);
 expect(buildAccountingReport(data,{...options,mode:'native'}).tripRows.map(row=>row.amount)).toEqual([20.03,60]);
 const unknown = buildAccountingReport({...data,tripRate:()=>null},options);
 expect(unknown).toMatchObject({tripDebt:null,tripReceivable:null,netWorth:null});
 expect(unknown.tripRows.every(row=>row.amount===null)).toBe(true);
});

it('keeps historical amortization across travel, dates and native currency without contaminating the report', () => {
  const car = { ...asset, id:'toy', travel_id:'au', name:'Toyota de test', currency:'AUD',
    status:'archived', purchase_value:3250, residual_value:3000, purchase_date:'2026-05-14', depreciation_months:6 };
  const owners = [
    { id:'owner', asset_id:'toy', user_id:'u', ownership_percent:0 },
    { id:'peer', asset_id:'toy', ownership_percent:100 },
  ];
  const sale = { id:'sale', asset_id:'toy', from_owner_id:'owner', to_owner_id:'peer', event_type:'sell_share',
    event_date:'2026-11-22', percent:50, amount:1500, currency:'AUD' };
  const data = { assets:[car], owners, userId:'u', ownershipEvents:[sale] };
  const november = { ...options, start:'2026-11-01', end:'2026-11-30', today:'2026-12-04',
    travelId:'nz', mode:'native' };
  const report = buildAccountingReport(data, november);
  expect(report).toMatchObject({ entries:[], assetRows:[], depreciation:0 });
  expect(report.disposedDepreciation).toMatchObject([{ id:'toy', otherTravel:true, currency:'AUD', cumulative:125 }]);
  expect(report.disposedDepreciation[0].installments).toHaveLength(6);
  const historical = buildAccountingReport(data, { ...november, start:'2026-05-14', travelId:'au', currency:'AUD' });
  expect(historical).toMatchObject({ assetRows:[], depreciation:125, income:0, cashExpenses:0 });
  expect(historical.entries.every(entry => entry.sourceType === 'asset' && entry.date < sale.event_date)).toBe(true);
  const unknown = buildAccountingReport({ ...data, ownershipEvents:[] }, { ...november, travelId:'au', currency:'AUD' });
  expect(unknown).toMatchObject({ disposedDepreciation:[], depreciation:0 });
  expect(unknown.warnings.join(' ')).toContain('historique de sortie reste à rapprocher');
});
