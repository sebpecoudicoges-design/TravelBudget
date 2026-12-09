/* =========================
   Onboarding / Empty states
   ========================= */
function hideOnboardingPanel() {
  try { localStorage.setItem("tb_onboarding_hide_v1", "1"); } catch (_) {}
  const el = document.getElementById("onboarding-panel");
  if (el) el.style.display = "none";
}

let tbPendingAnnouncementTap = null;

async function _openNotificationAnnouncement(id) {
  const actor = window.sbUser?.id;
  if (!actor || document.body.classList.contains("tb-auth-visible")) return;
  try {
    if (!window.tbOpenRecipientAnnouncementDialog) await window.tbLoadLegacyDomain?.("inbox");
    if (window.sbUser?.id === actor) await window.tbOpenRecipientAnnouncementDialog?.(id);
  } catch (_) {}
}

function _flushDashboardAnnouncementTap() {
  const tap = tbPendingAnnouncementTap;
  if (!tap) return;
  const actor = window.sbUser?.id;
  if (Date.now() > tap.expires || (actor && tap.actor && tap.actor !== actor)) {
    tbPendingAnnouncementTap = null;
    return;
  }
  if (!actor || !document.getElementById("app-root")?.hasAttribute("data-tb-nav-ready")
    || document.body.classList.contains("tb-auth-visible")) return;
  tbPendingAnnouncementTap = null;
  if (tap.trip) {
    void window.tbOpenTripPushNotice?.(tap.trip);
  } else {
    if (typeof showView === "function") showView("inbox");
    void _openNotificationAnnouncement(tap.id);
  }
}

function _bindNativeAnnouncementTap() {
  const native = window.Capacitor;
  if (native?.getPlatform?.() !== "android" || window.__tbAnnouncementTapBound) return;
  const push = native.Plugins?.PushNotifications;
  if (!push?.addListener) return;
  window.__tbAnnouncementTapBound = true;
  const app = document.getElementById("app-root");
  const observer = app ? new MutationObserver(_flushDashboardAnnouncementTap) : null;
  observer?.observe(app, { attributes: true, attributeFilter: ["data-tb-nav-ready"] });
  const fail = () => { observer?.disconnect(); window.__tbAnnouncementTapBound = false; };
  try {
    const listen = push.addListener("pushNotificationActionPerformed", event => {
      const data = event?.notification?.data;
      if (data?.source === "trip_pilot") {
        tbPendingAnnouncementTap = {trip:data,actor:window.sbUser?.id || "",expires:Date.now()+90000};
        _flushDashboardAnnouncementTap();
        return;
      }
      if (data?.source !== "admin_announcement") return;
      // Use only the announcement UUID, never a sender-provided route or URL.
      const raw = event.notification.data.announcement_id;
      const id = typeof raw === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(raw) ? raw : null;
      tbPendingAnnouncementTap = { id, actor: window.sbUser?.id || "", expires: Date.now() + 90_000 };
      _flushDashboardAnnouncementTap();
    });
    Promise.resolve(listen).catch(fail);
  } catch (_) { fail(); }
}
try { _bindNativeAnnouncementTap(); } catch (_) {}

function _runDashboardAction(action, source) {
  if (action === "guided-tour" && typeof tbStartGuidedTour === "function") return tbStartGuidedTour({ mode: source?.getAttribute?.("data-dashboard-tour") || "dashboard" });
  if (action === "hide-onboarding") return hideOnboardingPanel();
  if (action === "open-budget" && typeof showView === "function") return showView("budget");
  if (action === "open-settings" && typeof showView === "function") return showView("settings");
  if (action === "open-help" && typeof showView === "function") return showView("help");
  if (action === "create-wallet") {
    if (typeof createWallet === "function") return createWallet();
    if (typeof showView === "function") return showView("dashboard");
  }
  if (action === "add-transaction" && state.wallets.some(w => w.archived !== true)) return openTxModal();
  if (action === "internal-transfer" && typeof openInternalTransferModal === "function") return openInternalTransferModal();
  if (action === "fix-wallet-types") return openWalletTypesFix();
  if (action === "arrange-wallets") {
    tbWalletArranging = !tbWalletArranging;
    renderWallets();
    document.querySelector('[data-dashboard-action="arrange-wallets"]')?.focus();
  }
}

function _bindDashboardActions(root) {
  if (!root) return;
  root.onclick = (event) => {
    const btn = event.target?.closest?.("[data-dashboard-action]");
    const action = btn?.getAttribute?.("data-dashboard-action");
    if (!action) return;
    _runDashboardAction(action, btn);
  };
}

function renderOnboardingPanel() {
  const panel = document.getElementById("onboarding-panel");
  const body = document.getElementById("onboarding-panel-body");
  if (!panel || !body) return;

  try {
    if (localStorage.getItem("tb_onboarding_hide_v1") === "1") {
      panel.style.display = "none";
      return;
    }
  } catch (_) {}

  const wallets = (window.state && Array.isArray(state.wallets)) ? state.wallets.filter(w => w?.archived !== true) : [];
  const txs = (window.state && Array.isArray(state.transactions))
    ? state.transactions.filter(t => (t.travelId || t.travel_id) === state.activeTravelId && !t?.isInternal && !t?.is_internal)
    : [];
  const hasSegments = !!(window.state && Array.isArray(state.segments) && state.segments.length);
  const hasSettings = !!(window.state && Array.isArray(state.settings) && state.settings.length);

  const rows = [
    { ok: hasSegments || hasSettings, text: tbT ? tbT("onboarding.step.period") : "Set trip and period.", actionKey: "open-budget", label: tbT ? tbT("onboarding.action.period") : "Set budget" },
    { ok: wallets.length > 0, text: tbT ? tbT("onboarding.step.wallet") : "Create a wallet.", actionKey: "create-wallet", label: tbT ? tbT("onboarding.action.wallet") : "Create wallet" },
    { ok: txs.length > 0, text: tbT ? tbT("onboarding.step.tx") : "Add a first transaction.", actionKey: "add-transaction", label: tbT ? tbT("onboarding.action.tx") : "Add transaction" }
  ];
  const done = rows.filter(r => r.ok).length;
  if (done === rows.length) {
    panel.style.display = "none";
    return;
  }

  panel.style.display = "block";
  panel.style.border = "1px solid rgba(37,99,235,.18)";
  panel.style.background = "linear-gradient(135deg, rgba(37,99,235,.08), rgba(14,165,233,.05))";
  panel.style.borderRadius = "20px";
  body.innerHTML = window.TBDashboardView?.renderDashboardOnboardingPanel?.({
    rows,
    done,
    total: rows.length,
    t: window.tbT || ((key, vars) => {
      if (key === "onboarding.subtitle") return "Set up the foundation in the right order.";
      if (key === "onboarding.progress") return `${vars?.done || 0}/${vars?.total || 0}`;
      if (key === "onboarding.action.guide") return "Guide";
      if (key === "onboarding.hide") return "Hide";
      if (key === "onboarding.tip") return "Need help? Click ?.";
      return key;
    }),
  }) || "";
  _bindDashboardActions(body);
}

/* =========================
   UX contextual help
   ========================= */
function _tbUxDismissedMap() {
  try {
    const key = (window.TB_CONST && TB_CONST.LS_KEYS && TB_CONST.LS_KEYS.ux_help_dismissed) || "travelbudget_ux_help_dismissed_v1";
    const raw = localStorage.getItem(key);
    const obj = raw ? JSON.parse(raw) : {};
    return (obj && typeof obj === "object") ? obj : {};
  } catch (_) { return {}; }
}
function _tbUxIsDismissed(id) {
  try { return !!_tbUxDismissedMap()[String(id || "")]; } catch (_) { return false; }
}
function _tbUxDismiss(id) {
  try {
    const key = (window.TB_CONST && TB_CONST.LS_KEYS && TB_CONST.LS_KEYS.ux_help_dismissed) || "travelbudget_ux_help_dismissed_v1";
    const map = _tbUxDismissedMap();
    map[String(id || "")] = 1;
    localStorage.setItem(key, JSON.stringify(map));
  } catch (_) {}
}
window.tbUxDismiss = window.tbUxDismiss || _tbUxDismiss;
window.tbUxIsDismissed = window.tbUxIsDismissed || _tbUxIsDismissed;

function _walletRecentTransactionsHTML(walletId, today, T) {
  const rows = window.TBDashboardView?.prepareWalletRecentTransactions?.({
    walletId,
    wallets: state?.wallets || [],
    transactions: state?.transactions || [],
    activeTravelId: state?.activeTravelId || null,
    today,
    getWalletEffectiveBalance: window.tbGetWalletEffectiveBalance,
    isTripBudgetShare: window.tbIsTripBudgetShare,
    toISODate: toLocalISODate,
  }) || [];

  if (!rows.length) {
    return window.TBDashboardView?.renderWalletRecentTransactions?.({ rows: [], t: T, esc: escapeHTML })
      || `<div class="muted" style="font-size:12px;">${T("wallet.recent.empty")}</div>`;
  }

  return window.TBDashboardView?.renderWalletRecentTransactions?.({
    rows,
    t: T,
    lang: (window.tbGetLang && window.tbGetLang()) || "fr",
    fmtMoney,
    esc: escapeHTML,
  }) || "";
}

async function _loadDashboardWalletRules() {
  try {
    if (typeof window.TBLoadDashboardWalletRules === "function") {
      await window.TBLoadDashboardWalletRules();
    }
  } catch (_) {}
}

async function _dashboardRequireOnline(reason) {
  const offline = (typeof window.tbShouldUseOfflineMode === "function")
    ? await window.tbShouldUseOfflineMode(`dashboard:${reason || "wallet"}`)
    : ((typeof window.tbIsOfflineMode === "function" && window.tbIsOfflineMode()) || (navigator && navigator.onLine === false));
  if (!offline) return true;
  const english = String((window.tbGetLang && window.tbGetLang()) || "fr").toLowerCase().startsWith("en");
  alert(english
    ? "Offline mode: reconnect before changing a wallet. Your current data remains available."
    : "Mode hors ligne : reconnecte-toi avant de modifier un wallet. Tes donnees actuelles restent disponibles.");
  return false;
}

/* =========================
   Dashboard render
   ========================= */
let tbWalletFilter = "all";
let tbWalletArranging = false;

function renderWallets() {
  const T = (window.tbT ? tbT : (k, vars) => {
    let s = String(k || "");
    if (vars && typeof vars === "object") Object.keys(vars).forEach((v) => { s = s.replaceAll(`{${v}}`, String(vars[v])); });
    return s;
  });
  // Sur certaines pages (reset/recovery), le DOM dashboard n'existe pas.
  const container = document.getElementById("wallets-container");
if (!container) return;

// Onboarding panel / empty states
renderOnboardingPanel();

const openWalletMenuId = container.querySelector(".tb-wallet-manage[open]")?.closest(".wallet-item")?.dataset.walletId;
container.innerHTML = "";

const allWallets = Array.isArray(state.wallets) ? state.wallets : [];
const walletView = window.TBDashboardView;
const missingType = allWallets.filter(w => !String(w?.type || "").trim());
const createHost = document.getElementById("wallets-create-actions");
const renderActions = group => window.TBDashboardView?.renderWalletActions?.({
  group, hasActiveWallet: allWallets.some(w => w.archived !== true), missingTypeCount: missingType.length, t: T, esc: escapeHTML,
}) || "";
if (createHost) {
  createHost.innerHTML = renderActions("create");
  _bindDashboardActions(createHost);
}
const actions = document.createElement("div");
actions.className = "tb-wallet-actions";
actions.style.display = "flex";
actions.style.gap = "10px";
actions.style.flexWrap = "wrap";
actions.style.marginBottom = "12px";
actions.innerHTML = renderActions(createHost ? "tools" : "all");
const listTools = document.createElement("div");
listTools.className = "tb-wallet-list-tools";
listTools.innerHTML = walletView?.renderWalletControls?.({filter:tbWalletFilter,arranging:tbWalletArranging,t:T,esc:escapeHTML}) || "";
actions.prepend(listTools);
container.appendChild(actions);
_bindDashboardActions(actions);
actions.querySelector("[data-wallet-filter]")?.addEventListener("change", (event) => {
  const next = event.target.value;
  tbWalletFilter = (next === "archived" || walletView?.walletFilterTypes?.includes(next)) ? next : "all";
  renderWallets();
  document.querySelector("[data-wallet-filter]")?.focus();
});
try { _bindNativeAnnouncementTap(); } catch (_) {}
queueMicrotask(_flushDashboardAnnouncementTap);
const kpiHost = document.getElementById("kpis-container");
if (kpiHost && typeof renderKpis === "function") {
  try { renderKpis(); } catch (_) {}
}
// If some wallets are missing a type, propose a guided fix (soft migration).
if (!allWallets.length) {
  const empty = document.createElement("div");
  empty.className = "hint";
  empty.style.padding = "10px";
  empty.style.border = "1px dashed rgba(0,0,0,.25)";
  empty.style.borderRadius = "10px";
  empty.style.background = "rgba(0,0,0,.02)";
  empty.innerHTML = window.TBDashboardView?.renderWalletEmptyState?.({ t: T }) || "";
  container.appendChild(empty);


}

  // Wallet cards follow the local order, optionally filtered by type.
  const listEl = document.createElement("div");
  listEl.id = "wallets-list";
  container.appendChild(listEl);

  const today = toLocalISODate(new Date());
  const infoToday = (typeof getDailyBudgetInfoForDate === "function") ? getDailyBudgetInfoForDate(today) : { remaining: getDailyBudgetForDate(today), daily: state?.period?.dailyBudgetBase || 1, baseCurrency: state?.period?.baseCurrency };
  const budgetToday = Number(infoToday.remaining) || 0;
  const daily = Number(infoToday.daily) || (state?.period?.dailyBudgetBase || 1);
  const base = String(infoToday.baseCurrency || state?.period?.baseCurrency || "EUR").toUpperCase();

  const orderAll = window.sortWalletsBySavedOrder?.(allWallets) || allWallets;
  const orderedWallets = orderAll.filter(w => walletView?.walletMatchesFilter?.(w,tbWalletFilter) ?? w.archived !== true);
  if (allWallets.length && !orderedWallets.length) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = T(tbWalletFilter === "archived" ? "wallet.filter.empty_archived" : "wallet.filter.empty");
    listEl.appendChild(empty);
  }
  const visibleIds = orderedWallets.map(w=>String(w.id));
  for (const [index,w] of orderedWallets.entries()) {
    const isBase = w.currency === base;
    const barPct = isBase ? Math.max(0, Math.min(100, (budgetToday / daily) * 100)) : 0;

    const effective = typeof window.tbGetWalletEffectiveBalance === "function" ? window.tbGetWalletEffectiveBalance(w.id) : w.balance;
    const available = walletView?.walletAvailableAmounts?.(w,effective);
    const div = document.createElement("div");
    div.className = "wallet wallet-item";
    div.dataset.walletId = w.id;
    div.innerHTML = window.TBDashboardView?.renderWalletCard?.({
      wallet: w,
      isBase,
      today,
      budgetToday,
      daily,
      baseCurrency: base,
      balance: fmtMoney(effective, w.currency),
      availability: available?.blocked > 0 ? {available:fmtMoney(available.available,w.currency),blocked:fmtMoney(available.blocked,w.currency)} : null,
      reorder: tbWalletArranging && orderedWallets.length>1 ? {up:index>0,down:index<orderedWallets.length-1} : null,
      recentHtml: _walletRecentTransactionsHTML(w.id, today, T),
      archived: !!w.archived,
      barPct,
      t: T,
    }) || "";
    if (w.id === openWalletMenuId) div.querySelector(".tb-wallet-manage")?.setAttribute("open", "");
    listEl.appendChild(div);
  }

  listEl.onkeydown = (event) => {
    const menu = event.target?.closest?.('.tb-wallet-manage[open]');
    if (event.key === "Escape" && menu) {
      menu.open = false;
      menu.querySelector("summary")?.focus();
    }
  };
  listEl.onclick = (event) => {
    const sourceMenu = event.target?.closest?.('.tb-wallet-manage');
    for (const menu of listEl.querySelectorAll('.tb-wallet-manage[open]')) {
      if (menu !== sourceMenu) menu.open = false;
    }
    const btn = event.target?.closest?.("[data-wallet-action],[data-wallet-archive-action],[data-wallet-tx-id]");
    if (!btn) return;
    if (sourceMenu?.open) {
      sourceMenu.open = false;
      sourceMenu.querySelector("summary")?.focus();
    }
    const txId = btn.getAttribute("data-wallet-tx-id");
    if (txId) return window.openTxEditModal?.(txId);
    const walletId = btn.getAttribute("data-wallet-id");
    const action = btn.getAttribute("data-wallet-action");
    const archiveAction = btn.getAttribute("data-wallet-archive-action");
    if (archiveAction === "archive") return archiveWallet(walletId);
    if (archiveAction === "unarchive") return unarchiveWallet(walletId);
    if (action === "tx-expense" && typeof openTxModal === "function") return openTxModal("expense", walletId);
    if (action === "tx-income" && typeof openTxModal === "function") return openTxModal("income", walletId);
    if (action === "move" && tbWalletArranging) {
      const direction = Number(btn.dataset.direction);
      const next = walletView?.reorderVisibleWallets?.(orderAll,visibleIds,String(walletId),direction);
      if (!next) return;
      if (!window.saveWalletOrderLocally?.(next)) return alert(T("wallet.order.save_error"));
      renderWallets();
      const card = [...document.querySelectorAll("#wallets-list .wallet-item")].find(el=>el.dataset.walletId===walletId);
      (card?.querySelector(`[data-wallet-action="move"][data-direction="${direction}"]:not(:disabled)`)
        || card?.querySelector('[data-wallet-action="move"]:not(:disabled)'))?.focus();
      return;
    }
    if (action === "edit") return editWallet(walletId);
    if (action === "journal") {
      return window.tbOpenWalletJournal(walletId, {
        client: typeof sb !== 'undefined' ? sb : window.sb,
        userId: typeof sbUser !== 'undefined' ? sbUser?.id : window.sbUser?.id,
      }).catch(error => alert(error?.message || String(error)));
    }
    if (action === "adjust" && typeof adjustWalletBalance === "function") return adjustWalletBalance(walletId);
    if (action === "delete") return deleteWallet(walletId);
  };

  // Notify reorder script (and any listeners) that wallets have been rendered.
  try { window.dispatchEvent(new CustomEvent("wallets:rendered")); } catch (_) {}
  try { if (window.tbBus && typeof tbBus.emit === "function") tbBus.emit("wallets:rendered", null); } catch (_) {}
}

let tbDailyBudgetLastDay = '';
let tbDailyBudgetRolloverTimer;

function refreshDailyBudgetForLocalDay() {
  const isDashboard = (typeof activeView === 'string' ? activeView : window.activeView || 'dashboard') === 'dashboard';
  if (!document.hidden && isDashboard && tbDailyBudgetLastDay
      && tbDailyBudgetLastDay !== toLocalISODate(new Date())) {
    renderDailyBudget();
    const p = state?.period;
    if (p?.renewalDays===30 && p.end && toLocalISODate(new Date())>p.end && navigator.onLine) {
      void refreshFromServer().catch(()=>{});
    }
  }
}

window.addEventListener('focus', refreshDailyBudgetForLocalDay);
document.addEventListener('visibilitychange', refreshDailyBudgetForLocalDay);

function renderDailyBudget() {
  const T = window.tbT || ((k) => k);
  const container = document.getElementById("daily-budget-container");
  if (!container) return; // page reset / dom partiel
  if (!window.TBDashboardDailyBudgetState?.loadDailyBudgetView) {
    try {
      window.TBLoadDashboardDailyBudgetState?.()
        ?.then(() => renderDailyBudget())
        ?.catch((error) => console.error("[TB][dashboard] daily budget state load failed", error));
    } catch (_) {}
    return;
  }
  container.innerHTML = "";

  const start = parseISODateOrNull(state?.period?.start);
  const end = parseISODateOrNull(state?.period?.end);
  if (!start || !end) return;

  // base currency can vary by segment; computed per-day.

  
  // --- Pagination / fenêtre glissante (7 jours) ---
  const periodStartISO = state?.period?.start;
  const periodEndISO = state?.period?.end;

  const todayISO = toLocalISODate(new Date());
  let segStartISO = periodStartISO;
  let segEndISO = periodEndISO;

  try {
    if (typeof getBudgetSegmentForDate === "function") {
      const seg = getBudgetSegmentForDate(todayISO);
      if (seg) {
        segStartISO = String(seg.start || seg.start_date || segStartISO);
        segEndISO = String(seg.end || seg.end_date || segEndISO);
      }
    }
  } catch (_) {}

  const dailyState = window.TBDashboardDailyBudgetState;
  tbDailyBudgetLastDay = todayISO;
  clearTimeout(tbDailyBudgetRolloverTimer);
  const localDayDelay = dailyState.millisecondsToNextDashboardDay?.(new Date());
  if (Number.isFinite(localDayDelay)) {
    tbDailyBudgetRolloverTimer = setTimeout(refreshDailyBudgetForLocalDay, localDayDelay + 30);
  }
  if (todayISO<periodStartISO || todayISO>periodEndISO) {
    const language=window.tbGetLang?.() || "fr";
    const text=(fr,en,es)=>language==="en"?en:language==="es"?es:fr;
    const hint=document.createElement("p");
    hint.className="muted";
    hint.textContent=todayISO>periodEndISO ? text("La période est terminée. Aucun budget n’est défini pour aujourd’hui.","This period has ended. There is no budget for today.","El periodo ha terminado. No hay presupuesto para hoy.") :
      text("La période n’a pas encore commencé.","This period has not started yet.","El periodo aún no ha comenzado.");
    const link=document.createElement("button");
    link.type="button";link.className="btn";
    link.textContent=text("Ouvrir Budget","Open Budget","Abrir Presupuesto");
    link.onclick=()=>window.showView?.("budget");
    container.append(hint,link);
    return;
  }
  const dailyBudgetWindowDays = dailyState?.DAILY_BUDGET_WINDOW_DAYS || 7;
  const addDays = (dateISO, delta) => dailyState?.addDashboardDays?.(dateISO, delta) || dateISO;
  const clampISO = (dateISO, minISO, maxISO) => dailyState?.clampDashboardISO?.(dateISO, minISO, maxISO) || dateISO;
  const parseISO = (dateISO) => (typeof parseISODateOrNull === "function" ? parseISODateOrNull(dateISO) : null);
  const saveView = (nextView) => dailyState?.saveDailyBudgetView?.({ ...nextView, anchorDay: todayISO });
  const saved = dailyState.loadDailyBudgetView();
  const view = dailyState.resolveDailyBudgetView?.(saved, {
    today: todayISO, periodStart: periodStartISO, periodEnd: periodEndISO,
    segmentStart: segStartISO, segmentEnd: segEndISO,
  }) || { mode: 'segment', startISO: todayISO };
  if (saved?.anchorDay !== todayISO || saved?.startISO !== view.startISO) saveView(view);

  const boundMinISO = (view.mode === "voyage") ? periodStartISO : (segStartISO || periodStartISO);
  const boundMaxISO = (view.mode === "voyage") ? periodEndISO : (segEndISO || periodEndISO);

  let viewStartISO = clampISO(view.startISO, boundMinISO, boundMaxISO);
  let viewEndISO = addDays(viewStartISO, dailyBudgetWindowDays - 1);
  viewEndISO = clampISO(viewEndISO, boundMinISO, boundMaxISO);

  // Controls
  const ctrl = document.createElement("div");
  ctrl.className = "card";
  ctrl.style.marginBottom = "10px";
  ctrl.style.padding = "10px";
  ctrl.innerHTML = window.TBDashboardView?.renderDailyBudgetControls?.({
    viewStartISO,
    viewEndISO,
    t: T,
  }) || "";
  container.appendChild(ctrl);

  const modeSel = ctrl.querySelector("#db-mode");
  if (modeSel) {
    modeSel.value = (view.mode === "voyage") ? "voyage" : "segment";
    modeSel.onchange = () => {
      const v = (modeSel.value === "voyage") ? "voyage" : "segment";
      const baseStart = todayISO;
      const minISO = (v === "voyage") ? periodStartISO : (segStartISO || periodStartISO);
      const maxISO = (v === "voyage") ? periodEndISO : (segEndISO || periodEndISO);
      const clampedStart = clampISO(baseStart, minISO, maxISO);
      saveView({ mode: v, startISO: clampedStart });
      renderDailyBudget();
    };
  }

  const prevBtn = ctrl.querySelector("#db-prev");
  const nextBtn = ctrl.querySelector("#db-next");
  const todayBtn = ctrl.querySelector("#db-today");
  if (prevBtn) prevBtn.onclick = () => {
    const newStart = addDays(viewStartISO, -dailyBudgetWindowDays);
    saveView({ mode: view.mode, startISO: newStart });
    renderDailyBudget();
  };
  if (nextBtn) nextBtn.onclick = () => {
    const newStart = addDays(viewStartISO, dailyBudgetWindowDays);
    saveView({ mode: view.mode, startISO: newStart });
    renderDailyBudget();
  };
  if (todayBtn) todayBtn.onclick = () => {
    const baseStart = todayISO;
    const minISO = (view.mode === "voyage") ? periodStartISO : (segStartISO || periodStartISO);
    const maxISO = (view.mode === "voyage") ? periodEndISO : (segEndISO || periodEndISO);
    const clampedStart = clampISO(baseStart, minISO, maxISO);
    saveView({ mode: view.mode, startISO: clampedStart });
    renderDailyBudget();
  };

  const dStart = parseISO(viewStartISO);
  const dEnd = parseISO(viewEndISO);
  if (!dStart || !dEnd) return;

  forEachDateInclusive(dStart, dEnd, (d) => {
    const dateStr = toLocalISODate(d);
    const info = (typeof getDailyBudgetInfoForDate === "function") ? getDailyBudgetInfoForDate(dateStr) : { remaining: 0, daily: 0, used: 0, rows: [], baseCurrency: state.period.baseCurrency };
    const baseDay = String(info.baseCurrency || state.period.baseCurrency || "EUR").toUpperCase();
    const budget = Number(info.remaining) || 0;
    const spentBudget = Number(info.used) || 0;
    const details = Array.isArray(info.rows) ? info.rows : [];

    const div = document.createElement("div");
    div.className = "day";
    div.innerHTML = window.TBDashboardView?.renderDailyBudgetDay?.({
      date: dateStr,
      budget,
      budgetClassName: budgetClass(budget),
      used: spentBudget,
      daily: Number(info.daily) || 0,
      baseCurrency: baseDay,
      details,
      t: T,
    }) || "";
    container.appendChild(div);
  });
}

/* =========================
   Wallet Create Dialog (UI)
   - Lightweight modal (no external deps)
   ========================= */
function _walletDialogLabels(mode) {
  const locale = window.tbGetLang?.();
  return { ...(window.TB_I18N?.[locale]?.walletDialogLabels?.(mode) || {}),
    cardNetwork: window.tbT?.("wallet.card.network"),
    cardOther: window.tbT?.("wallet.card.other"),
    cardUnknown: window.tbT?.("wallet.card.unknown"),
    blocked: window.tbT?.("wallet.blocked"),
    blockedHint: window.tbT?.("wallet.blocked.hint"),
  };
}

function _walletDialogError(message) {
  if (message === "wallet.blocked.invalid") return window.tbT?.(message) || "Montant bloqué invalide.";
  const locale = window.tbGetLang?.();
  return window.TB_I18N?.[locale]?.walletDialogError?.(message) || message || "Wallet invalide.";
}

function _bindWalletLockedField(parent, select) {
  const group = parent.querySelector("[data-wallet-savings-lock]");
  const input = group?.querySelector("input");
  if (!input) return () => undefined;
  const sync = () => { group.hidden = select.value !== "savings"; input.disabled = group.hidden; };
  select.addEventListener("change",sync);
  sync();
  return () => select.value === "savings" ? input.value : undefined;
}

function _bindWalletCardNetwork(parent, typeSelect, original) {
  const group = parent.querySelector("[data-wallet-card-network]");
  const details = group.querySelector("details");
  const summary = details.querySelector("summary");
  const buttons = [...details.querySelectorAll("[data-card-network]")];
  let value = buttons.find(btn => btn.getAttribute("aria-pressed") === "true")?.dataset.cardNetwork || "";
  const sync = () => {
    group.hidden = typeSelect.value !== "card";
    if (group.hidden) details.open = false;
  };
  typeSelect.addEventListener("change", sync);
  sync();
  for (const button of buttons) {
    button.addEventListener("click", () => {
      value = button.dataset.cardNetwork;
      for (const item of buttons) item.setAttribute("aria-pressed", String(item === button));
      summary.replaceChildren(...[...button.childNodes].map(node => node.cloneNode(true)));
      details.open = false;
      summary.focus();
    });
  }
  details.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !details.open) return;
    e.stopPropagation();
    e.preventDefault();
    details.open = false;
    summary.focus();
  });
  return () => {
    const next = typeSelect.value === "card" ? (value || null) : null;
    return next === (original || null) ? undefined : next;
  };
}

async function tbOpenWalletDialog(defaultType, guided, submitWallet) {
  const questions = guided ? await import(new URL("guided-setup/wallet-questions.js",document.baseURI).href) : null;
  const standard = guided ? null : await import(new URL("guided-setup/wallet-create.js",document.baseURI).href);
  tbEnsureWalletDlgStyles();
  await _loadDashboardWalletRules();
  return new Promise(resolve => {

    const backdrop = document.createElement("div");
    backdrop.className = "tb-dlg-backdrop";
    const fallbackCurrencies = ["AUD", "CAD", "CHF", "GBP", "JPY", "NZD", "THB", "USD", "VND", "XPF"];
    const currencyCodes = [
      ...(globalThis.Intl?.supportedValuesOf?.("currency") || fallbackCurrencies),
      ...(typeof tbGetAvailableCurrencies === "function" ? tbGetAvailableCurrencies() : []),
      ...(state?.wallets || []).map((wallet) => wallet.currency),
    ];
    backdrop.innerHTML = window.TBDashboardView?.renderWalletCreateDialog?.({
      labels: _walletDialogLabels("create"),
      currencyCodes,
      defaultCurrency: state?.user?.baseCurrency || state?.period?.baseCurrency || "EUR",
    }) || "";
    document.body.appendChild(backdrop);

    const $ = (id) => backdrop.querySelector(id);
    const nameEl = $("#tbWName");
    const curEl = $("#tbWCur");
    const typeEl = $("#tbWType");
    const balEl = $("#tbWBal");
    if (["bank", "card", "cash"].includes(defaultType)) typeEl.value = defaultType;
    const locked = _bindWalletLockedField(backdrop,typeEl);
    const network = _bindWalletCardNetwork(backdrop,typeEl);
    const errEl = $("#tbWErr");

    const language = window.tbGetLang?.() || "fr";
    const ui = standard?.mountStandardWallet(backdrop,language,defaultType,network,locked);
    const words = standard?.walletCreateText(language);
    const cancel = $("#tbWCancel"), submit = $("#tbWCreate");
    const previous = document.activeElement;
    let saving = false;
    function requestClose() {
      if (saving || (ui?.dirty() && !confirm(words.discard))) return;
      close(null);
    }
    function close(val) {
      try { backdrop.remove(); } catch (_) {}
      resolve(val);
      previous?.focus?.({preventScroll:true});
    }

    if (ui) {
      const closeButton = document.createElement("button");
      closeButton.type = "button";
      closeButton.className = "tb-dlg-btn tb-wallet-close";
      closeButton.textContent = "×";
      closeButton.setAttribute("aria-label", language === "en" ? "Close" : language === "es" ? "Cerrar" : "Fermer");
      closeButton.addEventListener("click",requestClose);
      backdrop.querySelector(".tb-dlg-h")?.append(closeButton);
    }
    function showErr(msg, field) {
      if (ui) (field?.closest(".tb-dlg-row") || backdrop.querySelector(".tb-dlg-b"))?.append(errEl);
      errEl.textContent = msg;
      errEl.style.display = msg ? "block" : "none";
    }

    async function validateAndReturn() {
      if (saving || (ui && !ui.check(showErr))) return;
      const result = window.TBDashboardWalletRules?.validateWalletCreateInput?.({
        name: nameEl.value,
        currency: curEl.value,
        type: typeEl.value,
        balance: balEl.value,
        cardNetwork: network(),
        blockedBalance: locked(),
      });
      if (!result?.ok) return showErr(_walletDialogError(result?.error));

      showErr("");
      if (!ui) return close(result.value);
      saving = submit.disabled = cancel.disabled = true;
      const previousLabel = submit.textContent;
      submit.textContent = words.saving;
      try { close(await submitWallet(result.value)); }
      catch (error) {
        showErr(error?.message || _walletDialogError());
        errEl.scrollIntoView({block:"nearest"});
      } finally {
        saving = submit.disabled = cancel.disabled = false;
        submit.textContent = previousLabel;
      }
    }

    // close on backdrop click (outside)
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop && !guided && !ui) requestClose();
    });
    cancel.addEventListener("click", requestClose);
    $("#tbWCreate").addEventListener("click", validateAndReturn);

    // Enter key
    backdrop.addEventListener("keydown", (e) => {
      if (e.key === "Escape") return requestClose();
      if (e.key === "Tab" && ui) {
        const controls = [...backdrop.querySelectorAll("input,select,button,summary")].filter(el=>!el.disabled&&el.getClientRects().length>0);
        const first=controls[0], last=controls.at(-1);
        if ((e.shiftKey && document.activeElement===first)||(!e.shiftKey && document.activeElement===last)) {
          e.preventDefault();
          (e.shiftKey?last:first)?.focus();
        }
      }
      if (e.key === "Enter" && (e.target === nameEl || e.target === balEl)) {
        e.preventDefault();
        validateAndReturn();
      }
    });

    // focus first input
    if (!questions?.attachWalletQuestions(backdrop,window.tbGetLang?.() || "fr",defaultType)) setTimeout(() => { try { (ui ? typeEl : nameEl).focus(); } catch (_) {} }, 0);
  });
}


/* =========================
   Wallet Type (soft migration) + Edit Dialog
   ========================= */

// Inject wallet dialog styles once, without opening any dialog.
function tbEnsureWalletDlgStyles() {
  try {
    if (document.getElementById("tbWalletDlgStyles")) return;
    const st = document.createElement("style");
    st.id = "tbWalletDlgStyles";
    st.textContent = window.TBDashboardView?.getWalletDialogStyles?.() || "";
    document.head.appendChild(st);
  } catch (_) {}
}

function tbOpenWalletEditDialog(wallet) {
  return new Promise(async (resolve) => {
    const w = wallet || {};
    // ensure styles exist without opening the create dialog
    tbEnsureWalletDlgStyles();
    await _loadDashboardWalletRules();

    const back = document.createElement("div");
    back.className = "tb-dlg-backdrop";

    const dlg = document.createElement("div");
    dlg.className = "tb-dlg";

    dlg.setAttribute("role", "dialog");
    dlg.setAttribute("aria-modal", "true");
    dlg.setAttribute("aria-label", _walletDialogLabels("edit").title || "Modifier wallet");
    dlg.innerHTML = window.TBDashboardView?.renderWalletEditDialog?.({ wallet: w, labels: _walletDialogLabels("edit") }) || "";

    back.appendChild(dlg);
    document.body.appendChild(back);

    const $ = (id) => dlg.querySelector(id);

    // default selection
    const sel = $("#tbWEditType");
    sel.value = String(w.type || "other").toLowerCase();
    const locked = _bindWalletLockedField(dlg,sel);
    const network = _bindWalletCardNetwork(dlg,sel,w.cardNetwork);

    function close(val) {
      try { document.body.removeChild(back); } catch (_) {}
      resolve(val);
    }

    $("#tbWEditCancel").onclick = () => close(null);
    back.onclick = (e) => { if (e.target === back) close(null); };

    $("#tbWEditOk").onclick = () => {
      const result = window.TBDashboardWalletRules?.validateWalletEditInput?.({
        name: $("#tbWEditName").value,
        type: $("#tbWEditType").value,
        cardNetwork: network(),
        blockedBalance: locked() ?? (w.blockedBalance > 0 ? 0 : undefined),
      });
      if (!result?.ok) return alert(_walletDialogError(result?.error));

      close(result.value);
    };
  });
}

async function openWalletTypesFix() {
  const wallets = Array.isArray(state.wallets)
  ? state.wallets.filter(w => (w.travelId || w.travel_id) === state.activeTravelId)
  : [];
  const missing = wallets.filter(w => !String(w?.type || "").trim());
  if (!missing.length) return alert("Tous les wallets ont déjà un type.");

  tbEnsureWalletDlgStyles();
  await _loadDashboardWalletRules();

  const back = document.createElement("div");
  back.className = "tb-dlg-backdrop";

  const dlg = document.createElement("div");
  dlg.className = "tb-dlg";

  const labels = _walletDialogLabels("fix");
  dlg.innerHTML = window.TBDashboardView?.renderWalletTypesFixDialog?.({
    labels,
    wallets: missing,
    inferType: window.TBDashboardWalletRules?.inferWalletTypeFromName || (() => "other"),
    typeLabel: (type) => labels.typeOptions?.[type] || window.TBDashboardWalletRules?.walletTypeLabel?.(type, window.tbT) || "Autre",
  }) || "";

  back.appendChild(dlg);
  document.body.appendChild(back);

  function close() {
    try { document.body.removeChild(back); } catch (_) {}
  }

  dlg.querySelector("#tbWFixCancel").onclick = () => close();
  back.onclick = (e) => { if (e.target === back) close(); };

  dlg.querySelector("#tbWFixApply").onclick = async () => {
    try {
      if (!(await _dashboardRequireOnline("wallet-types"))) return;
      const updates = [];
      dlg.querySelectorAll("select[data-wid]").forEach(sel => {
        const wid = sel.getAttribute("data-wid");
        const type = String(sel.value || "").toLowerCase();
        updates.push({ wid, type });
      });

      const normalized = window.TBDashboardWalletRules?.normalizeWalletTypeUpdates?.(updates);
      if (!normalized?.ok) throw new Error(normalized?.error || "Types invalides.");

      for (const u of normalized.value) {
        const { error } = await sb
          .from(TB_CONST.TABLES.wallets)
          .update({ type: u.type })
          .eq("id", u.wid);
        if (error) throw error;
      }

      close();
      await refreshFromServer();
    } catch (e) {
      console.error(e);
      alert("Erreur mise à jour types : " + (e?.message || e));
    }
  };
}

async function editWallet(walletId) {
  try {
    const w = (state.wallets || []).find(x => String(x.id) === String(walletId));
    if (!w) return;

    const data = await tbOpenWalletEditDialog(w);
    if (!data) return;
    const patch = window.TBDashboardWalletRules?.buildWalletEditPatch?.(data);
    if (!patch?.ok) return alert(patch?.error || "Wallet invalide.");
    if (!(await _dashboardRequireOnline("wallet-edit"))) return;

    const { error } = await sb
      .from(TB_CONST.TABLES.wallets)
      .update(patch.value)
      .eq("id", walletId);
    if (error) throw error;

    await refreshFromServer();
  } catch (e) {
    console.error(e);
    alert("Erreur modification wallet : " + (e?.message || e));
  }
}

async function archiveWallet(walletId) {
  try {
    const w = (state.wallets || []).find(x => String(x.id) === String(walletId));
    if (!w) return;
    if (!confirm(`${(window.tbT ? tbT("wallet.action.archive") : "Archiver")} "${w.name} (${w.currency})" ?`)) return;
    if (!(await _dashboardRequireOnline("wallet-archive"))) return;
    await _loadDashboardWalletRules();
    const { error } = await sb
      .from(TB_CONST.TABLES.wallets)
      .update(window.TBDashboardWalletRules?.buildWalletArchivePatch?.({ archived: true }) || { archived: true, archived_at: new Date().toISOString() })
      .eq("id", walletId);
    if (error) throw error;
    await refreshFromServer();
  } catch (e) {
    console.error(e);
    alert(e?.message || "Erreur archive wallet");
  }
}

async function unarchiveWallet(walletId) {
  try {
    if (!(await _dashboardRequireOnline("wallet-unarchive"))) return;
    await _loadDashboardWalletRules();
    const { error } = await sb
      .from(TB_CONST.TABLES.wallets)
      .update(window.TBDashboardWalletRules?.buildWalletArchivePatch?.({ archived: false }) || { archived: false, archived_at: null })
      .eq("id", walletId);
    if (error) throw error;
    await refreshFromServer();
  } catch (e) {
    console.error(e);
    alert(e?.message || "Erreur désarchivage wallet");
  }
}

/* =========================
   Wallet CRUD
   ========================= */
async function createWallet(defaultType, guided = false) {
  const userId = sbUser?.id;
  const travelId = state?.activeTravelId || null;
  const periodId = state?.period?.id || null;
  const save = async data => {
    if (sbUser?.id !== userId || state?.activeTravelId !== travelId) throw Error("Le budget actif a changé. Rouvre le formulaire.");
    const row = window.TBDashboardWalletRules?.buildWalletCreateRow?.(data, {userId, travelId, periodId});
    if (!row?.ok) throw Error(row?.error || "Wallet invalide.");
    if (!(await _dashboardRequireOnline("wallet-create"))) throw Error("Connexion nécessaire pour créer le wallet.");
    const {data:created,error} = await sb.from(TB_CONST.TABLES.wallets).insert([row.value]).select("id").single();
    if(error) throw error;
    try { await refreshFromServer(); } catch (_) {
      try { toastWarn("Wallet enregistré. Actualise la liste si nécessaire."); } catch (_) {}
    }
    return state.wallets.find(wallet=>wallet.id===created?.id && !wallet.archived) || (created?.id ? {id:created.id} : null);
  };
  try {
    const value = await tbOpenWalletDialog(defaultType,guided,save);
    if (!value) return;
    return guided ? await save(value) : value;
  } catch (e) {
    console.error(e);
    alert("Erreur création wallet : " + (e?.message || e));
  }
}

async function deleteWallet(walletId) {
  try {
    const w = (state.wallets || []).find(x => x.id === walletId);
    if (!w) return;
    if (!(await _dashboardRequireOnline("wallet-delete"))) return;

    const { data: tx, error: tErr } = await sb
      .from(TB_CONST.TABLES.transactions)
      .select("id")
      .eq("wallet_id", walletId)
      .limit(1);

    if (tErr) throw tErr;
    await _loadDashboardWalletRules();
    const readiness = window.TBDashboardWalletRules?.canDeleteWallet?.({ transactions: tx || [] });
    if (!readiness?.ok) return alert(readiness?.error || "Impossible de supprimer ce wallet.");

    if (!confirm(`Supprimer le wallet "${w.name} (${w.currency})" ?`)) return;

    const { error } = await sb.from(TB_CONST.TABLES.wallets).delete().eq("id", walletId);
    if (error) throw error;

    await refreshFromServer();
  } catch (e) {
    console.error(e);
    alert(e?.message || "Erreur suppression wallet");
  }
}

try {
  window.tbOnLangChange = window.tbOnLangChange || [];
  if (!window.__tbDashboardLangBound) {
    window.__tbDashboardLangBound = true;
    window.tbOnLangChange.push(() => {
      try { if (typeof renderWallets === "function") renderWallets(); } catch (_) {}
    });
  }
} catch (_) {}
