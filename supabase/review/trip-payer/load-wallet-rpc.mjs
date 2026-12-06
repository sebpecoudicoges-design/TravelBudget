import { readFile } from 'node:fs/promises';

// Exercise the maintained transaction RPC verbatim, not a mock implementation.
// Non-wallet RPCs in the fixture remain synthetic.
export async function loadWalletRpc(db) {
  const migration=await readFile(new URL('../../migrations/20260624080119_server_idempotency_sport_health_v2.sql',import.meta.url),'utf8');
  const definition=migration.match(/create or replace function public\.apply_transaction_v2\([\s\S]+?\$function\$;/);
  if(!definition)throw new Error('Canonical Wallet transaction RPC not found');
  await db.exec(definition[0]);
}
