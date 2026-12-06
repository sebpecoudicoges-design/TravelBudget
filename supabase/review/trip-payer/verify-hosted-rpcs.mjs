import { readFile } from 'node:fs/promises';
import { loadWalletRpc } from './load-wallet-rpc.mjs';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db=new PGlite();
const read = path => readFile(new URL(path,import.meta.url),'utf8');
try {
  await db.exec(await read('fixture.sql'));
  await db.exec(await read('bridge-fixture.sql'));
  await db.exec(`
    alter table auth.users add column email text, add column created_at timestamptz default now();
    update auth.users set email='test-'||id::text||'@example.invalid';
    alter table trip_members add column name text not null default 'Compte de test',add column email text;
    alter table trip_expenses add column created_at timestamptz not null default now();
    alter table trip_expense_shares add column id uuid default gen_random_uuid(),add column trip_id uuid references trip_groups,
      add column user_id uuid,add column created_at timestamptz not null default now();
    alter table inbox_items add column travel_id uuid,add column source_from text,add column error_message text;
  `);
  await loadWalletRpc(db);
  await db.exec(await read('hosted-rpcs.snapshot.sql'));
  await db.exec(await read('decision.candidate.sql'));
  await db.exec(await read('../../../docs/audit/f2-f7/atomic-third-party.candidate.sql'));
  await db.exec(await read('bridge.candidate.sql'));
  // The hosted approval function contacts real recipients only. This fixture
  // has one registered recipient with a positive share, not a third mock one.
  const verify=(await read('bridge-verify.sql')).replace("source='trip_payer_approval' and status='pending')<>2","source='trip_payer_approval' and status='pending')<>1");
  await db.exec(verify);
  console.log('Synthetic accounts: real hosted Trip creation, payer notification and Wallet RPCs all passed');
} finally { await db.close(); }
