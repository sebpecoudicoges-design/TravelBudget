/* Treasury: reconstructed wallet balance, budget reference and forecast. */
(function () {

  // --- local fallbacks (avoid hard dependency on other helpers) ---
  function _toISODate(d) {
    const x = new Date(d);
    if (Number.isNaN(x.getTime())) return null;
    const y = x.getFullYear();
    const m = String(x.getMonth()+1).padStart(2,'0');
    const da = String(x.getDate()).padStart(2,'0');
    return `${y}-${m}-${da}`;
  }

  function _parseISODate(s) {
    if (!s) return null;
    const str = String(s).slice(0,10);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
    if (!m) return null;
    const d = new Date(Number(m[1]), Number(m[2])-1, Number(m[3]));
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function _addDays(d, n) {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
  }

  function _forEachDateInclusive(start, end, fn) {
    let cur = new Date(start);
    const last = new Date(end);
    cur.setHours(0,0,0,0);
    last.setHours(0,0,0,0);
    while (cur <= last) {
      fn(new Date(cur));
      cur = _addDays(cur, 1);
    }
  }

  let chart = null;
  const targetModes = ['period', 'month', 'three_months', 'six_months', 'custom'];
  let targetMode = "period", targetDate = "", savedTargetDate = "", targetBudgetKey = null, targetPreferenceKey = null;
  let targetCountryCache;

  // UI state
  let includePendingExpenses = (localStorage.getItem("cashflow_include_pending_exp_v1") ?? "1") === "1";
  let includePendingIncomes  = (localStorage.getItem("cashflow_include_pending_inc_v1") ?? "1") === "1";

  // Segment filter (range + display currency for the chart)
  // - "current": current segment (today)
  // - "all": full period
  // - "seg:<i>": explicit segment index in state.budgetSegments
  // Curve scope follows KPI scope (single source of truth)

// Curve scope follows KPI scope (single source of truth)
const KPI_SCOPE_KEY = (window.TB_CONST && TB_CONST.LS_KEYS && TB_CONST.LS_KEYS.kpi_projection_scope) || "travelbudget_kpi_projection_scope_v1";

function getKpiScope() {
  try {
    const raw = String(localStorage.getItem(KPI_SCOPE_KEY) || "segment");
    const low = raw.toLowerCase();
    const segs = getSegments();
    const todaySeg = getTodaySegment();

    const range = window.TBKpiProjectionRules?.resolveKpiCalendarRange?.(low, window.getDisplayDateISO?.() || todayStr());
    if (range) return { mode: low, start: range.startISO, end: range.endISO, segId: null, segBase: null };

    if (low === "period") {
      return { mode: "period", start: String(state?.period?.start || "").slice(0,10), end: String(state?.period?.end || "").slice(0,10), segId: null, segBase: null };
    }

    if (raw.startsWith("seg:")) {
      const id = raw.slice(4);
      const seg = segs.find(s => String(s.id) === String(id));
      if (seg) {
        const ss = String(seg.start || seg.start_date || seg.startDate || "").slice(0,10);
        const ee = String(seg.end || seg.end_date || seg.endDate || "").slice(0,10);
        const bb = String(seg.baseCurrency || seg.base_currency || seg.base || "").toUpperCase();
        return { mode: "seg", start: ss, end: ee, segId: String(seg.id), segBase: bb };
      }
      // fallback
      if (todaySeg) return { mode: "segment", start: String(todaySeg.start || todaySeg.start_date || todaySeg.startDate || ""), end: String(todaySeg.end || todaySeg.end_date || todaySeg.endDate || ""), segId: String(todaySeg.id || ""), segBase: String(todaySeg.baseCurrency || todaySeg.base_currency || todaySeg.base || "") };
      return { mode: "period", start: String(state?.period?.start || ""), end: String(state?.period?.end || ""), segId: null, segBase: null };
    }

    if (raw.startsWith("range:")) {
      const parts = raw.split(":");
      const a = parts[1] || "";
      const b = parts[2] || "";
      if (a && b) return { mode: "range", start: String(a), end: String(b), segId: null, segBase: null };
      return { mode: "range", start: String(state?.period?.start || ""), end: String(state?.period?.end || ""), segId: null, segBase: null };
    }

    if (low === "range") {
      return { mode: "range", start: String(state?.period?.start || ""), end: String(state?.period?.end || ""), segId: null, segBase: null };
    }

    // Default: current segment (today)
    if (todaySeg) return { mode: "segment", start: String(todaySeg.start || todaySeg.start_date || todaySeg.startDate || ""), end: String(todaySeg.end || todaySeg.end_date || todaySeg.endDate || ""), segId: String(todaySeg.id || ""), segBase: String(todaySeg.baseCurrency || todaySeg.base_currency || todaySeg.base || "") };
    return { mode: "period", start: String(state?.period?.start || ""), end: String(state?.period?.end || ""), segId: null, segBase: null };
  } catch (_) {
    return { mode: "segment" };
  }
}
  function getSegments() {
    return Array.isArray(window.state?.budgetSegments) ? window.state.budgetSegments.filter(Boolean) : [];
  }

  function getTodaySegment() {
    if (typeof window.getBudgetSegmentForDate === "function") {
      return window.getBudgetSegmentForDate(todayStr());
    }
    return null;
  }

  function getSelectedSegment(scopeObj) {
    const s = scopeObj || getKpiScope();
    if (!s) return null;
    if (s.mode === "period" || s.mode === "range") return null;
    if (s.mode === "seg" && s.segId) {
      return getSegments().find(x => String(x.id) === String(s.segId)) || null;
    }
    return s.mode === "segment" ? getTodaySegment() : null;
  }

  // Category filter (same philosophy as expense pie chart)
  const CASHFLOW_CATS_KEY = "travelbudget_cashflow_excluded_categories_v1";
  let excludedCats = new Set();
  const internalCategoryNames = new Set([
    "mouvement interne", "mouvements internes", "transfert interne", "transferts internes",
    "internal transfer", "internal transfers", "internal movement", "internal movements",
    "movimiento interno", "movimientos internos", "transferencia interna", "transferencias internas",
  ]);
  function isInternalCategory(category) {
    return internalCategoryNames.has(String(category || "").trim().toLowerCase().replace(/\s+/g, " "));
  }
  function isExcludedCategory(category) {
    return isInternalCategory(category) || excludedCats.has(category);
  }

  function loadExcludedCats() {
    try {
      const raw = localStorage.getItem(CASHFLOW_CATS_KEY);
      if (!raw) return;
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) excludedCats = new Set(arr.filter(Boolean).map(String));
    } catch (_) {}
  }

  function saveExcludedCats() {
    try { localStorage.setItem(CASHFLOW_CATS_KEY, JSON.stringify(Array.from(excludedCats))); } catch (_) {}
  }

  function getAllCategories() {
    const txs = (window.state && Array.isArray(window.state.transactions)) ? window.state.transactions : [];
    const set = new Set();
    txs.forEach((t) => {
      const c = (t && t.category) ? String(t.category) : "";
      if (c) set.add(c);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }

  // One queue for UI, data, theme and public render requests. A pending change
  // is rendered after Apex settles, without polling or a time-based suppression.
  let _renderWanted = false;
  let _renderDeferred = false;
  let _renderPromise = null;

  function queueRenderCashflow() {
    if (window.__TB_BOOTING) {
      window.__TB_BOOT_NEEDS_CASHFLOW_CURVE = true;
      return Promise.resolve();
    }
    _renderWanted = true;
    if (_renderPromise) return _renderPromise;
    _renderPromise = Promise.resolve().then(async () => {
      while (_renderWanted) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        _renderWanted = false;
        try { await renderCashflowChart(); }
        catch (error) { console.error("CashflowCurve render failed:", error); }
      }
    }).finally(() => {
      _renderPromise = null;
      if (_renderWanted) queueRenderCashflow();
    });
    return _renderPromise;
  }

  function _segmentBaseForDate(dateStr) {
    try {
      const seg = (typeof window.getBudgetSegmentForDate === "function") ? window.getBudgetSegmentForDate(dateStr) : null;
      const cur = String(seg?.baseCurrency || seg?.base_currency || "").toUpperCase();
      return /^[A-Z]{3}$/.test(cur) ? cur : "";
    } catch (_) {
      return "";
    }
  }

  function _scopeSpansMultipleSegments(scopeObj) {
    try {
      const s = scopeObj || getKpiScope();
      const startStr = String(s?.start || state?.period?.start || "").slice(0, 10);
      const endStr = String(s?.end || state?.period?.end || "").slice(0, 10);
      const start = window.parseISODateOrNull?.(startStr);
      const end = window.parseISODateOrNull?.(endStr);
      if (!start || !end) return false;
      const seenSegs = new Set();
      const seenCurrencies = new Set();
      (window.forEachDateInclusive ? window.forEachDateInclusive : _forEachDateInclusive)(start, end, (d) => {
        const ds = (window.toLocalISODate ? window.toLocalISODate(d) : _toISODate(d));
        const seg = (typeof window.getBudgetSegmentForDate === "function") ? window.getBudgetSegmentForDate(ds) : null;
        const segId = String(seg?.id || "");
        const cur = String(seg?.baseCurrency || seg?.base_currency || "").toUpperCase();
        if (segId) seenSegs.add(segId);
        if (cur) seenCurrencies.add(cur);
      });
      return seenSegs.size > 1 || seenCurrencies.size > 1;
    } catch (_) {
      return false;
    }
  }

  function curveCurrency(scopeObj) {
    const scope = scopeObj || getKpiScope();
    if (_scopeSpansMultipleSegments(scope)) {
      const acct = accountBase();
      if (acct) return acct;
    }
    const selSeg = getSelectedSegment(scope);
    if (selSeg && (selSeg.baseCurrency || selSeg.base_currency)) {
      return String(selSeg.baseCurrency || selSeg.base_currency || "").toUpperCase();
    }
    const anchor = String(scope?.start || todayStr()).slice(0, 10);
    const segBase = _segmentBaseForDate(anchor);
    if (segBase) return segBase;
    return String(window.getDisplayCurrency?.(todayStr()) || window.state?.period?.baseCurrency || "").toUpperCase();
  }

  function accountBase() {
    const uBase = String(window.state?.user?.baseCurrency || window.state?.user?.base_currency || "").toUpperCase();
    return (uBase && /^[A-Z]{3}$/.test(uBase)) ? uBase : "";
  }

  function todayStr() {
    return (window.toLocalISODate ? window.toLocalISODate(new Date()) : _toISODate(new Date()));
  }

  function round2(v) {
    return Math.round((Number(v) || 0) * 100) / 100;
  }

  function safeNum(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  function toRenderForDate(amount, cur, dateStr, target) {
    const source = String(cur || target).toUpperCase();
    if (!Number.isFinite(amount)) return null;
    if (!amount || source === target) return amount;
    const seg = window.getBudgetSegmentForDate?.(dateStr);
    const rates = seg ? window.fxRatesForSegment?.(seg) : undefined;
    const value = window.fxConvert?.(amount, source, target, rates);
    return Number.isFinite(value) ? value : null;
  }

  function getDailyBudgetInRenderCurrency(dateStr, target) {
    const seg = window.getBudgetSegmentForDate?.(dateStr);
    if (!seg || seg.dailyBudgetBase == null || seg.dailyBudgetBase === '') return null;
    const daily = Number(seg.dailyBudgetBase);
    return daily >= 0 ? toRenderForDate(daily, seg.baseCurrency, dateStr, target) : null;
  }

  function prepareBudgetExpenses() {
    try {
      const txs = Array.isArray(window.state?.transactions) ? window.state.transactions : [];
      const rows = [];
      for (const t of txs) {
        if (!txMatchesActiveTravel(t) || shouldHideFromBudgetViews(t)) continue;
        const type = String(t?.type || '').toLowerCase();
        if (type !== 'expense') continue;

        const cat = (t.category !== undefined && t.category !== null) ? String(t.category) : '';
        if (cat && isExcludedCategory(cat)) continue;

        const affectsBudget = (t.affectsBudget ?? t.affects_budget) !== false;
        if (!affectsBudget) continue;
        const outOfBudget = !!t.outOfBudget || !!t.out_of_budget;
        if (outOfBudget) continue;

        const rng = txBudgetDateRange(t);
        if (!rng) continue;
        const sds = (window.toLocalISODate ? window.toLocalISODate(rng.start) : _toISODate(rng.start));
        const eds = (window.toLocalISODate ? window.toLocalISODate(rng.end) : _toISODate(rng.end));
        if (sds > eds) continue;

        const p = (t.payNow ?? t.pay_now);
        const isPaid = (p === undefined) ? true : !!p;

        const affectsCash = t.affectsCash ?? !isTripBudgetOnlyTx(t);
        const isBudgetOnly = !isPaid && affectsBudget && !affectsCash;
        if (!isPaid && !isBudgetOnly) continue;

        const amt = safeNum(t.amount);
        if (!Number.isFinite(amt) || amt === 0) continue;
        const days = daysInclusive(rng.start, rng.end);
        if (!days) continue;
        const perDay = amt / days;
        rows.push({ start: sds, end: eds, perDay, currency: t.currency });
      }
      return rows;
    } catch (_) {
      return [];
    }
  }

  function budgetSpentForDateInRenderCurrency(dateStr, renderCurrency, rows) {
    try {
      let sum = 0;
      for (const row of rows) {
        if (dateStr < row.start || dateStr > row.end) continue;
        const value = toRenderForDate(row.perDay, row.currency, dateStr, renderCurrency);
        if (value === null) return null;
        sum += value;
      }
      return sum;
    } catch (_) {
      return null;
    }
  }

    function txCashDateRange(tx) {
    // Cash / treasury timeline:
    // - primary source = date_start/date_end
    // - legacy fallback = date / at / created_at
    const ds = tx?.dateStart || tx?.date_start || tx?.date || tx?.at || tx?.created_at;
    const de = tx?.dateEnd || tx?.date_end || tx?.date || tx?.at || tx?.created_at || ds;

    const parse = (window.parseISODateOrNull ? window.parseISODateOrNull : _parseISODate);
    const s = parse(ds);
    const e = parse(de);

    if (!s) return null;
    return { start: s, end: e || s };
  }

  function txBudgetDateRange(tx) {
    // Budget / analysis timeline:
    // - primary source = budget_date_start / budget_date_end
    // - controlled fallback = cash range only when budget dates are absent
    const ds = tx?.budgetDateStart || tx?.budget_date_start || tx?.dateStart || tx?.date_start || tx?.date || tx?.at || tx?.created_at;
    const de = tx?.budgetDateEnd || tx?.budget_date_end || tx?.dateEnd || tx?.date_end || ds;

    const parse = (window.parseISODateOrNull ? window.parseISODateOrNull : _parseISODate);
    const s = parse(ds);
    const e = parse(de);

    if (!s) return null;
    return { start: s, end: e || s };
  }

  function isTripBudgetOnlyTx(tx) {
    if (typeof window.tbIsTripBudgetShare === 'function') return window.tbIsTripBudgetShare(tx);
    return false;
  }

  function shouldHideFromBudgetViews(tx) {
    if (typeof window.tbShouldHideFromBudgetViews === 'function') return window.tbShouldHideFromBudgetViews(tx);
    return !!(tx?.isInternal ?? tx?.is_internal);
  }

  function daysInclusive(d1, d2) {
    // assumes Date objects at midnight
    const ms = 24 * 3600 * 1000;
    const n = Math.round((d2.getTime() - d1.getTime()) / ms);
    return Math.max(0, n) + 1;
  }

  function txMatchesActiveTravel(tx) {
    const activeTravelId = String(window.state?.activeTravelId || '');
    if (!activeTravelId) return true;
    const txTravelId = String(tx?.travelId || tx?.travel_id || '');
    return !txTravelId || txTravelId === activeTravelId;
  }

  function estimateFx(amount, from, to, day) {
    if (!Number.isFinite(amount)) return null;
    if (!amount || from === to) return amount;
    if (!from || !to) return null;
    const segment = window.getBudgetSegmentForDate?.(day);
    const rates = segment ? window.fxRatesForSegment?.(segment) : null;
    if (!rates || (from !== 'EUR' && !(Number(rates[from]) > 0)) || (to !== 'EUR' && !(Number(rates[to]) > 0))) return null;
    const result = window.fxConvert?.(amount, from, to, rates);
    return Number.isFinite(result) ? result : null;
  }

  function buildTreasury(start, end, today, target) {
    const state = window.state;
    const wallets = new Map((state.wallets || []).map(w => [String(w.id), w]));
    const txs = (state.transactions || []).filter(t => t && txMatchesActiveTravel(t));
    const histories = new Map(), pendingByDay = new Map(), pendingWeight = new Map();
    const transferOpenings = new Map(), transferLegs = new Map();
    const iso = window.toLocalISODate || _toISODate;
    const each = window.forEachDateInclusive || _forEachDateInclusive;
    const todayISO = iso(today), tomorrow = _addDays(today, 1);
    const stamp = v => typeof v === 'number' ? v : Date.parse(v);
    for (const [id, wallet] of wallets) {
      const opening = stamp(wallet.createdAt ?? wallet.created_at);
      const snapshot = stamp(wallet.balanceSnapshotAt ?? wallet.balance_snapshot_at);
      const opened = Number.isFinite(opening) ? iso(new Date(opening)) : null;
      const floor = Number.isFinite(snapshot) ? iso(new Date(snapshot)) : opened;
      const reference = window.tbGetWalletBalanceRow?.(id)?.baselineBalance ?? wallet.balance;
      const effective = Number(window.tbGetWalletEffectiveBalance?.(id) ?? wallet.balance);
      histories.set(id, {
        snapshot, floor: floor || todayISO, opened,
        value: toRenderForDate(effective, wallet.currency, todayISO, target),
        native: effective, currency: String(wallet.currency || '').toUpperCase(),
        reference: reference == null || reference === '' ? null : Number(reference),
        moves: new Map(), nativeMoves: new Map(), estimatedMoves: new Map(),
        hasEvidence: false,
      });
    }
    const transferId = t => t.internalTransferId ?? t.internal_transfer_id;
    // A transfer into a newly tracked wallet cannot move just its source leg
    // to a day before the receiving wallet participates in the total.
    for (const t of txs) {
      const id = transferId(t);
      if (!id) continue;
      const known = transferLegs.get(id) || [];
      known.push(t);
      transferLegs.set(id, known);
      const opened = histories.get(String(t.walletId ?? t.wallet_id ?? ''))?.opened;
      if (opened && opened > (transferOpenings.get(id) || '')) transferOpenings.set(id, opened);
    }
    function add(map, k, value) {
      const total = map.has(k) ? map.get(k) : 0;
      map.set(k, total === null || value === null ? null : total + value);
    }
    const walletId = t => String(t.walletId ?? t.wallet_id ?? '');
    const paid = t => (t.payNow ?? t.pay_now) !== false;
    // An estimated fee records the cost of a transfer for the budget, not a bill to pay.
    // An actually posted bank fee is still included in the historical balance.
    const estimatedTransferFee = t => String(t.type || '').toLowerCase() === 'expense'
      && Boolean(transferId(t)) && /frais estim|estimated fee/i.test(String(t.label || ''));
    for (const t of txs) {
      const type = String(t.type || '').toLowerCase(), internal = shouldHideFromBudgetViews(t);
      if (type !== 'expense' && type !== 'income') continue;
      const paired = transferLegs.get(transferId(t));
      const validPair = paired?.length === 2 && paired.every(leg => paid(leg) && histories.has(walletId(leg)))
        && walletId(paired[0]) !== walletId(paired[1])
        && paired.map(leg => String(leg.type).toLowerCase()).sort().join('/') === 'expense/income';
      if (internal && !validPair) continue;
      const range = txCashDateRange(t);
      if (!range) continue;
      const amount = safeNum(t.amount) * (type === 'expense' ? -1 : 1);
      if (paid(t)) {
        const history = histories.get(walletId(t));
        if (!history) continue;
        const recordedDay = iso(range.start);
        const day = [recordedDay, history.opened, transferOpenings.get(transferId(t))]
          .reduce((latest, date) => date && date > latest ? date : latest, recordedDay);
        const paidAt = stamp(t.paidAt ?? t.paid_at ?? t.createdAt ?? t.created_at);
        const knownAmount = t.amount !== '' && t.amount != null && Number.isFinite(Number(t.amount));
        const source = String(t.currency || '').toUpperCase();
        const preReference = Number.isFinite(history.snapshot) && (Number.isFinite(paidAt) ? paidAt < history.snapshot : day < history.floor);
        if (preReference && day <= history.floor && history.opened && day >= history.opened && t.affectsCash !== false && !isTripBudgetOnlyTx(t)) {
          add(history.estimatedMoves, day, knownAmount ? estimateFx(amount, source, history.currency, day) : null);
          history.hasEvidence = true;
        }
        if (day <= todayISO && !preReference && !internal) {
          add(history.nativeMoves, day, knownAmount ? estimateFx(amount, source, history.currency, day) : null);
        }
        // The established real curve must be identical, including legacy timestamp treatment.
        if (internal || (Number.isFinite(history.snapshot) && Number.isFinite(paidAt) && paidAt < history.snapshot)) continue;
        if (day <= todayISO) add(history.moves, day, toRenderForDate(amount, t.currency, day, target));
      } else if (!internal && !estimatedTransferFee(t) && (t.affectsCash ?? !isTripBudgetOnlyTx(t)) &&
                 (type === 'expense' ? includePendingExpenses : includePendingIncomes)) {
        const first = range.start < start && start <= today ? start : range.start;
        const last = range.end > end ? end : range.end;
        const count = daysInclusive(range.start, range.end);
        let scheduled = 0;
        each(first, last, d => {
          const k = iso(d < tomorrow ? tomorrow : d);
          if (k > iso(end)) return;
          add(pendingByDay, k, toRenderForDate(amount / count, t.currency, k, target));
          scheduled++;
        });
        if (scheduled && type === 'expense') {
          const budgetRange = txBudgetDateRange(t);
          if (budgetRange && budgetRange.end >= tomorrow && budgetRange.start <= end) {
            const budgetFirst = budgetRange.start < tomorrow ? tomorrow : budgetRange.start;
            const budgetLast = budgetRange.end > end ? end : budgetRange.end;
            const futureWeight = daysInclusive(budgetFirst, budgetLast) / daysInclusive(budgetRange.start, budgetRange.end);
            pendingWeight.set(t, Math.min(1, (scheduled / count) / futureWeight));
          }
        }
      }
    }
    const includeTripForecast = typeof localStorage !== 'undefined'
      && localStorage.getItem('travelbudget_kpi_projection_include_unpaid_v1') === '1';
    if (includeTripForecast) {
      const trips = window.TBKpiProjectionRules?.tripForecastEntries?.({
        rows: state.tripNetBalances, asOfISO: todayISO, startISO: iso(start), endISO: iso(end),
        baseCurrency: state.period?.baseCurrency || 'EUR',
      }) || [];
      for (const trip of trips) if (trip.date) {
        add(pendingByDay, trip.date, toRenderForDate(trip.value, trip.currency, trip.date, target));
      }
    }
    const past = new Map(), estimatedPast = new Map();
    const firstCashDay = start < today ? start : today;
    for (let d = today; d >= firstCashDay; d = _addDays(d, -1)) {
      const k = iso(d);
      let total = histories.size ? 0 : null;
      let estimated = total, usesEstimate = false;
      for (const history of histories.values()) {
        const beforeOpening = history.opened && k < history.opened;
        if (beforeOpening) continue;
        const value = k !== todayISO && k < history.floor ? null : history.value;
        total = total === null || value === null ? null : total + value;
        const beforeReference = k < history.floor;
        usesEstimate ||= beforeReference && value === null;
        let estimate;
        if (beforeReference) {
          estimate = history.opened && history.hasEvidence
            ? estimateFx(history.estimatedNative, history.currency, target, k) : null;
        } else {
          estimate = estimateFx(history.native, history.currency, target, k);
        }
        estimated = estimated === null || estimate === null ? null : estimated + estimate;
        if (k === history.floor) history.estimatedNative = history.reference;
        if (k <= history.floor) {
          const change = history.estimatedMoves.get(k);
          history.estimatedNative = Number.isFinite(history.estimatedNative) && change !== null ? history.estimatedNative - (change || 0) : null;
        }
        const nativeChange = history.nativeMoves.get(k);
        history.native = Number.isFinite(history.native) && nativeChange !== null ? history.native - (nativeChange || 0) : null;
        const change = history.moves.get(k);
        history.value = history.value === null || change === null ? null : history.value - (change || 0);
      }
      past.set(k, total);
      if (usesEstimate && total === null && estimated !== null) estimatedPast.set(k, round2(estimated));
    }
    const current = past.get(todayISO) ?? null;
    const budgetExpenses = prepareBudgetExpenses();
    const points = [];
    let budgetGap = false;
    let budgetDelta = 0, projected = current;
    each(start < today ? start : today, end, d => {
      const k = iso(d);
      const daily = getDailyBudgetInRenderCurrency(k, target);
      let real = null, budget = null, forecast = null;
      if (d <= today) {
        const historicalTotal = past.get(k) ?? null;
        real = historicalTotal === null ? null : round2(historicalTotal);
        const spent = budgetSpentForDateInRenderCurrency(k, target, budgetExpenses);
        budgetDelta = daily === null || spent === null || budgetDelta === null ? null : budgetDelta + spent - daily;
        if (budgetDelta !== null && real !== null) budget = round2(real + budgetDelta);
        if (k === todayISO) forecast = real;
      } else if (projected !== null) {
        const pending = pendingByDay.get(k);
        let ratesKnown = true;
        const remaining = window.Core.dailyBudgetRules.remainingCashBudgetForDate({
          transactions: txs, dateISO: k, dailyBudget: daily,
          // A scheduled expense already consumes part of the spending allowance.
          // If the filter excludes it, the full unused allowance remains.
          isCashAccounted: tx => pendingWeight.has(tx)
            || (wallets.has(walletId(tx)) && window.Core.dailyBudgetRules.transactionAffectsCash(tx)),
          convertAmount: (amount, currency, date, tx) => {
            const value = toRenderForDate(amount * (pendingWeight.get(tx) ?? 1), currency, k, target);
            if (value === null) ratesKnown = false;
            return value;
          },
        });
        projected = daily === null || pending === null || !ratesKnown ? null : projected - remaining + (pending || 0);
        if (projected !== null) forecast = round2(projected);
      }
      if (d >= start) {
        if (d <= today ? budgetDelta === null : forecast === null) budgetGap = true;
        points.push({ x: Date.parse(k), real, budget, forecast, estimated: estimatedPast.get(k) ?? null });
      }
    });
    const historical = points.filter(p => p.x <= Date.parse(todayISO));
    const firstActualIndex = historical.findIndex(p => p.real !== null);
    const firstActual = historical[firstActualIndex]?.x ?? null;
    const actualGap = historical.some(p => p.real === null);
    const interrupted = firstActualIndex >= 0 && historical.slice(firstActualIndex).some(p => p.real === null);
    return { points, current, gap: actualGap || budgetGap, firstActual, actualGap, interrupted, budgetGap };
  }

  // Straight strokes share the exact intersection of adjacent days, not a whole day of the wrong color.
  function splitTreasuryCrossings(points) {
    const result = [];
    let previous;
    for (const point of points) {
      const delta = point.real === null || point.budget === null ? null : round2(point.real - point.budget);
      if (delta !== null && previous?.delta != null && delta * previous.delta < 0) {
        const weight = previous.delta / (previous.delta - delta);
        const x = previous.x + weight * (point.x - previous.x);
        const y = previous.real + weight * (point.real - previous.real);
        result.push({ x, real: y, budget: y, forecast: null, delta: 0 });
      }
      previous = { ...point, delta };
      result.push(previous);
    }
    return result;
  }

  function allocateCatchUp(gap, budgets) {
    if (!budgets.length) return { reason: 'ended' };
    if (budgets.some(value => !Number.isFinite(value) || value < 0)) return { reason: 'missing' };
    const cents = budgets.map(value => Math.round(value * 100));
    const need = Math.round(gap * 100);
    const capacity = cents.reduce((sum, value) => sum + value, 0);
    if (capacity < need) return {
      reason: 'insufficient', remaining: (need - capacity) / 100, targets: cents.map(() => 0),
    };
    // Spread the reduction evenly, capped at each day's budget. Redistribute any
    // shortfall from low-budget days and allocate the last cents exactly once.
    let low = 0, high = need;
    while (low < high) {
      const trial = Math.ceil((low + high) / 2);
      if (cents.reduce((sum, value) => sum + Math.min(value, trial), 0) <= need) low = trial;
      else high = trial - 1;
    }
    let extra = need - cents.reduce((sum, value) => sum + Math.min(value, low), 0);
    return { targets: cents.map(value => {
      const remainder = value - Math.min(value, low);
      if (remainder > 0 && extra > 0) { extra--; return (remainder - 1) / 100; }
      return remainder / 100;
    }) };
  }

  const segmentEnd = seg => String(seg?.end || seg?.end_date || seg?.endDate || '').slice(0, 10);
  const segmentStart = seg => String(seg?.start || seg?.start_date || seg?.startDate || '').slice(0, 10);

  const isTargetISO = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && _toISODate(_parseISODate(value)) === value;

  function loadTargetPreference() {
    const account = window.sbUser?.id;
    const budget = window.state?.activeTravelId;
    const key = account && budget ? 'tb_cashflow_target_v1:' + JSON.stringify([account, budget]) : '';
    if (key === targetPreferenceKey) return;
    targetPreferenceKey = key;
    let saved;
    try { if (key) saved = JSON.parse(localStorage.getItem(key)); } catch (_) {}
    targetMode = targetModes.includes(saved?.mode) ? saved.mode : 'period';
    targetDate = savedTargetDate = isTargetISO(saved?.date) ? saved.date : '';
  }

  function saveTargetPreference() {
    try {
      if (targetPreferenceKey) {
        localStorage.setItem(targetPreferenceKey, JSON.stringify({ mode: targetMode, date: savedTargetDate }));
      }
    } catch (_) { /* The simulator remains usable without local storage. */ }
  }

  function addTargetMonths(today, count) {
    const date = new Date(today.getFullYear(), today.getMonth() + count, 1);
    const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    date.setDate(Math.min(today.getDate(), lastDay));
    return _toISODate(date);
  }

  function catchUpBounds(today, selectedEnd, period, segments, current) {
    const todayISO = _toISODate(today);
    const first = _toISODate(_addDays(today, 1));
    const periodEnd = segmentEnd(current);
    const configuredEnds = [segmentEnd(period), ...segments.filter(seg => !period?.id || !(seg.periodId || seg.period_id) || String(seg.periodId || seg.period_id) === String(period.id)).map(segmentEnd)].filter(d => isTargetISO(d) && d >= first);
    const last = configuredEnds.sort().at(-1) || selectedEnd;
    const monthEnd = _toISODate(new Date(today.getFullYear(), today.getMonth() + 1, 0));
    return {
      first, last,
      periodEnd: isTargetISO(periodEnd) && periodEnd >= todayISO ? periodEnd : selectedEnd,
      monthEnd: monthEnd < last ? monthEnd : last,
      threeMonths: addTargetMonths(today, 3),
      sixMonths: addTargetMonths(today, 6),
    };
  }

  function validateTargetDate(value, bounds) {
    return isTargetISO(value) && value >= bounds.first && value <= bounds.last;
  }

  // Load only configured captions when the disclosure is opened, not at startup.
  async function loadTargetCountries(key) {
    const state = window.state;
    const travel = String(state?.activeTravelId || '');
    const period = String(state?.period?.id || '');
    const ids = getSegments().filter(s => String(s.periodId ?? s.period_id ?? period) === period).map(s => s.id).filter(Boolean);
    const client = typeof _tbGetSB === 'function' ? _tbGetSB() : null;
    if (!client || !travel || !period || !ids.length || window.tbIsOfflineMode?.() || window.navigator?.onLine === false) return;
    const fingerprint = JSON.stringify([key, ids]);
    if (targetCountryCache?.fingerprint === fingerprint) return targetCountryCache.pending;
    const entry = { key, fingerprint, rows: {} };
    targetCountryCache = entry;
    entry.pending = (async () => {
      try {
        const cfg = window.TB_CONST.TABLES;
        const { data, error } = await client.from(cfg.budget_segment_budget_reference_override)
          .select('budget_segment_id,country_code').eq('travel_id', travel).eq('period_id', period)
          .eq('is_enabled', true).in('budget_segment_id', ids);
        if (error || targetCountryCache !== entry || !data?.length) return;
        const codes = [...new Set(data.map(row => row.country_code).filter(c => /^[A-Z]{2,3}$/.test(c)))];
        if (!codes.length) return;
        const localCatalog = window.__tbBudgetReferenceCache?.countries ?? [];
        const names = Object.fromEntries(localCatalog.filter(row => codes.includes(row.country_code)).map(row => [row.country_code, row.country_name]));
        const missingNames = codes.filter(code => !names[code]);
        if (missingNames.length) {
          const catalog = await client.from(cfg.v_country_budget_reference_latest)
            .select('country_code,country_name').in('country_code', missingNames);
          for (const row of catalog.data || []) names[row.country_code] ||= row.country_name;
        }
        if (targetCountryCache === entry) {
          entry.rows = Object.fromEntries(data.map(row => [row.budget_segment_id,
            { code: row.country_code, name: names[row.country_code] }]));
        }
      } catch (_) { /* Captions are optional; the daily target still works offline. */ }
    })();
    return entry.pending;
  }

  function catchUpSegmentMetadata(date) {
    const segment = window.getBudgetSegmentForDate?.(date);
    const id = String(segment?.id || '');
    const key = id || [segmentStart(segment), segmentEnd(segment)].join('/');
    const cache = window.__tbBudgetReferenceCache;
    const scoped = cache && cache.travelId && String(cache.travelId) === String(window.state?.activeTravelId || '');
    const override = scoped && id ? cache.segmentOverrides?.[id] : null;
    const resolved = scoped && id ? cache.segmentResolved?.[id] : null;
    const fallback = targetCountryCache?.key === targetBudgetKey ? targetCountryCache.rows[id] : null;
    const countryCode = override?.country_code || segment?.country_code || resolved?.resolved_country_code
      || resolved?.reference_country_code || resolved?.country_code || fallback?.code || '';
    const catalog = scoped && Array.isArray(cache.countries) ? cache.countries : [];
    const match = catalog.find(row => String(row.country_code).toUpperCase() === String(countryCode).toUpperCase());
    // Prefer explicit labels/codes on the segment; no country may be inferred from FX.
    return {
      key, label: segment?.label || segment?.name || '',
      countryName: override?.country_name || segment?.country_name || resolved?.country_name || match?.country_name
        || (fallback?.code === countryCode ? fallback?.name : '') || '',
      countryCode,
    };
  }

  function buildCatchUp(today, end, gap, currency) {
    const days = [], budgets = [], metadata = [];
    for (let d = _addDays(today, 1); d <= end; d = _addDays(d, 1)) {
      const date = _toISODate(d);
      days.push(Date.parse(date));
      budgets.push(getDailyBudgetInRenderCurrency(date, currency));
      metadata.push(catchUpSegmentMetadata(date));
    }
    const { targets, reason, remaining } = allocateCatchUp(gap, budgets);
    if (!targets) return { gap, reason, remaining };
    const groups = [];
    for (let i = 0; i < days.length; i++) {
      const previous = groups.at(-1), budget = round2(budgets[i]), target = targets[i], meta = metadata[i];
      if (previous?.key === meta.key && previous.budget === budget) {
        previous.end = days[i];
        previous.target = Math.min(previous.target, target);
        previous.targetMax = Math.max(previous.targetMax, target);
        previous.targetCents += Math.round(target * 100);
        previous.dayCount++;
      } else groups.push({ start: days[i], end: days[i], budget, target, targetMax: target, targetCents: Math.round(target * 100), dayCount: 1, ...meta });
    }
    return { gap, groups, reason, remaining };
  }

  function buildSeries() {
    const scope = getKpiScope(), period = window.state?.period;
    const startISO = String(scope?.start || period?.start || '').slice(0, 10);
    const endISO = String(scope?.end || period?.end || '').slice(0, 10);
    const start = _parseISODate(startISO), end = _parseISODate(endISO);
    const currency = curveCurrency(scope), todayISO = todayStr(), today = _parseISODate(todayISO);
    if (!start || !end || end < start || !currency || !today) return null;
    const { points, current, firstActual, actualGap, interrupted, budgetGap } = buildTreasury(start, end, today, currency);
    const unsignedThreshold = Number(localStorage.getItem(window.TB_CONST?.LS_KEYS?.cashflow_threshold_eur || 'travelbudget_cashflow_threshold_eur_v1'));
    const threshold = window.fxConvert?.(unsignedThreshold > 0 ? unsignedThreshold : 500, 'EUR', currency);
    const lastActual = points.findLast(p => p.real !== null);
    const delta = lastActual?.budget != null ? round2(lastActual.real - lastActual.budget) : null;
    const todayX = Date.parse(todayISO);
    const catchUp = delta < 0 && lastActual?.x === todayX ? { today, gap: -delta,
      bounds: catchUpBounds(today, endISO, period, getSegments(), getTodaySegment()) } : null;
    return {
      points: splitTreasuryCrossings(points), current, currency, firstActual, actualGap, interrupted, budgetGap,
      threshold: Number.isFinite(threshold) ? threshold : null,
      delta, catchUp,
      lastActual, forecast: points.at(-1)?.forecast ?? null,
      today: Date.parse(todayISO), start: Date.parse(startISO), end: Date.parse(endISO),
    };
  }

  async function renderCashflowChart() {
    const T = window.tbT;
    // keep in sync with existing navigation
    if (window.activeView && window.activeView !== "dashboard") { _renderDeferred = true; return; }
    // Load category filter from localStorage (idempotent)
    if (!renderCashflowChart.__catsLoaded) {
      loadExcludedCats();
      renderCashflowChart.__catsLoaded = true;
    }

    const container = document.getElementById("solde-projection-container");
    if (!container) return;
    if (container.hidden) { _renderDeferred = true; return; }
    const zoom = _renderDeferred ? chart?.w.config.xaxis : null;
    _renderDeferred = false;

    if (typeof ApexCharts !== "function") {
      container.innerHTML = `<div class="card"><h2>${escapeHTML(T("cashflow.title"))}</h2><div class="muted">${escapeHTML(T("cashflow.apex_missing"))}</div></div>`;
      return;
    }

    let built = null;
    try {
      if (window.TB_PERF && TB_PERF.enabled) TB_PERF.mark("cashflow:render");
      built = buildSeries();
    } catch (err) {
      window.__cashflowChart = null;
      container.innerHTML = `
        <div class="card">
          <h2>${escapeHTML(T("cashflow.title"))}</h2>
          <div class="muted" style="margin-top:6px;">${escapeHTML(T("cashflow.error"))} ${escapeHTML(err && err.message ? err.message : String(err))}</div>
        </div>`;
      return;
    }

    if (window.TB_PERF && TB_PERF.enabled) TB_PERF.end("cashflow:render");

    if (!built) {
      container.innerHTML = `
        <div class="card">
          <h2>${escapeHTML(T("cashflow.title"))}</h2>
          <div class="muted" style="margin-top:6px;">${escapeHTML(T("cashflow.no_data"))} —</div>
        </div>`;
      return;
    }

    // Categories filter only the budget comparison, never posted cash
    const allCats = getAllCategories();
    const includedCatsCount = allCats.filter((c) => !isExcludedCategory(c)).length;
    const catsDetails = allCats.length
      ? `
          <details class="cashflow-cats">
            <summary>${escapeHTML(T("cashflow.categories_count", { included: includedCatsCount, total: allCats.length }))}</summary>
            <div class="tb-treasury-categories">
              <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
                <button type="button" class="btn" id="cashflowCatsAll" style="padding:4px 8px;">${escapeHTML(T("common.all_m"))}</button>
                <button type="button" class="btn" id="cashflowCatsNone" style="padding:4px 8px;">${escapeHTML(T("transactions.option.none_f"))}</button>
              </div>
              ${allCats
                .map((c) => {
                  const checked = !isExcludedCategory(c);
                  return `
                    <label style="display:flex; align-items:center; gap:8px; padding:4px 0;">
                      <input type="checkbox" class="cashflowCatCb" data-cat="${encodeURIComponent(c)}" ${checked ? "checked" : ""} ${isInternalCategory(c) ? "disabled" : ""}/>
                      <span>${escapeHTML(c)}</span>
                    </label>`;
                })
                .join("")}
            </div>
          </details>`
      : "";

    // Segment filter UI (range)
    const __sc = getKpiScope();
    const calendarLabel = window.TBKpiProjectionRules?.kpiCalendarPeriodLabel?.(__sc?.mode, window.tbGetLang?.());
    const scopeLabel = calendarLabel || ((__sc && __sc.mode === "period") ? T("cashflow.scope.whole_period")
      : (__sc && __sc.mode === "range") ? T("analysis.filter.range")
      : (__sc && __sc.mode === "seg") ? T("cashflow.scope.selected_period")
      : T("cashflow.scope.current_segment"));

    const lang = window.tbGetLang?.() || 'fr';
    const amountStyle = { style: 'currency', currency: built.currency, minimumFractionDigits: 0, maximumFractionDigits: 2 };
    const money = new Intl.NumberFormat(lang, amountStyle);
    const signedMoney = new Intl.NumberFormat(lang, { ...amountStyle, signDisplay: 'exceptZero' });
    const fullDate = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    const shortDate = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const actualGapText = built.interrupted ? T('cashflow.actual_interrupted') : built.firstActual !== null
      ? T('cashflow.actual_start').replace('{date}', shortDate.format(built.firstActual))
      : T('cashflow.actual_missing');
    const format = v => v == null ? '—' : money.format(v);
    const status = built.delta === null ? '' : built.delta > 0 ? 'ahead' : built.delta < 0 ? 'behind' : 'even';
    const labels = ['actual', 'budget', 'forecast', 'threshold'].map(k => T('cashflow.series.' + k));
    const estimateLabel = T('cashflow.series.estimated');
    const hasEstimate = built.points.some(p => p.estimated != null);
    const estimateColor = document.body.classList.contains('theme-dark') ? '#C7B8ED' : '#67528C';
    const focused = container.contains(document.activeElement) ? document.activeElement : null;
    const chartTheme = document.body.classList.contains("theme-dark") ? "dark" : "light";
    const dark = chartTheme === 'dark';
    const colors = dark ? ['#B5ECE9', '#84ACFF', '#75DFA6', '#8CEB9B', '#FF7490'] : ['#04343D', '#2563EB', '#16834F', '#8CEB9B', '#DC2626'];
    const danger = dark ? '#FF899A' : '#DC2626';
    const controlsOpen = container.querySelector('.tb-treasury-filters')?.open;
    const categoriesOpen = container.querySelector('.cashflow-cats')?.open;
    const catchUpOpen = container.querySelector('.tb-treasury-target')?.open;
    const catchUp = built.catchUp;
    const targetKey = JSON.stringify([window.state?.activeTravelId, window.state?.period?.id]);
    targetBudgetKey = targetKey;
    loadTargetPreference();
    const targetText = key => T('cashflow.target.' + key);
    const bounds = catchUp?.bounds;
    const customAvailable = bounds && bounds.first <= bounds.last;
    let countryDisplay;
    try { countryDisplay = new Intl.DisplayNames([lang], { type: 'region' }); } catch (_) {}
    const presetDeadlines = bounds ? { period: bounds.periodEnd, month: bounds.monthEnd,
      three_months: bounds.threeMonths, six_months: bounds.sixMonths } : {};
    const simulations = new Map();
    const simulate = deadline => {
      if (!simulations.has(deadline)) {
        simulations.set(deadline, buildCatchUp(catchUp.today, _parseISODate(deadline), catchUp.gap, built.currency));
      }
      return simulations.get(deadline);
    };
    // An already-zero budget does not make the simulation invalid. Only hide
    // horizons which would reduce a previously positive period to zero.
    const reducesPeriodToZero = result => result.groups?.some(g => g.budget > 0 && g.targetCents === 0);
    const visibleModes = catchUp ? targetModes.filter(mode => mode === 'custom'
      || !reducesPeriodToZero(simulate(presetDeadlines[mode]))) : [];
    const currentTargetMode = () => {
      const available = visibleModes.filter(mode => mode !== 'custom' || customAvailable);
      return available.includes(targetMode) ? targetMode : available[0];
    };
    const selectedTargetMode = currentTargetMode();
    const targetHint = key => `<p class="muted">${escapeHTML(targetText(key))}</p>`;
    const targetResults = () => {
      const mode = currentTargetMode();
      if (!mode) return targetHint('zero_period');
      const deadline = mode === 'custom' ? targetDate : presetDeadlines[mode];
      if (mode === 'custom' && !validateTargetDate(deadline, bounds)) {
        return targetHint(deadline ? 'invalid_date' : 'choose_date');
      }
      const result = simulate(deadline);
      if (mode === 'custom' && reducesPeriodToZero(result)) return targetHint('zero_period');
      const cutoff = `<p class="muted" data-cashflow-target-deadline="${escapeHTML(deadline)}">${escapeHTML(targetText('deadline'))} · ${escapeHTML(fullDate.format(Date.parse(deadline)))}</p>`;
      if (!result.groups) return `${cutoff}<p class="muted">${escapeHTML(targetText(result.reason))}</p>`;
      const insufficient = result.reason === 'insufficient';
      const shortfall = insufficient
        ? `<p class="tb-treasury-target-shortfall">${escapeHTML(targetText('remaining').replace('{amount}', format(result.remaining)))}</p>` : '';
      return `${cutoff}${shortfall}<ul>${result.groups.map(g => {
        const country = g.countryName || (/^[A-Z]{2}$/i.test(g.countryCode) ? countryDisplay?.of(g.countryCode.toUpperCase()) : '');
        const caption = [shortDate.formatRange(g.start, g.end), g.label, country].filter(Boolean).join(' · ');
        const target = g.target === g.targetMax ? format(g.target) : `≈ ${format(g.targetCents / g.dayCount / 100)}`;
        return `<li><div><b>${escapeHTML(caption)}</b><small>${escapeHTML(targetText('original'))} · ${escapeHTML(format(g.budget))}</small></div>
          <div><b>${escapeHTML(target)}</b><small>${escapeHTML(targetText(insufficient ? 'minimum' : 'daily'))}</small></div></li>`;
      }).join('')}</ul>`;
    };
    const targetDetails = catchUp ? `
      <details class="tb-treasury-target" ${catchUpOpen ? 'open' : ''}>
        <summary id="cf-catch-up">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/></svg>
          ${escapeHTML(targetText('open'))}
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>
        </summary>
        <div class="tb-treasury-target-panel">
          <div class="tb-treasury-target-head"><b>${escapeHTML(targetText('objective'))}</b>
            <span>${escapeHTML(targetText('gap'))} · <b>${escapeHTML(format(catchUp.gap))}</b></span></div>
          <fieldset><legend>${escapeHTML(targetText('deadline'))}</legend><div class="tb-treasury-target-options">
            ${visibleModes.map(mode => `<label><input type="radio" name="cf-target-deadline" id="cf-target-${mode}" value="${mode}" ${selectedTargetMode === mode ? 'checked' : ''} ${mode === 'custom' && !customAvailable ? 'disabled' : ''}>${escapeHTML(targetText(mode))}</label>`).join('')}
          </div></fieldset>
          <label class="tb-treasury-target-date" ${selectedTargetMode !== 'custom' ? 'hidden' : ''}>${escapeHTML(targetText('custom'))}
            <input id="cf-target-date" type="date" min="${bounds.first}" max="${bounds.last}" value="${isTargetISO(targetDate) ? targetDate : ''}" ${selectedTargetMode === 'custom' && targetDate && (!validateTargetDate(targetDate, bounds) || reducesPeriodToZero(simulate(targetDate))) ? 'aria-invalid="true"' : ''}>
          </label>
          <div class="tb-treasury-target-result" aria-live="polite">${targetResults()}</div>
          <p class="muted">${escapeHTML(targetText('estimate'))}</p>
        </div>
      </details>` : '';
    container.innerHTML = `
      <section class="card tb-treasury" aria-labelledby="cf-heading">
        <div class="tb-cashflow-toolbar">
          <div>
            <h2 id="cf-heading">${escapeHTML(T("cashflow.title"))}</h2>
            <div class="muted">${escapeHTML(fullDate.formatRange(built.start, built.end))} · ${escapeHTML(built.currency)}</div>
          </div>
          <details class="tb-treasury-filters" ${controlsOpen ? 'open' : ''}>
            <summary>${escapeHTML(T("cashflow.filters"))}</summary>
            <div class="tb-cashflow-actions">
              <span class="muted" data-cf-scope>${escapeHTML(scopeLabel)}</span>
              <label><input type="checkbox" id="cf-pending-exp" ${includePendingExpenses ? 'checked' : ''}> ${escapeHTML(T("cashflow.pending_expenses"))}</label>
              <label><input type="checkbox" id="cf-pending-inc" ${includePendingIncomes ? 'checked' : ''}> ${escapeHTML(T("cashflow.pending_income"))}</label>
              ${catsDetails}
              <button type="button" class="btn" id="cf-reset-zoom">${escapeHTML(T("dashboard.chart.reset_zoom"))}</button>
            </div>
          </details>
        </div>

        <dl class="tb-treasury-kpis">
          <div><dt>${escapeHTML(T("cashflow.current_wallet_balance"))}</dt><dd>${escapeHTML(format(built.current))}</dd></div>
          <div><dt>${escapeHTML(labels[2])} · ${escapeHTML(shortDate.format(built.end))}</dt><dd>${escapeHTML(format(built.forecast))}</dd></div>
        </dl>
        <div id="cashflowCurve" aria-label="${escapeHTML(T("cashflow.title"))}"></div>
        <div class="tb-treasury-footer">
          <ul class="tb-treasury-legend">
            ${labels.map((label, i) => `<li style="--cf-key:${i === 3 ? danger : colors[i]}">${escapeHTML(label)}</li>`).join('')}
            ${hasEstimate ? `<li style="--cf-key:${estimateColor}">${escapeHTML(estimateLabel)}</li>` : ''}
          </ul>
          <div class="tb-treasury-status" data-state="${status}" aria-live="polite">
            ${status ? `<strong>${escapeHTML(T('cashflow.status.' + status))}</strong><span>${escapeHTML(signedMoney.format(built.delta))} · ${escapeHTML(shortDate.format(built.lastActual.x))}</span>` : ''}
            ${hasEstimate ? `<p class="muted">${escapeHTML(T('cashflow.estimate_note'))}</p>` : ''}
            ${built.actualGap ? `<p class="muted">${escapeHTML(actualGapText)}</p>` : ''}
            ${built.budgetGap ? `<p class="muted">${escapeHTML(T('cashflow.history_gap'))}</p>` : ''}
          </div>
        </div>
        ${targetDetails}
      </section>
    `;
    const targetPanel = container.querySelector('.tb-treasury-target-panel');
    const targetDisclosure = targetPanel?.closest('details');
    const hydrateCountryCaptions = async () => {
      if (!targetDisclosure?.open) return;
      await loadTargetCountries(targetKey);
      if (targetDisclosure.isConnected && targetDisclosure.open && targetKey === targetBudgetKey) {
        simulations.clear();
        targetPanel.querySelector('.tb-treasury-target-result').innerHTML = targetResults();
      }
    };
    targetDisclosure?.addEventListener('toggle', hydrateCountryCaptions);
    if (targetDisclosure?.open) void hydrateCountryCaptions();
    targetPanel?.addEventListener('change', event => {
      const input = event.target;
      if (input.name === 'cf-target-deadline' && targetModes.includes(input.value)) {
        targetMode = input.value;
      } else if (input.id === 'cf-target-date') {
        targetMode = 'custom';
        targetDate = input.value;
        if (!targetDate || validateTargetDate(targetDate, bounds)) savedTargetDate = targetDate;
      } else return;
      saveTargetPreference();
      targetPanel.querySelector('.tb-treasury-target-date').hidden = targetMode !== 'custom';
      const dateInput = targetPanel.querySelector('#cf-target-date');
      if (targetMode === 'custom' && dateInput.value &&
          (!validateTargetDate(dateInput.value, bounds) || reducesPeriodToZero(simulate(dateInput.value)))) {
        dateInput.setAttribute('aria-invalid', 'true');
      } else dateInput.removeAttribute('aria-invalid');
      targetPanel.querySelector('.tb-treasury-target-result').innerHTML = targetResults();
    });
    if (categoriesOpen) container.querySelector('.cashflow-cats')?.setAttribute('open', '');
    if (focused?.id) document.getElementById(focused.id)?.focus({ preventScroll: true });
    else if (focused?.dataset.cat) container.querySelector(`[data-cat="${CSS.escape(focused.dataset.cat)}"]`)?.focus({ preventScroll: true });

    const mobile = container.clientWidth < 600;
    const series = ['real', 'budget', 'forecast'].map((k, i) => ({
      name: labels[i], type: 'line', data: built.points.map(p => ({ x: p.x, y: p[k] })),
    }));
    for (const sign of [1, -1]) {
      series.push({
        name: '', type: 'rangeArea',
        data: built.points.map(p => ({
          x: p.x,
          y: p.delta !== null && p.delta * sign >= 0 ? [Math.min(p.real, p.budget), Math.max(p.real, p.budget)] : [null, null],
        })),
      });
    }
    if (hasEstimate) {
      // Append so the stable indices of the real, budget, forecast and fills never change.
      series.push({ name: estimateLabel, type: 'line', data: built.points.map((p, i, points) => ({
        x: p.x, y: p.estimated ?? (points[i - 1]?.estimated != null && p.real !== null ? p.real : null),
      })) });
      colors.push(estimateColor);
    }
    const values = built.points.flatMap(p => [p.real, p.budget, p.forecast, p.estimated]).concat(built.threshold).filter(Number.isFinite);
    const lo = values.reduce((a, v) => Math.min(a, v), Infinity), hi = values.reduce((a, v) => Math.max(a, v), -Infinity);
    const pad = lo === hi ? Math.max(1, Math.abs(lo) * 0.05) : (hi - lo) * 0.07;
    const axis = new Intl.NumberFormat(lang, { notation: 'compact', maximumFractionDigits: 1 });
    const text = dark ? '#DCEDEF' : '#04343D';
    const todayInRange = built.today >= built.start && built.today <= built.end;
    const notice = (text, color) => ({ text, style: { color, background: dark ? '#15272F' : '#F5F8F7' } });
    const options = {
      chart: {
        type: 'line', height: mobile ? 260 : 380, width: '100%', foreColor: text,
        background: 'transparent', toolbar: { show: true },
        zoom: { enabled: true }, animations: { enabled: false },
      },
      series, colors,
      xaxis: { type: 'datetime', tickAmount: mobile ? 3 : 6, labels: { formatter: (_, ts) => Number.isFinite(ts) ? shortDate.format(ts) : '' } },
      yaxis: {
        min: Number.isFinite(lo) ? lo - pad : undefined,
        max: Number.isFinite(hi) ? hi + pad : undefined,
        tickAmount: 4, labels: { formatter: v => axis.format(v) },
      },
      stroke: { width: [3, 2, 3, 0, 0, 2], dashArray: [0, 6, 7, 0, 0, 4], curve: 'straight' },
      fill: { opacity: [1, 1, 1, 0.3, 0.18, 1] },
      markers: { size: 0, hover: { sizeOffset: 3 } },
      legend: { show: false },
      dataLabels: { enabled: false },
      tooltip: {
        theme: chartTheme, shared: true, intersect: false, enabledOnSeries: hasEstimate ? [0, 1, 2, 5] : [0, 1, 2],
        x: { formatter: ts => fullDate.format(ts) },
        y: { formatter: format },
      },
      grid: { borderColor: window.cssVar?.('--gridline', 'rgba(0,0,0,0.1)'), padding: { top: mobile ? 27 : 3, right: 16 } },
      annotations: {
        xaxis: todayInRange ? [
          { x: built.today, x2: built.end, fillColor: text, opacity: 0.04, borderColor: 'transparent' },
          { x: built.today, borderColor: text, label: { ...notice(T('common.today'), text), orientation: 'horizontal' } },
        ] : [],
        yaxis: built.threshold === null ? [] : [{
          y: built.threshold, borderColor: danger, strokeDashArray: 5,
          label: notice(`${T('cashflow.threshold_short')}: ${format(built.threshold)}`, danger),
        }],
        points: built.delta && built.lastActual ? [{
          x: built.lastActual.x, y: built.lastActual.real, marker: { size: 0 },
          label: { ...notice(signedMoney.format(built.delta), built.delta > 0 ? colors[2] : danger),
            offsetX: built.lastActual.x >= built.end - (built.end - built.start) / 6 ? -30 : 32, offsetY: -5 },
        }] : [],
      },
      theme: { mode: chartTheme },
    };

    const el = document.querySelector("#cashflowCurve");
    if (!el) return;

    try { if (chart) chart.destroy(); } catch (_) {}
    chart = new ApexCharts(el, options);
    await chart.render();
    // Keep the active window if a data refresh was requested while the chart was hidden.
    if (Number.isFinite(zoom?.min) && Number.isFinite(zoom.max) &&
        zoom.min >= built.start && zoom.max <= built.end) {
      await chart.zoomX(zoom.min, zoom.max);
    }
    window.__cashflowChart = chart; // debug contract

    const btn = document.getElementById("cf-reset-zoom");
    if (btn) btn.onclick = () => { try { chart.resetZoom(); } catch (_) {} };
    const cbExp = document.getElementById("cf-pending-exp");
    if (cbExp) cbExp.onchange = (e) => {
      includePendingExpenses = !!e.target.checked;
      try { localStorage.setItem("cashflow_include_pending_exp_v1", includePendingExpenses ? "1" : "0"); } catch (_) {}
      queueRenderCashflow();
    };

    const cbInc = document.getElementById("cf-pending-inc");
    if (cbInc) cbInc.onchange = (e) => {
      includePendingIncomes = !!e.target.checked;
      try { localStorage.setItem("cashflow_include_pending_inc_v1", includePendingIncomes ? "1" : "0"); } catch (_) {}
      queueRenderCashflow();
    };

    // Category filter UI
    const catCbs = container.querySelectorAll(".cashflowCatCb");
    catCbs.forEach((cb) => {
      cb.onchange = () => {
        let cat = cb.getAttribute("data-cat") || "";
        try { cat = decodeURIComponent(cat); } catch (_) {}
        if (!cat) return;
        if (isInternalCategory(cat)) { cb.checked = false; return; }
        if (cb.checked) excludedCats.delete(cat);
        else excludedCats.add(cat);
        saveExcludedCats();
        queueRenderCashflow();
      };
    });

    const btnAll = document.getElementById("cashflowCatsAll");
    const btnNone = document.getElementById("cashflowCatsNone");
    if (btnAll) btnAll.onclick = () => {
      excludedCats.clear();
      saveExcludedCats();
      queueRenderCashflow();
    };
    if (btnNone) btnNone.onclick = () => {
      getAllCategories().forEach((c) => excludedCats.add(c));
      saveExcludedCats();
      queueRenderCashflow();
    };
  }

  // expose for checks
  window.renderCashflowChart = queueRenderCashflow;
  window.tbRequestCashflowCurveRender = queueRenderCashflow;
  window.tbResumeCashflowCurve = () => { if (_renderDeferred || !chart) return queueRenderCashflow(); };

  

  function _runCashflowInit() {
    // Re-render when data/state is refreshed.
    // The app event bus emits both typed events (tb:*) and the legacy 'data:updated'.
    try {
      document.addEventListener("data:updated", queueRenderCashflow);
      document.addEventListener("tb:fx:updated", queueRenderCashflow);
    } catch (_) {}
    // Fallback render only if no regular dashboard render has happened yet.
    setTimeout(() => {
      try {
        if (!window.__cashflowChart && (typeof window.activeView === "undefined" || window.activeView === "dashboard")) {
          queueRenderCashflow();
        }
      } catch (_) {}
    }, 300);
  }

  // IMPORTANT: legacy scripts are injected dynamically by /src/main.js.
  // If we register DOMContentLoaded after it already fired, it will never run.
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", _runCashflowInit);
  } else {
    _runCashflowInit();
  }
})();
