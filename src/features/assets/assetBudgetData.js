import { assetBudgetDisposals } from '../../core/assetRules.js';

// Budget consumers load data without loading Patrimoine or demo rows.
export async function loadAssetBudgetData({ client, state, userId = '', offline = false, isCurrent = () => true }) {
  if (offline || !client?.from) return false;
  const { data: assets, error } = await client.from('assets').select('*').neq('status', 'archived');
  if (error) throw error;
  const rows = assets || [];
  const owners = rows.length ? await client.from('asset_owners').select('*').in('asset_id', rows.map(row => row.id)) : { data: [] };
  if (owners.error) throw owners.error;
  const ownerRows = owners.data || [];
  const ids = rows.filter(asset => asset.status === 'sold' || ownerRows.some(o =>
    o.asset_id === asset.id && o.ownership_percent != null && Number(o.ownership_percent) === 0)).map(asset => asset.id);
  let events = [];
  try {
    for (let i = 0; i < ids.length; i += 100) {
      for (let n = 0; ; n += 500) {
        const page = await client.from('asset_ownership_events').select('id,asset_id,from_owner_id,to_owner_id,event_type,event_date,percent,amount,currency,note,linked_transaction_id')
          .in('asset_id', ids.slice(i,i+100)).order('id').range(n,n+499);
        if (page.error) throw page.error;
        events.push(...(page.data || []));
        if ((page.data || []).length < 500) break;
      }
    }
  } catch { events = []; } // no fabricated dates/shares; retain active assets
  if (!isCurrent()) return false;
  state.assets = rows;
  state.assetOwners = ownerRows;
  state.assetBudgetDisposals = assetBudgetDisposals(rows,ownerRows,events,userId);
  return true;
}
