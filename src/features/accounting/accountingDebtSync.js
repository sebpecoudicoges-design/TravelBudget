const modes = ['debts', 'archivedDebts'];
const emptyBook = () => ({ debts: [], archivedDebts: [] });
const isObject = value => value && typeof value === 'object' && !Array.isArray(value);
const nested = ['repayments', 'adjustments', 'detachedRepayments'];

export function readDebtBook(record) {
  const book = Object.fromEntries(modes.map(key => [key, record?.[key] ?? []]));
  const ids = new Set();
  for (const key of modes) {
    if (!Array.isArray(book[key])) throw new Error('invalid_debt_book');
    for (const row of book[key]) {
      if (!isObject(row) || typeof row.id !== 'string' || !row.id.trim() || row.id.length > 128 || ids.has(row.id)
        || nested.some(name => row[name] !== undefined && (!Array.isArray(row[name]) || !row[name].every(isObject)))) {
        throw new Error('invalid_debt_book');
      }
      ids.add(row.id);
    }
  }
  return book;
}

// A stable comparison tolerates Postgres JSONB key reordering.
const canonical = value => JSON.stringify(value, (_, v) => isObject(v)
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
const equal = (a, b) => canonical(a) === canonical(b);
const entryMap = book => new Map(modes.flatMap(key => book[key].map(row => [row.id, {key, row}])));

export function mergeDebtBooks(base, local, remote) {
  const [ancestor, device, server] = [base, local, remote].map(record => entryMap(readDebtBook(record)));
  const book = emptyBook();
  for (const id of new Set([...server.keys(), ...device.keys(), ...ancestor.keys()])) {
    const a = ancestor.get(id), l = device.get(id), r = server.get(id);
    let result;
    if (equal(l, r)) result = l;
    else if (equal(l, a)) result = r;
    else if (equal(r, a)) result = l;
    else {
      const archived = l?.key === 'archivedDebts' ? l : r?.key === 'archivedDebts' ? r : null;
      const active = l?.key === 'debts' ? l : r?.key === 'debts' ? r : null;
      // A second legacy device must not restore an otherwise identical archived debt.
      if (!a && archived && active) {
        const original = { ...archived.row };
        delete original.archivedAt;
        if (equal(active.row, original)) result = archived;
        else throw new Error('debt_merge_conflict');
      } else throw new Error('debt_merge_conflict');
    }
    // Deletion in the existing UI is an explicit move to the archive. Do not
    // interpret a missing cached row as authorization to delete saved data.
    if (!result && (r || a)) throw new Error('debt_merge_conflict');
    if (result) book[result.key].push(result.row);
  }
  const sources = book.debts.flatMap(row => [row.originTransactionId, ...(row.repayments || []).map(p => p.transactionId)]).filter(Boolean).map(String);
  if (sources.length !== new Set(sources).size) throw new Error('debt_merge_conflict');
  return book;
}

async function rpc(client, name, args) {
  const operation = client.rpc(name, args);
  const {data, error} = await (operation?.abortSignal && typeof globalThis.AbortSignal?.timeout === 'function'
    ? operation.abortSignal(AbortSignal.timeout(5000)) : operation);
  if (error) throw new Error('debt_connection');
  return data;
}

function readSnapshot(value) {
  if (!Number.isSafeInteger(value?.revision) || value.revision < 0 || !isObject(value.book)) throw new Error('invalid_debt_book');
  return { revision: value.revision, book: readDebtBook(value.book) };
}

export async function synchronizeDebtBook({client, userId, travelId, local, base, current}) {
  const args = { p_owner: userId, p_travel: travelId };
  for (let attempt = 0; attempt < 3; attempt++) {
    if (!current()) return null;
    const remote = readSnapshot(await rpc(client, 'accounting_debt_book_get', args));
    if (!current()) return null;
    const book = mergeDebtBooks(base, local, remote.book);
    if (equal(book, remote.book)) return remote;
    const saved = await rpc(client, 'accounting_debt_book_save', { ...args, p_expected: remote.revision, p_book: book });
    if (!current()) return null;
    if (saved !== null) return readSnapshot(saved);
  }
  throw new Error('debt_merge_conflict');
}
