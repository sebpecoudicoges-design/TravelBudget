/* =========================
   KPI + Render (micro animation)
   ========================= */

function budgetClass(v) {
  if (v >= state.period.dailyBudgetBase * 0.7) return "good";
  if (v >= state.period.dailyBudgetBase * 0.35) return "warn";
  return "bad";
}

function _activeTravelIdKpi() {
  try { return String(window.state?.activeTravelId || state?.activeTravelId || ""); } catch (_) { return ""; }
}

function _txMatchesActiveTravelKpi(tx) {
  return window.TBKpiHealthRules?.txMatchesActiveTravel?.(tx, _activeTravelIdKpi()) ?? true;
}

function _txAffectsBudgetKpi(tx) {
  try { if (typeof window.tbTxAffectsBudget === 'function') return !!window.tbTxAffectsBudget(tx); } catch (_) {}
  return window.TBKpiHealthRules?.txAffectsBudget?.(tx) ?? false;
}

function _txAffectsCashKpi(tx) {
  try { if (typeof window.tbTxAffectsCash === 'function') return !!window.tbTxAffectsCash(tx); } catch (_) {}
  return window.TBKpiHealthRules?.txAffectsCash?.(tx) ?? true;
}

function _kpiNormText(s) {
  return window.TBKpiHealthRules?.normText?.(s) ?? String(s || "").toLowerCase().trim();
}

function _kpiNutritionFoods() {
  try {
    if (Array.isArray(window.state?.nutritionFoods)) return window.state.nutritionFoods;
    const key = window.TB_CONST?.LS_KEYS?.nutrition_food_cache || "travelbudget_nutrition_food_cache_v1";
    const rows = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(rows) ? rows : [];
  } catch (_) {
    return [];
  }
}

function _kpiFoodForNutritionItem(item) {
  const key = String(item?.food_key || item?.foodKey || "");
  return _kpiNutritionFoods().find((food) => String(food?.key || "") === key) || { key, name: item?.label || key, tags: [] };
}

function _kpiAlcoholForFood(food, grams) {
  try {
    if (window.Core?.nutritionRules?.alcoholForGrams) return window.Core.nutritionRules.alcoholForGrams(food, grams);
  } catch (_) {}
  return window.TBKpiHealthRules?.alcoholForFood?.(food, grams) || { gramsAlcohol: 0, standardDrinks: 0 };
}

function _kpiIsInternalMovementTx(tx) {
  try {
    if (typeof window.tbIsInternalMovement === "function" && window.tbIsInternalMovement(tx)) return true;
  } catch (_) {}
  return window.TBKpiHealthRules?.isInternalMovementTx?.(tx) ?? false;
}

function _kpiIsTripLinkedTx(tx) {
  return window.TBKpiHealthRules?.isTripLinkedTx?.(tx) ?? false;
}

function _kpiIsCashPendingProjectionTx(tx) {
  return window.TBKpiHealthRules?.isCashPendingProjectionTx?.(tx, { activeTravelId: _activeTravelIdKpi() }) ?? false;
}

function _kpiActivitySummaryForDate(dateISO) {
  const day = String(dateISO || '').slice(0, 10);
  const activityKcal = (typeof window.tbActivityKcalForDay === "function")
    ? window.tbActivityKcalForDay(day)
    : null;
  return window.TBKpiHealthRules?.activitySummaryForDate?.(day, { state: window.state || state || {}, activityKcal })
    || { sportCount: 0, sportKcal: 0, workCount: 0, workKcal: 0, workMinutes: 0 };
}

function _kpiBodyMetric(key, fallback) {
  try {
    const ls = window.TB_CONST?.LS_KEYS || {};
    const map = {
      weight: ls.sport_body_weight || "travelbudget_sport_body_weight_v1",
      height: ls.sport_body_height || "travelbudget_sport_body_height_v1",
      birthdate: ls.body_birthdate || "travelbudget_body_birthdate_v1",
      age: ls.body_age || "travelbudget_body_age_v1",
      sex: ls.body_sex || "travelbudget_body_sex_v1",
      bmr: ls.body_bmr || "travelbudget_body_bmr_v1",
    };
    const raw = (key === "weight" || key === "height")
      ? (window.tbReadScopedLocalStorage ? window.tbReadScopedLocalStorage(map[key], fallback) : localStorage.getItem(map[key]))
      : localStorage.getItem(map[key]);
    return raw === null || raw === "" ? fallback : raw;
  } catch (_) {
    return fallback;
  }
}

function _kpiAgeFromBirthDate(value) {
  if (window.Core?.bodyEnergyRules?.ageFromBirthDate) return window.Core.bodyEnergyRules.ageFromBirthDate(value);
  return window.TBKpiHealthRules?.ageFromBirthDate?.(value, new Date()) ?? 0;
}

function _kpiBaselineKcal() {
  return window.TBKpiHealthRules?.baselineKcal?.({ readBodyMetric: _kpiBodyMetric, now: new Date() }) ?? 1200;
}

function _kpiNutritionGoal() {
  try {
    if (typeof window.tbLoadHealthGoal === "function") return window.tbLoadHealthGoal();
    const key = `${window.TB_CONST?.LS_KEYS?.health_goal || "travelbudget_health_goal_v1"}::${window.sbUser?.id || "anon"}`;
    const raw = JSON.parse(localStorage.getItem(key) || "{}");
    const modeRaw = String(raw.mode || "bulk");
    return {
      mode: ["bulk", "maintenance", "cut"].includes(modeRaw) ? modeRaw : "maintenance",
      surplusKcal: Math.max(300, Math.min(500, Math.round(Number(raw.surplusKcal) || 350))),
      deficitKcal: Math.max(250, Math.min(500, Math.round(Number(raw.deficitKcal) || 300))),
    };
  } catch (_) {
    return { mode: "bulk", surplusKcal: 350, deficitKcal: 300 };
  }
}

function _kpiNutritionSummaryForDate(dateISO) {
  return window.TBKpiHealthRules?.nutritionSummaryForDate?.(dateISO, {
    state: window.state || state || {},
    foods: _kpiNutritionFoods(),
    alcoholForGrams: window.Core?.nutritionRules?.alcoholForGrams || null,
  }) || { mealCount: 0, itemCount: 0, kcal: 0, protein: 0, carbs: 0, fat: 0, drinkWaterMl: 0, foodWaterMl: 0, alcoholDrinks: 0, alcoholGrams: 0, alcoholEntries: [] };
}

function _kpiSleepSummaryForDate(dateISO) {
  const readRows = () => {
    try {
      if (window.state?.nutritionSleep && typeof window.state.nutritionSleep === "object") return window.state.nutritionSleep;
      const lsKey = window.TB_CONST?.LS_KEYS?.nutrition_sleep || "travelbudget_nutrition_sleep_v1";
      const scoped = `${lsKey}::${window.sbUser?.id || "anon"}`;
      return JSON.parse(localStorage.getItem(scoped) || "{}") || {};
    } catch (_) {
      return {};
    }
  };
  return window.TBKpiHealthRules?.sleepSummaryForDate?.(dateISO, {
    rows: readRows(),
    todayISO: typeof window.toLocalISODate === "function" ? window.toLocalISODate(new Date()) : new Date().toISOString().slice(0, 10),
  }) || { hours: 0, quality: "ok", nightDay: "" };
}

function _kpiOffsetDateISO(day, offsetDays) {
  return window.TBKpiHealthRules?.offsetDateISO?.(day, offsetDays, typeof window.toLocalISODate === "function" ? window.toLocalISODate(new Date()) : new Date().toISOString().slice(0, 10))
    || String(day || "").slice(0, 10);
}

function _kpiAlcoholWeekSummaryForDate(dateISO) {
  const rows = [];
  for (let i = 6; i >= 0; i -= 1) {
    const day = _kpiOffsetDateISO(dateISO, -i);
    const nutrition = _kpiNutritionSummaryForDate(day);
    rows.push({ day, drinks: Number(nutrition.alcoholDrinks) || 0 });
  }
  return {
    rows,
    drinks: rows.reduce((sum, row) => sum + row.drinks, 0),
    drinkingDays: rows.filter((row) => row.drinks > 0.05).length,
  };
}

function _kpiHealthSummaryForDate(dateISO, activity) {
  return window.TBKpiHealthRules?.healthSummaryForDate?.(dateISO, {
    activity,
    state: window.state || state || {},
    foods: _kpiNutritionFoods(),
    sleepRows: _kpiSleepSummaryForDate(dateISO) ? (() => {
      try {
        if (window.state?.nutritionSleep && typeof window.state.nutritionSleep === "object") return window.state.nutritionSleep;
        const lsKey = window.TB_CONST?.LS_KEYS?.nutrition_sleep || "travelbudget_nutrition_sleep_v1";
        return JSON.parse(localStorage.getItem(`${lsKey}::${window.sbUser?.id || "anon"}`) || "{}") || {};
      } catch (_) { return {}; }
    })() : {},
    readBodyMetric: _kpiBodyMetric,
    nutritionGoal: _kpiNutritionGoal(),
    todayISO: typeof window.toLocalISODate === "function" ? window.toLocalISODate(new Date()) : new Date().toISOString().slice(0, 10),
    now: new Date(),
    alcoholForGrams: window.Core?.nutritionRules?.alcoholForGrams || null,
  }) || { score: 0, level: "bad", label: "A corriger", advice: "Module KPI sante indisponible." };
}

const TB_KPI_HEALTH_EN = Object.freeze({
  "Sante": "Health",
  "Suivi du jour": "Today’s overview",
  "Nutrition · sport · travail · sommeil": "Nutrition · sport · work · sleep",
  "Energie a maintenant": "Energy so far",
  "Balance actuelle": "Current balance",
  "Eau bue": "Water drunk",
  "Sommeil": "Sleep",
  "Charge": "Activity",
  "Eau aliments": "Water from food",
  "Comprendre le score": "Understand the score",
  "Besoin jour complet": "Full-day needs",
  "Objectif a cette heure": "Target at this time",
  "Score energie": "Energy score",
  "Score eau": "Hydration score",
  "Score proteines": "Protein score",
  "Score sommeil": "Sleep score",
  "Score alcool": "Alcohol score",
  "Alcool": "Alcohol",
  "jour": "today",
  "semaine": "this week",
  "Base metabolique": "Metabolic baseline",
  "Sport + travail": "Sport + work",
  "Objectif nutrition": "Nutrition goal",
  "Proteines": "Protein",
  "Non saisi": "Not logged",
  "nuit du": "night of",
  "prise de masse": "muscle gain",
  "perte douce": "gentle weight loss",
  "maintien / recomposition": "maintenance / recomposition",
  "Equilibre": "Balanced",
  "A surveiller": "Watch closely",
  "A corriger": "Needs attention",
  "Module KPI sante indisponible.": "Health KPIs are unavailable.",
  "Ajoute tes repas pour activer une lecture sante fiable.": "Log your meals for a more reliable health overview.",
  "Saisir la journée": "Log today’s food",
  "Ajoute au moins un repas pour fiabiliser le score et les conseils.": "Log at least one meal for a more reliable score and suggestions.",
  "Energie maintenant": "Energy so far",
  "Energie haute": "High energy intake",
  "Energie stable": "Steady energy intake",
  "Hydratation": "Hydration",
  "Recuperation": "Recovery",
  "Alcool semaine": "Weekly alcohol",
  "Charge elevee": "High activity",
  "Renseigne la nuit pour que le score recuperation soit fiable.": "Log last night’s sleep for a more reliable recovery score.",
  "Nuit courte : garde la charge raisonnable et privilegie sommeil ce soir.": "After a short night, keep exertion moderate and prioritise sleep tonight.",
  "Tu es deja haut pour l'heure. Garde le prochain apport plus leger, eau et legumes.": "Your intake is already high for this time of day. Keep the next meal light, with water and vegetables.",
  "Tu depasses le repere jour de 2 verres standard. Vise eau, repas simple et pause alcool demain.": "You’re over the daily guide of two standard drinks. Prioritise water, a simple meal and taking a break from alcohol tomorrow.",
  "La semaine depasse 10 verres standard. Planifie des jours sans alcool.": "You’re over ten standard drinks for the week. Plan some alcohol-free days.",
  "Sport + travail sont hauts : pense glucides utiles, proteines et repos.": "Activity from sport and work is high. Consider carbohydrates, protein and rest.",
  "Equilibre correct entre besoins, nutrition, eau et charge.": "Your intake, hydration and activity are in balance.",
  "Hydratation a completer : l'objectif suit l'eau bue, pas l'eau des aliments.": "Aim for more drinking water. This target excludes water from food.",
  "Deficit marque avec activite : prevois proteines et glucides utiles.": "Your intake is well below your activity-adjusted target. Consider protein and carbohydrates.",
  "Journee haute en kcal : vise leger, eau et legumes au prochain repas.": "Energy intake is high today. Keep the next meal light, with water and vegetables.",
  "Nuit courte : allege la charge et vise recuperation.": "After a short night, ease up on exertion and focus on recovery.",
  "Charge forte : pense recuperation, sommeil et proteines.": "You’ve been active today. Prioritise recovery, sleep and protein.",
  "energie eloignee de l'objectif actuel": "energy intake far from the current target",
  "eau bue faible": "not enough water drunk",
  "proteines sous cible": "protein below target",
  "recuperation courte": "limited recovery",
  "alcool au-dessus du repere jour": "alcohol above the daily guide",
  "alcool au-dessus du repere semaine": "alcohol above the weekly guide",
  "Il manque environ {n} kcal a cette heure. Vise un repas simple ou un encas utile.": "You’re about {n} kcal short at this time. Consider a simple meal or snack.",
  "Tu es proche du rythme du jour. Reste environ {n} kcal sur la journee.": "You’re close to today’s target pace. About {n} kcal remain today.",
  "Encore {n} ml d'eau bue a viser. L'eau des aliments reste separee.": "Aim for {n} ml more drinking water. Water from food is tracked separately.",
  "Ajoute environ {n} g : fromage blanc, skyr, oeufs, poulet, thon ou whey.": "Aim for about {n} g more protein, for example from yoghurt, eggs, chicken, tuna or whey."
});

function _translateKpiHealthToEnglish(text) {
  if (Object.hasOwn(TB_KPI_HEALTH_EN, text)) return TB_KPI_HEALTH_EN[text];
  const number = text.match(/\d+/)?.[0];
  if (number && Object.hasOwn(TB_KPI_HEALTH_EN, text.replace(number, "{n}"))) {
    return TB_KPI_HEALTH_EN[text.replace(number, "{n}")].replace("{n}", number);
  }
  const reasons = text.match(/^Score bas surtout: (.+)\.$/)?.[1];
  if (reasons) return "Main reasons for a low score: " + reasons.split(", ").map(reason => TB_KPI_HEALTH_EN[reason] || reason).join(", ") + ".";
  return text;
}

function _kpiHealthActionRows(h) {
  return window.TBKpiHealthRules?.healthActionRows?.(h) || [];
}


try {
  window.tbComputeHealthSummaryForDate = function tbComputeHealthSummaryForDate(dateISO, activity) {
    return _kpiHealthSummaryForDate(dateISO, activity || _kpiActivitySummaryForDate(dateISO));
  };
} catch (_) {}
function netPendingEUR(rangeStartISO, rangeEndISO) {
  return window.TBKpiProjectionRules?.netPendingAmount?.({
    transactions: state.transactions || [],
    rangeStartISO,
    rangeEndISO,
    isPendingTransaction: _kpiIsCashPendingProjectionTx,
    convertAmount: (amount, currency) => amountToEUR(amount, currency),
  }) || 0;
}

function _kpiDatesOverlap(aStartISO, aEndISO, bStartISO, bEndISO) {
  return window.TBKpiProjectionRules?.datesOverlap?.(aStartISO, aEndISO, bStartISO, bEndISO) ?? true;
}

function _kpiTripNetRowInRange(row, rangeStartISO, rangeEndISO) {
  return window.TBKpiProjectionRules?.tripNetRowInRange?.(row, rangeStartISO, rangeEndISO, Array.isArray(state?.periods) ? state.periods : []) ?? true;
}

function fmtKPICompact(v) {
  return window.TBKpiProjectionRules?.fmtKpiCompact?.(v) ?? String(Math.round(Number(v) || 0));
}

function projectedEndDisplayWithOptions(opts) {
  // Current wallets + optional pending cash - unused daily allowances.

  const includeUnpaid = !!opts?.includeUnpaid;
const scopeRaw = String(opts?.scope || "segment");
const scope = scopeRaw.toLowerCase();
const calendarScope = scope === "week" || scope === "month";
const todayISO = (typeof window.getDisplayDateISO === "function") ? window.getDisplayDateISO() : toLocalISODate(new Date());

  function _eurRateForDate(cur, dateISO) {
    const c = String(cur || "EUR").toUpperCase();
    if (c === "EUR") return 1;

    // Segment override (fixed)
    if (typeof getBudgetSegmentForDate === "function") {
      const seg = getBudgetSegmentForDate(dateISO);
      const segCur = String(seg?.baseCurrency || "").toUpperCase();
      const segMode = String(seg?.fxMode || "").toLowerCase();
      const segRate = Number(seg?.eurBaseRateFixed);
      if (segCur && c === segCur && segMode === "fixed" && Number.isFinite(segRate) && segRate > 0) return segRate;
    }

    const periodBase = String(state?.period?.baseCurrency || "").toUpperCase();
    const periodRate = Number(state?.period?.eurBaseRate);
    if (periodBase && c === periodBase && Number.isFinite(periodRate) && periodRate > 0) return periodRate;

    // Live FX cache
    if (typeof window.fxGetEurRates === "function") {
      const rates = window.fxGetEurRates() || {};
      const r = Number(rates[c]);
      if (Number.isFinite(r) && r > 0) return r;
    }

    return null;
  }

  function _toEURSafe(amount, cur, dateISO) {
    const a = Number(amount) || 0;
    const c = String(cur || "EUR").toUpperCase();
    if (c === "EUR") return a;
    const r = _eurRateForDate(c, dateISO);
    if (!(Number.isFinite(r) && r > 0)) {
      try {
        window.__kpiFxMiss = window.__kpiFxMiss || {};
        const k = c + "->EUR";
        window.__kpiFxMiss[k] = (window.__kpiFxMiss[k] || 0) + 1;
      } catch (_) {}
      return 0;
    }
    return a / r;
  }
  function _tripNetBalancesEUR(dateISO, rangeStartISO, rangeEndISO) {
    const rows = Array.isArray(state?.tripNetBalances) && state.tripNetBalances.length
      ? state.tripNetBalances
      : (Array.isArray(window.__tripState?.globalNetRows) ? window.__tripState.globalNetRows : []);
    return window.TBKpiProjectionRules?.tripNetBalancesAmount?.({
      rows,
      periods: Array.isArray(state?.periods) ? state.periods : [],
      rangeStartISO,
      rangeEndISO,
      baseCurrency: state?.period?.baseCurrency || "EUR",
      convertAmount: (amount, currency) => {
        if (String(currency || "EUR").toUpperCase() === "EUR") return Number(amount) || 0;
        try {
          if (typeof window.fxConvert === "function") return window.fxConvert(amount, currency, "EUR");
        } catch (_) {}
        return NaN;
      },
    }) || 0;
  }

  let totalNowEUR = 0;
  for (const w of (state.wallets || [])) {
    const bal = (typeof window.tbGetWalletEffectiveBalance === "function")
  ? Number(window.tbGetWalletEffectiveBalance(w.id) || 0)
  : (Number(w.balance) || 0);
    const cur = w.currency || "EUR";
    totalNowEUR += _toEURSafe(bal, cur, todayISO);
  }

const horizonStartISO = String(opts?.rangeStartISO || todayISO);

let horizonEndISO = String(opts?.rangeEndISO || (state?.period?.end || todayISO));
try {
  if (!opts?.rangeEndISO) {
    if (scope === "period") {
      horizonEndISO = String(state?.period?.end || todayISO);
    } else if (scopeRaw.startsWith("seg:")) {
      const segId = scopeRaw.slice(4);
      const seg = (state.budgetSegments || []).find(s => String(s.id) === String(segId));
      if (seg && (seg.end || seg.end_date)) horizonEndISO = String(seg.end || seg.end_date);
    } else if (scopeRaw.startsWith("range:")) {
      const parts = scopeRaw.split(":");
      if (parts[2]) horizonEndISO = String(parts[2]);
    } else if (typeof getBudgetSegmentForDate === "function") {
      const seg0 = getBudgetSegmentForDate(todayISO);
      if (seg0 && (seg0.end || seg0.end_date)) horizonEndISO = String(seg0.end || seg0.end_date);
    }
  }
} catch (_) {}

  const pendingEUR = includeUnpaid
    ? ((Number(netPendingEUR(horizonStartISO, horizonEndISO)) || 0) + _tripNetBalancesEUR(todayISO, horizonStartISO, horizonEndISO))
    : 0;

  // Do not reserve cash already counted in the wallet or pending total.
  const budgetRules = window.Core.dailyBudgetRules;
  const projectionRules = window.TBKpiProjectionRules;
  const activeTravelId = String(state?.activeTravelId || "");
  const transactions = (state.transactions || []).filter(tx => budgetRules.transactionMatchesTravel(tx, activeTravelId));
  const walletIds = new Set((state.wallets || []).map(w => String(w.id)));
  function _cashAlreadyAccounted(tx) {
    const walletId = String(tx.walletId ?? tx.wallet_id ?? "");
    return (walletIds.has(walletId) && budgetRules.transactionAffectsCash(tx)) || (
      includeUnpaid && _kpiIsCashPendingProjectionTx(tx)
      && projectionRules?.pendingTxOverlaps?.(tx, horizonStartISO, horizonEndISO)
    );
  }

  // Do not reserve unused allowances for elapsed days.
  let forecastEUR = 0;
  const start = parseISODateOrNull(todayISO);
  const end = parseISODateOrNull(horizonEndISO);
  if (start && end) {
    forEachDateInclusive(start, end, (d) => {
      const ds = toLocalISODate(d);
      if (calendarScope && !periodContains(ds)) return;
      let cur = String(state?.period?.baseCurrency || "EUR").toUpperCase();
      let daily = Number(state?.period?.dailyBudgetBase || 0);
      try {
        if (ds === todayISO && typeof getDailyBudgetInfoForDate === "function") {
          const info = getDailyBudgetInfoForDate(ds);
          const infoCur = String(info?.baseCurrency || '').toUpperCase();
          const configuredDaily = Number(info?.daily);
          if (infoCur) cur = infoCur;
          if (Number.isFinite(configuredDaily)) {
            // Keep today's income offsets.
            daily = configuredDaily - (info?.rows || []).reduce((sum, row) => sum + Math.min(0, Number(row.amountBase) || 0), 0);
          }
        } else if (typeof getBudgetSegmentForDate === "function") {
          const seg = getBudgetSegmentForDate(ds);
          if (seg) {
            const segCur = String(seg?.baseCurrency || seg?.base_currency || "").toUpperCase();
            const segDaily = Number(seg?.dailyBudgetBase ?? seg?.daily_budget_base);
            if (segCur) cur = segCur;
            if (Number.isFinite(segDaily)) daily = segDaily;
          }
        }
      } catch (_) {}

      const dailyEUR = _toEURSafe(Math.max(0, daily), cur, ds);
      forecastEUR += window.Core.dailyBudgetRules.remainingCashBudgetForDate({
        transactions, dateISO: ds, dailyBudget: dailyEUR, isCashAccounted: _cashAlreadyAccounted,
        convertAmount: (amount, currency) => _toEURSafe(amount, currency, ds),
      });
    });
  }

  return (totalNowEUR + pendingEUR) - forecastEUR;
}


function _toBaseForDate(amount, cur, dateISO) {
  const a = Number(amount) || 0;
  const from = String(cur || "EUR").toUpperCase();
  const base = String(state?.period?.baseCurrency || "EUR").toUpperCase();
  if (from === base) return a;

  const rFrom = _eurRateForDate(from, dateISO);
  const rBase = _eurRateForDate(base, dateISO);

  // If we can't convert reliably, return 0 (better than exploding projections).
  if (!(rFrom && rBase)) {
    // Optional debug hook (throttled)
    try {
      window.__kpiFxMiss = window.__kpiFxMiss || {};
      const k = from + "->" + base;
      window.__kpiFxMiss[k] = (window.__kpiFxMiss[k] || 0) + 1;
    } catch (_) {}
    return 0;
  }

  // EUR pivot: amount(from) / (EUR->from) = EUR, then * (EUR->base)
  return (a / rFrom) * rBase;
}


// NOTE: orphaned projection snippet removed (was causing Illegal return statement at top-level).



/* =========================
   CASH helpers
   ========================= */

// Cash wallets definition:
// - Prefer explicit wallet.type === 'cash' (Option 2)
// - Fallback: name contains "cash" (legacy)
function _getCashWallets() {
  return window.TBKpiCashRules?.getCashWallets?.(state.wallets || [])
    || (state.wallets || []).filter(w => String(w?.type || "").toLowerCase() === "cash");
}

// Amount convertible to BASE with current engine:
// - BASE currency itself
// - EUR (via EUR-BASE)
// Otherwise: not convertible (FX missing)
function _toBaseSafe(amount, currency) {
  const base = (typeof window.getDisplayCurrency === 'function') ? window.getDisplayCurrency(window.getDisplayDateISO()) : state?.period?.baseCurrency;
  return window.TBKpiCashRules?.toBaseSafe?.(amount, currency, {
    baseCurrency: base,
    exchangeRates: state.exchangeRates || {},
    fxConvert: (typeof window.fxConvert === "function") ? window.fxConvert : null,
  }) || { ok: false, v: 0 };
}


function _sumCashWalletsBase() {
  const base = (typeof window.getDisplayCurrency === 'function') ? window.getDisplayCurrency(window.getDisplayDateISO()) : state?.period?.baseCurrency;
  return window.TBKpiCashRules?.sumCashWalletsBase?.(state.wallets || [], {
    baseCurrency: base,
    exchangeRates: state.exchangeRates || {},
    fxConvert: (typeof window.fxConvert === "function") ? window.fxConvert : null,
    effectiveBalance: (typeof window.tbGetWalletEffectiveBalance === "function")
      ? (wallet) => window.tbGetWalletEffectiveBalance(wallet.id)
      : null,
  }) || { totalBase: 0, excluded: [] };
}

/* =========================
   Cash runway (UX): based on real cash expenses
   ========================= */
function cashRunwayInfo(windowDays = 7) {
  const base = state.period.baseCurrency;
  return window.TBKpiCashRules?.cashRunwayInfo?.({
    wallets: state.wallets || [],
    transactions: state.transactions || [],
    period: state.period || {},
    baseCurrency: base,
    exchangeRates: state.exchangeRates || {},
    fxConvert: (typeof window.fxConvert === "function") ? window.fxConvert : null,
    effectiveBalance: (typeof window.tbGetWalletEffectiveBalance === "function") ? (wallet) => window.tbGetWalletEffectiveBalance(wallet.id) : null,
    activeTravelId: _activeTravelIdKpi(),
    txMatchesActiveTravel: _txMatchesActiveTravelKpi,
    txAffectsCash: _txAffectsCashKpi,
    isInternalMovement: (tx) => {
      try { return (typeof window.tbIsInternalMovement === 'function') ? window.tbIsInternalMovement(tx) : _kpiIsInternalMovementTx(tx); }
      catch (_) { return _kpiIsInternalMovementTx(tx); }
    },
    txCashDate: (tx) => (typeof tbTxCashDate === 'function') ? tbTxCashDate(tx) : tx.dateStart,
    windowDays,
    now: new Date(),
  }) || null;
}

/* =========================
   Cash conservative cover (UX): based on allocations/budget usage
   ========================= */
function cashConservativeInfo() {
  const base = state.period.baseCurrency;
  return window.TBKpiCashRules?.cashConservativeInfo?.({
    wallets: state.wallets || [],
    period: state.period || {},
    baseCurrency: base,
    exchangeRates: state.exchangeRates || {},
    fxConvert: (typeof window.fxConvert === "function") ? window.fxConvert : null,
    effectiveBalance: (typeof window.tbGetWalletEffectiveBalance === "function") ? (wallet) => window.tbGetWalletEffectiveBalance(wallet.id) : null,
    periodContains: (typeof periodContains === "function") ? periodContains : (() => true),
    getDailyBudgetForDate: (typeof getDailyBudgetForDate === "function") ? getDailyBudgetForDate : (() => 0),
    now: new Date(),
  }) || null;
}

function _daysPill(daysLeft, labelPrefix) {
  return window.TBKpiProjectionRules?.daysPill?.(daysLeft, labelPrefix)
    || { level: "good", text: `${labelPrefix}: ∞` };
}

function _renderTodayDetailsHTML(dateStr) {
  const info = (typeof getDailyBudgetInfoForDate === "function")
    ? getDailyBudgetInfoForDate(dateStr)
    : { baseCurrency: state?.period?.baseCurrency };
  const fallbackBase = String(info?.baseCurrency || state?.period?.baseCurrency || "EUR").toUpperCase();
  const details = Array.isArray(info?.rows) ? info.rows : [];
  return window.TBKpiView?.renderKpiTodayDetails?.({
    rows: details,
    fallbackBase,
    emptyLabel: window.tbGetLang?.() === "en" ? "No details" : "Aucun détail",
  }) || "";
}

function _sumWalletsDisplay(dateStr) {
  const base = (typeof window.getDisplayCurrency === "function") ? window.getDisplayCurrency(dateStr) : (state?.period?.baseCurrency || "EUR");
  return window.TBKpiProjectionRules?.sumWalletsDisplay?.({
    wallets: state.wallets || [],
    dateISO: dateStr,
    baseCurrency: base,
    effectiveBalance: (wallet) => (typeof window.tbGetWalletEffectiveBalance === "function")
      ? window.tbGetWalletEffectiveBalance(wallet.id)
      : wallet?.balance,
    amountToDisplayForDate: (typeof window.amountToDisplayForDate === "function") ? window.amountToDisplayForDate : null,
    amountToBase,
  }) || 0;
}


function _addDaysISO(dateStr, days) {
  return window.TBKpiProjectionRules?.addDaysISO?.(dateStr, days, toLocalISODate) || dateStr;
}

function _pilotageInsights(scopeMeta) {
  const today = toLocalISODate(new Date());
  const kind = String(scopeMeta?.kind || "segment");
  const startISO = String(scopeMeta?.startISO || "").slice(0,10);
  const endISO = String(scopeMeta?.endISO || "").slice(0,10);

  // Pilotage should align with the user's projection toggle.
  // If enabled, we include pending amounts (to pay / to receive) in the balance.
  const includePending = (localStorage.getItem("travelbudget_kpi_projection_include_unpaid_v1") === "1");

  // Anchor day for calculations:
  // - default: today
  // - if scope starts in the future, anchor = scope start
  // - if scope ended in the past, nothing useful to show
  let anchorISO = today;
  const tD = parseISODateOrNull(today);
  const sD = parseISODateOrNull(startISO);
  const eD = parseISODateOrNull(endISO);
  if (!tD || !eD) return null;
  if (sD && clampMidnight(sD) > clampMidnight(tD)) anchorISO = startISO;
  const aD = parseISODateOrNull(anchorISO);
  if (!aD) return null;
  if (clampMidnight(aD) > clampMidnight(eD)) return null;

  const info = (typeof getDailyBudgetInfoForDate === "function")
    ? getDailyBudgetInfoForDate(anchorISO)
    : { remaining: getDailyBudgetForDate(anchorISO), daily: state?.period?.dailyBudgetBase || 0, baseCurrency: state?.period?.baseCurrency || "EUR" };

  const base = String(info.baseCurrency || state?.period?.baseCurrency || "EUR").toUpperCase();
  if (!base) return null;

  // Remaining horizon (inclusive)
  const daysRemaining = Math.max(1, dayCountInclusive(clampMidnight(aD), clampMidnight(eD)));

  // --- FX helpers (pilotage must be stable even when the scope spans multiple segments/currencies)
  function _pilotRatesForDate(dateISO) {
    try {
      if (typeof getBudgetSegmentForDate === "function" && typeof fxRatesForSegment === "function") {
        const seg = getBudgetSegmentForDate(dateISO);
        return fxRatesForSegment(seg);
      }
    } catch (_) {}
    return (typeof window.fxGetEurRates === "function") ? window.fxGetEurRates() : {};
  }

  function _toEUR(amount, cur, dateISO) {
    const a = Number(amount) || 0;
    const c = String(cur || "EUR").toUpperCase();
    if (c === "EUR") return a;
    try {
      if (typeof window.fxConvert === "function") {
        const rates = _pilotRatesForDate(dateISO || today);
        const out = window.fxConvert(a, c, "EUR", rates);
        if (out !== null && isFinite(out)) return out;
      }
    } catch (_) {}
    if (typeof amountToEUR === "function") return amountToEUR(a, c);
    return a;
  }

  function _fromEUR(amountEUR, toCur, dateISO) {
    const a = Number(amountEUR) || 0;
    const c = String(toCur || "EUR").toUpperCase();
    if (c === "EUR") return a;
    try {
      if (typeof window.fxConvert === "function") {
        const rates = _pilotRatesForDate(dateISO || today);
        const out = window.fxConvert(a, "EUR", c, rates);
        if (out !== null && isFinite(out)) return out;
      }
    } catch (_) {}
    // fallback legacy: if only EUR<->BASE is supported, this may be approximate.
    if (typeof eurToAmount === "function") return eurToAmount(a, c);
    return a;
  }

  // Balance in EUR (pivot), optionally including pending.
  let walletTotalEUR = 0;
  for (const w of (state.wallets || [])) {
    const bal = (typeof window.tbGetWalletEffectiveBalance === "function")
      ? Number(window.tbGetWalletEffectiveBalance(w.id) || 0)
      : (Number(w.balance) || 0);
    const cur = String(w.currency || "EUR").toUpperCase();
    walletTotalEUR += _toEUR(bal, cur, anchorISO);
  }

  let pendingEUR = 0;
  try {
    if (includePending && typeof netPendingEUR === "function") {
      pendingEUR = Number(netPendingEUR(anchorISO, endISO)) || 0;
    }
    if (includePending) {
      const rows = Array.isArray(state?.tripNetBalances) && state.tripNetBalances.length
        ? state.tripNetBalances
        : (Array.isArray(window.__tripState?.globalNetRows) ? window.__tripState.globalNetRows : []);
      pendingEUR += window.TBKpiProjectionRules?.tripNetBalancesAmount?.({
        rows,
        periods: Array.isArray(state?.periods) ? state.periods : [],
        rangeStartISO: anchorISO,
        rangeEndISO: endISO,
        baseCurrency: state?.period?.baseCurrency || "EUR",
        convertAmount: (amount, currency) => {
          try {
            if (typeof window.fxConvert === "function") {
              const direct = window.fxConvert(amount, currency, "EUR");
              if (direct !== null && Number.isFinite(direct)) return direct;
              return window.fxConvert(amount, currency, "EUR", _pilotRatesForDate(anchorISO));
            }
          } catch (_) {}
          return NaN;
        },
      }) || 0;
    }
  } catch (_) {}

  const balanceEUR = walletTotalEUR + pendingEUR;
  const balanceBase = _fromEUR(balanceEUR, base, anchorISO);

  // Planned spend over the horizon (uses the daily budgets of each segment, converted to EUR).
  let plannedSpendEUR = 0;
  try {
    const segs = Array.isArray(state?.budgetSegments) ? state.budgetSegments.slice() : [];
    segs.sort((a,b) => String(a.start||a.start_date||"").localeCompare(String(b.start||b.start_date||"")));
    const a0 = clampMidnight(aD);
    const e0 = clampMidnight(eD);
    for (const seg of segs) {
      const ss = String(seg.start || seg.start_date || "").slice(0,10);
      const ee = String(seg.end || seg.end_date || "").slice(0,10);
      const sDt = parseISODateOrNull(ss);
      const eDt = parseISODateOrNull(ee);
      if (!sDt || !eDt) continue;
      const sM = clampMidnight(sDt);
      const eM = clampMidnight(eDt);
      // overlap with [anchor, end]
      const lo = (sM > a0) ? sM : a0;
      const hi = (eM < e0) ? eM : e0;
      if (lo > hi) continue;
      const days = Math.max(1, dayCountInclusive(lo, hi));
      const segBase = String(seg.baseCurrency || seg.base_currency || base).toUpperCase();
      const segDaily = Number(seg.dailyBudgetBase || seg.daily_budget_base || seg.daily || seg.daily_budget || 0) || 0;
      const dailyEUR = _toEUR(segDaily, segBase, ss || anchorISO);
      plannedSpendEUR += dailyEUR * days;
    }
  } catch (_) {}

  // If we couldn't compute from segments (unexpected state), fallback to current daily * days.
  const fallbackDaily = Number(info.daily || 0);
  if (!(plannedSpendEUR > 0) && kind !== "week" && kind !== "month") {
    plannedSpendEUR = _toEUR(fallbackDaily, base, anchorISO) * daysRemaining;
  }

  const avgPlannedDailyEUR = plannedSpendEUR / daysRemaining;
  const currentDaily = _fromEUR(avgPlannedDailyEUR, base, anchorISO);

  // Cible: finir à 0 (on pourra rendre paramétrable plus tard)
  const targetEnd = 0;

  // Recommended daily (average) to reach target at end of horizon.
  const recommendedDaily = (balanceBase - targetEnd) / daysRemaining;

  // Si tu gardes ton budget actuel, où tu finis ?
  // Projected end balance if we follow the planned daily budgets across segments.
  const projectedEndEUR = balanceEUR - plannedSpendEUR;
  const projectedEndBalance = _fromEUR(projectedEndEUR, base, anchorISO);

  // Jusqu’à quand tu tiens avec le budget actuel (date estimée)
  const daysAtCurrent = (currentDaily > 0) ? Math.floor(balanceBase / currentDaily) : Infinity;
  const zeroDate = isFinite(daysAtCurrent)
    ? _addDaysISO(anchorISO, Math.max(0, daysAtCurrent))
    : "—";

  // Décision courte
  const en = window.tbGetLang?.() === "en";
  let decision = en ? "On track" : "Aligné";
  let decisionLevel = "good";

  if (currentDaily <= 0) {
    decision = en ? "Invalid daily budget" : "Budget/j invalide";
    decisionLevel = "warn";
  } else {
    const ratio = recommendedDaily / currentDaily;
    if (ratio < 0.95) {
      decision = en ? "Reduce" : "Réduire";
      decisionLevel = "warn";
      if (ratio < 0.75) decisionLevel = "bad";
    } else if (ratio > 1.05) {
      decision = en ? "Increase" : "Augmenter";
      decisionLevel = "good";
    } else {
      decision = en ? "On track" : "Aligné";
      decisionLevel = "good";
    }
  }

  return {
    kind,
    base,
    today: anchorISO,
    end: endISO,
    start: startISO,
    daysRemaining,
    balanceBase,
    currentDaily,
    recommendedDaily,
    projectedEndBalance,
    zeroDate,
    decision,
    decisionLevel,
  };
}

function _signPillClass(v) {
  return window.TBKpiProjectionRules?.signPillClass?.(v, state?.period?.dailyBudgetBase || 1) || "good";
}

/* =========================
   KPI render
   ========================= */
function renderKPI() {
  try { if (window.TB_PERF && TB_PERF.enabled) TB_PERF.mark("kpi:render"); } catch (_) {}
  const __out = (function(){

  const kpi = document.getElementById("kpi");
  const T = window.tbT || ((k) => k);

  if (!kpi) return;

  const today = toLocalISODate(new Date());
  // Display date can later be driven by UI (state.uiDateISO). If absent, it defaults to today.
  const displayDateISO = (typeof window.getDisplayDateISO === "function") ? window.getDisplayDateISO() : today;
  try {
    const hasActivity = window.state?.activityDataLoaded === true
      && Array.isArray(window.state?.sportSessions)
      && Array.isArray(window.state?.workDays);
    if (!hasActivity && !window.__TB_KPI_ACTIVITY_LOADING__ && typeof window.tbEnsureActivityData === "function") {
      const pending = window.tbEnsureActivityData({ reason: "kpi" });
      window.__TB_KPI_ACTIVITY_LOADING__ = pending;
      pending
        .then((result) => {
          if (window.__TB_KPI_ACTIVITY_LOADING__ !== pending) return;
          window.__TB_KPI_ACTIVITY_LOADING__ = false;
          if (result?.loaded && typeof renderKPI === "function") renderKPI();
        })
        .catch(() => { if (window.__TB_KPI_ACTIVITY_LOADING__ === pending) window.__TB_KPI_ACTIVITY_LOADING__ = false; });
    }
  } catch (_) {}
  try {
    const hasNutrition = window.state?.nutritionKpiDataLoaded === true
      && Array.isArray(window.state?.nutritionMeals)
      && Array.isArray(window.state?.nutritionMealItems);
    if (!hasNutrition && !window.__TB_KPI_NUTRITION_LOADING__ && typeof window.tbEnsureNutritionKpiData === "function") {
      const pending = window.tbEnsureNutritionKpiData({ reason: "kpi" });
      window.__TB_KPI_NUTRITION_LOADING__ = pending;
      pending
        .then((result) => {
          if (window.__TB_KPI_NUTRITION_LOADING__ !== pending) return;
          window.__TB_KPI_NUTRITION_LOADING__ = false;
          if (result?.loaded && typeof renderKPI === "function") renderKPI();
        })
        .catch(() => { if (window.__TB_KPI_NUTRITION_LOADING__ === pending) window.__TB_KPI_NUTRITION_LOADING__ = false; });
    }
  } catch (_) {}
  const infoToday = (typeof getDailyBudgetInfoForDate === "function")
    ? getDailyBudgetInfoForDate(displayDateISO)
    : { remaining: getDailyBudgetForDate(displayDateISO), daily: state.period.dailyBudgetBase, baseCurrency: state.period.baseCurrency };
  const base = String(infoToday.baseCurrency || state.period.baseCurrency || "EUR").toUpperCase();
  const accountBaseCurrency = String(state?.user?.baseCurrency || "EUR").toUpperCase();

  // FX KPI: account base currency expressed in the current period currency.
  let fxRateText = "—";
  try {
    const rates = (typeof fxRatesForSegment === "function" && typeof getBudgetSegmentForDate === "function")
      ? fxRatesForSegment(getBudgetSegmentForDate(displayDateISO))
      : (typeof window.fxGetEurRates === "function" ? window.fxGetEurRates() : {});
    if (base === accountBaseCurrency) {
      fxRateText = `1 ${accountBaseCurrency} = 1.000 ${base}`;
    } else if (typeof window.fxConvert === "function") {
      const v = window.fxConvert(1, accountBaseCurrency, base, rates);
      if (v !== null && isFinite(v)) fxRateText = `1 ${accountBaseCurrency} = ${Number(v).toFixed(3)} ${base}`;
    }
  } catch (_) {}


  const budgetToday = Number(infoToday.remaining) || getDailyBudgetForDate(displayDateISO);
  const includeUnpaid = (localStorage.getItem("travelbudget_kpi_projection_include_unpaid_v1") === "1");
  const kpiScope = (localStorage.getItem("travelbudget_kpi_projection_scope_v1") || "segment");
  const displayCur = base;
  // Account base currency: controls display for Total wallets + Projection (not segment-dependent)
  const displayCurPivot = accountBaseCurrency;

  function _toEUR(amount, cur, dateISO) {
    const a = Number(amount) || 0;
    const c = String(cur || "EUR").toUpperCase();
    if (c === "EUR") return a;

    if (typeof window.fxConvert === "function" && typeof getBudgetSegmentForDate === "function") {
      const seg = getBudgetSegmentForDate(dateISO || today);
      const rates = (typeof fxRatesForSegment === "function")
        ? fxRatesForSegment(seg)
        : (typeof window.fxGetEurRates === "function" ? window.fxGetEurRates() : {});
      const out = window.fxConvert(a, c, "EUR", rates);
      if (out !== null && isFinite(out)) return out;
    }

    // fallback legacy (only reliable for BASE<->EUR)
    if (typeof amountToEUR === "function") return amountToEUR(a, c);
    return a;
  }

  function _toPivot(amount, cur, dateISO) {
    const a = Number(amount) || 0;
    const from = String(cur || "EUR").toUpperCase();
    const to = String(displayCurPivot || "EUR").toUpperCase();
    if (from === to) return a;

    // Prefer cross FX engine (supports non-EUR cross via EUR pivot)
    if (typeof window.fxConvert === "function" && typeof getBudgetSegmentForDate === "function") {
      const seg = getBudgetSegmentForDate(dateISO || today);
      const rates = (typeof fxRatesForSegment === "function")
        ? fxRatesForSegment(seg)
        : (typeof window.fxGetEurRates === "function" ? window.fxGetEurRates() : {});
      const out = window.fxConvert(a, from, to, rates);
      if (out !== null && isFinite(out)) return out;
    }

    // Fallback: go through EUR
    const eur = _toEUR(a, from, dateISO);
    if (to === "EUR") return eur;
    try {
      const seg = (typeof getBudgetSegmentForDate === "function") ? getBudgetSegmentForDate(dateISO || today) : null;
      const rates = (typeof fxRatesForSegment === "function")
        ? fxRatesForSegment(seg)
        : (typeof window.fxGetEurRates === "function" ? window.fxGetEurRates() : {});
      const out2 = (typeof window.fxConvert === "function") ? window.fxConvert(eur, "EUR", to, rates) : null;
      if (out2 !== null && isFinite(out2)) return out2;
    } catch (_) {}
    return eur;
  }

  function _toPivotStrict(amount, cur, dateISO) {
    const a = Number(amount) || 0;
    const from = String(cur || "EUR").toUpperCase();
    const to = String(displayCurPivot || "EUR").toUpperCase();
    if (from === to) return a;
    try {
      if (typeof window.fxConvert === "function") {
        const direct = window.fxConvert(a, from, to);
        if (direct !== null && isFinite(direct)) return direct;
        const seg = (typeof getBudgetSegmentForDate === "function") ? getBudgetSegmentForDate(dateISO || today) : null;
        const rates = (typeof fxRatesForSegment === "function")
          ? fxRatesForSegment(seg)
          : (typeof window.fxGetEurRates === "function" ? window.fxGetEurRates() : {});
        const out = window.fxConvert(a, from, to, rates);
        if (out !== null && isFinite(out)) return out;
      }
    } catch (_) {}
    return null;
  }

  function _tripNetBalancesPivot(dateISO, rangeStartISO, rangeEndISO) {
    const rows = Array.isArray(state?.tripNetBalances) && state.tripNetBalances.length
      ? state.tripNetBalances
      : (Array.isArray(window.__tripState?.globalNetRows) ? window.__tripState.globalNetRows : []);
    return window.TBKpiProjectionRules?.tripNetBalancesAmount?.({
      rows,
      periods: Array.isArray(state?.periods) ? state.periods : [],
      rangeStartISO,
      rangeEndISO,
      baseCurrency: state?.period?.baseCurrency || "EUR",
      convertAmount: (amount, currency) => _toPivotStrict(amount, currency, dateISO),
    }) || 0;
  }

  // Total wallets:
  // - primary value in account base currency (pivot)
  // - secondary value in the current display segment currency (display date segment)
  let walletTotalEUR = 0; // kept name for backward compat in template
  let walletTotalBase = 0;
  let walletBlockedPivot = 0;
  let hasBlockedWallet = false;
  for (const w of (state.wallets || [])) {
    const bal = (typeof window.tbGetWalletEffectiveBalance === "function")
      ? Number(window.tbGetWalletEffectiveBalance(w.id) || 0)
      : (Number(w.balance) || 0);
    const cur = w.currency || "EUR";
    walletTotalEUR += _toPivot(bal, cur, displayDateISO);
    const locked = window.TBDashboardView?.walletAvailableAmounts?.(w,bal)?.blocked || 0;
    if (locked > 0) {
      hasBlockedWallet = true;
      const converted = _toPivotStrict(locked,cur,displayDateISO);
      walletBlockedPivot = converted === null ? NaN : walletBlockedPivot + converted;
    }

    // Segment/base view for the current display date
    if (typeof window.amountToDisplayForDate === "function") {
      walletTotalBase += window.amountToDisplayForDate(bal, cur, displayDateISO);
    } else if (typeof window.amountToBudgetBaseForDate === "function") {
      walletTotalBase += window.amountToBudgetBaseForDate(bal, cur, displayDateISO);
    } else {
      walletTotalBase += bal;
    }
  }

  function _kpiParseScope(raw) {
    return window.TBKpiProjectionRules?.parseKpiScope?.(raw) || { kind: "segment", raw: String(raw || "segment") };
  }

  function _kpiSegmentResolver(parsed) {
    const selected = parsed?.kind === "seg"
      ? (state?.budgetSegments || []).find((segment) => String(segment?.id || "") === String(parsed.segId || ""))
      : null;
    if (selected) return () => selected;
    return (typeof getBudgetSegmentForDate === "function") ? getBudgetSegmentForDate : null;
  }

  function _kpiResolveHorizonEndISO(scope, todayISO) {
    const parsed = _kpiParseScope(scope);
    return window.TBKpiProjectionRules?.resolveKpiHorizonEnd?.(scope, todayISO, {
      period: state?.period || {},
      getBudgetSegmentForDate: _kpiSegmentResolver(parsed),
    }) ?? state?.period?.end;
  }
  const _kpiHorizonEndISO = _kpiResolveHorizonEndISO(kpiScope, displayDateISO);
  let pendingTransactionsEUR = 0;
  let pendingTripsDisplay = 0;
  let pendingDisplay = 0;
  let totalDisplay = walletTotalEUR;
  let projEndEUR = 0;
  let projEndDisplay = 0;
  let pendingDetailHTML = "";

  // =========================
  // - fixes ReferenceError: scopeOptionsHTML is not defined
  // - supports: segment / period / week / month / seg:<id> / range:<start>:<end>
  // =========================
  function _kpiResolveRange(parsed, refISO) {
    return window.TBKpiProjectionRules?.resolveKpiRange?.(parsed, refISO, {
      period: state?.period || {},
      getBudgetSegmentForDate: _kpiSegmentResolver(parsed),
    }) || { startISO: String(state?.period?.start || "").slice(0,10), endISO: String(state?.period?.end || "").slice(0,10) };
  }

  const _parsedScope = _kpiParseScope(kpiScope);
  const _rrPilot = _kpiResolveRange(_parsedScope, displayDateISO);
  const _scopeValForSelect = (_parsedScope.kind === "seg")
    ? `seg:${_parsedScope.segId}`
    : (_parsedScope.kind === "range")
      ? "range"
      : _parsedScope.kind;

  // Build scope options HTML once per render
  const _segs = Array.isArray(state?.budgetSegments) ? state.budgetSegments.slice() : [];
  _segs.sort((a,b) => String(a.start||a.start_date||"").localeCompare(String(b.start||b.start_date||"")));
  const _lang = (window.tbGetLang && tbGetLang()) || "fr";
  const _labSeg = (_lang === "en") ? "Current segment" : "Segment courant";
  const _labPeriod = (_lang === "en") ? "Whole trip" : "Tout le voyage";
  const _labRange = (_lang === "en") ? "Date range…" : "Date à date…";
  const _labPer = (_lang === "en") ? "Period" : "Periode";

  function _pendingTxOverlaps(tx, rangeStartISO, rangeEndISO) {
    return window.TBKpiProjectionRules?.pendingTxOverlaps?.(tx, rangeStartISO, rangeEndISO) ?? true;
  }

  function _pendingAmountText(value, cur) {
    return window.TBKpiProjectionRules?.pendingAmountText?.(value, cur) || `${Math.round(Number(value) || 0)} ${cur || ""}`.trim();
  }

  function _pendingProjectionItems(rangeStartISO, rangeEndISO) {
    const tripRows = Array.isArray(state?.tripNetBalances) && state.tripNetBalances.length
      ? state.tripNetBalances
      : (Array.isArray(window.__tripState?.globalNetRows) ? window.__tripState.globalNetRows : []);
    return window.TBKpiProjectionRules?.pendingProjectionItems?.({
      transactions: state.transactions || [],
      tripRows,
      periods: state.periods || [],
      rangeStartISO,
      rangeEndISO,
      displayDateISO,
      baseCurrency: state?.period?.baseCurrency || "EUR",
      lang: _lang,
      isPendingTransaction: _kpiIsCashPendingProjectionTx,
      toPivot: _toPivot,
      toPivotStrict: _toPivotStrict,
      normalizeText: _kpiNormText,
    }) || [];
  }

  const _pendingRangeStartISO = String(_rrPilot.startISO || displayDateISO).slice(0, 10);
  const _pendingRangeEndISO = String(_rrPilot.endISO || _kpiHorizonEndISO || displayDateISO).slice(0, 10);
  pendingTransactionsEUR = includeUnpaid ? (Number(netPendingEUR(_pendingRangeStartISO, _pendingRangeEndISO)) || 0) : 0;
  pendingTripsDisplay = includeUnpaid ? _tripNetBalancesPivot(displayDateISO, _pendingRangeStartISO, _pendingRangeEndISO) : 0;
  pendingDisplay = includeUnpaid ? (_toPivot(pendingTransactionsEUR, "EUR", displayDateISO) + pendingTripsDisplay) : 0;
  totalDisplay = walletTotalEUR + (includeUnpaid ? pendingDisplay : 0);
  projEndEUR = projectedEndDisplayWithOptions({ includeUnpaid, scope: kpiScope, rangeStartISO: _pendingRangeStartISO, rangeEndISO: _pendingRangeEndISO });
  projEndDisplay = _toPivot(projEndEUR, "EUR", displayDateISO);
  if (includeUnpaid) {
    const items = _pendingProjectionItems(_pendingRangeStartISO, _pendingRangeEndISO);
    const empty = _lang === "en" ? "No receivable/payable item in this range." : "Aucun élément à recevoir / à payer dans cette plage.";
    const detailLabel = _lang === "en" ? "Details" : "Détail";
    const rangeLabel = `${_pendingRangeStartISO} → ${_pendingRangeEndISO}`;
    pendingDetailHTML = window.TBKpiView?.renderKpiPendingDetail?.({
      items,
      max: 8,
      rangeLabel,
      detailLabel,
      emptyLabel: empty,
      moreLabel: _lang === "en" ? "more" : "autre(s)",
      currency: displayCurPivot,
      amountText: _pendingAmountText,
      esc: escapeHTML,
    }) || "";
  }
  const scopeOptionsHTML = window.TBKpiView?.renderKpiScopeOptions?.({
    segments: _segs,
    language: _lang,
    segmentLabel: _labSeg,
    periodLabel: _labPeriod,
    segmentPrefix: _labPer,
    rangeLabel: _labRange,
    esc: escapeHTML,
  }) || "";

  const runway = cashRunwayInfo();        // dépenses cash réelles
  const cover  = cashConservativeInfo();  // burn prudent (budget/alloc)

 // 🔥 Cash fallback model (bank unavailable scenario)
// Stock = cash only
// Burn = total real expenses (runway)

const cashTotalBase = runway ? runway.totalBase : 0;
const cashBurnBase  = (runway && isFinite(runway.burnPerDay))
  ? runway.burnPerDay
  : 0;

const criticalDays = runway ? runway.daysLeft : Infinity;
const driver = _lang === "en" ? "Expenses" : "Dépenses";

  const todayDetailsHTML = _renderTodayDetailsHTML(displayDateISO);
  const activityToday = _kpiActivitySummaryForDate(displayDateISO);
  const healthToday = _kpiHealthSummaryForDate(displayDateISO, activityToday);
  const healthActions = _kpiHealthActionRows(healthToday);
  const view = window.TBKpiView;
  const kpiAccount = String(window.sbUser?.id || "");
  const kpiEditorOpen = view?.kpiEditorWasOpen?.(kpi, kpiAccount) || false;
  const budgetPeriods = view?.kpiBudgetPeriods?.({
    dateISO: displayDateISO,
    language: _lang,
    currency: base,
    transactions: state.transactions || [],
    getDaily: date => getDailyBudgetInfoForDate(date),
    includesDate: date => periodContains(date) && Boolean(getBudgetSegmentForDate(date)),
    convert: (amount, from, to, date) => window.fxConvert?.(amount, from, to, fxRatesForSegment(getBudgetSegmentForDate(date))),
  }) || [];
  const periodCardsHtml = view?.renderKpiBudgetPeriods?.(budgetPeriods, { language: _lang, todayDetailsHtml: todayDetailsHTML });

  let level = "good";
  if (!isFinite(criticalDays)) level = "good";
  else if (criticalDays <= 2) level = "bad";
  else if (criticalDays <= 7) level = "warn";
  else level = "good";

  const daysText = !isFinite(criticalDays)
    ? "∞"
    : String(Math.max(0, Math.ceil(criticalDays)));

  const excluded = (cover?.excluded?.length ? cover.excluded : (runway?.excluded || []));
  const exclCurrencies = [...new Set(excluded.map(x => x.currency).filter(Boolean))];
  const fxNote = exclCurrencies.length ? `FX exclu : ${exclCurrencies.join(", ")}` : "";
  const pilot = _pilotageInsights({ kind: _parsedScope.kind, startISO: _rrPilot.startISO, endISO: _rrPilot.endISO });

  const activeTravel = (state.travels || []).find(x => String(x.id) === String(state?.activeTravelId || "")) || null;
  const activeTravelLabel = activeTravel
    ? String(activeTravel.name || "").trim() || `Voyage ${String(activeTravel.start || "").slice(0,10)} -> ${String(activeTravel.end || "").slice(0,10)}`
    : `Voyage ${String(state?.period?.start || "").slice(0,10)} -> ${String(state?.period?.end || "").slice(0,10)}`;
  const activeTravelValue = String(state?.activeTravelId || state?.period?.id || "");
  const travelOptionHTML = window.TBKpiView?.renderKpiTravelOption?.({
    value: activeTravelValue,
    label: activeTravelLabel,
    esc: escapeHTML,
  }) || "";
  const scopeHelpHTML = (typeof window.tbHelp === "function" && window.tbT) ? tbHelp(tbT("dashboard.help.scope")) : "";

  if (!document.getElementById("kpiResponsiveStyles")) {
    const st = document.createElement("style");
    st.id = "kpiResponsiveStyles";
    st.textContent = window.TBKpiView?.renderKpiResponsiveStyles?.() || "";
    document.head.appendChild(st);
  }

  const kpiCardsHTML = window.TBKpiView?.renderKpiCards?.({
    cards: [
      { id: "available", title: T("kpi.available_budget"), budgetStatus: budgetPeriods[0], valueHtml: `${budgetToday.toFixed(0)} <span class="muted kpi-mini-unit">${escapeHTML(base)}</span>`, footerHtml: escapeHTML(T("kpi.today")) },
      { id: "wallet", title: _lang === "en" ? "Wallet total" : "Total wallets", valueHtml: `${escapeHTML(fmtKPICompact(walletTotalEUR))} <span class="muted kpi-mini-unit">${escapeHTML(displayCurPivot)}</span>`, footerHtml: `≈ ${escapeHTML(fmtKPICompact(walletTotalBase))} ${escapeHTML(displayCur)}${hasBlockedWallet
        ? `<br><span>${escapeHTML(T("wallet.available"))} : <strong>${Number.isFinite(walletBlockedPivot)
          ? escapeHTML(fmtKPICompact(walletTotalEUR-walletBlockedPivot)+" "+displayCurPivot) : "—"}</strong></span>`
        : ""}` },
      { id: "sport", title: _lang === "en" ? "Sport logged" : "Sport fait", valueHtml: `${Math.round(activityToday.sportKcal)} <span class="muted kpi-mini-unit">kcal</span>`, footerHtml: `${Math.round(activityToday.sportCount)} ${_lang === "en" ? "workout(s)" : "séance(s)"}` },
      { id: "work", title: _lang === "en" ? "Work logged" : "Travail fait", valueHtml: `${Math.round(activityToday.workKcal)} <span class="muted kpi-mini-unit">kcal</span>`, footerHtml: `${Math.round(activityToday.workMinutes / 60 * 10) / 10}h · ${Math.round(activityToday.workCount)} ${_lang === "en" ? "day(s)" : "journée(s)"}` },
      { id: "fx-rate", title: _lang === "en" ? "Period / account FX" : "FX période / compte", valueHtml: escapeHTML(fxRateText), footerHtml: `${escapeHTML(base)} vs ${escapeHTML(displayCurPivot)}`, compact: true },
    ],
    healthToday,
    healthActions,
    healthLabel: _lang === "en" ? "Daily health" : _lang === "es" ? "Salud del día" : "Suivi du jour",
    translateHealth: _lang === "en" ? _translateKpiHealthToEnglish : undefined,
    pendingToggle: {
      card: { id: "projection", title: _lang === "en" ? "Wallet total at period end" : "Total wallets fin de période", valueHtml: `${escapeHTML(fmtKPICompact(projEndDisplay))} <span class="muted kpi-mini-unit">${escapeHTML(displayCurPivot)}</span>`, footerHtml: escapeHTML(T("kpi.projection")) },
      toggle: {
        includeUnpaid,
        label: T("kpi.include_pending"),
        netLabel: "Net",
        pendingDisplay,
        currency: displayCurPivot,
        pendingDetailHtml: pendingDetailHTML,
      },
    },
    fxCalculatorTitle: tbT ? tbT("kpi.fxcalc.title") : "Convertisseur",
    esc: escapeHTML,
  }) || "";

  const todayPanelHTML = window.TBKpiView?.renderKpiTodayPanel?.({
    steeringLabel: T("kpi.steering"),
    periodCardsHtml,
    language: _lang,
    pilot,
    recommendedBudgetLabel: T("kpi.recommended_budget"),
    recommendedBudgetRangeLabel: T("kpi.recommended_budget_range"),
    endBalanceLabel: T("kpi.end_balance"),
    rangeEndBalanceLabel: T("kpi.range_end_balance"),
    estimatedBreakLabel: T("kpi.estimated_break"),
    daysRemainingLabel: T("kpi.days_remaining"),
    cashLabel: "Cash",
    daysLabel: T("kpi.days"),
    stockLabel: T("kpi.stock"),
    burnLabel: T("kpi.burn"),
    cashDaysText: daysText,
    cashLevel: level,
    cashDriver: driver,
    cashTotalText: fmtMoney(cashTotalBase, base),
    cashBurnText: fmtMoney(cashBurnBase, base),
    fxNote,
    moneyText: fmtMoney,
    signPillClass: _signPillClass,
    esc: escapeHTML,
  }) || "";

  // #kpi container is already a .card in index.html; avoid nesting cards.
  kpi.innerHTML = `
      ${window.TBKpiView?.renderKpiHeader?.({
        title: "KPIs",
        language: _lang,
        travelOptionHtml: travelOptionHTML,
        scopeOptionsHtml: scopeOptionsHTML,
        scopeValue: _scopeValForSelect,
        helpHtml: scopeHelpHTML,
        dateISO: displayDateISO,
        esc: escapeHTML,
      }) || ""}

      ${view?.renderKpiLayoutEditor?.({ language: _lang }) || ""}
      ${window.TBKpiView?.renderKpiMainLayout?.({
        cardsHtml: kpiCardsHTML,
        todayPanelHtml: todayPanelHTML,
      }) || ""}
  `;

  const chart = document.getElementById("solde-projection-container");
  if (chart) chart.dataset.tbKpiLabel = T("cashflow.title");
  view?.bindKpiLayoutPreferences?.({ root: kpi, storage: localStorage, account: kpiAccount, language: _lang, savedOpen: kpiEditorOpen, chart,
    chartGroup: T("cashflow.customize_group"), resumeChart: () => (window.tbResumeCashflowCurve || window.tbEnsureCashflowCurve)?.() });
  window.TBKpiView?.bindKpiInteractions?.({
    root: kpi,
    scope: kpiScope,
    scopeValue: _scopeValForSelect,
    displayDateISO,
    parseScope: _kpiParseScope,
    resolveRange: _kpiResolveRange,
    constants: TB_CONST,
    storage: localStorage,
    state,
    base,
    rates: (typeof window.fxGetEurRates === "function") ? (window.fxGetEurRates() || {}) : {},
    fxConvert: window.fxConvert,
    amountToEUR: (typeof amountToEUR === "function") ? amountToEUR : null,
    eurToAmount: (typeof eurToAmount === "function") ? eurToAmount : null,
    renderKPI,
    requestRenderAll: window.tbRequestRenderAll,
    ensureCashflowCurve: window.tbEnsureCashflowCurve,
    requestCashflowRender: window.tbRequestCashflowRender,
    renderCashflowChart: window.renderCashflowChart || (typeof renderCashflowChart === "function" ? renderCashflowChart : null),
    redrawCharts: window.redrawCharts,
  });

  })();
  try { if (window.TB_PERF && TB_PERF.enabled) TB_PERF.end("kpi:render"); } catch (_) {}
  return __out;
}

