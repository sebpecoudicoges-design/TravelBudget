import { reconcileLegacyHalfShareSale } from '../../core/assetRules.js';
import { depreciationSchedule, closeDepreciationAtSale } from '../../core/assetDepreciation.js';

function defaultEsc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderPortfolioSummary({
  summary = {},
  investments,
  money,
  tr,
  t,
  esc = defaultEsc,
} = {}) {
  const translate = typeof tr === 'function' ? tr : (key) => key;
  const fmt = typeof money === 'function' ? money : (value, currency) => `${Math.round(Number(value || 0))} ${currency || ''}`.trim();
  const lang = typeof t === 'function' ? t : (fr) => fr;
  const currency = summary.currency || 'EUR';
  const missing = Array.isArray(summary.missingCurrencies) ? summary.missingCurrencies : [];
  const consolidated = investments !== undefined;
  const unavailable = lang('Non disponible', 'Unavailable');
  const combined = Number.isFinite(investments) && Number.isFinite(summary.totalOwned) && !missing.length
    ? fmt(summary.totalOwned + investments, currency) : unavailable;
  return `<div class="tb-assets-summary">
    <div class="tb-assets-summary-card primary">
      <small>${esc(consolidated ? lang('Ton patrimoine hors trésorerie', 'Your assets excluding cash') : translate('assets.summary.your_total'))}</small>
      <strong>${esc(consolidated ? combined : fmt(summary.totalOwned, currency))}</strong>
    </div>
    ${consolidated ? `<div class="tb-assets-summary-card">
      <small>${esc(lang('Ta part des biens du budget', 'Your share of budget property'))}</small><strong>${esc(fmt(summary.totalOwned, currency))}</strong>
    </div><div class="tb-assets-summary-card">
      <small>${esc(lang('Placements financiers (nets si renseignés)', 'Investments (net when configured)'))}</small><strong>${esc(Number.isFinite(investments) ? fmt(investments, currency) : unavailable)}</strong>
    </div>` : ''}
    <div class="tb-assets-summary-card">
      <small>${esc(consolidated ? lang('Valeur totale des biens', 'Total property value') : translate('assets.summary.total_assets'))}</small>
      <strong>${esc(fmt(summary.totalCurrent, currency))}</strong>
    </div>
    <div class="tb-assets-summary-card">
      <small>${esc(translate('assets.summary.estimated_depreciation'))}</small>
      <strong class="depr">-${esc(fmt(summary.totalDepreciation, currency))}</strong>
    </div>
    <div class="tb-assets-summary-card">
      <small>${esc(translate('assets.summary.active_assets'))}</small>
      <strong>${esc(summary.count || 0)}</strong>
    </div>
    ${missing.length ? `<div class="tb-assets-summary-note">${esc(lang('Conversion manquante pour : ', 'Missing conversion for: '))}${esc(missing.join(', '))}. ${esc(lang('Le total consolidé ne peut pas être calculé.', 'The consolidated total cannot be calculated.'))}</div>` : ''}
  </div>`;
}

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function rowsForAsset(assetOrId, rows = []) {
  const id = typeof assetOrId === 'object' ? assetOrId?.id : assetOrId;
  return (rows || []).filter((row) => String(row?.asset_id) === String(id));
}

function minePercent(rows = []) {
  const me = rows.find((row) => /toi|moi/i.test(String(row?.display_name || '')) || row?.is_me);
  return num(me?.ownership_percent ?? rows[0]?.ownership_percent ?? 100, 100);
}

function totalPercent(rows = []) {
  return Math.round(rows.reduce((sum, row) => sum + num(row?.ownership_percent, 0), 0) * 100) / 100;
}

function personalOwner(rows, userId) {
  const matching = rows.filter(r => userId && String(r.user_id || '') === String(userId));
  const named = matching.length ? matching : rows.filter(r => r.is_me || /^(moi|toi|me|you)$/i.test(String(r.display_name || '').trim()));
  return named.length === 1 ? named[0] : null;
}

export function isPersonalAssetExit(asset, owners, events, userId) {
  const me = personalOwner(rowsForAsset(asset, owners), userId);
  return !!me && me.ownership_percent != null && Number(me.ownership_percent) === 0 &&
    rowsForAsset(asset, events).some(event => String(event.from_owner_id) === String(me.id) && Number(event.percent) > 0);
}

// A full sale keeps the pre-sale owner percentages. Reverse earlier movements
// to recover the opening share; proceeds and share purchases are separate flows.
export function realizedAssetSale(asset, owners = [], events = [], userId = '') {
  const me = personalOwner(rowsForAsset(asset, owners), userId);
  if (!me || asset.purchase_value == null || !Number.isFinite(Number(asset.purchase_value)) || Number(asset.purchase_value) < 0) return null;
  const mine = id => id != null && String(id) === String(me.id);
  let initial = Number(me.ownership_percent);
  if (!Number.isFinite(initial) || initial < 0 || initial > 100) return null;
  const validPct = p => Number.isFinite(p) && p > 0 && p <= 100;
  const saleRows = rowsForAsset(asset, events);
  const legacy = reconcileLegacyHalfShareSale(asset, me, owners, saleRows);
  if (legacy) {
    const cost = Math.round(Number(asset.purchase_value) * legacy.percent) / 100;
    return { cost, received: legacy.proceeds, amount: Math.round((legacy.proceeds - cost) * 100) / 100 };
  }
  const exits = saleRows.filter(e => e.event_type === 'sell_share' && e.to_owner_id == null && mine(e.from_owner_id));
  if (exits.length !== (initial > 0 ? 1 : 0) || (exits[0] && Math.abs(Number(exits[0].percent) - initial) > 0.01)) return null;
  let received = 0, addedCost = 0;
  const basisCurrency = String(asset.currency || '').toUpperCase();
  if (!basisCurrency) return null;
  for (const e of saleRows) {
    const outgoing = mine(e.from_owner_id), incoming = mine(e.to_owner_id);
    if (!outgoing && !incoming) continue;
    const pct = Number(e.percent);
    if (!validPct(pct) || outgoing && incoming || !['sell_share', 'buy_share', 'transfer_share'].includes(e.event_type)) return null;
    if (e !== exits[0]) initial += outgoing ? pct : -pct;
    if (e.event_type === 'transfer_share') {
      if (Number(e.amount || 0) !== 0) return null; // monetary meaning of a generic transfer is unknown
      continue;
    }
    const amount = Number(e.amount);
    if (e.amount == null || !Number.isFinite(amount) || amount < 0 || String(e.currency || '').toUpperCase() !== basisCurrency) return null;
    if (outgoing) received += amount;
    else addedCost += amount;
  }
  if (initial < -0.005 || initial > 100.005) return null;
  const cost = Math.round((Number(asset.purchase_value) * Math.max(0, initial) / 100 + addedCost) * 100) / 100;
  return { cost, received, amount: Math.round((received - cost) * 100) / 100 };
}

export function realizedAssetBookSale(asset, owners, events, userId, sale, valueAt) {
  if (!sale) return null;
  const me = personalOwner(rowsForAsset(asset, owners), userId);
  if (!me) return null;
  const ownEvents = rowsForAsset(asset,events).filter(e => String(e.from_owner_id) === String(me.id) || String(e.to_owner_id) === String(me.id));
  const legacy = reconcileLegacyHalfShareSale(asset, me, owners, events);
  if (legacy) {
    const schedule = depreciationSchedule(asset, legacy.percent / 100);
    if (!schedule) return null;
    const accumulated = closeDepreciationAtSale(schedule, asset, legacy.date).at(-1)?.cumulative ?? 0;
    const bookValue = Math.round((sale.cost - accumulated) * 100) / 100;
    return { bookValue, amount: Math.round((sale.received - bookValue) * 100) / 100 };
  }
  if (typeof valueAt !== 'function' || ownEvents.length !== 1) return null; // cost and depreciation attribution across movements are unverified
  const e = ownEvents[0];
  const date = String(e.event_date || '').slice(0,10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < String(asset.purchase_date || '') || !['sell_share','buy_share'].includes(e.event_type)) return null;
  const value = valueAt(asset,date) * Number(e.percent) / 100;
  if (!Number.isFinite(value) || value < 0) return null;
  const bookValue = Math.round(value * 100) / 100;
  return { bookValue, amount: Math.round((sale.received-bookValue) * 100) / 100 };
}

function defaultMoney(value, currency) {
  return `${Math.round(num(value, 0))} ${currency || ''}`.trim();
}

export function renderAssetCard({
  asset = {},
  owners = [],
  events = [],
  eventsComplete = true,
  documentLinks = [],
  userId = '',
  computeCurrentValue,
  computeDepreciationProgress,
  computeOwnedValue,
  monthlyBudgetAmount,
  money = defaultMoney,
  tr = (key) => key,
  t = (fr) => fr,
  esc = defaultEsc,
  icon = () => '',
  label = () => tr('assets.type.other'),
  eventLabel = (type) => type,
} = {}) {
  const current = typeof computeCurrentValue === 'function' ? computeCurrentValue(asset) : num(asset.current_value ?? asset.purchase_value, 0);
  const progress = typeof computeDepreciationProgress === 'function' ? computeDepreciationProgress(asset) : { ratio: 0 };
  const pctLoss = asset.purchase_value ? Math.round(((num(asset.purchase_value, 0) - current) / num(asset.purchase_value, 1)) * 100) : 0;
  const lossAmount = Math.max(0, num(asset.purchase_value, 0) - current);
  const assetOwners = rowsForAsset(asset, owners);
  const ownPct = minePercent(assetOwners);
  const ownValue = typeof computeOwnedValue === 'function' ? computeOwnedValue(asset, ownPct) : current * ownPct / 100;
  const width = Math.max(0, Math.min(100, Math.round(num(progress.ratio, 0) * 100)));
  const monthlyCost = typeof monthlyBudgetAmount === 'function'
    ? monthlyBudgetAmount(asset, owners)
    : (asset.depreciation_months ? ((num(asset.purchase_value, 0) - num(asset.residual_value, 0)) / num(asset.depreciation_months, 1)) * ownPct / 100 : 0);
  const depreciationStatus = width >= 100 ? tr('assets.card.depreciated') : tr('assets.card.depreciating');
  const total = totalPercent(assetOwners);
  const warning = assetOwners.length && Math.abs(total - 100) > 0.01
    ? `<span class="tb-asset-owner-warning">Total parts : ${esc(total)}%</span>`
    : '';
  const recent = rowsForAsset(asset, events).slice(0, 2);
  const docsCount = rowsForAsset(asset, documentLinks).length;
  const docsButton = `<button type="button" data-tb-asset-docs="${esc(asset.id)}">${esc(tr('assets.links.action'))} (${docsCount})</button>`;
  const budgetStatus = asset.include_in_budget !== false
    ? t('Budget: amortissement inclus', 'Budget: depreciation included')
    : t('Budget: amortissement exclu', 'Budget: depreciation excluded');
  const sold = String(asset.status || '').toLowerCase() === 'sold' || isPersonalAssetExit(asset, owners, events, userId);
  if (sold) {
    const sale = eventsComplete ? realizedAssetSale(asset, owners, events, userId) : null;
    const book = realizedAssetBookSale(asset, owners, events, userId, sale, computeCurrentValue);
    const amount = sale?.amount;
    return `<section class="tb-asset-card" data-asset-id="${esc(asset.id)}">
      <div class="tb-asset-top"><div><div class="tb-asset-kicker">${esc(t('Cession terminée', 'Disposal completed'))}</div><h3>${icon(asset.asset_type)} ${esc(asset.name)}</h3><p>${esc(tr('assets.card.purchased_on'))} ${esc(asset.purchase_date)}</p></div><span>${esc(label(asset.asset_type))}</span></div>
      <div class="tb-asset-pnl"><span>${esc(t('Gain ou perte par rapport à ta mise', 'Gain or loss versus your cost'))}</span><strong class="${sale ? amount >= 0 ? 'pos' : 'neg' : ''}">${sale ? (amount > 0 ? '+' : '') + esc(money(amount, asset.currency)) : esc(t('À vérifier', 'Needs review'))}</strong></div>
      <div class="tb-asset-pnl"><span>${esc(t('Résultat de cession après amortissement', 'Disposal result after depreciation'))}</span><strong>${book ? (book.amount > 0 ? '+' : '') + esc(money(book.amount, asset.currency)) : esc(t('À vérifier', 'Needs review'))}</strong></div>
      ${book ? `<p>${esc(t('Valeur comptable à la date de cession', 'Book value on disposal date'))} : ${esc(money(book.bookValue,asset.currency))}</p>` : ''}
      ${book && sale ? `<p>${esc(t('Amortissement cumulé à la cession', 'Accumulated depreciation at disposal'))} : ${esc(money(Math.round((sale.cost - book.bookValue) * 100) / 100, asset.currency))}</p>` : ''}
      ${sale ? `<div class="tb-asset-facts"><span>${esc(t('Ta mise totale', 'Your total cost'))} : ${esc(money(sale.cost,asset.currency))}</span><span>${esc(t('Tes ventes encaissées ou déclarées', 'Your recorded proceeds'))} : ${esc(money(sale.received,asset.currency))}</span></div>` : ''}
      <div class="tb-asset-events">${rowsForAsset(asset,events).map(e => `<span>${esc(e.event_date || '')} · ${esc(eventLabel(e.event_type))} · ${esc(num(e.percent,0))}% · ${esc(money(e.amount,e.currency || asset.currency))}${e.note ? ' · ' + esc(e.note) : ''}</span>`).join('')}</div>
      <div class="tb-asset-actions">${docsButton}</div>
    </section>`;
  }

  return `<section class="tb-asset-card" data-asset-id="${esc(asset.id)}">
    <div class="tb-asset-top"><div><div class="tb-asset-kicker">${esc(tr('assets.card.kicker'))}</div><h3>${icon(asset.asset_type)} ${esc(asset.name)}</h3><p>${esc(tr('assets.card.purchased_on'))} ${esc(asset.purchase_date)}</p></div><span>${esc(label(asset.asset_type))}</span></div>
    <div class="tb-asset-metrics"><div class="tb-asset-primary"><small>${esc(tr('assets.card.your_value'))}</small><strong>${esc(money(ownValue, asset.currency))}</strong><em>${ownPct}% ${esc(tr('assets.card.of_asset'))}</em></div><div>
      <small>${esc(tr('assets.card.current_value'))}</small>
      <strong>${esc(money(current, asset.currency))}</strong>
      <em class="depr">${esc(tr('assets.card.depreciation'))} : -${esc(money(lossAmount, asset.currency))} · -${pctLoss}%</em>
    </div></div>
    <div class="tb-asset-facts">
      <span>${esc(tr('assets.card.purchase'))} : <strong>${esc(money(asset.purchase_value, asset.currency))}</strong></span>
      <span>${esc(tr('assets.card.residual_value'))} : <strong>${esc(money(asset.residual_value, asset.currency))}</strong></span>
      <span>${esc(t('Coût budget mensuel', 'Monthly budget cost'))} : <strong>${esc(money(monthlyCost, asset.currency))}/${esc(tr('assets.card.month'))}</strong></span>
      <span class="${asset.include_in_budget !== false ? 'done' : ''}">${esc(budgetStatus)}</span>
      <span class="${width >= 100 ? 'done' : ''}">${esc(depreciationStatus)}</span>
    </div>
    <div class="tb-asset-progress"><div><small>${esc(tr('assets.card.amortization'))}</small><small>${width >= 100 ? esc(tr('assets.card.floor_reached')) : width + '% ' + esc(tr('assets.card.used'))}</small></div><b><i style="width:${width}%"></i></b></div>
    <div class="tb-asset-chart" id="asset-chart-${esc(asset.id)}"></div>
    <div class="tb-asset-owners">${assetOwners.length ? assetOwners.map((row) => `<span>${esc(row.display_name)} · ${num(row.ownership_percent, 0)}%</span>`).join('') : `<span>${esc(tr('assets.card.ownership_missing'))}</span>`}${warning}</div>
    ${recent.length ? `<div class="tb-asset-events">${recent.map((event) => `<span>${esc(event.event_date || '')} · ${esc(eventLabel(event.event_type))} · ${esc(num(event.percent, 0))}%</span>`).join('')}</div>` : ''}
    <div class="tb-asset-actions">
      <div class="tb-asset-action-group"><span>${esc(tr('assets.group.value'))}</span><button type="button" class="primary" data-tb-asset-edit="${esc(asset.id)}">${esc(tr('assets.action.depreciation_settings'))}</button></div>
      <div class="tb-asset-action-group"><span>${esc(tr('assets.group.ownership'))}</span><button type="button" data-tb-asset-owners="${esc(asset.id)}">${esc(tr('assets.action.owners'))}</button><button type="button" data-tb-asset-transfer="${esc(asset.id)}">${esc(tr('assets.action.buy_sell'))}</button><button type="button" data-tb-asset-sell="${esc(asset.id)}">${esc(tr('assets.action.sell_asset'))}</button></div>
      <div class="tb-asset-action-group"><span>${esc(tr('assets.group.records'))}</span>${docsButton}</div>
      <div class="tb-asset-action-group tb-asset-action-group--danger"><span>${esc(tr('assets.group.lifecycle'))}</span><button type="button" class="danger" data-tb-asset-archive="${esc(asset.id)}">${esc(tr('assets.action.archive'))}</button></div>
    </div>
  </section>`;
}

export function assetModalSpec({
  key,
  title,
  subtitle,
  formAttrs,
  contentHTML,
  submitLabel,
  extraActionsHTML = '',
  closeLabel = '',
  size = 'lg',
  tr = (keyName) => keyName,
  esc = defaultEsc,
} = {}) {
  const formId = `tb-asset-${key}-form`;
  return {
    title,
    subtitle,
    size,
    formId,
    contentHTML: `<form id="${formId}" ${formAttrs}>${contentHTML}</form>`,
    actionsHTML: `${extraActionsHTML}<button class="btn" type="button" data-tb-asset-close>${esc(closeLabel || tr('documents.action.cancel'))}</button>${submitLabel ? `<button class="btn primary" type="submit" data-tb-asset-submit form="${formId}">${esc(submitLabel)}</button>` : ''}`,
  };
}

export function renderAssetEditorModalSpec({
  mode = 'create',
  asset = {},
  today = () => new Date().toISOString().slice(0, 10),
  tr = (keyName) => keyName,
  t = (fr) => fr,
  esc = defaultEsc,
} = {}) {
  const now = today();
  const a = {
    name: '',
    asset_type: 'car',
    purchase_value: '',
    residual_value: 0,
    currency: 'EUR',
    purchase_date: now,
    depreciation_months: 36,
    include_in_budget: true,
    budget_method: 'linear',
    budget_start_date: now,
    budget_day: Number(now.slice(8, 10)),
    ...asset,
  };
  const isEdit = mode === 'edit';
  return assetModalSpec({
    key: 'editor',
    title: isEdit ? tr('assets.modal.edit_title') : tr('assets.modal.add_title'),
    subtitle: t('Valeur, amortissement et budget.', 'Value, depreciation and budget.'),
    formAttrs: `data-tb-asset-form="${isEdit ? 'edit' : 'create'}" ${isEdit ? `data-asset-id="${esc(a.id)}"` : ''}`,
    submitLabel: isEdit ? tr('documents.action.save') : tr('assets.action.create_asset'),
    tr,
    esc,
    contentHTML: `<div class="tb-asset-form-grid">
      <label>${esc(tr('assets.form.name'))}<input name="name" required placeholder="Toyota X-Trail" value="${esc(a.name)}"></label>
      <label>${esc(tr('assets.form.type'))}<select name="asset_type"><option value="car" ${a.asset_type === 'car' ? 'selected' : ''}>${esc(tr('assets.type.car'))}</option><option value="real_estate" ${a.asset_type === 'real_estate' ? 'selected' : ''}>${esc(tr('assets.type.real_estate'))}</option><option value="equipment" ${a.asset_type === 'equipment' ? 'selected' : ''}>${esc(tr('assets.type.equipment'))}</option><option value="other" ${a.asset_type === 'other' ? 'selected' : ''}>${esc(tr('assets.type.other'))}</option></select></label>
      <label>${esc(tr('assets.form.purchase_value'))}<input name="purchase_value" required type="number" min="0" step="0.01" placeholder="5000" value="${esc(a.purchase_value)}"></label>
      <label>${esc(tr('assets.form.residual_value'))}<input name="residual_value" type="number" min="0" step="0.01" value="${esc(a.residual_value)}"></label>
      <label>${esc(tr('assets.form.currency'))}<input name="currency" required maxlength="3" value="${esc(a.currency || 'EUR')}"></label>
      <label>${esc(tr('assets.form.purchase_date'))}<input name="purchase_date" required type="date" value="${esc(a.purchase_date || now)}"></label>
      <label>${esc(tr('assets.form.depreciation_months'))}<input name="depreciation_months" required type="number" min="1" step="1" value="${esc(a.depreciation_months || 36)}"></label>
      ${isEdit ? '' : `<label>${esc(tr('assets.form.your_share'))}<input name="ownership_percent" required type="number" min="0" max="100" step="0.01" value="100"></label>`}
      <label class="tb-asset-check tb-asset-budget-toggle"><input name="include_in_budget" type="checkbox" ${a.include_in_budget !== false ? 'checked' : ''}><span><strong>${esc(tr('assets.form.budget_include'))}</strong><small>${esc(tr('assets.form.budget_include_hint'))}</small></span></label>
      <label>${esc(t('Mode de calcul', 'Calculation mode'))}<select name="budget_method"><option value="linear" ${a.budget_method !== 'manual' ? 'selected' : ''}>${esc(t('Amortissement linéaire', 'Linear depreciation'))}</option><option value="manual" ${a.budget_method === 'manual' ? 'selected' : ''}>${esc(t('Montant mensuel manuel', 'Manual monthly amount'))}</option></select></label>
      <label>${esc(t('Montant mensuel manuel', 'Manual monthly amount'))}<input name="monthly_budget_override" type="number" min="0" step="0.01" value="${esc(a.monthly_budget_override ?? '')}" placeholder="0.00"></label>
      <label>${esc(t('Début dans le budget', 'Budget start'))}<input name="budget_start_date" type="date" value="${esc(a.budget_start_date || a.purchase_date || now)}"></label>
      <label>${esc(t('Fin dans le budget', 'Budget end'))}<input name="budget_end_date" type="date" value="${esc(a.budget_end_date || '')}"></label>
      <label>${esc(t('Jour mensuel', 'Monthly day'))}<input name="budget_day" type="number" min="1" max="31" step="1" value="${esc(a.budget_day || Number(String(a.purchase_date || now).slice(8, 10)) || 1)}"></label>
    </div>
    <div class="tb-asset-modal-error" data-tb-asset-error role="alert" hidden></div>`,
  });
}

export function renderAssetOwnerRow(owner = {}, { tr = (keyName) => keyName, esc = defaultEsc } = {}) {
  return `<div class="tb-owner-row" data-owner-id="${esc(owner.id || '')}"><input name="owner_name" required placeholder="${esc(tr('assets.form.name'))}" value="${esc(owner.display_name || '')}"><input name="owner_percent" required type="number" min="0" max="100" step="0.01" value="${esc(owner.ownership_percent || 0)}"><button type="button" data-tb-owner-remove>x</button></div>`;
}

export function renderAssetOwnersModalSpec({
  asset = {},
  owners = [],
  tr = (keyName) => keyName,
  esc = defaultEsc,
} = {}) {
  const rows = rowsForAsset(asset, owners);
  return assetModalSpec({
    key: 'owners',
    title: tr('assets.owners.title'),
    subtitle: tr('assets.owners.total_hint', { name: asset.name }),
    formAttrs: `data-tb-asset-owners-form data-asset-id="${esc(asset.id)}"`,
    submitLabel: tr('assets.owners.save'),
    tr,
    esc,
    contentHTML: `<div class="tb-owner-list" data-tb-owner-list>${rows.map((owner) => renderAssetOwnerRow(owner, { tr, esc })).join('') || renderAssetOwnerRow({ id: '', display_name: tr('assets.owner.me'), ownership_percent: 100 }, { tr, esc })}</div><button type="button" class="tb-owner-add" data-tb-owner-add>${esc(tr('assets.owners.add'))}</button><div class="tb-owner-total" data-tb-owner-total></div><div class="tb-asset-modal-error" data-tb-asset-error role="alert" hidden></div>`,
  });
}

export function renderAssetTransferModalSpec({
  asset = {},
  owners = [],
  transactions = [],
  today = () => new Date().toISOString().slice(0, 10),
  tr = (keyName) => keyName,
  t = (fr) => fr,
  esc = defaultEsc,
  txLabel = (tx) => tx?.label || tx?.id || '',
} = {}) {
  const rows = rowsForAsset(asset, owners);
  const opts = rows.map((owner) => `<option value="${esc(owner.id)}">${esc(owner.display_name)} · ${num(owner.ownership_percent, 0)}%</option>`).join('');
  const txOpts = (transactions || []).map((tx) => `<option value="${esc(tx.id)}">${esc(txLabel(tx))}</option>`).join('');

  return assetModalSpec({
    key: 'transfer',
    title: tr('assets.transfer.title'),
    subtitle: tr('assets.transfer.body'),
    formAttrs: `data-tb-asset-transfer-form data-asset-id="${esc(asset.id)}"`,
    submitLabel: tr('assets.transfer.submit'),
    tr,
    esc,
    contentHTML: `<div class="tb-asset-form-grid">
        <label>${esc(tr('assets.form.type'))}
          <select name="event_type">
            <option value="transfer_share">${esc(tr('assets.event.transfer_share'))}</option>
            <option value="buy_share">${esc(tr('assets.event.buy_share'))}</option>
            <option value="sell_share">${esc(tr('assets.event.sell_share'))}</option>
          </select>
        </label>

        <label>${esc(tr('assets.transfer.date'))}
          <input name="event_date" type="date" required value="${esc(today())}">
        </label>

        <label>${esc(tr('assets.transfer.seller'))}
          <select name="from_owner_id" required>${opts}</select>
        </label>

        <label>${esc(tr('assets.transfer.buyer'))}
          <select name="to_owner_id" required>${opts}</select>
        </label>

        <label>${esc(tr('assets.transfer.percent'))}
          <input name="percent" required type="number" min="0.01" max="100" step="0.01" value="10">
        </label>

        <label>${esc(tr('assets.transfer.amount'))}
          <input name="amount" type="number" min="0" step="0.01" value="0">
          <small>${esc(t('Pour une vente, saisis le montant payé pour la part cédée. Un transfert sans paiement vaut 0.', 'For a sale, enter the price paid for the share transferred. Use 0 for a transfer without payment.'))}</small>
        </label>

        <label>${esc(tr('assets.form.currency'))}
          <input name="currency" maxlength="3" value="${esc(asset.currency || 'EUR')}">
        </label>

        <label>${esc(tr('assets.transfer.linked_transaction'))}
          <select name="linked_transaction_id">
            <option value="">${esc(tr('assets.transfer.no_linked_transaction'))}</option>
            ${txOpts}
          </select>
        </label>

        <label>Note
          <input name="note" placeholder="Rachat part voiture">
        </label>
      </div>

      <div class="tb-asset-modal-error" data-tb-asset-error role="alert" hidden></div>`,
  });
}

export function renderAssetSaleModalSpec({
  asset = {},
  transactions = [],
  today = () => new Date().toISOString().slice(0, 10),
  t = (fr) => fr,
  tr = (keyName) => keyName,
  esc = defaultEsc,
  txLabel = (tx) => tx?.label || tx?.id || '',
} = {}) {
  const txOpts = (transactions || []).map((tx) => `<option value="${esc(tx.id)}">${esc(txLabel(tx))}</option>`).join('');

  return assetModalSpec({
    key: 'sell',
    title: t("Vendre l’asset", 'Sell asset'),
    subtitle: t("Saisis le prix du bien entier, pas seulement ta part. Le bien passe dans l’historique des ventes. Aucun mouvement Wallet n’est créé.", 'Enter the price for the whole asset, not your share. The asset moves to Sold history and no cashflow is created.'),
    formAttrs: `data-tb-asset-sell-form data-asset-id="${esc(asset.id)}"`,
    submitLabel: t('Valider la vente', 'Confirm sale'),
    tr,
    esc,
    contentHTML: `<div class="tb-asset-form-grid">
        <label>${esc(t('Date de vente', 'Sale date'))}
          <input name="event_date" type="date" required value="${esc(today())}">
        </label>

        <label>${esc(t('Prix de vente total', 'Total sale price'))}
          <input name="amount" type="number" min="0" step="0.01" required value="0">
        </label>

        <label>${esc(t('Devise', 'Currency'))}
          <input name="currency" maxlength="3" required value="${esc(asset.currency || 'EUR')}">
        </label>

        <label>${esc(t('Transaction liée', 'Linked transaction'))}
          <select name="linked_transaction_id">
            <option value="">${esc(t('Aucune transaction liée', 'No linked transaction'))}</option>
            ${txOpts}
          </select>
        </label>

        <label>Note
          <input name="note" placeholder="${esc(t("Vente totale de l’asset", 'Full asset sale'))}">
        </label>
      </div>

      <div class="tb-asset-modal-error" data-tb-asset-error role="alert" hidden></div>`,
  });
}

function defaultDocNameLabel(doc) {
  return doc?.name || doc?.original_filename || 'Document';
}

function defaultDocLabel(doc) {
  if (!doc) return 'Document';
  return [doc.name || doc.original_filename || 'Document', Array.isArray(doc.tags) ? doc.tags.join(', ') : '', String(doc.created_at || '').slice(0, 10)].filter(Boolean).join(' · ');
}

function renderLinkedMovementsHtml(docId, txLinks = [], tripLinks = [], helpers = {}) {
  const {
    t = (fr) => fr,
    esc = defaultEsc,
    findTxById = () => null,
    findTripExpenseById = () => null,
    isTripLinkedTransaction = () => false,
    txDocLine = () => 'Transaction',
    tripDocLine = () => 'Trip',
  } = helpers;
  const normal = (txLinks || []).filter((link) => String(link.document_id || '') === String(docId));
  const trips = (tripLinks || []).filter((link) => String(link.document_id || '') === String(docId));

  if (!normal.length && !trips.length) {
    return `<div class="tb-asset-doc-linked-empty">${esc(t('Aucune transaction liée à ce document.', 'No transaction linked to this document.'))}</div>`;
  }

  return `<div class="tb-asset-doc-linked-tree">
    <strong>${esc(t('Transactions liées au document', 'Transactions linked to document'))}</strong>
    ${normal.map((link) => {
      const tx = findTxById(link.transaction_id);
      const isTripTx = isTripLinkedTransaction(tx);
      return `<div class="tb-asset-doc-linked-line">
    <span class="${isTripTx ? 'trip' : ''}">
      ${esc(isTripTx ? t('Transaction Trip', 'Trip transaction') : t('Transaction', 'Transaction'))}
    </span>
    <button type="button" data-tb-asset-open-tx="${esc(link.transaction_id)}">${esc(txDocLine(tx))}</button>
  </div>`;
    }).join('')}
    ${trips.map((link) => {
      const expense = findTripExpenseById(link.expense_id);
      return `<div class="tb-asset-doc-linked-line">
        <span class="trip">${esc(t('Transaction Trip', 'Trip transaction'))}</span>
        <button type="button" data-tb-asset-open-trip-expense="${esc(link.expense_id)}">${esc(tripDocLine(expense))}</button>
      </div>`;
    }).join('')}
  </div>`;
}

function renderAssetMovementLinksHtml({
  asset = {},
  movementLinks = [],
  transactions = [],
  tripExpenses = [],
  t = (fr) => fr,
  esc = defaultEsc,
  txDocLine = () => 'Transaction',
  tripDocLine = () => 'Trip',
} = {}) {
  const txById = new Map((transactions || []).map((tx) => [String(tx?.id || ''), tx]));
  const tripById = new Map((tripExpenses || []).map((expense) => [String(expense?.id || ''), expense]));
  const linked = (movementLinks || []).filter((link) => String(link?.asset_id || link?.assetId || '') === String(asset?.id || ''));
  const txOptions = (transactions || []).slice(0, 80).map((tx) => `<option value="${esc(tx.id)}">${esc(txDocLine(tx))}</option>`).join('');
  const tripOptions = (tripExpenses || []).slice(0, 80).map((expense) => `<option value="${esc(expense.id)}">${esc(tripDocLine(expense))}</option>`).join('');
  const relationOptions = (selected = 'purchase') => [
    ['purchase', t('Achat / prix initial', 'Purchase / initial price')],
    ['extra_cost', t('Dépense annexe', 'Extra cost')],
    ['maintenance', t('Maintenance', 'Maintenance')],
    ['insurance', t('Assurance', 'Insurance')],
    ['sale', t('Vente', 'Sale')],
    ['financing', t('Financement', 'Financing')],
    ['trip_expense', t('Dépense Trip', 'Trip expense')],
    ['other', t('Autre', 'Other')],
  ].map(([value, label]) => `<option value="${esc(value)}" ${String(selected) === value ? 'selected' : ''}>${esc(label)}</option>`).join('');

  return `<div class="tb-asset-movement-panel">
    <div class="tb-asset-movement-head">
      <strong>${esc(t('Transactions, dépenses annexes et Trip liés à l’asset', 'Transactions, extra costs and Trip linked to the asset'))}</strong>
      <span>${esc(t('Achat : à exclure du budget pour éviter le double comptage. Dépense annexe : à lier ici, mais elle reste une dépense normale et ne change pas l’amortissement.', 'Purchase: exclude from budget to avoid double counting. Extra cost: link it here, but it stays a normal expense and does not change depreciation.'))}</span>
    </div>

    <div class="tb-asset-movement-list">
      ${linked.length ? linked.map((link) => {
        const tx = txById.get(String(link.transaction_id || link.transactionId || ''));
        const trip = tripById.get(String(link.trip_expense_id || link.tripExpenseId || ''));
        const relation = String(link.relation_type || link.relationType || 'purchase');
        const excluded = !!(link.exclude_from_budget ?? link.excludeFromBudget);
        const txId = String(link.transaction_id || link.transactionId || tx?.id || '');
        const tripId = String(link.trip_expense_id || link.tripExpenseId || trip?.id || '');
        return `<div class="tb-asset-movement-row" data-tb-asset-movement-row="${esc(link.id || '')}">
          <div>
            <strong>${esc(t(relation === 'purchase' ? 'Achat asset' : relation === 'extra_cost' ? 'Dépense annexe' : relation === 'sale' ? 'Vente' : 'Mouvement asset', relation))}</strong>
            <span>${esc(tx ? txDocLine(tx) : trip ? tripDocLine(trip) : t('Mouvement introuvable', 'Movement not found'))}</span>
            ${excluded ? `<em>${esc(t('Sorti du budget pour éviter le double comptage.', 'Excluded from budget to avoid double counting.'))}</em>` : ''}
            <div class="tb-asset-movement-edit">
              <label>${esc(t('Nature', 'Type'))}<select data-tb-asset-link-relation>${relationOptions(relation)}</select></label>
              <label class="tb-asset-check"><input type="checkbox" data-tb-asset-link-exclude ${excluded ? 'checked' : ''}><span>${esc(t('Exclure cette transaction du budget', 'Exclude this transaction from budget'))}</span></label>
            </div>
          </div>
          <div class="tb-asset-movement-actions">
            ${txId ? `<button type="button" data-tb-asset-open-tx="${esc(txId)}">${esc(t('Modifier transaction', 'Edit transaction'))}</button>` : ''}
            ${tripId ? `<button type="button" data-tb-asset-open-trip-expense="${esc(tripId)}">${esc(t('Modifier Trip', 'Edit Trip'))}</button>` : ''}
            <button type="button" data-tb-asset-update-movement="${esc(link.id || '')}">${esc(t('Enregistrer lien', 'Save link'))}</button>
            <button type="button" data-tb-asset-unlink-movement="${esc(link.id || '')}">${esc(t('Délier', 'Unlink'))}</button>
          </div>
        </div>`;
      }).join('') : `<div class="tb-asset-doc-empty">${esc(t('Aucun mouvement lié à cet asset.', 'No movement linked to this asset.'))}</div>`}
    </div>

    <div class="tb-asset-form-grid" style="margin-top:14px;">
      <label>${esc(t('Type de lien', 'Link type'))}
        <select name="asset_movement_relation_type">
          ${relationOptions('purchase')}
        </select>
      </label>
      <label>${esc(t('Transaction wallet', 'Wallet transaction'))}
        <input name="asset_movement_transaction_search" data-tb-asset-movement-tx-search type="search" placeholder="${esc(t('Rechercher nom, montant, date, catégorie...', 'Search name, amount, date, category...'))}">
        <select name="asset_movement_transaction_id">
          <option value="">${esc(t('Aucune transaction', 'No transaction'))}</option>
          ${txOptions}
        </select>
      </label>
      <label>${esc(t('Dépense Trip', 'Trip expense'))}
        <input name="asset_movement_trip_search" data-tb-asset-movement-trip-search type="search" placeholder="${esc(t('Rechercher Trip, montant, date...', 'Search Trip, amount, date...'))}">
        <select name="asset_movement_trip_expense_id">
          <option value="">${esc(t('Aucune dépense Trip', 'No Trip expense'))}</option>
          ${tripOptions}
        </select>
      </label>
      <label class="tb-asset-check"><input name="asset_movement_exclude_budget" type="checkbox" checked><span>${esc(t('Sortir la transaction d’achat du budget', 'Exclude purchase transaction from budget'))}</span></label>
    </div>
    <button type="button" class="tb-asset-link-movement-btn" data-tb-asset-link-movement>${esc(t('Lier le mouvement', 'Link movement'))}</button>
  </div>`;
}

export function renderAssetDocumentsModalSpec({
  asset = {},
  docs = [],
  links = [],
  message = '',
  txLinks = [],
  tripLinks = [],
  assetTransactionLinks = [],
  transactions = [],
  tripExpenses = [],
  tr = (keyName) => keyName,
  t = (fr) => fr,
  esc = defaultEsc,
  docLabel = defaultDocLabel,
  docNameLabel = defaultDocNameLabel,
  findTxById,
  findTripExpenseById,
  isTripLinkedTransaction,
  txDocLine,
  tripDocLine,
} = {}) {
  const linkedIds = new Set((links || []).map((link) => String(link.document_id || '')));
  const candidates = (docs || []).filter((doc) => !linkedIds.has(String(doc.id || ''))).slice(0, 80);
  const linkedHelpers = { t, esc, findTxById, findTripExpenseById, isTripLinkedTransaction, txDocLine, tripDocLine };
  const movementsHtml = renderAssetMovementLinksHtml({
    asset,
    movementLinks: assetTransactionLinks,
    transactions,
    tripExpenses,
    t,
    esc,
    txDocLine,
    tripDocLine,
  });

  return assetModalSpec({
    key: 'documents',
    title: tr('assets.links.title'),
    subtitle: asset.name || 'Asset',
    size: 'lg',
    formAttrs: `data-tb-asset-docs-form data-asset-id="${esc(asset.id)}"`,
    closeLabel: tr('documents.action.close'),
    extraActionsHTML: `<button class="btn" type="button" data-tb-asset-doc-upload="${esc(asset.id)}">+ ${esc(t('Ajouter un document', 'Add document'))}</button>`,
    tr,
    esc,
    contentHTML: `${message ? `<div class="tb-asset-modal-error tb-asset-doc-message" data-tb-asset-doc-message>${esc(message)}</div>` : ''}

      <h4 class="tb-asset-link-heading"><span>1</span>${esc(tr('assets.links.movements'))}</h4>
      ${movementsHtml}

      <h4 class="tb-asset-link-heading"><span>2</span>${esc(tr('assets.links.documents'))}</h4>
      <div class="tb-asset-movement-head"><span>${esc(t('Justificatif sans effet budget direct.', 'Evidence has no direct budget effect.'))}</span></div>
      <div class="tb-asset-doc-list">
        ${(links || []).length ? links.map((link) => {
          const doc = (docs || []).find((item) => String(item.id || '') === String(link.document_id || ''));
          return `<div class="tb-asset-doc-row tree">
            <div>
              <strong>📄 ${esc(docNameLabel(doc))}</strong>
              <br>
              <span>${esc(t('Type', 'Type'))} : ${esc(tr(`documents.relation.${link.relation_type || 'proof'}`))}</span>
              ${renderLinkedMovementsHtml(link.document_id, txLinks, tripLinks, linkedHelpers)}
            </div>

            <div>
              <button type="button" data-tb-asset-open-doc="${esc(link.document_id)}">${esc(tr('assets.links.preview'))}</button>
              <button type="button" data-tb-asset-edit-doc="${esc(link.document_id)}">${esc(tr('assets.links.edit_details'))}</button>
              <button type="button" data-tb-asset-unlink-doc="${esc(link.id)}">${esc(t('Délier', 'Unlink'))}</button>
            </div>
          </div>`;
        }).join('') : `<div class="tb-asset-doc-empty">${esc(t('Aucun document lié.', 'No linked document.'))}</div>`}
      </div>

      <div class="tb-asset-form-grid tb-asset-link-form">
        <label>${esc(t('Ajouter un document existant', 'Add existing document'))}
          <select name="document_id" required>
            <option value="">${esc(t('Choisir un document', 'Choose a document'))}</option>
            ${candidates.map((doc) => `<option value="${esc(doc.id)}">${esc(docLabel(doc))}</option>`).join('')}
          </select>
        </label>

        <label>${esc(t('Relation', 'Relation'))}
          <select name="relation_type">
            <option value="invoice">${esc(tr('documents.relation.invoice'))}</option>
            <option value="receipt">${esc(tr('documents.relation.receipt'))}</option>
            <option value="warranty">${esc(tr('documents.relation.warranty'))}</option>
            <option value="proof" selected>${esc(tr('documents.relation.proof'))}</option>
            <option value="other">${esc(tr('documents.relation.other'))}</option>
          </select>
        </label>
      </div>

      <button class="btn primary" type="submit" data-tb-asset-submit>${esc(tr('assets.links.link_document'))}</button>

      <div class="tb-asset-modal-error" data-tb-asset-error role="alert" hidden></div>`,
  });
}
