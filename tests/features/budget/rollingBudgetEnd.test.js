import {describe,it,expect} from 'vitest';
import {rollingBudgetEnd} from '../../../public/guided-setup/budget-draft.js';
describe('Rolling budget horizon',()=>{
  it('moves one day forward with the local calendar',()=>{
    expect(rollingBudgetEnd(new Date(2026,11,14,23,49))).toBe('2027-12-14');
    expect(rollingBudgetEnd(new Date(2026,11,15,0,1))).toBe('2027-12-15');
  });
  it('clamps a leap day without overflowing to March',()=>{
    expect(rollingBudgetEnd(new Date(2028,1,29,12))).toBe('2029-02-28');
  });
});
