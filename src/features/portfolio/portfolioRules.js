import { outstandingLiquidation } from './portfolioLiquidation.js';
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const TYPES = ['retirement', 'brokerage', 'pea', 'insurance', 'per', 'equity', 'other'];
export const KINDS = ['snapshot', 'employer', 'external', 'wallet-in', 'wallet-out', 'returns', 'fees', 'tax', 'insurance', 'personal'];
const negative = new Set(['wallet-out', 'fees', 'tax', 'insurance']);
const amountCents = value => {
  const n = Number(value);
  const cents = Math.round(n * 100);
  return value != null && String(value).trim() !== '' && Number.isSafeInteger(cents) && Math.abs(cents) <= 1e12 ? cents : NaN;
};
export function localDay() {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}
function calendarDay(day) {
  const date = new Date(day + 'T00:00:00Z');
  return DAY.test(day) && Number.isFinite(+date) && date.toISOString().slice(0, 10) === day;
}
const goodDay = day => calendarDay(day) && day <= localDay();
const basisPoints = value => /^(?:\d{1,3})(?:[.,]\d{1,2})?$/.test(String(value ?? '').trim())
  ? Math.round(Number(String(value).trim().replace(',', '.')) * 100) : NaN;
const validBasisPoints = value => Number.isInteger(value) && value >= 0 && value <= 10000;

export function validWithdrawal(terms) {
  return terms == null || (typeof terms === 'object'
    && (terms.eligibleFrom === null || calendarDay(terms.eligibleFrom))
    && (terms.taxBps === null ? terms.taxableShareBps === null
      : validBasisPoints(terms.taxBps) && validBasisPoints(terms.taxableShareBps)));
}

export function updateWithdrawal(entries, id, input) {
  const date = String(input.eligibleFrom ?? '').trim();
  const tax = String(input.taxRate ?? '').trim();
  const share = String(input.taxableShare ?? '').trim();
  const terms = { eligibleFrom:date || null, taxBps:tax ? basisPoints(tax) : null,
    taxableShareBps:tax ? basisPoints(share || '100') : null };
  if (!entries.some(e => e.id === id && !e.liquidation) || !validWithdrawal(terms)) throw new Error('withdrawal');
  return entries.map(e => e.id === id ? { ...e, withdrawal: date || tax ? terms : null } : e);
}

export function estimateWithdrawal(currentCents, terms) {
  if (!validWithdrawal(terms) || terms?.taxBps == null || !Number.isSafeInteger(currentCents) || currentCents < 0) return null;
  const tax = Number((BigInt(currentCents) * BigInt(terms.taxBps) * BigInt(terms.taxableShareBps) + 50000000n) / 100000000n);
  return { tax, net:currentCents-tax };
}

export function portfolioNetValues(entries, day = localDay()) {
  return entries.filter(e => e.opening.date <= day).map(e => {
    const claim = outstandingLiquidation(e, day);
    if (claim !== null) return { currency: e.currency, amount: claim / 100 };
    const gross = summarizeEnvelope(e, day).current;
    return { currency: e.currency, amount: (estimateWithdrawal(gross, e.withdrawal)?.net ?? gross) / 100 };
  });
}

const transactionCurrency = tx => String(tx?.currency || '').toUpperCase();
export const safeWalletLink = (tx, kind, currency, day) => tx && tx.id && !!(tx.walletId ?? tx.wallet_id)
  && (tx.payNow ?? tx.pay_now ?? true) === true && (tx.outOfBudget ?? tx.out_of_budget ?? false) === true
  && !(tx.isInternal ?? tx.is_internal ?? false)
  && tx.type === (kind === 'wallet-in' ? 'expense' : 'income')
  && transactionCurrency(tx) === currency && String(tx.dateStart ?? tx.date_start ?? tx.date ?? '').slice(0, 10) === day
  && amountCents(tx.amount) > 0;

export function newEnvelope(input, id = crypto.randomUUID()) {
  const label = String(input.label || '').trim();
  const currency = String(input.currency || '').trim().toUpperCase();
  const cents = amountCents(input.amount);
  if (!label || label.length > 100 || !/^[A-Z]{3}$/.test(currency) || !TYPES.includes(input.type)
    || !goodDay(input.date) || !Number.isFinite(cents) || cents < 0) throw new Error('envelope');
  return { id, label, currency, type: input.type, opening: { date: input.date, cents }, movements: [] };
}

// Reclassification is explicit and keyed by ID, never by label or a tax rate.
export function duplicateLegacyAsset(asset, userId, currency) {
  return !!userId && asset?.user_id === userId && asset.status === 'active'
    && ['equipment','other'].includes(asset.asset_type) && asset.currency === currency
    && asset.include_in_budget === false;
}

export function linkLegacySource(envelope, source, entries, userId) {
  if (!duplicateLegacyAsset(source,userId,envelope.currency) ||
      !source.id || entries.some(e => e.legacyAssetId === source.id)) throw new Error('legacy');
  return {...envelope,legacyAssetId:source.id};
}

export function isReclassifiedAsset(asset, entries, userId, today) {
  return entries.some(e => e.legacyAssetId === asset.id && e.opening.date <= today
    && duplicateLegacyAsset(asset,userId,e.currency));
}

function makeMovement(portfolio, envelope, input, tx, movementId, ignore = null) {
  if (!KINDS.includes(input.kind) || !goodDay(input.date) || input.date < envelope.opening.date) throw new Error('movement');
  if (envelope.liquidation && (input.kind !== 'wallet-out' || input.date <= envelope.liquidation.date)) throw new Error('liquidation');
  const wallet = input.kind === 'wallet-in' || input.kind === 'wallet-out';
  const txId = wallet ? String(tx?.id || '') : null;
  if (wallet && (!safeWalletLink(tx, input.kind, envelope.currency, input.date)
    || portfolio.some(e => e.movements.some(m => m !== ignore && m.txId === txId)))) throw new Error('wallet');
  const raw = amountCents(wallet ? tx.amount : input.amount);
  const min = input.kind === 'returns' ? -Infinity : input.kind === 'snapshot' ? 0 : 1;
  if (!Number.isFinite(raw) || raw < min) throw new Error('amount');
  return { id:movementId, date:input.date, kind:input.kind, cents:negative.has(input.kind) ? -raw : raw, txId };
}

function saveMovements(portfolio, envelope, movements) {
  const next = { ...envelope, movements };
  if ((outstandingLiquidation(next, localDay()) ?? summarizeEnvelope(next).current) < 0) throw new Error('negative');
  return portfolio.map(e => e === envelope ? next : e);
}

export function addMovement(portfolio, id, input, tx, movementId = crypto.randomUUID()) {
  const envelope = portfolio.find(entry => entry.id === id);
  if (!envelope) throw new Error('movement');
  return saveMovements(portfolio, envelope, [...envelope.movements, makeMovement(portfolio, envelope, input, tx, movementId)]);
}

export function canManageMovement(envelope, movement) {
  return !!movement && (!envelope.liquidation || movement.kind === 'wallet-out');
}

function findManageableMovement(portfolio, id, movementId) {
  const envelope = portfolio.find(entry => entry.id === id);
  const selected = envelope?.movements.filter(m => m.id === movementId);
  if (selected?.length !== 1 || !canManageMovement(envelope, selected[0])) throw new Error('movement');
  return [envelope, selected[0]];
}

export function editMovement(portfolio, id, movementId, input, tx) {
  const [envelope, current] = findManageableMovement(portfolio, id, movementId);
  const replacement = makeMovement(portfolio, envelope, input, tx, movementId, current);
  return saveMovements(portfolio, envelope, envelope.movements.map(m => m === current ? replacement : m));
}

export function removeMovement(portfolio, id, movementId) {
  const [envelope, current] = findManageableMovement(portfolio, id, movementId);
  return saveMovements(portfolio, envelope, envelope.movements.filter(m => m !== current));
}

export function summarizeEnvelope(envelope, today = localDay()) {
  const rows = envelope.movements.filter(m => m.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  const snapshots = [{ ...envelope.opening, kind:'snapshot' }, ...rows.filter(m => m.kind === 'snapshot')];
  const latest = snapshots.at(-1);
  const previous = snapshots.slice(0, -1).reverse().find(s => s.date < latest.date);
  const sum = (from, to) => rows.reduce((out, row) => out + (row.kind !== 'snapshot' && row.date > from && row.date <= to ? row.cents : 0), 0);
  return {
    latest, current: latest.cents + sum(latest.date, today),
    difference: previous ? latest.cents - previous.cents - sum(previous.date, latest.date) : null,
    movements: rows.reverse(),
  };
}
