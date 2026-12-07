import { buildAccountingReport, validDate } from './accountingRules.js';

const iso = date => date.toISOString().slice(0, 10);
const finiteOrNull = value => Number.isFinite(value) ? value : null;
const safe = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const dayFormat = (locale, options) => new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' });

export function accountingMonthRanges(today) {
  if (!validDate(today)) return [];
  const first = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  return Array.from({ length: 6 }, (_, index) => {
    const start = new Date(first);
    start.setUTCMonth(start.getUTCMonth() + index - 5);
    const last = new Date(start);
    last.setUTCMonth(last.getUTCMonth() + 1);
    last.setUTCDate(0);
    const startDay = iso(start), lastDay = iso(last);
    return { key: startDay.slice(0, 7), start: startDay, end: lastDay > today ? today : lastDay, partial: lastDay > today };
  });
}

// Use the same recognition, scope and FX as the account's statements. Only the
// temporal flow figures are retained; wallet, debt and net worth are snapshots.
export function buildAccountingMonthly(data, options) {
  return accountingMonthRanges(options.today).map(range => {
    const report = buildAccountingReport(data, { ...options, start: range.start, end: range.end });
    return { ...range, income: finiteOrNull(report.income), cashExpenses: finiteOrNull(report.cashExpenses),
      depreciation: finiteOrNull(report.depreciation), result: finiteOrNull(report.result),
      stale: !!data.partial };
  });
}

const labels = {
  fr: ['Évolution sur six mois', 'Sélectionne un mois pour afficher son résultat.', 'Revenus', 'Charges hors amortissements', 'Amortissements', 'Résultat', 'Mois partiel', 'Non disponible', 'Les valeurs indisponibles ne sont pas tracées.', 'Dernière lecture conservée : actualise pour vérifier les chiffres.'],
  en: ['Six-month trend', 'Select a month to view its result.', 'Income', 'Expenses excluding depreciation', 'Depreciation', 'Net result', 'Partial month', 'Not available', 'Unavailable values are not plotted.', 'Last available snapshot: refresh to confirm the figures.'],
  es: ['Evolución de seis meses', 'Selecciona un mes para ver su resultado.', 'Ingresos', 'Gastos sin amortización', 'Amortización', 'Resultado', 'Mes parcial', 'No disponible', 'Los valores no disponibles no se muestran en el gráfico.', 'Últimos datos disponibles: actualiza para confirmar las cifras.'],
};
const token = index => [
  'var(--tb-lagoon,#23b5af)', 'var(--tb-coral,#ff6b4a)',
  'var(--tb-coral-strong,#b46048)', 'var(--text,#20313a)',
][index];
const fields = ['income', 'cashExpenses', 'depreciation', 'result'];

function usableLocale(locale) {
  return { fr: 'fr-FR', en: 'en-GB', es: 'es-ES' }[String(locale || 'fr').toLowerCase().split('-')[0]] || 'fr-FR';
}

export function renderAccountingMonthly(months, { start, end, currency, locale } = {}) {
  if (!months?.length) return '';
  const localeTag = usableLocale(locale);
  const [title, pick, income, expenses, depreciation, result, partial, missing, gaps, stale] = labels[localeTag.slice(0, 2)];
  const names = [income, expenses, depreciation, result];
  const selected = months.find(m => m.start === start && m.end === end);
  const shortMonth = dayFormat(localeTag, { month: 'short' });
  const fullMonth = dayFormat(localeTag, { month: 'long', year: 'numeric' });
  const day = dayFormat(localeTag, { day: 'numeric', month: 'short', year: 'numeric' });
  const compact = new Intl.NumberFormat(localeTag, { notation: 'compact', maximumFractionDigits: 1 });
  const money = new Intl.NumberFormat(localeTag, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const amount = value => Number.isFinite(value) ? `${money.format(value || 0)} ${safe(currency)}` : safe(missing);
  const monthsPlaced = months.map((m, i) => ({ ...m, x: 69.5 + 59 * i }));
  const detail = selected || monthsPlaced.at(-1);
  const valueSet = months.flatMap(m => [...fields.map(k => m[k]),
    Number.isFinite(m.cashExpenses) && Number.isFinite(m.depreciation) ? m.cashExpenses + m.depreciation : null]).filter(Number.isFinite);
  const dataMin = Math.min(0, ...valueSet), dataMax = Math.max(0, ...valueSet);
  const step = 10 ** Math.floor(Math.log10(Math.max(1, (dataMax - dataMin) / 3)));
  const min = Math.floor(dataMin / step) * step, max = Math.max(min + step, Math.ceil(dataMax / step) * step);
  const y = n => +(12 + (max - n) / (max - min) * 114).toFixed(2);
  const ticks = [...new Set([max, min, 0, (max + min) / 2])].sort((a, b) => b - a)
    .filter((v, i, all) => i === 0 || Math.abs(y(all[i - 1]) - y(v)) >= 15);
  const bar = (x, v, color, from = 0) => {
    if (!Number.isFinite(v) || v === from) return '';
    return `<rect x="${x}" y="${Math.min(y(v), y(from))}" width="12" height="${Math.abs(y(v) - y(from))}" rx="2" fill="${color}" />`;
  };
  const frame = ticks.map(v => `<line x1="40" x2="394" y1="${y(v)}" y2="${y(v)}" stroke="var(--border,#f0dccb)" /><text x="34" y="${y(v) + 3}" text-anchor="end" fill="var(--muted,#536873)" font-size="9">${safe(compact.format(v))}</text>`).join('');
  const bars = monthsPlaced.map(m => {
    const stacked = Number.isFinite(m.cashExpenses) && Number.isFinite(m.depreciation) && m.cashExpenses >= 0 && m.depreciation >= 0;
    return `${detail.key === m.key ? `<rect x="${m.x - 26}" y="5" width="52" height="126" rx="8" fill="var(--tb-coral,#ff6b4a)" opacity=".13" />` : ''}
      ${bar(m.x - 14, m.income, token(0))}
      ${bar(m.x + 2, m.cashExpenses, token(1))}
      ${stacked ? bar(m.x + 2, m.cashExpenses + m.depreciation, token(2), m.cashExpenses) : bar(m.x + 14, m.depreciation, token(2))}`;
  }).join('');
  const marks = monthsPlaced.map((m, i) => {
    if (!Number.isFinite(m.result)) return '';
    const previous = monthsPlaced[i - 1];
    return `${Number.isFinite(previous?.result) ? `<line x1="${previous.x}" y1="${y(previous.result)}" x2="${m.x}" y2="${y(m.result)}" stroke="${token(3)}" stroke-width="2" />` : ''}
      <circle cx="${m.x}" cy="${y(m.result)}" r="3" fill="${token(3)}" />`;
  }).join('');
  const buttons = months.map(m => {
    const date = new Date(m.start + 'T00:00:00Z');
    const accessible = `${fullMonth.format(date)}${m.partial ? ' · ' + partial : ''} · ${result} : ${Number.isFinite(m.result) ? money.format(m.result || 0) + ' ' + currency : missing}`;
    return `<button type="button" class="tb-accounting-monthly-button" data-ac-month="${safe(m.key)}" aria-pressed="${detail.key === m.key}" aria-label="${safe(accessible)}">${safe(shortMonth.format(date))}${m.partial ? '<span aria-hidden="true">*</span>' : ''}</button>`;
  }).join('');
  const rows = fields.map((k, i) => {
    const value = Number.isFinite(detail[k]) && (k === 'cashExpenses' || k === 'depreciation') ? -detail[k] : detail[k];
    return `<div class="tb-accounting-line"><span>${safe(names[i])}</span><strong>${amount(value)}</strong></div>`;
  }).join('');
  return `<section class="tb-accounting-panel tb-accounting-monthly" aria-label="${safe(title)}">
    <h3>${safe(title)}</h3><p class="tb-accounting-muted">${safe(pick)}</p>
    <ul class="tb-accounting-monthly-keys">${names.map((name, i) => `<li class="tb-accounting-monthly-key"><svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><rect width="10" height="10" rx="3" fill="${token(i)}" /></svg> ${safe(name)}</li>`).join('')}</ul>
    <div class="tb-accounting-monthly-grid"><div class="tb-accounting-monthly-axis"><svg class="tb-accounting-monthly-plot" viewBox="0 0 406 155" aria-hidden="true" focusable="false">${frame}${bars}${marks}</svg><div class="tb-accounting-monthly-months">${buttons}</div></div>
    <div class="tb-accounting-monthly-detail" aria-live="polite"><h4>${safe(fullMonth.format(new Date(detail.start + 'T00:00:00Z')))}${detail.partial ? ` · ${safe(partial)}` : ''}</h4>
    <p class="tb-accounting-muted">${safe(day.format(new Date(detail.start + 'T00:00:00Z')))} – ${safe(day.format(new Date(detail.end + 'T00:00:00Z')))}</p>${rows}</div></div>
    ${months.some(m => fields.some(k => m[k] === null)) ? `<p class="tb-accounting-muted">${safe(gaps)}</p>` : ''}
    ${months.some(m => m.stale) ? `<p class="tb-accounting-muted">${safe(stale)}</p>` : ''}
  </section>`;
}
