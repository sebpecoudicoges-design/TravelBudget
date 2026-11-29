import fs from 'node:fs';
import assert from 'node:assert/strict';
const { PGlite } = await import(process.argv[2] || '@electric-sql/pglite');
const db = new PGlite();
const a = '00000000-0000-0000-0000-000000000001', b = '00000000-0000-0000-0000-000000000002';
try {
  await db.exec(`
    create role authenticated;
    create role anon;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable
    as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated, anon;
    insert into auth.users values ('${a}'), ('${b}');
  `);
  await db.exec(fs.readFileSync(new URL('../supabase/migrations/20261128233731_financial_portfolio.sql', import.meta.url), 'utf8'));
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${a}',false);`);
  await db.query("insert into financial_portfolios values ($1,1,'[]')", [a]);
  assert.equal((await db.query('select count(*)::integer as n from financial_portfolios')).rows[0].n, 1);
  await db.exec(`select set_config('request.jwt.claim.sub','${b}',false);`);
  assert.equal((await db.query('select count(*)::integer as n from financial_portfolios')).rows[0].n, 0);
  await db.query("insert into financial_portfolios values ($1,1,'[]')",[b]);
  assert.equal((await db.query('update financial_portfolios set revision=2 where user_id=$1 and revision=1',[a])).affectedRows,0);
  assert.equal((await db.query('update financial_portfolios set revision=2 where user_id=$1 and revision=1',[b])).affectedRows,1);
  assert.equal((await db.query('update financial_portfolios set revision=2 where user_id=$1 and revision=1',[b])).affectedRows,0);
  await db.exec('reset role; set role service_role;');
  assert.equal((await db.query('select count(*)::integer as n from financial_portfolios where user_id=$1',[b])).rows[0].n,1);
  await db.exec('reset role; set role anon;');
  await assert.rejects(db.query('select * from financial_portfolios'), /permission denied/);
  await db.exec('reset role;');
  await db.query('delete from auth.users where id=$1',[b]);
  assert.equal((await db.query('select count(*)::integer as n from financial_portfolios')).rows[0].n,1);
  console.log('Financial portfolio PG: user isolation, stale writes, anonymous access and Auth cascade OK.');
} finally {
  await db.close();
}
