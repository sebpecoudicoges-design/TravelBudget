import { validLiquidation } from './portfolioLiquidation.js';
import { KINDS, TYPES, validWithdrawal } from './portfolioRules.js';

const table = 'financial_portfolios';
const safeCents = n => Number.isSafeInteger(n) && Math.abs(n) <= 1e12;
const validRecord = (r, e) => typeof r?.id === 'string' && typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date)
  && r.date >= e.opening.date && safeCents(r.cents) && KINDS.includes(r.kind);
export function validatePortfolio(entries) {
  if (!Array.isArray(entries) || !entries.every(e => typeof e?.id === 'string' && typeof e.label === 'string'
    && /^[A-Z]{3}$/.test(e.currency) && TYPES.includes(e.type) && Array.isArray(e.movements)
    && /^\d{4}-\d{2}-\d{2}$/.test(e.opening?.date || '') && safeCents(e.opening.cents) && e.opening.cents >= 0
    && (e.legacyAssetId == null || (typeof e.legacyAssetId === 'string' && e.legacyAssetId.length > 0 && e.legacyAssetId.length <= 100)) && validWithdrawal(e.withdrawal) && e.movements.every(m => validRecord(m, e)) && validLiquidation(e))) throw new Error('invalid');
  const legacy = entries.flatMap(e=>e.legacyAssetId ? [e.legacyAssetId] : []);
  if (new Set(legacy).size !== legacy.length) throw new Error('invalid');
  return entries;
}

export async function readPortfolio(client, userId) {
  const { data, error } = await client.from(table).select('revision,entries').eq('user_id', userId).maybeSingle();
  if (error) throw new Error('read');
  if (!data) return { revision: 0, entries: [] };
  if (!Number.isSafeInteger(data.revision) || data.revision <= 0) throw new Error('invalid');
  return { revision: data.revision, entries: validatePortfolio(data.entries) };
}

export async function savePortfolio(client, userId, before, entries) {
  validatePortfolio(entries);
  if (new TextEncoder().encode(JSON.stringify(entries)).length > 150000) throw new Error('limit');
  const revision = before.revision + 1;
  const write = before.revision === 0
    ? client.from(table).insert({ user_id: userId, revision, entries })
    : client.from(table).update({ revision, entries }).eq('user_id', userId).eq('revision', before.revision);
  const { data, error } = await write.select('revision').maybeSingle();
  if (error && error.code !== '23505') throw new Error('write');
  if (!data || data.revision !== revision) throw new Error('conflict');
  return { revision, entries };
}
