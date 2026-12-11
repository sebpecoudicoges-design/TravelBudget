import { describe, it, expect } from 'vitest';
import { validatePortfolio } from '../../../src/features/portfolio/portfolioData.js';
import { addMovement, canManageMovement, editMovement, removeMovement, portfolioNetValues } from '../../../src/features/portfolio/portfolioRules.js';
import { outstandingLiquidation } from '../../../src/features/portfolio/portfolioLiquidation.js';
import { buildAccountingReport } from '../../../src/features/accounting/accountingRules.js';
const today='2026-06-30';
const e = {id:'demo',type:'insurance',label:'Contrat exemple',currency:'EUR',
  opening:{date:'2020-12-31',cents:5110}, movements:[{id:'m',date:'2025-01-31',kind:'snapshot',cents:86089}],
  liquidation:{subscribed:'2020-10-24',firstDebit:'2020-11-06',date:'2025-01-31',claimCents:86089,debtor:'Assureur exemple',
    label:'Créance exemple',due:null,filed:'2025-08-25',acknowledged:'2025-08-26',contributions:[
      {month:'2020-11',cents:5000,estimated:true},{month:'2020-12',cents:5000,estimated:true}]}};
const tx = {id:'t',wallet_id:'w',date_start:'2026-06-15',date_end:'2026-06-15',type:'income',amount:860.89,
  currency:'EUR',pay_now:true,out_of_budget:true,is_internal:false,affects_budget:false};
const add = (row) => addMovement([e],e.id,{kind:'wallet-out',date:'2026-06-15'},row,'m2');
const report = (financialPortfolio, transactions, balance) => buildAccountingReport({financialPortfolio,transactions,
  wallets:[{id:'w',currency:'EUR'}],walletBalances:[{wallet_id:'w',effective_balance:balance}],tripBalances:[]},
  {start:'2026-06-01',end:today,today,currency:'EUR'});

describe('historical liquidation, no fictitious financial flows', () => {
  it('counts the claim once, outside cash and results, without extrapolating estimated contributions', () => {
    expect(validatePortfolio([e])).toEqual([e]);
    expect(portfolioNetValues([e],'2024-12-31')).toEqual([{currency:'EUR',amount:51.1}]);
    expect(portfolioNetValues([e],today)).toEqual([{currency:'EUR',amount:860.89}]);
    expect(report([e],[],100)).toMatchObject({availableCash:100, income:0, expenses:0, receivable:860.89,
      investments:0, netWorth:960.89, knownAssets:960.89, investmentRows:[],
      accrualRows:[{label:'Créance exemple',side:'asset',account:'467100',amount:860.89}]});
  });
  it('links a real full or partial payment without treating it as new income', () => {
    const next=add(tx);
    expect(validatePortfolio(next)).toEqual(next);
    expect(outstandingLiquidation(next[0],today)).toBe(0);
    expect(report(next,[tx],960.89)).toMatchObject({availableCash:960.89,income:0,receivable:0,
      netWorth:960.89,excluded:[{reason:'Encaissement d’une créance de liquidation, hors résultat'}]});
    const partial = {...tx,amount:500};
    expect(report(add(partial),[partial],600)).toMatchObject({availableCash:600,income:0,receivable:360.89,netWorth:960.89});
  });
  it('rejects overpayment, unpaid entries, in-budget entries and duplicate or invalid historic data', () => {
    expect(()=>add({...tx,amount:861})).toThrow();
    expect(()=>add({...tx,pay_now:false})).toThrow();
    expect(()=>add({...tx,out_of_budget:false})).toThrow();
    expect(()=>validatePortfolio([{...e,liquidation:{...e.liquidation,contributions:[e.liquidation.contributions[0],e.liquidation.contributions[0]]}}])).toThrow();
  });
});

it('protects the liquidation statement; unlinking a real payment restores the claim but leaves cash untouched', () => {
 expect(canManageMovement(e,e.movements[0])).toBe(false);
 expect(() => removeMovement([e],e.id,'m')).toThrow('movement');
 expect(() => editMovement([e],e.id,'m',{kind:'snapshot',date:e.liquidation.date,amount:1})).toThrow('movement');
 const received=Object.freeze({...tx});
 const paid=add(received);
 expect(canManageMovement(paid[0],paid[0].movements[1])).toBe(true);
 const replaced=editMovement(paid,e.id,'m2',{kind:'wallet-out',date:'2026-06-15'},{...tx,id:'replacement',amount:500});
 expect(validatePortfolio(replaced)).toEqual(replaced);
 expect(outstandingLiquidation(replaced[0],today)).toBe(36089);
 const unlinked=removeMovement(paid,e.id,'m2');
 expect(validatePortfolio(unlinked)).toEqual([e]);
 expect(outstandingLiquidation(unlinked[0],today)).toBe(86089);
 expect(received).toEqual(tx);
 expect(report(unlinked,[received],960.89).availableCash).toBe(960.89);
});
