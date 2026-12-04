import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import fs from 'node:fs';
import { createHmac, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
if (!process.argv[2]) throw new Error('Provide reviewed schema definitions as a local SQL file. Never use a hosted database URL.');
const native = process.argv[4] === '--native';
const driver = await import(process.argv[3] || '@electric-sql/pglite');
const dbName = process.env.TB_TRIP_TEST_DB || '';
const pgOptions = { host:'127.0.0.1', port:Number(process.env.TB_TRIP_TEST_PORT || 54487),
  user:process.env.TB_TRIP_TEST_USER || 'agent', database:dbName, ssl:false,
  connectionTimeoutMillis:3000, statement_timeout:8000, idle_in_transaction_session_timeout:10000 };
async function connectNative() {
  const client = new (driver.Client || driver.default.Client)(pgOptions);
  await client.connect();
  return client;
}
if (native && !/^tb_trip_test_[a-z0-9_]+$/.test(dbName)) throw new Error('Use a fresh disposable database named tb_trip_test_… on the local PostgreSQL instance.');
const client = native ? await connectNative() : new driver.PGlite();
const db = native ? { exec: sql => client.query(sql), query: (...args) => client.query(...args), close: () => client.end() } : client;
try {
await db.exec(`
do $$begin create role anon; exception when duplicate_object then null; end$$;
do $$begin create role authenticated; exception when duplicate_object then null; end$$;
create schema auth;
create table auth.users(id uuid primary key,email text,created_at timestamptz default now());
create table public.trip_groups(id uuid primary key, closed_at timestamptz, user_id uuid, name text);
create function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;
create table public.periods(id uuid primary key, user_id uuid, travel_id uuid, base_currency text, start_date date, end_date date);
create table public.wallets(id uuid primary key, user_id uuid, period_id uuid, travel_id uuid, currency text, archived boolean default false);
create table public.trip_members(id uuid primary key, trip_id uuid, auth_user_id uuid, name text, user_id uuid, email text);
create table public.trip_participants(trip_id uuid, auth_user_id uuid, role text);
create table public.transactions(id uuid primary key default gen_random_uuid(), user_id uuid, wallet_id uuid references wallets, period_id uuid, travel_id uuid,
 type text, label text, amount numeric, currency text, is_internal boolean default false, date_start date, date_end date, budget_date_start date, budget_date_end date,
 category text, subcategory text, pay_now boolean, out_of_budget boolean, night_covered boolean, affects_budget boolean, trip_expense_id uuid,
 trip_share_link_id uuid, fx_rate_snapshot numeric, fx_source_snapshot text, fx_snapshot_at timestamptz, fx_base_currency_snapshot text,
 fx_tx_currency_snapshot text, offline_dedupe_key text, internal_transfer_id uuid, created_at timestamptz default now(), unique(user_id, offline_dedupe_key));
create table public.trip_expenses(id uuid primary key, user_id uuid, trip_id uuid, date date, label text, amount numeric, currency text, paid_by_member_id uuid references trip_members, category text, subcategory text, budget_date_start date, budget_date_end date, created_at timestamptz, transaction_id uuid references transactions, kind text default 'expense');
create table public.trip_expense_shares(id uuid primary key, user_id uuid, expense_id uuid references trip_expenses, member_id uuid references trip_members, share_amount numeric, created_at timestamptz, trip_id uuid, unique(expense_id,member_id));
create table public.trip_expense_budget_links(id uuid primary key default gen_random_uuid(), user_id uuid, trip_id uuid, expense_id uuid references trip_expenses, member_id uuid references trip_members, transaction_id uuid references transactions, created_at timestamptz default now(), unique(expense_id,member_id));
create table public.inbox_items(id uuid primary key default gen_random_uuid(),user_id uuid,travel_id uuid,source text,source_from text,source_message_id text unique,status text,raw_text text,media_count int,media jsonb,target_type text,target_id uuid,snoozed_until timestamptz,deleted_at timestamptz,error_message text,processed_at timestamptz);
create table public.trip_settlement_events(id uuid primary key, trip_id uuid, currency text, amount numeric, from_member_id uuid, to_member_id uuid, created_by uuid, cancelled_at timestamptz, transaction_id uuid references transactions);
`);
await db.exec(fs.readFileSync(process.argv[2],'utf8'));
const id=n=>'62000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [uid,trip,me,friend,wallet,period,travel,event]=Array.from({length:8},(_,i)=>id(i+1));
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);
await db.query("insert into periods values($1,$2,$3,'NZD','2026-10-23','2026-10-25')",[period,uid,travel]);
await db.query("insert into wallets values($1,$2,$3,$4,'NZD',false)",[wallet,uid,period,travel]);
await db.query("insert into auth.users(id) values($1)",[uid]);
await db.query("insert into trip_groups (id,user_id) values($1,$2)",[trip,uid]);
await db.query("insert into trip_members(id,trip_id,auth_user_id,name,user_id) values($1,$3,$4,'A',$4),($2,$3,null,'B',$4)",[me,friend,trip,uid]);
await db.query("insert into trip_participants values($1,$2,'owner')",[trip,uid]);
const payload={date:'2026-10-24',label:'Repas fictif',amount:60,currency:'NZD',paid_by_member_id:friend,category:'Repas',
 expected_period_id:period,expected_travel_id:travel,shares:[{member_id:me,share_amount:30},{member_id:friend,share_amount:30}]};

await db.exec(fs.readFileSync(new URL('../docs/audit/f2-f7/atomic-third-party.candidate.sql', import.meta.url),'utf8'));
// Fixed permit identities only for the pre-existing synthetic regression matrix.
for (const n of [20,21,22,23,30,31,70,71,76,77,79,81,85,91,92]) {
  await db.query('insert into trip_offline_pilot_private.permits(request_id,user_id,device_id) values($1,$2,$3)',[id(n),uid,id(200+n)]);
}
const create=(key,x=payload,w=wallet,connection=db)=>connection.query(
  'select * from public.trip_create_third_party_budget_expense_v1($1,$2,$3,$4::jsonb)',[trip,key,w,JSON.stringify(x)]);
const counts=async()=> (await db.query(`select
 (select count(*) from trip_expenses)::int as expenses,
 (select count(*) from trip_expense_shares)::int as shares,
 (select count(*) from trip_expense_budget_links)::int as links,
 (select count(*) from trip_budget_create_receipts)::int as receipts,
 (select count(*) from transactions where pay_now)::int as paid,
 (select coalesce(sum(amount),0) from transactions where affects_budget)::int as budget`)).rows[0];
await db.exec('set role authenticated');
await assert.rejects(()=>db.query('select * from public.trip_budget_create_receipts'),/permission denied/);
const first=(await create(id(20))).rows[0];
const replay=(await create(id(20),{...payload,shares:[...payload.shares].reverse()})).rows[0];
assert.deepEqual(first,replay);
await assert.rejects(()=>create(id(20),{...payload,label:'Autre libellé'}),/different details/);
await assert.rejects(()=>create(id(21),payload,id(99)),/Active Wallet/);
await assert.rejects(()=>create(id(91),{...payload,expected_period_id:id(99)}),/Wallet of matching currency and scope/);
await assert.rejects(()=>create(id(92),{...payload,budget_date_end:'2026-10-26'}),/Budget dates and currency/);
await db.exec('reset role');
assert.deepEqual(await counts(),{expenses:1,shares:2,links:1,receipts:1,paid:0,budget:30});
await db.exec(`create function public.test_fail_link() returns trigger language plpgsql as $$
begin if exists (select 1 from public.trip_expenses e where e.id=new.expense_id and e.label='Test interruption') then
  raise exception 'Test interruption at Budget link'; end if; return new; end; $$;
create trigger test_fail_link before insert on public.trip_expense_budget_links for each row execute procedure public.test_fail_link();`);
await db.exec('set role authenticated');
await assert.rejects(()=>create(id(22),{...payload,label:'Test interruption'}),/Test interruption at Budget link/);
await db.exec('reset role');
assert.deepEqual(await counts(),{expenses:1,shares:2,links:1,receipts:1,paid:0,budget:30});
const settle=()=>db.query("select public.trip_apply_settlement_v2($1,$2,'NZD',30,$3,$4,$5,'NZD',30,'2026-10-24') as id",[event,trip,me,friend,wallet]);
assert.equal((await settle()).rows[0].id,event); assert.equal((await settle()).rows[0].id,event);
assert.deepEqual(await counts(),{expenses:1,shares:2,links:1,receipts:1,paid:1,budget:30});
const separate=(await create(id(23))).rows[0];
assert.notEqual(first.expense_id,separate.expense_id);
assert.deepEqual(await counts(),{expenses:2,shares:4,links:2,receipts:2,paid:1,budget:60});
console.log('PASS: exact replay, distinct matching expense, rollback after link failure, confirmed Budget share, and single Wallet debit.');
if (native) {
  for (const outcome of ['commit', 'rollback']) {
    const a = await connectNative();
    const b = await connectNative();
    let second;
    try {
      for (const session of [a,b]) {
        await session.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);
        await session.query('set role authenticated');
      }
      assert.notEqual(a.processID, b.processID);
      await a.query('begin');
      const key=id(outcome === 'commit' ? 30 : 31);
      const provisional=(await create(key,payload,wallet,a)).rows[0];
      second=create(key,payload,wallet,b);
      second.catch(()=>{});
      let waiting=false;
      for (let i=0; i<80 && !waiting; i++) {
        const { rows }=await db.query('select $1 = any(pg_blocking_pids($2)) as waiting',[a.processID,b.processID]);
        waiting=rows[0].waiting;
        if (!waiting) await sleep(25);
      }
      assert.ok(waiting, `Expected session ${b.processID} to block behind session ${a.processID}`);
      await a.query(outcome);
      const received=(await second).rows[0];
      if (outcome === 'commit') assert.deepEqual(received,provisional);
      else assert.notEqual(received.expense_id,provisional.expense_id);
      assert.deepEqual((await create(key)).rows[0],received);
    } finally {
      await a.end();
      await second?.catch(()=>{});
      await b.end();
    }
  }
  assert.deepEqual(await counts(),{expenses:4,shares:8,links:4,receipts:4,paid:1,budget:120});
  console.log('PASS: two real PostgreSQL sessions block on the same request; one entry after commit and after rollback.');
}
if (native && process.env.TB_TRIP_HTTP_PORT) {
  const actor2=id(60);
  await db.query("insert into auth.users(id) values($1)",[actor2]);
  await db.exec(`
    create role authenticator noinherit login;
    grant authenticated, anon to authenticator;
    alter table public.periods enable row level security;
    alter table public.wallets enable row level security;
    alter table public.transactions enable row level security;
    alter table public.trip_groups enable row level security;
    alter table public.trip_members enable row level security;
    alter table public.trip_participants enable row level security;
    alter table public.trip_expenses enable row level security;
    alter table public.trip_expense_shares enable row level security;
    alter table public.trip_expense_budget_links enable row level security;
    alter table public.trip_settlement_events enable row level security;
    grant select on public.transactions,public.trip_expenses,public.trip_expense_budget_links,public.trip_participants,public.trip_expense_shares to authenticated;
  `);
  await db.exec(fs.readFileSync(process.env.TB_TRIP_POLICY_SQL,'utf8'));
  const secret=randomBytes(48).toString('hex');
  const hp=process.env.TB_TRIP_HTTP_PORT;
  const base='http://127.0.0.1:'+hp;
  const proc=spawn(process.env.TB_POSTGREST,[],{env:{...process.env,PGRST_DB_URI:'postgresql://authenticator@127.0.0.1:'+pgOptions.port+'/'+dbName,PGRST_SERVER_HOST:'127.0.0.1',PGRST_SERVER_PORT:hp,PGRST_DB_SCHEMAS:'public',PGRST_DB_ANON_ROLE:'anon',PGRST_JWT_SECRET:secret},stdio:['ignore','pipe','pipe']});
  let log=''; proc.on('error',e=>log+=e.message); for(const pipe of [proc.stdout,proc.stderr])pipe.on('data',d=>log+=d);
  function token(sub) {
    const pack=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
    const body=pack({alg:'HS256',typ:'JWT'})+'.'+pack({role:'authenticated',sub,exp:Math.floor(Date.now()/1000)+120});
    return body+'.'+createHmac('sha256',secret).update(body).digest('base64url');
  }
  async function req(path,params,actor=uid) {
    const r=await fetch(base+path,{method:params?'POST':'GET',headers:{...(actor?{authorization:'Bearer '+token(actor)}:{}),...(params?{'content-type':'application/json'}:{})},...(params?{body:JSON.stringify(params)}:{})});
    return {status:r.status,body:await r.json()};
  }
  const createPath='/rpc/trip_create_third_party_budget_expense_v1';
  const settlementPath='/rpc/trip_apply_settlement_v2';
  const getArgs=(key,x=payload)=>({p_trip_id:trip,p_request_id:id(key),p_wallet_id:wallet,p_payload:x});
  try {
    let ok=false;for(let i=0;i<70;i++){try{if((await fetch(base)).ok){ok=true;break;}}catch{} if(proc.exitCode!==null)break;await sleep(100);}
    assert.ok(ok,log);
    const replies=await Promise.all(Array.from({length:6},(_,i)=>req(createPath,getArgs(70,i%2?{...payload,shares:[...payload.shares].reverse()}:payload))));
    for(const r of replies){assert.equal(r.status,200,JSON.stringify(r.body));assert.deepEqual(r.body,replies[0].body);}
    const row=replies[0].body[0];
    assert.ok(row.expense_id&&row.budget_transaction_id);
    const expected={expenses:5,shares:10,links:5,receipts:5,paid:1,budget:150};
    assert.deepEqual(await counts(),expected);
    const bad=await req(createPath,getArgs(71,{...payload,label:'Test interruption'}));
    assert.ok(bad.status>=400);assert.match(bad.body.message,/interruption at Budget link/);
    assert.deepEqual(await counts(),expected);
    console.log('PASS HTTP with reference SQL: six matching replays return one 30 NZD Budget entry; late failure rolls back.');
    const owner=await req('/transactions?id=eq.'+row.budget_transaction_id);
    assert.equal(owner.status,200,JSON.stringify(owner.body));assert.equal(owner.body.length,1);
    const outside=await req('/transactions?id=eq.'+row.budget_transaction_id,null,actor2);
    assert.equal(outside.status,200);assert.deepEqual(outside.body,[]);
    const shared=await req('/trip_expenses?id=eq.'+row.expense_id);
    assert.equal(shared.status,200,JSON.stringify(shared.body));assert.equal(shared.body.length,1);
    const privateRead=await req('/trip_budget_create_receipts');
    assert.ok(privateRead.status>=400);
    console.log('PASS read contract: reference RLS exposes the expense and budget row as expected, private receipt stays private.');
    const audWallet=id(73);
    await db.query("insert into wallets values($1,$2,$3,$4,'AUD',false)",[audWallet,uid,period,travel]);
    const fx={p_event_id:id(74),p_trip_id:trip,p_currency:'NZD',p_amount:30,p_from_member_id:me,p_to_member_id:friend,p_wallet_id:audWallet,p_wallet_currency:'AUD',p_wallet_amount:27,p_date:'2026-10-24',p_fx:{p_fx_rate_snapshot:0.9,p_fx_source_snapshot:'test-fixture',p_fx_snapshot_at:'2026-10-24T00:00:00Z',p_fx_base_currency_snapshot:'NZD',p_fx_tx_currency_snapshot:'AUD'}};
    const settlements=await Promise.all([req(settlementPath,fx),req(settlementPath,fx)]);
    for(const r of settlements){assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body,fx.p_event_id);}
    const movements=(await db.query('select amount::int,currency,pay_now,affects_budget,fx_rate_snapshot::float8 as fx from transactions where wallet_id=$1',[audWallet])).rows;
    assert.deepEqual(movements,[{amount:27,currency:'AUD',pay_now:true,affects_budget:false,fx:0.9}]);
    assert.deepEqual(await counts(),{...expected,paid:2});
    console.log('PASS existing FX settlement over HTTP: 30 NZD -> one 27 AUD wallet debit on replay; no second Budget charge.');
    const beforeCross=await counts();
    const cross={...payload,currency:'AUD',budget_fx:{from:'AUD',to:'NZD',rate:0.9,anchor_date:payload.date,source:'budget-segment-fixed'}};
    const mismatch=await req(createPath,getArgs(76,{...cross,budget_fx:{...cross.budget_fx,anchor_date:'2026-10-25'}}));
    assert.ok(mismatch.status>=400);assert.deepEqual(await counts(),beforeCross);
    const missing=await req(createPath,getArgs(76,{...payload,currency:'AUD'}));
    assert.ok(missing.status>=400);assert.deepEqual(await counts(),beforeCross);
    const crossResults=await Promise.all([req(createPath,getArgs(77,cross)),req(createPath,getArgs(77,cross))]);
    for(const r of crossResults){assert.equal(r.status,200,JSON.stringify(r.body));assert.deepEqual(r,crossResults[0]);}
    const crossReceipt=crossResults[0].body[0];
    const changed=await req(createPath,getArgs(77,{...cross,budget_fx:{...cross.budget_fx,rate:1.1}}));
    assert.ok(changed.status>=400);assert.match(changed.body.message,/different details/);
    assert.deepEqual((await db.query('select amount::int,currency from trip_expenses where id=$1',[crossReceipt.expense_id])).rows,[{amount:60,currency:'AUD'}]);
    assert.deepEqual((await db.query('select amount::int,currency,pay_now,affects_budget from transactions where id=$1',[crossReceipt.budget_transaction_id])).rows,[{amount:27,currency:'NZD',pay_now:false,affects_budget:true}]);
    assert.deepEqual((await db.query('select budget_conversion from trip_budget_create_receipts where expense_id=$1',[crossReceipt.expense_id])).rows,[{budget_conversion:cross.budget_fx}]);
    assert.deepEqual(await counts(),{...beforeCross,expenses:beforeCross.expenses+1,shares:beforeCross.shares+2,links:beforeCross.links+1,receipts:beforeCross.receipts+1,budget:beforeCross.budget+27});
    console.log('PASS atomic FX creation: 60 AUD Trip, one converted 27 NZD Budget share, zero cash; missing/date mismatch/rate change do not write.');
    const payerWallet=id(80);
    await db.query("update trip_members set auth_user_id=$1 where id=$2",[actor2,friend]);
    await db.query("insert into trip_participants values($1,$2,'member')",[trip,actor2]);
    await db.query("insert into wallets values($1,$2,$3,$4,'NZD',false)",[payerWallet,actor2,period,travel]);
    await db.query("update auth.users set email=case when id=$1 then 'a@example.test' else 'b@example.test' end",[uid]);
    const payPayload={...payload,label:'Dépense à approuver',expected_payer_account_id:actor2};
    const countsBefore=await counts();
    await db.exec(`
      create function public.test_fail_approval() returns trigger language plpgsql as $$
      begin if new.media->>'expense_label'='Test rollback approval' then raise exception 'Test approval interruption'; end if; return new; end; $$;
      create trigger test_fail_approval before insert on public.inbox_items for each row execute function public.test_fail_approval();
    `);
    const failure=await req(createPath,getArgs(79,{...payPayload,label:'Test rollback approval'}));
    assert.ok(failure.status>=400); assert.match(failure.body.message,/approval interruption/);
    assert.deepEqual(await counts(),countsBefore);
    assert.equal((await db.query('select count(*)::int as n from public.inbox_items')).rows[0].n,0);
    const approvedCreation=await Promise.all([req(createPath,getArgs(81,payPayload)),req(createPath,getArgs(81,payPayload))]);
    assert.equal(approvedCreation[0].status,200,JSON.stringify(approvedCreation[0].body));
    assert.deepEqual(approvedCreation[0],approvedCreation[1]);
    const r0=approvedCreation[0].body[0];
    const approval={body:r0.payer_approval_id};
    assert.ok(r0.expense_id&&r0.budget_transaction_id&&approval.body);
    const approvalArgs={p_expense_id:r0.expense_id};
    assert.equal((await db.query('select count(*)::int as n from public.inbox_items')).rows[0].n,1);
    const countsWithCreatorShare=await counts();
    assert.deepEqual(countsWithCreatorShare,{...countsBefore,expenses:countsBefore.expenses+1,shares:countsBefore.shares+2,links:countsBefore.links+1,receipts:countsBefore.receipts+1,budget:countsBefore.budget+30});
    const approvePath='/rpc/trip_accept_payer_approval';
    const approve={p_inbox_id:approval.body,p_wallet_id:payerWallet};
    const acceptances=await Promise.all([req(approvePath,approve,actor2),req(approvePath,approve,actor2)]);
    assert.equal(acceptances.filter(x=>x.status===200).length,1,JSON.stringify(acceptances));
    assert.match(acceptances.find(x=>x.status!==200).body.message,/Approval request not found/);
    const payerRows=(await db.query("select amount::int,pay_now,affects_budget from transactions where wallet_id=$1 order by pay_now desc",[payerWallet])).rows;
    assert.deepEqual(payerRows,[{amount:60,pay_now:true,affects_budget:false},{amount:30,pay_now:false,affects_budget:true}]);
    assert.deepEqual(await req('/rpc/trip_request_payer_approval',approvalArgs),{status:200,body:null});
    assert.deepEqual(await req(createPath,getArgs(81,payPayload)),approvedCreation[0]);
    assert.equal((await db.query('select count(*)::int as n from public.inbox_items')).rows[0].n,1);
    console.log('PASS atomic registered-payer create: approval failure rolls back, one approval item, replay after acceptance, paid 60 NZD once and payer Budget share 30 NZD once.');
    const registeredAudWallet=id(84);
    await db.query("insert into wallets values($1,$2,$3,$4,'AUD',false)",[registeredAudWallet,actor2,period,travel]);
    const both=await req(createPath,getArgs(85,{...cross,label:'Dépense multidevise à approuver',expected_payer_account_id:actor2}));
    assert.equal(both.status,200,JSON.stringify(both.body));
    const bothRow=both.body[0];
    assert.ok(bothRow.payer_approval_id);
    const bothAccept=await req(approvePath,{p_inbox_id:bothRow.payer_approval_id,p_wallet_id:registeredAudWallet},actor2);
    assert.equal(bothAccept.status,200,JSON.stringify(bothAccept.body));
    assert.deepEqual((await db.query("select amount::int,currency,pay_now,affects_budget from transactions where id=$1",[bothRow.budget_transaction_id])).rows,[{amount:27,currency:'NZD',pay_now:false,affects_budget:true}]);
    assert.deepEqual((await db.query("select amount::int,currency,pay_now,affects_budget from transactions where wallet_id=$1 order by pay_now desc",[registeredAudWallet])).rows,[{amount:60,currency:'AUD',pay_now:true,affects_budget:false},{amount:30,currency:'AUD',pay_now:false,affects_budget:true}]);
    console.log('PASS same atomic create with registered payer and FX: creator Budget in NZD, payer approves in original AUD.');
    // The real reserve API starts off, and pause stops issuance, not existing offline drafts.
    const reserve='/rpc/trip_reserve_offline_budget_pilot_v1';
    const reserveBody=n=>({p_device_id:id(n)});
    await db.query('delete from trip_offline_pilot_private.permits where user_id=$1 and used_at is null',[uid]);
    await db.query('insert into trip_offline_pilot_private.accounts values($1)',[uid]);
    assert.deepEqual(await req(reserve,reserveBody(100)),{status:200,body:null});
    await db.exec('update trip_offline_pilot_private.settings set accepting_new=true where singleton');
    assert.deepEqual(await req(reserve,reserveBody(100),actor2),{status:200,body:null});
    const [firstPermit, samePermit]=await Promise.all([req(reserve,reserveBody(100)),req(reserve,reserveBody(100))]);
    assert.equal(firstPermit.status,200);assert.match(firstPermit.body,/^[\da-f-]{36}$/);assert.deepEqual(samePermit,firstPermit);
    const secondPermit=await req(reserve,reserveBody(101));
    assert.notEqual(secondPermit.body,firstPermit.body);assert.ok(secondPermit.body);
    assert.deepEqual(await req(reserve,reserveBody(102)),{status:200,body:null});
    await db.exec('update trip_offline_pilot_private.settings set accepting_new=false where singleton');
    assert.deepEqual(await req(reserve,reserveBody(100)),{status:200,body:null});
    await db.query('delete from trip_offline_pilot_private.accounts where user_id=$1',[uid]);
    const pausedArgs={...getArgs(103,payPayload),p_request_id:firstPermit.body};
    const invalid=await req(createPath,getArgs(103,payPayload));
    assert.ok(invalid.status>=400);assert.match(invalid.body.message,/reserved Trip offline pilot permit/);
    const drained=await req(createPath,pausedArgs);
    assert.equal(drained.status,200,JSON.stringify(drained.body));
    assert.deepEqual(await req(createPath,pausedArgs),drained);
    assert.equal((await db.query('select count(*)::int as n from trip_offline_pilot_private.permits where request_id=$1 and used_at is not null',[firstPermit.body])).rows[0].n,1);
    console.log('PASS pilot default off, non-enrolled closed, one reservation per device, two-device cap, paused issuance with reserved draft and receipt still working.');
    if (process.env.TB_TRIP_BROWSER === '1') {
      const {fixtureTables,fixtureUser}=await import('./fixtures/connectedStartup.mjs');
      const browserPayer='3e5aded3-109f-455d-af81-06a447915b78';
      const browserTrip='3e5aded3-109f-455d-af81-06a447915b2d';
      const browserMe='3e5aded3-109f-455d-af81-06a447915b2f';
      const browserFriend='3e5aded3-109f-455d-af81-06a447915b30';
      const browserPayerWallet='3e5aded3-109f-455d-af81-06a447915b82';
      const bw=fixtureTables.wallets[0];
      await db.query("insert into auth.users(id,email) values($1,'browser@example.test'),($2,'payer@example.test')",[fixtureUser,browserPayer]);
      await db.query("insert into trip_groups(id,user_id,name) values($1,$2,'Fixture E2E')",[browserTrip,fixtureUser]);
      await db.query("insert into periods values($1,$2,$3,'NZD','2026-10-23','2026-10-25')",[bw.period_id,fixtureUser,bw.travel_id]);
      await db.query("insert into wallets values($1,$2,$3,$4,'NZD',false),($5,$6,$3,$4,'AUD',false)",[bw.id,fixtureUser,bw.period_id,bw.travel_id,browserPayerWallet,browserPayer]);
      await db.query("insert into trip_members(id,trip_id,auth_user_id,name,user_id) values($1,$3,$4,'Camille',$4),($2,$3,$5,'Alex',$4)",[browserMe,browserFriend,browserTrip,fixtureUser,browserPayer]);
      await db.query("insert into trip_participants values($1,$2,'owner'),($1,$3,'member')",[browserTrip,fixtureUser,browserPayer]);
      await db.query('insert into trip_offline_pilot_private.accounts values($1)',[fixtureUser]);
      await db.exec('update trip_offline_pilot_private.settings set accepting_new=true where singleton');
      const exitCode=await new Promise((resolve,reject)=>{
        const runner=spawn('node',['node_modules/@playwright/test/cli.js','test','tests/e2e/f2-f7-offline-candidate.spec.js','--project','desktop-chromium'],{
          env:{...process.env,TB_TRIP_ONLY_LOOPBACK:'1',TB_TRIP_LOOPBACK_API:base,TB_TRIP_LOOPBACK_JWT:token(fixtureUser)},stdio:'inherit'
        });
        runner.once('error',reject);
        runner.once('close',resolve);
      });
      assert.equal(exitCode,0,'Chromium loopback integration failed');
      const expense=(await db.query('select id,amount::int,currency from trip_expenses where trip_id=$1',[browserTrip])).rows;
      assert.equal(expense.length,1);assert.equal(expense[0].amount,60);assert.equal(expense[0].currency,'AUD');
      const proof=(await db.query("select b.amount::int,b.currency,b.pay_now,b.affects_budget,r.payer_approval_id,r.budget_conversion from trip_budget_create_receipts r join transactions b on b.id=r.budget_transaction_id where r.expense_id=$1",[expense[0].id])).rows;
      assert.equal(proof.length,1);assert.equal(proof[0].amount,27);assert.equal(proof[0].currency,'NZD');assert.equal(proof[0].pay_now,false);assert.equal(proof[0].budget_conversion.rate,0.9);
      assert.equal((await db.query('select count(*)::int as n from inbox_items where target_id=$1',[expense[0].id])).rows[0].n,1);
      const approval=(await req('/rpc/trip_accept_payer_approval',{p_inbox_id:proof[0].payer_approval_id,p_wallet_id:browserPayerWallet},browserPayer));
      assert.equal(approval.status,200,JSON.stringify(approval.body));
      assert.deepEqual((await db.query('select amount::int,currency,pay_now,affects_budget from transactions where wallet_id=$1 order by pay_now desc',[browserPayerWallet])).rows,[{amount:60,currency:'AUD',pay_now:true,affects_budget:false},{amount:30,currency:'AUD',pay_now:false,affects_budget:true}]);
      console.log('PASS Chromium -> PostgREST -> PostgreSQL on the same fixture, through loss and replay, then registered payer approval on its stored receipt.');
    }

  } finally {proc.kill();}
}
} finally { await db.close(); }
