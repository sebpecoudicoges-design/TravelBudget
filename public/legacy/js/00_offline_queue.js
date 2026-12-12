/* =========================
   Offline mutation queue adapter
   - Durable storage, deduplication, locks and retries live in src/data.
   - Domain replay handlers stay here while legacy modules are migrated.
   ========================= */
(function () {
  if (window.__TB_OFFLINE_QUEUE_V2_LOADED__) return;
  window.__TB_OFFLINE_QUEUE_V2_LOADED__ = true;

  const KEY_PREFIX = "travelbudget_offline_queue_v2";
  const LOCK_PREFIX = "travelbudget_offline_queue_v2_lock";
  const OWNER = `oq_owner_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  let syncing = false;

  function uid() {
    try {
      const u = (typeof sbUser !== "undefined" && sbUser) ? sbUser : (window.sbUser || null);
      return String(u?.id || u?.user?.id || "").trim();
    } catch (_) {
      try { return String(window.sbUser?.id || window.sbUser?.user?.id || "").trim(); } catch (__) { return ""; }
    }
  }

  function key() {
    return `${KEY_PREFIX}_${uid() || "anon"}`;
  }

  function lockKey() {
    return `${LOCK_PREFIX}_${uid() || "anon"}`;
  }

  const queueStore = window.Data?.createMutationQueueStore?.({
    storage: localStorage,
    queueKey: key,
    lockKey,
    owner: OWNER,
    idFactory: makeId,
    onChange: (items, detail) => {
      try { window.Data?.appStore?.set("offlineMutations", items); } catch (_) {}
      try {
        window.dispatchEvent(new CustomEvent("tb:offline_queue_changed", {
          detail: Object.assign({ count: items.filter((item) => item.status !== "done").length }, detail || {}),
        }));
      } catch (_) {}
    },
  });

  if (!queueStore) throw new Error("Mutation queue store indisponible");

  function safeRead() {
    try { return queueStore.read(); } catch (_) { return []; }
  }

  function acquireLock(reason) {
    try { return queueStore.acquireLock(reason); } catch (_) { return false; }
  }

  function releaseLock() {
    try { queueStore.releaseLock(); } catch (_) {}
  }

  function dispatchChanged(extra) {
    try {
      window.dispatchEvent(new CustomEvent("tb:offline_queue_changed", {
        detail: Object.assign({ count: safeRead().filter((x) => x.status !== "done").length }, extra || {}),
      }));
    } catch (_) {}
  }

  function message(fr, en) {
    try {
      const lang = String(window.__tbLang || localStorage.getItem("tb_lang_v1") || navigator.language || "fr").toLowerCase();
      return lang.startsWith("en") ? en : fr;
    } catch (_) {
      return fr;
    }
  }

  function toastInfo(text) {
    try {
      if (typeof window.toastOk === "function") window.toastOk(text);
      else if (typeof window.toastWarn === "function") window.toastWarn(text);
      else console.info(text);
    } catch (_) {}
  }

  function makeId(kind) {
    return `oq_${String(kind || "item").replace(/[^a-z0-9_-]/gi, "_")}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  }

  function singletonKind(kind) {
    return ["sport.sync_local", "nutrition.sync_local"].includes(String(kind || ""));
  }

  function cleanupOptimisticRows(queueId) {
    try {
      if (!window.state || !Array.isArray(state.transactions)) return 0;
      const before = state.transactions.length;
      const qid = String(queueId || "").trim();
      state.transactions = state.transactions.filter((tx) => {
        if (!tx || !(tx.localOnly || tx.offlinePending || tx.local_only || tx.offline_pending)) return true;
        if (!qid) return false;
        const rowQueueId = String(tx.offlineQueueId || tx.offline_queue_id || tx.id || "").trim();
        return rowQueueId !== qid;
      });
      const removed = before - state.transactions.length;
      if (removed) {
        try { if (typeof window.tbSaveOfflineSnapshot === "function") window.tbSaveOfflineSnapshot("offline-queue:cleanup"); } catch (_) {}
        try { if (typeof window.renderAll === "function") window.renderAll(); } catch (_) {}
      }
      return removed;
    } catch (_) {
      return 0;
    }
  }

  // The replay lock may span network I/O. This separate lock only covers
  // synchronous localStorage read/modify/write critical sections.
  function queueWrite(operation, scope = queueStore.scope(), stillAllowed) {
    const apply = () => {
      if (scope !== queueStore.scope()) {
        if (stillAllowed) return null;
        throw new Error("Le compte a change. Action hors ligne non enregistree.");
      }
      if (stillAllowed && !stillAllowed()) return null;
      return operation();
    };
    return typeof navigator.locks?.request === "function"
      ? navigator.locks.request(`tb:offline-write:${scope}`, apply)
      : apply();
  }

  const protectQueueWrite = operation => (...args) => queueWrite(() => operation(...args));

  function enqueue(kind, payload, meta) {
    const normalizedKind = String(kind || "unknown");
    const result = queueStore.enqueue(normalizedKind, payload || {}, meta || {}, { singleton: singletonKind(normalizedKind) });
    toastInfo(result.deduplicated
      ? message("Action deja en attente. J'ai garde une seule synchro.", "Action already pending. Kept one sync only.")
      : message("Action enregistree hors ligne. Synchro au retour reseau.", "Saved offline. It will sync when the connection returns."));
    return result.item;
  }

  function remove(id) {
    if (queueStore.remove(id)) cleanupOptimisticRows(id);
  }

  function count() {
    return safeRead().filter((item) => item.status !== "done").length;
  }

  function pending() {
    return safeRead().filter((item) => item.status !== "done");
  }

  function errorText(error) {
    const raw = String(error?.message || error || "").toLowerCase();
    try {
      return raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    } catch (_) {
      return raw;
    }
  }

  // Text hints are only used by explicit cleanup commands, never to discard a replay.
  function hasLegacyTripConflict(kind, error) {
    const k = String(kind || "");
    const msg = errorText(error);
    if (!msg) return false;
    const looksLikeOldTripFailure = (
      msg.includes("transactions_trip_expense_unique") ||
      msg.includes("duplicate key value") ||
      msg.includes("trip_expenses_transaction_fk") ||
      msg.includes("violates foreign key constraint") ||
      msg.includes("le lien avec la transaction") ||
      msg.includes("ajoute au moins un participant") ||
      msg.includes("shares are empty") ||
      msg.includes("cette depense trip est deja liee") ||
      msg.includes("cette depense est deja liee") ||
      msg.includes("liee") ||
      msg.includes("already linked") ||
      msg.includes("deja lie") ||
      msg.includes("liÃ")
    );
    return looksLikeOldTripFailure && (k.startsWith("trip.expense") || k.startsWith("transaction."));
  }

  function isTripConflictItem(item) {
    if (!item) return false;
    const k = String(item.kind || "");
    const err = item.error || item.lastError || item.meta?.error;
    const payload = item.payload || {};
    const args = payload.args || payload.coreArgs || {};
    if (hasLegacyTripConflict(k, err)) return true;
    if (k.startsWith("trip.expense")) {
      if (Number(item.attempts || 0) > 0 || err) return true;
      if (!Array.isArray(payload.members) || !payload.members.length) return true;
      return false;
    }
    if (k === "transaction.update_v2") {
      if (args.p_trip_expense_id || args.tripExpenseId || args.trip_expense_id) return true;
      if (Number(item.attempts || 0) > 0 && err && errorText(err).includes("trip")) return true;
    }
    return false;
  }

  function cleanupItemSideEffects(item) {
    try {
      if (String(item?.kind || "").startsWith("trip.expense") && typeof window.tbTripCleanupOfflineOptimistic === "function") {
        window.tbTripCleanupOfflineOptimistic(item.id);
      }
      if (String(item?.kind || "").startsWith("transaction.")) cleanupOptimisticRows(item.id);
    } catch (_) {}
  }

  function awaitAtomicTripReceipt(item) {
    return item?.kind === "trip.expense.create_atomic_v1" || item?.kind === "trip.expense.create_payer_v2";
  }

  function discardFailed(filterKind) {
    const kind = String(filterKind || "").trim();
    const before = queueStore.read();
    const removed = [];
    const next = before.filter((item) => {
      if (awaitAtomicTripReceipt(item)) return true;
      const failed = item && item.error;
      const conflict = item && hasLegacyTripConflict(item.kind, item.error || item.lastError || item.meta?.error);
      const match = !kind || String(item.kind || "") === kind || String(item.kind || "").startsWith(kind);
      if ((failed || conflict) && match) {
        removed.push(item);
        return false;
      }
      return true;
    });
    if (removed.length) queueStore.write(next, {}, before);
    removed.forEach(cleanupItemSideEffects);
    return removed;
  }

  function discardKind(filterKind, stillEmpty) {
    if (stillEmpty && !stillEmpty()) return [];
    const kind = String(filterKind || "").trim();
    if (!kind) return [];
    const before = queueStore.read();
    const removed = [];
    const next = before.filter((item) => {
      if (awaitAtomicTripReceipt(item)) return true;
      const match = item && (String(item.kind || "") === kind || String(item.kind || "").startsWith(kind));
      if (match) {
        removed.push(item);
        return false;
      }
      return true;
    });
    if (removed.length) queueStore.write(next, {}, before);
    removed.forEach(cleanupItemSideEffects);
    return removed;
  }

  function discardTripConflicts(options) {
    const opts = options || {};
    const before = queueStore.read();
    const removed = [];
    const next = before.filter((item) => {
      if (awaitAtomicTripReceipt(item)) return true;
      if (isTripConflictItem(item)) {
        removed.push(item);
        return false;
      }
      return true;
    });
    if (removed.length) {
      queueStore.write(next, {}, before);
      removed.forEach(cleanupItemSideEffects);
      if (!opts.silent) {
        toastInfo(message(`${removed.length} ancienne(s) action(s) Trip retiree(s).`, `${removed.length} old Trip action(s) removed.`));
      }
    }
    return removed;
  }

  async function runItem(item, mayReplay) {
    if (!item || item.status === "done") return true;
    if (item.kind === "transaction.apply_v2") {
      const rpcName = item.payload?.rpcName || window.TB_CONST?.RPCS?.apply_transaction_v2 || "apply_transaction_v2";
      let args = item.payload?.args || {};
      if (item.payload?.coreArgs && typeof window._txBuildApplyV2Args === "function") {
        args = window._txBuildApplyV2Args(item.payload.coreArgs, { skipInteractiveFx: false });
      }
      await window.Data.supabaseRepository.rpc(rpcName, args);
      return true;
    }
    if (item.kind === "transaction.update_v2") {
      const args = item.payload?.args || {};
      if (typeof window._txUpdateTransactionRpcCompat === "function") {
        const res = await window._txUpdateTransactionRpcCompat(args);
        if (res?.error) throw res.error;
        return true;
      }
      const rpcName = item.payload?.rpcName || window.TB_CONST?.RPCS?.update_transaction_v2 || "update_transaction_v2";
      await window.Data.supabaseRepository.rpc(rpcName, args);
      return true;
    }
    if (item.kind === "transaction.delete") {
      const txId = item.payload?.txId || item.payload?.p_tx_id;
      if (!txId) throw new Error("Transaction a supprimer introuvable");
      const rpcName = item.payload?.rpcName || window.TB_CONST?.RPCS?.delete_transaction || "delete_transaction";
      await window.Data.supabaseRepository.rpc(rpcName, { p_tx_id: txId });
      return true;
    }
    if (item.kind === "sport.sync_local") {
      if (typeof window.tbSportSyncLocalWorkouts !== "function" && typeof window.tbLoadLegacyDomain === "function") {
        await window.tbLoadLegacyDomain("sport");
      }
      if (!mayReplay()) throw new Error("Synchronisation interrompue : compte ou verrou modifie.");
      if (typeof window.tbSportSyncLocalWorkouts !== "function") {
        throw new Error("Sport indisponible pour synchroniser les donnees hors ligne.");
      }
      await window.tbSportSyncLocalWorkouts();
      return true;
    }
    if (item.kind === "nutrition.sync_local") {
      if (typeof window.tbNutritionSyncLocal !== "function" && typeof window.tbLoadLegacyDomain === "function") {
        await window.tbLoadLegacyDomain("nutrition");
      }
      if (!mayReplay()) throw new Error("Synchronisation interrompue : compte ou verrou modifie.");
      if (typeof window.tbNutritionSyncLocal !== "function") {
        throw new Error("Nutrition indisponible pour synchroniser les donnees hors ligne.");
      }
      await window.tbNutritionSyncLocal("offline-queue");
      return true;
    }
    if (awaitAtomicTripReceipt(item)) {
      const payerV2 = item.kind === "trip.expense.create_payer_v2";
      const args = item.payload?.atomicArgs;
      if (!args?.p_request_id || !args.p_trip_id || !args.p_wallet_id || !args.p_payload) {
        throw new Error("Demande Trip atomique incomplète. Brouillon conservé.");
      }
      if (!mayReplay()) throw new Error("Synchronisation interrompue : action, compte ou verrou modifie.");
      // The body is frozen in durable storage at entry time. Never fall back to a legacy write.
      const receipt = await window.Data.supabaseRepository.rpc(payerV2 ? "trip_create_payer_decision_expense_v2" : "trip_create_third_party_budget_expense_v1", args);
      const row = Array.isArray(receipt) ? receipt[0] : receipt;
      if (payerV2 && row?.expense_id && row.payer_approval_id && row.payer_status === "declined") return true;
      if (payerV2 && !["pending", "confirmed"].includes(row?.payer_status)) {
        throw new Error("Statut payeur non confirmé. Brouillon conservé.");
      }
      if (!row?.expense_id || !row.budget_transaction_id
          || (args.p_payload.expected_payer_account_id && !row.payer_approval_id)) {
        throw new Error("Reçu Trip incomplet. Brouillon conservé.");
      }
      return true;
    }
    if (item.kind === "trip.expense.create" || item.kind === "trip.expense.update") {
      if (typeof window.tbTripReplayOfflineExpenseMutation !== "function" && typeof window.tbLoadLegacyDomain === "function") {
        await window.tbLoadLegacyDomain("trip");
      }
      if (!mayReplay()) throw new Error("Synchronisation interrompue : action, compte ou verrou modifie.");
      if (typeof window.tbTripReplayOfflineExpenseMutation !== "function") {
        throw new Error("Trip indisponible pour rejouer l'action offline");
      }
      await window.tbTripReplayOfflineExpenseMutation(Object.assign({}, item.payload || {}, {
        mode: item.kind === "trip.expense.update" ? "update" : "create",
        ...(item.kind === "trip.expense.create" ? { previouslyAttempted: item.attempts > 1 } : {}),
      }), mayReplay);
      return true;
    }
    throw new Error(`Type de queue inconnu: ${item.kind}`);
  }

  async function sync(reason) {
    if (syncing) return { ok: false, skipped: "already-syncing" };
    if (typeof navigator.locks?.request !== "function") return syncWithLease(reason);
    const scope = queueStore.scope();
    return navigator.locks.request(`tb:offline-sync:${scope}`, { mode: "exclusive", ifAvailable: true }, (lock) => {
      if (!lock) return { ok: false, skipped: "locked" };
      if (queueStore.scope() !== scope) return { ok: false, skipped: "account-change" };
      return syncWithLease(reason);
    });
  }

  async function syncWithLease(reason) {
    const syncReason = String(reason || "");
    const explicit = ["manual", "diagnostic"].includes(syncReason);
    if (!explicit && (window.__TB_BOOTING || window.__TB_AUTH_TRANSITION_ACTIVE__)) {
      return { ok: false, skipped: "auth-transition" };
    }
    if (syncing) return { ok: false, skipped: "already-syncing" };
    if (!acquireLock(reason)) return { ok: false, skipped: "locked" };
    syncing = true;
    const syncScope = queueStore.scope();
    let leaseLost = false;
    const renewLease = () => {
      if (leaseLost) return false;
      try { leaseLost = !queueStore.renewLock(); } catch (_) { leaseLost = true; }
      return !leaseLost;
    };
    const leaseTimer = setInterval(renewLease, 10_000);
    let synced = 0;
    let failed = 0;
    try {
      try {
        if (typeof window.tbShouldUseOfflineMode === "function" && await window.tbShouldUseOfflineMode(`offline-queue:${reason || "sync"}`)) {
          return { ok: false, skipped: "offline" };
        }
      } catch (_) {
        return { ok: false, skipped: "offline-check" };
      }

      if (queueStore.scope() !== syncScope) return { ok: false, skipped: "account-change" };
      const force = ["manual", "diagnostic"].includes(String(reason || ""));
      const todo = queueStore.runnable(force);
      if (!todo.length) return { ok: true, synced: 0 };

      const syncedKinds = [];
      let firstPushUid;
      const isCurrentAttempt = (attempt) => queueStore.scope() === syncScope && renewLease()
        && queueStore.read().some(item => item.id === attempt.id
          && item.revision === attempt.revision && item.attemptToken === attempt.attemptToken);
      const result = await window.Data.flushMutationQueue({
        store: {
          ...queueStore,
          beginAttempt: (...args) => queueWrite(() => queueStore.beginAttempt(...args), syncScope, renewLease),
          markFailure: (...args) => queueWrite(() => queueStore.markFailure(...args), syncScope, () => true),
          remove: (...args) => queueWrite(() => queueStore.remove(...args), syncScope, () => true),
        },
        run: item => {
          const current = () => isCurrentAttempt(item);
          if (!current()) throw new Error("Synchronisation interrompue : action, compte ou verrou modifie.");
          return runItem(item, current);
        },
        force,
        canContinue: renewLease,
        onSuccess: (item) => {
          if (queueStore.scope() !== syncScope) return;
          syncedKinds.push(String(item?.kind || ""));
          if (item.kind === "transaction.apply_v2" && item.meta?.firstPushUid && item.meta.firstPushUid === window.sbUser?.id) {
            firstPushUid = item.meta.firstPushUid;
          }
          if (String(item?.kind || "").startsWith("transaction.")) cleanupOptimisticRows(item.id);
          if (String(item?.kind || "").startsWith("trip.expense")) {
            try { window.tbTripCleanupOfflineOptimistic?.(item.id); } catch (_) {}
          }
        },
      });
      synced = result.synced;
      failed = result.failed;
      if (queueStore.scope() !== syncScope) {
        return { ok: false, skipped: "account-change", synced, failed };
      }
      if (failed) console.warn(`[OfflineQueue] ${failed} action(s) deferred; later actions continued.`);
      if (synced) {
        toastInfo(message(`${synced} action(s) hors ligne synchronisee(s).`, `${synced} offline action(s) synced.`));
        try {
          const needsGlobalRefresh = syncedKinds.some(kind => !["nutrition.sync_local", "sport.sync_local"].includes(kind));
          if (needsGlobalRefresh && typeof window.refreshFromServer === "function") {
            await window.refreshFromServer({ force: true });
          } else {
            if (syncedKinds.includes("nutrition.sync_local") && typeof window.tbNutritionRefreshAfterSync === "function") {
              await window.tbNutritionRefreshAfterSync();
            }
            if (syncedKinds.includes("sport.sync_local")) {
              if (typeof window.tbReloadSportHistory === "function") await window.tbReloadSportHistory();
              if ((window.activeView || "") === "sport" && typeof window.renderSport === "function") window.renderSport("offline-queue-sync");
            }
          }
        } catch (_) {}
      }
      if (firstPushUid && window.sbUser?.id === firstPushUid && queueStore.scope() === syncScope) {
        void import(new URL("guided-setup/notification-opt-in.js", document.baseURI).href)
          .then(m => m.offerFirstPushPermission(firstPushUid)).catch(() => {});
      }
      return { ok: failed === 0 && !leaseLost, synced, failed, ...(leaseLost ? { skipped: "lock-lost" } : {}) };
    } finally {
      clearInterval(leaseTimer);
      syncing = false;
      releaseLock();
      dispatchChanged(queueStore.scope() === syncScope ? { synced, failed } : undefined);
    }
  }

  window.tbOfflineQueueEnqueue = protectQueueWrite(enqueue);
  window.tbOfflineQueueSync = sync;
  window.tbOfflineQueueCount = count;
  window.tbOfflineQueuePending = pending;
  window.tbOfflineQueueRemove = protectQueueWrite(remove);
  window.tbOfflineQueueDiscardFailed = protectQueueWrite(discardFailed);
  window.tbOfflineQueueDiscardKind = protectQueueWrite(discardKind);
  window.tbOfflineQueueDiscardTripConflicts = protectQueueWrite(discardTripConflicts);
  window.tbOfflineQueueCleanupOptimistic = cleanupOptimisticRows;

  window.addEventListener("storage", (event) => {
    if (event.storageArea !== localStorage || event.key !== queueStore.scope()) return;
    const items = safeRead();
    try { window.Data?.appStore?.set("offlineMutations", items); } catch (_) {}
    dispatchChanged({ source: "another-tab" });
  });

  window.addEventListener("online", () => {
    setTimeout(() => { sync("online").catch((e) => console.warn("[OfflineQueue] sync failed", e?.message || e)); }, 1200);
  });
  window.addEventListener("tb:offline_state_changed", (ev) => {
    if (ev?.detail && ev.detail.offline === false) {
      setTimeout(() => { sync("state-online").catch((e) => console.warn("[OfflineQueue] sync failed", e?.message || e)); }, 800);
    }
  });
})();
