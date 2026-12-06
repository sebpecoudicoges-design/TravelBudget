import { cardNetworks, cardNetworkName, cardNetworkMark, normalizeCardNetwork } from './walletCardNetwork.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function defaultEsc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ESC[char]);
}

function fallbackT(key, vars) {
  let out = String(key || '');
  if (vars && typeof vars === 'object') {
    Object.keys(vars).forEach((name) => {
      out = out.replaceAll(`{${name}}`, String(vars[name]));
    });
  }
  return out;
}

function renderWalletTypeOptions({
  selected = '',
  labels = {},
  esc = defaultEsc,
} = {}) {
  const value = String(selected || '').toLowerCase();
  const opts = [
    ['cash', labels.cash || 'Espèces (cash)'],
    ['bank', labels.bank || 'Banque (bank)'],
    ['card', labels.card || 'Carte (card)'],
    ['savings', labels.savings || 'Épargne (savings)'],
    ['other', labels.other || 'Autre (other)'],
  ];
  return opts.map(([key, label]) => `<option value="${esc(key)}"${value === key ? ' selected' : ''}>${esc(label)}</option>`).join('');
}

export function renderDashboardOnboardingPanel({
  rows = [],
  done = 0,
  total = 0,
  t = fallbackT,
  esc = defaultEsc,
} = {}) {
  const tr = typeof t === 'function' ? t : fallbackT;
  const list = Array.isArray(rows) ? rows : [];
  const rowTotal = Number(total) || list.length;
  const rowDone = Number(done) || list.filter((row) => row?.ok).length;

  return `
    <div class="tb-ob-head">
      <div>
        <div class="muted tb-ob-sub">${esc(tr('onboarding.subtitle'))}</div>
        <div class="pill tb-ob-progress">${esc(tr('onboarding.progress', { done: rowDone, total: rowTotal }))}</div>
      </div>
      <div class="tb-ob-actions">
        <button class="btn primary" type="button" data-dashboard-action="guided-tour" data-dashboard-tour="dashboard">${esc(tr('onboarding.action.guide'))}</button>
        <button class="btn" type="button" data-dashboard-action="hide-onboarding">${esc(tr('onboarding.hide'))}</button>
      </div>
    </div>
    <div class="tb-ob-grid">
      ${list.map((row) => {
        const isOk = !!row?.ok;
        return `
        <div class="tb-ob-step ${isOk ? 'is-ok' : 'is-pending'}">
          <div class="tb-ob-row">
            <span class="tb-ob-icon">${isOk ? '&#10003;' : '&bull;'}</span>
            <div class="tb-ob-body">
              <div class="tb-ob-title">${esc(row?.text || '')}</div>
              ${isOk ? '' : `<button class="btn tb-ob-btn" type="button" data-dashboard-action="${esc(row?.actionKey || row?.action || '')}">${esc(row?.label || '')}</button>`}
            </div>
          </div>
        </div>`;
      }).join('')}
    </div>
    <div class="muted tb-ob-tip">${esc(tr('onboarding.tip'))}</div>
  `;
}

export function renderWalletEmptyState({
  t = fallbackT,
  esc = defaultEsc,
} = {}) {
  const tr = typeof t === 'function' ? t : fallbackT;
  return `
    <b>${esc(tr('wallet.empty.title'))}</b><br/>
    ${esc(tr('wallet.empty.body'))}
  `;
}

export function renderWalletQuickOnboarding({
  t = fallbackT,
  esc = defaultEsc,
} = {}) {
  const tr = typeof t === 'function' ? t : fallbackT;
  return `
    <div class="tb-ob-head">
      <div class="tb-ob-title">${esc(tr('onboarding.title'))}</div>
      <div class="tb-ob-actions">
        <button class="btn" type="button" data-dashboard-action="open-settings">${esc(tr('nav.settings'))}</button>
        <button class="btn" type="button" data-dashboard-action="open-help">${esc(tr('nav.help'))}</button>
      </div>
    </div>
    <div class="muted tb-ob-mini">
      <div>${esc(tr('onboarding.step.wallet'))}</div>
      <div>${esc(tr('onboarding.step.period'))}</div>
      <div>${esc(tr('onboarding.step.tx'))}</div>
      <div class="tb-ob-tipline">${esc(tr('onboarding.tip'))}</div>
    </div>
  `;
}

export const walletFilterTypes = ['all', 'bank', 'cash', 'savings', 'card', 'other'];

export function walletFilterType(wallet) {
  const type = String(wallet?.type || '').trim().toLowerCase();
  return walletFilterTypes.slice(1).includes(type) ? type : 'other';
}

export function walletMatchesFilter(wallet, filter) {
  if (filter === 'archived') return wallet?.archived === true;
  return wallet?.archived !== true && (filter === 'all' || walletFilterType(wallet) === filter);
}

const walletDisplayFilters = [...walletFilterTypes, 'archived'];
const walletIcons = {
  plus:'<path d="M12 5v14M5 12h14"/>', minus:'<path d="M5 12h14"/>',
  check:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="m8 12 2.5 2.5L16 9"/>',
  dots:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  edit:'<path d="m15 5 4 4M5 19l4-1 11-11-4-4L5 14z"/>',
  adjust:'<path d="M5 8h14M5 16h14M9 6v4m6 4v4"/>',
  archive:'<rect x="4" y="4" width="16" height="4" rx="1"/><path d="M6 8v11h12V8m-9 5h6"/>',
  restore:'<path d="M5 9h10a5 5 0 1 1-5 5m-5-5 4-4m-4 4 4 4"/>',
  delete:'<path d="M4 6h16m-10-3h4m4 3-1 14H7L6 6m4 4v6m4-6v6"/>',
  wallet:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M21 10h-5a2 2 0 0 0 0 4h5"/>',
};
function walletIcon(name) {
  return `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${walletIcons[name]}</svg>`;
}

export function walletAvailableAmounts(wallet, effectiveBalance) {
  const balance = Number(effectiveBalance ?? wallet?.balance) || 0;
  const configured = Number(wallet?.blockedBalance ?? wallet?.blocked_balance);
  const blocked = walletFilterType(wallet) === 'savings' && Number.isFinite(configured)
    ? Math.min(Math.max(0, balance), Math.max(0, configured)) : 0;
  return { balance, blocked, available: balance - blocked };
}

export function reorderVisibleWallets(wallets, visibleIds, movedId, direction) {
  const all = wallets.map(w => String(w.id));
  const visible = new Set(visibleIds);
  const ordered = all.filter(id=>visible.has(id));
  const i = ordered.indexOf(movedId), j = i + direction;
  if (i < 0 || j < 0 || j >= ordered.length || Math.abs(direction) !== 1) return null;
  [ordered[i],ordered[j]] = [ordered[j],ordered[i]];
  let cursor = 0;
  return all.map(id=>visible.has(id)?ordered[cursor++]:id);
}

export function renderWalletControls({ filter='all', arranging=false, t=fallbackT, esc=defaultEsc }={}) {
  return `<label class="tb-wallet-filter"><span>${esc(t('wallet.filter.label'))}</span>
    <select class="kpi-input" data-wallet-filter aria-label="${esc(t('wallet.filter.label'))}">
      ${walletDisplayFilters.map(k=>`<option value="${k}"${k===filter?' selected':''}>${esc(t(k==='all'?'wallet.filter.active':'wallet.filter.'+k))}</option>`).join('')}
    </select></label>
    <button type="button" class="btn tb-wallet-arrange" data-dashboard-action="arrange-wallets" aria-pressed="${arranging}"><svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" aria-hidden="true"><path d="M2 5h4m3 0h5M2 11h7m3 0h2"/><circle cx="7.5" cy="5" r="1.5"/><circle cx="10.5" cy="11" r="1.5"/></svg><span>${esc(t(arranging?'wallet.order.done':'wallet.order.customize'))}</span></button>`;
}

export function renderWalletActions({
  hasActiveWallet = false,
  missingTypeCount = 0,
  group = "all",
  t = fallbackT,
  esc = defaultEsc,
} = {}) {
  const tr = typeof t === 'function' ? t : fallbackT;
  const label = (key, fallback) => { const value = tr(key); return value && value !== key ? value : fallback; };
  const missing = Number(missingTypeCount) || 0;
  const create = `<button class="btn tb-wallet-create" type="button" data-dashboard-action="create-wallet">${esc(label('wallet.action.add_short', '+ Wallet'))}</button>
  <button class="btn tb-wallet-transaction" type="button" data-dashboard-action="add-transaction"${hasActiveWallet ? '' : ` disabled title="${esc(tr('transactions.action.wallet_required'))}"`}>${esc(label('transactions.action.add_short', '+ Transaction'))}</button>
  <button class="btn tb-wallet-transfer" type="button" data-dashboard-action="internal-transfer"><span aria-hidden="true">↔</span> ${esc(tr('transactions.action.internal_transfer'))}</button>`;
  const tools = `${missing > 0 ? `<button class="btn" type="button" data-dashboard-action="fix-wallet-types">⚙ Corriger types (${esc(String(missing))})</button>` : ''}`;
  return group === 'create' ? create : group === 'tools' ? tools : create + tools;
}

export function getWalletDialogStyles() {
  return `
      .tb-dlg-backdrop{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;}
      .tb-dlg{background:var(--panel);color:var(--text);border-radius:14px;max-width:520px;width:100%;box-shadow:0 10px 40px rgba(0,0,0,.25);overflow:hidden;border:1px solid var(--border);}
      .tb-dlg-h{padding:14px 16px;border-bottom:1px solid var(--border);font-weight:800;}
      .tb-dlg-b{padding:16px;}
      .tb-dlg-row{margin-bottom:12px;}
      .tb-dlg-row label{display:block;font-size:12px;color:var(--muted);font-weight:800;letter-spacing:.2px;margin-bottom:6px;}
      .tb-dlg-row input,.tb-dlg-row select{width:100%;padding:10px 12px;border:1px solid var(--border);border-radius:10px;outline:none;background:var(--panel2);color:var(--text);}
      .tb-dlg-row .hint{font-size:12px;color:var(--muted);margin-top:6px;}
      .tb-dlg:has([data-wallet-card-network]:not([hidden])){display:flex;flex-direction:column;max-height:calc(100dvh - 32px);}
      .tb-dlg:has([data-wallet-card-network]:not([hidden])) .tb-dlg-b{overflow:auto;}
      .tb-network-select summary,.tb-network-select button{display:flex;align-items:center;gap:8px;box-sizing:border-box;width:100%;min-height:42px;padding:6px 10px;border:1px solid var(--border);border-radius:9px;background:var(--panel2);color:var(--text);font:inherit;text-align:left;cursor:pointer;}
      .tb-network-select summary::after{content:"⌄";margin-left:auto;}
      .tb-network-select[open] summary::after{content:"⌃";}
      .tb-network-list{display:grid;gap:4px;margin-top:5px;}
      .tb-network-list button[aria-pressed="true"]{border-color:var(--accent);}
      .tb-dlg-f{display:flex;gap:10px;justify-content:flex-end;padding:14px 16px;border-top:1px solid var(--border);}
      .tb-dlg-btn{padding:10px 14px;border-radius:10px;border:1px solid var(--border);background:var(--panel2);color:var(--text);cursor:pointer;font-weight:800;}
      .tb-dlg-btn.primary{background:var(--accent);color:#fff;border-color:var(--accent);}
      .tb-dlg-err{color:var(--bad);font-size:12px;margin-top:8px;display:none;}
    `;
}

export function renderWalletCard({
  wallet = {},
  isBase = false,
  today = '',
  budgetToday = 0,
  daily: _daily = 1,
  baseCurrency = 'EUR',
  balance = '',
  availability = null,
  reorder = null,
  recentHtml = '',
  archived = false,
  barPct = 0,
  t = fallbackT,
  esc = defaultEsc,
} = {}) {
  const tr = typeof t === 'function' ? t : fallbackT;
  const id = String(wallet?.id || '');
  const name = String(wallet?.name || '');
  const currency = String(wallet?.currency || baseCurrency || '');
  const base = String(baseCurrency || currency || 'EUR').toUpperCase();
  const pct = Math.max(0, Math.min(100, Number(barPct) || 0));
  const isCard = walletFilterType(wallet) === 'card';
  const network = isCard ? normalizeCardNetwork(wallet.cardNetwork) : null;
  const networkName = cardNetworkName(network);
  const arrows = reorder ? `<div class="tb-wallet-order-tools" role="group" aria-label="${esc(tr('wallet.order.customize'))}">
    ${[-1, 1].map(dir=>`<button type="button" class="kpi-input tb-kpi-move" data-wallet-action="move"
      data-wallet-id="${esc(id)}" data-direction="${dir}"
      aria-label="${esc(tr(dir<0?'wallet.order.up':'wallet.order.down')+' : '+name)}"
      ${(dir<0?!reorder.up:!reorder.down)?'disabled':''}>${dir<0?'↑':'↓'}</button>`).join('')}
    </div>` : '';
  const action = (actionKey, icon, label, cls = '', isArchive = false) => `
    <button class="btn${cls ? ' '+cls : ''}" type="button" data-wallet-${isArchive ? 'archive-' : ''}action="${actionKey}" data-wallet-id="${esc(id)}">
      ${walletIcon(icon)} <span>${esc(tr(label))}</span></button>`;
  const manage = `<details class="tb-wallet-manage">
    <summary aria-label="${esc(tr('wallet.action.manage')+' : '+name)}">${walletIcon('dots')}</summary>
    <div class="tb-wallet-manage-panel">
      ${action('edit','edit','wallet.action.edit')}
      ${archived ? '' : action('adjust','adjust','wallet.action.adjust')}
      ${archived ? action('unarchive','restore','wallet.action.unarchive','tb-wallet-archive-btn',true)
        : action('archive','archive','wallet.action.archive','tb-wallet-archive-btn',true)}
      ${action('delete','delete','wallet.action.delete','tb-wallet-delete-btn')}
    </div>
  </details>`;
  const actionButtons = `${archived ? '' : action('tx-expense','minus','wallet.action.expense_short','tb-wallet-spend')
    + action('tx-income','plus','wallet.action.income_short','tb-wallet-income')}
    ${action('journal','check','wallet.action.journal','tb-wallet-reconcile')}`;

  return `
    <div class="tb-wallet-card-layout">
      <div class="tb-wallet-card-head">
        <span class="tb-wallet-identity-icon">${isCard ? cardNetworkMark(network) : walletIcon('wallet')}</span>
        <div class="tb-wallet-card-identity">
          <h3>${esc(name)} (${esc(currency)}) ${archived ? `<span class="pill">${esc(tr('wallet.archived'))}</span>` : ''}</h3>
          ${isCard ? `<p class="muted">${esc(tr('wallet.card.type'))}${networkName ? ' · '+esc(networkName) : ''}</p>` : ''}
        </div>
        ${manage}
      </div>
      <div class="tb-wallet-card-main">
        <p class="tb-wallet-current"><span class="muted">${esc(tr('wallet.balance'))}</span><strong>${esc(balance)}</strong></p>
        ${availability ? `<p class="tb-wallet-availability muted">${esc(tr('wallet.available'))} : <strong>${esc(availability.available)}</strong> · ${esc(tr('wallet.blocked'))} : ${esc(availability.blocked)}</p>` : ''}
        ${arrows}
      </div>
      <div class="tb-wallet-action-col">${actionButtons}</div>
      <div class="tb-wallet-detail-stack">
        <div class="tb-wallet-recent-block">
          <div class="tb-wallet-recent-heading">${esc(tr('wallet.recent.title'))}</div>
          ${recentHtml || `<div class="muted" style="font-size:12px;">${esc(tr('wallet.recent.empty'))}</div>`}
        </div>
        <div class="tb-wallet-budget-indicator">
          ${isBase
            ? `<p class="muted">${esc(tr('wallet.today_budget', { date: today }))} <strong>${esc((Number(budgetToday) || 0).toFixed(2))} ${esc(base)}</strong></p>
               <div class="bar"><div style="width:${pct.toFixed(0)}%;"></div></div>
               <div class="muted">${esc(tr('wallet.budget_level'))}</div>`
            : `<p class="muted">${esc(tr('wallet.daily_budget_base', { currency: base }))}</p>`}
        </div>
      </div>
    </div>`;
}

export function renderWalletRecentTransactions({
  rows = [],
  t = fallbackT,
  lang = 'fr',
  fmtMoney = (amount, currency) => `${amount} ${currency || ''}`.trim(),
  esc = defaultEsc,
} = {}) {
  const tr = typeof t === 'function' ? t : fallbackT;
  const format = typeof fmtMoney === 'function' ? fmtMoney : ((amount, currency) => `${amount} ${currency || ''}`.trim());
  const list = Array.isArray(rows) ? rows : [];
  const isEn = String(lang || '').toLowerCase().startsWith('en');
  if (!list.length) {
    return `<div class="muted" style="font-size:12px;">${esc(tr('wallet.recent.empty'))}</div>`;
  }

  return list.map((row) => {
    const tx = row?.tx || {};
    const type = String(tx?.type || '').toLowerCase();
    const sign = type === 'expense' ? '-' : '+';
    const statusColor = row?.isFutureSoon
      ? 'rgba(59,130,246,.12)'
      : (row?.isPaid ? 'rgba(16,185,129,.12)' : 'rgba(245,158,11,.14)');
    const statusBorder = row?.isFutureSoon
      ? 'rgba(59,130,246,.35)'
      : (row?.isPaid ? 'rgba(16,185,129,.35)' : 'rgba(245,158,11,.38)');
    const statusText = row?.isFutureSoon
      ? (isEn ? 'Upcoming' : 'A venir')
      : (row?.isPaid ? tr('wallet.recent.paid') : tr('wallet.recent.unpaid'));
    const warningText = isEn ? '! Overdraft risk' : '! Risque de decouvert';
    const warningTitle = isEn ? 'Overdraft risk' : 'Risque de decouvert';
    const warningChip = row?.isFutureSoon && row?.projectedNegative
      ? `<span title="${esc(warningTitle)}" class="tb-wallet-tx-warning">${esc(warningText)}</span>`
      : '';
    const label = String(tx?.label || tx?.category || 'Transaction');
    const date = String(row?.date || '');
    const amount = `${sign}${format(Math.abs(Number(tx?.amount) || 0), tx?.currency || '')}`;
    const amountColor = type === 'expense' ? '#b42335' : '#047857';
    const id = String(tx.id ?? '');
    const tag = id ? 'button' : 'div';
    const action = id
      ? ` type="button" data-wallet-tx-id="${esc(id)}" aria-haspopup="dialog" title="${isEn ? 'Open transaction' : 'Ouvrir la transaction'}"`
      : '';
    return `
      <${tag} class="tb-wallet-recent-row"${action}>
        <span class="tb-wallet-tx-info">
          <span class="tb-wallet-tx-label">${esc(label)}</span>
          <span class="muted tb-wallet-tx-date">${esc(date)} - <span class="tb-wallet-tx-status" style="border-color:${statusBorder};background:${statusColor};">${esc(statusText)}</span></span>
        </span>
        <span class="tb-wallet-tx-amount" style="color:${amountColor};">${esc(amount)}${warningChip}</span>
      </${tag}>
    `;
  }).join('');
}

function walletRecentTxDate(tx) {
  return String(tx?.dateStart || tx?.date_start || tx?.budgetDateStart || tx?.budget_date_start || '').slice(0, 10);
}

function addDaysISO(iso, days, toISODate) {
  const d = new Date(`${String(iso || '').slice(0, 10)}T12:00:00`);
  if (!Number.isFinite(d.getTime())) return String(iso || '').slice(0, 10);
  d.setDate(d.getDate() + (Number(days) || 0));
  return typeof toISODate === 'function' ? toISODate(d) : d.toISOString().slice(0, 10);
}

export function walletRecentTxTouchesWallet(tx, { isTripBudgetShare } = {}) {
  if (!tx) return false;
  if (tx.isInternal || tx.is_internal) return false;
  try {
    if (typeof isTripBudgetShare === 'function' && isTripBudgetShare(tx)) return false;
  } catch (_) {}
  const internalTransferId = tx.internalTransferId || tx.internal_transfer_id || null;
  const budgetOnlyInternalTransferFee =
    !!internalTransferId &&
    String(tx.type || '').toLowerCase() === 'expense' &&
    (tx.payNow === false || tx.pay_now === false) &&
    (tx.outOfBudget === false || tx.out_of_budget === false) &&
    (tx.affectsBudget === true || tx.affects_budget === true);
  return !budgetOnlyInternalTransferFee;
}

export function prepareWalletRecentTransactions({
  walletId,
  wallets = [],
  transactions = [],
  activeTravelId = null,
  today,
  getWalletEffectiveBalance,
  isTripBudgetShare,
  toISODate,
} = {}) {
  const wid = String(walletId || '');
  const todayIso = String(today || (typeof toISODate === 'function' ? toISODate(new Date()) : new Date().toISOString().slice(0, 10))).slice(0, 10);
  const maxFutureDate = addDaysISO(todayIso, 7, toISODate);
  const wallet = (Array.isArray(wallets) ? wallets : []).find((w) => String(w?.id || '') === wid);
  let projectedFutureBalance = Number(
    typeof getWalletEffectiveBalance === 'function'
      ? getWalletEffectiveBalance(walletId)
      : wallet?.balance
  ) || 0;

  return (Array.isArray(transactions) ? transactions : [])
    .filter((tx) => String(tx?.walletId || tx?.wallet_id || '') === wid)
    .filter((tx) => (tx?.travelId || tx?.travel_id || null) === activeTravelId)
    .filter((tx) => walletRecentTxTouchesWallet(tx, { isTripBudgetShare }))
    .map((tx) => {
      const date = walletRecentTxDate(tx);
      const isPaid = tx?.payNow !== false;
      const isFutureSoon = !!date && date > todayIso && date <= maxFutureDate;
      const isPastUnpaid = !!date && date <= todayIso && !isPaid;
      return { tx, date, isPaid, isFutureSoon, isPastUnpaid };
    })
    .filter((row) => !!row.date && (row.date <= todayIso || row.isFutureSoon))
    .sort((a, b) => {
      const pa = a.isFutureSoon ? 0 : (a.isPastUnpaid ? 1 : 2);
      const pb = b.isFutureSoon ? 0 : (b.isPastUnpaid ? 1 : 2);
      if (pa !== pb) return pa - pb;
      if (a.isFutureSoon || a.isPastUnpaid) {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
      } else if (a.date !== b.date) {
        return b.date.localeCompare(a.date);
      }
      return String(a.tx?.label || '').localeCompare(String(b.tx?.label || ''));
    })
    .slice(0, 5)
    .map((row) => {
      if (!row.isFutureSoon) return row;
      const type = String(row.tx?.type || '').toLowerCase();
      const amount = Math.abs(Number(row.tx?.amount) || 0);
      projectedFutureBalance += type === 'expense' ? -amount : amount;
      return { ...row, projectedNegative: projectedFutureBalance < 0 };
    });
}

export function renderDailyBudgetControls({
  viewStartISO = '',
  viewEndISO = '',
  t = fallbackT,
  esc = defaultEsc,
} = {}) {
  const tr = typeof t === 'function' ? t : fallbackT;
  return `
    <div class="tb-daily-budget-toolbar">
      <div class="tb-daily-budget-nav" aria-label="Navigation hebdomadaire">
        <button class="btn" id="db-prev">← ${esc(tr('common.previous'))}</button>
        <button class="btn" id="db-today">${esc(tr('kpi.today'))}</button>
        <button class="btn" id="db-next">${esc(tr('common.next'))} →</button>
      </div>
      <div class="tb-daily-budget-range">
        <span class="muted" style="font-size:12px;">${esc(tr('dashboard.daily.display'))} :</span>
        <select class="input" id="db-mode" style="min-width:170px;">
          <option value="segment">${esc(tr('dashboard.daily.current_period'))}</option>
          <option value="voyage">${esc(tr('analysis.period.all_trip'))}</option>
        </select>
        <span class="muted" style="font-size:12px;">${esc(viewStartISO)} &rarr; ${esc(viewEndISO)}</span>
      </div>
    </div>
  `;
}

export function renderDailyBudgetDay({
  date = '',
  budget = 0,
  budgetClassName = '',
  used = 0,
  daily = 0,
  baseCurrency = 'EUR',
  details = [],
  t = fallbackT,
  esc = defaultEsc,
} = {}) {
  const tr = typeof t === 'function' ? t : fallbackT;
  const base = String(baseCurrency || 'EUR').toUpperCase();
  const detailRows = Array.isArray(details) ? details : [];
  const netUsed = Number(used) || 0;
  return `
    <div class="top">
      <div><strong>${esc(date)}</strong></div>
      <div class="pill ${esc(budgetClassName)}"><span class="dot"></span>${esc((Number(budget) || 0).toFixed(0))} ${esc(base)}</div>
    </div>
    <div class="row" style="margin-top:8px;color:var(--tb-muted);font-size:12px;justify-content:space-between">
      <div>${esc(tr('dashboard.daily.used'))} : <b class="pill ${netUsed < 0 ? 'good' : netUsed > 0 ? 'bad' : ''}">${netUsed < 0 ? '+' : netUsed > 0 ? '−' : ''}${esc(Math.abs(netUsed).toFixed(0))} ${esc(base)}</b></div>
      <div>${esc(tr('dashboard.daily.target'))} : <b>${esc((Number(daily) || 0).toFixed(0))} ${esc(base)}</b></div>
    </div>
    ${detailRows.length
      ? `<div class="details">${detailRows.map((item) => `&bull; ${esc(item?.label || '')} : ${esc((Number(item?.amountBase) || 0).toFixed(0))} ${esc(item?.baseCurrency || base)}`).join('<br>')}</div>`
      : `<div class="details">${esc(tr('dashboard.daily.no_allocation'))}</div>`}
  `;
}

function renderSavingsLockField({id, amount=0, labels, esc}) {
  return `<div class="tb-dlg-row" data-wallet-savings-lock hidden>
    <label for="${id}">${esc(labels.blocked || 'Montant bloqué')}</label>
    <input id="${id}" data-wallet-locked-balance type="text" inputmode="decimal" value="${esc(amount)}" />
    <div class="hint">${esc(labels.blockedHint || 'Dans la devise du Wallet. Le montant bloqué fait partie du solde, mais n’est pas disponible. Si une partie est débloquée, indique le montant encore bloqué. Si tout est débloqué, saisis 0.')}</div>
    </div>`;
}

function renderCardNetworkField({ id, value, labels, esc }) {
  const selected = normalizeCardNetwork(value) || '';
  const label = labels.cardNetwork || 'Réseau de paiement (facultatif)';
  const option = (network) => `${cardNetworkMark(network)}<span>${esc(cardNetworkName(network) || (network === 'other' ? (labels.cardOther || 'Autre') : (labels.cardUnknown || 'Non renseigné')))}</span>`;
  return `<div class="tb-dlg-row" data-wallet-card-network hidden>
    <label id="${id}-label">${esc(label)}</label>
    <details class="tb-network-select">
      <summary aria-labelledby="${id}-label ${id}-value" id="${id}-value">${option(selected)}</summary>
      <div class="tb-network-list">${['', ...cardNetworks].map((network) =>
        `<button type="button" data-card-network="${network}" aria-pressed="${selected === network}">${option(network)}</button>`).join('')}</div>
    </details>
  </div>`;
}

export function renderWalletCreateDialog({
  labels = {},
  currencyCodes = [],
  defaultCurrency = 'EUR',
  esc = defaultEsc,
} = {}) {
  const normalizeCode = (value) => String(value || '').trim().toUpperCase();
  const isCode = (code) => /^[A-Z]{3}$/.test(code);
  const base = normalizeCode(defaultCurrency);
  const selected = isCode(base) ? base : 'EUR';
  const codes = [...new Set(['EUR', selected, ...currencyCodes.map(normalizeCode).filter(isCode)])].sort();
  return `
      <div class="tb-dlg" role="dialog" aria-modal="true" aria-label="${esc(labels.title || 'Créer un wallet')}">
        <div class="tb-dlg-h">${esc(labels.title || 'Créer un wallet')}</div>
        <div class="tb-dlg-b">
          <div class="tb-dlg-row">
            <label for="tbWName">${esc(labels.name || 'Nom')}</label>
            <input id="tbWName" type="text" placeholder="${esc(labels.namePlaceholder || 'ex: Cash (THB), Banque EUR')}" />
          </div>
          <div class="tb-dlg-row">
            <label for="tbWCur">${esc(labels.currency || 'Devise')}</label>
            <select id="tbWCur">
              ${codes.map((code) => `<option value="${esc(code)}"${code === selected ? ' selected' : ''}>${esc(code)}</option>`).join('')}
            </select>
          </div>
          <div class="tb-dlg-row">
            <label for="tbWType">${esc(labels.type || 'Type')}</label>
            <select id="tbWType">
              ${renderWalletTypeOptions({ labels: labels.typeOptions, esc })}
            </select>
            <div class="hint">${esc(labels.typeHint || 'Le type sert au calcul du KPI Cash et du runway.')}</div>
          </div>
          <div class="tb-dlg-row">
            <label for="tbWBal">${esc(labels.balance || 'Solde initial')}</label>
            <input id="tbWBal" type="text" inputmode="decimal" placeholder="0" value="0" />
          </div>
          ${renderSavingsLockField({id:"tbWBlocked",labels,esc})}
          ${renderCardNetworkField({id:"tbWCard",labels,esc})}
          <div id="tbWErr" class="tb-dlg-err"></div>
        </div>
        <div class="tb-dlg-f">
          <button class="tb-dlg-btn" id="tbWCancel" type="button">${esc(labels.cancel || 'Annuler')}</button>
          <button class="tb-dlg-btn primary" id="tbWCreate" type="button">${esc(labels.create || 'Créer')}</button>
        </div>
      </div>
    `;
}

export function renderWalletEditDialog({
  wallet = {},
  labels = {},
  esc = defaultEsc,
} = {}) {
  const type = String(wallet?.type || 'other').toLowerCase();
  return `
      <div class="tb-dlg-h">${esc(labels.title || 'Modifier wallet')}</div>
      <div class="tb-dlg-b">
        <div class="tb-dlg-row">
          <label for="tbWEditName">${esc(labels.name || 'Nom')}</label>
          <input id="tbWEditName" type="text" value="${esc(wallet?.name || '')}" />
        </div>

        <div class="tb-dlg-row">
          <label for="tbWEditCur">${esc(labels.currency || 'Devise')}</label>
          <input id="tbWEditCur" type="text" value="${esc(wallet?.currency || '')}" disabled />
          <div class="hint">${esc(labels.currencyLocked || "La devise n'est pas modifiable ici.")}</div>
        </div>

        <div class="tb-dlg-row">
          <label for="tbWEditType">${esc(labels.type || 'Type')}</label>
          <select id="tbWEditType">
            ${renderWalletTypeOptions({ selected: type, labels: labels.typeOptions, esc })}
          </select>
        </div>
        ${renderSavingsLockField({id:"tbWEditBlocked",amount:wallet.blockedBalance??0,labels,esc})}
        ${renderCardNetworkField({id:"tbWEditCard",value:wallet.cardNetwork,labels,esc})}
      </div>
      <div class="tb-dlg-f">
        <button class="tb-dlg-btn" id="tbWEditCancel">${esc(labels.cancel || 'Annuler')}</button>
        <button class="tb-dlg-btn primary" id="tbWEditOk">${esc(labels.save || 'Enregistrer')}</button>
      </div>
    `;
}

export function renderWalletTypesFixDialog({
  wallets = [],
  labels = {},
  inferType = () => 'other',
  typeLabel = (value) => value,
  esc = defaultEsc,
} = {}) {
  const list = Array.isArray(wallets) ? wallets : [];
  const rowsHtml = list.map((wallet) => {
    const suggested = String(inferType(wallet?.name) || 'other').toLowerCase();
    return `
      <div class="tb-dlg-row" style="display:grid; grid-template-columns: 1fr 170px; gap:10px; align-items:center;">
        <div>
          <div style="font-weight:700;">${esc(wallet?.name || '')}</div>
          <div class="hint">${esc(wallet?.currency || '')} &bull; ${esc(labels.suggestion || 'suggestion')} : <b>${esc(typeLabel(suggested))}</b></div>
        </div>
        <select data-wid="${esc(wallet?.id || '')}">
          ${renderWalletTypeOptions({ selected: suggested, labels: labels.typeOptions, esc })}
        </select>
      </div>
    `;
  }).join('');

  return `
    <div class="tb-dlg-h">${esc(labels.title || 'Corriger les types de wallets')}</div>
    <div class="tb-dlg-b">
      <div class="hint" style="margin-bottom:12px;">
        ${esc(labels.intro || 'On a détecté des wallets sans type. Sélectionne le bon type puis applique.')}
      </div>
      ${rowsHtml}
    </div>
    <div class="tb-dlg-f">
      <button class="tb-dlg-btn" id="tbWFixCancel">${esc(labels.cancel || 'Annuler')}</button>
      <button class="tb-dlg-btn primary" id="tbWFixApply">${esc(labels.apply || 'Appliquer')}</button>
    </div>
  `;
}
