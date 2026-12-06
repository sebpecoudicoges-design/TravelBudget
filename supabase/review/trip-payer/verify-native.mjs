// Requires PostgreSQL executables and the node-postgres "pg" package.
// Boots a fresh database on loopback and removes it on exit.
import { createRequire } from 'node:module';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { join } from 'node:path';
import { tmpdir, userInfo } from 'node:os';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { Client } = require(process.env.PG_MODULE || 'pg');
const bin = process.env.PG_BIN || '';
const folder = await mkdtemp(join(tmpdir(), 'payer-review-'));
const portServer = createServer().listen(0, '127.0.0.1');
await once(portServer, 'listening');
const port = portServer.address().port;
await new Promise((resolve) => portServer.close(resolve));
const conn = { host:'127.0.0.1', port, user:userInfo().username, database:'postgres' };
let postgres;
const clients = [];
try {
  execFileSync(join(bin, 'initdb'), ['-D',folder,'-A','trust','--no-locale'], {stdio:'ignore'});
  postgres = spawn(join(bin,'postgres'), ['-D',folder,'-k','','-h','127.0.0.1','-p',String(port)], {stdio:'ignore'});
  async function connect() {
    for (let i=0; i<40; i++) {
      const client = new Client(conn);
      try { await client.connect(); clients.push(client); return client; }
      catch (error) { await client.end().catch(()=>{}); if (i===39) throw error; }
      await new Promise(r=>setTimeout(r,100));
    }
  }
  const first = await connect(), second = await connect(), observe = await connect();
  for (const file of ['fixture.sql','decision.candidate.sql','verify.sql']) {
    const input = await readFile(new URL(file,import.meta.url), 'utf8');
    await first.query(input.split('\n').filter(line=>!line.startsWith('\\')).join('\n'));
    console.log(file+': PASS');
  }
  const e='30000000-0000-0000-0000-000000000001';
  const a='00000000-0000-0000-0000-000000000001';
  const b='00000000-0000-0000-0000-000000000002';
  const trip='10000000-0000-0000-0000-000000000001';
  const payer='20000000-0000-0000-0000-000000000002';
  const r1='40000000-0000-0000-0000-000000000001';
  const r2='40000000-0000-0000-0000-000000000002';
  await first.query("select set_config('fixture.user',$1,false)",[a]);
  await first.query('insert into trip_expenses(id,trip_id,user_id,paid_by_member_id,amount) values($1,$2,$3,$4,60)',[e,trip,a,payer]);
  await first.query('select trip_payer_review_private.register_pending($1)',[e]);
  for (const c of [first,second]) await c.query("select set_config('fixture.user',$1,false)",[b]);
  await first.query('begin');
  const q='select trip_payer_review_private.decide($1,$2,$3) as state';
  assert.equal((await first.query(q,[e,r1,true])).rows[0].state,'confirmed');
  const waiting=second.query(q,[e,r2,false]).then(()=>null,error=>error);
  let blocked=false;
  for(let i=0;i<40;i++){
    const result=await observe.query('select cardinality(pg_blocking_pids($1))>0 as blocked',[second.processID]);
    if(result.rows[0].blocked){blocked=true;break;}
    await new Promise(r=>setTimeout(r,25));
  }
  await first.query('commit');
  const refusal=await waiting;
  assert.equal(blocked,true);
  assert.equal(refusal?.code,'23514');
  assert.equal((await second.query(q,[e,r1,true])).rows[0].state,'confirmed');
  console.log('Two PostgreSQL sessions: serialization and stable replay PASS');
} finally {
  await Promise.all(clients.map(c=>c.end()));
  if(postgres && postgres.exitCode===null){postgres.kill(); await once(postgres,'exit');}
  await rm(folder,{recursive:true,force:true});
}
