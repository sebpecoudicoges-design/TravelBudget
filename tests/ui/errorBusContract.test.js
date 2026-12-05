import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('../../public/legacy/js/98_error_bus.js', import.meta.url), 'utf8');

describe('error bus sync contract', () => {
  it('retries persisted logs idempotently after a network interruption', () => {
    expect(source).toContain('.upsert(payload, { onConflict: "id", ignoreDuplicates: true })');
    expect(source).not.toContain('.from("app_error_logs").insert(payload)');
  });

  it('backs off after an authorization refusal instead of hammering the API', () => {
    expect(source).toContain('if (Date.now() < _syncBlockedUntil)');
    expect(source).toContain('_syncBlockedUntil = Date.now() + (5 * 60 * 1000)');
    expect(source).toContain('code === "42501"');
  });

  it('never uploads persisted logs that belong to another account', () => {
    expect(source).toContain('const storedRows = _readStored();');
    expect(source).toContain('String(row.user_id) === String(currentUserId)');
    expect(source).toContain('if (rows.length !== storedRows.length) _writeStored(rows);');
    expect(source).toContain('_payload(row, currentUserId)');
  });
});

import { runInNewContext } from 'node:vm';

const week = 7 * 24 * 60 * 60 * 1000;
const storageKey = 'travelbudget_error_logs_v2';
function loadBus(rows, upsert = async () => ({error:null})) {
  let now = Date.parse('2026-12-05T07:00:00Z');
  class TestDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const entries = new Map([[storageKey, JSON.stringify(rows)]]);
  const events = new Map();
  const window = {
    addEventListener: (type, fn) => events.set(type, fn), dispatchEvent() {},
    sbUser: {id:'owned'}, sb:{from:()=>({upsert})}, TB_CONST:{TABLES:{app_error_logs:'app_error_logs'}},
  };
  runInNewContext(source,{
    Date:TestDate, window, navigator:{onLine:true}, location:{href:'https://example.test/'},
    document:{body:{dataset:{}}, documentElement:{classList:{contains:()=>false}},addEventListener() {}},
    localStorage:{getItem:k=>entries.get(k),setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k)},
    console:{error() {}}, clearTimeout() {}, setInterval() {}, setTimeout() {},
  });
  return {window,entries,events,advance:ms=>{now+=ms}};
}
function entry(id, age, extra={}) {
  return {id,created_at:new Date(Date.parse('2026-12-05T07:00:00Z')-age).toISOString(),user_id:'owned',...extra};
}

describe('seven-day local diagnostic retention',()=>{
  it('purges expired and invalid rows on startup, and purges persisted and memory rows after a week',()=>{
    const f=loadBus([entry('expired',week),{id:'bad',created_at:'incorrect'},entry('fresh',week-1000)]);
    const bus=f.window.__errorBus;
    expect(JSON.parse(f.entries.get(storageKey)).map(x=>x.id)).toEqual(['fresh']);
    bus.push({message:'new'});
    expect(bus.get().map(x=>x.id)).toHaveLength(2);
    f.advance(week);
    f.events.get('pageshow')();
    expect(bus.get()).toHaveLength(0);
    expect(f.entries.has(storageKey)).toBe(false);
  });
  it('never syncs extra diagnostics automatically and separates accounts',async()=>{
    let sent;
    const f=loadBus([entry('foreign',1000,{user_id:'someone-else'}),entry('legacy',2000)],async rows=>{sent=rows;return {error:null};});
    const bus=f.window.__errorBus;
    bus.push({type:'supabase.fetch.error',message:'HTTP 403',localOnly:true,technical:{operation:'storage',method:'GET',status:403,duration:12}});
    expect(bus.get().map(x=>x.id)).not.toContain('foreign');
    expect(bus.pending().map(x=>x.id)).toEqual(['legacy']);
    expect((await bus.sync('diagnostic')).synced).toBe(1);
    expect(sent.map(x=>x.id)).toEqual(['legacy']);
  });
  it('does not resurrect a local log cleared while syncing',async()=>{
    let finish;
    const f=loadBus([entry('pending',1000)],()=>new Promise(resolve=>{finish=resolve}));
    const bus=f.window.__errorBus;
    const job=bus.sync('diagnostic');
    bus.clearLocal();
    finish({error:null});
    await job;
    expect(bus.get()).toHaveLength(0);
    expect(f.entries.has(storageKey)).toBe(false);
  });
});
