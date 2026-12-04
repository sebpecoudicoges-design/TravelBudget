import { it, expect } from 'vitest';
import { readPages, readSettings, saveSettings, settingsKey, loadAccountingData } from '../../../src/features/accounting/accountingData.js';

it('reads every page in stable ID order and propagates errors without partial success', async () => {
  const ordered = [];
  const rows = Array.from({ length: 1101 }, (_, id) => ({ id }));
  expect(await readPages(() => ({ order: key => { ordered.push(key); return { range: async (from, to) => ({ data: rows.slice(from, to + 1) }) }; } }))).toHaveLength(1101);
  expect(ordered).toEqual(['id', 'id', 'id']);
  await expect(readPages(() => ({ order: () => ({ range: async () => ({ error: new Error('unavailable') }) }) }))).rejects.toThrow('unavailable');
});
it('isolates local configuration per account and travel and reports storage failures', () => {
  const entries = new Map();
  const storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) };
  const [initial, raw] = readSettings(storage, 'alice', 'trip');
  expect(initial).toEqual({});
  const saved = { mapping: { x: '601' } };
  const written = saveSettings(storage, 'alice', 'trip', saved, raw);
  expect(readSettings(storage, 'alice', 'trip')).toEqual([saved, written]);
  expect(readSettings(storage, 'bob', 'trip')).toEqual([{}, null]);
  expect(readSettings(storage, 'alice', 'other')).toEqual([{}, null]);
  expect(() => saveSettings({ ...storage, setItem() { throw new Error('full'); } }, 'alice', 'trip', {}, written)).toThrow('full');
  expect(readSettings(storage, 'alice', 'trip')[0]).toEqual(saved);
});

it.each(['{invalid', 'null', '[]', '0', ''])('leaves unreadable settings intact (%j)', raw => {
  const storage = { getItem: () => raw, setItem() { throw new Error('unexpected write'); } };
  expect(() => readSettings(storage, 'alice', 'trip')).toThrow();
  expect(() => saveSettings(storage, 'alice', 'trip', {}, null)).toThrow(/autre onglet/);
});

it('rejects a save based on a stale snapshot, even if the stored data was removed', () => {
  let stored = '{"equityMode":"calculated"}';
  const storage = { getItem: () => stored, setItem: (_key, value) => { stored = value; } };
  const [settings, raw] = readSettings(storage, 'alice', 'trip');
  const newer = saveSettings(storage, 'alice', 'trip', { ...settings, equityMode: 'declared' }, raw);
  expect(() => saveSettings(storage, 'alice', 'trip', settings, raw)).toThrow(/autre onglet/);
  expect(stored).toBe(newer);
  stored = null;
  expect(() => saveSettings(storage, 'alice', 'trip', settings, newer)).toThrow(/autre onglet/);
  expect(stored).toBeNull();
});

it('requires a signed-in identity and travel before requesting data', async () => {
  await expect(loadAccountingData({ client: {}, userId: '', travelId: 'x' })).rejects.toThrow();
});

it('only reads open Trip balances, retaining signed currency rows and distinguishing missing status from no debt', async () => {
  const calls = [];
  const rows = [
    { trip_id: 'open', currency: 'EUR', net: 40 },
    { trip_id: 'open', currency: 'AUD', net: -80 },
    { trip_id: 'closed', currency: 'EUR', net: 700 },
    { trip_id: 'closed', currency: 'AUD', net: -900 },
  ];
  let balances = rows;
  let groups = [{ id: 'open', closed_at: null }, { id: 'closed', closed_at: '2026-01-20T00:00:00Z' }];
  let failure;
  const client = { from(table) {
    const orders = [], filters = [];
    const q = {
      select() { return q; }, eq(k, v) { filters.push([k, v]); return q; },
      in(k, v) { filters.push([k, v]); return q; }, order(k) { orders.push(k); return q; },
      async range() {
        calls.push({ table, orders, filters });
        if (table === failure) return { error: new Error('unavailable') };
        return { data: table === 'trip_groups' ? groups : table === 'v_trip_user_net_balances' ? balances : [] };
      },
    };
    return q;
  }};
  const load = () => loadAccountingData({ client, userId: 'u', travelId: 't' });
  expect((await load()).tripBalances).toEqual(rows.slice(0, 2));
  expect(calls.find(c => c.table === 'v_trip_user_net_balances').orders).toEqual(['trip_id', 'currency']);
  expect(calls.find(c => c.table === 'trip_groups').filters).toEqual([['id', ['open', 'closed']]]);
  expect(calls.find(c => c.table === 'transactions').filters).toEqual([['user_id', 'u'], ['travel_id', 't']]);
  for (failure of ['v_trip_user_net_balances', 'trip_groups']) expect((await load()).tripBalances).toBeNull();
  failure = null;
  groups = groups.slice(0, 1);
  expect((await load()).tripBalances).toBeNull();
  balances = [];
  calls.length = 0;
  expect((await load()).tripBalances).toEqual([]);
  expect(calls.some(c => c.table === 'trip_groups')).toBe(false);
});

it('reads ownership history only for disposal candidates and signals a failed history read', async () => {
  const calls = [];
  const event = { id: 'sale', asset_id: 'car' };
  const data = { assets: [{ id: 'car', status: 'sold' }, { id: 'share', status: 'active' }, { id: 'ordinary', status: 'active' }],
    asset_owners: [{ asset_id: 'share', ownership_percent: 0 }], asset_ownership_events: [event] };
  let fail = false;
  const client = { from(table) {
    const q = { select: () => q, eq: () => q, order: () => q,
      in(key, ids) { calls.push([table, key, ids]); return q; },
      async range() { return fail && table === 'asset_ownership_events' ? { error: new Error('offline') } : { data: data[table] || [] }; } };
    return q;
  }};
  const load = () => loadAccountingData({ client, userId: 'u', travelId: 't' });
  expect((await load()).ownershipEvents).toEqual([event]);
  expect(calls).toContainEqual(['asset_ownership_events', 'asset_id', ['car', 'share']]);
  fail = true;
  expect((await load()).ownershipEvents).toBeNull();
});
