const defs = [
  ['today', { fr: 'Aujourd’hui', en: 'Today', es: 'Hoy' }],
  ['week', { fr: 'Cette semaine', en: 'This week', es: 'Esta semana' }],
  ['month', { fr: 'Ce mois-ci', en: 'This month', es: 'Este mes' }],
];

export function kpiCalendarPeriodLabel(kind, language = 'fr') {
  const labels = kind === 'year'
    ? { fr: 'Cette année', en: 'This year', es: 'Este año' }
    : defs.find(([id]) => id === kind)?.[1];
  return labels?.[language] || labels?.fr || '';
}

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function shiftDays(date, days) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

// Round at the display boundary, carrying fractions within each currency.
function roundedCategories(buckets) {
  const cents = value => Math.sign(value) * Math.round((Math.abs(value) + Number.EPSILON) * 100);
  return [...buckets].flatMap(([currency, categories]) => {
    let total = 0;
    return [...categories].map(([label, values]) => {
      const before = cents(total);
      const children = [...values].map(([name, raw]) => {
        const prior = cents(total);
        total += raw;
        return { label: name, amount: (cents(total) - prior) / 100 };
      });
      return { label, currency, amount: (cents(total) - before) / 100, children };
    }).sort((a, b) => b.amount - a.amount); // Only compare amounts in the same currency.
  });
}

function addCategory(buckets, currency, category, subcategory, amount) {
  if (!amount) return;
  if (!buckets.has(currency)) buckets.set(currency, new Map());
  const categories = buckets.get(currency);
  if (!categories.has(category)) categories.set(category, new Map());
  const children = categories.get(category);
  children.set(subcategory, (children.get(subcategory) || 0) + amount);
}

export function kpiCalendarDates(kind, dateISO) {
  const anchor = new Date(dateISO + 'T00:00:00Z');
  if (!Number.isFinite(anchor.getTime()) || isoDate(anchor) !== dateISO) return null;
  if (kind === 'today') return [anchor, anchor];
  if (kind === 'week') {
    const monday = shiftDays(anchor, -((anchor.getUTCDay() + 6) % 7));
    return [monday, shiftDays(monday, 6)];
  }
  if (kind === 'year') {
    const first = new Date(anchor), last = new Date(anchor);
    first.setUTCMonth(0, 1);
    last.setUTCMonth(11, 31);
    return [first, last];
  }
  if (kind !== 'month') return null;
  const first = new Date(anchor);
  first.setUTCDate(1);
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return [first, last];
}

export function kpiBudgetPeriods({
  dateISO, language = 'fr', currency, getDaily, includesDate, convert, transactions = [],
} = {}) {
  const ranges = defs.map(([kind]) => kpiCalendarDates(kind, dateISO));
  if (!ranges[0] || !getDaily || !includesDate) return [];
  const locale = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES' }[language] || 'fr-FR';
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const dayRows = new Map();
  const byId = new Map(transactions.filter(tx => tx?.id != null).map(tx => [String(tx.id), tx]));
  return defs.map(([id, labels], index) => {
    const [start, end] = ranges[index];
    const result = {
      id, label: labels[language] || labels.fr, currency,
      range: index === 0 ? dateFormat.format(start) : (dateFormat.formatRange?.(start, end) || dateFormat.format(start) + ' – ' + dateFormat.format(end)),
      budget: 0, used: 0, remaining: 0, categories: [], missing: [],
    };
    const missing = new Set(), buckets = new Map();
    let includedDays = 0;
    for (let d = start; d <= end; d = shiftDays(d, 1)) {
      const day = isoDate(d);
      if (!dayRows.has(day)) {
        const info = includesDate(day) ? getDaily(day) : null;
        const from = info?.baseCurrency || currency;
        const fx = !info || from === currency
          ? 1
          : convert?.(1, from, currency, day);
        dayRows.set(day, { info, from, fx });
      }
      const { info, from, fx } = dayRows.get(day);
      if (!info) continue;
      includedDays++;
      const valid = Number.isFinite(fx) && fx > 0;
      if (!valid && (info.daily !== 0 || info.used !== 0)) missing.add(from);
      const used = valid ? (Number(info.used) || 0) * fx : Number(info.used) || 0;
      if (valid) {
        result.budget += (Number(info.daily) || 0) * fx;
        result.used += used;
      }
      if (index === 0) continue; // The daily card keeps its transaction-by-transaction detail.
      const displayCurrency = valid ? currency : from;
      const factor = valid ? fx : 1;
      let classified = 0;
      for (const row of info.rows || []) {
        const tx = row.txId == null ? null : byId.get(String(row.txId));
        const amount = (Number(row.amountBase) || 0) * factor;
        classified += amount;
        addCategory(buckets, displayCurrency,
          row.assetBudget ? true : String(tx?.category || '').trim(),
          String(tx?.subcategory || '').trim(), amount);
      }
      if (Math.abs(used - classified) > 1e-9) {
        addCategory(buckets, displayCurrency, '', '', used - classified);
      }
    }
    result.missing = [...missing];
    result.categories = roundedCategories(buckets);
    if (result.missing.length || !includedDays) {
      result.budget = result.used = result.remaining = null;
    } else {
      result.remaining = result.budget - result.used;
    }
    return result;
  });
}
