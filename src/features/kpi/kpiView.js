import { kpiCalendarPeriodLabel, KPI_CALENDAR_SCOPES } from './kpiProjectionRules.js';
import { kpiLayoutLabels } from './kpiLayoutPreferences.js';
export { bindKpiLayoutPreferences, kpiEditorWasOpen } from './kpiLayoutPreferences.js';
export { kpiBudgetPeriods } from './kpiBudgetPeriods.js';

function defaultEsc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function round(value) {
  return Math.round(Number(value) || 0);
}

function hoursLabel(value, tr) {
  const hours = Number(value) || 0;
  if (hours <= 0) return tr('Non saisi');
  return `${Math.round(hours * 10) / 10}h`;
}

function goalLabel(health, tr) {
  if (health?.nutritionGoalMode === 'bulk') return `${tr("prise de masse")} +${round(health?.nutritionSurplusKcal)} kcal`;
  if (health?.nutritionGoalMode === 'cut') return `${tr("perte douce")} -${round(health?.nutritionDeficitKcal)} kcal`;
  return tr('maintien / recomposition');
}

function sleepDetail(health, esc, tr) {
  const hours = Number(health?.sleepHours) || 0;
  if (hours <= 0) return tr('Non saisi');
  const night = String(health?.sleepNightDay || '').slice(5).replace('-', '/');
  return `${Math.round(hours * 10) / 10}h · ${esc(health?.sleepQuality || '')} · ${tr("nuit du")} ${esc(night)}`;
}

function kpiCardAttributes(id, label, esc) {
  return id ? ` data-tb-kpi-id="${esc(id)}" data-tb-kpi-label="${esc(label)}"` : '';
}

export function renderKpiResponsiveStyles() {
  return '';
}

export function renderKpiHealthCard({
  healthToday = {},
  healthActions = [],
  translate = text => text,
  id = '',
  layoutLabel = '',
  esc = defaultEsc,
} = {}) {
  const safe = typeof esc === 'function' ? esc : defaultEsc;
  const tr = text => safe(translate(text));
  const actions = Array.isArray(healthActions) ? healthActions : [];
  const color = safe(healthToday.color || '#0ea5e9');
  const score = round(healthToday.score);
  return `<div class="kpi-health-card"${kpiCardAttributes(id, layoutLabel, safe)}><div class="kpi-health-head"><div><div class="muted" style="font-size:12px;">${tr("Sante")}</div><div style="font-weight:900;font-size:22px;line-height:1.15;margin-top:3px;">${tr("Suivi du jour")}</div><div class="muted" style="font-size:12px;margin-top:4px;">${tr("Nutrition \u00b7 sport \u00b7 travail \u00b7 sommeil")}</div></div><span class="pill ${safe(healthToday.level || '')}" style="border-color:${color};color:${color};">${tr(healthToday.label || '')}</span></div><div class="kpi-health-body"><div class="kpi-health-ring" style="background:conic-gradient(${color} ${score}%, rgba(148,163,184,.18) 0);"><div class="kpi-health-ring-inner">${score}<span class="muted" style="font-size:10px;font-weight:700;">/100</span></div></div><div><div class="kpi-health-grid"><div class="kpi-health-metric"><span>${tr("Energie a maintenant")}</span><strong>${round(healthToday.kcal)} / ${round(healthToday.expectedKcalNow)} kcal</strong></div><div class="kpi-health-metric"><span>${tr("Balance actuelle")}</span><strong>${round(healthToday.currentBalance)} kcal</strong></div><div class="kpi-health-metric"><span>${tr("Eau bue")}</span><strong>${round(healthToday.drinkWaterMl)} / 2000 ml</strong></div><div class="kpi-health-metric"><span>${tr("Sommeil")}</span><strong>${hoursLabel(healthToday.sleepHours, tr)}</strong></div></div><div class="muted" style="font-size:12px;margin-top:9px;">${tr(healthToday.advice || '')} ${tr("Charge")}: ${round(healthToday.activityKcal)} kcal · ${tr("Eau aliments")}: ${round(healthToday.foodWaterMl)} ml.</div><div class="kpi-health-actions">${actions.map((row) => `<div class="kpi-health-action ${safe(row?.tone || '')}"><strong>${tr(row?.title || '')}</strong><span>${tr(row?.body || '')}</span></div>`).join('')}</div><details class="kpi-health-detail"><summary>${tr("Comprendre le score")}</summary><div class="kpi-health-detail-grid"><div>${tr("Besoin jour complet")}: <strong>${round(healthToday.needsKcal)} kcal</strong></div><div>${tr("Objectif a cette heure")}: <strong>${round((Number(healthToday.dayProgress) || 0) * 100)}%</strong></div><div>${tr("Score energie")}: <strong>${round(healthToday.kcalScore)} / 42</strong></div><div>${tr("Score eau")}: <strong>${round(healthToday.hydrationScore)} / 24</strong></div><div>${tr("Score proteines")}: <strong>${round(healthToday.proteinScore)} / 18</strong></div><div>${tr("Score sommeil")}: <strong>${round(healthToday.sleepScore)} / 18</strong></div><div>${tr("Score alcool")}: <strong>${round(healthToday.alcoholScore)} / 10</strong></div><div>${tr("Alcool")}: <strong>${Math.round((Number(healthToday.alcoholDrinks) || 0) * 10) / 10} ${tr("jour")} / ${Math.round((Number(healthToday.alcoholWeeklyDrinks) || 0) * 10) / 10} ${tr("semaine")}</strong></div><div>${tr("Base metabolique")}: <strong>${round(healthToday.baseline)} kcal</strong></div><div>${tr("Sport + travail")}: <strong>${round(healthToday.activityKcal)} kcal</strong></div><div>${tr("Objectif nutrition")}: <strong>${goalLabel(healthToday, tr)}</strong></div><div>${tr("Proteines")}: <strong>${round(healthToday.protein)} / ${round(healthToday.proteinTarget)}g</strong></div><div>${tr("Sommeil")}: <strong>${sleepDetail(healthToday, safe, tr)}</strong></div></div></details></div></div></div>`;
}

export function renderKpiMiniCard({
  title = '',
  valueHtml = '',
  footerHtml = '',
  extraHtml = '',
  budgetStatus,
  compact = false,
  hidden = false,
  id = '',
  esc = defaultEsc,
} = {}) {
  const safe = typeof esc === 'function' ? esc : defaultEsc;
  return `<div class="kpi-mini-card"${kpiBudgetAttributes(budgetStatus)}${kpiCardAttributes(id, title, safe)}${hidden ? ' style="display:none;"' : ''}><div class="muted kpi-mini-title">${safe(title)}</div>${valueHtml ? `<div class="kpi-mini-value${compact ? ' compact' : ''}">${valueHtml}</div>` : ''}${footerHtml ? `<div class="muted kpi-mini-footer">${footerHtml}</div>` : ''}${extraHtml || ''}</div>`;
}

export function renderKpiCards({
  cards = [],
  showHealth = true,
  healthToday = {},
  healthActions = [],
  translateHealth,
  pendingToggle = {},
  fxCalculatorTitle = 'Convertisseur',
  healthLabel = 'Suivi du jour',
  esc = defaultEsc,
} = {}) {
  const safe = typeof esc === 'function' ? esc : defaultEsc;
  const list = Array.isArray(cards) ? cards : [];
  const renderedCards = list.map((card) => renderKpiMiniCard({ esc: safe, ...card })).join('');
  const healthCard = !showHealth ? "" : renderKpiHealthCard({ healthToday, healthActions, translate: translateHealth, id: 'health', layoutLabel: healthLabel, esc: safe });
  const pendingCard = pendingToggle?.card
    ? renderKpiMiniCard({
        esc: safe,
        ...pendingToggle.card,
        extraHtml: renderKpiPendingToggle({ esc: safe, ...(pendingToggle.toggle || {}) }),
      })
    : '';
  const fxCard = renderKpiFxCalculator({ title: fxCalculatorTitle, id: 'converter', esc: safe });
  return `${renderedCards}${healthCard}${pendingCard}${fxCard}`;
}

export function renderKpiHeader({
  title = 'KPIs',
  language = 'fr',
  travelOptionHtml = '',
  scopeOptionsHtml = '',
  scopeValue = 'segment',
  helpHtml = '',
  dateISO = '',
  esc = defaultEsc,
} = {}) {
  const safe = typeof esc === 'function' ? esc : defaultEsc;
  const labels = kpiLayoutLabels(language);
  const showRange = String(scopeValue || '') === 'range';
  const scopeLabel = { fr: 'Période d’analyse', en: 'Analysis period', es: 'Periodo de análisis' }[language] || 'Période d’analyse';
  return `<div class="kpi-head"><div class="tb-kpi-header-title"><h2 style="margin:0;">${safe(title)}</h2><button class="kpi-input tb-kpi-layout-toggle" id="kpiLayoutToggle" type="button" aria-controls="kpiLayoutEditor" aria-expanded="false"><span aria-hidden="true">⚙</span> ${safe(labels.open)}</button></div><div class="kpi-actions"><select id="kpiPeriodSelect" class="kpi-select kpi-period" disabled title="Changer de voyage depuis Settings">${travelOptionHtml}</select><select id="kpiScopeSelect" class="kpi-select" aria-label="${safe(scopeLabel)}">${scopeOptionsHtml}</select>${helpHtml || ''}<div id="kpiRangeBox" class="kpi-range" style="display:${showRange ? 'flex' : 'none'};" data-kpi-range-box="1"><input id="kpiRangeStart" class="kpi-select" type="date" /><span class="muted" style="font-size:12px;">-&gt;</span><input id="kpiRangeEnd" class="kpi-select" type="date" /><button id="kpiRangeApply" class="kpi-input" type="button" style="font-weight:800;cursor:pointer;">Appliquer</button></div><div class="muted" style="font-size:12px;">${safe(dateISO)}</div></div></div>`;
}

export function renderKpiTravelOption({
  value = '',
  label = '',
  esc = defaultEsc,
} = {}) {
  const safe = typeof esc === 'function' ? esc : defaultEsc;
  return `<option value="${safe(value)}" selected>${safe(label)}</option>`;
}

export function renderKpiScopeOptions({
  segments = [],
  language = 'fr',
  segmentLabel = 'Periode active',
  periodLabel = 'Tout le voyage',
  segmentPrefix = 'Periode',
  rangeLabel = 'Date a date...',
  esc = defaultEsc,
} = {}) {
  const safe = typeof esc === 'function' ? esc : defaultEsc;
  const list = Array.isArray(segments) ? segments : [];
  const segmentOptions = list.map((segment, index) => {
    const id = safe(segment?.id || '');
    const start = safe(String(segment?.start || segment?.start_date || '').slice(0, 10));
    const end = safe(String(segment?.end || segment?.end_date || '').slice(0, 10));
    return `<option value="seg:${id}">${safe(segmentPrefix)} ${index + 1} : ${start} → ${end}</option>`;
  });

  return [
    `<option value="segment">${safe(segmentLabel)}</option>`,
    `<option value="period">${safe(periodLabel)}</option>`,
    ...KPI_CALENDAR_SCOPES.map(kind => `<option value="${kind}">${safe(kpiCalendarPeriodLabel(kind, language))}</option>`),
    ...segmentOptions,
    `<option value="range">${safe(rangeLabel)}</option>`,
  ].join('');
}

export function renderKpiFxCalculator({
  id = '',
  title = 'Convertisseur',
  esc = defaultEsc,
} = {}) {
  const safe = typeof esc === 'function' ? esc : defaultEsc;
  return `<div class="kpi-mini-card kpi-fx-swipe-card"${kpiCardAttributes(id, title, safe)}><div class="muted kpi-mini-title">${safe(title)}</div><div class="kpi-fx-row" id="kpiFxSwipeArea" aria-label="Convertisseur, glisser horizontalement pour intervertir les devises"><input id="kpiFxCalcAmount" class="kpi-input kpi-fx-amount" type="number" inputmode="decimal" placeholder="0" /><select id="kpiFxCalcFrom" class="kpi-input"></select><button id="kpiFxCalcSwap" class="kpi-input" type="button" title="Intervertir les devises" aria-label="Intervertir les devises" style="cursor:pointer;">↔</button><select id="kpiFxCalcTo" class="kpi-input"></select></div><div class="kpi-fx-result"><span id="kpiFxCalcOut">—</span><small>Glissez ↔ pour intervertir</small></div></div>`;
}

export function renderKpiTodayDetails({
  rows = [],
  fallbackBase = 'EUR',
  emptyLabel = 'Aucun detail',
  esc = defaultEsc,
} = {}) {
  const safe = typeof esc === 'function' ? esc : defaultEsc;
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) {
    return `<div class="muted" style="margin-top:8px;">${safe(emptyLabel)}</div>`;
  }
  const base = String(fallbackBase || 'EUR').toUpperCase();
  return `<div style="margin-top:10px; line-height:1.55;">${list.map((row) => {
    const label = safe(row?.label || '');
    const amount = Math.round(Number(row?.amountBase) || 0);
    const currency = String(row?.baseCurrency || base).toUpperCase();
    return `• ${label} : ${amount} ${safe(currency)}`;
  }).join('<br>')}</div>`;
}

export function renderTripSettlementForecast({ trip, canEdit, t, escapeHTML = defaultEsc }) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(trip?.expected_settlement_date || '') ? trip.expected_settlement_date : '';
  return !trip || trip.closed_at ? '' : canEdit && Object.hasOwn(trip, 'expected_settlement_date')
              ? `<form id="trip-settlement-forecast-form" data-trip-id="${escapeHTML(trip.id)}" class="row tb-trip-settlement-forecast">
                  <div class="field"><label for="trip-settlement-forecast-date">${escapeHTML(t('trip.settlement_forecast_label'))}</label>
                    <input type="date" id="trip-settlement-forecast-date" value="${escapeHTML(date)}" max="9999-12-31" aria-describedby="trip-forecast-hint">
                    <small id="trip-forecast-hint" class="muted">${escapeHTML(t('trip.settlement_forecast_hint'))}</small></div>
                  <button type="submit" class="btn">${escapeHTML(t('trip.settlement_forecast_save'))}</button>
                </form>`
              : `<p class="muted tb-trip-settlement-forecast">${escapeHTML(t('trip.settlement_forecast_label'))} : <strong>${date ? `<time datetime="${escapeHTML(date)}">${escapeHTML(date.split("-").reverse().join("/"))}</time>` : escapeHTML(t('trip.settlement_forecast_undated'))}</strong></p>`;
}

export function renderKpiPendingDetail({
  items = [],
  max = 8,
  rangeLabel = '',
  detailLabel = 'Detail',
  emptyLabel = 'Aucun element',
  moreLabel = 'autre(s)',
  undatedLabel = 'Sans échéance · hors prévision',
  locale = 'fr',
  currency = '',
  amountText,
  esc = defaultEsc,
} = {}) {
  const safe = typeof esc === 'function' ? esc : defaultEsc;
  const list = Array.isArray(items) ? items : [];
  const limit = Math.max(0, Number(max) || 0);
  const dated = list.filter(item => !item?.undated);
  const undated = list.filter(item => item?.undated);
  const shown = dated.slice(0, limit);
  const more = Math.max(0, dated.length - shown.length);
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const formatAmount = typeof amountText === 'function'
    ? amountText
    : ((value, cur) => `${Math.round(Number(value) || 0)} ${cur || ''}`.trim());

  const renderRow = (item) => {
    const value = Number(item?.value) || 0;
    const date = item?.dateISO ? new Date(item.dateISO + 'T00:00:00Z') : null;
    const when = date && Number.isFinite(+date) ? `<small>${safe(dates.format(date))}</small>` : '';
    return `<div class="kpi-pending-row"><span><strong>${safe(item?.source || '')}</strong><small>${safe(item?.label || '')}${Number(item?.count || 0) > 1 ? ` x${Number(item.count)}` : ''}</small>${when}</span><b class="${value >= 0 ? 'pos' : 'neg'}">${safe(formatAmount(value, currency))}</b></div>`;
  };
  const body = shown.map(renderRow).join('');
  return `<details class="kpi-pending-detail"><summary>${safe(detailLabel)} <span>${safe(rangeLabel)}</span></summary><div class="kpi-pending-pop">${body || (!undated.length ? `<div class="muted">${safe(emptyLabel)}</div>` : '')}${more ? `<div class="muted">+${more} ${safe(moreLabel)}</div>` : ''}${undated.length ? `<div class="muted"><strong>${safe(undatedLabel)}</strong></div>${undated.map(renderRow).join('')}` : ''}</div></details>`;
}

export function renderKpiPendingToggle({
  includeUnpaid = false,
  label = 'Inclure les impayes',
  netLabel = 'Net',
  pendingDisplay = 0,
  currency = '',
  pendingDetailHtml = '',
  esc = defaultEsc,
} = {}) {
  const safe = typeof esc === 'function' ? esc : defaultEsc;
  const net = pendingDisplay === null ? "—" : Math.round(Number(pendingDisplay) || 0);
  const netHtml = includeUnpaid
    ? `<span style="margin-left:auto;opacity:.85;">${safe(netLabel)}: <strong style="color:var(--text);">${net} ${safe(currency)}</strong></span>`
    : '';
  return `<label class="muted" style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:12px;user-select:none;"><input id="kpiIncludeUnpaidToggle" type="checkbox" ${includeUnpaid ? 'checked' : ''} />${safe(label)}${netHtml}</label>${pendingDetailHtml || ''}`;
}

export function renderKpiMainLayout({
  cardsHtml = '',
  todayPanelHtml = '',
} = {}) {
  return `<div class="kpi-layout" style="display:grid; gap:16px; margin-top:14px; align-items:start;"><div class="kpi-mini-grid tb-kpi-priority-grid" data-tb-kpi-mobile-priority hidden></div><div class="kpi-mini-grid tb-kpi-overview" data-tb-kpi-group="overview">${cardsHtml || ''}</div>${todayPanelHtml || ''}</div>`;
}

export function renderKpiTodayPanel({
  steeringLabel = 'Pilotage',
  periodCardsHtml = '',
  language = 'fr',
  pilot = null,
  recommendedBudgetLabel = 'Budget recommande',
  recommendedBudgetRangeLabel = 'Budget recommande',
  endBalanceLabel = 'Solde fin',
  rangeEndBalanceLabel = 'Solde fin plage',
  estimatedBreakLabel = 'Rupture estimee',
  daysRemainingLabel = 'Jours restants',
  cashLabel = 'Cash',
  daysLabel = 'jours',
  stockLabel = 'Stock',
  burnLabel = 'Burn',
  cashDaysText = '',
  cashLevel = '',
  cashDriver = '',
  cashTotalText = '',
  cashBurnText = '',
  fxNote = '',
  moneyText,
  signPillClass,
  esc = defaultEsc,
} = {}) {
  const safe = typeof esc === 'function' ? esc : defaultEsc;
  const fmtMoney = typeof moneyText === 'function'
    ? moneyText
    : ((value, currency) => `${Math.round(Number(value) || 0)} ${currency || ''}`.trim());
  const signClass = typeof signPillClass === 'function'
    ? signPillClass
    : (() => '');

  const layoutLabels = kpiLayoutLabels(language);
  const budgetTracking = `<div class="tb-kpi-budget-head"><h3>${safe(layoutLabels.budgetTitle)}</h3></div><div class="tb-kpi-period-stack" data-tb-kpi-group="periods">${periodCardsHtml}</div>`;
  const cashAttrs = kpiCardAttributes('cash', layoutLabels.cash, safe);
  const steeringMetric = (id, label, value) =>
    `<div${kpiCardAttributes(id,label,safe)} class="tb-kpi-steering-metric"><span>${safe(label)}</span>${value}</div>`;
  const strong = value => `<strong style="color:var(--text)">${safe(value)}</strong>`;
  const pill = (value, level) => `<span class="pill ${safe(level || '')}"><span class="dot"></span>${safe(value)}</span>`;
  const steering = !pilot ? '' : `<section data-kpi-steering class="tb-kpi-steering">
    <h3>${safe(steeringLabel)}</h3><div class="muted tb-kpi-steering-metrics" data-tb-kpi-group="steering">
      ${steeringMetric('steering-decision',layoutLabels.recommendation,pill(pilot.decision || '',pilot.decisionLevel))}
      ${steeringMetric('steering-budget',pilot.kind === 'range' ? recommendedBudgetRangeLabel : recommendedBudgetLabel,strong(fmtMoney(pilot.recommendedDaily,pilot.base) + '/j'))}
      ${steeringMetric('steering-balance',pilot.kind === 'range' ? rangeEndBalanceLabel : endBalanceLabel,pill(fmtMoney(pilot.projectedEndBalance,pilot.base),signClass(pilot.projectedEndBalance)))}
      ${pilot.kind === 'range' ? '' : steeringMetric('steering-break',estimatedBreakLabel,strong(pilot.zeroDate || '')) + steeringMetric('steering-days',daysRemainingLabel,strong(pilot.daysRemaining ?? ''))}
    </div></section>`;
  return `<div class="kpi-mini-card tb-kpi-budget-frame">${budgetTracking}${steering}<div data-tb-kpi-group="cash"><div${cashAttrs} style="margin-top:14px; padding-top:12px; border-top:1px solid rgba(0,0,0,0.06);"><div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px;"><div><div class="muted" style="font-size:12px;">${safe(cashLabel)}</div><div style="display:flex; align-items:baseline; gap:8px; margin-top:6px;"><div style="font-weight:900; font-size:30px; line-height:1; color:var(--text);">${safe(cashDaysText)}</div><div class="muted" style="font-weight:700;">${safe(daysLabel)}</div></div></div><span class="pill ${safe(cashLevel)}"><span class="dot"></span>${safe(cashDriver)}</span></div><div class="muted" style="font-size:12px; margin-top:8px; display:flex; flex-wrap:wrap; gap:8px 14px;"><span>${safe(stockLabel)} : <strong style="color:var(--text);">${safe(cashTotalText)}</strong></span><span>${safe(burnLabel)} : <strong style="color:var(--text);">${safe(cashBurnText)}/j</strong></span></div>${fxNote ? `<div class="muted" style="font-size:12px; margin-top:6px; color:var(--warn);">${safe(fxNote)}</div>` : ''}</div></div></div>`;
}

export function renderKpiLayoutEditor({ language = 'fr' } = {}) {
  const t = kpiLayoutLabels(language);
  return `<section class="tb-kpi-editor" id="kpiLayoutEditor" aria-labelledby="kpiLayoutTitle" hidden><div class="tb-kpi-budget-head"><h3 id="kpiLayoutTitle">${t.title}</h3><div class="tb-kpi-edit-actions"><button type="button" class="kpi-input" data-kpi-layout-reset>${t.restore}</button><button type="button" class="kpi-input" data-kpi-layout-close>${t.done}</button></div></div><p class="muted">${t.hint}</p><div class="tb-kpi-settings" data-kpi-settings></div><p class="tb-kpi-sr-only" role="status"></p></section>`;
}

function kpiBudgetAttributes({ remaining, budget } = {}) {
  if (!Number.isFinite(remaining) || (remaining >= 0 && !(budget > 0))) return '';
  const ratio = remaining < 0 ? 0 : remaining / budget;
  const tone = ratio >= .60 ? 'healthy' : ratio > .30 ? 'watch' : ratio >= .10 ? 'low' : 'critical';
  return ` data-budget-tone="${tone}"`;
}

export function renderKpiBudgetPeriods(periods = [], { language = 'fr', todayDetailsHtml = '' } = {}) {
  const t = kpiLayoutLabels(language);
  const locale = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES' }[language] || 'fr-FR';
  const f = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
  const amount = (value, currency) => value == null ? '—' : f.format(value) + ' ' + defaultEsc(currency);
  const [uncategorized, noSubcategory, assets] = {
    fr: ['Sans catégorie', 'Sans sous-catégorie', 'Patrimoine'],
    en: ['Uncategorized', 'No subcategory', 'Assets'],
    es: ['Sin categoría', 'Sin subcategoría', 'Patrimonio'],
  }[language] || ['Sans catégorie', 'Sans sous-catégorie', 'Patrimoine'];
  return periods.map(period => {
    const { id, label, range, budget, used, remaining, currency, categories, missing } = period;
    const breakdown = categories.map(group => {
      const name = group.label === true ? assets : group.label || uncategorized;
      const line = (label, value) => `<span>${defaultEsc(label)}</span><b>${amount(value, group.currency)}</b>`;
      return `<details class="tb-kpi-category"><summary>${line(name, group.amount)}</summary>${group.children.map(sub => `<div class="tb-kpi-spend-row">${line(sub.label || noSubcategory, sub.amount)}</div>`).join('')}</details>`;
    }).join('');
    const detail = id === 'today' ? (todayDetailsHtml || t.noSpending) : (breakdown || t.noSpending);
    const pct = budget > 0 ? Math.min(100, Math.max(0, 100 * used / budget)) : 0;
    const share = budget > 0 && Number.isFinite(remaining) ? ` · ${percent.format(remaining / budget)}` : '';
    return `<article class="tb-kpi-budget-period"${kpiBudgetAttributes(period)}${kpiCardAttributes(id, label, defaultEsc)}><div class="tb-kpi-budget-head"><div><h4>${defaultEsc(label)}</h4><div class="muted tb-kpi-budget-date">${defaultEsc(range)}</div></div><div class="tb-kpi-available"><strong>${amount(remaining, currency)}</strong><span class="muted">${t.available}${share}</span></div></div>${budget == null ? `<p class="muted tb-kpi-budget-date">${missing.length ? t.fx + ' : ' + defaultEsc(missing.join(', ')) : t.empty}</p>` : `<progress aria-label="${t.spending}" max="100" value="${pct}"></progress><div class="tb-kpi-budget-legend muted"><span>${t.spending} <b>${amount(used, currency)}</b></span><span>${t.budget} <b>${amount(budget, currency)}</b></span></div>`}<details class="tb-kpi-spend-detail"><summary>${t.details}</summary>${detail}</details></article>`;
  }).join('');
}
