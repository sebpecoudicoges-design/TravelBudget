import { expect, it } from 'vitest';
import { buildPortfolioHistory, expandPortfolioEvents } from '../../../src/features/portfolio/portfolioHistory.js';

const base = { opening:{date:'2026-06-01',cents:200000}, movements:[
  {date:'2026-06-01',kind:'employer',cents:12500}, // already included in opening
  {date:'2026-06-02',kind:'employer',cents:30000},
  {date:'2026-06-02',kind:'wallet-in',cents:10000},
  {date:'2026-06-03',kind:'fees',cents:-1500},
  {date:'2026-06-04',kind:'snapshot',cents:245000},
  {date:'2026-06-05',kind:'personal',cents:10000},
] };

it('shows each dated contribution and the unexplained statement balance in the account currency', () => {
  const points = buildPortfolioHistory(base,'2026-06-04',(n,d) => Math.round(n*(d === '2026-06-04' ? 0.62 : 0.6)));
  expect(points.map(p=>[p.native,p.value,p.delta])).toEqual([
    [200000,120000,null],[240000,144000,24000],[238500,143100,-900],[245000,151900,8800],
  ]);
  expect(points[1].parts).toMatchObject([{kind:'employer',value:18000},{kind:'wallet-in',value:6000}]);
  expect(points[3].parts).toMatchObject([{kind:'unexplained',value:4030},{kind:'fx',value:4770}]);
});

it('preserves original amounts when rates are missing and never fills the gap with zero', () => {
  const [a,b,c]=buildPortfolioHistory(base,'2026-06-03',(n,d)=>d==='2026-06-02' ? null : n);
  expect(a.delta).toBeNull();expect(b).toMatchObject({value:null,delta:null,native:240000});
  expect(b.parts).toMatchObject([{value:null,original:30000},{value:null,original:10000}]);
  expect(c.delta).toBeNull();
});

it('draws the hypothetical net at each date, using dated rates and no synthetic cash event', () => {
  const retirement = {...base,withdrawal:{taxBps:6500,taxableShareBps:10000,eligibleFrom:'2027-05-09'}};
  const points = buildPortfolioHistory(retirement,'2026-06-04',(n,d)=>d === '2026-06-03' ? null : Math.round(n*(d === '2026-06-04' ? 0.62 : 0.6)));
  expect(points.map(p=>[p.value,p.netNative,p.net])).toEqual([
    [120000,70000,42000],[144000,84000,50400],[null,83475,null],[151900,85750,53165],
  ]);
  expect(points.flatMap(p=>p.parts).some(p=>p.kind === 'tax')).toBe(false);
  expect(buildPortfolioHistory(base,'2026-06-04',n=>n).every(p=>p.net === null)).toBe(true);
});

it('keeps one marker per stored event and does not invent intraday balances', () => {
  const points=buildPortfolioHistory(base,'2026-06-02',n=>n);
  const events=expandPortfolioEvents(points,base);
  expect(events.map(p=>[p.event.kind,p.event.cents,p.value])).toEqual([
    ['opening',200000,200000],['employer',12500,200000],
    ['employer',30000,240000],['wallet-in',10000,240000],
  ]);
  expect(events.map(p=>p.eventCount)).toEqual([2,2,2,2]);
});
