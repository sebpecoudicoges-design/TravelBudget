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

    if (low === "week" || low === "month") {
      const range = window.TBKpiProjectionRules?.resolveKpiCalendarRange?.(low, window.getDisplayDateISO?.() || todayStr());
      if (range) return { mode: low, start: range.startISO, end: range.endISO, segId: null, segBase: null };
    }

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
        if (cat && excludedCats.has(cat)) continue;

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

  function buildTreasury(start, end, today, target) {
    const state = window.state;
    const wallets = new Map((state.wallets || []).map(w => [String(w.id), w]));
    const txs = (state.transactions || []).filter(t => t && txMatchesActiveTravel(t));
    const histories = new Map(), pendingByDay = new Map(), transferOpenings = new Map();
    const iso = window.toLocalISODate || _toISODate;
    const each = window.forEachDateInclusive || _forEachDateInclusive;
    const todayISO = iso(today), tomorrow = _addDays(today, 1);
    const stamp = v => typeof v === 'number' ? v : Date.parse(v);
    for (const [id, wallet] of wallets) {
      const opening = stamp(wallet.createdAt ?? wallet.created_at);
      const snapshot = stamp(wallet.balanceSnapshotAt ?? wallet.balance_snapshot_at);
      const opened = Number.isFinite(opening) ? iso(new Date(opening)) : null;
      const floor = Number.isFinite(snapshot) ? iso(new Date(snapshot)) : opened;
      histories.set(id, {
        snapshot, floor: floor || todayISO, opened,
        value: toRenderForDate(Number(window.tbGetWalletEffectiveBalance?.(id) ?? wallet.balance), wallet.currency, todayISO, target),
        moves: new Map(),
      });
    }
    const transferId = t => t.internalTransferId ?? t.internal_transfer_id;
    // A transfer into a newly tracked wallet cannot move just its source leg
    // to a day before the receiving wallet participates in the total.
    for (const t of txs) {
      const id = transferId(t);
      if (!id) continue;
      const opened = histories.get(String(t.walletId ?? t.wallet_id ?? ''))?.opened;
      if (opened && opened > (transferOpenings.get(id) || '')) transferOpenings.set(id, opened);
    }
    function add(map, k, value) {
      const total = map.has(k) ? map.get(k) : 0;
      map.set(k, total === null || value === null ? null : total + value);
    }
    for (const t of txs) {
      const type = String(t.type || '').toLowerCase();
      if ((type !== 'expense' && type !== 'income') || shouldHideFromBudgetViews(t)) continue;
      const range = txCashDateRange(t);
      if (!range) continue;
      const amount = safeNum(t.amount) * (type === 'expense' ? -1 : 1);
      if ((t.payNow ?? t.pay_now) !== false) {
        const history = histories.get(String(t.walletId ?? t.wallet_id ?? ''));
        if (!history) continue;
        const recordedDay = iso(range.start);
        const day = [recordedDay, history.opened, transferOpenings.get(transferId(t))]
          .reduce((latest, date) => date && date > latest ? date : latest, recordedDay);
        const paidAt = stamp(t.paidAt ?? t.paid_at ?? t.createdAt ?? t.created_at);
        if (Number.isFinite(history.snapshot) && Number.isFinite(paidAt) && paidAt < history.snapshot) continue;
        if (day <= todayISO) add(history.moves, day, toRenderForDate(amount, t.currency, day, target));
      } else if ((t.affectsCash ?? !isTripBudgetOnlyTx(t)) &&
                 (type === 'expense' ? includePendingExpenses : includePendingIncomes)) {
        const first = range.start < start && start <= today ? start : range.start;
        const last = range.end > end ? end : range.end;
        each(first, last, d => {
          const k = iso(d < tomorrow ? tomorrow : d);
          add(pendingByDay, k, toRenderForDate(amount / daysInclusive(range.start, range.end), t.currency, k, target));
        });
      }
    }
    const past = new Map();
    const firstCashDay = start < today ? start : today;
    for (let d = today; d >= firstCashDay; d = _addDays(d, -1)) {
      const k = iso(d);
      let total = histories.size ? 0 : null;
      for (const history of histories.values()) {
        const beforeOpening = history.opened && k < history.opened;
        if (beforeOpening) continue;
        const value = k !== todayISO && k < history.floor ? null : history.value;
        total = total === null || value === null ? null : total + value;
        const change = history.moves.get(k);
        history.value = history.value === null || change === null ? null : history.value - (change || 0);
      }
      past.set(k, total);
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
          convertAmount: (amount, currency) => {
            const value = toRenderForDate(amount, currency, k, target);
            if (value === null) ratesKnown = false;
            return value;
          },
        });
        projected = daily === null || pending === null || !ratesKnown ? null : projected - remaining + (pending || 0);
        if (projected !== null) forecast = round2(projected);
      }
      if (d >= start) {
        if (d <= today ? budgetDelta === null : forecast === null) budgetGap = true;
        points.push({ x: Date.parse(k), real, budget, forecast });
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
    if (cents.reduce((sum, value) => sum + value, 0) < need) return { reason: 'insufficient' };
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

  function buildCatchUp(today, end, gap, currency) {
    const days = [], budgets = [];
    const iso = window.toLocalISODate || _toISODate;
    for (let d = _addDays(today, 1); d <= end; d = _addDays(d, 1)) {
      const date = iso(d);
      days.push(Date.parse(date));
      budgets.push(getDailyBudgetInRenderCurrency(date, currency));
    }
    const { targets, reason } = allocateCatchUp(gap, budgets);
    if (reason) return { gap, reason };
    const groups = [];
    for (let i = 0; i < days.length; i++) {
      const previous = groups.at(-1), budget = round2(budgets[i]), target = targets[i];
      if (previous?.budget === budget && previous?.target === target) previous.end = days[i];
      else groups.push({ start: days[i], end: days[i], budget, target });
    }
    return { gap, groups };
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
    const catchUp = delta < 0 && lastActual?.x === todayX ? buildCatchUp(today, end, -delta, currency) : null;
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
    if (typeof window.activeView !== "undefined" && window.activeView !== "dashboard") return;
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
    const includedCatsCount = allCats.filter((c) => !excludedCats.has(c)).length;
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
                  const checked = !excludedCats.has(c);
                  return `
                    <label style="display:flex; align-items:center; gap:8px; padding:4px 0;">
                      <input type="checkbox" class="cashflowCatCb" data-cat="${encodeURIComponent(c)}" ${checked ? "checked" : ""}/>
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
    const focused = container.contains(document.activeElement) ? document.activeElement : null;
    const chartTheme = document.body.classList.contains("theme-dark") ? "dark" : "light";
    const dark = chartTheme === 'dark';
    const colors = dark ? ['#B5ECE9', '#84ACFF', '#75DFA6', '#8CEB9B', '#FF7490'] : ['#04343D', '#2563EB', '#16834F', '#8CEB9B', '#DC2626'];
    const danger = dark ? '#FF899A' : '#DC2626';
    const controlsOpen = container.querySelector('.tb-treasury-filters')?.open;
    const categoriesOpen = container.querySelector('.cashflow-cats')?.open;
    const catchUpOpen = container.querySelector('.tb-treasury-target')?.open;
    const catchUp = built.catchUp;
    const targetDetails = catchUp ? `
      <details class="tb-treasury-target" ${catchUpOpen ? 'open' : ''}>
        <summary class="btn" id="cf-catch-up">${escapeHTML(T('cashflow.target.open'))}</summary>
        <div>
          <p>${escapeHTML(T('cashflow.target.gap'))} : <b>${escapeHTML(format(catchUp.gap))}</b></p>
          ${catchUp.reason ? `<p class="muted">${escapeHTML(T('cashflow.target.' + catchUp.reason))}</p>` : `
            <ul>${catchUp.groups.map(g => `<li>
              <span class="muted">${escapeHTML(shortDate.formatRange(g.start, g.end))} · ${escapeHTML(T('cashflow.target.original'))} : ${escapeHTML(format(g.budget))}</span>
              <b>${escapeHTML(T('cashflow.target.daily'))} : ${escapeHTML(format(g.target))}</b>
            </li>`).join('')}</ul>
          `}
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
          </ul>
          <div class="tb-treasury-status" data-state="${status}" aria-live="polite">
            ${status ? `<strong>${escapeHTML(T('cashflow.status.' + status))}</strong><span>${escapeHTML(signedMoney.format(built.delta))} · ${escapeHTML(shortDate.format(built.lastActual.x))}</span>` : ''}
            ${built.actualGap ? `<p class="muted">${escapeHTML(actualGapText)}</p>` : ''}
            ${built.budgetGap ? `<p class="muted">${escapeHTML(T('cashflow.history_gap'))}</p>` : ''}
            ${targetDetails}
          </div>
        </div>
      </section>
    `;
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
    const values = built.points.flatMap(p => [p.real, p.budget, p.forecast]).concat(built.threshold).filter(Number.isFinite);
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
      stroke: { width: [3, 2, 3, 0, 0], dashArray: [0, 6, 7, 0, 0], curve: 'straight' },
      fill: { opacity: [1, 1, 1, 0.3, 0.18] },
      markers: { size: 0, hover: { sizeOffset: 3 } },
      legend: { show: false },
      dataLabels: { enabled: false },
      tooltip: {
        theme: chartTheme, shared: true, intersect: false, enabledOnSeries: [0, 1, 2],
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
