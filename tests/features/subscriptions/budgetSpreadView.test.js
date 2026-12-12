import { describe, expect, it } from 'vitest';
import { normalizeBudgetSpread, recurringBudgetWindow, renderBudgetSpreadFields, spreadHasBudgetCoverage } from '../../../src/features/subscriptions/budgetSpreadView.js';
import { buildDailyBudgetAllocations, transactionAffectsCash } from '../../../src/core/dailyBudgetRules.js';

describe('recurring budget allocation', () => {
  const windowFor = (date,mode,before,after) => recurringBudgetWindow(date,normalizeBudgetSpread(mode,before,after));
  it('splits leap months, civil weeks and inclusive relative intervals', () => {
    expect(windowFor('2028-02-05','month')).toEqual({start:'2028-02-01',end:'2028-02-29',days:29});
    expect(windowFor('2027-01-01','week')).toEqual({start:'2026-12-28',end:'2027-01-03',days:7});
    expect(windowFor('2026-12-05','around',2,3)).toEqual({start:'2026-12-03',end:'2026-12-08',days:6});
    expect(windowFor('2026-12-05','payment')).toEqual({start:'2026-12-05',end:'2026-12-05',days:1});
  });
  it('rejects invalid inputs and detects an uncovered day inside a window', () => {
    expect(windowFor('2027-02-29','month')).toBeNull();
    expect(()=>windowFor('2026-12-05','around',1.5,5)).toThrow();
    expect(()=>windowFor('2026-12-05','around',1,32)).toThrow();
    const range = windowFor('2026-12-05','around',2,3);
    const periods = [{travelId:'x',start:'2026-12-03',end:'2026-12-04'},{travelId:'x',start:'2026-12-06',end:'2026-12-08'}];
    expect(spreadHasBudgetCoverage(range,periods,'x')).toBe(false);
    expect(spreadHasBudgetCoverage(range,[...periods,{travelId:'x',start:'2026-12-05',end:'2026-12-05'}],'x')).toBe(true);
  });
  it('allocates the same expense over six days, while retaining one original cash transaction', () => {
    const range = windowFor('2026-12-05','around',2,3);
    const expense = {id:'rent',amount:600,currency:'EUR',type:'expense',payNow:true,dateStart:'2026-12-05',budgetDateStart:range.start,budgetDateEnd:range.end};
    const allocations=buildDailyBudgetAllocations(expense);
    expect(allocations.map(a=>[a.dateStr,a.amountBase])).toEqual(Array.from({length:6},(_,i)=>[`2026-12-0${i+3}`,100]));
    expect(transactionAffectsCash(expense)).toBe(true);
    expect(expense.dateStart).toBe('2026-12-05');
    expect(renderBudgetSpreadFields({mode:'payment',before:0,after:0},'es')).toContain('Reparto en el presupuesto');
  });
});
