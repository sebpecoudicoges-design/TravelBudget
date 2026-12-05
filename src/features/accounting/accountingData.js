import { validatePortfolio } from '../portfolio/portfolioData.js';
import { computeWalletBalanceRows } from '../../core/walletBalanceRules.js';

export async function readPages(query, orderBy = ['id']) {
  const rows = [];
  for (let from = 0; ; from += 500) {
    let request = query();
    for (const key of orderBy) request = request.order(key, { ascending: true });
    const result = await request.range(from, from + 499);
    if (result.error) throw result.error;
    rows.push(...(result.data || []));
    if ((result.data || []).length < 500) return rows;
  }
}

async function readFinancialPortfolio(client, userId) {
  const rows = await readPages(() => client.from('financial_portfolios').select('user_id,entries').eq('user_id',userId), ['user_id']);
  if (!rows.length) return [];
  if (rows.length !== 1 || rows[0].user_id !== userId) throw new Error('Portefeuille financier indisponible.');
  return validatePortfolio(rows[0].entries);
}

// The shared balances view retains closed Trips for their history. Compta only
// includes open balances and does not alter the Trip or its paid transactions.
async function readOpenTripBalances(client) {
  const rows = await readPages(() => client.from('v_trip_user_net_balances').select('trip_id,trip_name,currency,net'), ['trip_id', 'currency']);
  const ids = [...new Set(rows.map(row => row.trip_id))];
  const statuses = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const groups = await readPages(() => client.from('trip_groups').select('id,closed_at').in('id', ids.slice(i, i + 100)));
    for (const { id, closed_at } of groups) {
      if (closed_at === null || closed_at) statuses.set(id, closed_at);
    }
  }
  if (ids.some(id => !id || !statuses.has(id))) throw new Error('Statut Trip indisponible.');
  return rows.filter(row => statuses.get(row.trip_id) === null);
}

// Read-only; RLS is retained and account/travel filters bound the requested data.
export async function loadAccountingData({ client, userId, travelId }) {
  if (!client || !userId || !travelId) throw new Error('Compte ou voyage indisponible.');
  const results = await Promise.allSettled([
    readPages(() => client.from('transactions').select('*').eq('user_id', userId).eq('travel_id', travelId)),
    readPages(() => client.from('wallets').select('*').eq('user_id', userId).eq('travel_id', travelId)),
    readPages(() => client.from('assets').select('*').eq('user_id', userId)),
    readPages(() => client.from('asset_transaction_links').select('*').eq('user_id', userId)),
    readOpenTripBalances(client),
    readFinancialPortfolio(client, userId),
  ]);
  const failure = results.slice(0,4).find(r => r.status === 'rejected');
  if (failure) throw failure.reason;
  const [transactions, wallets, assets, links] = results.map(r => r.value);
  const owners = [];
  for (let i = 0; i < assets.length; i += 100) owners.push(...await readPages(() => client.from('asset_owners').select('*').in('asset_id', assets.slice(i, i + 100).map(a => a.id))));
  const exitedIds = new Set(owners.filter(o => o.ownership_percent != null && Number(o.ownership_percent) === 0).map(o => o.asset_id));
  const candidates = assets.filter(a => ['sold', 'archived'].includes(a.status) || exitedIds.has(a.id)).map(a => a.id);
  const ownershipEvents = [];
  let ownershipHistoryComplete = true;
  try {
    for (let i = 0; i < candidates.length; i += 100) {
      ownershipEvents.push(...await readPages(() => client.from('asset_ownership_events')
        .select('id,asset_id,from_owner_id,to_owner_id,event_type,event_date,percent,amount,currency,note,linked_transaction_id')
        .in('asset_id', candidates.slice(i, i + 100))));
    }
  } catch {
    ownershipHistoryComplete = false;
  }
  return { userId, financialPortfolio: results[5].status === 'fulfilled' ? results[5].value : null, tripBalances: results[4].status === 'fulfilled' ? results[4].value : null, transactions, wallets, assets, links, owners, ownershipEvents: ownershipHistoryComplete ? ownershipEvents : null, walletBalances: computeWalletBalanceRows(wallets, transactions), partial: false };
}

export const settingsKey = (userId, travelId) => `tb-accounting-v1:${encodeURIComponent(userId)}:${encodeURIComponent(travelId)}`;
export function readSettings(storage, userId, travelId) {
  const raw = storage.getItem(settingsKey(userId, travelId));
  const settings = raw === null ? {} : JSON.parse(raw);
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('Paramétrage local illisible.');
  return [settings, raw];
}

export function saveSettings(storage, userId, travelId, settings, previous) {
  if (!userId || !travelId) throw new Error('Compte ou voyage indisponible.');
  const key = settingsKey(userId, travelId);
  if (storage.getItem(key) !== previous) throw new Error('Réglages modifiés dans un autre onglet. Actualise la comptabilité avant de ressaisir ta modification.');
  const raw = JSON.stringify(settings);
  storage.setItem(key, raw);
  return raw;
}
