import { expect, it } from 'vitest';
import { newEnvelope, addMovement, summarizeEnvelope } from '../../../src/features/portfolio/portfolioRules.js';
const e = () => newEnvelope({ label:'Rest fictif', type:'retirement', currency:'AUD', amount:'2000', date:'2026-01-01' },'rest');
const add = (entries, kind, amount, date='2026-01-02', tx) => addMovement(entries,'rest',{kind,amount,date},tx,kind);
it('separates contributions and charges from an unexplained statement change', () => {
 let entries = [e()];
 entries = add(entries,'employer',300);
 entries = add(entries,'external',100);
 entries = add(entries,'fees',15,'2026-01-03');
 expect(summarizeEnvelope(entries[0]).current).toBe(238500);
 entries = add(entries,'snapshot',2450,'2026-01-04');
 expect(summarizeEnvelope(entries[0])).toMatchObject({ current:245000, difference:6500 });
 entries = add(entries,'returns',65,'2026-01-04');
 expect(summarizeEnvelope(entries[0])).toMatchObject({ current:245000, difference:0 });
});
it('links a settled, same-currency out-of-budget Wallet movement exactly once without modifying it', () => {
 const tx = { id:'test', currency:'AUD', type:'expense', out_of_budget:true, wallet_id:'w', pay_now:true, date_start:'2026-01-02', amount:100 };
 const entries = add([e()], 'wallet-in', '', '2026-01-02', tx);
 expect(summarizeEnvelope(entries[0]).current).toBe(210000);
 expect(entries[0].movements[0]).toMatchObject({txId:'test',cents:10000});
 expect(tx.amount).toBe(100);
 expect(() => add(entries,'wallet-in','', '2026-01-02', tx)).toThrow('wallet');
 expect(() => add([e()],'wallet-in','', '2026-01-02', {...tx,out_of_budget:false})).toThrow('wallet');
 expect(() => add([e()],'wallet-in','', '2026-01-02', {...tx,currency:'EUR'})).toThrow('wallet');
});
it('allows a market loss, and refuses incomplete data or negative position', () => {
 expect(summarizeEnvelope(add([e()],'returns',-20)[0]).current).toBe(198000);
 expect(() => add([e()],'snapshot','')).toThrow('amount');
 expect(() => add([e()],'fees',3000)).toThrow('negative');
 expect(() => add([e()],'snapshot',10,'2026-02-30')).toThrow('movement');
});

it('reclassifies only the chosen, owned non-budget asset in matching currency', async () => {
  const { linkLegacySource, isReclassifiedAsset } = await import('../../../src/features/portfolio/portfolioRules.js');
  const source = {id:'old-rest',user_id:'owner',status:'active',asset_type:'equipment',currency:'AUD',include_in_budget:false,name:'Rest'};
  const placement = {id:'envelope',currency:'AUD',opening:{date:'2026-06-01',cents:240000},movements:[]};
  const linked = linkLegacySource(placement,source,[],'owner');
  expect(source).not.toHaveProperty('legacyAssetId');
  expect(isReclassifiedAsset(source,[linked],'owner','2026-06-02')).toBe(true);
  expect(isReclassifiedAsset(source,[linked],'owner','2026-05-31')).toBe(false);
  expect(isReclassifiedAsset({...source,id:'homonym'},[linked],'owner','2026-06-02')).toBe(false);
  expect(isReclassifiedAsset(source,[linked],'other','2026-06-02')).toBe(false);
  expect(()=>linkLegacySource(placement,source,[linked],'owner')).toThrow('legacy');
  expect(()=>linkLegacySource(placement,{...source,include_in_budget:true},[],'owner')).toThrow('legacy');
  expect(()=>linkLegacySource(placement,{...source,currency:'NZD'},[],'owner')).toThrow('legacy');
});
