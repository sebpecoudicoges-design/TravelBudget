// A Trip's reportable position is its signed balance, not separate assets and
// liabilities by currency. Net in the same pivot as the Trip screen before revaluing.
const validCurrency = code => /^[A-Z]{3}$/.test(code || '');
const round = n => Math.sign(n) * Math.round(Math.abs(n) * 100) / 100;
const nativePart = row => ({
  currency: String(row.currency || '').toUpperCase(),
  net: row.net == null || String(row.net).trim() === '' ? NaN : Number(row.net),
});

export function buildAccountingTripRows(balances, { today, currency, mode, convert, tripCurrency, tripRate }) {
  const consolidated = mode !== 'native';
  const appPivot = consolidated && validCurrency(tripCurrency) && typeof tripRate === 'function';
  const pivot = appPivot ? tripCurrency : currency;
  const groups = new Map();
  let incomplete = false;
  for (const row of balances) {
    if (!row.trip_id) { incomplete = true; continue; }
    const part = nativePart(row);
    const key = consolidated ? row.trip_id : `${row.trip_id}:${part.currency}`;
    const group = groups.get(key) || { tripId: row.trip_id, label: row.trip_name || 'Trip', parts: [] };
    group.parts.push(part);
    groups.set(key, group);
  }
  const rows = [];
  for (const [key, group] of groups) {
    const parts = group.parts.map(part => {
      const { net, currency: from } = part;
      if (!Number.isFinite(net) || !validCurrency(from)) return { ...part, rate: null, pivotAmount: null };
      if (net === 0) return { ...part, rate: null, pivotAmount: 0 };
      const rate = from === pivot ? 1 : appPivot ? tripRate(from, pivot) : convert(net, from, today).fxRate;
      return { ...part, rate, pivotAmount: Number.isFinite(rate) && rate > 0 ? net * rate : null };
    });
    const known = parts.every(part => Number.isFinite(part.pivotAmount));
    const net = known ? round(parts.reduce((n, part) => n + part.pivotAmount, 0)) : null;
    if (net === 0) continue;
    const converted = convert(net === null ? null : Math.abs(net), pivot, today);
    if (converted.amount === null) incomplete = true;
    const side = net === null ? null : net < 0 ? 'liability' : 'asset';
    rows.push({
      ...converted, id: `trip:${key}`, label: group.label, sourceType: 'trip', sourceId: group.tripId,
      account: side === null ? null : side === 'liability' ? '467200' : '467100', side, date: today,
      tripParts: parts, tripPivot: pivot,
      explanation: !consolidated ? 'Solde après règlements dans la devise sélectionnée.'
        : 'Une seule position par Trip après règlements et compensation des devises. Le détail conserve les montants signés par devise.',
    });
  }
  return { rows, incomplete };
}
