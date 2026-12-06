import { readFile } from 'node:fs/promises';
import { loadWalletRpc } from './load-wallet-rpc.mjs';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
try {
  const inputs = [
    'fixture.sql','bridge-fixture.sql','decision.candidate.sql',
    '../../../docs/audit/f2-f7/atomic-third-party.candidate.sql',
    'bridge.candidate.sql','bridge-verify.sql',
  ];
  for (const path of inputs) {
    try {
      await db.exec(await readFile(new URL(path, import.meta.url), 'utf8'));
      if(path==='bridge-fixture.sql')await loadWalletRpc(db);
      console.log(path, 'PASS');
    } catch(e) {
      console.error(path, e.message, e.where || '');
      process.exitCode=1;
      break;
    }
  }
} finally {
  await db.close();
}
