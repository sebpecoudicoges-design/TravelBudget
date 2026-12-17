/* =========================
   Modal: add/edit via RPC
   ========================= */

function _txModalT(k, vars) {
  try { return window.tbT ? window.tbT(k, vars) : k; } catch (_) { return k; }
}

function _txModalText(fr, en, es = fr) {
  try { const lang = window.tbGetLang?.() || window.TB_LANG; return lang === "es" ? es : lang === "en" ? en : fr; } catch (_) { return fr; }
}

let txModalHandle = null;
let txPendingDocuments = [];
let txFirstSteps = null;

function _txSaveButton() {
  return txModalHandle?.root?.querySelector("[data-tx-save]") || null;
}

function _mountTxModal(title, saveLabel, quick = false, protectDraft = false) {
  closeModal();
  const template = document.getElementById("tx-modal-template");
  if (!template) throw new Error("Transaction modal template missing.");
  txModalHandle = window.UI?.createModal?.({
    id: "tb-transaction-modal",
    size: "lg",
    panelClass: "tb-tx-shared-modal" + (quick ? " tb-tx-quick" : ""),
    title,
    subtitle: quick ? "" : _txModalText("Trésorerie, dates budget et statut de paiement.", "Cash date, budget dates and payment status.", "Fecha de pago, fechas del presupuesto y estado del pago."),
    closeLabel: _txModalText("Fermer", "Close", "Cerrar"),
    initialFocus: quick ? "#m-wallet" : "#m-amount",
    closeOnBackdrop: !protectDraft,
    contentHTML: template.innerHTML,
    actionsHTML: `<button class="btn" type="button" data-tx-cancel>${_txModalText("Annuler", "Cancel", "Cancelar")}</button><button id="m-resnap" class="btn" type="button" data-tx-resnap hidden>↻ Re-snapshot</button><button class="btn primary" type="submit" data-tx-save form="tx-modal-form">${escapeHTML(saveLabel || _txModalText("Enregistrer", "Save", "Guardar"))}</button>`,
    onClose: () => {
      txPendingDocuments = [];
      txFirstSteps = null;
      _setTxModalReadOnly(false);
      _setTxModalLock(false);
      txModalHandle = null;
    },
  });
  if (!txModalHandle) throw new Error("Shared modal unavailable.");
  window.tbApplyI18nDom?.(txModalHandle.root);
  txModalHandle.root.querySelector("[data-tx-cancel]")?.addEventListener("click", closeModal);
  txModalHandle.root.querySelector("[data-tx-resnap]")?.addEventListener("click", resnapshotModal);
  txModalHandle.root.querySelector("#tx-modal-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    if (txModalHandle?.root?.querySelector("[data-quick-summary]") && !_txQuickValidate(txModalHandle.root)) return;
    saveModal();
  });
  _wireTxPendingDocuments();
  return txModalHandle;
}

function _renderTxPendingDocuments() {
  const list = document.getElementById("m-documents-list");
  if (!list) return;
  if (!txPendingDocuments.length) {
    list.textContent = _txModalText("Aucun document sélectionné.", "No document selected.");
    return;
  }
  list.innerHTML = txPendingDocuments.map((file, index) => `
    <span class="pill tb-tx-create-docs__item">
      <span>${escapeHTML(file?.name || _txModalText("Document", "Document"))}</span>
      <button type="button" class="btn small" data-tx-remove-document="${index}" aria-label="${escapeHTML(_txModalText("Retirer le document", "Remove document"))}">×</button>
    </span>`).join("");
  list.querySelectorAll("[data-tx-remove-document]").forEach((button) => {
    button.onclick = () => {
      txPendingDocuments.splice(Number(button.getAttribute("data-tx-remove-document")), 1);
      _renderTxPendingDocuments();
    };
  });
}

function _wireTxPendingDocuments() {
  txPendingDocuments = [];
  const input = document.getElementById("m-documents");
  if (input) input.onchange = () => {
    const additions = Array.from(input.files || []);
    const existing = new Set(txPendingDocuments.map((file) => `${file.name}|${file.size}|${file.lastModified}`));
    additions.forEach((file) => {
      const key = `${file.name}|${file.size}|${file.lastModified}`;
      if (!existing.has(key)) {
        existing.add(key);
        txPendingDocuments.push(file);
      }
    });
    input.value = "";
    _renderTxPendingDocuments();
  };
  _renderTxPendingDocuments();
}

function _txCreatedId(data) {
  if (typeof data === "string") return data;
  if (Array.isArray(data)) return _txCreatedId(data[0]);
  return String(data?.id || data?.transaction_id || data?.transactionId || data?.tx_id || "").trim();
}

function fillModalSelects(includeWalletId) {
  const elW = document.getElementById("m-wallet");
  const elC = document.getElementById("m-category");
  if (!elW || !elC) return;


  const activeTravelId = state?.activeTravelId || null;

  const wallets = (state.wallets || []).filter((w) => {
    const tid = w?.travelId || w?.travel_id || null;
    if (String(includeWalletId || "") === String(w?.id || "")) return true;
    if (w?.archived === true) return false;
    if (!tid) return true; // legacy
    if (!activeTravelId) return true;
    return String(tid) === String(activeTravelId);
  });

  elW.innerHTML = wallets
    .map((w) => `<option value="${w.id}">${w.name} (${w.currency})${w.archived ? " - archivé" : ""}</option>`)
    .join("");

  elC.innerHTML = getCategories()
    .map((c) => `<option value="${c}">${c}</option>`)
    .join("");
}

function _ensureSelectValue(el) {
  if (!el) return;
  const v = String(el.value || "");
  const ok = Array.from(el.options || []).some((o) => String(o.value) === v);
  if (!ok) el.value = el.options && el.options[0] ? el.options[0].value : "";
}

function fillModalSubcategorySelect(categoryName, selectedValue) {
  const el = document.getElementById("m-subcategory");
  if (!el) return;
  const selected = String(selectedValue || "").trim();
  const rows = (typeof getCategorySubcategories === "function") ? getCategorySubcategories(categoryName) : [];
  const options = [`<option value="">${escapeHTML(_txModalT("transactions.form.none"))}</option>`];
  for (const row of rows) {
    const name = String(row?.name || "").trim();
    if (!name) continue;
    options.push(`<option value="${escapeHTML(name)}">${escapeHTML(name)}</option>`);
  }
  if (selected && !rows.some((row) => String(row?.name || '').trim().toLowerCase() === selected.toLowerCase())) {
    options.push(`<option value="${escapeHTML(selected)}">${escapeHTML(selected)}</option>`);
  }
  el.innerHTML = options.join("");
  el.value = selected || "";
}

function fillModalRecurringSelect(selectedValue, currentTx) {
  const select = document.getElementById("m-recurring-rule");
  const help = document.getElementById("m-recurring-rule-help");
  if (!select) return;
  const selected = String(selectedValue || "").trim();
  const type = String(document.getElementById("m-type")?.value || currentTx?.type || "").trim();
  const walletId = String(document.getElementById("m-wallet")?.value || currentTx?.walletId || currentTx?.wallet_id || "").trim();
  const wallet = (state?.wallets || []).find((row) => String(row?.id || "") === walletId);
  const currency = String(wallet?.currency || currentTx?.currency || "").trim().toUpperCase();
  const tid = String(state?.activeTravelId || currentTx?.travelId || currentTx?.travel_id || "").trim();
  const listRules = window.Core?.subscriptionRules?.subscriptionRulesForTransaction;
  const rows = typeof listRules === "function"
    ? listRules(state?.recurringRules || [], { ...currentTx, type, currency, travelId: tid }, tid)
    : (state?.recurringRules || []).filter((rule) => !rule?.archived && (!tid || String(rule?.travelId || rule?.travel_id || "") === tid));
  select.innerHTML = `<option value="">${escapeHTML(_txModalT("transactions.form.no_subscription"))}</option>${rows.map((rule) => {
    const trackingOnly = !!(rule?.trackingOnly ?? rule?.tracking_only);
    const flow = String(rule?.type || "expense").toLowerCase() === "income" ? _txModalText("Entrée", "Income") : _txModalText("Sortie", "Expense");
    const detail = trackingOnly ? `${flow} · ${_txModalText("suivi manuel", "manual tracking")}` : `${flow} · ${fmtMoney(Number(rule.amount || 0), rule.currency || currency)}`;
    return `<option value="${escapeHTML(rule.id)}">${escapeHTML(rule.label || rule.name || _txModalText("Abonnement", "Subscription"))} — ${escapeHTML(detail)}</option>`;
  }).join("")}`;
  if (selected && !rows.some((rule) => String(rule.id) === selected)) {
    const rule = (state?.recurringRules || []).find((row) => String(row?.id || "") === selected);
    select.insertAdjacentHTML("beforeend", `<option value="${escapeHTML(selected)}">${escapeHTML(rule?.label || _txModalText("Règle liée", "Linked rule"))}</option>`);
  }
  select.value = selected;
  const generated = !!(currentTx?.generatedByRule || currentTx?.generated_by_rule);
  select.disabled = false;
  const chosen = rows.find((rule) => String(rule?.id || "") === selected);
  const differs = chosen && (String(chosen?.type || "").toLowerCase() !== type.toLowerCase()
    || String(chosen?.currency || "").toUpperCase() !== currency);
  if (help) help.textContent = differs
    ? _txModalText("Cet abonnement utilise un flux ou une devise différente. Une confirmation sera demandée.", "This subscription uses a different transaction type or currency. You will be asked to confirm.")
    : (generated ? _txModalText("Modifier le lien détachera cette échéance de sa règle d’origine après confirmation.", "Changing the link will detach this payment from its original rule after confirmation.") : _txModalText("Facultatif : tous les abonnements actifs du voyage sont proposés.", "Optional: all active subscriptions for this trip are available."));
}

function wireRecurringRuleLogic(currentTx) {
  const selected = String(currentTx?.recurringRuleId || currentTx?.recurring_rule_id || "");
  const refresh = () => fillModalRecurringSelect(document.getElementById("m-recurring-rule")?.value || selected, currentTx);
  document.getElementById("m-type")?.addEventListener("change", refresh);
  document.getElementById("m-wallet")?.addEventListener("change", refresh);
  document.getElementById("m-recurring-rule")?.addEventListener("change", refresh);
  fillModalRecurringSelect(selected, currentTx);
}

function wireSubcategoryLogic(selectedValue) {
  const catEl = document.getElementById("m-category");
  const subEl = document.getElementById("m-subcategory");
  if (!catEl || !subEl) return;
  fillModalSubcategorySelect(catEl.value, selectedValue);
  catEl.onchange = () => {
    fillModalSubcategorySelect(catEl.value, "");
    if (typeof catEl._tbNightVisibility === "function") catEl._tbNightVisibility();
  };
}

/**
 * Given a date, returns the period_id the backend is likely to pick.
 * IMPORTANT: Your periods currently overlap, so a date can belong to multiple periods.
 * We mimic a "most recent start_date wins" behavior.
 */
function _periodIdForDate(dateStr) {
  const d = parseISODateOrNull(dateStr);
  if (!d) return null;

  const periods = Array.isArray(state.periods) ? state.periods : [];
  const sorted = periods
    .slice()
    .sort((a, b) => String(b.start).localeCompare(String(a.start))); // start desc

  for (const p of sorted) {
    const ps = parseISODateOrNull(p.start);
    const pe = parseISODateOrNull(p.end);
    if (!ps || !pe) continue;
    if (d >= ps && d <= pe) return p.id;
  }
  return null;
}


// Build FX snapshot args for RPC writes (V6.6 RPC wrapper)
// Ensures server receives immutable snapshot fields atomically with the write.
function _txResolveBaseCurrencyForDate(dateISO) {
  const ds = String(dateISO || "").slice(0, 10);
  try {
    if (typeof window.getBudgetSegmentForDate === "function") {
      const seg = window.getBudgetSegmentForDate(ds);
      const bc = seg?.base_currency || seg?.baseCurrency || seg?.currency || seg?.baseCurrencyCode;
      if (bc) return String(bc).toUpperCase();
    }
  } catch (_) {}
  return String(state?.period?.baseCurrency || state?.period?.base_currency || "EUR").toUpperCase();
}

function _txBuildFxSnapshotArgs(dateISO, txCurrency, options) {
  const ds = String(dateISO || "").slice(0, 10);
  const txC = (String(txCurrency || "").trim().toUpperCase() || "EUR");
  const baseC = _txResolveBaseCurrencyForDate(ds);

  // Interactive safeguard: if we can't compute FX because EUR->XXX is missing, ask once now.
  // This is intentionally placed on the write-path to avoid prompting during boot.
  try {
    if (!options?.skipInteractiveFx && txC !== baseC && typeof window.tbFxEnsureEurRatesInteractive === "function") {
      const out = window.tbFxEnsureEurRatesInteractive([txC, baseC], `Nécessaire pour convertir ${txC} → ${baseC}`);
      if (out && out.cancelled) {
        throw new Error("Sauvegarde annulée (taux manquant).");
      }
    }
  } catch (e) {
    // propagate a clean error message
    throw (e instanceof Error) ? e : new Error(String(e));
  }

  if (typeof window.fxBuildTxSnapshot !== "function") {
    throw new Error("fxBuildTxSnapshot() not found (09_fx_snapshot.js not loaded?)");
  }

  let snap = null;
  try {
    snap = window.fxBuildTxSnapshot(txC, baseC, ds);
  } catch (e) {
    if (!options?.skipInteractiveFx) throw e;
    snap = {
      fx_rate_snapshot: txC === baseC ? 1 : null,
      fx_source_snapshot: "offline_pending",
      fx_snapshot_at: new Date().toISOString(),
      fx_base_currency_snapshot: baseC,
      fx_tx_currency_snapshot: txC
    };
  }
  return {
    p_fx_rate_snapshot: snap.fx_rate_snapshot,
    p_fx_source_snapshot: snap.fx_source_snapshot,
    p_fx_snapshot_at: snap.fx_snapshot_at,
    p_fx_base_currency_snapshot: snap.fx_base_currency_snapshot,
    p_fx_tx_currency_snapshot: snap.fx_tx_currency_snapshot
  };
}

// Build a payload that matches the SECURITY DEFINER `apply_transaction_v2` signature(s).
// IMPORTANT: PostgREST resolves overloads by parameter names. Our DB currently has multiple
// apply_transaction_v2 overloads; missing required params leads to PGRST202 (404 schema cache).
// This helper always sends the full argument set with explicit NULLs/defaults.
function _txBuildApplyV2Args(core, fxOverride) {
  const uid = (window.sbUser && sbUser.id) ? sbUser.id : null;
  const fxDate = fxOverride?.fxDate || core.dateStart;
  const fxCur = fxOverride?.fxCurrency || core.currency;
  const fxArgs = _txBuildFxSnapshotArgs(fxDate, fxCur, { skipInteractiveFx: !!fxOverride?.skipInteractiveFx });

  const cat = String(core.category || "").trim() || (TB_CONST?.CATS?.other || "Autre");

  if (window.Core?.transactionRpcPayload?.buildApplyTransactionV2Args) {
    const built = window.Core.transactionRpcPayload.buildApplyTransactionV2Args(core, {
      fallbackCategory: cat,
      fxArgs,
      userId: uid,
    });
    if (core.offlineDedupeKey) built.p_offline_dedupe_key = core.offlineDedupeKey;
    return built;
  }

  return {
    p_wallet_id: core.walletId,
    p_type: core.type,
    p_label: core.label,
    p_amount: core.amount,
    p_currency: core.currency,
    p_date_start: core.cashDate || core.dateStart,
    p_date_end: core.cashDate || core.dateEnd || core.dateStart,
    p_budget_date_start: core.budgetDateStart || core.dateStart || core.cashDate,
    p_budget_date_end: core.budgetDateEnd || core.dateEnd || core.dateStart || core.cashDate,
    p_category: cat,
    // optional
    p_subcategory: (core.subcategory !== undefined ? core.subcategory : null),
    p_pay_now: !!core.payNow,
    p_out_of_budget: !!core.outOfBudget,
    p_night_covered: !!core.nightCovered,
    p_affects_budget: (core.affectsBudget !== undefined ? !!core.affectsBudget : !core.outOfBudget),
    p_trip_expense_id: core.tripExpenseId || null,
    p_trip_share_link_id: core.tripShareLinkId || null,
    // fx snapshot
    ...fxArgs,
    p_offline_dedupe_key: core.offlineDedupeKey || null,
    // keep at end
    p_user_id: uid
  };
}

window._txBuildApplyV2Args = _txBuildApplyV2Args;

function wireNightLogic() {
  const updateNightVisibility = () => {
    const t = document.getElementById("m-type").value;
    const c = document.getElementById("m-category").value;
    const block = document.getElementById("m-night-block");
    const eligible = (t === "expense" && typeof window.tbIsNightCoveredEligibleCategory === "function")
      ? window.tbIsNightCoveredEligibleCategory(c)
      : /^transport( internationale?| international)?$/i.test(String(c || '').trim());
    block.classList.toggle("hidden", !eligible);
    if (!eligible) document.getElementById("m-night").checked = false;
  };

  const typeEl = document.getElementById("m-type");
  const catEl = document.getElementById("m-category");
  if (typeEl) typeEl.onchange = updateNightVisibility;
  if (catEl) catEl._tbNightVisibility = updateNightVisibility;


  updateNightVisibility();
}

function _txQuickValidate(root) {
  const field = id => root.querySelector(id);
  const err = field("[data-quick-error]");
  const amount = field("#m-amount");
  const cash = field("#m-cash-date");
  const start = field("#m-budget-start");
  const end = field("#m-budget-end");
  const wallet = field("#m-wallet");
  const showError = (input, copy) => {
    err.textContent = _txModalText(...copy);
    input.closest(".field")?.append(err);
    input.setAttribute("aria-invalid", "true");
    const details = input.closest("details");
    if (details) details.open = true;
    input.focus();
    return false;
  };
  root.querySelectorAll("[aria-invalid=true]").forEach(el => el.removeAttribute("aria-invalid"));
  err.textContent = "";
  root.querySelector("#tx-modal-form").append(err);
  if (!(_tbParseLocaleAmount(amount.value) > 0) || !Number.isFinite(_tbParseLocaleAmount(amount.value))) return showError(amount,[
    "Saisis un montant supérieur à 0.", "Enter an amount greater than 0.", "Introduce un importe superior a 0."
  ]);
  if (!wallet.value) return showError(wallet,["Choisis un wallet.", "Choose a wallet.", "Elige una cartera."]);
  if (!cash.value) return showError(cash,["Choisis une date de trésorerie.", "Choose a cash date.", "Elige una fecha de pago."]);
  if ((end.value || start.value || cash.value) < (start.value || cash.value)) return showError(end,[
    "La fin du budget doit être le même jour ou après le début.", "The budget end must be on or after the start date.", "El fin del presupuesto debe ser igual o posterior al inicio."
  ]);
  return true;
}

function _txArrangeQuick(handle) {
  const root = handle.root;
  const form = root.querySelector("#tx-modal-form");
  const byId = id => root.querySelector("#" + id);
  const field = id => byId(id)?.closest(".field");
  const copy = (...variants) => _txModalText(...variants);
  const original = form.querySelector(".modal-grid");
  const main = document.createElement("div");
  main.className = "tb-tx-quick-grid";
  const details = document.createElement("details");
  details.className = "tb-tx-advanced";
  const summary = document.createElement("summary");
  const changes = document.createElement("span");
  changes.dataset.quickSummary = "";
  const disclosureLabel = document.createElement("strong");
  disclosureLabel.textContent = copy("Options avancées", "Advanced options", "Opciones avanzadas");
  summary.append(disclosureLabel, changes);
  const advanced = document.createElement("div");
  advanced.className = "tb-tx-advanced-grid";
  const type = byId("m-type");
  const typeField = field("m-type");
  typeField.hidden = true;
  const typeChoice = document.createElement("fieldset");
  typeChoice.className = "tb-tx-type-choice";
  const legend = document.createElement("legend");
  legend.className = "tb-tx-sr";
  legend.textContent = _txModalT("transactions.form.type");
  typeChoice.append(legend);
  for (const option of type.options) {
    const label = document.createElement("label");
    const radio = document.createElement("input");
    radio.type = "radio"; radio.name = "quick-tx-type"; radio.value = option.value;
    const name = document.createElement("span");
    name.textContent = option.value === "income" ? copy("Revenu", "Income", "Ingreso") : option.textContent;
    radio.onchange = () => {
      if (!radio.checked) return;
      type.value = radio.value;
      type.dispatchEvent(new Event("change",{bubbles:true}));
    };
    label.append(radio, name);
    typeChoice.append(label);
  }
  const mainIds = ["m-wallet","m-amount","m-category","m-subcategory","m-label"];
  form.append(main);
  for (const id of mainIds) main.append(field(id));
  field("m-label").style.gridColumn = "";
  field("m-label").classList.add("tb-tx-quick-label");
  const amount = byId("m-amount");
  amount.inputMode = "decimal";
  const currency = document.createElement("span");
  currency.id = "tb-tx-quick-currency";
  currency.className = "tb-tx-quick-currency";
  const wrap = document.createElement("div");
  wrap.className = "tb-tx-amount-wrap";
  amount.before(wrap);
  wrap.append(amount,currency);
  const err = document.createElement("p");
  err.id = "tb-tx-quick-error";
  err.className = "tb-tx-quick-error";
  err.dataset.quickError = "";
  err.setAttribute("role","alert");
  for (const id of ["m-amount","m-wallet","m-cash-date","m-budget-end"]) {
    byId(id).setAttribute("aria-describedby", id==="m-amount" ? currency.id + " " + err.id : err.id);
  }
  for (const id of ["m-cash-date","m-budget-start","m-budget-end","m-paynow","m-out","m-night","m-recurring-rule","m-documents"]) {
    const item = field(id);
    if (id==="m-paynow" || id==="m-out" || id==="m-night") item.classList.add("tb-tx-quick-check");
    advanced.append(item);
  }
  advanced.append(...original.children);
  details.append(summary,advanced);
  form.append(typeField,typeChoice,main,details,err);
  original.remove();
  form.noValidate = true;
  const sync = () => {
    for (const radio of typeChoice.querySelectorAll("input")) radio.checked = radio.value === type.value;
    currency.textContent = findWallet(byId("m-wallet").value)?.currency || "";
    const cash = byId("m-cash-date").value;
    const today = toLocalISODate(new Date());
    const date = cash === today ? copy("Aujourd’hui","Today","Hoy") : cash
      ? new Intl.DateTimeFormat(window.tbGetLang?.() || "fr",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(cash+"T12:00:00Z"))
      : copy("Date à renseigner","Date needed","Indica la fecha");
    const paid = byId("m-paynow").checked;
    const status = paid ? (type.value==="income"?copy("Encaissé maintenant","Received now","Cobrado ahora"):copy("Payé maintenant","Paid now","Pagado ahora"))
      : (type.value==="income"?copy("À encaisser","Awaiting receipt","Pendiente de cobro"):copy("À payer","Unpaid","Pendiente de pago"));
    const parts = [date,status];
    if (byId("m-out").checked) parts.push(copy("Hors budget","Outside budget","Fuera de presupuesto"));
    changes.textContent = parts.join(" · ");
    _txSaveButton().textContent = type.value === "income"
      ? copy("Enregistrer le revenu","Save income","Guardar el ingreso")
      : copy("Enregistrer la dépense","Save expense","Guardar el gasto");
  };
  form.addEventListener("change",sync);
  form.addEventListener("input", e => {
    e.target.removeAttribute?.("aria-invalid");
    if (e.target.matches("input:not([type=file]),select") && err.textContent) err.textContent = "";
  });
  sync();
  byId("m-wallet").focus({preventScroll:true});
}

function _txQuickLoadCategories(handle) {
  const travelId = state?.activeTravelId;
  const userId = window.sbUser?.id;
  if (!travelId || !userId || String(window.__tbDeferredDataLoadedForTravel || "") === String(travelId)) return;
  Promise.resolve(window.tbEnsureDeferredData?.("transactions")).then(() => {
    if (txModalHandle !== handle || window.sbUser?.id !== userId || state?.activeTravelId !== travelId) return;
    const root = handle.root;
    const category = root.querySelector("#m-category");
    const subcategory = root.querySelector("#m-subcategory");
    const selected = category.value;
    const selectedSub = subcategory.value;
    const names = getCategories();
    if (!names.length) return;
    category.replaceChildren(...names.map(name => new Option(name,name)));
    category.value = names.includes(selected) ? selected : names.includes("Autre") ? "Autre" : names[0];
    fillModalSubcategorySelect(category.value, category.value === selected ? selectedSub : "");
    category._tbNightVisibility?.();
    fillModalRecurringSelect(root.querySelector("#m-recurring-rule").value,null);
  }).catch(() => {});
}

// Suggest a same-day budget only once for a fresh transaction.
function _txWireInitialBudgetDates(form) {
  const cash = form.querySelector("#m-cash-date");
  const start = form.querySelector("#m-budget-start");
  const end = form.querySelector("#m-budget-end");
  const initialCash = cash.value;
  let available = true;
  const preserveBudget = () => { available = false; };
  for (const field of [start, end]) {
    field.addEventListener("input", preserveBudget);
    field.addEventListener("change", preserveBudget);
  }
  cash.addEventListener("change", () => {
    if (!available || !cash.value || cash.value === initialCash) return;
    available = false;
    start.value = cash.value;
    end.value = cash.value;
  });
}

function openTxModal(type = "expense", walletId = null, firstSteps = null) {
  editingTxId = null;
  _mountTxModal(_txModalT("transactions.modal.new"), _txModalText("Sauvegarder", "Save", "Guardar"), true, Boolean(firstSteps));
  txFirstSteps = firstSteps;
  fillModalSelects();
  _setTxModalReadOnly(false);
  _setTxModalLock(false);

  const now = toLocalISODate(new Date());
  document.getElementById("m-type").value = type;

  const elW = document.getElementById("m-wallet");
  elW.value = walletId || (state.wallets || []).find(w => w.archived !== true)?.id || state.wallets[0]?.id || "";
  _ensureSelectValue(elW);

  document.getElementById("m-amount").value = "";
  document.getElementById("m-category").value = "Autre";
  fillModalSubcategorySelect("Autre", "");
  document.getElementById("m-cash-date").value = now;
  document.getElementById("m-budget-start").value = now;
  document.getElementById("m-budget-end").value = now;
  _txWireInitialBudgetDates(txModalHandle.root);
  document.getElementById("m-label").value = "";
  document.getElementById("m-paynow").checked = true;
  document.getElementById("m-out").checked = false;
  document.getElementById("m-night").checked = false;

  wireSubcategoryLogic("");
  wireNightLogic();
  wireRecurringRuleLogic(null);
  _txArrangeQuick(txModalHandle);
  _txQuickLoadCategories(txModalHandle);

}

function openTxEditModal(txId) {
  const tx = state.transactions.find((t) => t.id === txId);
  if (!tx) {
    const message = _txModalT("transactions.error.not_found");
    if (typeof toastWarn === "function") return toastWarn(message);
    return alert(message);
  }

  editingTxId = txId;
  _mountTxModal(_txModalT("transactions.modal.edit"), _txModalText("Sauvegarder", "Save", "Guardar"));
  const documentsBlock = document.getElementById("m-documents-block");
  if (documentsBlock) documentsBlock.hidden = true;
  fillModalSelects(tx.walletId || tx.wallet_id);

  const lockState = _txGetLockState(tx);
  if (lockState.readonly) {
    _setTxModalReadOnly(true, lockState.reason);
  } else {
    _setTxModalReadOnly(false);
    _setTxModalLock(false);
  }

  const _btnResnap = document.getElementById("m-resnap");
  if (_btnResnap) {
    _btnResnap.hidden = !(_isDebugMode() && !window.TB_FREEZE && !tx.pay_now);
  }
  document.getElementById("m-type").value = tx.type;

  const elW = document.getElementById("m-wallet");
  elW.value = tx.walletId;
  _ensureSelectValue(elW);

  document.getElementById("m-amount").value = tx.amount;
  document.getElementById("m-category").value = tx.category || "Autre";
  fillModalSubcategorySelect(tx.category || "Autre", tx.subcategory || "");
  document.getElementById("m-cash-date").value = tx.dateStart;
  document.getElementById("m-budget-start").value = tx.budgetDateStart || tx.budget_date_start || tx.dateStart;
  document.getElementById("m-budget-end").value = tx.budgetDateEnd || tx.budget_date_end || tx.dateEnd || tx.dateStart;
  document.getElementById("m-label").value = tx.label || "";
  document.getElementById("m-paynow").checked = !!tx.payNow;
  document.getElementById("m-out").checked = !!tx.outOfBudget;
  document.getElementById("m-night").checked = !!tx.nightCovered;

  wireSubcategoryLogic(tx.subcategory || "");
  wireNightLogic();
  wireRecurringRuleLogic(tx);

}

function openTxDuplicateModal(txId) {
  const tx = state.transactions.find((t) => String(t.id) === String(txId));
  if (!tx) {
    const message = _txModalT("transactions.error.not_found");
    if (typeof toastWarn === "function") return toastWarn(message);
    return alert(message);
  }

  const lockState = _txGetLockState(tx);
  if (lockState.locked) {
    const message = lockState.reason || "Cette transaction ne peut pas être dupliquée.";
    if (typeof toastWarn === "function") toastWarn(message); else alert(message);
    return;
  }

  if (tx.isInternal || tx.internal_transfer_id || tx.internalTransferId) {
    const message = "Les mouvements internes doivent être recréés depuis le bouton Transfert interne.";
    if (typeof toastWarn === "function") toastWarn(message); else alert(message);
    return;
  }

  editingTxId = null;

  _mountTxModal(_txModalText("Dupliquer transaction", "Duplicate transaction"), _txModalText("Créer la copie", "Create copy"));
  fillModalSelects(tx.walletId || tx.wallet_id);
  _setTxModalReadOnly(false);
  _setTxModalLock(false);

  document.getElementById("m-type").value = tx.type || "expense";

  const elW = document.getElementById("m-wallet");
  elW.value = tx.walletId || tx.wallet_id || "";
  _ensureSelectValue(elW);

  document.getElementById("m-amount").value = tx.amount || "";
  document.getElementById("m-category").value = tx.category || "Autre";

  const subcategory = tx.subcategory || "";
  fillModalSubcategorySelect(tx.category || "Autre", subcategory);

  const cashDate = tx.dateStart || tx.date_start || toLocalISODate(new Date());
  const budgetStart = tx.budgetDateStart || tx.budget_date_start || cashDate;
  const budgetEnd = tx.budgetDateEnd || tx.budget_date_end || tx.dateEnd || tx.date_end || budgetStart;

  document.getElementById("m-cash-date").value = cashDate;
  document.getElementById("m-budget-start").value = budgetStart;
  document.getElementById("m-budget-end").value = budgetEnd;

  const baseLabel = String(tx.label || tx.category || "Transaction").trim();
  document.getElementById("m-label").value = `${baseLabel} (copie)`;

  document.getElementById("m-paynow").checked = !!(tx.payNow ?? tx.pay_now);
  document.getElementById("m-out").checked = !!(tx.outOfBudget ?? tx.out_of_budget);
  document.getElementById("m-night").checked = !!(tx.nightCovered ?? tx.night_covered);

  wireSubcategoryLogic(subcategory);
  wireNightLogic();
  wireRecurringRuleLogic({ ...tx, generatedByRule: false });

}

function closeModal() {
  txModalHandle?.close();
}

function _txTripExpenseId(tx) {
  return tx?.tripExpenseId || tx?.trip_expense_id || null;
}

function _txTripShareLinkId(tx) {
  return tx?.tripShareLinkId || tx?.trip_share_link_id || null;
}

function _txIsTripLinked(tx) {
  if (window.Core?.transactionRules?.isTripLinkedTransaction) {
    return window.Core.transactionRules.isTripLinkedTransaction(tx);
  }
  return !!(_txTripExpenseId(tx) || _txTripShareLinkId(tx));
}

function _txIsWalletAdjustment(tx) {
  const categoryName = (TB_CONST?.CATS?.wallet_adjustment || "Ajustement wallet");
  if (window.Core?.transactionRules?.isWalletAdjustmentTransaction) {
    return window.Core.transactionRules.isWalletAdjustmentTransaction(tx, { walletAdjustmentCategory: categoryName });
  }
  const cat = String(tx?.category || "").trim().toLowerCase();
  const label = String(tx?.label || "").trim().toLowerCase();
  const needle = String(categoryName || "Ajustement wallet").trim().toLowerCase();
  return cat === needle || label.startsWith(`${needle} `) || label.startsWith(`${needle} -`);
}

function _txGetLockState(tx) {
  const categoryName = (TB_CONST?.CATS?.wallet_adjustment || "Ajustement wallet");
  if (window.Core?.transactionGuards?.getTransactionLockState) {
    return window.Core.transactionGuards.getTransactionLockState(tx, { walletAdjustmentCategory: categoryName });
  }
  if (tx?.isInternal || tx?.is_internal || tx?.internalTransferId || tx?.internal_transfer_id) {
    return {
      locked: true,
      readonly: true,
      kind: "internal_transfer",
      reason: _txModalText("Mouvement interne : modification verrouillée. Utilise l'action Transfert interne depuis le Dashboard.", "Internal transfer: editing is locked. Use the Internal transfer action from the Dashboard.")
    };
  }
  if (_txIsWalletAdjustment(tx)) {
    return {
      locked: true,
      readonly: true,
      kind: "wallet_adjustment",
      reason: _txModalT("transactions.lock.wallet_adjustment")
    };
  }
  if (_txIsTripLinked(tx)) {
    return {
      locked: true,
      readonly: true,
      kind: "trip_linked",
      reason: _txModalT("transactions.lock.trip_linked")
    };
  }
  return { locked: false, readonly: false, kind: null, reason: null };
}

function _setTxModalLock(isLocked, reason) {
  const ids = ["m-type", "m-wallet", "m-amount", "m-cash-date", "m-budget-start", "m-budget-end", "m-paynow", "m-out", "m-night"];
  for (const id of ids) {
    const el = document.getElementById(id);
    if (el) el.disabled = !!isLocked;
  }
  const note = document.getElementById("m-lock-note");
  if (note) {
    note.textContent = isLocked ? (reason || _txModalT("transactions.lock.default")) : "";
    note.style.display = isLocked ? "block" : "none";
  }
}

function _setTxModalReadOnly(isReadOnly, reason) {
  const ids = ["m-type", "m-wallet", "m-amount", "m-category", "m-subcategory", "m-cash-date", "m-budget-start", "m-budget-end", "m-label", "m-recurring-rule", "m-paynow", "m-out", "m-night"];
  for (const id of ids) {
    const el = document.getElementById(id);
    if (el) el.disabled = !!isReadOnly;
  }
  const saveBtn = _txSaveButton();
  if (saveBtn) saveBtn.disabled = !!isReadOnly;
  const note = document.getElementById("m-lock-note");
  if (note) {
    note.textContent = isReadOnly ? (reason || _txModalT("transactions.lock.default")) : "";
    note.style.display = isReadOnly ? "block" : "none";
  }
}

let _savingTx = false;

function _txDedupeHash(text) {
  const raw = String(text || "");
  let hash = 0;
  for (let i = 0; i < raw.length; i += 1) {
    hash = ((hash << 5) - hash + raw.charCodeAt(i)) | 0;
  }
  return Math.abs(hash).toString(36);
}

function _txOfflineDedupeKey(core) {
  const amount = Math.round((Number(core?.amount) || 0) * 100) / 100;
  const parts = [
    "tx-create",
    window.sbUser?.id || "",
    core?.walletId || "",
    core?.type || "",
    amount.toFixed(2),
    String(core?.currency || "").toUpperCase(),
    core?.cashDate || core?.dateStart || "",
    core?.budgetDateStart || core?.dateStart || "",
    core?.budgetDateEnd || core?.dateEnd || "",
    String(core?.category || "").trim().toLowerCase(),
    String(core?.subcategory || "").trim().toLowerCase(),
    String(core?.label || "").trim().toLowerCase(),
    core?.payNow ? "pay" : "later",
    core?.outOfBudget ? "out" : "budget",
    core?.travelId || "",
  ];
  return `tx_${_txDedupeHash(parts.join("|"))}`;
}

function _txAddOptimisticOfflineRow(core, rpcArgs, queueId) {
  try {
    const qid = String(queueId || "").trim();
    const dedupeKey = String(core?.offlineDedupeKey || "").trim();
    const tempId = qid || dedupeKey || `offline_tx_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    const wallet = (state.wallets || []).find((w) => String(w.id) === String(core.walletId));
    const createdAt = new Date().toISOString();
    const travelId = core.travelId || core.travel_id || state?.activeTravelId || null;
    const row = {
      id: tempId,
      localOnly: true,
      offlinePending: true,
      offlineQueueId: qid || tempId,
      offline_queue_id: qid || tempId,
      offlineDedupeKey: dedupeKey,
      offline_dedupe_key: dedupeKey,
      walletId: core.walletId,
      wallet_id: core.walletId,
      travelId,
      travel_id: travelId,
      walletName: wallet?.name || "",
      wallet_name: wallet?.name || "",
      type: core.type,
      amount: Number(core.amount) || 0,
      currency: core.currency,
      category: core.category,
      subcategory: core.subcategory || "",
      label: core.label,
      dateStart: core.cashDate || core.dateStart,
      date_start: core.cashDate || core.dateStart,
      dateEnd: core.cashDate || core.dateEnd || core.dateStart,
      date_end: core.cashDate || core.dateEnd || core.dateStart,
      budgetDateStart: core.budgetDateStart || core.dateStart || core.cashDate,
      budget_date_start: core.budgetDateStart || core.dateStart || core.cashDate,
      budgetDateEnd: core.budgetDateEnd || core.dateEnd || core.dateStart || core.cashDate,
      budget_date_end: core.budgetDateEnd || core.dateEnd || core.dateStart || core.cashDate,
      payNow: !!core.payNow,
      pay_now: !!core.payNow,
      affectsBudget: core.affectsBudget !== undefined ? !!core.affectsBudget : !core.outOfBudget,
      affects_budget: core.affectsBudget !== undefined ? !!core.affectsBudget : !core.outOfBudget,
      outOfBudget: !!core.outOfBudget,
      out_of_budget: !!core.outOfBudget,
      nightCovered: !!core.nightCovered,
      night_covered: !!core.nightCovered,
      createdAt,
      created_at: createdAt,
    };
    state.transactions = Array.isArray(state.transactions) ? state.transactions.slice() : [];
    state.transactions = state.transactions.filter((tx) => {
      if (String(tx?.id || "") === String(tempId)) return false;
      if (dedupeKey && String(tx?.offlineDedupeKey || tx?.offline_dedupe_key || "") === dedupeKey) return false;
      return true;
    });
    state.transactions.unshift(row);
    try {
      const map = state.walletBalanceMap || {};
      const wid = String(core.walletId || "");
      const balanceRow = map[wid];
      if (balanceRow && row.payNow !== false && !row.isInternal && !row.is_internal) {
        const delta = String(row.type || "").toLowerCase() === "income"
          ? Number(row.amount || 0)
          : -Number(row.amount || 0);
        const current = Number(balanceRow.effectiveBalance ?? balanceRow.effective_balance ?? balanceRow.balance ?? wallet?.balance ?? 0);
        const next = current + (Number.isFinite(delta) ? delta : 0);
        map[wid] = Object.assign({}, balanceRow, {
          effectiveBalance: next,
          effective_balance: next,
          offlinePendingDelta: Number(balanceRow.offlinePendingDelta || 0) + (Number.isFinite(delta) ? delta : 0),
        });
        state.walletBalanceMap = Object.assign({}, map);
      }
    } catch (_) {}
    try { if (typeof window.tbSaveOfflineSnapshot === "function") window.tbSaveOfflineSnapshot("offline-queue:tx"); } catch (_) {}
    try { if (typeof renderAll === "function") renderAll(); } catch (_) {}
    try { if (typeof window.tbRefreshFinancialState === "function") window.tbRefreshFinancialState("offline-queue:tx", { cashflow: false }); } catch (_) {}
    return row;
  } catch (e) {
    console.warn("[OfflineQueue] optimistic tx failed", e?.message || e);
    return null;
  }
}

async function _findLikelyCreatedTxId({ walletId, type, amount, start, end, label }) {
  try {
    const { data, error } = await sb
      .from(TB_CONST.TABLES.transactions)
      .select("id,label,amount,type,wallet_id,date_start,date_end,created_at")
      .eq("wallet_id", walletId)
      .eq("type", type)
      .eq("date_start", start)
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) return null;
    const arr = Array.isArray(data) ? data : [];
    // Match by amount + label when possible
    const best = arr.find(x => Math.abs(Number(x.amount) - Number(amount)) < 0.0001 && String(x.label||"") === String(label||""))
      || arr.find(x => Math.abs(Number(x.amount) - Number(amount)) < 0.0001)
      || arr[0];
    return best?.id || null;
  } catch (_) {
    return null;
  }
}

function _snapshotBaseCurrencyForTxDate(dateStr) {
  const ds = String(dateStr || "").slice(0, 10);
  const seg = (typeof window.getBudgetSegmentForDate === "function") ? window.getBudgetSegmentForDate(ds) : null;
  return String(seg?.baseCurrency || state?.period?.baseCurrency || state?.period?.base_currency || "EUR").toUpperCase();
}

async function _ensureTxSnapshotById(txId, txCurrency, txDateStart) {
  if (!txId) return;
  if (window.TB_FREEZE) return;
  if (typeof window.fxBuildTxSnapshot !== "function") return;

  // Read current row to avoid overwriting immutable snapshots
  const { data: rows, error: rerr } = await sb
    .from(TB_CONST.TABLES.transactions)
    .select("id, period_id, currency, date_start, fx_rate_snapshot, fx_source_snapshot, fx_snapshot_at, fx_base_currency_snapshot, fx_tx_currency_snapshot")
    .eq("id", txId)
    .limit(1);

  if (rerr) throw rerr;
  const cur = Array.isArray(rows) ? rows[0] : null;
  if (!cur) return;

  const complete =
    cur.fx_rate_snapshot != null &&
    cur.fx_source_snapshot != null &&
    cur.fx_snapshot_at != null &&
    cur.fx_base_currency_snapshot != null &&
    cur.fx_tx_currency_snapshot != null;

  if (complete) return;

  // Resolve base currency by period_id when possible
  let baseCur = null;
  try {
    const pid = cur.period_id;
    if (pid && Array.isArray(state?.periods)) {
      const p = state.periods.find((x) => String(x.id) === String(pid));
      baseCur = p?.baseCurrency || p?.base_currency || p?.currency || null;
    }
  } catch (_) {}

  if (!baseCur) baseCur = _snapshotBaseCurrencyForTxDate(txDateStart);
  baseCur = String(baseCur || "EUR").toUpperCase();

  const txCur = String(cur.currency || txCurrency || "").toUpperCase();
  const ds = String(cur.date_start || txDateStart || "").slice(0, 10);

  const snap = window.fxBuildTxSnapshot(txCur, baseCur, ds);

  const payload = { updated_at: new Date().toISOString() };
  if (cur.fx_rate_snapshot == null) payload.fx_rate_snapshot = snap.fx_rate_snapshot;
  if (cur.fx_source_snapshot == null) payload.fx_source_snapshot = snap.fx_source_snapshot;
  if (cur.fx_snapshot_at == null) payload.fx_snapshot_at = snap.fx_snapshot_at;
  if (cur.fx_base_currency_snapshot == null) payload.fx_base_currency_snapshot = snap.fx_base_currency_snapshot;
  if (cur.fx_tx_currency_snapshot == null) payload.fx_tx_currency_snapshot = snap.fx_tx_currency_snapshot;

  // Nothing to do
  if (Object.keys(payload).length <= 1) return;

  const { error } = await sb
    .from(TB_CONST.TABLES.transactions)
    .update(payload)
    .eq("id", txId);

  if (error) throw error;
}


/* =========================
   RPC helper: retry on transient network failure
   - Handles "TypeError: Failed to fetch" / ERR_CONNECTION_CLOSED
   ========================= */
async function tbRpcWithRetry(fnName, args, opts) {
  const retries = Math.max(0, Number(opts?.retries ?? 2));
  const baseDelayMs = Math.max(50, Number(opts?.baseDelayMs ?? 500));

  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await sb.rpc(fnName, args);
      return res;
    } catch (e) {
      lastErr = e;
      const msg = String(e?.message || e || '');
      const isNet = (e instanceof TypeError) || /failed to fetch/i.test(msg) || /network/i.test(msg);
      if (!isNet || attempt >= retries) break;
      const delay = baseDelayMs * Math.pow(2, attempt);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw lastErr;
}

function _txIsOfflineSkipError(err) {
  return /offline mode|supabase request skipped|failed to fetch|network/i.test(String(err?.message || err || ""));
}

function _txIsMissingRpcSignature(err) {
  const code = String(err?.code || '').trim();
  const msg = String(err?.message || '').toLowerCase();
  const details = String(err?.details || '').toLowerCase();
  const hint = String(err?.hint || '').toLowerCase();
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    msg.includes('schema cache') ||
    details.includes('schema cache') ||
    msg.includes('does not exist') ||
    msg.includes('no function matches') ||
    details.includes('does not exist') ||
    details.includes('no function matches') ||
    hint.includes('add explicit type casts')
  );
}

async function _txPatchSubcategoryDirect(txId, subcategory) {
  const s = _tbGetSB();
  if (!s) throw new Error('Supabase non prêt.');
  const payload = { subcategory: subcategory || null };
  return await s
    .from(TB_CONST.TABLES.transactions)
    .update(payload)
    .eq('id', txId);
}

function _txFindPeriodIdForDate(dateStr) {
  const ds = String(dateStr || '').slice(0, 10);
  if (!ds) return null;
  const periods = Array.isArray(state?.periods) ? state.periods : [];
  const activeTravelId = String(state?.activeTravelId || '').trim();
  for (const p of periods) {
    if (!p) continue;
    const tid = String(p.travelId || p.travel_id || '').trim();
    if (activeTravelId && tid && tid !== activeTravelId) continue;
    const s = String(p.start || p.dateStart || '').slice(0, 10);
    const e = String(p.end || p.dateEnd || '').slice(0, 10);
    if (s && e && ds >= s && ds <= e) return String(p.id || '').trim() || null;
  }
  return String(state?.period?.id || '').trim() || null;
}

async function _updateTransactionDirectCompat(args) {
  const s = _tbGetSB();
  if (!s) throw new Error('Supabase non prêt.');
  const txId = String(args?.p_tx_id || args?.p_id || '').trim();
  if (!txId) throw new Error('Transaction introuvable.');
  const dateStart = String(args?.p_date_start || '').slice(0, 10);
  const dateEnd = String(args?.p_date_end || args?.p_date_start || '').slice(0, 10) || dateStart;

  const { data: currentRow, error: currentErr } = await s
    .from(TB_CONST.TABLES.transactions)
    .select('id, generated_by_rule, recurring_instance_status, fx_snapshot_at, fx_rate_snapshot, fx_source_snapshot, fx_base_currency_snapshot, fx_tx_currency_snapshot')
    .eq('id', txId)
    .maybeSingle();
  if (currentErr) return { data: null, error: currentErr };

  const payload = {
    wallet_id: args?.p_wallet_id || null,
    type: args?.p_type || null,
    amount: args?.p_amount,
    currency: args?.p_currency || null,
    category: args?.p_category || null,
    subcategory: (args?.p_subcategory === undefined ? null : (args?.p_subcategory || null)),
    label: args?.p_label || null,
    date_start: dateStart || null,
    date_end: dateEnd || null,
    budget_date_start: String(args?.p_budget_date_start || dateStart || '').slice(0, 10) || null,
    budget_date_end: String(args?.p_budget_date_end || dateEnd || dateStart || '').slice(0, 10) || null,
    pay_now: !!args?.p_pay_now,
    out_of_budget: !!args?.p_out_of_budget,
    night_covered: !!args?.p_night_covered,
    updated_at: new Date().toISOString(),
  };
  if (currentRow?.generated_by_rule === true) {
    payload.recurring_instance_status = payload.pay_now ? "confirmed" : "detached";
  }

  const fxLocked = !!(currentRow?.fx_snapshot_at);
  if (!fxLocked) {
    if (args?.p_fx_rate_snapshot !== undefined) payload.fx_rate_snapshot = args?.p_fx_rate_snapshot;
    if (args?.p_fx_source_snapshot !== undefined) payload.fx_source_snapshot = args?.p_fx_source_snapshot;
    if (args?.p_fx_snapshot_at !== undefined) payload.fx_snapshot_at = args?.p_fx_snapshot_at;
    if (args?.p_fx_base_currency_snapshot !== undefined) payload.fx_base_currency_snapshot = args?.p_fx_base_currency_snapshot;
    if (args?.p_fx_tx_currency_snapshot !== undefined) payload.fx_tx_currency_snapshot = args?.p_fx_tx_currency_snapshot;
  }

  const periodId = _txFindPeriodIdForDate(String(args?.p_budget_date_start || dateStart).slice(0, 10));
  if (periodId) payload.period_id = periodId;
  const activeTravelId = String(state?.activeTravelId || '').trim();
  if (activeTravelId) payload.travel_id = activeTravelId;
  const res = await s
    .from(TB_CONST.TABLES.transactions)
    .update(payload)
    .eq('id', txId)
    .select('id')
    .maybeSingle();
  if (res?.error) return res;
  return { data: res.data?.id || txId, error: null, _tbUsedDirectFallback: true, _tbFxLocked: fxLocked };
}

async function _updateTransactionRpcCompat(args) {
  const payloadBuilders = window.Core?.transactionRpcPayload;
  const canonical = payloadBuilders?.buildUpdateTransactionCanonicalArgs
    ? payloadBuilders.buildUpdateTransactionCanonicalArgs(args)
    : {
        p_id: args?.p_id || args?.p_tx_id || null,
        p_wallet_id: args?.p_wallet_id || null,
        p_type: args?.p_type || null,
        p_amount: args?.p_amount,
        p_currency: args?.p_currency || null,
        p_category: args?.p_category || null,
        p_label: args?.p_label || null,
        p_date_start: args?.p_date_start || null,
        p_date_end: args?.p_date_end || args?.p_date_start || null,
        p_pay_now: !!args?.p_pay_now,
        p_out_of_budget: !!args?.p_out_of_budget,
        p_night_covered: !!args?.p_night_covered,
        p_user_id: args?.p_user_id || null,
        p_subcategory: (args?.p_subcategory === undefined ? null : (args?.p_subcategory || null)),
        p_trip_expense_id: args?.p_trip_expense_id || null,
        p_trip_share_link_id: args?.p_trip_share_link_id || null,
        p_fx_rate_snapshot: args?.p_fx_rate_snapshot,
        p_fx_source_snapshot: args?.p_fx_source_snapshot,
        p_fx_snapshot_at: args?.p_fx_snapshot_at,
        p_fx_base_currency_snapshot: args?.p_fx_base_currency_snapshot,
        p_fx_tx_currency_snapshot: args?.p_fx_tx_currency_snapshot,
        p_budget_date_start: args?.p_budget_date_start || args?.p_date_start || null,
        p_budget_date_end: args?.p_budget_date_end || args?.p_date_end || args?.p_date_start || null,
      };

  try {
    return await tbRpcWithRetry(TB_CONST.RPCS.update_transaction_v2 || 'update_transaction_v2', canonical);
  } catch (e) {
    if (!_txIsMissingRpcSignature(e)) throw e;
  }

  const legacy = payloadBuilders?.buildUpdateTransactionLegacyArgs
    ? payloadBuilders.buildUpdateTransactionLegacyArgs(canonical)
    : {
        p_wallet_id: canonical.p_wallet_id,
        p_tx_id: canonical.p_id,
        p_type: canonical.p_type,
        p_label: canonical.p_label,
        p_amount: canonical.p_amount,
        p_currency: canonical.p_currency,
        p_date_start: canonical.p_date_start,
        p_date_end: canonical.p_date_end,
        p_category: canonical.p_category,
        p_pay_now: canonical.p_pay_now,
        p_out_of_budget: canonical.p_out_of_budget,
        p_night_covered: canonical.p_night_covered,
        p_fx_rate_snapshot: canonical.p_fx_rate_snapshot,
        p_fx_source_snapshot: canonical.p_fx_source_snapshot,
        p_fx_snapshot_at: canonical.p_fx_snapshot_at,
        p_fx_base_currency_snapshot: canonical.p_fx_base_currency_snapshot,
        p_fx_tx_currency_snapshot: canonical.p_fx_tx_currency_snapshot,
        p_trip_expense_id: canonical.p_trip_expense_id,
        p_trip_share_link_id: canonical.p_trip_share_link_id,
        p_user_id: canonical.p_user_id || null,
      };

  const legacyRes = await tbRpcWithRetry(TB_CONST.RPCS.update_transaction_v2 || 'update_transaction_v2', legacy);
  if (legacyRes?.error) return legacyRes;

  const patchArgs = payloadBuilders?.buildUpdateTransactionDirectPatchArgs
    ? payloadBuilders.buildUpdateTransactionDirectPatchArgs(canonical)
    : {
        p_id: canonical.p_id,
        p_subcategory: canonical.p_subcategory,
        p_date_start: canonical.p_date_start,
        p_date_end: canonical.p_date_end,
        p_budget_date_start: canonical.p_budget_date_start,
        p_budget_date_end: canonical.p_budget_date_end,
        p_wallet_id: canonical.p_wallet_id,
        p_type: canonical.p_type,
        p_amount: canonical.p_amount,
        p_currency: canonical.p_currency,
        p_category: canonical.p_category,
        p_label: canonical.p_label,
        p_pay_now: canonical.p_pay_now,
        p_out_of_budget: canonical.p_out_of_budget,
        p_night_covered: canonical.p_night_covered,
      };
  const patchRes = await _updateTransactionDirectCompat(patchArgs);
  return { ...patchRes, _tbUsedLegacyRpcFallback: true };
}
window._txUpdateTransactionRpcCompat = _updateTransactionRpcCompat;

async function _txLinkToRecurringRule(transactionId, recurringRuleId) {
  const client = _tbGetSB();
  if (!client) throw new Error("Supabase non prêt.");
  const { error } = await client.rpc(TB_CONST.RPCS.link_transaction_to_recurring_rule || "link_transaction_to_recurring_rule", {
    p_transaction_id: transactionId,
    p_recurring_rule_id: recurringRuleId || null,
  });
  if (error) throw error;
}

function _txCashDelta(tx) {
  if (!tx) return 0;
  const payNow = tx.pay_now !== undefined ? !!tx.pay_now : (tx.payNow !== undefined ? !!tx.payNow : true);
  if (!payNow || tx.isInternal || tx.is_internal) return 0;
  const amount = Number(tx.amount || 0);
  if (!Number.isFinite(amount)) return 0;
  return String(tx.type || "").toLowerCase() === "income" ? amount : -amount;
}

function _txWalletId(tx) {
  return String(tx?.walletId || tx?.wallet_id || "").trim();
}

function _txAdjustWalletBalance(walletId, delta) {
  try {
    const wid = String(walletId || "").trim();
    const d = Number(delta || 0);
    if (!wid || !Number.isFinite(d) || Math.abs(d) < 0.000001) return;
    const map = state.walletBalanceMap || {};
    const row = map[wid];
    const wallet = (state.wallets || []).find((w) => String(w.id) === wid);
    if (row) {
      const current = Number(row.effectiveBalance ?? row.effective_balance ?? row.balance ?? wallet?.balance ?? 0);
      const next = current + d;
      map[wid] = Object.assign({}, row, {
        effectiveBalance: next,
        effective_balance: next,
        offlinePendingDelta: Number(row.offlinePendingDelta || 0) + d,
      });
      state.walletBalanceMap = map;
    }
    if (wallet) {
      const current = Number(wallet.balance ?? wallet.amount ?? wallet.current_balance ?? 0);
      if (Number.isFinite(current)) {
        wallet.balance = current + d;
        wallet.current_balance = current + d;
      }
    }
  } catch (_) {}
}

function _txApplyOptimisticOfflineEdit(args, queueId) {
  try {
    const txId = String(args?.p_tx_id || args?.p_id || "").trim();
    if (!txId || !Array.isArray(state.transactions)) return;
    const idx = state.transactions.findIndex((tx) => String(tx?.id || "") === txId);
    if (idx < 0) return;
    const before = state.transactions[idx];
    const oldWalletId = _txWalletId(before);
    const oldDelta = _txCashDelta(before);
    const dateStart = String(args?.p_date_start || "").slice(0, 10);
    const dateEnd = String(args?.p_date_end || args?.p_date_start || "").slice(0, 10) || dateStart;
    const next = Object.assign({}, before, {
      walletId: args?.p_wallet_id || before.walletId,
      wallet_id: args?.p_wallet_id || before.wallet_id,
      type: args?.p_type || before.type,
      amount: Number(args?.p_amount ?? before.amount),
      currency: args?.p_currency || before.currency,
      category: args?.p_category || before.category,
      subcategory: args?.p_subcategory || "",
      label: args?.p_label || before.label,
      dateStart,
      date_start: dateStart,
      dateEnd,
      date_end: dateEnd,
      budgetDateStart: String(args?.p_budget_date_start || dateStart).slice(0, 10),
      budget_date_start: String(args?.p_budget_date_start || dateStart).slice(0, 10),
      budgetDateEnd: String(args?.p_budget_date_end || dateEnd || dateStart).slice(0, 10),
      budget_date_end: String(args?.p_budget_date_end || dateEnd || dateStart).slice(0, 10),
      payNow: !!args?.p_pay_now,
      pay_now: !!args?.p_pay_now,
      outOfBudget: !!args?.p_out_of_budget,
      out_of_budget: !!args?.p_out_of_budget,
      nightCovered: !!args?.p_night_covered,
      night_covered: !!args?.p_night_covered,
      offlinePending: true,
      offlineQueueId: queueId || before.offlineQueueId || "",
      updatedAt: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    const newWalletId = _txWalletId(next);
    const newDelta = _txCashDelta(next);
    if (oldWalletId === newWalletId) _txAdjustWalletBalance(newWalletId, newDelta - oldDelta);
    else {
      _txAdjustWalletBalance(oldWalletId, -oldDelta);
      _txAdjustWalletBalance(newWalletId, newDelta);
    }
    state.transactions[idx] = next;
    try { if (typeof window.tbSaveOfflineSnapshot === "function") window.tbSaveOfflineSnapshot("tx:offline-edit"); } catch (_) {}
    try { if (typeof window.renderAll === "function") window.renderAll(); } catch (_) {}
  } catch (e) {
    console.warn("[tx] optimistic offline edit failed", e?.message || e);
  }
}
function _tbParseLocaleAmount(raw) {
  if (window.Core?.transactionRules?.parseLocaleAmount) {
    return window.Core.transactionRules.parseLocaleAmount(raw);
  }
  let s = String(raw ?? "").trim();
  if (!s) return NaN;

  s = s.replace(/[\s\u00A0\u202F]/g, "");

  const hasComma = s.includes(",");
  const hasDot = s.includes(".");

  if (hasComma && hasDot) {
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
      s = s.replace(/\./g, "").replace(/,/g, ".");
    } else {
      s = s.replace(/,/g, "");
    }
  } else if (hasComma) {
    s = s.replace(",", ".");
  }

  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}
async function saveModal() {
  if (_savingTx) return;
  _savingTx = true;

  const btn = _txSaveButton();
  if (btn) btn.disabled = true;

  const networkWarning = document.getElementById("m-save-network-warning");
  if (networkWarning) networkWarning.hidden = true;
  const wasEditing = !!editingTxId;
  const firstSteps = wasEditing ? null : txFirstSteps;
  let documentWarning = "";
  try {
    await window.tbWithBusy(async () => {
      const inlineError = txModalHandle?.root?.querySelector("[data-quick-error]");
      const runSave = inlineError ? async (label, action) => {
        try { await action(); } catch (error) {
          const reason = normalizeSbError(error);
          if (inlineError.isConnected) {
            inlineError.textContent = _txModalText("Impossible d’enregistrer : ", "Could not save: ", "No se pudo guardar: ") + reason;
            inlineError.scrollIntoView({block:"nearest"});
          } else {
            try { toastWarn(reason); } catch (_) {}
          }
        }
      } : safeCall;
      await runSave("Sauvegarde", async () => {
      const type = document.getElementById("m-type").value;
      let confirmedAddition = null;
      const walletId = document.getElementById("m-wallet").value;
      const amount = _tbParseLocaleAmount(document.getElementById("m-amount").value);
      const category = document.getElementById("m-category").value || "Autre";
      const subcategory = String(document.getElementById("m-subcategory")?.value || "").trim() || null;
      const cashDate = document.getElementById("m-cash-date").value;
      const budgetStart = document.getElementById("m-budget-start").value || cashDate;
      const budgetEnd = document.getElementById("m-budget-end").value || budgetStart;
      const label = (document.getElementById("m-label").value || "").trim() || category;
      const payNow = document.getElementById("m-paynow").checked;
      const recurringRuleId = String(document.getElementById("m-recurring-rule")?.value || "").trim() || null;
      let outOfBudget = document.getElementById("m-out").checked;
      const nightCovered = document.getElementById("m-night").checked;

      if (!cashDate) throw new Error("Date trésorerie invalide.");
      if (parseISODateOrNull(budgetEnd) < parseISODateOrNull(budgetStart)) throw new Error("Date budget fin < date budget début.");
      if (!isFinite(amount) || amount <= 0) throw new Error("Montant invalide.");

      const wallet = findWallet(walletId);
      if (!wallet) throw new Error("Wallet invalide.");

      const txRules = window.Core?.transactionRules;
      const normalizedTx = txRules?.normalizeTransactionInput
        ? txRules.normalizeTransactionInput({
            type,
            walletId,
            amount,
            category,
            subcategory,
            cashDate,
            budgetDateStart: budgetStart,
            budgetDateEnd: budgetEnd,
            label,
            payNow,
            outOfBudget,
            nightCovered,
          })
        : {
            type,
            walletId,
            amount,
            category,
            subcategory,
            cashDate,
            budgetDateStart: budgetStart,
            budgetDateEnd: budgetEnd,
            label,
            payNow,
            outOfBudget,
            nightCovered,
            affectsBudget: !outOfBudget,
          };

      const validation = txRules?.validateTransactionInput
        ? txRules.validateTransactionInput(normalizedTx)
        : { ok: true };
      if (!validation.ok) throw new Error(validation.reason || "Transaction invalide.");

      const currentTx = editingTxId ? state.transactions.find((t) => t.id === editingTxId) : null;
      const mutationValidation = window.Core?.transactionGuards?.validateTransactionMutation
        ? window.Core.transactionGuards.validateTransactionMutation(
            { ...normalizedTx, currency: wallet.currency },
            {
              mode: editingTxId ? "edit" : "create",
              currentTx,
              wallet,
              walletAdjustmentCategory: (TB_CONST?.CATS?.wallet_adjustment || "Ajustement wallet"),
            }
          )
        : { ok: true };
      if (!mutationValidation.ok) throw new Error(mutationValidation.reason || "Transaction invalide.");

      const offlineNow = (typeof window.tbShouldUseOfflineMode === "function")
        ? await window.tbShouldUseOfflineMode(editingTxId ? "tx:edit" : "tx:create")
        : (typeof window.tbIsOfflineMode === "function" && window.tbIsOfflineMode());
      if (!editingTxId && offlineNow && txPendingDocuments.length) {
        throw new Error(_txModalText("L’envoi de documents nécessite une connexion. Retire-les ou réessaie en ligne.", "Uploading documents requires a connection. Remove them or try again online."));
      }
      const currentRecurringRuleId = String(currentTx?.recurringRuleId || currentTx?.recurring_rule_id || "").trim() || null;
      const generatedByRule = !!(currentTx?.generatedByRule || currentTx?.generated_by_rule);
      const recurringRuleChanged = recurringRuleId !== currentRecurringRuleId;
      if (offlineNow && recurringRuleChanged) {
        throw new Error("Le rattachement à un abonnement nécessite une connexion. Réessaie une fois en ligne.");
      }
      const targetRecurringRule = recurringRuleId
        ? (state?.recurringRules || []).find((rule) => String(rule?.id || "") === recurringRuleId)
        : null;
      if (recurringRuleChanged && targetRecurringRule) {
        const targetType = String(targetRecurringRule?.type || "").toLowerCase();
        const targetCurrency = String(targetRecurringRule?.currency || "").toUpperCase();
        const transactionType = String(normalizedTx?.type || "").toLowerCase();
        const transactionCurrency = String(wallet?.currency || "").toUpperCase();
        if (targetType !== transactionType || targetCurrency !== transactionCurrency) {
          const ruleName = String(targetRecurringRule?.label || targetRecurringRule?.name || "cet abonnement");
          const message = window.tbT
            ? window.tbT("transactions.subscription.mismatch_confirm", { rule: ruleName })
            : `« ${ruleName} » utilise un flux ou une devise différente. Le lien est autorisé et l’analyse conservera les caractéristiques de la transaction. Continuer ?`;
          if (!confirm(message)) return;
        }
      }
      if (generatedByRule && recurringRuleChanged) {
        const currentRule = (state?.recurringRules || []).find((rule) => String(rule?.id || "") === String(currentRecurringRuleId || ""));
        const nextRule = (state?.recurringRules || []).find((rule) => String(rule?.id || "") === String(recurringRuleId || ""));
        const currentName = String(currentRule?.label || currentRule?.name || "la règle actuelle");
        const nextName = String(nextRule?.label || nextRule?.name || "aucun abonnement");
        const message = window.tbT
          ? window.tbT("transactions.subscription.generated_change_confirm", { current: currentName, next: nextName })
          : `Cette échéance a été générée par « ${currentName} ». La rattacher à « ${nextName} » la détachera définitivement de l’automatisme d’origine. Continuer ?`;
        if (!confirm(message)) return;
      }

      if (editingTxId) {
        const current = currentTx;
        if (_txIsWalletAdjustment(current)) {
          throw new Error("Transaction d'ajustement wallet verrouillee : utilise l'action Ajuster solde pour creer un nouvel ajustement.");
        }
        if (_txIsTripLinked(current)) {
          throw new Error("Transaction liee a Trip verrouillee : modifie la depense depuis l'onglet Trip.");
        }

        // Ensure FX conversion is available for tx currency -> segment/base currency.
        // (Prompts manual EUR rates if provider doesn't support the currency.)
        if (!offlineNow) {
          const txCur = String(wallet?.currency || "").trim().toUpperCase();
          const seg = (typeof window.getBudgetSegmentForDate === "function") ? window.getBudgetSegmentForDate(budgetStart) : null;
          const baseCur = String(seg?.baseCurrency || state?.period?.baseCurrency || "EUR").trim().toUpperCase();
          if (txCur && baseCur && txCur !== baseCur) {
            const ensure = (typeof window.tbFxEnsurePairInteractive === "function")
              ? window.tbFxEnsurePairInteractive(txCur, baseCur, "Taux requis pour enregistrer la transaction")
              : (typeof window.tbFxEnsureEurRatesInteractive === "function")
                ? window.tbFxEnsureEurRatesInteractive([txCur, baseCur], "Taux requis pour enregistrer la transaction")
                : { ok: true };
            if (!ensure || ensure.ok !== true) throw new Error("FX manquant : opération annulée");
          }
        }

        const updateArgs = {
          p_tx_id: editingTxId,
          p_wallet_id: walletId,
          p_type: type,
          p_amount: amount,
          p_currency: wallet.currency,
          p_category: category,
          p_label: label,
          p_subcategory: subcategory,
          p_date_start: cashDate,
          p_date_end: cashDate,
          p_budget_date_start: budgetStart,
          p_budget_date_end: budgetEnd,
          p_pay_now: payNow,
          p_out_of_budget: outOfBudget,
          p_night_covered: !!normalizedTx.nightCovered,
          // FX snapshot is computed for the transaction date + transaction currency.
          // (Use local variables here; `form` is not in scope.)
          ..._txBuildFxSnapshotArgs(cashDate, wallet.currency, { skipInteractiveFx: offlineNow })
        };
        if (offlineNow && typeof window.tbOfflineQueueEnqueue === "function") {
          const queueItem = await window.tbOfflineQueueEnqueue("transaction.update_v2", {
            rpcName: TB_CONST.RPCS.update_transaction_v2 || "update_transaction_v2",
            args: updateArgs,
          }, {
            label,
            amount,
            currency: wallet.currency,
            type,
            transactionId: editingTxId,
          });
          _txApplyOptimisticOfflineEdit(updateArgs, queueItem?.id);
        } else {
          const { data, error } = await _updateTransactionRpcCompat(updateArgs);
          if (error) throw error;
          if (recurringRuleChanged) {
            await _txLinkToRecurringRule(editingTxId, recurringRuleId);
          }
        }
      } else {
        // Ensure FX conversion is available for tx currency -> segment/base currency.
        if (!offlineNow) {
          const txCur = String(wallet?.currency || "").trim().toUpperCase();
          const seg = (typeof window.getBudgetSegmentForDate === "function") ? window.getBudgetSegmentForDate(budgetStart) : null;
          const baseCur = String(seg?.baseCurrency || state?.period?.baseCurrency || "EUR").trim().toUpperCase();
          if (txCur && baseCur && txCur !== baseCur) {
            const ensure = (typeof window.tbFxEnsurePairInteractive === "function")
              ? window.tbFxEnsurePairInteractive(txCur, baseCur, "Taux requis pour enregistrer la transaction")
              : (typeof window.tbFxEnsureEurRatesInteractive === "function")
                ? window.tbFxEnsureEurRatesInteractive([txCur, baseCur], "Taux requis pour enregistrer la transaction")
                : { ok: true };
            if (!ensure || ensure.ok !== true) throw new Error("FX manquant : opération annulée");
          }
        }

        const coreArgs = {
          walletId,
          type,
          label,
          amount,
          currency: wallet.currency,
          category,
          subcategory,
          cashDate,
          dateStart: budgetStart,
          dateEnd: budgetEnd,
          budgetDateStart: budgetStart,
          budgetDateEnd: budgetEnd,
          payNow,
          outOfBudget,
          nightCovered: !!normalizedTx.nightCovered,
          affectsBudget: !!normalizedTx.affectsBudget,
          travelId: state?.activeTravelId || null,
          tripExpenseId: null,
          tripShareLinkId: null
        };
        coreArgs.offlineDedupeKey = _txOfflineDedupeKey(coreArgs);
        const rpcArgs = _txBuildApplyV2Args(coreArgs, { skipInteractiveFx: offlineNow });
        const firstPush = window.Capacitor?.getPlatform?.() === "android"
          && (firstSteps || window.__TB_BOOT_COMPLETED__ === true) && state?.period?.id && walletId
          && coreArgs.travelId && rpcArgs.p_user_id && ["expense", "income"].includes(type)
          && Array.isArray(state.transactions) && !state.transactions.some(tx =>
            ["expense", "income"].includes(tx.type) && !tx.isInternal && !tx.is_internal
            && !tx.internalTransferId && !tx.internal_transfer_id);
        if (offlineNow && typeof window.tbOfflineQueueEnqueue === "function") {
          const queueItem = await window.tbOfflineQueueEnqueue("transaction.apply_v2", {
            rpcName: TB_CONST.RPCS.apply_transaction_v2 || "apply_transaction_v2",
            args: rpcArgs,
            coreArgs,
          }, {
            label,
            amount,
            currency: wallet.currency,
            type,
            dedupeKey: coreArgs.offlineDedupeKey,
            ...(firstPush && ["expense", "income"].includes(type) ? { firstPushUid: rpcArgs.p_user_id } : {}),
          });
          _txAddOptimisticOfflineRow(coreArgs, rpcArgs, queueItem?.id);
        } else {
          let data;
          try {
            const result = await sb.rpc(TB_CONST.RPCS.apply_transaction_v2 || "apply_transaction_v2", rpcArgs);
            if (result.error) throw result.error;
            data = result.data;
          } catch (error) {
            if (error?.code || !_txIsOfflineSkipError(error) || !networkWarning) throw error;
            // A missing response does not rule out a committed write. Do not replay it.
            networkWarning.textContent = _txModalText(
              "Enregistrement non confirmé. Tes saisies sont conservées ici. Vérifie le wallet avant de réessayer pour éviter un doublon.",
              "Save not confirmed. Your entries are still here. Check the wallet before trying again to avoid a duplicate."
            );
            networkWarning.hidden = false;
            return;
          }
          const createdId = _txCreatedId(data);
          if (createdId && rpcArgs.p_user_id && ["expense", "income"].includes(type)) {
            confirmedAddition = { accountId: rpcArgs.p_user_id, transactionId: createdId, firstPush };
            try { firstSteps?.confirmed?.(); } catch (_) {}
          }
          if (recurringRuleId) await _txLinkToRecurringRule(createdId || data, recurringRuleId);
          if (txPendingDocuments.length) {
            try {
              if (!createdId) throw new Error(_txModalText("Identifiant de transaction introuvable.", "Transaction identifier missing."));
              if (typeof window.tbTxDocUploadAndLink !== "function") throw new Error(_txModalText("Service Documents indisponible.", "Document service unavailable."));
              await window.tbTxDocUploadAndLink(createdId, txPendingDocuments, {
                label,
                category,
                amount,
                currency: wallet.currency,
                dateStart: cashDate,
              });
            } catch (documentError) {
              documentWarning = documentError?.message || String(documentError);
            }
          }
        }
      }

      closeModal();
      editingTxId = null;
      if (confirmedAddition?.firstPush) {
        void import(new URL("guided-setup/notification-opt-in.js", document.baseURI).href)
          .then(m => m.queueFirstPushPermission(confirmedAddition.accountId)).catch(() => {});
      }
      if (typeof window.tbIsOfflineMode === "function" && window.tbIsOfflineMode()) {
        try { if (typeof renderAll === "function") renderAll(); } catch (_) {}
      } else if (typeof window.tbAfterMutationRefresh === "function") await window.tbAfterMutationRefresh("tx:save");
      else await refreshFromServer();
      if (confirmedAddition) {
        try { firstSteps?.afterRefresh?.(confirmedAddition.transactionId); } catch (_) {}
      }
      try { if (typeof toastOk === "function") toastOk(wasEditing ? "Transaction modifiée." : "Transaction enregistrée."); } catch (_) {}
      if (documentWarning) {
        const message = _txModalText(
          `Transaction enregistrée, mais les documents n’ont pas tous été ajoutés : ${documentWarning}`,
          `Transaction saved, but not all documents were added: ${documentWarning}`
        );
        try { if (typeof toastWarn === "function") toastWarn(message); else alert(message); } catch (_) {}
      }
      });
    }, editingTxId ? "Mise à jour en cours…" : "Enregistrement en cours…");
  } finally {
    _savingTx = false;
    if (btn) btn.disabled = false;
  }
}


function _isDebugMode() {
  try { return new URLSearchParams(location.search).get("debug") === "1"; } catch (_) { return false; }
}

async function resnapshotModal() {
  if (window.TB_FREEZE) {
    alert("Mode freeze actif : aucune écriture autorisée.");
    return;
  }
  if (!editingTxId) {
    alert("Aucune transaction à re-snapshot.");
    return;
  }
  const tx = state.transactions.find((t) => t.id === editingTxId);
  if (!tx) throw new Error("Transaction introuvable.");

  // Normalize fields (depending on load path, tx can be snake_case or camelCase)
  const txPayNow = (tx.pay_now !== undefined) ? !!tx.pay_now : !!tx.payNow;
  const txOutOfBudget = (tx.out_of_budget !== undefined) ? !!tx.out_of_budget : !!tx.outOfBudget;
  const txNightCovered = (tx.night_covered !== undefined) ? !!tx.night_covered : !!tx.nightCovered;
  const txDateStart = tx.date_start || tx.dateStart;
  const txDateEnd = tx.date_end || tx.dateEnd;
  const txBudgetStart = tx.budget_date_start || tx.budgetDateStart || txDateStart;
  const txBudgetEnd = tx.budget_date_end || tx.budgetDateEnd || txDateEnd || txDateStart;
  const txCurrency = String(tx.currency || "").toUpperCase();

  // Recommended: allow only for unpaid (pay_now=false)
  if (txPayNow) {
    alert("Cette transaction est déjà payée. Re-snapshot = supprimer + recréer manuellement si nécessaire.");
    return;
  }

  const ok = confirm("Re-snapshot : recréer la transaction (nouveau taux) puis supprimer l'ancienne. Continuer ?");
  if (!ok) return;

  await safeCall("Re-snapshot", async () => {
    const walletId = tx.wallet_id || tx.walletId;
    const wallet = findWallet(walletId);
    if (!wallet) throw new Error("Wallet introuvable.");

    const { data, error } = await tbRpcWithRetry(
      TB_CONST.RPCS.apply_transaction_v2 || "apply_transaction_v2",
      _txBuildApplyV2Args({
        walletId,
        type: tx.type,
        label: tx.label,
        amount: Number(tx.amount),
        // Preserve original tx currency (do not auto-switch to wallet currency)
        currency: (txCurrency || String(wallet.currency || '').toUpperCase()),
        category: tx.category,
        subcategory: tx.subcategory || null,
        cashDate: txDateStart,
        dateStart: txBudgetStart,
        dateEnd: txBudgetEnd,
        budgetDateStart: txBudgetStart,
        budgetDateEnd: txBudgetEnd,
        // Preserve flags exactly (critical: avoid flipping paid/unpaid state)
        payNow: txPayNow,
        outOfBudget: txOutOfBudget,
        nightCovered: txNightCovered,
        affectsBudget: (tx.affects_budget !== undefined) ? !!tx.affects_budget : (tx.affectsBudget !== undefined ? !!tx.affectsBudget : !txOutOfBudget),
        tripExpenseId: tx.trip_expense_id || tx.tripExpenseId || null,
        tripShareLinkId: tx.trip_share_link_id || tx.tripShareLinkId || null
      }, { fxDate: txDateStart, fxCurrency: (txCurrency || String(wallet.currency || '').toUpperCase() || 'EUR') })
    );
    if (error) throw error;

    let createdId = null;
    if (typeof data === "string") createdId = data;
    if (!createdId) {
      // fallback: try find by label + dates + amount recently created
      const start = String(tx.date_start || tx.dateStart || "").slice(0,10);
      const { data: rows, error: ferr } = await sb
        .from(TB_CONST.TABLES.transactions)
        .select("id, created_at")
        .eq("wallet_id", walletId)
        .eq("label", tx.label)
        .eq("date_start", start)
        .order("created_at", { ascending: false })
        .limit(1);
      if (ferr) throw ferr;
      createdId = rows && rows[0] ? rows[0].id : null;
    }

    if (!createdId) throw new Error("Impossible de retrouver la transaction recréée.");

    // Freeze snapshot for the created tx (best-effort)
    await _ensureTxSnapshotById(createdId, wallet.currency, tx.date_start || tx.dateStart);

    // Delete old tx
    const { error: derr } = await sb.rpc("delete_transaction", { p_tx_id: editingTxId });
    if (derr) throw derr;

    closeModal();
    editingTxId = null;
    if (typeof window.tbAfterMutationRefresh === "function") await window.tbAfterMutationRefresh("tx:mark_paid");
    else await refreshFromServer();
  });
}

async function deleteTx(txId) {
  const tx = state.transactions.find((t) => String(t.id) === String(txId));
  const actionValidation = window.Core?.transactionGuards?.validateTransactionAction
    ? window.Core.transactionGuards.validateTransactionAction(tx, "delete", {
        walletAdjustmentCategory: TB_CONST?.CATS?.wallet_adjustment || "Ajustement wallet",
      })
    : { ok: true };
  if (!actionValidation.ok) {
    const msg = _txModalT("transactions.safe.locked_delete") || actionValidation.reason;
    try { if (typeof toastWarn === "function") toastWarn(msg); else alert(msg); } catch (_) {}
    return;
  }

  const ok = confirm(_txModalT("transactions.confirm.delete"));
  if (!ok) return;

  await safeCall(_txModalT("transactions.safe.delete"), async () => {
    try {
      try { if (typeof window.tbBusyStart === "function") window.tbBusyStart(_txModalT("transactions.safe.delete_busy")); } catch (_) {}
      const offlineNow = (typeof window.tbShouldUseOfflineMode === "function")
        ? await window.tbShouldUseOfflineMode("transaction:delete")
        : ((typeof window.tbIsOfflineMode === "function" && window.tbIsOfflineMode()) || (navigator && navigator.onLine === false));
      if (offlineNow && typeof window.tbOfflineQueueEnqueue === "function") {
        await window.tbOfflineQueueEnqueue("transaction.delete", {
          txId,
          rpcName: TB_CONST?.RPCS?.delete_transaction || "delete_transaction",
        }, {
          label: tx?.label || "transaction",
          amount: tx?.amount,
          currency: tx?.currency,
        });
        try {
          if (window.state && Array.isArray(state.transactions)) {
            state.transactions = state.transactions.filter((row) => String(row.id) !== String(txId));
          }
          if (typeof window.tbSaveOfflineSnapshot === "function") window.tbSaveOfflineSnapshot("tx:delete:offline");
          if (typeof closeModal === "function") closeModal();
          if (typeof renderAll === "function") renderAll();
        } catch (_) {}
        try { if (typeof toastOk === "function") toastOk("Suppression enregistrée hors ligne."); } catch (_) {}
        return;
      }
      const { error } = await sb.rpc("delete_transaction", { p_tx_id: txId });
      if (error) {
        const code = String(error.code || "");
        const msg = String(error.message || "").toLowerCase();
        const details = String(error.details || "").toLowerCase();
        const isTripLinked = code === "23503" && (
          msg.includes("trip_expenses") ||
          details.includes("trip_expenses") ||
          msg.includes("trip_expenses_transaction_fk") ||
          details.includes("trip_expenses_transaction_fk")
        );
        if (isTripLinked) {
          const friendly = _txModalT("transactions.safe.trip_delete_blocked");
          try {
            if (typeof toastWarn === "function") toastWarn(friendly);
            else alert(friendly);
          } catch (_) {}
          return;
        }
        throw error;
      }
      try { if (typeof closeModal === "function") closeModal(); } catch (_) {}
      if (typeof window.tbAfterMutationRefresh === "function") await window.tbAfterMutationRefresh("tx:delete");
      else await refreshFromServer();
      try { if (typeof toastOk === "function") toastOk("Transaction supprimée."); } catch (_) {}
    } finally {
      try { if (typeof window.tbBusyEnd === "function") window.tbBusyEnd(); } catch (_) {}
    }
  });
}

async function markTxAsPaid(txId) {
  await safeCall(_txModalT("transactions.safe.mark_paid"), async () => {
    try { if (typeof window.tbBusyStart === "function") window.tbBusyStart(_txModalT("transactions.safe.mark_paid")); } catch (_) {}
    try {
      const tx = state.transactions.find((t) => String(t.id) === String(txId));
      if (!tx) throw new Error(_txModalT("transactions.error.not_found"));
      const actionValidation = window.Core?.transactionGuards?.validateTransactionAction
        ? window.Core.transactionGuards.validateTransactionAction(tx, "mark_paid", {
            walletAdjustmentCategory: TB_CONST?.CATS?.wallet_adjustment || "Ajustement wallet",
          })
        : { ok: true };
      if (!actionValidation.ok) {
        const message = _txModalT("transactions.safe.locked_mark_paid") || actionValidation.reason;
        if (typeof toastWarn === "function") toastWarn(message); else alert(message);
        return;
      }
      if (tx.type !== "expense" && tx.type !== "income") throw new Error(_txModalT("transactions.safe.type_payable_only"));
      const txPayNow = (tx.pay_now !== undefined) ? !!tx.pay_now : !!tx.payNow;
      if (txPayNow) return;

      const walletId = tx.walletId || tx.wallet_id;
      const wallet = findWallet(walletId);
      if (!wallet) throw new Error(_txModalT("transactions.safe.wallet_not_found"));

      const dateStart = tx.dateStart || tx.date_start;
      const dateEnd = tx.dateEnd || tx.date_end || dateStart;
      const budgetDateStart = tx.budgetDateStart || tx.budget_date_start || dateStart;
      const budgetDateEnd = tx.budgetDateEnd || tx.budget_date_end || dateEnd || budgetDateStart;
      const outOfBudget = (tx.out_of_budget !== undefined) ? !!tx.out_of_budget : !!tx.outOfBudget;
      const nightCovered = (tx.night_covered !== undefined) ? !!tx.night_covered : !!tx.nightCovered;
      const offlineNow = (typeof window.tbShouldUseOfflineMode === "function")
        ? await window.tbShouldUseOfflineMode("transaction:mark_paid")
        : ((typeof window.tbIsOfflineMode === "function" && window.tbIsOfflineMode()) || (navigator && navigator.onLine === false));

      const hasLockedFx = !!(tx.fxSnapshotAt || tx.fx_snapshot_at || tx.fxRateSnapshot || tx.fx_rate_snapshot);
      const fxArgs = hasLockedFx
        ? {
            p_fx_rate_snapshot: null,
            p_fx_source_snapshot: null,
            p_fx_snapshot_at: null,
            p_fx_base_currency_snapshot: null,
            p_fx_tx_currency_snapshot: null,
          }
        : _txBuildFxSnapshotArgs(dateStart, String(tx.currency || wallet.currency || '').toUpperCase(), { skipInteractiveFx: offlineNow });

      const updateArgs = {
        p_tx_id: tx.id,
        p_wallet_id: walletId,
        p_type: tx.type,
        p_amount: Number(tx.amount),
        p_currency: tx.currency || wallet.currency,
        p_category: tx.category || "Autre",
        p_subcategory: tx.subcategory || null,
        p_label: tx.label || "",
        p_date_start: dateStart,
        p_date_end: dateEnd,
        p_budget_date_start: budgetDateStart,
        p_budget_date_end: budgetDateEnd,
        p_pay_now: true,
        p_out_of_budget: outOfBudget,
        p_night_covered: nightCovered,
        p_trip_expense_id: tx.tripExpenseId || tx.trip_expense_id || null,
        p_trip_share_link_id: tx.tripShareLinkId || tx.trip_share_link_id || null,
        ...fxArgs
      };
      const queuePaidUpdate = async () => {
        if (typeof window.tbOfflineQueueEnqueue !== "function") return false;
        const queueItem = await window.tbOfflineQueueEnqueue("transaction.update_v2", {
          rpcName: TB_CONST.RPCS.update_transaction_v2 || "update_transaction_v2",
          args: updateArgs,
        }, {
          label: tx.label || "transaction",
          amount: tx.amount,
          currency: tx.currency || wallet.currency,
          type: tx.type,
          transactionId: tx.id,
          action: "mark_paid",
        });
        _txApplyOptimisticOfflineEdit(updateArgs, queueItem?.id);
        try { if (typeof closeModal === "function") closeModal(); } catch (_) {}
        try { if (typeof renderAll === "function") renderAll(); } catch (_) {}
        try { if (typeof toastOk === "function") toastOk("Transaction marquée comme payée hors ligne."); } catch (_) {}
        return true;
      };

      if (offlineNow && await queuePaidUpdate()) return;

      try {
        const { error } = await _updateTransactionRpcCompat(updateArgs);
        if (error) throw error;
      } catch (e) {
        if (_txIsOfflineSkipError(e) && await queuePaidUpdate()) return;
        throw e;
      }

      if (typeof window.tbAfterMutationRefresh === "function") await window.tbAfterMutationRefresh("tx:mark_paid");
      else await refreshFromServer();
      try { if (typeof toastOk === "function") toastOk("Transaction marquée comme payée."); } catch (_) {}
    } finally {
      try { if (typeof window.tbBusyEnd === "function") window.tbBusyEnd(); } catch (_) {}
    }
  });
}

/* =========================
   Expose handlers globally
   (fix: onclick="deleteTx(...)" etc.)
   ========================= */
(function exposeTxHandlersToWindow() {
  try {
    window.openTxModal = openTxModal;
    window.openTxEditModal = openTxEditModal;
    window.saveModal = saveModal;
    window.closeModal = closeModal;
    window.deleteTx = deleteTx;
    window.markTxAsPaid = markTxAsPaid;
    window.openTxDuplicateModal = openTxDuplicateModal;
    const quickAdd = document.getElementById("tb-mobile-add-transaction");
    if (quickAdd?.disabled) {
      quickAdd.addEventListener("click", () => {
        if (!quickAdd.getClientRects().length) return;
        const wallet = state.wallets?.find(w => w && w.archived !== true);
        if (wallet?.id) return openTxModal("expense", wallet.id);
        const message = _txModalT("transactions.action.wallet_required");
        if (typeof toastWarn === "function") return toastWarn(message);
        return alert(message);
      });
      quickAdd.disabled = false;
    }
  } catch (_) {
    // no-op
  }
})();


/* =========================
   Cash: ATM withdraw shortcut
   - Some UI buttons call openAtmWithdrawModal(walletId)
   ========================= */
(function(){
  if (typeof window.openAtmWithdrawModal === "function") return;

  window.openAtmWithdrawModal = function(walletId){
    try{
      if (typeof window.openTxModal !== "function") throw new Error("openTxModal() missing");
      window.openTxModal("expense", walletId);

      // Best-effort prefill
      const labelEl = document.getElementById("tx-label");
      if (labelEl && !labelEl.value) labelEl.value = "Retrait ATM";

      const catEl = document.getElementById("tx-category");
      if (catEl && !catEl.value) catEl.value = "Autre";

      const payEl = document.getElementById("tx-pay-now");
      if (payEl) payEl.checked = true;

      // Amount left empty on purpose
    }catch(e){
      console.warn("[ATM] openAtmWithdrawModal failed", e);
      alert(e?.message || e);
    }
  };
})();
