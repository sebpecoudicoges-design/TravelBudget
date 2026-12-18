(function () {
  async function _getMyTripRole(tripId) {
    try {
      const uid = await _ensureSession();
      if (!uid) return null;
      const { data, error } = await sb
        .from(TB_CONST.TABLES.trip_participants)
        .select("role")
        .eq("trip_id", tripId)
        .eq("auth_user_id", uid)
        .maybeSingle();
      if (error) return null;
      return data?.role || null;
    } catch (e) {
      return null;
    }
  }

  function _newTripInviteToken() {
    const rng = globalThis.crypto;
    if (typeof rng?.randomUUID === "function") return rng.randomUUID();
    if (typeof rng?.getRandomValues !== "function") throw new Error("Invitation sécurisée indisponible.");
    return Array.from(rng.getRandomValues(new Uint8Array(24)), n => n.toString(16).padStart(2, "0")).join("");
  }

  function _isTripEmail(value) {
    const email = String(value || "").trim();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  function _tripInviteUrl(token) {
    // Invitation recipients may not be on the sender’s device or origin.
    return TB_PUBLIC_WEB_ORIGIN + "/#trip&invite=" + encodeURIComponent(token);
  }

  async function _createInviteForExistingMember(memberId, email) {
    const tripId = tripState.activeTripId;
    if (!tripId) throw new Error("Trip introuvable.");
    const cleanEmail = String(email || "").trim();
    if (!_isTripEmail(cleanEmail)) throw new Error("Email invalide.");

    const member = (tripState.members || []).find((m) => String(m.id) === String(memberId));
    if (!member) throw new Error("Participant introuvable.");

    const createdBy = await _ensureSession();
    const token = _newTripInviteToken();
    const expiresAt = new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString();

    const updatePayload = { email: cleanEmail };
    const { data: updatedMember, error: updateErr } = await sb
      .from(TB_CONST.TABLES.trip_members)
      .update(updatePayload)
      .eq("trip_id", tripId)
      .eq("id", memberId)
      .is("auth_user_id", null)
      .select("id")
      .single();
    if (updateErr) throw updateErr;
    if (!updatedMember?.id) throw new Error("Le destinataire n’a pas pu être associé.");

    const { error: inviteErr } = await sb.from(TB_CONST.TABLES.trip_invites).insert({
      token,
      trip_id: tripId,
      role: "member",
      created_by: createdBy,
      expires_at: expiresAt,
      member_id: updatedMember.id,
    });
    if (inviteErr) throw inviteErr;

    const url = _tripInviteUrl(token);
    tripState.lastInviteUrl = url;
    return {
      url,
      email: cleanEmail,
      name: member.name || "Participant",
      expiresAt,
    };
  }

  async function _sendInviteForExistingMember(memberId) {
    const member = (tripState.members || []).find((m) => String(m.id) === String(memberId));
    if (!member || member.isMe || member.authUserId || member.joined) return null;
    const currentEmail = String(member.email || "").trim();
    const nextEmail = prompt(`Email pour ${member.name || "ce participant"} :`, currentEmail);
    if (nextEmail === null) return null;
    const email = String(nextEmail || "").trim();
    if (!_isTripEmail(email)) throw new Error("Email invalide.");

    const invite = await _createInviteForExistingMember(memberId, email);
    const tripName = (tripState.trips || []).find((t) => String(t.id) === String(tripState.activeTripId))?.name || "TravelBudget";
    const subject = `Invitation Trip - ${tripName}`;
    const body = [
      `Bonjour ${invite.name || ""}`.trim() + ",",
      "",
      "Voici ton lien d'invitation pour rejoindre le partage Trip :",
      invite.url,
      "",
      "Le lien expire dans 14 jours.",
    ].join("\n");

    await _copyToClipboard(invite.url);
    try {
      window.location.href = `mailto:${encodeURIComponent(invite.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    } catch (_) {}
    return invite;
  }

  async function _acceptInviteFromURL() {
    const hash = window.location.hash || "";
    const m = hash.match(/(?:\?|&|#)invite=([^&]+)/);
    if (!m) return false;
    const token = decodeURIComponent(m[1] || "");
    if (!token) return false;

    try {
      const pending = (await _loadPendingTripInvites()).find(row=>row.token===token);
      const joined = await _rpcAcceptInvite(token);
      const tripId = joined?.trip_id || pending?.tripId || null;
      if (tripId) {
        _setActiveTripId(tripId);
        pendingOwnNamePrompt = {tripId, uid:sbUser?.id};
      }

      const cleaned = hash.replace(/([#&?])invite=[^&]+&?/g, "$1").replace(/[#&?]$/, "");
      history.replaceState(history.state,"",cleaned || "#trip");
      toastOk("[Trip] Invitation acceptée.");
      try { tripState._tripsLoaded = false; } catch (_) {}
      return true;
    } catch (e) {
      toastWarn("[Trip] Invitation invalide/expirée.");
      return false;
    }
  }

async function _rpcAcceptInvite(token) {
  const rpcName = TB_CONST?.RPCS?.accept_trip_invite || "accept_trip_invite";
  const legacy = TB_CONST?.RPCS?.trip_accept_invite || "trip_accept_invite";
  const { data,error } = await sb.rpc(rpcName, { p_token: token });
  if (error) {
    // fallback
    const res2 = await sb.rpc(legacy, { p_token: token });
    if (res2.error) throw res2.error;
    return null;
  }
  return Array.isArray(data) ? data[0] : data;
}

  async function _requestPayerApprovalIfNeeded(expenseId, paidByMemberId) {
    try {
      if (!expenseId) return null;
      if (await _tripShouldUseOfflineMode("trip:payerApproval")) return null;
      const rpcName = TB_CONST?.RPCS?.trip_request_payer_approval || "trip_request_payer_approval";
      const { data, error } = await sb.rpc(rpcName, { p_expense_id: expenseId });
      if (error) throw error;
      if (data) {
        try { await _sendTripPayerApprovalPush(data); } catch (_) {}
        try { if (typeof window.tbRefreshInboxBadge === "function") window.tbRefreshInboxBadge(); } catch (_) {}
        toastOk("[Trip] Demande d'ajout Budget envoyée aux participants concernés.");
      }
      return data || null;
    } catch (e) {
      console.warn("[Trip] payer approval request failed:", e);
      return null;
    }
  }

  async function _sendTripPayerApprovalPush(inboxId) {
    if (!inboxId || typeof window.tbSendMobilePushNotification !== "function") return null;
    const { data: item, error } = await sb
      .from(TB_CONST.TABLES.inbox_items)
      .select("id,user_id,source,raw_text,media,target_type,target_id")
      .eq("id", inboxId)
      .maybeSingle();
    if (error || !item?.user_id) return null;
    const media = item.media || {};
    const tripName = media.trip_name || "Trip";
    const label = media.expense_label || "Dépense";
    const amount = media.member_share_amount || media.amount || "";
    const currency = media.currency || "";
    return window.tbSendMobilePushNotification({
      user_id: item.user_id,
      title: "Validation Budget Trip",
      body: `${tripName} · ${label}${amount ? ` · ${amount} ${currency}` : ""}`,
      source: "trip_payer_approval",
      view: "inbox",
      notification_key: `trip-payer-approval:${item.id}`,
      data: {
        kind: "trip_payer_approval",
        id: item.id,
        inbox_id: item.id,
        trip_id: media.trip_id || "",
        expense_id: media.expense_id || item.target_id || "",
        view: "inbox",
      },
    });
  }

  async function _loadPendingTripInvites() {
    try {
      if (await _tripShouldUseOfflineMode("trip:pendingInvites")) return [];
      await _ensureSession();
      const rpcName = TB_CONST?.RPCS?.trip_pending_invites_for_current_user || "trip_pending_invites_for_current_user";
      const { data, error } = await sb.rpc(rpcName);
      if (error) {
        if (!window.__tbTripPendingInviteRpcWarned) {
          window.__tbTripPendingInviteRpcWarned = true;
          console.warn("[Trip] pending invites RPC unavailable:", error);
        }
        return [];
      }
      return (data || []).map((row) => ({
        token: row.token,
        tripId: row.trip_id || row.tripId,
        tripName: row.trip_name || row.tripName || "Trip",
        memberId: row.member_id || row.memberId,
        memberName: row.member_name || row.memberName || "Participant",
        role: row.role || "member",
        inviterEmail: row.inviter_email || row.inviterEmail || "",
        inviterName: row.inviter_name || row.inviterName || row.inviter_email || "",
        expiresAt: row.expires_at || row.expiresAt || null,
        createdAt: row.created_at || row.createdAt || null,
      })).filter((row) => row.token && row.tripId);
    } catch (e) {
      console.warn("[Trip] pending invites load failed:", e);
      return [];
    }
  }

  function _pendingTripInvitesHTML(invites) {
    return window.UI?.tripView?.renderPendingTripInvites({
      invites,
      language: typeof window.tbGetLang === "function" ? window.tbGetLang() : "fr",
      escapeHTML,
    }) || "";
  }

  function _syncTripInviteNotification(invites) {
    try {
      const rows = Array.isArray(invites) ? invites.filter((row) => row?.token && row?.tripId) : [];
      try {
        if (typeof window.tbSetNotificationBucket === "function") {
          window.tbSetNotificationBucket("trip_invites", rows.map((invite) => ({
            source: "trip_invites", actor: sbUser?.id, notificationKey: `trip-invited:${sbUser?.id}:${invite.tripId}:${invite.memberId}`,
            title: (typeof window.tbGetLang === "function" && window.tbGetLang() === "en") ? "Trip invitation" : "Invitation Trip",
            body: `${invite.tripName || "Trip"} · ${invite.inviterName || invite.inviterEmail || "TravelBudget"}`,
            view: "trip",
          })));
        }
      } catch (_) {}
      const tab = document.getElementById("tab-trip");
      if (tab) {
        tab.classList.toggle("tb-has-trip-invite", rows.length > 0);
        tab.setAttribute("data-trip-invite-count", rows.length ? String(rows.length) : "");
        tab.title = rows.length ? `${rows.length} invitation Trip en attente` : "";
      }

    } catch (e) {
      console.warn("[Trip] invite notification sync failed:", e);
    }
  }

  async function _refreshTripJoinedNotices() {
    const uid = sbUser?.id;
    if (!uid || typeof window.tbSetNotificationBucket !== "function") return;
    try {
      const { data, error } = await sb.rpc("trip_joined_notices_v1");
      if (error || sbUser?.id !== uid) return;
      const rows = Array.isArray(data) ? data : [];
      window.tbSetNotificationBucket("trip_joined", rows.map(row => ({
        source: "trip_joined", actor: uid, notificationKey: `trip-joined:${uid}:${row.member_id}:${row.joined_at}`,
        title: _tripT("trip.notice.joined"),
        body: `${row.member_name} · ${row.trip_name}`,
        view: "trip",
      })));
      const joined = new Set(rows.filter(row => row.trip_id === tripState.activeTripId).map(row=>row.member_id));
      for (const member of tripState.members || []) {
        if (!joined.has(member.id)) continue;
        member.joined = true;
      }
      for (const item of _root()?.querySelectorAll("[data-trip-member-id]") || []) {
        if (!joined.has(item.dataset.tripMemberId)) continue;
        const status = item.querySelector(".tb-trip-member-status");
        if (status) {
          status.dataset.memberStatus = "joined";
          status.textContent = _tripT("trip.member.joined");
        } else {
          item.dataset.memberStatus = "joined";
          const label = item.querySelector(".tb-trip-member-status-label");
          if (label) label.textContent = ` · ${_tripT("trip.member.joined")}`;
        }
        item.querySelector("[data-resend-invite]")?.remove();
      }
    } catch (_) {}
  }

  async function _refreshTripInviteNotification() {
    const uid = sbUser?.id;
    const invites = await _loadPendingTripInvites();
    if (uid && sbUser?.id !== uid) return [];
    tripState.pendingInvites = invites;
    _syncTripInviteNotification(invites);
    void _refreshTripJoinedNotices();
    void window.tbRefreshTripPilotNotices?.();
    return invites;
  }

  window.tbRefreshTripInviteNotifications = _refreshTripInviteNotification;
  const _refreshVisibleTripNotices = () => {
    if (document.visibilityState === "visible" && sbUser?.id && navigator.onLine) void _refreshTripInviteNotification();
  };
  window.addEventListener("focus", _refreshVisibleTripNotices);
  window.setInterval(_refreshVisibleTripNotices, 45000);

async function _rpcBindMe(tripId) {
  if (!tripId || typeof tripId !== "string") return;
  // basic UUID sanity check to avoid 400 on RPC
  if (!/^[0-9a-fA-F-]{36}$/.test(tripId)) return;

  const rpcName = TB_CONST?.RPCS?.bind_trip_member_to_auth || "bind_trip_member_to_auth";
  const legacy = TB_CONST?.RPCS?.trip_bind_member_to_auth || "trip_bind_member_to_auth";
  try {
    let { error } = await sb.rpc(rpcName, { p_trip_id: tripId });
    if (error) {
      const res2 = await sb.rpc(legacy, { p_trip_id: tripId });
      if (res2.error) throw res2.error;
    }
    return true;
  } catch (e) {
    // Non-blocking: trip can still load, but "me" won't be binded.
    console.warn("[Trip] bind member RPC failed:", e);
    return false;
  }
}

  function escapeHTML(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function _tripT(key, vars) {
    try {
      return window.tbT ? window.tbT(key, vars) : key;
    } catch (_) {
      return key;
    }
  }

  
function _tripFlashMessage(msg, kind) {
  try {
    const previous = document.getElementById("trip-flash-message");
    if (previous) previous.remove();
    const node = document.createElement("div");
    node.id = "trip-flash-message";
    node.setAttribute("role", kind === "warn" ? "alert" : "status");
    node.setAttribute("aria-live", kind === "warn" ? "assertive" : "polite");
    node.textContent = String(msg || "");
    Object.assign(node.style, {
      position: "fixed",
      zIndex: "10050",
      left: "max(12px, env(safe-area-inset-left))",
      right: "max(12px, env(safe-area-inset-right))",
      bottom: "max(16px, calc(env(safe-area-inset-bottom) + 12px))",
      maxWidth: "680px",
      margin: "0 auto",
      padding: "12px 14px",
      borderRadius: "8px",
      border: kind === "warn" ? "1px solid #f59e0b" : "1px solid #22c55e",
      background: kind === "warn" ? "#fff7ed" : "#f0fdf4",
      color: kind === "warn" ? "#7c2d12" : "#14532d",
      boxShadow: "0 10px 28px rgba(15, 23, 42, 0.22)",
      fontSize: "14px",
      lineHeight: "1.4",
      overflowWrap: "anywhere",
    });
    document.body.appendChild(node);
    window.setTimeout(() => node.remove(), kind === "warn" ? 7000 : 3500);
    return true;
  } catch (_) {
    return false;
  }
}

function toastWarn(msg) {
  console.warn("[Trip]", msg);
  if (!_tripFlashMessage(msg, "warn")) alert("[Trip] " + msg);
}

function toastInfo(msg) {
  // Fallback info toast; reuse toastWarn styling if no dedicated info toast exists.
  try {
    if (typeof window.toastInfo === "function" && window.toastInfo !== toastInfo) {
      return window.toastInfo(msg);
    }
  } catch (e) {}
  if (typeof toastOk === "function") return toastOk(msg);
  return toastWarn(msg);
}

async function _copyToClipboard(text) {
  try {
    if (navigator && navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(String(text ?? ""));
      return true;
    }
  } catch (e) {}
  try {
    window.prompt("Copie ce texte :", String(text ?? ""));
    return true;
  } catch (e) {
    return false;
  }
}

  function toastOk(msg) {
    console.log("[Trip]", msg);
    _tripFlashMessage(msg, "ok");
  }

  function _tripOfflineFallback() {
    try {
      return (typeof window.tbIsOfflineMode === "function" && window.tbIsOfflineMode()) || (navigator && navigator.onLine === false);
    } catch (_) {
      return false;
    }
  }

  async function _tripShouldUseOfflineMode(reason) {
    try {
      if (typeof window.tbShouldUseOfflineMode === "function") {
        return await window.tbShouldUseOfflineMode(reason || "trip");
      }
    } catch (_) {
      return true;
    }
    return _tripOfflineFallback();
  }

  const tripStore = window.Data?.createTripStore?.();
  if (!tripStore?.state) throw new Error("Trip store indisponible");
  let tripState = tripStore.state;
  let _tripExpenseEditorModal = null;
  window.__tripState = tripState;
  window.__tripStore = tripStore;

  function _setActiveTripId(id) {
    if (typeof tripStore.setActiveTripId === "function") return tripStore.setActiveTripId(id, localStorage);
    tripState.activeTripId = id || null;
    return tripState.activeTripId;
  }

  function _resolveActiveTripId() {
    if (typeof tripStore.resolveActiveTripId === "function") return tripStore.resolveActiveTripId(localStorage);
    const stored = localStorage.getItem("travelbudget_trip_active_id_v1");
    tripState.activeTripId = stored && (tripState.trips || []).some(t => t.id === stored) ? stored : tripState.trips[0]?.id || null;
    return tripState.activeTripId;
  }

  function _clearActiveTripId() {
    if (typeof tripStore.clearActiveTripId === "function") return tripStore.clearActiveTripId(localStorage);
    tripState.activeTripId = null;
    try { localStorage.removeItem("travelbudget_trip_active_id_v1"); } catch (_) {}
  }

  function _setTripStoredTab(tab) {
    if (typeof tripStore.setTab === "function") return tripStore.setTab(tab, localStorage);
    const t = tab === "history" ? "history" : "recap";
    try { localStorage.setItem("travelbudget_trip_tab_v1", t); } catch (_) {}
    return t;
  }

  function _readTripStoredTab() {
    if (typeof tripStore.readTab === "function") return tripStore.readTab(localStorage);
    try { return localStorage.getItem("travelbudget_trip_tab_v1") || "recap"; } catch (_) { return "recap"; }
  }

  function _tripRepository() {
    const repository = window.Data?.tripRepository;
    if (!repository) throw new Error("Trip repository indisponible");
    return repository;
  }

  function _tripRepositoryTables() {
    return {
      groups: TB_CONST.TABLES.trip_groups,
      participants: TB_CONST.TABLES.trip_participants,
      members: TB_CONST.TABLES.trip_members,
      expenses: TB_CONST.TABLES.trip_expenses,
      shares: TB_CONST.TABLES.trip_expense_shares,
      settlementEvents: TB_CONST.TABLES.trip_settlement_events,
      settlements: TB_CONST.TABLES.trip_settlements,
      budgetLinks: TB_CONST.TABLES.trip_expense_budget_links,
      transactions: TB_CONST.TABLES.transactions,
    };
  }

  async function _applyTripExpense(tripId, payload) {
    await _ensureSession();
    const rpcName = TB_CONST?.RPCS?.trip_apply_expense_v2
      || TB_CONST?.RPCS?.trip_apply_expense_v1
      || "trip_apply_expense_v1";
    return _tripRepository().applyExpense({ rpcName, tripId, payload });
  }

  function _syncTripStateToAppState(reason) {
    try {
      if (!window.state) return;
      const { tripNetBalances, ...snapshot } = tripStore.appSnapshot();
      Object.assign(state, snapshot);
      if (reason === "trip:list" || reason === "trip:net_balances") state.tripNetBalances = tripNetBalances;
      if (typeof window.tbSaveOfflineSnapshot === "function") window.tbSaveOfflineSnapshot(reason || "trip");
    } catch (_) {}
  }

  // Reset Trip state on auth account switch (prevents cross-account UI bleed)
  try {
    window.addEventListener("tb:auth_scope_changed", () => {
      _clearActiveTripId();
      tripStore.reset();
      _syncTripInviteNotification([]);
    });
  } catch (_) {}

  function _el(id) { return document.getElementById(id); }
  function _root() { return document.getElementById("trip-root"); }
  function _activeWallets() {
    return (state.wallets || []).filter(w => w?.archived !== true);
  }

  function _fmtMoney(v, cur) {
    const n = Number(v) || 0;
    return `${Math.round(n * 100) / 100} ${cur || ""}`.trim();
  }

  function _safeFx(amount, from, to) {
    if (typeof window.safeFxConvert === "function") return window.safeFxConvert(amount, from, to, 0);
    if (typeof window.fxConvert === "function") {
      const v = window.fxConvert(amount, from, to);
      return (v === null || !Number.isFinite(v)) ? 0 : v;
    }
    // last-resort fallback: EUR<->BASE using period eurBaseRate when possible
    const base = String(state?.period?.baseCurrency || "").toUpperCase();
    const eurBaseRate = Number(state?.period?.eurBaseRate) || 0;
    const a = Number(amount) || 0;
    const f = String(from || "").toUpperCase();
    const t = String(to || "").toUpperCase();
    if (f === t) return a;
    if (eurBaseRate > 0 && ((f === "EUR" && t === base) || (f === base && t === "EUR"))) {
      return (f === "EUR") ? (a * eurBaseRate) : (a / eurBaseRate);
    }
    return 0;
  }

  function _round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  
  function _tripPivotCurrency() {
    return String(state?.user?.baseCurrency || state?.period?.baseCurrency || "EUR").toUpperCase();
  }

  function _tripConvertToPivot(amount, fromCur) {
    const pivot = _tripPivotCurrency();
    const from = String(fromCur || '').toUpperCase();
    const amt = Number(amount) || 0;
    if (!from || !Number.isFinite(amt)) return 0;
    if (from === pivot) return amt;
    return _safeFx(amt, from, pivot);
  }

  function _txByIdMap() {
    const map = new Map();
    for (const tx of (Array.isArray(state?.transactions) ? state.transactions : [])) {
      const id = String(tx?.id || '');
      if (id) map.set(id, tx);
    }
    for (const [id, tx] of (tripState?.budgetTxById instanceof Map ? tripState.budgetTxById.entries() : [])) {
      if (id && tx && !map.has(String(id))) map.set(String(id), tx);
    }
    return map;
  }

  function _tripAnalysisCategoryKey(expense, txMap) {
    const seen = new Set();
    function _pick(tx) {
      const cat = String(tx?.category || '').trim();
      if (!cat) return null;
      if (/^mouvement interne$/i.test(cat)) return null;
      return cat;
    }
    try {
      const mainTxId = String(expense?.transactionId || '');
      if (mainTxId) {
        seen.add(mainTxId);
        const picked = _pick(txMap.get(mainTxId));
        if (picked) return picked;
      }
      const links = Array.isArray(tripState?.budgetLinks)
        ? tripState.budgetLinks.filter((row) => String(row?.expenseId || '') === String(expense?.id || ''))
        : [];
      for (const link of links) {
        const txId = String(link?.transactionId || '');
        if (!txId || seen.has(txId)) continue;
        seen.add(txId);
        const picked = _pick(txMap.get(txId));
        if (picked) return picked;
      }
    } catch (_) {}
    const expenseCategory = String(expense?.category || '').trim();
    if (expenseCategory && !/^mouvement interne$/i.test(expenseCategory)) return expenseCategory;
    return 'Autre';
  }

  function _buildTripAnalysis(expenses, members, shares) {
    const pivot = _tripPivotCurrency();
    const txMap = _txByIdMap();
    return window.Core.tripRules.computeTripAnalysis({
      expenses,
      members,
      shares,
      settlementEvents: tripState.settlementEvents || [],
      pivot,
      convertAmount: (amount, currency) => _tripConvertToPivot(amount, currency),
      categoryForExpense: (expense) => _tripAnalysisCategoryKey(expense, txMap),
    });
  }

  function _tripHistoryFilterState() {
    const core = window.Core?.tripRules;
    if (core?.normalizeTripHistoryFilters) return core.normalizeTripHistoryFilters(tripState.historyFilters || {});
    return {
      category: String(tripState.historyFilters?.category || ''),
      payer: String(tripState.historyFilters?.payer || ''),
      participant: String(tripState.historyFilters?.participant || ''),
      dateFrom: String(tripState.historyFilters?.dateFrom || ''),
      dateTo: String(tripState.historyFilters?.dateTo || ''),
      amountMin: String(tripState.historyFilters?.amountMin || ''),
      amountMax: String(tripState.historyFilters?.amountMax || ''),
      q: String(tripState.historyFilters?.q || ''),
    };
  }

  function _tripHistoryMatch(ex, txMap, membersById, shareMap, filters) {
    const category = _tripAnalysisCategoryKey(ex, txMap);
    const rows = shareMap.get(ex?.id) || [];
    const core = window.Core?.tripRules;
    if (core?.matchesTripHistoryFilter) {
      return core.matchesTripHistoryFilter({
        expense: ex,
        category,
        membersById,
        sharesByExpense: rows,
        filters,
      });
    }

    const payerId = String(ex?.paidByMemberId || '');
    const q = String(filters?.q || '').trim().toLowerCase();
    if (filters?.category && category !== filters.category) return false;
    if (filters?.payer && payerId !== String(filters.payer)) return false;
    if (filters?.participant) {
  const wanted = String(filters.participant);

  const hasPositiveShare = rows.some((row) =>
    String(row?.memberId || '') === wanted &&
    Number(row?.shareAmount || 0) > 0.004
  );

  if (!hasPositiveShare && payerId !== wanted) return false;
}
    const date = String(ex?.date || '');
    if (filters?.dateFrom && date && date < filters.dateFrom) return false;
    if (filters?.dateTo && date && date > filters.dateTo) return false;
    const amt = Number(ex?.amount || 0);
    if (filters?.amountMin !== '' && Number.isFinite(Number(filters.amountMin)) && amt < Number(filters.amountMin)) return false;
    if (filters?.amountMax !== '' && Number.isFinite(Number(filters.amountMax)) && amt > Number(filters.amountMax)) return false;
    if (q) {
      const payerName = String(membersById.get(payerId)?.name || '').toLowerCase();
      const participantNames = (shareMap.get(ex?.id) || []).map((row) => String(membersById.get(row?.memberId)?.name || '').toLowerCase()).join(' ');
      const hay = [ex?.label || '', category, ex?.currency || '', payerName, participantNames, String(ex?.amount || '')].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  function _tripAnalysisBarsHTML(data) {
    return window.UI?.tripView?.renderTripAnalysisBars?.({
      data,
      pivotCurrency: _tripPivotCurrency(),
      language: (typeof window.tbGetLang === "function" && window.tbGetLang() === "en") ? "en" : "fr",
      formatMoney: _fmtMoney,
      escapeHTML,
    }) || "";
  }


function _isoToday() {
  // YYYY-MM-DD in local time
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// ---------------------------------------------------------------------------
// RPC helpers
// ---------------------------------------------------------------------------

// Supabase/PostgREST chooses function overloads based on the *named args*.
// With overloaded functions, we must send a payload that matches one signature
// unambiguously. To avoid 404 / ambiguity, always send the full arg set.
async function _rpcApplyTransactionV2(sb, rawArgs) {
  const uid = await _ensureSession();
  const args = rawArgs || {};

  // Normalize dates to ISO yyyy-mm-dd (function expects date)
  const dateStart = args.p_date_start || args.date_start || _isoToday();
  const cur = args.p_currency || args.currency || null;

  // Build full payload with explicit NULLs for optional args.
  // This matches our current DB overloads and avoids PostgREST schema-cache mismatch.
  const payload = window.Core?.tripRules?.buildTripTransactionRpcPayload
    ? window.Core.tripRules.buildTripTransactionRpcPayload(args, { userId: uid, today: dateStart })
    : {
      p_wallet_id: args.p_wallet_id ?? null,
      p_type: args.p_type ?? null,
      p_label: args.p_label ?? null,
      p_amount: args.p_amount ?? null,
      p_currency: cur,
      p_date_start: dateStart,
      p_date_end: args.p_date_end || args.date_end || dateStart,
      p_budget_date_start: (args.p_budget_date_start === undefined) ? dateStart : args.p_budget_date_start,
      p_budget_date_end: (args.p_budget_date_end === undefined) ? (args.p_date_end || args.date_end || dateStart) : args.p_budget_date_end,
      p_category: (args.p_category === undefined) ? null : args.p_category,
      p_subcategory: (args.p_subcategory === undefined) ? null : args.p_subcategory,
      p_pay_now: !!args.p_pay_now,
      p_out_of_budget: !!args.p_out_of_budget,
      p_night_covered: !!args.p_night_covered,
      p_affects_budget: !!args.p_affects_budget,
      p_trip_expense_id: (args.p_trip_expense_id === undefined) ? null : args.p_trip_expense_id,
      p_trip_share_link_id: (args.p_trip_share_link_id === undefined) ? null : args.p_trip_share_link_id,
      p_fx_rate_snapshot: (args.p_fx_rate_snapshot === undefined) ? null : args.p_fx_rate_snapshot,
      p_fx_source_snapshot: (args.p_fx_source_snapshot === undefined) ? null : args.p_fx_source_snapshot,
      p_fx_snapshot_at: (args.p_fx_snapshot_at === undefined) ? null : args.p_fx_snapshot_at,
      p_fx_base_currency_snapshot: (args.p_fx_base_currency_snapshot === undefined) ? null : args.p_fx_base_currency_snapshot,
      p_fx_tx_currency_snapshot: (args.p_fx_tx_currency_snapshot === undefined) ? null : args.p_fx_tx_currency_snapshot,
      p_offline_dedupe_key: (args.p_offline_dedupe_key === undefined) ? null : args.p_offline_dedupe_key,
      p_user_id: args.p_user_id ?? uid,
    };

  // Convenience: if caller didn't provide FX snapshot, derive from helpers
  if (typeof _rpcFxSnapshotArgs === "function") {
    const fx = _rpcFxSnapshotArgs(dateStart, cur);
    for (const k of Object.keys(fx || {})) {
      if (payload[k] === null || payload[k] === undefined) payload[k] = fx[k];
    }
  }

  return sb.rpc(TB_CONST.RPCS.apply_transaction_v2 || "apply_transaction_v2", payload);
}

// FX snapshot args for RPC writes (Trip)
// Uses global fxSnapshotArgsForWrite() if available.
function _rpcFxSnapshotArgs(dateISO, txCurrency) {
  if (typeof window.fxSnapshotArgsForWrite !== "function") return {};
  const snap = window.fxSnapshotArgsForWrite(dateISO, txCurrency);
  return {
    p_fx_rate_snapshot: snap.fx_rate_snapshot,
    p_fx_source_snapshot: snap.fx_source_snapshot,
    p_fx_snapshot_at: snap.fx_snapshot_at,
    p_fx_base_currency_snapshot: snap.fx_base_currency_snapshot,
    p_fx_tx_currency_snapshot: snap.fx_tx_currency_snapshot
  };
}


function _normalizeCurrency(cur) {
    const fallback = (state?.period?.baseCurrency || "THB");
    const core = window.Core?.tripRules;
    if (core?.normalizeTripCurrency) return core.normalizeTripCurrency(cur, fallback);
    const c = String(cur || fallback || "").trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(c)) return String(fallback).trim().toUpperCase();
    return c;
  }

  function _tripCurrencyOptions(selectedCurrency) {
    const selected = _normalizeCurrency(selectedCurrency);
    const seen = new Set();
    const out = [];

    const pushCur = (value) => {
      const cur = _normalizeCurrency(value);
      if (!cur || seen.has(cur)) return;
      seen.add(cur);
      out.push(cur);
    };

    _activeWallets().forEach(w => pushCur(w?.currency));
    pushCur(tripState?.trips?.find(t => t.id === tripState.activeTripId)?.base_currency);
    pushCur(state?.period?.baseCurrency);
    pushCur(selected);

    return out;
  }

  function _tripCurrencyOptionsHTML(selectedCurrency) {
    const selected = _normalizeCurrency(selectedCurrency);
    return _tripCurrencyOptions(selected)
      .map(cur => `<option value="${escapeHTML(cur)}" ${cur === selected ? "selected" : ""}>${escapeHTML(cur)}</option>`)
      .join("");
  }

  function _tripResolveExpenseCurrency() {
    const paidSel = _el("trip-exp-paidby");
    const payer = (tripState.members || []).find(m => m.id === paidSel?.value) || null;
    const isMe = !!payer?.isMe;
    const walletSel = _el("trip-exp-wallet");
    const currencySel = _el("trip-exp-currency");
    if (!currencySel) return "";

    if (isMe && walletSel?.value) {
      const wallet = findWallet(walletSel.value);
      const walletCur = _normalizeCurrency(wallet?.currency);
      if (walletCur) return walletCur;
    }
    return _normalizeCurrency(currencySel.value);
  }

  function _normalizeTripEntryKind(kind) {
    const core = window.Core?.tripRules;
    if (core?.normalizeTripEntryKind) return core.normalizeTripEntryKind(kind);
    const value = String(kind || "").trim().toLowerCase();
    return value === "income" || value === "revenue" || value === "entry" ? "income" : "expense";
  }

  function _normalizeTripIncomeSource(source) {
    const core = window.Core?.tripRules;
    if (core?.normalizeTripIncomeSource) return core.normalizeTripIncomeSource(source);
    return String(source || "").trim().toLowerCase() === "participant" ? "participant" : "external";
  }

  function _tripIncomeDueBack(value) {
    return value === false || String(value || "").trim().toLowerCase() === "no" ? false : true;
  }

  function _tripBalanceSign(entry) {
    const core = window.Core?.tripRules;
    if (core?.tripBalanceSign) return core.tripBalanceSign(entry);
    if (_normalizeTripEntryKind(entry?.kind) !== "income") return 1;
    return _tripIncomeDueBack(entry?.incomeDueBack ?? entry?.income_due_back) ? -1 : 0;
  }

  function _tripBudgetTxType(kind) {
    return _normalizeTripEntryKind(kind) === "income" ? "income" : "expense";
  }

  function _tripBudgetLabel(label, kind, mode) {
    const clean = String(label || "").trim();
    if (_normalizeTripEntryKind(kind) !== "income") return mode === "advance" ? `[Trip] Avance - ${clean}` : `[Trip] ${clean}`;
    if (mode === "advance") return `[Trip] Entree recue - ${clean}`;
    if (mode === "share") return `[Trip] Part entree - ${clean}`;
    return `[Trip] Entree - ${clean}`;
  }



  function _findPeriodIdForDate(dateStr) {
    const d = parseISODateOrNull(dateStr);
    if (!d) return state?.period?.id || null;
    const periods = state?.periods || [];
    for (const p of periods) {
      const s = parseISODateOrNull(p.start);
      const e = parseISODateOrNull(p.end);
      if (s && e && d >= s && d <= e) return p.id;
    }
    // fallback: current active period
    return state?.period?.id || null;
  }

  function _findTravelIdForDate(dateStr) {
    const d = parseISODateOrNull(dateStr);
    if (!d) return state?.activeTravelId || null;

    const travels = Array.isArray(state?.travels) ? state.travels : [];
    for (const t of travels) {
      const s = parseISODateOrNull(t.start);
      const e = parseISODateOrNull(t.end);
      if (s && e && d >= s && d <= e) return t.id;
    }
    return state?.activeTravelId || null;
  }
  // Equal split with cent-safe rounding (sum of shares == amount)
  function _splitEqual(amount, memberIds) {
    const amt = Number(amount);
    const n = memberIds.length;
    if (!isFinite(amt) || amt <= 0 || n <= 0) return [];
    const cents = Math.round(amt * 100);
    const base = Math.floor(cents / n);
    let rem = cents - base * n; // 0..n-1
    const out = [];
    for (let i = 0; i < n; i++) {
      const c = base + (rem > 0 ? 1 : 0);
      if (rem > 0) rem--;
      out.push(c / 100);
    }
    return out;
  }
  function _computeSplitParts(amt, members, split) {
  const core = window.Core?.tripRules;
  if (core?.computeTripSplitParts && split?.mode !== "amount_auto") return core.computeTripSplitParts(amt, members, split);

  const ids = members.map(m => m.id);
  const selectedIds = Array.isArray(split?.selectedMemberIds)
    ? split.selectedMemberIds.map(String).filter(Boolean)
    : ids.slice();

  const selectedSet = new Set(selectedIds);
  const activeIds = ids.filter(id => selectedSet.has(String(id)));
  const n = activeIds.length;
  const mode = (split?.mode || "equal");
  const totalCents = Math.round((Number(amt) || 0) * 100);

  if (!ids.length) return [];
  if (totalCents <= 0) return ids.map(() => 0);

  if (mode === "equal") {
    if (!n) throw new Error("Sélectionne au moins un participant pour la répartition.");
    const selectedParts = _splitEqual(Number(amt), activeIds);
    const byId = new Map(activeIds.map((id, i) => [String(id), selectedParts[i] || 0]));
    return ids.map(id => Number(byId.get(String(id)) || 0));
  }

  if (mode === "percent") {
    const pcts = split?.percents || {};
    const pctList = ids.map(id => {
      if (!selectedSet.has(String(id))) return 0;
      const v = Number(pcts[id]);
      return isFinite(v) ? v : (n ? 100 / n : 0);
    });

    let sumPct = pctList.reduce((a,b)=>a+b,0);
    if (!isFinite(sumPct) || sumPct <= 0) {
      throw new Error("Répartition en % invalide : renseigne des pourcentages (>0).");
    }

    if (Math.abs(sumPct - 100) > 0.01) {
      for (let i = 0; i < pctList.length; i++) {
        pctList[i] = (pctList[i] * 100) / sumPct;
      }
      sumPct = 100;
    }

    let cents = pctList.map(p => Math.floor(totalCents * (p / 100)));
    let used = cents.reduce((a,b)=>a+b,0);
    let delta = totalCents - used;

    const remainders = pctList
      .map((p,i)=>({ i, r: (totalCents * (p / 100)) - cents[i] }))
      .filter(x => pctList[x.i] > 0)
      .sort((a,b)=>b.r-a.r);

    let k = 0;
    while (delta > 0 && remainders.length && k < remainders.length * 2) {
      const i = remainders[k % remainders.length].i;
      cents[i] += 1;
      delta -= 1;
      k += 1;
    }

    return cents.map(c => c / 100);
  }

  if (mode === "amount_auto") {
    const amts = split?.amounts || {};
    const byId = new Map();
    activeIds.map(String).forEach(id => {
      const raw = amts[id];
      const v = (raw === "" || raw == null) ? NaN : Number(raw);
      if (isFinite(v) && v >= 0) byId.set(String(id), Math.round(v * 100));
    });
    const remainingIds = activeIds.map(String).filter(id => !byId.has(id));
    const sum = () => Array.from(byId.values()).reduce((a,b)=>a+b,0);
    const used = sum();
    const left = totalCents - used;
    if (left < -1) throw new Error("Montants > total.");
    if (remainingIds.length) {
      _splitEqual(Math.max(0, left) / 100, remainingIds).forEach((part, i) => byId.set(remainingIds[i], Math.round(part * 100)));
      const diff = totalCents - sum();
      if (diff) byId.set(remainingIds[remainingIds.length - 1], (byId.get(remainingIds[remainingIds.length - 1]) || 0) + diff);
    } else {
      if (Math.abs(left) > 1) throw new Error("Somme differente du total.");
      const lastId = Array.from(byId.keys()).pop() || String(activeIds[activeIds.length - 1] || "");
      if (left && lastId) byId.set(lastId, (byId.get(lastId) || 0) + left);
    }
    return ids.map(id => (byId.get(String(id)) || 0) / 100);
  }

  if (mode === "amount") {
    const amts = split?.amounts || {};
    let cents = ids.map(id => {
      if (!selectedSet.has(String(id))) return 0;
      const v = Number(amts[id]);
      return isFinite(v) ? Math.round(v * 100) : 0;
    });

    const sum = cents.reduce((a,b)=>a+b,0);
    const diff = totalCents - sum;

    if (Math.abs(diff) > 1) {
      throw new Error("Répartition en montants invalide : la somme doit égaler le total.");
    }

    if (diff !== 0) {
      const lastActiveIdx = ids.map(String).findLastIndex(id => selectedSet.has(id));
      if (lastActiveIdx >= 0) cents[lastActiveIdx] += diff;
    }

    return cents.map(c => c / 100);
  }

  return ids.map(() => 0);
}


  
  function _validateSplitParts(amt, parts) {
    const core = window.Core?.tripRules;
    if (core?.validateSplitTotal) {
      const result = core.validateSplitTotal({ total: Number(amt), shares: parts });
      if (!result.ok) throw new Error(result.reason || "Repartition invalide.");
      return true;
    }

    const a = Number(amt) || 0;
    if (!isFinite(a) || a <= 0) throw new Error("Montant dépense invalide.");
    if (!Array.isArray(parts) || !parts.length) throw new Error("Répartition invalide.");
    let sum = 0;
    for (const x of parts) {
      const v = Number(x);
      if (!isFinite(v)) throw new Error("Répartition invalide (NaN).");
      if (v < -0.0001) throw new Error("Répartition invalide (valeur négative).");
      sum += v;
    }
    // Accept tiny rounding tolerance (0.01)
    if (Math.abs(sum - a) > 0.01) {
      throw new Error(`Répartition incohérente : somme ${_round2(sum)} ≠ total ${_round2(a)}.`);
    }
    return true;
  }

  function _normalizeTripExpenseForMutation(input) {
    const core = window.Core?.tripRules;
    if (core?.normalizeTripExpenseInput) {
      return core.normalizeTripExpenseInput(input, { fallbackCurrency: state?.period?.baseCurrency || "EUR" });
    }

    const date = String(input?.date || "").trim();
    const kind = _normalizeTripEntryKind(input?.kind);
    const label = String(input?.label || "").trim() || (kind === "income" ? "Entrée partagée" : "Dépense partagée");
    const amount = Number(input?.amount);
    const paidByMemberId = String(input?.paidByMemberId || "").trim();
    if (!date) throw new Error("Date requise.");
    if (!isFinite(amount) || amount <= 0) throw new Error("Montant invalide.");
    if (!paidByMemberId) throw new Error("Sélectionne qui a payé.");
    return {
      expenseId: input?.expenseId || null,
      kind,
      incomeSource: _normalizeTripIncomeSource(input?.incomeSource || input?.income_source),
      incomeDueBack: _tripIncomeDueBack(input?.incomeDueBack ?? input?.income_due_back),
      date,
      label,
      amount,
      currency: _normalizeCurrency(input?.currency),
      paidByMemberId,
      walletId: input?.walletId || "",
      category: String(input?.category || "Autre").trim() || "Autre",
      subcategory: String(input?.subcategory || "").trim() || null,
      budgetDateStart: input?.budgetDateStart || date,
      budgetDateEnd: input?.budgetDateEnd || input?.budgetDateStart || date,
      outOfBudget: input?.outOfBudget === true,
    };
  }

  function _validateTripExpenseForMutation({ input, members, parts, payer, wallet }) {
    const core = window.Core?.tripRules;
    if (core?.validateTripExpenseMutation) {
      const result = core.validateTripExpenseMutation({
        input,
        members,
        shares: parts,
        payer,
        wallet,
        userId: sbUser?.id || window.sbUser?.id || null,
        travelId: state?.activeTravelId || null,
      });
      if (!result.ok) throw new Error(result.reason || "Dépense Trip invalide.");
      return true;
    }

    if (!members?.length) throw new Error("Ajoute au moins un participant.");
    _validateSplitParts(input.amount, parts);
    if (payer?.isMe) {
      if (!input.walletId) throw new Error("Choisis une wallet (pour décompter le paiement).");
      if (!wallet) throw new Error("Wallet invalide.");
      if (String(wallet.currency || "").toUpperCase() !== input.currency) {
        throw new Error(`Devise wallet (${wallet.currency}) différente de la dépense (${input.currency}). Choisis une wallet dans la même devise.`);
      }
    }
    return true;
  }

  function _buildTripExpenseRpcPayload({ input, members, parts }) {
    const core = window.Core?.tripRules;
    if (core?.buildTripExpenseRpcPayload) {
      return core.buildTripExpenseRpcPayload({ input, members, shares: parts, walletTxEnabled: false });
    }

    return {
      expense_id: input.expenseId || null,
      kind: _normalizeTripEntryKind(input.kind),
      income_source: _normalizeTripIncomeSource(input.incomeSource || input.income_source),
      income_due_back: _tripIncomeDueBack(input.incomeDueBack ?? input.income_due_back),
      date: input.date,
      label: input.label,
      amount: input.amount,
      currency: input.currency,
      paid_by_member_id: input.paidByMemberId,
      category: input.category || "Autre",
      subcategory: input.subcategory || null,
      budget_date_start: input.budgetDateStart || input.date,
      budget_date_end: input.budgetDateEnd || input.budgetDateStart || input.date,
      shares: members.map((m, i) => ({ member_id: m.id, share_amount: parts[i] ?? 0 })),
      wallet_tx: { enabled: false },
    };
  }

async function _persistTripExpenseKind(expenseId, input) {
  const kind = input?.kind ?? input;
  const entryKind = _normalizeTripEntryKind(kind);
  if (!expenseId || entryKind === "expense") return;
  const { error } = await sb
    .from(TB_CONST.TABLES.trip_expenses)
    .update({
      kind: entryKind,
      income_source: _normalizeTripIncomeSource(input?.incomeSource || input?.income_source),
      income_due_back: _tripIncomeDueBack(input?.incomeDueBack ?? input?.income_due_back),
    })
    .eq("id", expenseId);
  if (error) throw error;
}

async function _findMatchingTransactions({ date, amount, currency, kind }) {
  await _ensureSession();

  const cur = _normalizeCurrency(currency);
  const targetAmount = Number(amount) || 0;
  const activeTravelId = String(state?.activeTravelId || "");

  const { data, error } = await sb
    .from(TB_CONST.TABLES.transactions)
    .select("id,label,category,subcategory,wallet_id,trip_expense_id,date_start,date_end,amount,currency,pay_now,out_of_budget,travel_id,created_at")
    .eq("type", _tripBudgetTxType(kind))
    .eq("currency", cur)
    .is("trip_expense_id", null)
    .order("date_start", { ascending: false })
    .limit(80);

  if (error) throw error;

  let rows = data || [];

  if (activeTravelId) {
    rows = rows.filter(tx => !tx.travel_id || String(tx.travel_id) === activeTravelId);
  }

  return rows
    .map(tx => {
      const sameDate = String(tx.date_start || "") === String(date || "");
      const sameAmount = Math.abs(Number(tx.amount || 0) - targetAmount) < 0.005;
      const score =
        (sameDate ? 100 : 0) +
        (sameAmount ? 100 : 0) +
        (tx.pay_now ? 8 : 0);

      return { ...tx, _tripMatchScore: score };
    })
    .sort((a, b) =>
      Number(b._tripMatchScore || 0) - Number(a._tripMatchScore || 0)
      || String(b.date_start || "").localeCompare(String(a.date_start || ""))
    );
}

  function _tripTxWalletName(walletId) {
    const wallet = (state?.wallets || []).find(w => String(w.id || '') === String(walletId || ''));
    return wallet ? `${wallet.name || 'Wallet'} (${String(wallet.currency || '').toUpperCase()})` : 'Wallet';
  }

  function _tripTxMatchSubtitle(tx) {
    const status = tx?.pay_now ? _tripT('trip.match.pay_now') : _tripT('trip.match.to_pay');
    const budget = tx?.out_of_budget ? _tripT('trip.match.out_budget') : _tripT('trip.match.in_budget');
    return `${status} · ${budget}`;
  }

  function _chooseMatchingTransaction(matches, context = {}) {
  return new Promise((resolve) => {
    const rows = Array.isArray(matches) ? matches.filter(Boolean) : [];
    if (!rows.length) return resolve(null);

    let query = "";
    let exactOnly = true;
    let settled = false;

    const targetDate = String(context.date || "");
    const targetAmount = Number(context.amount || 0);
    const targetCurrency = _normalizeCurrency(context.currency || "");

    function txSearchText(tx) {
      return [
        tx.label || "",
        tx.category || "",
        tx.subcategory || "",
        tx.currency || "",
        tx.date_start || "",
        tx.amount || "",
        _tripTxWalletName(tx.wallet_id || tx.walletId)
      ].join(" ").toLowerCase();
    }

    function filteredRows() {
      const q = query.trim().toLowerCase();

      return rows.filter(tx => {
        const sameDate = String(tx.date_start || "") === targetDate;
        const sameAmount = Math.abs(Number(tx.amount || 0) - targetAmount) < 0.005;

        if (exactOnly && !(sameDate && sameAmount)) return false;
        if (q && !txSearchText(tx).includes(q)) return false;

        return true;
      }).slice(0, 40);
    }

    if (!window.UI?.createModal) throw new Error("Composant de fenetre indisponible.");
    const modalHandle = window.UI.createModal({
      id: "trip-match-modal",
      size: "xl",
      panelClass: "tb-trip-shared-modal tb-trip-match-modal",
      title: "Transaction existante détectée",
      subtitle: "Une transaction Budget ressemble à cette dépense Trip. Lie-la pour éviter un doublon.",
      contentHTML: '<div class="tb-trip-match-content"></div>',
      initialFocus: "#trip-match-search",
      closeLabel: "Fermer",
      onClose(){
        if (settled) return;
        settled = true;
        resolve(null);
      }
    });
    const modal = modalHandle.body.querySelector(".tb-trip-match-content");

    function render() {
      const list = filteredRows();

      modal.innerHTML = window.UI?.tripView?.renderTripTransactionMatchContent?.({
        rows: list,
        query,
        exactOnly,
        targetDate,
        targetAmount,
        targetCurrency,
        walletName: _tripTxWalletName,
        matchSubtitle: _tripTxMatchSubtitle,
        formatMoney: _fmtMoney,
        escapeHTML,
      }) || "";

      const search = modal.querySelector("#trip-match-search");
      if (search) {
        search.oninput = () => {
          query = search.value || "";
          render();
          setTimeout(() => {
            const el = modal.querySelector("#trip-match-search");
            if (el) {
              el.focus();
              try { el.setSelectionRange(el.value.length, el.value.length); } catch (_) {}
            }
          }, 0);
        };
      }

      const exact = modal.querySelector("#trip-match-exact");
      if (exact) {
        exact.onchange = () => {
          exactOnly = !!exact.checked;
          render();
        };
      }

      modal.querySelectorAll("[data-trip-match-new]").forEach(btn => {
        btn.addEventListener("click", () => close(null));
      });

      const linkBtn = modal.querySelector("[data-trip-match-link]");
      if (linkBtn) {
        linkBtn.addEventListener("click", () => {
          const selectedId = modal.querySelector('input[name="trip-match-tx"]:checked')?.value || "";
          close(rows.find(tx => String(tx.id) === String(selectedId)) || null);
        });
      }
    }

    const close = (value) => {
      if (settled) return;
      settled = true;
      modalHandle.destroy();
      resolve(value);
    };
    render();
  });
}

  async function _linkExpenseToTransaction(expenseId, transactionId) {
    await _ensureSession();
    return _tripRepository().linkExpenseTransaction({
      tables: _tripRepositoryTables(), expenseId, transactionId,
    });
  }

  function _groupBy(arr, keyFn) {
    const m = new Map();
    for (const x of arr) {
      const k = keyFn(x);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(x);
    }
    return m;
  }

async function _getShareBudgetLink(expenseId, memberId) {
  const uid = await _ensureSession();
  const { data, error } = await sb
    .from(TB_CONST.TABLES.trip_expense_budget_links)
    .select("transaction_id")
    
    .eq("expense_id", expenseId)
    .eq("member_id", memberId)
    .limit(1);
  if (error) throw error;
  return data?.[0]?.transaction_id || null;
}

async function _linkShareToTransaction({ expenseId, memberId, transactionId }) {
  const uid = await _ensureSession();
  const { error } = await sb
    .from(TB_CONST.TABLES.trip_expense_budget_links)
    .upsert([{
      user_id: uid,
      trip_id: tripState.activeTripId,
      expense_id: expenseId,
      member_id: memberId,
      transaction_id: transactionId,
    }], { onConflict: "expense_id,member_id" });
  if (error) throw error;
}

async function _findTripBudgetTransaction({ walletId, amount, currency, category, label, date, payNow, outOfBudget, kind, requireUnlinkedExpense = true }) {
  let query = sb
    .from(TB_CONST.TABLES.transactions)
    .select("id,travel_id,period_id")
    .eq("wallet_id", walletId)
    .eq("type", _tripBudgetTxType(kind))
    .eq("amount", amount)
    .eq("currency", currency)
    .eq("category", category)
    .eq("label", label)
    .eq("date_start", date)
    .eq("date_end", date)
    .eq("pay_now", !!payNow)
    .order("created_at", { ascending: false })
    .limit(1);

  if (outOfBudget !== undefined) query = query.eq("out_of_budget", !!outOfBudget);
  if (requireUnlinkedExpense) query = query.is("trip_expense_id", null);

  const { data, error } = await query;
  if (error) throw error;
  return data?.[0] || null;
}

async function _alignTripTransactionTravelPeriod(tx, date, targetPeriodId) {
  if (!tx?.id) return null;
  const targetTravelId = _findTravelIdForDate(date);
  if (
    (targetTravelId && (!tx.travel_id || tx.travel_id !== targetTravelId)) ||
    (targetPeriodId && (!tx.period_id || tx.period_id !== targetPeriodId))
  ) {
    await sb
      .from(TB_CONST.TABLES.transactions)
      .update({
        travel_id: targetTravelId || tx.travel_id || null,
        period_id: targetPeriodId || tx.period_id || null
      })
      .eq("id", tx.id);
  }
  return tx;
}

async function _linkCreatedExpenseTransaction({ tx, expenseId, date, targetPeriodId, missingMessage }) {
  if (!tx) {
    if (missingMessage) console.warn(missingMessage);
    return false;
  }
  await _alignTripTransactionTravelPeriod(tx, date, targetPeriodId);
  await _linkExpenseToTransaction(expenseId, tx.id);
  return true;
}

async function _linkCreatedShareTransaction({ tx, expenseId, memberId, date, targetPeriodId }) {
  if (!tx) return false;
  await sb.from(TB_CONST.TABLES.transactions).update({ is_internal: true }).eq("id", tx.id);
  await _alignTripTransactionTravelPeriod(tx, date, targetPeriodId);
  await _linkShareToTransaction({ expenseId, memberId, transactionId: tx.id });
  return true;
}


  async function _ensureSession() {
    // sb and sbUser are globals in your app
    if (typeof sb === "undefined") throw new Error("Supabase client (sb) introuvable.");
    const uid = sbUser?.id || sbUser?.user?.id || window.sbUser?.id || window.sbUser?.user?.id;
    if (uid) return uid;
    if (await _tripShouldUseOfflineMode("trip:ensureSession")) {
      throw new Error("Mode hors ligne");
    }

    // try fetch from auth
    const { data, error } = await sb.auth.getUser();
    if (error) throw error;
    if (!data?.user?.id) throw new Error("Session non prête. Connecte-toi puis recharge.");
    sbUser = data.user;
    window.sbUser = data.user;
    return data.user.id;
  }

  async function _loadTrips() {
    if (await _tripShouldUseOfflineMode("trip:loadTrips")) {
      tripState.trips = Array.isArray(state?.tripGroups) ? state.tripGroups : [];
      tripState.globalNetRows = Array.isArray(state?.tripNetBalances) ? state.tripNetBalances : [];
      _resolveActiveTripId();
      tripState._tripsLoaded = true;
      return;
    }
    const uid = await _ensureSession();
    const { data, error } = await sb
      .from(TB_CONST.TABLES.trip_groups)
      .select("*")
      
      .order("created_at", { ascending: false });
    if (error) throw error;

    tripState.trips = data || [];

    await _loadTripGlobalNetRows();
    _resolveActiveTripId();
    tripState._tripsLoaded = true;
    _syncTripStateToAppState("trip:list");
  }

  async function _loadTripGlobalNetRows() {
    // Do not overwrite offline app state with an empty response.
    if (await _tripShouldUseOfflineMode("trip:loadNetBalances")) return;
    try {
      const { data: netRows, error: netErr } = await sb
        .from(TB_CONST.TABLES.v_trip_user_net_balances)
        .select("*");
      if (netErr) throw netErr;
      const groupById = new Map(tripState.trips.map(group => [String(group.id), group]));
      tripState.globalNetRows = (netRows || []).map(row => ({
        ...row,
        period_id: groupById.get(String(row.trip_id))?.period_id || null,
        closed_at: groupById.get(String(row.trip_id))?.closed_at || null,
        expected_settlement_date: groupById.get(String(row.trip_id))?.expected_settlement_date || null,
      }));
    } catch (e) {
      console.warn("[Trip] outstanding balances unavailable", e?.message || e);
    }
  }

  async function _auditTripTransactionLinks(uid) {
    const expenses = tripState.expenses || [];
    if (!expenses.length) return [];
    const [mains,reverse] = await _tripRepository().loadLinkAuditTransactions({
      table: TB_CONST.TABLES.transactions,
      mainTxIds: [...new Set(expenses.map(e => e.transactionId).filter(Boolean))],
      expenseIds: expenses.map(e => e.id),
    });
    return tripStore.auditOwnLinks(uid,mains,reverse);
  }

  let activeLoadRevision = 0;
  let payerDecisionSnapshot = { tripId: null, accountId: null, states: new Map() };
  let disputeScope = { tripId: null, accountId:null, active:new Set() };
  async function _loadActiveData() {
    const revision = ++activeLoadRevision;
    if (await _tripShouldUseOfflineMode("trip:loadActiveData")) {
      if (revision === activeLoadRevision) tripStore.hydrateOffline(state);
      return;
    }
    const uid = await _ensureSession();
    const tripId = tripState.activeTripId;
    const current = () => revision === activeLoadRevision && tripState.activeTripId === tripId
      && (sbUser?.id || sbUser?.user?.id || window.sbUser?.id || window.sbUser?.user?.id) === uid;
    if (!current()) return;
    tripStore.clearActive();
    if (!tripId) return;

    const myRole = await _getMyTripRole(tripId);
    if (!current()) return;

    // Ensure my member row exists/bound for this trip (identity = auth.uid)
    await _rpcBindMe(tripId);

    const activeData = await _tripRepository().loadActiveTripData({
      tripId,
      tables: _tripRepositoryTables(),
    });
    if (!current()) return;
    tripState.myRole = myRole;
    tripStore.hydrateRemote(activeData, {
      userId: uid,
      email: sbUser?.email || window.sbUser?.email || "",
    });

    if (TRIP_PAYER_DECISION_V2_ENABLED) {
      const available = await window.Data.supabaseRepository.rpc("trip_web_pilot_available_v2",{p_trip_id:tripId}).catch(()=>false);
      if (!current()) return;
      webPilotScope = available === true ? {tripId,uid} : null;
    }
    if (_webTripPilot()) {
      await _refreshTripPilotPermit();
      if (!current()) return;
      payerDecisionSnapshot = { tripId, accountId: uid, states: new Map() };
      const decisions = await _tripRepository().loadPayerDecisionStatuses({ tripId });
      if (!current()) return;
      payerDecisionSnapshot.states = decisions;
    }

    if (TRIP_SHARE_DISPUTES_ENABLED && _webTripPilot()) {
      try {
        const cases = await _tripRepository().loadDisputes({ tripId });
        if (!current()) return;
        disputeScope = { tripId, accountId:uid, active:new Set(cases
          .filter(r=>r.status==="open" || r.status==="correction_needed").map(r=>r.expense_id)) };
      } catch (_) { if (current()) disputeScope={tripId,accountId:uid,active:new Set()}; }
    }
    const linkIssues = await _auditTripTransactionLinks(uid);
    if (!current()) return;
    tripState.linkIssues = linkIssues;
    if (_webTripPilot() && linkIssues.length) {
      void sb.rpc("trip_report_own_link_issue_v1",{p_trip_id:tripId})
        .then(({error})=>{ if (!error && current()) void window.tbRefreshTripPilotNotices?.(); },()=>{});
    }
    _syncTripStateToAppState("trip:active");
  }

  function _payerStatusForActiveExpense(expenseId) {
    const uid = sbUser?.id || sbUser?.user?.id || window.sbUser?.id || window.sbUser?.user?.id;
    return payerDecisionSnapshot.tripId === tripState.activeTripId
      && payerDecisionSnapshot.accountId === uid ? payerDecisionSnapshot.states.get(expenseId) : null;
  }

  function _computeBalances({ includePending = true } = {}) {
    const byCurrency = new Map();
    const members = tripState.members;
    const memberIds = new Set(members.map(m => m.id));

    function add(cur, memberId, amt) {
      if (!memberIds.has(memberId)) return;
      if (!byCurrency.has(cur)) byCurrency.set(cur, new Map());
      const m = byCurrency.get(cur);
      m.set(memberId, (m.get(memberId) || 0) + amt);
    }

    const sharesByExpense = _groupBy(tripState.shares, s => s.expenseId);

    for (const ex of tripState.expenses) {
      if (!includePending && _payerStatusForActiveExpense(ex.id) === "pending") continue;
      const cur = ex.currency || (state?.period?.baseCurrency || "");
      const paidBy = ex.paidByMemberId;
      const sign = _tripBalanceSign(ex);

      if (paidBy) add(cur, paidBy, (Number(ex.amount) || 0) * sign);

      const sh = sharesByExpense.get(ex.id) || [];
      for (const row of sh) add(cur, row.memberId, -(Number(row.shareAmount) || 0) * sign);
    }

    

    // Apply persisted settlements (netting): payer (from) balance increases, receiver (to) decreases
    for (const ev of (tripState.settlementEvents || [])) {
      if (!ev || ev.cancelledAt) continue;
      const cur = ev.currency || (state?.period?.baseCurrency || "");
      const amt = Number(ev.amount) || 0;
      if (ev.fromMemberId) add(cur, ev.fromMemberId, amt);
      if (ev.toMemberId) add(cur, ev.toMemberId, -amt);
    }

return byCurrency;
  }

  // Unify balances into the user's display currency.
  // Goal: the UI follows the account base currency (or period base if missing), instead of forcing THB.
  function _unifyBalancesToDisplayCurrency(balancesByCurRaw) {
    const out = new Map();
    const displayCur = String(state?.user?.baseCurrency || state?.period?.baseCurrency || "EUR").toUpperCase();
    const m = new Map();
    const eurBaseRate = Number(state?.period?.eurBaseRate) || 0;

    function convert(amount, fromCur) {
      const amt = Number(amount) || 0;
      const from = String(fromCur || "").toUpperCase();
      if (!from) return 0;
      if (from === displayCur) return amt;
      if (typeof window.fxConvert === "function") {
        const v = window.fxConvert(amt, from, displayCur);
        return Number.isFinite(v) ? v : 0;
      }
      // last-resort fallback: support EUR<->BASE using period eurBaseRate when displayCur or from is EUR
      if (eurBaseRate > 0) {
        if (from === "EUR" && displayCur === "THB") return amt * eurBaseRate;
        if (from === "THB" && displayCur === "EUR") return amt / eurBaseRate;
      }
      return 0;
    }

    for (const [cur, mm] of (balancesByCurRaw || new Map()).entries()) {
      for (const [memberId, v] of (mm || new Map()).entries()) {
        const cv = convert(v, cur);
        if (!cv) continue;
        m.set(memberId, (m.get(memberId) || 0) + cv);
      }
    }

    out.set(displayCur, m);
    return out;
  }




  function _computeSettlements(balancesByCur) {
    const out = new Map(); // cur -> [{fromId,toId,amount}]
    for (const [cur, m] of balancesByCur.entries()) {
      const creditors = [];
      const debtors = [];
      for (const [memberId, bal] of m.entries()) {
        const v = Number(bal) || 0;
        if (v > 1e-9) creditors.push({ memberId, amt: _round2(v) });
        else if (v < -1e-9) debtors.push({ memberId, amt: _round2(-v) }); // positive debt
      }

      creditors.sort((a, b) => b.amt - a.amt);
      debtors.sort((a, b) => b.amt - a.amt);

      const transfers = [];
      let i = 0, j = 0;
      while (i < debtors.length && j < creditors.length) {
        const d = debtors[i];
        const c = creditors[j];
        const pay = Math.min(d.amt, c.amt);
        const payR = _round2(pay);
        if (payR > 0) transfers.push({ fromId: d.memberId, toId: c.memberId, amount: payR });

        d.amt = _round2(d.amt - payR);
        c.amt = _round2(c.amt - payR);

        if (d.amt <= 1e-9) i++;
        if (c.amt <= 1e-9) j++;
      }

      out.set(cur, transfers);
    }
    return out;
  }

  function _serializeBalancesForSnapshot(balancesByCur) {
    const out = [];
    for (const [currency, rows] of (balancesByCur || new Map()).entries()) {
      for (const [memberId, amount] of (rows || new Map()).entries()) {
        out.push({ currency, memberId, amount: _round2(amount) });
      }
    }
    return out;
  }

  function _balancesFromSnapshot(snapshot) {
    const out = new Map();
    const rows = Array.isArray(snapshot?.balances) ? snapshot.balances : [];
    for (const row of rows) {
      const cur = String(row?.currency || "").toUpperCase();
      const memberId = row?.memberId || row?.member_id;
      if (!cur || !memberId) continue;
      if (!out.has(cur)) out.set(cur, new Map());
      out.get(cur).set(memberId, Number(row?.amount || 0));
    }
    return out;
  }

  function _settlementsFromSnapshot(snapshot) {
    const out = new Map();
    const rows = Array.isArray(snapshot?.settlements) ? snapshot.settlements : [];
    for (const row of rows) {
      const cur = String(row?.currency || row?.out_currency || "").toUpperCase();
      if (!cur) continue;
      if (!out.has(cur)) out.set(cur, []);
      out.get(cur).push({
        fromId: row?.fromId || row?.from_member_id,
        toId: row?.toId || row?.to_member_id,
        amount: Number(row?.amount || 0),
      });
    }
    return out;
  }

  function _serializeSettlementsForSnapshot(settlementsByCur) {
    const out = [];
    for (const [currency, rows] of (settlementsByCur || new Map()).entries()) {
      for (const row of (rows || [])) {
        out.push({ currency, fromId: row.fromId, toId: row.toId, amount: _round2(row.amount) });
      }
    }
    return out;
  }


  function _buildSettlementMessage(tripName, members, settlementsByCur) {
      const lines = [];
      lines.push(`Règlements • ${tripName}`);
      for (const [cur, transfers] of settlementsByCur.entries()) {
        if (!transfers?.length) continue;
        lines.push("");
        lines.push(`— ${cur} —`);
        for (const t of transfers) {
          const from = members.find(x => x.id === t.fromId);
          const to = members.find(x => x.id === t.toId);
          lines.push(`${from?.name || "—"} → ${to?.name || "—"} : ${_fmtMoney(t.amount, cur)}`);
        }
      }
      if (lines.length === 1) lines.push("", "Aucun règlement nécessaire.");
      return lines.join("\n");
    }

function _tripParseLocaleAmount(raw) {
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
let _settleModalState = null;

function _ensureSettleModal() {
  if (!window.UI?.createModal) throw new Error("Composant de fenetre indisponible.");
  const handle = window.UI.createModal({
    id: "tripSettleModal",
    size: "md",
    panelClass: "tb-trip-shared-modal tb-trip-settle-modal",
    title: "Règlement",
    contentHTML: window.UI?.tripView?.renderTripSettlementModalContent?.({ escapeHTML }) || "",
    actionsHTML: window.UI?.tripView?.renderTripSettlementModalActions?.({ escapeHTML }) || "",
    initialFocus: "#tripSettleWallet",
    closeLabel: "Fermer",
    closeOnBackdrop: false,
    closeOnEscape: false,
    onClose(){ _settleModalState = null; }
  });
  const modal = handle.root;
  modal._tbModalHandle = handle;
  return modal;
}

function _openSettlementModal({ fromId, toId, currency, amount, members }) {
  if (_settleModalState?.pending) return;
  const modal = _ensureSettleModal();
  _settleModalState = { fromId, toId, currency, amount };
  const from = members.find(x => x.id === fromId)?.name || "—";
  const to = members.find(x => x.id === toId)?.name || "—";
  modal.querySelector("#tripSettleContext").textContent =
    `${from} → ${to} : ${_fmtMoney(amount, currency)} (devise règlement)`;

  const sel = modal.querySelector("#tripSettleWallet");
  sel.innerHTML = "";
  const wallets = _activeWallets();
  for (const w of wallets) {
    const opt = document.createElement("option");
    opt.value = w.id;
    opt.textContent = `${w.name || "Wallet"} • ${String(w.currency||"").toUpperCase()}`;
    sel.appendChild(opt);
  }
  const defaultWalletId = wallets.find(w => w.id === state.activeWalletId)?.id || wallets[0]?.id || "";
  if (defaultWalletId) sel.value = defaultWalletId;

  const inputAmt = modal.querySelector("#tripSettleAmount");
  const inputCur = modal.querySelector("#tripSettleCurrency");
  const debtRow = modal.querySelector("#tripSettleDebtRow");
  const debtAmount = modal.querySelector("#tripSettleDebtAmount");
  const debtCur = String(currency || "").toUpperCase();
  let previousCurrency = null;
  debtAmount.value = String(_round2(amount));
  modal.querySelector("#tripSettleDebtLabel").textContent = `Montant à déduire du Trip (${debtCur})`;

  const refreshNote = () => {
    const txCur = String(_activeWallets().find(x => x.id === sel.value)?.currency || "").trim().toUpperCase();
    inputCur.value = txCur;
    if (txCur !== previousCurrency) inputAmt.value = txCur === debtCur ? String(_round2(amount)) : "";
    previousCurrency = txCur;
    const crossCurrency = Boolean(txCur && txCur !== debtCur);
    debtRow.classList.toggle("hidden", !crossCurrency);
    const note = modal.querySelector("#tripSettleWalletNote");
    note.textContent = crossCurrency
      ? `Saisis le montant réellement payé ou reçu en ${txCur} et le montant à déduire du Trip en ${debtCur}.`
      : txCur ? "La devise suit le wallet sélectionné." : "Aucun wallet disponible. Tu peux régler sans wallet.";
  };
  sel.onchange = refreshNote;
  refreshNote();

  modal.querySelector("#tripSettleOnly").onclick = async () => {
    if (_settleModalState?.pending) return;
    try {
      await _persistSettlementEventOnly();
      modal._tbModalHandle?.close();
      _settleModalState = null;
      toastOk("Règlement enregistré (sans wallet).");
    } catch (e) {
      toastWarn("[Trip] " + normalizeSbError(e));
    }
  };

  modal.querySelector("#tripSettleConfirm").onclick = async () => {
    if (_settleModalState?.pending) return;
    try {
      const wid = sel.value;
      const wallets2 = _activeWallets();
      const w = wallets2.find(x => x.id === wid);
      if (!w) throw new Error("Wallet introuvable.");
      const txCur = String(w.currency || "").trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(txCur)) throw new Error("Devise du wallet invalide.");
      if (txCur !== inputCur.value) {
        refreshNote();
        throw new Error("La devise du wallet a changé. Vérifie le montant avant de valider.");
      }
      const amtW = _round2(_tripParseLocaleAmount(inputAmt.value));
      if (!(amtW > 0)) throw new Error("Montant invalide.");
      const tripAmount = txCur === debtCur ? amtW : _round2(_tripParseLocaleAmount(debtAmount.value));
      if (!(tripAmount > 0)) throw new Error("Montant à déduire du Trip invalide.");
      await _persistSettlementWithWallet({ walletId: wid, walletCurrency: txCur, walletAmount: amtW, tripAmount });
      modal._tbModalHandle?.close();
      _settleModalState = null;
      toastOk("Règlement enregistré.");
    } catch (e) {
      toastWarn("[Trip] " + normalizeSbError(e));
    }
  };

}
// =========================
// Expense detail modal (UX)
// =========================
let _expDetailModalState = null;

async function _fetchExpenseAuditDetails(expenseId) {
  const out = {
    walletTransaction: null,
    budgetLinks: [],
    budgetTransactionsById: new Map(),
    myShareLink: null,
  };

  if (!expenseId) return out;

  const ex = (tripState.expenses || []).find(x => x.id === expenseId) || null;
  const txIds = new Set();
  if (ex?.transactionId) txIds.add(ex.transactionId);

  try {
    const { data, error } = await sb
      .from(TB_CONST.TABLES.trip_expense_budget_links)
      .select("id,member_id,transaction_id,created_at")
      .eq("expense_id", expenseId)
      .order("created_at", { ascending: true });
    if (!error && Array.isArray(data)) {
      out.budgetLinks = data.map(row => ({
        id: row.id,
        memberId: row.member_id,
        transactionId: row.transaction_id,
        createdAt: row.created_at || null,
      }));
      out.budgetLinks.forEach(row => { if (row.transactionId) txIds.add(row.transactionId); });

      const me = (tripState.members || []).find(m => m.isMe) || null;
      if (me) out.myShareLink = out.budgetLinks.find(row => row.memberId === me.id) || null;
    }
  } catch (_) {}

  if (txIds.size) {
    try {
      const { data, error } = await sb
        .from(TB_CONST.TABLES.transactions)
        .select("id,wallet_id,type,amount,currency,category,subcategory,label,date_start,date_end,budget_date_start,budget_date_end,pay_now,out_of_budget,affects_budget,is_internal,created_at")
        .in("id", Array.from(txIds));
      if (!error && Array.isArray(data)) {
        for (const row of data) {
          out.budgetTransactionsById.set(row.id, {
            id: row.id,
            walletId: row.wallet_id || null,
            type: row.type || null,
            amount: Number(row.amount || 0),
            currency: row.currency || null,
            category: row.category || null,
            subcategory: row.subcategory || null,
            label: row.label || null,
            dateStart: row.date_start || null,
            dateEnd: row.date_end || null,
            budgetDateStart: row.budget_date_start || row.date_start || null,
            budgetDateEnd: row.budget_date_end || row.budget_date_start || row.date_end || row.date_start || null,
            payNow: row.pay_now === true,
            outOfBudget: row.out_of_budget === true,
            affectsBudget: row.affects_budget !== false,
            isInternal: row.is_internal === true,
            createdAt: row.created_at || null,
          });
        }
      }
    } catch (_) {}
  }

  if (ex?.transactionId) out.walletTransaction = out.budgetTransactionsById.get(ex.transactionId) || null;
  return out;
}

/* =========================
   Trip expense <-> documents links
   V1 safe: no financial mutation, link/unlink only.
   Requires SQL table public.trip_expense_documents.
   ========================= */

function _tripExpenseDocumentsTable() {
  return (TB_CONST?.TABLES?.trip_expense_documents) || "trip_expense_documents";
}

function _tripDocumentsTable() {
  return (TB_CONST?.TABLES?.documents) || "documents";
}

function _tripDocumentBucket(doc) {
  return doc?.storage_bucket || "personal-documents";
}

function _tripDocumentName(doc) {
  return doc?.name || doc?.original_filename || "Document";
}

function _tripDocumentRelationLabel(value) {
  const v = String(value || "receipt");
  const labels = {
    invoice: "Facture",
    receipt: "Reçu",
    warranty: "Garantie",
    proof: "Justificatif",
    other: "Autre",
  };
  return labels[v] || labels.other;
}

function _tripDocumentSearchText(doc) {
  return [
    doc?.name || "",
    doc?.original_filename || "",
    doc?.mime_type || "",
    Array.isArray(doc?.tags) ? doc.tags.join(" ") : "",
  ].join(" ").toLowerCase();
}

async function _ensureTripInvoiceFolderId() {
  const uid = await _ensureSession();

  const { data: existing, error: existingErr } = await sb
    .from(_tripDocumentsTable().replace("documents", "document_folders"))
    .select("id")
    .eq("user_id", uid)
    .ilike("name", "Factures")
    .is("parent_id", null)
    .limit(1)
    .maybeSingle();

  if (existingErr) throw existingErr;
  if (existing?.id) return existing.id;

  const { data: created, error: createErr } = await sb
    .from(TB_CONST.TABLES.document_folders)
    .insert({
      user_id: uid,
      name: "Factures",
      parent_id: null
    })
    .select("id")
    .single();

  if (createErr) throw createErr;
  return created.id;
}

function _tripCleanFilename(name){
  return String(name || "document")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 120) || "document";
}

function _tripDocumentTagsForRelation(relationType){
  const rel = String(relationType || "receipt");

  const map = {
    receipt: ["Trip", "Reçu"],
    invoice: ["Trip", "Facture"],
    proof: ["Trip", "Justificatif"],
    warranty: ["Trip", "Garantie"],
    other: ["Trip"],
  };

  return map[rel] || map.other;
}

async function _uploadTripExpenseDocumentFile(expenseId, file, relationType = "receipt"){
  const uid = await _ensureSession();
  const ex = (tripState.expenses || []).find(e => String(e.id) === String(expenseId));
  if(!ex) throw new Error("Dépense introuvable.");

  const docId = crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const safe = _tripCleanFilename(file.name || "document");
  const bucket = "personal-documents";
  const path = `${uid}/${docId}/${safe}`;
  const baseName = String(file.name || "Document").replace(/\.[a-z0-9]{1,8}$/i, "");

  const up = await window.tbWritePersonalDocument(sb, path, file);
  if(up.error) throw up.error;

  const ins = await sb.from(_tripDocumentsTable()).insert({
    id: docId,
    user_id: uid,
    folder_id: await _ensureTripInvoiceFolderId(),
    name: baseName || "Document",
    original_filename: file.name || safe,
    storage_bucket: bucket,
    storage_path: path,
    mime_type: file.type || "",
    size_bytes: file.size || 0,
    tags: _tripDocumentTagsForRelation(relationType)
  });

  if(ins.error){
    await sb.storage.from(bucket).remove([path]);
    throw ins.error;
  }

  await _linkTripExpenseDocument({
    expenseId,
    tripId: tripState.activeTripId,
    documentId: docId,
    relationType
  });

  return docId;
}

async function _fetchTripExpenseDocumentLinks(expenseId) {
  if (!expenseId) return [];

  const { data: links, error } = await sb
    .from(_tripExpenseDocumentsTable())
    .select("*")
    .eq("expense_id", expenseId)
    .order("created_at", { ascending: false });

  if (error) throw error;

  const rows = links || [];
  const docIds = Array.from(new Set(rows.map(row => row.document_id).filter(Boolean)));

  if (!docIds.length) {
    return rows.map(row => ({ ...row, document: null }));
  }

  const { data: docs, error: docsErr } = await sb
    .from(_tripDocumentsTable())
    .select("id,name,original_filename,storage_bucket,storage_path,mime_type,size_bytes,created_at,tags")
    .in("id", docIds);

  if (docsErr) throw docsErr;

  const docsById = new Map((docs || []).map(doc => [String(doc.id), doc]));

  return rows.map(row => ({
    ...row,
    document: docsById.get(String(row.document_id)) || null,
  }));
}

async function _searchTripDocuments(query = "") {
  let req = sb
    .from(_tripDocumentsTable())
    .select("id,name,original_filename,storage_bucket,storage_path,mime_type,size_bytes,created_at,tags")
    .order("created_at", { ascending: false })
    .limit(50);

  const trimmed = String(query || "").trim().toLowerCase();

  const { data, error } = await req;

  if (error) throw error;

  if (!trimmed) return data || [];

  return (data || []).filter(doc =>
    _tripDocumentSearchText(doc).includes(trimmed)
  );
}

async function _unlinkTripExpenseDocument(linkId) {
  const { error } = await sb
    .from(_tripExpenseDocumentsTable())
    .delete()
    .eq("id", linkId);

  if (error) throw error;
}

async function _linkTripExpenseDocument({
  expenseId,
  tripId,
  documentId,
  relationType = "receipt",
}) {
  const payload = {
    user_id: await _ensureSession(),
    expense_id: expenseId,
    trip_id: tripId,
    document_id: documentId,
    relation_type: relationType,
  };

  const { error } = await sb
    .from(_tripExpenseDocumentsTable())
    .insert(payload);

  if (error) throw error;
}

async function _openTripDocument(doc) {
  if (!doc?.storage_path) {
    toastWarn("Document introuvable.");
    return;
  }

  const bucket = _tripDocumentBucket(doc);

  const { data, error } = await sb.storage
    .from(bucket)
    .createSignedUrl(doc.storage_path, 3600);

  if (error) throw error;

  if (data?.signedUrl) {
    window.open(data.signedUrl, "_blank", "noopener");
  }
}

async function _openTripExpenseDocumentsModal(expenseId) {
  const ex = (tripState.expenses || []).find(e => String(e.id) === String(expenseId));

  if (!ex) {
    toastWarn("Dépense introuvable.");
    return;
  }

  let links = [];
  let docs = [];

  try {
    links = await _fetchTripExpenseDocumentLinks(expenseId);
    docs = await _searchTripDocuments("");
  } catch (e) {
    toastWarn(e?.message || String(e));
    return;
  }

  const linkedIds = new Set(
    links.map(x => String(x.document_id))
  );

  const availableDocs = docs.filter(
    doc => !linkedIds.has(String(doc.id))
  );

  const html = window.UI?.tripDocumentView?.renderTripExpenseDocumentsContent?.({
    links,
    availableDocs,
    documentName: _tripDocumentName,
    relationLabel: _tripDocumentRelationLabel,
    escapeHTML
  }) || `<div class="tb-trip-documents-content"><div class="muted">Documents indisponibles.</div></div>`;
  if (!window.UI?.createModal) throw new Error("Composant de fenetre indisponible.");
  const modal = window.UI.createModal({
    id: "trip-expense-docs-modal",
    size: "xl",
    panelClass: "tb-trip-shared-modal tb-trip-documents-modal",
    title: `Documents · ${ex.label || "Dépense"}`,
    subtitle: "Lier ou délier des justificatifs à cette dépense Trip.",
    contentHTML: html,
    actionsHTML: '<button class="btn" type="button" data-trip-doc-close>Fermer</button>',
    initialFocus: "#trip-doc-search",
    closeLabel: "Fermer"
  });
  const root = modal.root;
  root.querySelector("[data-trip-doc-close]")?.addEventListener("click", modal.close);

const docSelect = root.querySelector("#trip-doc-select");
const docSearch = root.querySelector("#trip-doc-search");

if(docSearch && docSelect){
  docSearch.oninput = () => {
    const q = String(docSearch.value || "").toLowerCase().trim();
    const filtered = availableDocs.filter(doc => _tripDocumentSearchText(doc).includes(q));

    docSelect.innerHTML = filtered.map(doc => `
      <option value="${escapeHTML(doc.id)}">
        ${escapeHTML(_tripDocumentName(doc))}
      </option>
    `).join("");
  };
}

root.querySelector("[data-trip-doc-link-selected]")?.addEventListener("click", async () => {
  try{
    const documentId = root.querySelector("#trip-doc-select")?.value || "";
    const relationType = root.querySelector("#trip-doc-relation")?.value || "receipt";

    if(!documentId) return toastWarn("Choisis un document.");

    await _linkTripExpenseDocument({
      expenseId,
      tripId: tripState.activeTripId,
      documentId,
      relationType
    });

    toastOk("Document lié.");
    modal.close();
    await _openTripExpenseDocumentsModal(expenseId);
  }catch(e){
    toastWarn(e?.message || String(e));
  }
});

root.querySelector("[data-trip-doc-upload-btn]")?.addEventListener("click", () => {
  root.querySelector("#trip-doc-upload-input")?.click();
});

root.querySelector("#trip-doc-upload-input")?.addEventListener("change", async (ev) => {
  try{
    const file = ev.target.files?.[0];
    if(!file) return;

    const relationType = root.querySelector("#trip-doc-upload-relation")?.value || "receipt";

await _uploadTripExpenseDocumentFile(expenseId, file, relationType);

    toastOk("Document ajouté et lié.");
    modal.close();
    await _openTripExpenseDocumentsModal(expenseId);
  }catch(e){
    toastWarn(e?.message || String(e));
  }
});

  root.querySelectorAll("[data-open-trip-doc]").forEach(btn => {
    btn.onclick = async () => {
      try {
        const id = btn.getAttribute("data-open-trip-doc");
        const link = links.find(x => String(x.document_id) === String(id));
        if (!link?.document) return;

        await _openTripDocument(link.document);
      } catch (e) {
        toastWarn(e?.message || String(e));
      }
    };
  });

  root.querySelectorAll("[data-unlink-trip-doc]").forEach(btn => {
    btn.onclick = async () => {
      try {
        const linkId = btn.getAttribute("data-unlink-trip-doc");

        await _unlinkTripExpenseDocument(linkId);

        toastOk("Document délié.");

        modal?.close?.();

        await _openTripExpenseDocumentsModal(expenseId);
      } catch (e) {
        toastWarn(e?.message || String(e));
      }
    };
  });

  root.querySelectorAll("[data-link-trip-doc]").forEach(btn => {
    btn.onclick = async () => {
      try {
        const docId = btn.getAttribute("data-link-trip-doc");

        const select = root.querySelector(
          `[data-trip-doc-rel="${docId}"]`
        );

        const relationType = select?.value || "receipt";

        await _linkTripExpenseDocument({
          expenseId,
          tripId: tripState.activeTripId,
          documentId: docId,
          relationType,
        });

        toastOk("Document lié.");

        modal?.close?.();

        await _openTripExpenseDocumentsModal(expenseId);
      } catch (e) {
        toastWarn(e?.message || String(e));
      }
    };
  });
}

function _walletNameById(walletId) {
  return (state.wallets || []).find(w => w.id === walletId)?.name || null;
}

function _tripExpenseSubcategoryOptionsHtml(categoryName, selectedValue) {
  const category = String(categoryName || '').trim();
  if (!category) return '<option value="">Aucune</option>';
  const rows = (typeof getCategorySubcategories === 'function') ? getCategorySubcategories(category) : [];
  const selected = String(selectedValue || '').trim();
  const options = ['<option value="">Aucune</option>'];
  for (const row of rows) {
    const name = String(row?.name || '').trim();
    if (!name) continue;
    const sel = name === selected ? ' selected' : '';
    options.push(`<option value="${escapeHTML(name)}"${sel}>${escapeHTML(name)}</option>`);
  }
  if (selected && !rows.some((row) => String(row?.name || '').trim().toLowerCase() === selected.toLowerCase())) {
    options.push(`<option value="${escapeHTML(selected)}" selected>${escapeHTML(selected)}</option>`);
  }
  return options.join('');
}

function _tripBindExpenseSubcategoryUi(initialValue) {
  const categoryEl = _el('trip-exp-category');
  const subcategoryEl = _el('trip-exp-subcategory');
  if (!categoryEl || !subcategoryEl) return;
  const render = (selectedValue) => {
    subcategoryEl.innerHTML = _tripExpenseSubcategoryOptionsHtml(categoryEl.value, selectedValue);
    subcategoryEl.disabled = !String(categoryEl.value || '').trim();
    subcategoryEl.value = selectedValue || '';
  };
  render(initialValue || '');
  categoryEl.onchange = () => render('');
}

function _ensureExpenseDetailModal() {
  if (!window.UI?.createModal) throw new Error("Composant de fenetre indisponible.");
  const handle = window.UI.createModal({
    id: "tripExpenseDetailModal",
    size: "lg",
    panelClass: "tb-trip-shared-modal tb-trip-detail-modal",
    title: "Détail dépense",
    contentHTML: '<div class="muted" id="tripExpDetailMeta"></div><div id="tripExpDetailBody" class="tb-trip-detail-body"></div>',
    actionsHTML: '<button id="tripExpDetailOk" class="btn" type="button">Fermer</button>',
    closeLabel: "Fermer",
    onClose(){ _expDetailModalState = null; }
  });
  const modal = handle.root;
  modal.querySelector("#tripExpDetailOk").onclick = () => handle.close();
  return modal;
}

function _tripAuditSupportHref(ex, issues) {
  const version = String(window.TB_VERSION || window.__TB_BUILD || "dev");
  const subject = `[TravelBudget ${version}] Audit Trip`;
  const diagnostics = (issues || []).map((issue) => {
    const tx = issue?.transactionId ? ` / tx ${issue.transactionId}` : "";
    return `- ${issue?.type || "link_issue"}${tx}`;
  }).join("\n");
  const body = `Bonjour,\n\nJe souhaite faire verifier un lien Trip / Transactions.\nDepense : ${ex?.label || "—"}\nDate : ${ex?.date || "—"}\nIdentifiant : ${ex?.id || "—"}\n\nDiagnostic :\n${diagnostics || "indisponible"}`;
  return `mailto:seb.pecoud.icoges@gmail.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

async function _bindExpenseDisputePanel({ host, ex, shares, payer }) {
  const view = window.UI?.tripExpenseDetailView;
  if (!TRIP_SHARE_DISPUTES_ENABLED || !_webTripPilot() || !view?.renderTripDisputePanel || !host) return;
  const uid = sbUser?.id || sbUser?.user?.id;
  const tripId = tripState.activeTripId;
  const current = () => _expDetailModalState?.expenseId === ex.id &&
    tripState.activeTripId === tripId && (sbUser?.id || sbUser?.user?.id) === uid;
  const role = tripState.myRole;
  const myIds = new Set(tripState.members.filter(m => m.authUserId === uid).map(m => m.id));
  const canOpen = !!payer?.authUserId && payer.authUserId !== uid &&
    ["owner","member"].includes(role) && _normalizeTripEntryKind(ex.kind) === "expense" &&
    _payerStatusForActiveExpense(ex.id) !== "pending" &&
    !tripState.trips?.find(t=>t.id===tripId)?.closed_at &&
    shares.some(s=>myIds.has(s.memberId) && Number(s.shareAmount)>0);
  const repo = _tripRepository();
  const lang = String(window.tbGetLang?.() || "fr");
  const tr = (fr,en,es) => lang.startsWith("es") ? es : lang.startsWith("en") ? en : fr;
  const refresh = async () => {
    const cases = await repo.loadDisputes({ tripId, expenseId:ex.id });
    if (!current()) return;
    host.innerHTML = view.renderTripDisputePanel({ cases,canOpen,lang,escapeHTML });
    const transact = async (button,key,action) => {
      if (!current() || !uid || button.disabled) return;
      button.disabled = true;
      const storageKey = "tb-trip-dispute:" + uid + ":" + key;
      try {
        const requestId = localStorage.getItem(storageKey) || crypto.randomUUID();
        localStorage.setItem(storageKey,requestId);
        await action(requestId);
        localStorage.removeItem(storageKey);
        await refresh();
        // The next list refresh updates the badge; no financial refresh needed.
      } catch (err) {
        if (!current()) return;
        if (/^(22|23|42)/.test(String(err?.code || ""))) {
          try { localStorage.removeItem(storageKey); } catch (_) {}
        }
        const feedback = host.querySelector("[data-trip-dispute-feedback]");
        if (feedback) feedback.textContent = tr("Action non confirmée. Vérifie puis réessaie.","Action not confirmed. Check and retry.","Acción no confirmada. Comprueba y vuelve a intentarlo.");
      } finally { button.disabled = false; }
    };
    const form = host.querySelector("[data-trip-dispute-form]");
    if (form) form.onsubmit = (event) => {
      event.preventDefault();
      const reason = form.querySelector("textarea").value.trim();
      if (reason) void transact(form.querySelector("button"),"open:"+ex.id,requestId=>repo.openDispute({expenseId:ex.id,requestId,reason}));
    };
    for (const button of host.querySelectorAll("[data-trip-dispute-action]")) {
      button.onclick = () => {
        const { caseId, tripDisputeAction:action } = button.dataset;
        if (action === "complete" && !confirm(tr("La correction manuelle a bien été faite ? Ce bouton ne change aucun montant.",
          "Has the manual correction been made? This button does not change any amount.",
          "¿Ya hiciste la corrección manual? Este botón no cambia ningún importe."))) return;
        void transact(button,"reply:"+caseId+":"+action,requestId=>repo.replyToDispute({caseId,requestId,action}));
      };
    }
  };
  try { await refresh(); } catch (_) {
    if (current()) host.textContent = tr("Contestation indisponible pour l’instant.","Disputes are unavailable for now.","Reclamaciones no disponibles por ahora.");
  }
}

async function _openExpenseDetailModal({ ex, shares, members }) {
  const modal = _ensureExpenseDetailModal();
  _expDetailModalState = { expenseId: ex?.id || null };

  const payer = members.find(m => m.id === ex.paidByMemberId) || null;
  const payerName = payer ? payer.name : "—";

  modal.querySelector("#tripExpDetailMeta").textContent = `${ex.date || "—"} • payé par ${payerName}`.trim();
  modal.querySelector("#tripExpDetailBody").innerHTML = `<div class="muted">Chargement du détail…</div>`;

  const audit = await _fetchExpenseAuditDetails(ex?.id);
  if (!_expDetailModalState || _expDetailModalState.expenseId !== ex?.id) return;

  const localLinkIssues = (tripState.linkIssues || []).filter((issue) => String(issue?.expenseId || "") === String(ex?.id || ""));
  const body = window.UI?.tripExpenseDetailView?.renderTripExpenseDetailContent?.({
    ex,
    shares,
    members,
    audit,
    linkIssues: localLinkIssues,
    walletNameById: _walletNameById,
    formatMoney: _fmtMoney,
    round2: _round2,
    translate: _tripT,
    escapeHTML,
    supportHref: _tripAuditSupportHref(ex, localLinkIssues),
  }) || `<div class="muted">Détail indisponible.</div>`;
  const bodyEl = modal.querySelector("#tripExpDetailBody");
  bodyEl.innerHTML = body;
  if (TRIP_SHARE_DISPUTES_ENABLED && _webTripPilot()) {
    const disputes = document.createElement("div");
    bodyEl.prepend(disputes);
    void _bindExpenseDisputePanel({host:disputes,ex,shares,payer});
  }
  bodyEl.querySelectorAll("[data-trip-detail-open-tx]").forEach((button) => {
    button.onclick = () => {
      const id = button.getAttribute("data-trip-detail-open-tx");
      if (id && typeof window.tbOpenTransactionFromTrip === "function") window.tbOpenTransactionFromTrip(id);
    };
  });
  const repairButton = bodyEl.querySelector("[data-trip-detail-repair]");
  if (repairButton) repairButton.onclick = async () => {
    try {
      modal.querySelector("#tripExpDetailOk")?.click();
      await _beginEditExpense(ex?.id);
      setTimeout(() => { try { _el("trip-exp-label")?.focus(); } catch (_) {} }, 50);
      toastOk("Fenêtre de réparation ouverte.");
    } catch (error) {
      toastWarn(error?.message || String(error));
    }
  };
}


async function _cancelSettlementEvent(settlementEventId) {
  if (!settlementEventId) throw new Error("Règlement introuvable.");
  await _tripRepository().cancelSettlement({ eventId: settlementEventId });
}

async function _persistSettlement(wallet = null) {
  const model = _settleModalState;
  if (!model) throw new Error("Aucun règlement en cours.");
  if (model.pending) return model.pending;
  if (model.saved) return;
  // Freeze the request for retries; a lost response must not create a new intent.
  if (!model.request) model.request = {
    p_event_id: crypto.randomUUID(),
    ...window.Core.tripRules.buildTripSettlementRpcArgs({
      tripId: tripState.activeTripId,
      fromMemberId: model.fromId,
      toMemberId: model.toId,
      currency: model.currency,
      amount: wallet ? (wallet.walletCurrency === model.currency ? wallet.walletAmount : wallet.tripAmount) : model.amount,
    }),
    p_wallet_id: wallet?.walletId || null,
    p_wallet_currency: wallet?.walletCurrency || null,
    p_wallet_amount: wallet ? _round2(wallet.walletAmount) : null,
    p_date: wallet ? _isoToday() : null,
    p_fx: wallet ? _rpcFxSnapshotArgs(_isoToday(), wallet.walletCurrency) : {},
  };
  const controls = [...(document.querySelectorAll('#tripSettleModal button, #tripSettleModal input, #tripSettleModal select') || [])];
  controls.forEach(control => { control.disabled = true; });
  model.pending = (async () => {
    await _tripRepository().applySettlement({ args: model.request });
    model.saved = true;
    // Persistence succeeded: a refresh failure must never invite a second payment.
    try {
      if (typeof window.tbAfterMutationRefresh === 'function') {
        await window.tbAfterMutationRefresh('trip:settlement', { trip: true });
      } else if (typeof window.__tripRefresh === 'function') {
        await window.__tripRefresh({ activeOnly: true, refreshNet: true });
        window.tbRequestRenderAll?.("trip:settlement");
      }
    } catch (error) {
      console.warn('[Trip] settlement saved; refresh failed', error);
      toastWarn('Règlement enregistré. Actualise la page pour mettre les soldes à jour.');
    }
  })().finally(() => {
    model.pending = null;
    controls.forEach(control => { control.disabled = false; });
  });
  return model.pending;
}

async function _persistSettlementEventOnly() {
  return _persistSettlement();
}

async function _persistSettlementWithWallet(wallet) {
  return _persistSettlement(wallet);
}

  let pendingOwnNamePrompt = null;
  function _ownTripNameMember() {
    const uid = sbUser?.id;
    const trip = tripState.trips.find(t=>t.id===tripState.activeTripId);
    return uid && trip && !trip.closed_at
      ? tripState.members.find(m=>m.authUserId===uid) : null;
  }

  function _openOwnTripNameDialog() {
    const member = _ownTripNameMember();
    const uid = sbUser?.id, tripId = tripState.activeTripId;
    if (!member || document.querySelector(".tb-trip-self-name[open]")) return;
    const modal = document.createElement("dialog");
    const tx = key=>escapeHTML(_tripT(key));
    modal.className = "card tb-trip-self-name";
    modal.setAttribute("aria-labelledby","trip-self-name-title");
    modal.innerHTML = `<form>
      <h2 id="trip-self-name-title">${tx("trip.member.rename_self")}</h2>
      <p class="muted">${tx("trip.member.rename_self_hint")}</p>
      <label for="trip-self-name-input">${tx("trip.member.name")}</label>
      <input id="trip-self-name-input" required maxlength="120" autocomplete="off">
      <p role="alert" data-name-error></p>
      <div class="trip-help-card-actions"><button class="btn" type="button" data-cancel>${tx("documents.action.cancel")}</button>
      <button class="btn primary" type="submit">${tx("documents.action.save")}</button></div>
    </form>`;
    document.body.appendChild(modal);
    const input = modal.querySelector("input"), form = modal.querySelector("form");
    const submit = form.querySelector('[type="submit"]'), cancel = form.querySelector("[data-cancel]");
    const feedback = form.querySelector("[data-name-error]");
    input.value = member.name || "";
    modal.addEventListener("close",()=>modal.remove(),{once:true});
    modal.addEventListener("cancel",ev=>{ if (submit.disabled) ev.preventDefault(); });
    cancel.onclick = ()=>modal.close();
    form.onsubmit = async event => {
      event.preventDefault();
      const name = input.value.trim();
      if (!name) { feedback.textContent=_tripT("trip.member.rename_self_required"); input.focus(); return; }
      if (name === member.name) { modal.close(); return; }
      const stillMine = () => sbUser?.id === uid && tripState.activeTripId === tripId && _ownTripNameMember()?.id === member.id;
      if (!stillMine() || submit.disabled) return;
      submit.disabled = cancel.disabled = true;
      try {
        const saved = await _tripRepository().renameOwnMember({
          tripId,memberId:member.id,name,
        });
        if (!saved) throw new Error("Name update not confirmed");
        modal.close();
        if (!stillMine()) return;
        member.name = name;
        await _renderUI();
        toastOk(_tripT("trip.member.rename_self_saved"));
      } catch (_) {
        feedback.textContent=_tripT("trip.member.rename_self_failed");
      } finally { submit.disabled = cancel.disabled = false; }
    };
    modal.showModal();
    input.focus();
    input.select();
  }

  async function _createTrip(name) {
    const uid = await _ensureSession();
    const baseCur = state?.period?.baseCurrency || "THB";
    const result = await _tripRepository().createTrip({
      tables: _tripRepositoryTables(),
      userId: uid,
      name,
      baseCurrency: baseCur,
      email: sbUser?.email || window.sbUser?.email || null,
    });
    if (result.defaultMemberError) console.warn("[Trip] default member insert failed (non-blocking):", result.defaultMemberError);
    _setActiveTripId(result.trip.id);
    return result.trip.id;
  }

  async function _deleteTrip(tripId) {
    await _ensureSession();
    await _tripRepository().deleteTrip({ tripId });

    if (tripState.activeTripId === tripId) tripState.activeTripId = null;
  }

  async function _addMember(name, email) {
    const uid = await _ensureSession();
    const tripId = tripState.activeTripId;
    if (!tripId) return;

    const cleanName = String(name || "").trim();
    if (!cleanName) throw new Error("Nom requis.");

    const cleanEmail = String(email || "").trim();
    if (cleanEmail) {
      if (!_isTripEmail(cleanEmail)) throw new Error(_tripT("trip.invite.email_invalid"));
      const { error } = await sb.rpc("trip_add_member_with_invite_v1", {
        p_trip_id: tripId, p_name: cleanName, p_email: cleanEmail,
      });
      if (error) throw error;
      return true;
    }
    await _tripRepository().addMember({
      table: TB_CONST.TABLES.trip_members,
      tripId,
      userId: uid,
      name: cleanName,
      email: null,
    });
    return false;
  }

  async function _deleteMember(memberId) {
    await _ensureSession();
    const tripId = tripState.activeTripId;
    if (!tripId) return;

    // Block deletion if the member is referenced by an expense payer or any share.
    const usedAsPayer = (tripState.expenses || []).some(e => e.paidByMemberId === memberId);
    const usedInShares = (tripState.shares || []).some(s => s.memberId === memberId);
    if (usedAsPayer || usedInShares) {
      toastWarn("Impossible de supprimer ce participant : il est lié à des dépenses (payeur et/ou parts). Réassigne ou supprime d'abord les dépenses concernées.");
      return;
    }

    await _tripRepository().deleteMember({ table: TB_CONST.TABLES.trip_members, tripId, memberId });
  }

  async function _renameMember(memberId, newName) {
    await _ensureSession();
    const tripId = tripState.activeTripId;
    if (!tripId) return;
    const name = String(newName || "").trim();
    if (!name) throw new Error("Nom invalide.");

    await _tripRepository().renameMember({ table: TB_CONST.TABLES.trip_members, tripId, memberId, name });
  }
  
  async function _expenseHasBudgetLinks(expenseId) {
    const id = String(expenseId || "");
    if (!id || id.startsWith("local_trip_exp_")) return false;
    if ((tripState.budgetLinks || []).some((row) => String(row?.expenseId || "") === id && row?.transactionId)) return true;
    return false;
  }

  function _expenseIsWalletLinked(ex) {
    return !!(ex && ex.transactionId);
  }

  async function _expenseIsEditLocked(ex) {
    if (!ex?.id) return false;
    if (_expenseIsWalletLinked(ex)) return true;
    return await _expenseHasBudgetLinks(ex.id);
  }

  async function _buildEditDraftForExpense(expenseId) {
    const ex = (tripState.expenses || []).find(x => x.id === expenseId);
    if (!ex) return null;
    const shares = (tripState.shares || []).filter(s => s.expenseId === expenseId);
    const amounts = {};
    shares.forEach(s => { amounts[s.memberId] = Number(s.shareAmount || 0); });
    const me = (tripState.members || []).find(m => m.isMe);
    const myShare = me ? Number(amounts[me.id] || 0) : 0;
    const localShareLink = (tripState.budgetLinks || []).find(link =>
      link.expenseId === expenseId && link.memberId === me?.id);
    let budgetTx = localShareLink?.transactionId
      ? (state?.transactions || []).find(tx => tx.id === localShareLink.transactionId)
      : null;

    let walletId = "";
    let category = ex.category || "Autre";
    let subcategory = ex.subcategory || "";
    let outOfBudget = false;
    let budgetDateStart = ex.budgetDateStart || ex.date || _isoToday();
    let budgetDateEnd = ex.budgetDateEnd || budgetDateStart || ex.date || _isoToday();
    const localTx = ex.transactionId
      ? (Array.isArray(state?.transactions) ? state.transactions : []).find((tx) => String(tx?.id || "") === String(ex.transactionId))
      : null;
    if (localTx) {
      walletId = localTx.walletId || localTx.wallet_id || walletId;
      category = localTx.category || category;
      subcategory = localTx.subcategory || subcategory;
      budgetDateStart = localTx.budgetDateStart || localTx.budget_date_start || budgetDateStart;
      budgetDateEnd = localTx.budgetDateEnd || localTx.budget_date_end || budgetDateEnd;
    }
    const offline = (typeof window.tbIsOfflineMode === "function" && window.tbIsOfflineMode())
      || (typeof navigator !== "undefined" && navigator.onLine === false);
    try {
      const audit = offline ? null : await _fetchExpenseAuditDetails(expenseId);
      budgetTx = (audit?.myShareLink ? audit.budgetTransactionsById.get(audit.myShareLink.transactionId) : null) || budgetTx;
      // Only a payment entirely owed by the current payer can also be their budget share.
      if (!budgetTx && me?.id === ex.paidByMemberId && myShare > 0 && Math.abs(myShare - Number(ex.amount)) < 0.005) budgetTx = audit?.walletTransaction || localTx;
      const tx = budgetTx;
      if (tx) {
        walletId = tx.walletId || "";
        category = tx.category || category;
        subcategory = tx.subcategory || subcategory;
        budgetDateStart = tx.budgetDateStart || budgetDateStart;
        budgetDateEnd = tx.budgetDateEnd || budgetDateEnd;
      }
    } catch (_) {}

    if (!budgetTx && me?.id === ex.paidByMemberId && myShare > 0 && Math.abs(myShare - Number(ex.amount)) < 0.005) budgetTx = localTx;
    if (!budgetTx && myShare > 0 && (ex.transactionId || localShareLink)) {
      throw new Error("Impossible de vérifier ta part Budget. Rétablis la connexion puis réessaie.");
    }
    if (budgetTx) outOfBudget = (budgetTx.outOfBudget ?? budgetTx.out_of_budget) === true;

    return {
      expenseId: ex.id,
      kind: _normalizeTripEntryKind(ex.kind),
      incomeSource: _normalizeTripIncomeSource(ex.incomeSource || ex.income_source),
      incomeDueBack: _tripIncomeDueBack(ex.incomeDueBack ?? ex.income_due_back),
      date: ex.date || _isoToday(),
      label: ex.label || "",
      amount: Number(ex.amount || 0),
      currency: ex.currency || (state?.period?.baseCurrency || "EUR"),
      paidByMemberId: ex.paidByMemberId || "",
      walletId,
      category,
      subcategory,
      budgetDateStart,
      budgetDateEnd,
      outOfBudget,
      split: {
        mode: "amount",
        percents: {},
        amounts,
      },
    };
  }

  async function _beginEditExpense(expenseId) {
    const ex = (tripState.expenses || []).find(x => x.id === expenseId);
    if (!ex) throw new Error("Dépense introuvable.");

    const draft = await _buildEditDraftForExpense(expenseId);
    tripState.editingExpenseId = expenseId;
    tripState.editingExpenseDraft = draft;
    await _renderUI();
  }

  async function _cancelEditExpense() {
    tripState.editingExpenseId = null;
    tripState.editingExpenseDraft = null;
    await _renderUI();
  }

  function _isTripViewActive() {
    try {
      if (typeof activeView === "string") return activeView === "trip";
      if (typeof window !== "undefined" && typeof window.activeView === "string") return window.activeView === "trip";
    } catch (_) {}
    return false;
  }

  function _sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms || 0));
  }

  function _tripMutationLooksSettled(meta) {
    const expenses = Array.isArray(tripState?.expenses) ? tripState.expenses : [];
    if (meta?.expectDeletedExpenseId) {
      return !expenses.some(ex => ex && ex.id === meta.expectDeletedExpenseId);
    }
    if (meta?.expectExpenseId) {
      return expenses.some(ex => ex && ex.id === meta.expectExpenseId);
    }
    return true;
  }

  async function _reloadActiveTripDataWithRetry(meta) {
    const attempts = [0, 120, 260, 420];
    let lastErr = null;
    for (let i = 0; i < attempts.length; i++) {
      if (attempts[i] > 0) await _sleep(attempts[i]);
      try {
        await _loadActiveData();
        if (_tripMutationLooksSettled(meta) || i === attempts.length - 1) {
          await _renderUI();
          return;
        }
      } catch (e) {
        lastErr = e;
        if (i === attempts.length - 1) throw e;
      }
    }
    if (lastErr) throw lastErr;
    await _renderUI();
  }

  async function _refreshAfterTripMutation(reason, meta) {
    try { if (typeof window.tbBusyStart === "function") window.tbBusyStart("Mise à jour en cours…"); } catch (_) {}
    try {
      if (typeof refreshFromServer === "function") {
        await refreshFromServer({ skipRender: _isTripViewActive() });
      }

      // Keep financial widgets (wallet + KPI) in sync even outside dashboard.
      try {
        if (typeof window.tbRefreshFinancialState === "function") {
          window.tbRefreshFinancialState(reason || "tripMutation", { cashflow: false });
        } else {
          if (typeof renderWallets === "function") renderWallets();
          if (typeof renderKPI === "function") renderKPI();
        }
      } catch (_) {}

      if (_isTripViewActive()) {
        await _reloadActiveTripDataWithRetry(meta || null);
      } else if (typeof window.__tripRefresh === "function") {
        await window.__tripRefresh({ activeOnly: true });
      }
    } finally {
      try { if (typeof window.tbBusyEnd === "function") window.tbBusyEnd(); } catch (_) {}
    }
  }
  async function _updateExpense({ expenseId, kind, incomeSource, incomeDueBack, date, label, amount, currency, paidByMemberId, walletId, category, subcategory, budgetDateStart, budgetDateEnd, outOfBudget, split }) {
    await _ensureSession();
    const tripId = tripState.activeTripId;
    if (!tripId || !expenseId) throw new Error("Édition invalide.");

    const members = tripState.members || [];
    if (!members.length) throw new Error("Ajoute au moins un participant.");

    const amt = Number(amount);
    if (!date || !isFinite(amt) || amt <= 0) throw new Error("Date et montant (>0) requis.");
    if (!paidByMemberId) throw new Error("Sélectionne qui a payé.");

    const currentEx = (tripState.expenses || []).find(x => x.id === expenseId);
    if (!currentEx) throw new Error("Dépense introuvable.");

    const input = _normalizeTripExpenseForMutation({ expenseId, kind, incomeSource, incomeDueBack, date, label, amount, currency, paidByMemberId, walletId, category, subcategory, budgetDateStart, budgetDateEnd, outOfBudget });
    const payer = members.find(m => m.id === input.paidByMemberId) || null;
    const me = members.find(m => m.isMe) || null;
    const wallet = input.walletId ? findWallet(input.walletId) : null;
    const parts = _computeSplitParts(amt, members, split);
    _validateTripExpenseForMutation({ input, members, parts, payer, wallet });

    const personal = me ? Number(parts[members.indexOf(me)] || 0) : 0;
    const needsWallet = payer?.isMe || personal > 0;
    const budgetWallet = needsWallet
      ? wallet || _activeWallets().find(w => String(w.currency || '').toUpperCase() === input.currency)
      : null;
    if (needsWallet && (!budgetWallet || String(budgetWallet.currency || '').toUpperCase() !== input.currency)) {
      throw new Error(`Choisis un wallet en ${input.currency} pour enregistrer le paiement ou ta quote-part.`);
    }
    const { data: updatedExpenseId, error } = await sb.rpc('trip_edit_expense_atomic_v1', {
      p_trip_id: tripId,
      p_payload: _buildTripExpenseRpcPayload({ input, members, parts }),
      p_member_id: me?.id || null,
      p_wallet_id: budgetWallet?.id || null,
      p_out_of_budget: !!input.outOfBudget,
      p_fx: budgetWallet ? _rpcFxSnapshotArgs(input.date, input.currency) : {},
    });
    if (error) throw error;
    if (updatedExpenseId !== expenseId) throw new Error("Modification Trip non confirmée.");
    if (input.kind !== "income") await _requestPayerApprovalIfNeeded(updatedExpenseId, paidByMemberId);

    tripState.editingExpenseId = null;
    tripState.editingExpenseDraft = null;
    return updatedExpenseId;
  }

  async function _addExpense({ kind, incomeSource, incomeDueBack, date, label, amount, currency, paidByMemberId, walletId, category, subcategory, budgetDateStart, budgetDateEnd, outOfBudget, split, skipDuplicateCheck }) {
  const uid = await _ensureSession();
  const tripId = tripState.activeTripId;
  if (!tripId) return;

  const members = tripState.members;
  if (!members.length) throw new Error("Ajoute au moins un participant.");

  const amt = Number(amount);
  if (!date || !isFinite(amt) || amt <= 0) throw new Error("Date et montant (>0) requis.");
  if (!paidByMemberId) throw new Error("Sélectionne qui a payé.");

  const input = _normalizeTripExpenseForMutation({ kind, incomeSource, incomeDueBack, date, label, amount, currency, paidByMemberId, walletId, category, subcategory, budgetDateStart, budgetDateEnd, outOfBudget });
  label = input.label;
  const entryKind = input.kind;
  const cur = _normalizeCurrency(currency);
  const payer = members.find(m => m.id === paidByMemberId) || null;
  const paidByMe = !!payer?.isMe;

  // If paid by me, ensure we can record it into the Budget system (wallet + category).
  const cat = (category || "Autre");
  const subcat = String(subcategory || "").trim() || null;
  const out = !!outOfBudget;
  const budgetStart = budgetDateStart || date;
  const budgetEnd = budgetDateEnd || budgetStart || date;

  if (paidByMe) {
    if (!walletId) throw new Error("Choisis une wallet (pour décompter le paiement).");
    const w = findWallet(walletId);
    const core = window.Core?.tripRules;
    if (core?.canUseTripWalletForExpense) {
      const walletValidation = core.canUseTripWalletForExpense({
        wallet: w,
        userId: sbUser?.id || window.sbUser?.id || null,
        travelId: state?.activeTravelId || null,
        currency: cur,
      });
      if (!walletValidation.ok) throw new Error(walletValidation.reason || "Wallet invalide.");
    } else {
      if (!w) throw new Error("Wallet invalide.");
      if (String(w.currency || "").toUpperCase() !== cur) {
        throw new Error(`Devise wallet (${w.currency}) différente de la dépense (${cur}). Choisis une wallet dans la même devise (conversion FX non implémentée).`);
      }
    }

    // Duplicate control: if a matching Budget transaction exists, propose linking instead of creating a new one.
      // Duplicate control: if a matching Budget transaction exists, propose linking instead of creating a new one.
      let selectedExistingTransaction = false;
      if (!skipDuplicateCheck) {
      try {
        const matches = await _findMatchingTransactions({ date, amount: amt, currency: cur, kind: entryKind });
        if (matches.length) {
          const m0 = await _chooseMatchingTransaction(matches, {
            date,
            amount: amt,
            currency: cur
        });
          if (m0) {
            selectedExistingTransaction = true;
            // Create trip expense first, then link.
            // Create trip expense + shares atomically (DB-first V8.1)
            const memberIds = members.map(m => m.id);
            const parts = _computeSplitParts(amt, members, split);
            _validateTripExpenseForMutation({ input, members, parts, payer, wallet: input.walletId ? findWallet(input.walletId) : null });

            const payloadExp = _buildTripExpenseRpcPayload({ input, members, parts });

            const expId = await _applyTripExpense(tripId, payloadExp);
            await _persistTripExpenseKind(expId, input);
            const ex = await _tripRepository().getExpenseById({ table: TB_CONST.TABLES.trip_expenses, expenseId: expId });

            await _linkExpenseToTransaction(ex.id, m0.id);

            // Determine "my share" for this expense (used to avoid double-counting budget vs cashflow).
            const meMember0 = members.find(mm => mm.isMe) || null;
            const myIdx0 = meMember0 ? members.findIndex(mm => mm.id === meMember0.id) : -1;
            const myShare = (myIdx0 >= 0 ? (parts[myIdx0] ?? 0) : 0);

            // V4.1.2 fix: if we linked to an existing FULL payment transaction for a SHARED expense,

             // exclude that payment from budget allocations (wallet cashflow remains via pay_now=true).
             // Otherwise the payer sees both the full payment and their consumption share in the budget.
             try {
               if (isFinite(myShare) && myShare > 0 && Math.abs(myShare - amt) >= 0.005) {
                 const looksLikePayment2 = (m0 && m0.pay_now === true && Math.abs(Number(m0.amount) - amt) < 0.005);
                 const budgetPatch = window.Core?.tripRules?.linkedTripPaymentBudgetPatch?.({
                   paymentAmount: m0?.amount,
                   personalShare: myShare,
                   payNow: m0?.pay_now === true,
                 }) || { out_of_budget: true, affects_budget: false };
                 if (looksLikePayment2 && (m0.out_of_budget !== true || m0.affects_budget !== false)) {
                   await sb.from(TB_CONST.TABLES.transactions).update(budgetPatch).eq("id", m0.id);
                 }
               }
             } catch (e) {
               console.warn("[Trip] V4.2 could not mark linked payment as out_of_budget", e);
             }


            // Budget integration for duplicate-linking case:
            // - If this was a shared expense, ensure YOUR consumption share exists in Budget and is linked (trip_expense_budget_links)
            try {
              const me = members.find(m => m.isMe) || null;
              const memberIds = members.map(m => m.id);
              const parts2 = _computeSplitParts(amt, members, split);
              const myIdx = me ? memberIds.indexOf(me.id) : -1;
              const myShare2 = (myIdx >= 0) ? Number(parts2[myIdx] ?? 0) : NaN;

              if (me && isFinite(myShare2) && myShare2 > 0) {
                const existingLink = await _getShareBudgetLink(ex.id, me.id);
                if (!existingLink) {
                  // If linked transaction looks like the payment (full amount, pay_now=true), create the share tx (pay_now=false) for budget.
                  const looksLikePayment = (m0 && m0.pay_now === true && Math.abs(Number(m0.amount) - amt) < 0.005);
                  const looksLikeShare = (m0 && m0.pay_now === false && Math.abs(Number(m0.amount) - myShare2) < 0.005);

                  if (Math.abs(myShare2 - amt) < 0.005) {
                    // full share, nothing else to do
                  } else if (looksLikeShare) {
                    await _linkShareToTransaction({ expenseId: ex.id, memberId: me.id, transactionId: m0.id });
                  } else if (looksLikePayment) {
                    const consLabel = _tripBudgetLabel(label, entryKind, "share");
                    const { error: rpcErrB } = await _rpcApplyTransactionV2(sb, {
                      p_user_id: uid,
                      p_wallet_id: walletId,
                      p_type: _tripBudgetTxType(entryKind),
                      p_label: consLabel,
                      p_amount: myShare2,
                      p_currency: cur,
                      p_date_start: date,
                      p_date_end: date,
                      p_budget_date_start: budgetStart,
                      p_budget_date_end: budgetEnd,
                      p_category: cat,
                      p_subcategory: subcat,
                      p_pay_now: false,
                      p_out_of_budget: out,
                      p_night_covered: false,
                      p_affects_budget: !out,
                      p_trip_expense_id: null,
                      p_trip_share_link_id: null,
                      ..._rpcFxSnapshotArgs(date, cur)
                    });
                    if (rpcErrB) throw rpcErrB;

                    const { data: txRowsB, error: txErrB } = await sb
                      .from(TB_CONST.TABLES.transactions)
                      .select("id,travel_id,period_id")
                      .eq("wallet_id", walletId)
                      .eq("type", _tripBudgetTxType(entryKind))
                      .eq("amount", myShare2)
                      .eq("currency", cur)
                      .eq("category", cat)
                      .eq("label", consLabel)
                      .eq("date_start", date)
                      .eq("date_end", date)
                      .eq("pay_now", false)
                      .eq("out_of_budget", out)
                      .is("trip_expense_id", null)
                      .order("created_at", { ascending: false })
                      .limit(1);
                    if (txErrB) throw txErrB;

                    const txB = txRowsB?.[0] || null;
                    if (txB) {
              await sb.from(TB_CONST.TABLES.transactions).update({ is_internal: true }).eq("id", txB.id);
                      const targetPeriodId = _findPeriodIdForDate(date);
                      const targetTravelId = _findTravelIdForDate(date);
          if (
            (targetTravelId && (!txB.travel_id || txB.travel_id !== targetTravelId)) ||
            (targetPeriodId && (!txB.period_id || txB.period_id !== targetPeriodId))
          ) {
            await sb
              .from(TB_CONST.TABLES.transactions)
              .update({
                travel_id: targetTravelId || txB.travel_id || null,
                period_id: targetPeriodId || txB.period_id || null
              })
              .eq("id", txB.id);
          }
                      await _linkShareToTransaction({ expenseId: ex.id, memberId: me.id, transactionId: txB.id });
                    }
                  } else {
                    toastWarn("[Trip] Lien fait, mais la transaction sélectionnée ne ressemble ni au paiement complet ni à ta part. Vérifie le cashflow et ajoute la transaction Budget de ta part si besoin.");
                  }
                }
              }
            } catch (e) {
              console.warn("[Trip] duplicate-link budget integration failed", e);
            }

            emitDataUpdated("trip:expense:link");
            await refreshFromServer();
            showView("trip");
            return;
          }
        }
      } catch (e) {
        if (selectedExistingTransaction) throw e;
        console.warn("Trip duplicate check failed:", e);
      }
      }
    }

    // 1) Create Trip expense + shares (DB-first V8.1)
    const memberIds = members.map(m => m.id);
    const parts = _computeSplitParts(amt, members, split);
    _validateTripExpenseForMutation({ input, members, parts, payer, wallet: input.walletId ? findWallet(input.walletId) : null });

    const payloadExp = _buildTripExpenseRpcPayload({ input, members, parts });

    const expId = await _applyTripExpense(tripId, payloadExp);
    await _persistTripExpenseKind(expId, input);
    const ex = await _tripRepository().getExpenseById({ table: TB_CONST.TABLES.trip_expenses, expenseId: expId });



    // 2) Budget integration
    if (paidByMe) {
      const w = findWallet(walletId);
      const targetPeriodId = _findPeriodIdForDate(date);

      const me = members.find(m => m.isMe) || null;
      const budgetFlow = window.Core?.tripRules?.decideTripExpenseBudgetFlow
        ? window.Core.tripRules.decideTripExpenseBudgetFlow({ amount: amt, members, shares: parts })
        : {
          myIdx: me ? memberIds.indexOf(me.id) : -1,
          myShare: me ? Number(parts[memberIds.indexOf(me.id)] ?? 0) : NaN,
          hasMyShare: me ? isFinite(Number(parts[memberIds.indexOf(me.id)] ?? 0)) && Number(parts[memberIds.indexOf(me.id)] ?? 0) > 0 : false,
          isFullShare: me ? isFinite(Number(parts[memberIds.indexOf(me.id)] ?? 0)) && Math.abs(Number(parts[memberIds.indexOf(me.id)] ?? 0) - amt) < 0.005 : false,
        };
      const myIdx = budgetFlow.myIdx;
      const myShare = Number(budgetFlow.myShare);

      // If I effectively pay 100% (solo / my share == total), we can record a single Budget expense.
      // Otherwise:
      //  - record a cashflow "advance" (pay_now=true, out_of_budget=true) to decrement the wallet
      //  - record my consumption share (pay_now=false) so budget/allocation reflects my real cost
      const isFullShare = !!budgetFlow.isFullShare;

      if (isFullShare) {
        const fullShareArgs = window.Core?.tripRules?.buildTripFullShareTransactionArgs
          ? window.Core.tripRules.buildTripFullShareTransactionArgs({ userId: uid, walletId, label, amount: amt, currency: cur, date, budgetDateStart: budgetStart, budgetDateEnd: budgetEnd, category: cat, subcategory: subcat, outOfBudget: out, kind: entryKind })
          : { p_user_id: uid, p_wallet_id: walletId, p_type: _tripBudgetTxType(entryKind), p_label: _tripBudgetLabel(label, entryKind, "full"), p_amount: amt, p_currency: cur, p_date_start: date, p_date_end: date, p_budget_date_start: budgetStart, p_budget_date_end: budgetEnd, p_category: cat, p_subcategory: subcat, p_pay_now: true, p_out_of_budget: out, p_night_covered: false, p_affects_budget: !out, p_trip_expense_id: null, p_trip_share_link_id: null };
        const { error: rpcErr } = await _rpcApplyTransactionV2(sb, {
          ...fullShareArgs,
          ..._rpcFxSnapshotArgs(date, cur)
        });
        if (rpcErr) throw rpcErr;

        const tx = await _findTripBudgetTransaction({ walletId, amount: amt, currency: cur, category: cat, label: fullShareArgs.p_label, date, payNow: true, outOfBudget: out, kind: entryKind });
        await _linkCreatedExpenseTransaction({ tx, expenseId: ex.id, date, targetPeriodId, missingMessage: "Budget tx created but not found for linking." });
      } else {
        if (!me) {
          toastWarn("[Trip] Impossible de déterminer ta part pour le budget (participant 'moi' manquant).");
        }

        // A) Cashflow advance (decrement wallet, NOT in budget)
        const advanceArgs = window.Core?.tripRules?.buildTripAdvanceTransactionArgs
          ? window.Core.tripRules.buildTripAdvanceTransactionArgs({ userId: uid, walletId, label, amount: amt, currency: cur, date, budgetDateStart: budgetStart, budgetDateEnd: budgetEnd, category: cat, subcategory: subcat, kind: entryKind })
          : { p_user_id: uid, p_wallet_id: walletId, p_type: _tripBudgetTxType(entryKind), p_label: _tripBudgetLabel(label, entryKind, "advance"), p_amount: amt, p_currency: cur, p_date_start: date, p_date_end: date, p_budget_date_start: budgetStart, p_budget_date_end: budgetEnd, p_category: cat, p_subcategory: subcat, p_pay_now: true, p_out_of_budget: true, p_night_covered: false, p_affects_budget: false, p_trip_expense_id: null, p_trip_share_link_id: null };
        const advanceLabel = advanceArgs.p_label;
        const { error: rpcErrA } = await _rpcApplyTransactionV2(sb, {
          ...advanceArgs,
          ..._rpcFxSnapshotArgs(date, cur)
        });
        if (rpcErrA) throw rpcErrA;

        const txA = await _findTripBudgetTransaction({ walletId, amount: amt, currency: cur, category: cat, label: advanceLabel, date, payNow: true, outOfBudget: true, kind: entryKind });
        await _linkCreatedExpenseTransaction({ tx: txA, expenseId: ex.id, date, targetPeriodId, missingMessage: "Advance tx created but not found for linking." });

        // B) My consumption share (budget/allocation, but pay_now=false so wallet isn't decremented twice)
        if (me && myIdx >= 0 && budgetFlow.hasMyShare) {
          const existing = await _getShareBudgetLink(ex.id, me.id);
          if (!existing) {
            const shareArgs = window.Core?.tripRules?.buildTripPersonalShareTransactionArgs
              ? window.Core.tripRules.buildTripPersonalShareTransactionArgs({ userId: uid, walletId, label, myShare, currency: cur, date, budgetDateStart: budgetStart, budgetDateEnd: budgetEnd, category: cat, subcategory: subcat, outOfBudget: out, kind: entryKind })
              : { p_user_id: uid, p_wallet_id: walletId, p_type: _tripBudgetTxType(entryKind), p_label: _tripBudgetLabel(label, entryKind, "share"), p_amount: myShare, p_currency: cur, p_date_start: date, p_date_end: date, p_budget_date_start: budgetStart, p_budget_date_end: budgetEnd, p_category: cat, p_subcategory: subcat, p_pay_now: false, p_out_of_budget: out, p_night_covered: false, p_affects_budget: !out, p_trip_expense_id: null, p_trip_share_link_id: null };
            const consLabel = shareArgs.p_label;
            const { error: rpcErrB } = await _rpcApplyTransactionV2(sb, {
              ...shareArgs,
              ..._rpcFxSnapshotArgs(date, cur)
            });
            if (rpcErrB) throw rpcErrB;

            const txB = await _findTripBudgetTransaction({ walletId, amount: myShare, currency: cur, category: cat, label: consLabel, date, payNow: false, outOfBudget: out, kind: entryKind });
            await _linkCreatedShareTransaction({ tx: txB, expenseId: ex.id, memberId: me.id, date, targetPeriodId });
          }
        }
      }
    } else {
      // Paid by someone else: optionally record MY share into Budget as an unpaid expense (pay_now=false).
      const me = members.find(m => m.isMe) || null;
      if (me) {
        const myIdx = memberIds.indexOf(me.id);
        const myShare = Number(parts[myIdx] ?? 0);
        if (isFinite(myShare) && myShare > 0) {
          // Avoid duplicates: if already linked for this expense+member, do nothing.
          const existing = await _getShareBudgetLink(ex.id, me.id);
          if (!existing) {
            // Choose wallet for accounting (must match currency). This will NOT decrement wallet when pay_now=false,
            // but WILL count in allocations/budget by date.
            let wId = walletId || null;
            let w = wId ? findWallet(wId) : null;
            if (!w) {
              w = _activeWallets().find(x => String(x.currency || "").toUpperCase() === cur) || null;
              wId = w?.id || null;
            }
            if (!wId || !w) {
              toastWarn(`[Trip] Aucune wallet en ${cur} : impossible d'enregistrer ta part au budget. Crée une wallet ${cur} ou active une conversion FX.`);
            } else if (String(w.currency || "").toUpperCase() !== cur) {
              toastWarn(`[Trip] Devise wallet (${w.currency}) différente de ta part (${cur}). Choisis une wallet ${cur} (conversion FX non implémentée).`);
            } else {
              const targetPeriodId = _findPeriodIdForDate(date);
              const budgetLabel = _tripBudgetLabel(label, entryKind, "share");

              const { error: rpcErr2 } = await _rpcApplyTransactionV2(sb, {
                p_user_id: uid,
                p_wallet_id: wId,
                p_type: _tripBudgetTxType(entryKind),
                p_label: budgetLabel,
                p_amount: myShare,
                p_currency: cur,
                p_date_start: date,
                p_date_end: date,
                p_budget_date_start: budgetStart,
                p_budget_date_end: budgetEnd,
                p_category: cat,
                p_subcategory: subcat,
                p_pay_now: false,
                p_out_of_budget: out,
                p_night_covered: false,
                p_affects_budget: !out,
                p_trip_expense_id: null,
                p_trip_share_link_id: null,
                ..._rpcFxSnapshotArgs(date, cur)
              });
              if (rpcErr2) throw rpcErr2;

              // Fetch created tx and link via trip_expense_budget_links
              const { data: txRows2, error: txErr2 } = await sb
                .from(TB_CONST.TABLES.transactions)
                .select("id,travel_id,period_id")
                
                .eq("wallet_id", wId)
                .eq("type", _tripBudgetTxType(entryKind))
                .eq("amount", myShare)
                .eq("currency", cur)
                .eq("category", cat)
                .eq("label", budgetLabel)
                .eq("date_start", date)
                .eq("date_end", date)
                .eq("pay_now", false)
                .is("trip_expense_id", null)
                .order("created_at", { ascending: false })
                .limit(1);
              if (txErr2) throw txErr2;

              const tx2 = txRows2?.[0] || null;
              if (tx2) {
                await sb.from(TB_CONST.TABLES.transactions).update({ is_internal: true }).eq("id", tx2.id);
                const targetTravelId = _findTravelIdForDate(date);
          if (
            (targetTravelId && (!tx2.travel_id || tx2.travel_id !== targetTravelId)) ||
            (targetPeriodId && (!tx2.period_id || tx2.period_id !== targetPeriodId))
          ) {
            await sb
              .from(TB_CONST.TABLES.transactions)
              .update({
                travel_id: targetTravelId || tx2.travel_id || null,
                period_id: targetPeriodId || tx2.period_id || null
              })
              .eq("id", tx2.id);
          }
                await _linkShareToTransaction({ expenseId: ex.id, memberId: me.id, transactionId: tx2.id });
              }
            }
          }
        }
      }

    }

    if (entryKind !== "income") await _requestPayerApprovalIfNeeded(ex.id, paidByMemberId);
    return ex.id;
  }

  function _tripExpenseFormForQueue(form) {
    const kind = _normalizeTripEntryKind(form?.kind);
    const label = window.Core?.tripRules?.resolveTripEntryLabel
      ? window.Core.tripRules.resolveTripEntryLabel(form?.label, kind)
      : (String(form?.label || "").trim() || (kind === "income" ? "Entrée partagée" : "Dépense partagée"));
    return {
      kind,
      incomeSource: _normalizeTripIncomeSource(form?.incomeSource || form?.income_source),
      incomeDueBack: _tripIncomeDueBack(form?.incomeDueBack ?? form?.income_due_back),
      date: String(form?.date || "").slice(0, 10),
      label,
      amount: Number(form?.amount || 0),
      currency: _normalizeCurrency(form?.currency),
      paidByMemberId: String(form?.paidByMemberId || ""),
      walletId: String(form?.walletId || ""),
      category: String(form?.category || "Autre"),
      subcategory: String(form?.subcategory || "").trim(),
      budgetDateStart: String(form?.budgetDateStart || form?.date || "").slice(0, 10),
      budgetDateEnd: String(form?.budgetDateEnd || form?.budgetDateStart || form?.date || "").slice(0, 10),
      outOfBudget: !!form?.outOfBudget,
      split: form?.split || { mode: "equal" },
    };
  }

  function _tripValidateExpenseFormOffline(form) {
    const tripId = tripState.activeTripId;
    if (!tripId) throw new Error("Selectionne un trip d'abord.");
    const members = tripState.members || [];
    if (!members.length) throw new Error("Ajoute au moins un participant.");
    const input = _normalizeTripExpenseForMutation(form);
    const amt = Number(input.amount);
    if (!input.date || !Number.isFinite(amt) || amt <= 0) throw new Error("Date et montant (>0) requis.");
    const payer = members.find(m => m.id === input.paidByMemberId) || null;
    if (!payer) throw new Error("Selectionne qui a paye.");
    const wallet = input.walletId ? findWallet(input.walletId) : null;
    const parts = _computeSplitParts(amt, members, form.split);
    _validateTripExpenseForMutation({ input, members, parts, payer, wallet });
    return { input, parts };
  }

  function _tripMakeLocalExpenseId() {
    return `local_trip_exp_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  }

  function _tripApplyOptimisticExpenseMutation({ mode, expenseId, form, queueId }) {
    const tripId = tripState.activeTripId;
    const members = tripState.members || [];
    const { input, parts } = _tripValidateExpenseFormOffline(form);
    const id = mode === "update" ? String(expenseId || "") : _tripMakeLocalExpenseId();
    if (!id) throw new Error("Depense Trip introuvable.");
    if (mode === "update" && id.startsWith("local_trip_exp_")) {
      throw new Error("Cette depense est deja en attente de synchro. Attends la synchro avant de la modifier.");
    }
    const now = new Date().toISOString();
    const row = {
      id,
      tripId,
      kind: input.kind,
      incomeSource: input.incomeSource,
      incomeDueBack: input.incomeDueBack,
      date: input.date,
      label: input.label,
      amount: Number(input.amount),
      currency: input.currency,
      paidByMemberId: input.paidByMemberId,
      category: input.category || null,
      subcategory: input.subcategory || null,
      budgetDateStart: input.budgetDateStart || input.date || null,
      budgetDateEnd: input.budgetDateEnd || input.budgetDateStart || input.date || null,
      transactionId: null,
      createdAt: mode === "update"
        ? ((tripState.expenses || []).find((ex) => String(ex.id) === id)?.createdAt || now)
        : now,
      localOnly: mode === "create",
      offlinePending: true,
      offlineQueueId: queueId || "",
    };
    if (mode === "update") {
      tripState.expenses = (tripState.expenses || []).map((ex) => String(ex.id) === id ? Object.assign({}, ex, row) : ex);
    } else {
      tripState.expenses = [row].concat(tripState.expenses || []);
    }
    const shareRows = members.map((m, idx) => ({
      id: `${id}_share_${m.id}`,
      expenseId: id,
      memberId: m.id,
      shareAmount: Number(parts[idx] || 0),
      localOnly: mode === "create",
      offlinePending: true,
      offlineQueueId: queueId || "",
    }));
    tripState.shares = (tripState.shares || []).filter((s) => String(s.expenseId) !== id).concat(shareRows);
    _syncTripStateToAppState(`trip:offline-${mode}`);
    try { if (typeof window.tbSaveOfflineSnapshot === "function") window.tbSaveOfflineSnapshot(`trip:offline-${mode}`); } catch (_) {}
    return id;
  }

  // Release .408 supports the scoped pilot in both browser and Android.
  // The authoritative RPC still decides participant eligibility per trip.
  const TRIP_ATOMIC_OFFLINE_CREATE_ENABLED = true;
  const TRIP_PAYER_DECISION_V2_ENABLED = true;
  const TRIP_SHARE_DISPUTES_ENABLED = true;
  let webPilotScope = null;
  const _webTripPilot = () => !!webPilotScope && webPilotScope.tripId === tripState.activeTripId
    && webPilotScope.uid === sbUser?.id;

  const TRIP_PILOT_LOCAL_TTL = 24 * 60 * 60 * 1000;
  const tripPilotKey = uid => `travelbudget_trip_offline_pilot_v1_${uid}`;
  const tripPilotUuid = value => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(String(value || ""));
  const tripPilotStored = uid => {
    try { return JSON.parse(localStorage.getItem(tripPilotKey(uid)) || "{}") || {}; }
    catch (_) { return {}; }
  };

  async function _refreshTripPilotPermit() {
    const uid = String(sbUser?.id || "");
    if (!TRIP_ATOMIC_OFFLINE_CREATE_ENABLED || !_webTripPilot() || !uid || !navigator.locks?.request || !window.crypto?.randomUUID) return;
    try {
      await navigator.locks.request(tripPilotKey(uid), async () => {
        if (String(sbUser?.id || "") !== uid) return;
        const stored = tripPilotStored(uid);
        const deviceId = tripPilotUuid(stored.deviceId) ? stored.deviceId : window.crypto.randomUUID();
        localStorage.setItem(tripPilotKey(uid), JSON.stringify({...stored,deviceId}));
        const permit = await window.Data.supabaseRepository.rpc("trip_reserve_offline_budget_pilot_v1",{p_device_id:deviceId});
        if (String(sbUser?.id || "") !== uid) return;
        if (permit === null) {
          localStorage.setItem(tripPilotKey(uid),JSON.stringify({deviceId}));
          return;
        }
        if (!tripPilotUuid(permit)) return;
        const pending = window.tbOfflineQueuePending?.() || [];
        const inUse = permit === stored.usedLocally || pending.some(item => item.payload?.atomicArgs?.p_request_id === permit);
        localStorage.setItem(tripPilotKey(uid),JSON.stringify({
          deviceId, enabled:true, usedLocally:inUse ? permit : null, permit:inUse ? null : permit,
          localUntil:Date.now()+TRIP_PILOT_LOCAL_TTL,
        }));
      });
    } catch (_) {
      // The operational path does not require pilot configuration or local storage.
    }
  }

  function _freezeAtomicTripBudgetFx(from, to, date, dates) {
    const getSegment = window.getBudgetSegmentForDate;
    const segment = getSegment?.(date);
    if (!segment || String(segment.baseCurrency || "").toUpperCase() !== to
        || dates.some(day => getSegment(day) !== segment)) {
      throw new Error("Conversion Trip indisponible : vérifie la devise du budget pour les dates choisies.");
    }
    const rates = (typeof fxRatesForSegment === "function") ? fxRatesForSegment(segment) : null;
    const rawRate = rates && window.Core?.fxRules?.fxRate?.(from, to, rates, { pivotCurrency: "EUR" });
    const rate = Number(Number(rawRate).toFixed(12));
    if (!Number.isFinite(rate) || rate < 1e-12 || rate > 1e6) {
      throw new Error(`Taux ${from} → ${to} indisponible pour cette dépense Trip. La saisie n’a pas été envoyée.`);
    }
    const fixed = String(segment.fxMode || "").toLowerCase() === "fixed";
    return { from, to, rate, anchor_date: date, source: fixed ? "budget-segment-fixed" : "budget-segment-cached" };
  }

  function _buildAtomicOfflineCreate({ input, parts, members, accountId, tripId, wallet, period, travelId }) {
    const uid = String(accountId || "");
    const cur = input.currency;
    const payer = members.find(m => m.id === input.paidByMemberId);
    const isOwnMember = m => m.authUserId === uid;
    const ownIndex = members.findIndex(isOwnMember);
    // A linked payer gets an approval in the same server transaction as creation.
    const payerAccount = String(payer?.authUserId || "").trim();
    const payerIndex = members.indexOf(payer);
    if (!uid || !tripId || input.kind !== "expense" || input.outOfBudget || !payer || payer.isMe
        || (payerAccount ? payerAccount === uid || !(parts[payerIndex] > 0)
          : !!payer.email || (payer.userId && payer.userId !== uid))
        || members.filter(isOwnMember).length !== 1 || !members[ownIndex]?.isMe || !(parts[ownIndex] > 0)) return null;
    const budgetCurrency = String(period?.baseCurrency || "").toUpperCase();
    if (!wallet || (input.walletId && wallet.id !== input.walletId) || wallet.archived
        || (wallet.userId || wallet.user_id) !== uid || wallet.currency !== budgetCurrency
        || !travelId || (wallet.travelId || wallet.travel_id) !== travelId
        || !period?.id || (wallet.periodId || wallet.period_id) !== period.id
        || !period.start || !period.end) return null;
    const budgetStart = input.budgetDateStart || input.date;
    const budgetEnd = input.budgetDateEnd || budgetStart;
    if (![input.date, budgetStart, budgetEnd].every(date => date >= period.start && date <= period.end)
        || budgetEnd < budgetStart) return null;
    const days = [input.date, budgetStart, budgetEnd];
    const budgetFx = cur === budgetCurrency ? null : _freezeAtomicTripBudgetFx(cur, budgetCurrency, input.date, days);
    return {
      p_trip_id: tripId,
      p_wallet_id: wallet.id,
      p_payload: {
        date: input.date, label: input.label, amount: Number(input.amount), currency: cur,
        paid_by_member_id: payer.id, category: input.category || "Autre",
        subcategory: input.subcategory || null, budget_date_start: budgetStart, budget_date_end: budgetEnd,
        expected_period_id: period.id, expected_travel_id: travelId,
        ...(payerAccount ? { expected_payer_account_id: payerAccount } : {}),
        ...(budgetFx ? { budget_fx: budgetFx } : {}),
        shares: members.map((m, i) => ({ member_id: m.id, share_amount: parts[i] ?? 0 })),
      },
    };
  }

  async function _queueTripExpenseMutation({ mode, expenseId, form, requirePayerDecision = false }) {
    const queuedForm = _tripExpenseFormForQueue(form);
    const { input, parts } = _tripValidateExpenseFormOffline(queuedForm);
    if (mode === "update") {
      const current = (tripState.expenses || []).find((ex) => String(ex.id || "") === String(expenseId || ""));
      const hasBudgetLink = (tripState.budgetLinks || []).some((row) => String(row?.expenseId || "") === String(expenseId || "") && row?.transactionId);
      if (current?.transactionId || hasBudgetLink) {
        throw new Error("Modification offline impossible pour une depense Trip deja liee a Budget/Wallet. Repasse en ligne pour modifier cette depense.");
      }
    }
    const pilotUid = String(sbUser?.id || "");
    const pilotEnabled = TRIP_ATOMIC_OFFLINE_CREATE_ENABLED && _webTripPilot() && mode === "create" && pilotUid && navigator.locks?.request;
    const pilot = pilotEnabled ? tripPilotStored(pilotUid) : {};
    const payer = (tripState.members || []).find(m => m.id === input.paidByMemberId);
    const expectsDecision = requirePayerDecision || (pilotEnabled && input.kind === "expense" && !input.outOfBudget
      && payer?.authUserId && payer.authUserId !== pilotUid);
    const period = state?.period;
    const budgetStart = input.budgetDateStart || input.date;
    const budgetEnd = input.budgetDateEnd || budgetStart;
    const readyWallet = input.walletId ? findWallet(input.walletId) : _activeWallets().find(w => w.currency === period?.baseCurrency
      && (w.periodId || w.period_id) === period?.id && (w.travelId || w.travel_id) === state?.activeTravelId);
    if (expectsDecision) {
      if (!period?.id || !period.start || !period.end || ![input.date,budgetStart,budgetEnd].every(d=>d>=period.start && d<=period.end)) {
        const explanation = period?.start && period?.end
          ? _tripT("trip.payer.invalid_budget_period", { date:input.date,start:budgetStart,end:budgetEnd,from:period.start,to:period.end })
          : _tripT("trip.payer.no_budget_period");
        throw new Error(explanation + " " + _tripT("trip.payer.not_sent"));
      }
      if (!readyWallet || readyWallet.archived || (readyWallet.userId || readyWallet.user_id) !== pilotUid
          || readyWallet.currency !== String(period.baseCurrency || "").toUpperCase()
          || (readyWallet.periodId || readyWallet.period_id) !== period.id
          || (readyWallet.travelId || readyWallet.travel_id) !== state?.activeTravelId) {
        throw new Error(_tripT("trip.payer.missing_budget_wallet") + " " + _tripT("trip.payer.not_sent"));
      }
      if (!pilot.enabled) throw new Error(_tripT("trip.payer.not_ready") + " " + _tripT("trip.payer.not_sent"));
    }
    const atomicArgs = (pilot.enabled === true)
      ? _buildAtomicOfflineCreate({
          input, parts, members: tripState.members || [], accountId: sbUser?.id,
          tripId: tripState.activeTripId, wallet: readyWallet, period, travelId: state?.activeTravelId,
        })
      : null;
    // A distinct queue kind prevents older clients from treating it as a legacy create.
    const payerV2 = TRIP_PAYER_DECISION_V2_ENABLED && !!atomicArgs?.p_payload?.expected_payer_account_id;
    if (expectsDecision && !payerV2) throw new Error(_tripT("trip.payer.invalid_budget_split") + " " + _tripT("trip.payer.not_sent"));
    const kind = mode === "update" ? "trip.expense.update"
      : payerV2 ? "trip.expense.create_payer_v2"
      : atomicArgs ? "trip.expense.create_atomic_v1" : "trip.expense.create";
    if (typeof window.tbOfflineQueueEnqueue !== "function") throw new Error("File offline indisponible.");
    const enqueue = () => window.tbOfflineQueueEnqueue(kind, {
      tripId: tripState.activeTripId,
      mode,
      expenseId: expenseId || null,
      form: queuedForm,
      ...(atomicArgs ? { atomicArgs } : {}),
      members: (tripState.members || []).map((m) => ({
        id: m.id,
        name: m.name,
        email: m.email || null,
        authUserId: m.authUserId || null,
        userId: m.userId || null,
        isMe: !!m.isMe,
      })),
    }, {
      label: queuedForm.label,
      amount: queuedForm.amount,
      currency: queuedForm.currency,
      type: "trip",
    });
    const queueItem = atomicArgs ? await navigator.locks.request(tripPilotKey(pilotUid), async () => {
      if (String(sbUser?.id || "") !== pilotUid) throw new Error("Compte modifié. Dépense Trip non envoyée.");
      const current = tripPilotStored(pilotUid);
      if (!tripPilotUuid(current.permit) || !Number.isFinite(current.localUntil) || current.localUntil <= Date.now()) {
        throw new Error("Aucune réservation Trip hors ligne disponible. Reconnecte-toi pour reprendre la saisie.");
      }
      const used = {...current,permit:null,usedLocally:current.permit};
      atomicArgs.p_request_id = current.permit;
      localStorage.setItem(tripPilotKey(pilotUid),JSON.stringify(used));
      // Do not restore a permit when persistence is uncertain. Check when online.
      return enqueue();
    }) : await enqueue();
    return _tripApplyOptimisticExpenseMutation({ mode, expenseId, form: queuedForm, queueId: queueItem?.id });
  }

  async function _findExistingTripExpenseForReplay(tripId, form) {
    try {
      const normalizedTripId = String(tripId || "").trim();
      const date = String(form?.date || "").slice(0, 10);
      const label = String(form?.label || "").trim();
      const amount = Number(form?.amount || 0);
      const currency = _normalizeCurrency(form?.currency);
      const paidByMemberId = String(form?.paidByMemberId || "");
      if (!normalizedTripId || !date || !label || !isFinite(amount) || amount <= 0 || !currency || !paidByMemberId) return null;

      const candidates = (tripState.expenses || []).filter((ex) => {
        if (!ex || ex.localOnly) return false;
        return String(ex.tripId || ex.trip_id || normalizedTripId) === normalizedTripId
          && String(ex.date || "").slice(0, 10) === date
          && String(ex.label || "").trim().toLowerCase() === label.toLowerCase()
          && Math.abs(Number(ex.amount || 0) - amount) < 0.005
          && _normalizeCurrency(ex.currency) === currency
          && String(ex.paidByMemberId || ex.paid_by_member_id || "") === paidByMemberId
          && _normalizeTripEntryKind(ex.kind) === _normalizeTripEntryKind(form?.kind);
      });
      if (candidates.length) {
        candidates.sort((a, b) => String(a.createdAt || a.created_at || "").localeCompare(String(b.createdAt || b.created_at || "")));
        return candidates[0].id || candidates[0].expenseId || null;
      }

      return await _tripRepository().findExpenseByFingerprint({
        table: TB_CONST.TABLES.trip_expenses,
        tripId: normalizedTripId,
        date,
        label,
        amount,
        currency,
        paidByMemberId,
        kind: _normalizeTripEntryKind(form?.kind),
      });
    } catch (e) {
      console.warn("[Trip] offline replay duplicate guard failed", e);
      throw new Error("Vérification Trip indisponible. Brouillon conservé.");
    }
  }

  async function _tripReplayOfflineExpenseMutation(payload, mayReplay = () => true) {
    const accountId = String(sbUser?.id || "");
    const ensureCurrent = () => {
      if (String(sbUser?.id || "") !== accountId || !mayReplay()) {
        throw new Error("Synchronisation Trip interrompue : compte ou action modifie.");
      }
    };
    ensureCurrent();
    const tripId = String(payload?.tripId || "");
    if (!tripId) throw new Error("Trip manquant dans l'action offline.");
    if (tripState._offlineReplaySaving) throw new Error("Synchronisation Trip deja en cours.");
    tripState._offlineReplaySaving = true;
    const previousTripId = tripState.activeTripId;
    try {
      if (tripState.activeTripId !== tripId) {
        _setActiveTripId(tripId);
      }
      await _loadActiveData();
      ensureCurrent();
      if (!(tripState.members || []).length && Array.isArray(payload?.members) && payload.members.length) {
        tripState.members = payload.members.map((m) => ({
          id: m.id,
          name: m.name,
          email: m.email || null,
          authUserId: m.authUserId || null,
          userId: m.userId || null,
          isMe: !!m.isMe,
        }));
      }
      const form = _tripExpenseFormForQueue(payload?.form || {});
      if (String(payload?.mode || payload?.kind || "").includes("update") || payload?.expenseId) {
        await _updateExpense(Object.assign({ expenseId: payload.expenseId }, form));
      } else {
        const existingExpenseId = await _findExistingTripExpenseForReplay(tripId, form);
        ensureCurrent();
        if (existingExpenseId || payload.previouslyAttempted === true) {
          throw new Error("Dépense Trip à vérifier : impossible de confirmer la saisie précédente. Brouillon conservé.");
        }
        await _addExpense(Object.assign({}, form, { skipDuplicateCheck: true }));
      }
    } finally {
      tripState._offlineReplaySaving = false;
      if (String(sbUser?.id || "") === accountId && previousTripId && previousTripId !== tripState.activeTripId) {
        try {
          _setActiveTripId(previousTripId);
          await _loadActiveData();
        } catch (e) {
          console.warn("[Trip] restore active trip after offline replay failed", e);
        }
      }
    }
  }
  window.tbTripReplayOfflineExpenseMutation = _tripReplayOfflineExpenseMutation;

  function _tripCleanupOfflineOptimistic(queueId) {
    const qid = String(queueId || "").trim();
    if (!qid) return 0;
    const before = (tripState.expenses || []).length;
    tripState.expenses = (tripState.expenses || []).filter((ex) => !(ex.localOnly && String(ex.offlineQueueId || "") === qid));
    tripState.shares = (tripState.shares || []).filter((share) => !(share.localOnly && String(share.offlineQueueId || "") === qid));
    const removed = before - (tripState.expenses || []).length;
    if (removed) {
      _syncTripStateToAppState("trip:offline-cleanup");
      try { if (typeof window.tbSaveOfflineSnapshot === "function") window.tbSaveOfflineSnapshot("trip:offline-cleanup"); } catch (_) {}
    }
    return removed;
  }
  window.tbTripCleanupOfflineOptimistic = _tripCleanupOfflineOptimistic;

  async function _deleteExpense(expenseId) {
    await _ensureSession();
    const tripId = tripState.activeTripId;
    if (!tripId || !expenseId) throw new Error("Suppression invalide.");

    if (sb?.rpc && TB_CONST?.RPCS?.trip_delete_expense_v1) {
      const args = window.Core?.tripRules?.buildTripDeleteExpenseRpcArgs
        ? window.Core.tripRules.buildTripDeleteExpenseRpcArgs({ tripId, expenseId })
        : { p_trip_id: tripId, p_expense_id: expenseId };
      const { error } = await sb.rpc(TB_CONST.RPCS.trip_delete_expense_v1, args);
      if (!error) return;
      console.warn("[Trip] trip_delete_expense_v1 fallback", error);
    }

    const ex = tripState.expenses.find(x => x.id === expenseId);
    await _tripRepository().deleteExpenseFallback({
      tables: _tripRepositoryTables(),
      deleteTransactionRpc: TB_CONST.RPCS.delete_transaction || "delete_transaction",
      expenseId,
      transactionId: ex?.transactionId || null,
    });
  }

  async function _moveExpenseToTrip(expenseId, newTripId) {
    await _ensureSession();
    if (!expenseId || !newTripId) throw new Error("[Trip] Déplacement invalide.");

    await _tripRepository().moveExpense({ tables: _tripRepositoryTables(), expenseId, tripId: newTripId });
  }

  function _expenseFormHTML({ editingExpenseId, editingDraft, trip, canWrite, memberOptions, walletOptions, categoryOptions, modal = false }) {
    return window.UI?.tripView?.renderTripExpenseForm({
      editingExpenseId,
      editingDraft,
      trip,
      canWrite,
      memberOptions,
      walletOptions,
      categoryOptions,
      modal,
      language: typeof window.tbGetLang === "function" ? window.tbGetLang() : "fr",
      todayISO: toLocalISODate(new Date()),
      defaultCurrency: state?.period?.baseCurrency || "THB",
      translate: _tripT,
      escapeHTML,
      currencyOptionsHTML: _tripCurrencyOptionsHTML,
    }) || "";
  }


  function _renderTripContextHelp(root) {
    try {
      if (!root) return;
      if (root.querySelector('[data-tb-help="trip-overview"]')) return;
      if (window.tbUxIsDismissed && window.tbUxIsDismissed('trip_overview')) return;
      const card = document.createElement('div');
      card.setAttribute('data-tb-help', 'trip-overview');
      card.className = 'card';
      card.style.marginBottom = '12px';
      card.innerHTML = window.UI?.tripView?.renderTripContextHelp({
        title: _tripT("trip.help.title"),
        bullets: [
          _tripT("trip.help.paid_by_me"),
          _tripT("trip.help.budget"),
          _tripT("trip.help.settlement"),
        ],
        openLabel: _tripT("trip.help.open"),
        hideLabel: _tripT("trip.help.hide"),
        escapeHTML,
      }) || "";
      root.prepend(card);
      const open = card.querySelector('[data-trip-help-open]');
      if (open) open.onclick = () => { try { showView('help'); } catch (_) {} };
      const close = card.querySelector('[data-trip-help-close]');
      if (close) close.onclick = () => { try { if (window.tbUxDismiss) window.tbUxDismiss('trip_overview'); } catch(_) {} card.remove(); };
    } catch (_) {}
  }

  async function _renderUI() {
    const root = _root();
    if (!root) return;

    const trip = tripState.trips.find(t => t.id === tripState.activeTripId) || null;
    const tripClosed = !!(trip && trip.closed_at);
    const tripSnapshot = tripClosed && trip?.close_snapshot && typeof trip.close_snapshot === "object" ? trip.close_snapshot : null;
    const myRole = tripState.myRole || 'owner';
    const canWrite = (myRole !== 'viewer') && !tripClosed;
    const members = tripState.members;
    const expenses = tripState.expenses;
    const editingExpenseId = tripState.editingExpenseId || null;
    const editingDraft = tripState.editingExpenseDraft || null;
    const isTripMobileApp = !!document.body?.classList?.contains("tb-capacitor-app");
    const addExpenseOpen = isTripMobileApp && !!tripState.addExpenseOpen;

    

    const pendingInvitesHTML = _pendingTripInvitesHTML(tripState.pendingInvites || []);

    const liveBalancesByCurRaw = _computeBalances();
    const liveBalancesByCur = _unifyBalancesToDisplayCurrency(liveBalancesByCurRaw);
    const hasPendingPayer = expenses.some(ex => _payerStatusForActiveExpense(ex.id) === "pending");
    const repayableBalances = hasPendingPayer
      ? _unifyBalancesToDisplayCurrency(_computeBalances({ includePending: false }))
      : liveBalancesByCur;
    const liveSettlementsByCur = _computeSettlements(repayableBalances);
    const balancesByCur = tripSnapshot ? _balancesFromSnapshot(tripSnapshot) : liveBalancesByCur;
    const settlementsByCur = tripSnapshot ? _settlementsFromSnapshot(tripSnapshot) : liveSettlementsByCur;
    const settlementSuggestionsRaw = [];
    tripState._lastCloseSnapshot = {
      closedAt: new Date().toISOString(),
      displayCurrency: Array.from(liveBalancesByCur.keys())[0] || String(state?.period?.baseCurrency || "EUR").toUpperCase(),
      balances: _serializeBalancesForSnapshot(liveBalancesByCur),
      settlements: _serializeSettlementsForSnapshot(liveSettlementsByCur),
      expenseCount: Array.isArray(expenses) ? expenses.length : 0,
      memberCount: Array.isArray(members) ? members.length : 0,
    };

    const tripUiEnForSummary = typeof window.tbGetLang === 'function' && window.tbGetLang() === 'en';
    const stxtSummary = (fr, en) => tripUiEnForSummary ? en : fr;
    const balHTML = window.UI?.tripRecapView?.renderTripBalancesPanel?.({
      members,
      balancesByCur,
      title: _tripT("trip.balances"),
      meLabel: stxtSummary("moi", "me"),
      formatMoney: _fmtMoney,
      escapeHTML,
    }) || "";
    const settlementsHTML = window.UI?.tripRecapView?.renderTripSettlementsPanel?.({
      members,
      settlementsByCur,
      settlementEvents: tripState.settlementEvents || [],
      canWrite: canWrite && !hasPendingPayer,
      myRole,
      currentUserId: sbUser?.id || "",
      labels: {
        copy: stxtSummary("Copier les règlements", "Copy settlements"),
        share: stxtSummary("Partager", "Share"),
        simpleFormat: stxtSummary("Format simple", "Simple format"),
        nothing: stxtSummary("Rien à régler pour l'instant", "Nothing to settle for now"),
        suggested: stxtSummary("Règlements suggérés", "Suggested settlements"),
        iPay: stxtSummary("Je paie", "I pay"),
        iReceive: stxtSummary("Je reçois de", "I receive from"),
        settleWithoutWallet: stxtSummary("Solder (sans wallet)", "Settle (without wallet)"),
        markSettled: stxtSummary("Marquer comme réglé", "Mark as settled"),
        history: stxtSummary("Historique règlements", "Settlement history"),
        cancel: stxtSummary("Annuler", "Cancel"),
      },
      formatMoney: _fmtMoney,
      safeFx: _safeFx,
      escapeHTML,
    }) || "";
    const pendingSettlementNotice = hasPendingPayer
      ? `<p class="muted">${escapeHTML(stxtSummary("Confirme ou refuse les paiements en attente avant de régler ou de clore ce voyage.", "Confirm or decline pending payments before settling or closing this trip."))}</p>`
      : "";

    const tripAnalysis = _buildTripAnalysis(expenses, members, tripState.shares || []);
    const tripAnalysisHTML = _tripAnalysisBarsHTML(tripAnalysis);


    const tripOptions = tripState.trips
      .map(t => `<option value="${t.id}" ${t.id === tripState.activeTripId ? "selected" : ""}>${escapeHTML(t.name)}${t.closed_at ? " · clos" : ""}</option>`)
      .join("");
    const closedDate = tripClosed ? String(trip?.closed_at || "").slice(0, 10) : "";
    const tripStatusHTML = trip
      ? `<div style="margin-top:8px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="pill" style="${tripClosed ? "background:rgba(34,197,94,.14);border-color:rgba(34,197,94,.35);color:#047857;" : "background:rgba(59,130,246,.12);border-color:rgba(59,130,246,.32);color:#1d4ed8;"}font-weight:800;">
            ${escapeHTML(tripClosed
              ? ((typeof window.tbGetLang === 'function' && window.tbGetLang() === 'en') ? "Closed / frozen" : "Clos / fige")
              : ((typeof window.tbGetLang === 'function' && window.tbGetLang() === 'en') ? "Active / live rates" : "Actif / taux vivants"))}
          </span>
          <span class="muted" style="font-size:12px;">
            ${escapeHTML(tripClosed
              ? (((typeof window.tbGetLang === 'function' && window.tbGetLang() === 'en') ? "Snapshot date: " : "Snapshot du : ") + closedDate)
              : ((typeof window.tbGetLang === 'function' && window.tbGetLang() === 'en') ? "Balances still move with expenses and FX." : "Les balances evoluent encore avec les depenses et les taux."))}
          </span>
        </div>`
      : "";

    const selectedPayerId = window.Core?.tripRules?.resolveTripDefaultPayerId
      ? window.Core.tripRules.resolveTripDefaultPayerId(members, editingDraft)
      : String(editingDraft?.paidByMemberId || members.find((member) => member?.isMe)?.id || members[0]?.id || "");
    const memberOptions = members
      .map(m => {
        const meTag = m.isMe ? ` ${escapeHTML(_tripT("trip.member.me"))}` : "";
        const emailTag = m.email ? ` — ${escapeHTML(m.email)}` : "";
        const selected = String(m.id) === String(selectedPayerId) ? " selected" : "";
        return `<option value="${m.id}"${selected}>${escapeHTML(m.name)}${meTag}${emailTag}</option>`;
      })
      .join("");

    const walletOptions = _activeWallets()
      .map(w => `<option value="${w.id}">${escapeHTML(w.name)} (${escapeHTML(w.currency)})</option>`)
      .join("");

    const categoryOptions = (getCategories() || [])
      .map(c => `<option value="${escapeHTML(c)}">${escapeHTML(c)}</option>`)
      .join("");

    const tripTxMap = _txByIdMap();
    const membersById = new Map(members.map((m) => [String(m.id), m]));
    const sharesByExpenseForHistory = _groupBy(tripState.shares || [], (row) => row.expenseId);
    const historyFilters = _tripHistoryFilterState();
    const historyCategoryOptions = Array.from(new Set(expenses.map((ex) => _tripAnalysisCategoryKey(ex, tripTxMap)).filter(Boolean))).sort((a,b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }));
    const filteredExpenses = expenses.filter((ex) => _tripHistoryMatch(ex, tripTxMap, membersById, sharesByExpenseForHistory, historyFilters));
    const linkIssues = Array.isArray(tripState.linkIssues) ? tripState.linkIssues : [];
    const linkIssueExpenseIds = new Set(linkIssues.map((issue) => String(issue?.expenseId || "")).filter(Boolean));
    const linkAuditHTML = window.UI?.tripView?.renderTripLinkAuditCard({
      count: linkIssues.length,
      title: _tripT("trip.linked.audit_title"),
      body: _tripT("trip.linked.audit_body", { count: linkIssues.length }),
      escapeHTML,
    }) || "";

const tripDocCountsByExpense = new Map();

try {
  const visibleExpenseIds = filteredExpenses.map(ex => ex.id).filter(Boolean);

  const offlineDocs = await _tripShouldUseOfflineMode("trip:documentCounts");
  if (!offlineDocs && visibleExpenseIds.length) {
    const { data: docLinkRows, error: docLinkErr } = await sb
      .from((TB_CONST?.TABLES?.trip_expense_documents) || "trip_expense_documents")
      .select("expense_id")
      .in("expense_id", visibleExpenseIds);

    if (!docLinkErr) {
      for (const row of (docLinkRows || [])) {
        const id = String(row.expense_id || "");
        if (!id) continue;
        tripDocCountsByExpense.set(id, (tripDocCountsByExpense.get(id) || 0) + 1);
      }
    }
  }
} catch (e) {
  console.warn("[Trip] document counts failed", e);
}

    const expensesHTML = filteredExpenses.length
      ? await Promise.all(filteredExpenses.map(async ex => {
          const payer = members.find(m => m.id === ex.paidByMemberId);
          const moveUI = ""; // removed move between trips
          const isLinked = await _expenseIsEditLocked(ex);
          const hasShareBudgetLink = (tripState.budgetLinks || []).some((row) => String(row?.expenseId || '') === String(ex.id || '') && row?.transactionId);
          const pendingPayer = _payerStatusForActiveExpense(ex.id) === "pending";
          const lang = String(window.tbGetLang?.() || "fr");
          const payerPendingLabel = lang.startsWith("en") ? "Pending payer confirmation"
            : lang.startsWith("es") ? "Pendiente de confirmación" : "En attente du payeur";
          const disputeActive = disputeScope.tripId===tripState.activeTripId
            && disputeScope.accountId===(sbUser?.id || sbUser?.user?.id) && disputeScope.active.has(ex.id);
          const disputeLabel = lang.startsWith("en") ? "Dispute" : lang.startsWith("es") ? "Reclamación" : "Contestation";
          const linkedBadges = [
            disputeActive ? `<span class="trip-badge trip-badge--dispute" data-dispute-status="open">${escapeHTML(disputeLabel)}</span>` : '',
            pendingPayer ? `<span class="trip-badge">${escapeHTML(payerPendingLabel)}</span>` : '',
            ex.transactionId ? `<span class="trip-badge">${escapeHTML(_tripT("trip.linked.main_transaction"))}</span>` : '',
            hasShareBudgetLink ? `<span class="trip-badge">${escapeHTML(_tripT("trip.linked.share_transaction"))}</span>` : '',
            linkIssueExpenseIds.has(String(ex.id || "")) ? `<span class="trip-badge trip-badge--audit">Audit</span>` : ''
          ].filter(Boolean).join('');
          const resolvedCategory = _tripAnalysisCategoryKey(ex, tripTxMap);
          const resolvedSubcategory = String(ex.subcategory || '').trim();
          const budgetWindowLabel = (ex.budgetDateStart || ex.budgetDateEnd)
            ? ` • budget ${escapeHTML(ex.budgetDateStart || ex.date || '—')} → ${escapeHTML(ex.budgetDateEnd || ex.budgetDateStart || ex.date || '—')}`
            : '';
          const shareRows = sharesByExpenseForHistory.get(ex.id) || [];
          const participantNames = shareRows.map((row) => membersById.get(String(row.memberId))?.name).filter(Boolean);
          const participantLabel = participantNames.length ? ` • participants: ${escapeHTML(participantNames.join(', '))}` : '';
          const editBtn = canWrite && !pendingPayer ? `<button class="btn" type="button" data-edit-exp="${ex.id}" title="${isLinked ? "Édition complète (wallet/budget inclus)" : "Modifier"}">Modifier</button>` : "";
          const entryKind = _normalizeTripEntryKind(ex.kind);
          const entryBadge = entryKind === "income" ? `<span class="trip-badge" style="background:rgba(34,197,94,.14);border-color:rgba(34,197,94,.35);">Entrée</span>` : `<span class="trip-badge">Dépense</span>`;
          const incomeSourceBadge = entryKind === "income" ? `<span class="trip-badge">${_normalizeTripIncomeSource(ex.incomeSource || ex.income_source) === "participant" ? "Participant" : "Externe"}</span>` : "";
          const incomeDueBadge = entryKind === "income" ? `<span class="trip-badge">${_tripIncomeDueBack(ex.incomeDueBack ?? ex.income_due_back) ? "A redistribuer" : "Non du"}</span>` : "";
          const payerCopy = entryKind === "income" ? "reçu par" : "payé par";
          const amountCopy = `${entryKind === "income" ? "+" : ""}${_fmtMoney(ex.amount, ex.currency)}`;
return `
            <div class="trip-history-row" data-trip-expense-row="${escapeHTML(String(ex.id || ""))}">
              <div class="trip-history-copy">
                <div class="trip-history-title">${escapeHTML(ex.label)}${entryBadge}${incomeSourceBadge}${incomeDueBadge}<span class="trip-badge">${escapeHTML(resolvedCategory || 'Autre')}</span>${resolvedSubcategory ? `<span class="trip-badge">${escapeHTML(resolvedSubcategory)}</span>` : ''}${linkedBadges}</div>
                <div class="muted" style="font-size:12px;">${escapeHTML(ex.date)}${payer ? ` • ${payerCopy} ${escapeHTML(payer.name)}` : ""}${budgetWindowLabel}</div>
                ${participantNames.length ? `<div class="trip-history-participants">${participantNames.map((name) => `<span class="trip-participant-pill">${escapeHTML(name)}</span>`).join('')}</div>` : ''}
              </div>
              <div class="trip-history-actions">
                <strong class="trip-history-amount ${entryKind === "income" ? "good" : ""}">${amountCopy}</strong>
                ${moveUI}
                <button class="btn" type="button" data-exp-detail="${ex.id}">Détail</button>
                <button class="btn" type="button" data-exp-docs="${ex.id}">
                  📎 Docs${tripDocCountsByExpense.get(String(ex.id)) ? ` (${tripDocCountsByExpense.get(String(ex.id))})` : ""}
                </button>
                ${editBtn}
                ${canWrite && !pendingPayer ? `<button class="btn danger" type="button" data-del-exp="${ex.id}">Supprimer</button>` : ""}
              </div>
            </div>
          `;
        }))
      : [`<div class="muted">Aucune dépense pour ces filtres.</div>`];

    const expensesHTMLJoined = Array.isArray(expensesHTML) ? expensesHTML.join("") : expensesHTML;

    const editExpenseModalHTML = (editingExpenseId || addExpenseOpen)
      ? _expenseFormHTML({ editingExpenseId, editingDraft, trip, canWrite, memberOptions, walletOptions, categoryOptions, modal: true })
      : "";
    const tripQuickAddLabel = _tripT("trip.expense.quick_add");
    const tripHistoryToolbarHTML = window.UI?.tripRecapView?.renderTripHistoryToolbar?.({
      categories: historyCategoryOptions,
      members,
      filters: historyFilters,
      filteredCount: filteredExpenses.length,
      totalCount: expenses.length,
      isEnglish: typeof window.tbGetLang === 'function' && window.tbGetLang() === 'en',
      labels: {
        copy: "Filtres d'audit du trip actif. Ils ne portent que sur l'historique du partage sélectionné.",
        category: _tripT("trip.history.category"),
        payer: _tripT("trip.history.payer"),
        participant: _tripT("trip.history.participant"),
        dateFrom: _tripT("trip.history.date_from"),
        dateTo: _tripT("trip.history.date_to"),
        amountMin: _tripT("trip.history.amount_min"),
        amountMax: _tripT("trip.history.amount_max"),
        search: _tripT("trip.history.search"),
        searchPlaceholder: _tripT("trip.history.search_placeholder"),
        all: _tripT("common.all"),
        allMembers: _tripT("common.all_m"),
        apply: _tripT("trip.history.apply"),
        reset: _tripT("trip.history.reset"),
      },
      escapeHTML,
    }) || "";
    const tripManagementHTML = window.UI?.tripView?.renderTripManagementCard?.({
      title: _tripT("trip.title"),
      members,
      tripOptions,
      tripStatusHTML,
      trip,
      tripClosed,
      myRole,
      canWrite,
      isMobile: isTripMobileApp,
      selfRenameMemberId: _ownTripNameMember()?.id,
      forecastHTML: window.TBKpiView?.renderTripSettlementForecast?.({
        trip, canEdit: !!sbUser?.id && trip?.user_id === sbUser.id, t: _tripT, escapeHTML,
      }),
      labels: {
        me: (typeof window.tbGetLang === 'function' && window.tbGetLang() === 'en') ? "me" : "moi",
        mePill: (typeof window.tbGetLang === 'function' && window.tbGetLang() === 'en') ? "Me" : "Moi",
        noParticipants: stxtSummary("Aucun participant.", "No participants."),
        quickAddExpense: tripQuickAddLabel,
        memberJoined: _tripT("trip.member.joined"),
        memberGuest: _tripT("trip.member.guest"),
        memberSettings: _tripT("trip.member.settings"),
        inviteMember: _tripT("trip.member.invite"),
        quickAddIncome: _tripT("trip.income.quick_add"),
        manageSummary: (typeof window.tbGetLang === 'function' && window.tbGetLang() === 'en') ? "Manage split" : "Gerer le partage",
        activeTrip: _tripT("trip.active"),
        newTrip: _tripT("trip.new"),
        createTrip: _tripT("trip.create"),
        delete: _tripT("trip.delete"),
        reopenInline: (typeof window.tbGetLang === 'function' && window.tbGetLang() === 'en') ? "Reopen / unfreeze" : "Reouvrir / defiger",
        closeInline: (typeof window.tbGetLang === 'function' && window.tbGetLang() === 'en') ? "Close / freeze" : "Clore / figer",
        participants: _tripT("trip.participants"),
        memberName: _tripT("trip.member.name"),
        memberEmail: _tripT("trip.member.email"),
        addMember: _tripT("trip.member.add"),
        pendingInvite: (typeof window.tbGetLang === 'function' && window.tbGetLang() === 'en') ? "pending invitation" : "invitation en attente",
        resendInvite: (typeof window.tbGetLang === 'function' && window.tbGetLang() === 'en') ? "Resend invite" : "Renvoyer invitation",
        renameMember: _tripT("trip.member.rename"),
        renameSelf: _tripT("trip.member.rename_self"),
      },
      escapeHTML,
    }) || "";

    root.innerHTML = window.UI?.tripView?.renderTripShell?.({
      pendingInvitesHTML,
      tripClosed,
      closedAt: closedDate,
      myRole,
      labels: {
        closedTitle: (typeof window.tbGetLang === 'function' && window.tbGetLang() === 'en') ? "Closed split" : "Partage clos",
        closedBody: (typeof window.tbGetLang === 'function' && window.tbGetLang() === 'en') ? "Balances are frozen from the closing snapshot." : "Les balances sont figées depuis le snapshot de clôture.",
        reopen: (typeof window.tbGetLang === 'function' && window.tbGetLang() === 'en') ? "Reopen" : "Réouvrir",
        expenseTitle: _tripT("trip.expense"),
        expenseHint: _tripT("trip.expense.quick_hint"),
        quickAddIncome: _tripT("trip.income.quick_add"),
        recapHistoryTitle: (typeof window.tbGetLang === 'function' && window.tbGetLang() === 'en') ? "Recap / History" : "Récap / Historique",
      },
      tripManagementHTML,
      editingExpenseId,
      isMobile: isTripMobileApp,
      canWrite,
      hasTrip: !!trip,
      quickAddLabel: tripQuickAddLabel,
      expenseFormHTML: _expenseFormHTML({ editingExpenseId, editingDraft, trip, canWrite, memberOptions, walletOptions, categoryOptions, modal: false }),
      linkAuditHTML,
      tabsHTML: window.UI?.tripView?.renderTripTabs?.({
        recapLabel: _tripT("trip.tabs.recap"),
        historyLabel: _tripT("trip.tabs.history"),
        escapeHTML,
      }) || "",
      balancesHTML: balHTML,
      settlementsHTML: pendingSettlementNotice + settlementsHTML,
      analysisHTML: tripAnalysisHTML,
      historyToolbarHTML: tripHistoryToolbarHTML,
      expensesHTML: expensesHTMLJoined,
      editExpenseModalHTML,
      escapeHTML,
    }) || `<div class="grid">${tripManagementHTML}</div>${linkAuditHTML}`;

    const expenseModalTemplate = _el("trip-expense-modal-template");
    if (expenseModalTemplate) {
      if (!window.UI?.createModal) throw new Error("Composant de fenetre indisponible.");
      _tripExpenseEditorModal = window.UI.createModal({
        id: "trip-expense-editor-modal",
        size: "xl",
        panelClass: "tb-trip-shared-modal tb-trip-expense-modal",
        title: expenseModalTemplate.dataset.title || _tripT("trip.expense"),
        subtitle: editingExpenseId ? _tripT("trip.expense.edit_hint") : _tripT("trip.expense.quick_hint"),
        contentHTML: expenseModalTemplate.innerHTML,
        initialFocus: "#trip-exp-label",
        closeLabel: "Fermer",
        onClose: async () => {
          _tripExpenseEditorModal = null;
          try {
            if (tripState.editingExpenseId) await _cancelEditExpense();
            else if (tripState.addExpenseOpen) {
              tripState.addExpenseOpen = false;
              await _renderUI();
            }
          } catch (error) {
            toastWarn(error?.message || String(error));
          }
        }
      });
      expenseModalTemplate.remove();
    } else if (_tripExpenseEditorModal) {
      _tripExpenseEditorModal.destroy();
      _tripExpenseEditorModal = null;
    }

    _renderTripContextHelp(root);

    if (editingDraft) {
      const paidSelInit = _el("trip-exp-paidby");
      if (paidSelInit && editingDraft.paidByMemberId) paidSelInit.value = editingDraft.paidByMemberId;
      const walletSelInit = _el("trip-exp-wallet");
      if (walletSelInit && editingDraft.walletId) walletSelInit.value = editingDraft.walletId;
      const catSelInit = _el("trip-exp-category");
      if (catSelInit && editingDraft.category) catSelInit.value = editingDraft.category;
      _tripBindExpenseSubcategoryUi(editingDraft.subcategory || '');
      const budgetStartInit = _el("trip-exp-budget-start");
      const budgetEndInit = _el("trip-exp-budget-end");
      if (budgetStartInit && editingDraft.budgetDateStart) budgetStartInit.value = editingDraft.budgetDateStart;
      if (budgetEndInit && editingDraft.budgetDateEnd) budgetEndInit.value = editingDraft.budgetDateEnd;
      const outSelInit = _el("trip-exp-out");
      if (outSelInit) outSelInit.value = editingDraft.outOfBudget ? "yes" : "no";
      const splitModeInit = _el("trip-split-mode");
      if (splitModeInit && editingDraft.split?.mode) splitModeInit.value = editingDraft.split.mode;
    } else {
      _tripBindExpenseSubcategoryUi('');
    }

    const sel = _el("trip-active");
    if (sel) {
      sel.onchange = async () => {
        _setActiveTripId(sel.value || null);
        if (typeof window.__tripRefresh === "function") await window.__tripRefresh({ activeOnly: true });
};
    }


    // Tabs: Récap / Historique (balances on left, settlements on right)
    const btnTabRecap = _el("trip-tab-recap");
    const btnTabHist = _el("trip-tab-history");
    const boxRecap = _el("trip-tab-content-recap");
    const boxHist = _el("trip-tab-content-history");

    function _setTripTab(tab) {
      const t = _setTripStoredTab(tab);
      if (boxRecap) boxRecap.style.display = (t === "recap") ? "" : "none";
      if (boxHist) boxHist.style.display = (t === "history") ? "" : "none";
      if (btnTabRecap) {
        btnTabRecap.classList.toggle("primary", t === "recap");
        btnTabRecap.classList.toggle("trip-tab-btn", t !== "recap");
        btnTabRecap.style.cssText = "";
      }
      if (btnTabHist) {
        btnTabHist.classList.toggle("primary", t === "history");
        btnTabHist.classList.toggle("trip-tab-btn", t !== "history");
        btnTabHist.style.cssText = "";
      }
    }

    if (btnTabRecap) btnTabRecap.onclick = () => _setTripTab("recap");
    if (btnTabHist) btnTabHist.onclick = () => _setTripTab("history");

    const applyHist = _el('trip-hist-apply');
    if (applyHist) applyHist.onclick = async () => {
      tripState.historyFilters = {
        category: _el('trip-hist-category')?.value || '',
        payer: _el('trip-hist-payer')?.value || '',
        participant: _el('trip-hist-participant')?.value || '',
        dateFrom: _el('trip-hist-date-from')?.value || '',
        dateTo: _el('trip-hist-date-to')?.value || '',
        amountMin: _el('trip-hist-amount-min')?.value || '',
        amountMax: _el('trip-hist-amount-max')?.value || '',
        q: _el('trip-hist-q')?.value || '',
      };
      await _renderUI();
      _setTripTab('history');
    };
    const resetHist = _el('trip-hist-reset');
    if (resetHist) resetHist.onclick = async () => {
      tripState.historyFilters = {};
      await _renderUI();
      _setTripTab('history');
    };

    let initialTab = _readTripStoredTab();
    _setTripTab(initialTab);

    const btnCreate = _el("trip-create");
    if (btnCreate) {
      btnCreate.onclick = async () => {
        try {
          const name = _el("trip-new-name").value.trim();
          if (!name) return toastWarn("Nom de trip requis.");
          const createdId = await _createTrip(name);
          if (typeof window.__tripRefresh === "function") await window.__tripRefresh({ forceTrips: true });
          toastOk("Trip créé.");
          if (tripState.activeTripId === createdId && _ownTripNameMember()?.name === "Moi") _openOwnTripNameDialog();
        } catch (e) {
          console.warn("[Trip] edit blocked", e);
          toastWarn(e?.message || String(e));
        }
      };
    }

    const forecastForm = _el("trip-settlement-forecast-form");
    if (forecastForm) forecastForm.onsubmit = async event => {
      event.preventDefault();
      const dueDate = _el("trip-settlement-forecast-date").value || null;
      const button = forecastForm.querySelector("button");
      const uid = sbUser?.id;
      if (button.disabled || !uid || trip?.user_id !== uid || trip.closed_at || tripState.activeTripId !== trip.id) return;
      if (dueDate && !window.TBKpiProjectionRules?.normalizeTripSettlementDate(dueDate)) return;
      button.disabled = true;
      try {
        if (await _tripShouldUseOfflineMode("trip:settlementForecast") || sbUser?.id !== uid) throw new Error();
        const { data, error } = await sb.from(TB_CONST.TABLES.trip_groups)
          .update({ expected_settlement_date: dueDate })
          .eq("id", trip.id).eq("user_id", uid).select("expected_settlement_date").single();
        if (error || !data || data.expected_settlement_date !== dueDate) throw new Error();
        if (sbUser?.id !== uid) return;
        trip.expected_settlement_date = dueDate;
        for (const row of [...tripState.globalNetRows, ...(state.tripNetBalances || [])]) {
          if ((row.trip_id || row.tripId) === trip.id) row.expectedSettlementDate = row.expected_settlement_date = dueDate;
        }
        _syncTripStateToAppState("trip:settlement_forecast");
        toastOk(_tripT("trip.settlement_forecast_saved"));
        window.renderKPI?.();
        window.tbRequestCashflowCurveRender?.();
      } catch (_) {
        toastWarn(_tripT("trip.settlement_forecast_save_error"));
      } finally {
        button.disabled = false;
      }
    };

    const btnDel = _el("trip-delete");
    if (btnDel) {
      btnDel.onclick = async () => {
        try {
          if (!tripState.activeTripId) return toastWarn("[Trip] Sélectionne un trip d\'abord.");
          if (!confirm("Supprimer ce trip ?")) return;
          const id = tripState.activeTripId;
          await _deleteTrip(id);
          if (typeof window.__tripRefresh === "function") await window.__tripRefresh({ activeOnly: true });
toastOk("Trip supprimé.");
        } catch (e) {
          toastWarn(e?.message || String(e));
        }
      };

    }

    const btnClose = _el("trip-close");
    if (btnClose) {
      btnClose.onclick = async () => {
        try {
          if (!tripState.activeTripId) return toastWarn("[Trip] Sélectionne un trip d'abord.");
          if (hasPendingPayer) return toastWarn("Confirme ou refuse les paiements en attente avant de clore ce voyage.");
          if (!confirm("Clore ce trip et figer les balances actuelles ?")) return;
          const { error } = await sb
            .from(TB_CONST.TABLES.trip_groups)
            .update({
              closed_at: new Date().toISOString(),
              closed_by: sbUser?.id || null,
              close_snapshot: tripState._lastCloseSnapshot || {},
            })
            .eq("id", tripState.activeTripId);
          if (error) throw error;
          await refresh();
          window.tbRequestCashflowCurveRender?.();
          toastOk("Trip clos et snapshot figé.");
        } catch (e) {
          toastWarn(e?.message || String(e));
        }
      };
    }

    const btnReopen = _el("trip-reopen");
    const btnReopenInline = _el("trip-reopen-inline");
    const handleReopenTrip = async () => {
      try {
        if (!tripState.activeTripId) return;
        if (!confirm("Réouvrir ce trip ? Les balances redeviendront dynamiques.")) return;
        const { error } = await sb
          .from(TB_CONST.TABLES.trip_groups)
          .update({ closed_at: null, closed_by: null, close_snapshot: null })
          .eq("id", tripState.activeTripId);
        if (error) throw error;
        await refresh();
        window.tbRequestCashflowCurveRender?.();
        toastOk("Trip réouvert.");
      } catch (e) {
        toastWarn(e?.message || String(e));
      }
    };
    if (btnReopen) {
      btnReopen.onclick = async () => {
        await handleReopenTrip();
      };
    }
    if (btnReopenInline) btnReopenInline.onclick = handleReopenTrip;

    const btnAddMem = _el("trip-add-member");
    if (btnAddMem) {
      btnAddMem.onclick = async () => {
        try {
          const name = _el("trip-member-name").value.trim();
          const email = (_el("trip-member-email")?.value || "").trim();
          if (!name) return toastWarn("Nom requis.");
          btnAddMem.disabled = true;
          const invited = await _addMember(name, email);
          if (typeof window.__tripRefresh === "function") await window.__tripRefresh({ activeOnly: true });
          toastOk(invited ? _tripT("trip.invite.ready_in_app") : "Participant ajouté.");
        } catch (e) {
          toastWarn(e?.message || String(e));
        } finally { btnAddMem.disabled = false; }
      };
    }

    root.querySelectorAll("[data-accept-pending-invite]").forEach(btn => {
      btn.onclick = async () => {
        try {
          const token = btn.getAttribute("data-accept-pending-invite");
          if (!token) return;
          btn.disabled = true;
          const invite = tripState.pendingInvites.find(row=>row.token===token);
          const joined = await _rpcAcceptInvite(token);
          const joinedId = joined?.trip_id || invite?.tripId;
          if (joinedId) {
            _setActiveTripId(joinedId);
            pendingOwnNamePrompt = {tripId:joinedId, uid:sbUser?.id};
          }
          tripState.pendingInvites = (tripState.pendingInvites || []).filter((row) => String(row?.token || "") !== String(token));
          _syncTripInviteNotification(tripState.pendingInvites);
          tripState._tripsLoaded = false;
          if (typeof window.__tripRefresh === "function") await window.__tripRefresh({ forceTrips: true });
          toastOk("[Trip] Invitation acceptée.");
        } catch (e) {
          toastWarn(e?.message || "[Trip] Invitation invalide/expirée.");
        } finally {
          try { btn.disabled = false; } catch (_) {}
        }
      };
    });

    root.querySelectorAll("[data-del-member]").forEach(btn => {
      btn.onclick = async () => {
        try {
          const id = btn.getAttribute("data-del-member");
          if (!id) return;
          if (!confirm("Supprimer ce participant ?")) return;
          await _deleteMember(id);
          if (typeof window.__tripRefresh === "function") await window.__tripRefresh({ activeOnly: true });
          toastOk("Participant supprimé.");
        } catch (e) {
          toastWarn(e?.message || String(e));
        }
      };
    });

    root.querySelectorAll("[data-rename-self]").forEach(btn=>{btn.onclick=_openOwnTripNameDialog;});

    root.querySelectorAll("[data-rename-member]").forEach(btn => {
      btn.onclick = async () => {
        try {
          const id = btn.getAttribute("data-rename-member");
          if (!id) return;
          const current = (tripState.members || []).find(m => m.id === id)?.name || "";
          const next = prompt("Nouveau nom du participant :", current);
          if (next === null) return;
          const name = String(next || "").trim();
          if (!name || name === String(current || "").trim()) return;
          await _renameMember(id, name);
          if (typeof window.__tripRefresh === "function") await window.__tripRefresh({ activeOnly: true });
          toastOk("Participant renommé.");
        } catch (e) {
          toastWarn(e?.message || String(e));
        }
      };
    });

    root.querySelectorAll("[data-resend-invite]").forEach(btn => {
      btn.onclick = async () => {
        try {
          const id = btn.getAttribute("data-resend-invite");
          if (!id) return;
          const invite = await _sendInviteForExistingMember(id);
          if (!invite) return;
          if (typeof window.__tripRefresh === "function") await window.__tripRefresh({ activeOnly: true });
          toastOk(`Invitation prete pour ${invite.email}. Lien copie.`);
        } catch (e) {
          toastWarn(e?.message || String(e));
        }
      };
    });


    function _syncExpenseWalletUI() {
      const paidSel = _el("trip-exp-paidby");
      const wSel = _el("trip-exp-wallet");
      const curSel = _el("trip-exp-currency");
      const curHelp = _el("trip-exp-currency-help");
      if (!paidSel || !wSel || !curSel) return;

      const isIncome = _normalizeTripEntryKind(_el("trip-exp-kind")?.value || tripState.editingExpenseDraft?.kind || "expense") === "income";
      const payer = members.find(m => m.id === paidSel.value) || null;
      const isMe = !!payer?.isMe;
      const wallets = _activeWallets();
      const selectedWallet = wallets.find(w => String(w.id || "") === String(wSel.value || "")) || null;

      wSel.disabled = !isMe;
      curSel.disabled = false;

      if (!isMe) {
        const currentCur = _normalizeCurrency(curSel.value || trip?.base_currency || state?.period?.baseCurrency || "THB");
        wSel.value = "";
        curSel.innerHTML = _tripCurrencyOptionsHTML(currentCur);
        curSel.value = currentCur;
        curSel.disabled = false;
        if (curHelp) curHelp.textContent = _tripT(isIncome
          ? "trip.expense.wallet_help.received_by_other"
          : "trip.expense.wallet_help.paid_by_other");
        return;
      }

      if (!wallets.length) {
        if (curHelp) curHelp.textContent = _tripT(isIncome
          ? "trip.expense.wallet_help.no_wallet_income"
          : "trip.expense.wallet_help.no_wallet_expense");
        return;
      }

      if (!selectedWallet) {
        const cur = _normalizeCurrency(curSel.value);
        const match = wallets.find(w => _normalizeCurrency(w?.currency) === cur) || wallets[0] || null;
        if (match) wSel.value = match.id;
      }

      const wallet = wallets.find(w => String(w.id || "") === String(wSel.value || "")) || null;
      const walletCur = _normalizeCurrency(wallet?.currency);
      if (walletCur) {
        curSel.innerHTML = `<option value="${escapeHTML(walletCur)}" selected>${escapeHTML(walletCur)}</option>`;
        curSel.value = walletCur;
        curSel.disabled = true;
      } else {
        const currentCur = _normalizeCurrency(curSel.value || trip?.base_currency || state?.period?.baseCurrency || "THB");
        curSel.innerHTML = _tripCurrencyOptionsHTML(currentCur);
        curSel.value = currentCur;
      }

      if (curHelp) {
        curHelp.textContent = walletCur
          ? _tripT("trip.expense.wallet_help.currency_linked", { currency: walletCur })
          : _tripT("trip.expense.wallet_help.select_wallet");
      }
    }

    function _syncExpenseKindUI() {
      const kindSel = _el("trip-exp-kind");
      const kind = _normalizeTripEntryKind(kindSel?.value || tripState.editingExpenseDraft?.kind || "expense");
      const isIncome = kind === "income";
      document.querySelectorAll(".trip-exp-income-only").forEach((node) => {
        node.hidden = !isIncome;
        if (isIncome) node.style.removeProperty("display");
        else node.style.setProperty("display", "none", "important");
      });

      const paidByLabel = _el("trip-exp-paidby-label");
      if (paidByLabel) paidByLabel.textContent = _tripT(isIncome ? "trip.income.received_by" : "trip.expense.paid_by");

      const submit = _el("trip-add-exp");
      if (submit && !tripState.editingExpenseId) {
        submit.textContent = isIncome
          ? (submit.dataset.incomeLabel || _tripT("trip.income.add"))
          : (submit.dataset.expenseLabel || _tripT("trip.expense.add"));
      }

      _syncExpenseWalletUI();
    }

    // Split UI (equal / percent / amount)
function _renderSplitParticipantsBox() {
  const box = _el("trip-split-participants-box");
  if (!box) return;

  const members = tripState.members || [];
  box.innerHTML = window.UI?.tripView?.renderTripSplitParticipants({
    members,
    selectedMemberIds: tripState.editingExpenseDraft?.split?.selectedMemberIds,
    title: _tripT("trip.expense.split.participants"),
    hint: _tripT("trip.expense.split.participants_hint"),
    meLabel: _tripT("trip.member.me"),
    escapeHTML,
  }) || "";

  box.querySelectorAll("[data-trip-split-member]").forEach(input => {
    input.onchange = () => _renderSplitBox();
  });
}

function _selectedSplitMemberIds() {
  const checked = Array.from(document.querySelectorAll("[data-trip-split-member]:checked"))
    .map(el => String(el.getAttribute("data-trip-split-member") || ""))
    .filter(Boolean);

  return checked;
}

function _renderSplitBox() {
      const box = _el("trip-split-box");
      if (!box) return;
      const mode = (_el("trip-split-mode")?.value || "equal");
      const members = tripState.members || [];
const selectedIds = _selectedSplitMemberIds();
const selectedSet = new Set(selectedIds);
const activeMembers = members.filter(m => selectedSet.has(String(m.id)));
const amt = Number(_el("trip-exp-amount")?.value || 0);

      // Preserve current inputs if re-rendering
      const prevPct = {};
      const prevAmt = {};
      let hadManualAmount = false;
      members.forEach(m => {
        const p = _el(`trip-split-pct-${m.id}`)?.value;
        const amtInput = _el(`trip-split-amt-${m.id}`);
        const a = amtInput && amtInput.dataset.auto !== "1" ? amtInput.value : undefined;
        if (p !== undefined) prevPct[m.id] = p;
        if (a !== undefined) { prevAmt[m.id] = a; hadManualAmount = true; }
      });

      const seedAmounts = members.reduce((acc, m) => {
        const seedAmt = editingDraft?.split?.amounts?.[m.id];
        acc[m.id] = prevAmt[m.id] ?? seedAmt ?? "";
        return acc;
      }, {});
      let autoParts = [];
      if (mode !== "amount") {
        box.dataset.auto = "0";
      }

      if (mode === "amount") {
        box.dataset.auto = hadManualAmount ? "0" : "1";
        autoParts = _computeSplitParts(amt, members, {
          mode: "amount_auto",
          selectedMemberIds: selectedIds,
          amounts: seedAmounts,
        });
      }

      box.innerHTML = window.UI?.tripView?.renderTripSplitBox({
        mode,
        members,
        selectedMemberIds: selectedIds,
        activeCount: activeMembers.length,
        amountAutoParts: autoParts,
        previousPercents: prevPct,
        previousAmounts: prevAmt,
        seedPercents: editingDraft?.split?.percents || {},
        seedAmounts,
        labels: {
          me: _tripT("trip.member.me"),
          equalSummary: _tripT("trip.expense.split.equal_summary", { count: activeMembers.length }),
          percentTotal: _tripT("trip.expense.split.percent_total"),
          rounding: _tripT("trip.expense.split.rounding"),
          participant: _tripT("trip.history.participant"),
          amount: _tripT("trip.expense.amount"),
        },
        escapeHTML,
      }) || "";

      if (mode === "amount") {
        box.insertAdjacentHTML("afterbegin", '<div id="trip-split-amount-status" class="pill" role="status" aria-live="polite"></div>');
        const updateStatus = () => {
          const statusEl = _el("trip-split-amount-status");
          const total = Number(_el("trip-exp-amount")?.value || 0);
          const assigned = members.reduce((sum, member) => {
              const input = _el(`trip-split-amt-${member.id}`);
              return sum + (!input?.disabled ? Number(input?.value || 0) : 0);
            }, 0);
          const remaining = Math.round((total - assigned) * 100) / 100;
          const currency = _tripResolveExpenseCurrency();
          if (!statusEl) return;
          statusEl.className = `pill ${remaining ? (remaining > 0 ? "warn" : "bad") : "good"}`;
          statusEl.textContent = remaining
            ? _tripT(remaining > 0 ? "trip.expense.split.remaining" : "trip.expense.split.over", {
                amount: `${Math.abs(remaining)}${currency ? ` ${currency}` : ""}`,
              })
            : _tripT("trip.expense.split.complete");
        };
        members.forEach(m => {
          const input = _el(`trip-split-amt-${m.id}`);
          if (input && !input.disabled) {
            input.oninput = () => {
              if (input.dataset.auto === "1") {
                box.querySelectorAll('input[id^="trip-split-amt-"][data-auto="1"]').forEach(other => {
                  if (other !== input) { other.value = ""; other.dataset.auto = "0"; }
                });
              }
              input.dataset.auto = "0";
              box.dataset.auto = "0";
              updateStatus();
            };
            input.onchange = _renderSplitBox;
            input.onblur = _renderSplitBox;
          }
        });
        updateStatus();
        return;
      }
      return;
    }

    const splitModeSel = _el("trip-split-mode");
    if (splitModeSel) splitModeSel.onchange = _renderSplitBox;

    const amtInp = _el("trip-exp-amount");
    if (amtInp) amtInp.oninput = () => {
      const mode = (_el("trip-split-mode")?.value || "equal");
      if (mode === "amount") _renderSplitBox();
    };

    _renderSplitParticipantsBox();
    _renderSplitBox();

    const btnAddExp = _el("trip-add-exp");
    if (btnAddExp) {
      btnAddExp.onclick = async () => {
  if (tripState._expenseSaving) return;
  try {
    tripState._expenseSaving = true;
    btnAddExp.disabled = true;

    const date = _el("trip-exp-date").value;
    const kind = _normalizeTripEntryKind(_el("trip-exp-kind")?.value || tripState.editingExpenseDraft?.kind || "expense");
    const incomeSource = _normalizeTripIncomeSource(_el("trip-exp-income-source")?.value || tripState.editingExpenseDraft?.incomeSource || "external");
    const incomeDueBack = _tripIncomeDueBack(_el("trip-exp-income-due")?.value || (tripState.editingExpenseDraft?.incomeDueBack === false ? "no" : "yes"));
    const label = _el("trip-exp-label").value.trim();
    const amount = _el("trip-exp-amount").value;
    const currency = _tripResolveExpenseCurrency();
    const paidByMemberId = _el("trip-exp-paidby").value;
    const walletId = _el("trip-exp-wallet")?.value || "";
    const category = _el("trip-exp-category")?.value || "Autre";
    const subcategory = String(_el("trip-exp-subcategory")?.value || '').trim() || '';
    const budgetDateStart = _el("trip-exp-budget-start")?.value || date;
    const budgetDateEnd = _el("trip-exp-budget-end")?.value || budgetDateStart || date;
    const outOfBudget = (_el("trip-exp-out")?.value || "no") === "yes";
    const split = (() => {
      const mode = (_el("trip-split-mode")?.value || "equal");
      const members = (tripState.members || []);
      const selectedMemberIds = _selectedSplitMemberIds();
      const percents = {};
      const amounts = {};
      if (mode === "percent") {
        members.forEach(m => {
          const v = _el(`trip-split-pct-${m.id}`)?.value;
          if (v !== undefined) percents[m.id] = v;
        });
      } else if (mode === "amount") {
        members.forEach(m => {
          const v = _el(`trip-split-amt-${m.id}`)?.value;
          if (v !== undefined) amounts[m.id] = v;
        });
      }
      return {
  mode: mode === "amount" && _el("trip-split-box")?.dataset?.auto === "1" ? "amount_auto" : mode,
  percents,
  amounts,
  selectedMemberIds
};
    })();

    if (editingExpenseId) {
      const expenseForm = { kind, incomeSource, incomeDueBack, date, label, amount, currency, paidByMemberId, walletId, category, subcategory, budgetDateStart, budgetDateEnd, outOfBudget, split };
      const offlineNow = (typeof window.tbShouldUseOfflineMode === "function")
        ? await window.tbShouldUseOfflineMode("trip:update_expense")
        : (typeof window.tbIsOfflineMode === "function" && window.tbIsOfflineMode());
      if (offlineNow) {
        await _queueTripExpenseMutation({ mode: "update", expenseId: editingExpenseId, form: expenseForm });
        tripState.editingExpenseId = null;
        tripState.editingExpenseDraft = null;
        await _renderUI();
        toastOk("Modification Trip en attente de synchro.");
        return;
      }
      const updatedExpenseId = await _updateExpense({
        expenseId: editingExpenseId,
        kind,
        incomeSource,
        incomeDueBack,
        date,
        label,
        amount,
        currency,
        paidByMemberId,
        walletId,
        category,
        subcategory,
        budgetDateStart,
        budgetDateEnd,
        outOfBudget,
        split
      });
      await _refreshAfterTripMutation("trip:update_expense", { expectExpenseId: updatedExpenseId || editingExpenseId });
      toastOk(kind === "income" ? "Entrée modifiée." : "Dépense modifiée.");
    } else {
      const expenseForm = { kind, incomeSource, incomeDueBack, date, label, amount, currency, paidByMemberId, walletId, category, subcategory, budgetDateStart, budgetDateEnd, outOfBudget, split };
      const offlineNow = (typeof window.tbShouldUseOfflineMode === "function")
        ? await window.tbShouldUseOfflineMode("trip:add_expense")
        : (typeof window.tbIsOfflineMode === "function" && window.tbIsOfflineMode());
      if (offlineNow) {
        await _queueTripExpenseMutation({ mode: "create", form: expenseForm });
        tripState.addExpenseOpen = false;
        await _renderUI();
        toastOk("Depense Trip en attente de synchro.");
        return;
      }
      const justJoined = (tripState.members || []).find(m => m.id === paidByMemberId && m.joined && !m.authUserId);
      if (justJoined) {
        await _loadActiveData();
        if (!(tripState.members || []).some(m => m.id === paidByMemberId && m.authUserId)) {
          throw new Error(_tripT("trip.payer.not_ready") + " " + _tripT("trip.payer.not_sent"));
        }
      }
      // Eligible online requests use the same durable, versioned receipt as
      // offline requests. Never fall back to the old write after queuing V2.
      const selectedPayer = (tripState.members || []).find(m => m.id === paidByMemberId);
      if (TRIP_PAYER_DECISION_V2_ENABLED && _webTripPilot() && kind === "expense" && !outOfBudget
          && selectedPayer?.authUserId && selectedPayer.authUserId !== sbUser?.id) {
        await _refreshTripPilotPermit();
        await _queueTripExpenseMutation({ mode: "create", form: expenseForm, requirePayerDecision: true });
        tripState.addExpenseOpen = false;
        await window.tbOfflineQueueSync?.("manual");
        await _renderUI();
        return;
      }
      const createdExpenseId = await _addExpense({
        kind,
        incomeSource,
        incomeDueBack,
        date,
        label,
        amount,
        currency,
        paidByMemberId,
        walletId,
        category,
        subcategory,
        budgetDateStart,
        budgetDateEnd,
        outOfBudget,
        split
      });
      tripState.addExpenseOpen = false;
      await _refreshAfterTripMutation("trip:add_expense", { expectExpenseId: createdExpenseId });
      toastOk(kind === "income" ? "Entrée ajoutée." : "Dépense ajoutée.");
    }
  } catch (e) {
    toastWarn(e?.message || String(e));
  } finally {
    tripState._expenseSaving = false;
    btnAddExp.disabled = false;
  }
};
    }

    const btnCancelEditExp = _el("trip-cancel-edit-exp");
    if (btnCancelEditExp) {
      btnCancelEditExp.onclick = async () => {
        try {
          if (editingExpenseId) await _cancelEditExpense();
          else {
            tripState.addExpenseOpen = false;
            await _renderUI();
          }
        } catch (e) {
          toastWarn(e?.message || String(e));
        }
      };
    }

    root.querySelectorAll("[data-trip-open-add-exp]").forEach(btn => {
      btn.onclick = async () => {
        try {
          tripState.addExpenseOpen = isTripMobileApp;
          tripState.editingExpenseId = null;
          tripState.editingExpenseDraft = { kind: "expense" };
          await _renderUI();
          setTimeout(() => { try { _el("trip-exp-label")?.focus(); } catch (_) {} }, 50);
        } catch (e) {
          toastWarn(e?.message || String(e));
        }
      };
    });

    root.querySelectorAll("[data-trip-open-add-income]").forEach(btn => {
      btn.onclick = async () => {
        try {
          tripState.addExpenseOpen = isTripMobileApp;
          tripState.editingExpenseId = null;
          tripState.editingExpenseDraft = { kind: "income", incomeSource: "external", incomeDueBack: true };
          await _renderUI();
          setTimeout(() => { try { _el("trip-exp-label")?.focus(); } catch (_) {} }, 50);
        } catch (e) {
          toastWarn(e?.message || String(e));
        }
      };
    });

    const kindSel = _el("trip-exp-kind");
    if (kindSel) kindSel.onchange = _syncExpenseKindUI;

    const paidSel = _el("trip-exp-paidby");
    if (paidSel) paidSel.onchange = _syncExpenseKindUI;

    const curInp = _el("trip-exp-currency");
    if (curInp) curInp.onchange = _syncExpenseWalletUI;

    const walletSel = _el("trip-exp-wallet");
    if (walletSel) walletSel.onchange = _syncExpenseWalletUI;

    _syncExpenseKindUI();


    // Settlement actions (only for transfers involving "me")
    tripState._buildSettlementMessage = _buildSettlementMessage; // expose for safety

    root.querySelectorAll("[data-settle-from][data-settle-to]").forEach(btn => {
      btn.onclick = async () => {
        try {
          const fromId = btn.getAttribute("data-settle-from");
          const toId = btn.getAttribute("data-settle-to");
          const cur = String(btn.getAttribute("data-settle-cur") || "").toUpperCase();
          const amt = Number(btn.getAttribute("data-settle-amt") || 0);

          if (!fromId || !toId || !cur || !(amt > 0)) throw new Error("Règlement invalide.");
          _openSettlementModal({ fromId, toId, currency: cur, amount: amt, members });
        } catch (e) {
          toastWarn(e?.message || String(e));
        }
      };
    });


    root.querySelectorAll("[data-settle-only][data-settle-from][data-settle-to]").forEach(btn => {
      btn.onclick = async () => {
        if (btn.disabled || _settleModalState?.pending) return;
        btn.disabled = true;
        try {
          const fromId = btn.getAttribute("data-settle-from");
          const toId = btn.getAttribute("data-settle-to");
          const cur = String(btn.getAttribute("data-settle-cur") || "").toUpperCase();
          const amt = Number(btn.getAttribute("data-settle-amt") || 0);
          if (!fromId || !toId || !cur || !(amt > 0)) throw new Error("Règlement invalide.");

          // Create a settlement event ONLY (does not touch wallets)
          btn._settlementState ||= { fromId, toId, currency: cur, amount: amt };
          _settleModalState = btn._settlementState;
          await _persistSettlementEventOnly();
          _settleModalState = null;

          toastOk("Règlement enregistré (sans wallet).");
        } catch (e) {
          toastWarn("[Trip] " + normalizeSbError(e));
        } finally {
          btn.disabled = false;
        }
      };
    });



    root.querySelectorAll("[data-cancel-settle]").forEach(btn => {
      btn.onclick = async () => {
        try {
          const id = btn.getAttribute("data-cancel-settle");
          if (!id) return;
          const ok = confirm("Annuler ce règlement et supprimer sa transaction wallet associée (si elle existe) ?");
          if (!ok) return;
          await _cancelSettlementEvent(id);
          if (typeof window.tbAfterMutationRefresh === "function") {
            await window.tbAfterMutationRefresh("trip:cancel_settlement", { trip: true });
          } else if (typeof window.__tripRefresh === "function") {
            await window.__tripRefresh({ activeOnly: true });
          }
          toastOk("Règlement annulé.");
        } catch (e) {
          toastWarn("[Trip] " + normalizeSbError(e));
        }
      };
    });


    const btnCopy = _el("trip-copy-settlements");
    if (btnCopy) {
      btnCopy.onclick = async () => {
        try {
          const tripName = (tripState.trips.find(t => t.id === tripState.activeTripId)?.name) || "Trip";
          const msg = (tripState._buildSettlementMessage || _buildSettlementMessage)(tripName, tripState.members || [], settlementsByCur);
          if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(msg);
            toastOk("Copié.");
          } else {
            prompt("Copie ce message :", msg);
          }
        } catch (e) {
          toastWarn(e?.message || String(e));
        }
      };
    }

    const btnShare = _el("trip-share-settlements");
    if (btnShare) {
      btnShare.onclick = async () => {
        try {
          const tripName = (tripState.trips.find(t => t.id === tripState.activeTripId)?.name) || "Trip";
          const msg = (tripState._buildSettlementMessage || _buildSettlementMessage)(tripName, tripState.members || [], settlementsByCur);
          if (navigator.share) {
            await navigator.share({ title: `Règlements • ${tripName}`, text: msg });
          } else if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(msg);
            toastOk("Copié (partage non supporté ici).");
          } else {
            prompt("Partage ce message :", msg);
          }
        } catch (e) {
          toastWarn(e?.message || String(e));
        }
      };
    }


root.querySelectorAll("[data-exp-docs]").forEach(btn => {
  btn.onclick = async () => {
    try {
      const id = btn.getAttribute("data-exp-docs");
      if (!id) return;
      await _openTripExpenseDocumentsModal(id);
    } catch (e) {
      toastWarn(e?.message || String(e));
    }
  };
});

    root.querySelectorAll('[data-exp-detail]').forEach(btn => {
  btn.onclick = async () => {
    try {
      const id = btn.getAttribute('data-exp-detail');
      const ex = (tripState.expenses || []).find(e => e.id === id);
      if (!ex) return;
      const members = tripState.members || [];
      const shares = (tripState.shares || []).filter(s => s.expenseId === id);
      _openExpenseDetailModal({ ex, shares, members });
    } catch (e) {
      toastWarn(e?.message || String(e));
    }
  };
});
root.querySelectorAll("[data-edit-exp]").forEach(btn => {
      btn.onclick = async () => {
        try {
          const id = btn.getAttribute("data-edit-exp");
          if (!id) return;
          await _beginEditExpense(id);
          try {
            setTimeout(() => { try { _el("trip-exp-label")?.focus(); } catch(_) {} }, 50);
          } catch(_) {}
          toastOk("Fenêtre de modification ouverte.");
        } catch (e) {
          toastWarn(e?.message || String(e));
        }
      };
    });
root.querySelectorAll("[data-del-exp]").forEach(btn => {
      btn.onclick = async () => {
        try {
          const id = btn.getAttribute("data-del-exp");
          const ex = (tripState.expenses || []).find(x => x.id === id) || null;
          const isLocked = ex ? await _expenseIsEditLocked(ex) : false;
          const confirmMsg = isLocked
            ? `Supprimer cette dépense ?

Cette suppression retirera aussi les liens budget/wallet associés.`
            : "Supprimer cette dépense ?";
          if (!confirm(confirmMsg)) return;
          await _deleteExpense(id);
          await _refreshAfterTripMutation("trip:delete_expense", { expectDeletedExpenseId: id });
          toastOk("Dépense supprimée.");
        } catch (e) {
          toastWarn(e?.message || String(e));
        }
      };
    });

    try {
      const focusId = String(window.__tbFocusTripExpenseId || "");
      if (focusId) {
        const safeId = (window.CSS && typeof CSS.escape === "function") ? CSS.escape(focusId) : focusId.replace(/"/g, '\\"');
        const row = root.querySelector(`[data-trip-expense-row="${safeId}"]`);
        const detailBtn = root.querySelector(`[data-exp-detail="${safeId}"]`);
        if (row) {
          window.__tbFocusTripExpenseId = "";
          row.scrollIntoView({ behavior: "smooth", block: "center" });
          row.style.boxShadow = "0 0 0 3px rgba(124,58,237,.35)";
          setTimeout(() => { try { row.style.boxShadow = ""; } catch (_) {} }, 2200);
        }
        if (detailBtn) setTimeout(() => { try { detailBtn.click(); } catch (_) {} }, 250);
      }
    } catch (_) {}

    // Move expense to another trip
    root.querySelectorAll("[data-move-exp]").forEach(btn => {
      btn.onclick = async () => {
        try {
          const expenseId = btn.getAttribute("data-move-exp");
          const sel = root.querySelector(`[data-move-trip="${expenseId}"]`);
          const newTripId = sel ? (sel.value || "") : "";
          if (!expenseId) return;
          if (!newTripId) return toastWarn("Choisis un trip cible.");

          const targetTrip = (tripState.trips || []).find(t => t.id === newTripId);
          const targetName = targetTrip?.name || "(trip)";
          const ok = confirm(`Déplacer cette dépense vers : ${targetName} ?`);
          if (!ok) return;

          btn.disabled = true;
          await _moveExpenseToTrip(expenseId, newTripId);
          if (typeof window.__tripRefresh === "function") await window.__tripRefresh({ activeOnly: true });
          toastOk("Dépense déplacée.");
        } catch (e) {
          toastWarn(e?.message || String(e));
        } finally {
          try { btn.disabled = false; } catch (_) {}
        }
      };
    });
  }

  // refresh options:
  // - activeOnly: skip reloading trip list if already loaded (faster after mutations)
  // - forceTrips: force reload trip list
  async function refresh(opts) {
    const o = opts || {};
    const needTrips = !!o.forceTrips || !tripState._tripsLoaded || !(tripState.trips || []).length;

    if (!o.activeOnly || needTrips) {
      await _loadTrips();
    }

    const focus = window.__tbTripNoticeFocus;
    if (focus) {
      window.__tbTripNoticeFocus = null;
      if (focus.uid === sbUser?.id && tripState.trips.some(t => t.id === focus.tripId)) {
        _setActiveTripId(focus.tripId);
        window.__tbFocusTripExpenseId = focus.expenseId;
        _setTripStoredTab("history");
      }
    }
    // Ensure activeTripId remains valid (even in activeOnly mode)
    if (tripState.activeTripId && !(tripState.trips || []).some(t => t.id === tripState.activeTripId)) {
      tripState.activeTripId = tripState.trips[0]?.id || null;
    }
    if (!tripState.activeTripId && (tripState.trips || []).length) {
      tripState.activeTripId = tripState.trips[0]?.id || null;
    }

    if (tripState.activeTripId) _setActiveTripId(tripState.activeTripId);
    await _refreshTripInviteNotification();
    await _loadActiveData();
    if (o.refreshNet && o.activeOnly && !needTrips) {
      await _loadTripGlobalNetRows();
      _syncTripStateToAppState("trip:net_balances");
    }
    await _renderUI();
    if (pendingOwnNamePrompt && pendingOwnNamePrompt.uid !== sbUser?.id) pendingOwnNamePrompt = null;
    if (pendingOwnNamePrompt?.tripId === tripState.activeTripId && _ownTripNameMember()) {
      pendingOwnNamePrompt = null;
      _openOwnTripNameDialog();
    }
  }
    // Expose for modal callbacks
    window.__tripRefresh = refresh;
    window.tbTripEditExpense = async function tbTripEditExpense(expenseId, opts = {}) {
      const id = String(expenseId || '').trim();
      if (!id) throw new Error("Dépense introuvable.");
      const requestedTripId = String(opts?.tripId || '').trim();
      if (requestedTripId && requestedTripId !== String(tripState.activeTripId || '')) {
        _setActiveTripId(requestedTripId);
        await refresh({ activeOnly: true });
      } else if (!(tripState.expenses || []).some((ex) => String(ex?.id || '') === id)) {
        await refresh({ activeOnly: true });
      }
      await _beginEditExpense(id);
    };


  // Exposed function expected by navigation
  window.renderTrip = async function renderTrip() {
    const root = _root();
    if (!root) return;

    root.innerHTML = `<div class="card"><div class="muted">${escapeHTML(_tripT("common.loading"))}</div></div>`;
    try {
      const offline = await _tripShouldUseOfflineMode("trip:render");
      if (!offline) {
        await _ensureSession();
        await _acceptInviteFromURL();
        void _refreshTripPilotPermit();
      }
      if (typeof window.__tripRefresh === "function") await window.__tripRefresh({ activeOnly: !pendingOwnNamePrompt });
} catch (e) {
      root.innerHTML = `
        <div class="card">
          <h2>Trip</h2>
          <div class="bad" style="margin-top:8px;">Erreur: ${escapeHTML(e?.message || String(e))}</div>
          <div class="muted" style="margin-top:8px;">
            Si tu viens de te connecter, recharge la page.
          </div>
        </div>
      `;
    }
  };

  try {
    window.tbOnLangChange = window.tbOnLangChange || [];
    if (!window.__tbTripLangBound) {
      window.__tbTripLangBound = true;
      window.tbOnLangChange.push(() => {
        try {
          if (typeof window.renderTrip === "function") window.renderTrip();
        } catch (_) {}
      });
    }
  } catch (_) {}
})();
