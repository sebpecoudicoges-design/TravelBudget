import { expect, it } from 'vitest';
import { newEnvelope, addMovement, editMovement, removeMovement, summarizeEnvelope } from '../../../src/features/portfolio/portfolioRules.js';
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

it('edits and deletes an existing statement without rewriting the personal contributions', () => {
 let entries = add([e()],'personal',120);
 entries = add(entries,'returns',-25,'2026-01-03');
 entries = add(entries,'snapshot',2120,'2026-01-05');
 const edited = editMovement(entries,'rest','snapshot',{kind:'snapshot',date:'2026-01-05',amount:2110});
 expect(summarizeEnvelope(edited[0]).current).toBe(211000);
 const next = removeMovement(edited,'rest','snapshot');
 expect(summarizeEnvelope(next[0]).current).toBe(209500);
 expect(next[0].movements).toEqual(entries[0].movements.slice(0,2));
 expect(summarizeEnvelope(entries[0]).current).toBe(212000);
 expect(() => removeMovement(edited,'rest','opening')).toThrow('movement');
 expect(() => editMovement(entries,'rest','snapshot',{kind:'snapshot',date:'2026-02-30',amount:10})).toThrow('movement');
});

it('keeps same-day statement order and blocks edits or deletions that would leave a negative balance', () => {
 let entries=addMovement([e()],'rest',{kind:'snapshot',date:'2026-01-05',amount:2120},null,'first');
 entries=addMovement(entries,'rest',{kind:'snapshot',date:'2026-01-05',amount:2200},null,'second');
 const next=editMovement(entries,'rest','first',{kind:'snapshot',date:'2026-01-05',amount:2110});
 expect(summarizeEnvelope(next[0]).current).toBe(220000);
 const funded=add(add([e()],'personal',200),'fees',2100,'2026-01-03');
 expect(() => removeMovement(funded,'rest','personal')).toThrow('negative');
 expect(() => editMovement(funded,'rest','personal',{kind:'personal',date:'2026-01-02',amount:1})).toThrow('negative');
});

it('can correct or unlink an existing Wallet entry without changing the underlying transactions', () => {
 const tx = Object.freeze({ id:'test', currency:'AUD', type:'expense', out_of_budget:true, wallet_id:'w', pay_now:true, date_start:'2026-01-02', amount:100 });
 const other = Object.freeze({...tx,id:'other',amount:40});
 const input={kind:'wallet-in',date:'2026-01-02'};
 const entries=addMovement([e()],'rest',input,tx,'original');
 const kept=editMovement(entries,'rest','original',input,tx);
 expect(kept).toEqual(entries);
 const edited=editMovement(entries,'rest','original',input,other);
 expect(edited[0].movements).toMatchObject([{id:'original',cents:4000,txId:'other'}]);
 const duplicate=addMovement(entries,'rest',input,other,'existing');
 expect(() => editMovement(duplicate,'rest','original',input,other)).toThrow('wallet');
 expect(removeMovement(edited,'rest','original')[0].movements).toEqual([]);
 expect([tx.amount,other.amount]).toEqual([100,40]);
});
