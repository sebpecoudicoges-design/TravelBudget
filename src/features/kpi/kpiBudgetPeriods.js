const defs = [
  ['today', { fr: 'Aujourd’hui', en: 'Today', es: 'Hoy' }],
  ['week', { fr: 'Cette semaine', en: 'This week', es: 'Esta semana' }],
  ['month', { fr: 'Ce mois-ci', en: 'This month', es: 'Este mes' }],
];

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function shiftDays(date, days) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

export function kpiBudgetPeriods({
  dateISO, language = 'fr', currency, getDaily, includesDate, convert,
} = {}) {
  const anchor = new Date(dateISO + 'T00:00:00Z');
  if (!Number.isFinite(anchor.getTime()) || isoDate(anchor) !== dateISO || !getDaily || !includesDate) return [];
  const monday = shiftDays(anchor, -((anchor.getUTCDay() + 6) % 7));
  const first = new Date(anchor);
  first.setUTCDate(1);
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const ranges = [[anchor, anchor], [monday, shiftDays(monday, 6)], [first, last]];
  const locale = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES' }[language] || 'fr-FR';
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const dayRows = new Map();
  return defs.map(([id, labels], index) => {
    const [start, end] = ranges[index];
    const result = {
      id, label: labels[language] || labels.fr, currency,
      range: index === 0 ? dateFormat.format(start) : (dateFormat.formatRange?.(start, end) || dateFormat.format(start) + ' – ' + dateFormat.format(end)),
      budget: 0, used: 0, remaining: 0, days: [], missing: [], dayDetails: [],
    };
    const missing = new Set();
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
      if (index === 0) result.dayDetails = Array.isArray(info.rows) ? info.rows : [];
      const valid = Number.isFinite(fx) && fx > 0;
      if (!valid && (info.daily !== 0 || info.used !== 0)) missing.add(from);
      const used = valid ? (Number(info.used) || 0) * fx : Number(info.used) || 0;
      if (valid) {
        result.budget += (Number(info.daily) || 0) * fx;
        result.used += used;
      }
      result.days.push({ label: dateFormat.format(d), used, currency: valid ? currency : from });
    }
    result.missing = [...missing];
    if (result.missing.length || !result.days.length) {
      result.budget = result.used = result.remaining = null;
    } else {
      result.remaining = result.budget - result.used;
    }
    return result;
  });
}
