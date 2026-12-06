import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const pg=new PGlite();
const a='00000000-0000-0000-0000-000000000001';
const b='00000000-0000-0000-0000-000000000002';
const c='00000000-0000-0000-0000-000000000003';
const t='10000000-0000-0000-0000-000000000001';
async function as(uid,sql,args=[]){
 return pg.transaction(async db=>{
  await db.query("select set_config('fixture.user',$1,true)",[uid]);
  await db.exec('set local role authenticated');
  return (await db.query(sql,args)).rows;
 });
}
try {
 await pg.exec(`
  create role anon; create role authenticated;
  create schema auth; grant usage on schema auth to authenticated;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('fixture.user',true),'')::uuid$$;
  create table trip_groups(id uuid primary key,user_id uuid, name text, closed_at timestamptz);
  create table trip_participants(trip_id uuid, auth_user_id uuid,role text);
  create table trip_members(id uuid default gen_random_uuid() primary key,trip_id uuid,user_id uuid, name text,email text,is_me boolean,
     auth_user_id uuid,created_at timestamptz default now());
  create table trip_invites(token text primary key,trip_id uuid, member_id uuid,role text,created_by uuid,
     expires_at timestamptz,used_at timestamptz,created_at timestamptz default now());
  grant select on trip_groups,trip_participants,trip_members,trip_invites to authenticated;
  grant insert on trip_members,trip_invites to authenticated;
  alter table trip_members enable row level security;
  alter table trip_invites enable row level security;
  create policy members_read on trip_members for select to authenticated using (user_id=auth.uid());
  create policy members_add on trip_members for insert to authenticated with check (user_id=auth.uid());
  create policy invitations_read on trip_invites for select to authenticated using (created_by=auth.uid());
  create policy invitations_add on trip_invites for insert to authenticated with check (created_by=auth.uid());
 `);
 await pg.query("insert into trip_groups values($1,$2,'Pilote Partage',null)",[t,a]);
 await pg.query("insert into trip_participants values($1,$2,'owner')",[t,a]);
 await pg.exec(await readFile(new URL('../../migrations/20261206054500_trip_email_invitation_and_joined_notices.sql',import.meta.url),'utf8'));
 const add='select trip_add_member_with_invite_v1($1,$2,$3) as id';
 const [[member]]=await Promise.all([as(a,add,[t,'Autre compte','  TEST@example.invalid  '])]);
 assert.equal((await as(a,add,[t,'Autre compte','test@example.invalid']))[0].id,member.id);
 assert.equal((await pg.query('select count(*)::int as n from trip_invites')).rows[0].n,1);
 assert.deepEqual(await as(a,'select * from trip_joined_notices_v1()'),[]);
 await assert.rejects(as(c,add,[t,'Autre compte','other@example.invalid']),{code:'42501'});
 // Synthetic acceptance representing the normal canonical invite RPC result.
 await pg.query("insert into trip_participants values($1,$2,'member')",[t,b]);
 await pg.query('update trip_members set auth_user_id=$1 where id=$2',[b,member.id]);
 await pg.query('update trip_invites set used_at=now() where member_id=$1',[member.id]);
 assert.equal((await as(a,'select * from trip_joined_notices_v1()'))[0].member_name,'Autre compte');
 assert.deepEqual(await as(b,'select * from trip_joined_notices_v1()'),[]);
 assert.deepEqual(await as(c,'select * from trip_joined_notices_v1()'),[]);
 await assert.rejects(as(a,add,[t,'Autre compte','test@example.invalid']),{code:'23505'});
 console.log('Invitation automatique idempotente, statut à l’acceptation et notification limitée au partage : OK');
}finally{await pg.close();}
