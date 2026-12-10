const month = /^\d{4}-(?:0[1-9]|1[0-2])$/;
const cents = n => Number.isSafeInteger(n) && n > 0 && n <= 1e12;
const day = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
  && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
const shortText = s => typeof s === 'string' && s.trim().length > 0 && s.length <= 200;

export function validLiquidation(e) {
  const h = e.liquidation;
  if (h == null) return true;
  if (!day(h.subscribed) || !day(h.firstDebit) || h.firstDebit < h.subscribed || !day(h.date) ||
      h.date < e.opening.date || e.opening.date < h.subscribed || !cents(h.claimCents) ||
      !shortText(h.debtor) || !shortText(h.label) ||
      (h.due !== null && (!day(h.due) || h.due < h.date)) ||
      (h.filed !== null && (!day(h.filed) || h.filed < h.date)) ||
      (h.acknowledged !== null && (!day(h.acknowledged) || !h.filed || h.acknowledged < h.filed)) ||
      !Array.isArray(h.contributions) || h.contributions.length > 1200 ||
      !h.contributions.every(c => month.test(c.month) && c.month >= h.firstDebit.slice(0,7)
        && c.month <= h.date.slice(0,7) && cents(c.cents) && c.estimated === true) ||
      new Set(h.contributions.map(c => c.month)).size !== h.contributions.length) return false;
  const marker = e.movements.filter(m => m.date === h.date && m.kind === 'snapshot' && m.cents === h.claimCents);
  const repayments = e.movements.filter(m => m.kind === 'wallet-out');
  return marker.length === 1 && e.movements.length === repayments.length + 1 &&
    repayments.every(m => m.date >= h.date && cents(-m.cents) && shortText(m.txId)) &&
    new Set(repayments.map(m => m.txId)).size === repayments.length &&
    repayments.reduce((sum,m)=>sum-m.cents,0) <= h.claimCents;
}

export function outstandingLiquidation(e, through) {
  if (!e.liquidation || e.liquidation.date > through) return null;
  return e.liquidation.claimCents + e.movements.filter(m => m.kind === 'wallet-out' && m.date <= through)
    .reduce((sum,m)=>sum+m.cents,0);
}
