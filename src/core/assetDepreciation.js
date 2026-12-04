const cents = value => Math.round(Number(value) * 100);
const round = value => Math.round(value * 100) / 100;
function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value || '') && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

// Rounding cumulative depreciation, then taking differences, preserves every cent.
// One instalment at each month-end, starting in the purchase month.
export function depreciationSchedule(asset, share = 1) {
  const start = String(asset.budget_start_date || asset.purchase_date || '').slice(0, 10);
  const months = Number(asset.depreciation_months);
  const purchase = Number(asset.purchase_value);
  const residual = Number(asset.residual_value ?? 0);
  if (!validDate(start) || !Number.isInteger(months) || months < 1 || months > 1200 || !Number.isFinite(purchase) || purchase < 0 || !Number.isFinite(residual) || residual < 0 || residual > purchase) return null;
  const base = cents((purchase - residual) * share);
  let previous = 0;
  return Array.from({ length: months }, (_, i) => {
    const date = new Date(Date.UTC(Number(start.slice(0, 4)), Number(start.slice(5, 7)) + i, 0)).toISOString().slice(0, 10);
    const cumulative = Math.round(base * (i + 1) / months);
    const amount = (cumulative - previous) / 100;
    previous = cumulative;
    return { date, amount, cumulative: cumulative / 100 };
  });
}

// Keep posted month-ends. The open month closes on disposal, only for days held.
export function closeDepreciationAtSale(schedule, asset, date) {
  const rows = schedule.filter(r => r.date <= date);
  const next = schedule[rows.length];
  if (!next || next.date.slice(0, 7) !== date.slice(0, 7) || date < (asset.budget_start_date || asset.purchase_date)) return rows;
  const firstDay = (asset.budget_start_date || asset.purchase_date || '').slice(0, 7) === date.slice(0, 7)
    ? Number((asset.budget_start_date || asset.purchase_date).slice(8, 10)) : 1;
  const daysHeld = Number(date.slice(8, 10)) - firstDay + 1;
  if (daysHeld <= 0) return rows;
  const amount = Math.round(cents(next.amount) * daysHeld / Number(next.date.slice(8, 10))) / 100;
  return [...rows, { date, amount, cumulative: round((rows.at(-1)?.cumulative || 0) + amount) }];
}
