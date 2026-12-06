import { readFile } from 'node:fs/promises';
import { loadWalletRpc } from '../trip-payer/load-wallet-rpc.mjs';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
try {
  for (const path of ['../trip-payer/fixture.sql','../trip-payer/bridge-fixture.sql',
    '../trip-payer/decision.candidate.sql','../../../docs/audit/f2-f7/atomic-third-party.candidate.sql','../trip-payer/bridge.candidate.sql','dispute.candidate.sql','verify.sql']) {
    try { await db.exec(await readFile(new URL(path,import.meta.url),'utf8')); if(path.endsWith('bridge-fixture.sql')) await loadWalletRpc(db); console.log(path,'PASS'); }
    catch(e) { console.error(path,e.message,e.where||''); process.exitCode=1; break; }
  }
} finally { await db.close(); }
