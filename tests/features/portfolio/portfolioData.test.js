import { expect, it } from 'vitest';
import { readPortfolio, savePortfolio } from '../../../src/features/portfolio/portfolioData.js';
it('loads only the requested account, distinguishes an empty state from a failed read and uses revision on write', async () => {
 let row = null, broken = false;
 const calls = [];
 const client = {from(table) {
  let write = null, filters = [];
  const q = { select: () => q, eq(k,v) { filters.push([k,v]); return q; },
   insert(v) { write=v; return q; }, update(v) { write=v; return q; },
   async maybeSingle() {
    calls.push([table,filters]);
    if (broken) return { error:true };
    if (write && !filters.length && row) return { error:{code:'23505'} };
    if (filters.some(([key,value]) => row?.[key] !== value)) return {data:null};
    if (write) row={...row,...write};
    return {data:row};
   },
  };
  return q;
 }};
 const before = await readPortfolio(client,'u');
 expect(before).toEqual({revision:0,entries:[]});
 const saved = await savePortfolio(client,'u',before,[]);
 await expect(savePortfolio(client,'u',before,[])).rejects.toThrow('conflict');
 await expect(savePortfolio(client,'u',saved,[])).resolves.toMatchObject({revision:2});
 await expect(savePortfolio(client,'u',saved,[])).rejects.toThrow('conflict');
 expect(calls[0]).toEqual(['financial_portfolios',[['user_id','u']]]);
 expect(calls[3][1]).toEqual([['user_id','u'],['revision',1]]);
 broken=true;
 await expect(readPortfolio(client,'u')).rejects.toThrow('read');
});
