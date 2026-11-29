import { describe, expect, it } from 'vitest';
import { estimateWithdrawal, summarizeEnvelope, updateWithdrawal } from '../../../src/features/portfolio/portfolioRules.js';
import { validatePortfolio } from '../../../src/features/portfolio/portfolioData.js';

const opening = { id:'retirement', label:'Rest fictif', currency:'AUD', type:'retirement',
  opening:{ date:'2026-01-01', cents:245000 }, movements:[] };
const change = (patch = {}) => updateWithdrawal([opening],opening.id,{taxRate:'65',eligibleFrom:'2027-05-09',...patch})[0];
describe('investment withdrawal estimate', () => {
  it('keeps gross at 100% and does not turn eligibility into a movement', () => {
    const entry = change();
    expect(validatePortfolio([opening,entry])).toEqual([opening,entry]);
    expect(entry.withdrawal.eligibleFrom).toBe('2027-05-09');
    for (const day of ['2027-05-08','2027-05-09','2027-05-10']) {
      expect(summarizeEnvelope(entry,day).current).toBe(245000);
      expect(summarizeEnvelope(entry,day).movements).toEqual([]);
    }
    expect(estimateWithdrawal(245000,entry.withdrawal)).toEqual({tax:159250,net:85750});
  });
  it('applies the rate only to the taxable share and reconciles cents', () => {
    expect(estimateWithdrawal(245000,change({taxableShare:'80'}).withdrawal)).toEqual({tax:127400,net:117600});
    expect(estimateWithdrawal(1,change().withdrawal)).toEqual({tax:1,net:0});
  });
  it('separates not provided from zero and rejects invalid estimates', () => {
    expect(estimateWithdrawal(245000,change({taxRate:''}).withdrawal)).toBeNull();
    expect(estimateWithdrawal(245000,change({taxRate:'0'}).withdrawal)).toEqual({tax:0,net:245000});
    expect(() => change({taxRate:'101'})).toThrow('withdrawal');
    expect(() => change({taxableShare:'-5'})).toThrow('withdrawal');
    expect(() => change({eligibleFrom:'2027-02-29'})).toThrow('withdrawal');
  });
});
