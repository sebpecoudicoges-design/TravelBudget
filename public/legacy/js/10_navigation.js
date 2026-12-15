/* =========================
   Navigation
   ========================= */
function tbHasVerifiedMemberPlus() {
  const uid = window.sbUser?.id;
  return Boolean(uid && window.__tbMemberPlusUid === uid);
}
function tbCanUseDailyModules() {
  if (!window.sbUser?.id) return false;
  return window.TBModuleAccess?.canAccessDailyModules?.(window.sbRole, tbHasVerifiedMemberPlus()) === true;
}
function setActiveTab(view) {
  if (["sport", "nutrition", "work", "health"].includes(view) && !tbCanUseDailyModules()) view = "dashboard";
  if ((view === "testing" || view === "support") && !tbCanNavigateTo(view, window.sbRole)) view = "validation";
  try {
    document.body.dataset.tbView = String(view || "dashboard");
    document.body.classList.toggle("tb-view-dashboard", view === "dashboard");
  } catch (_) {}
  if (view !== "support") window.clearSupportAdmin?.();
  const tabs = [
    ["dashboard", "tab-dashboard", "view-dashboard"],
    ["transactions", "tab-transactions", "view-transactions"],
    ["subscriptions", "tab-subscriptions", "view-subscriptions"],
    ["settings", "tab-settings", "view-settings"],
    ["analysis", "tab-analysis", "view-analysis"],
    ["accounting", "tab-accounting", "view-accounting"],
    ["budget", "tab-budget", "view-budget"],
    ["assets", "tab-assets", "view-assets"],
    ["documents", "tab-documents", "view-documents"],
    ["inbox", "tab-inbox", "view-inbox"],
    ["sport", "tab-sport", "view-sport"],
    ["work", "tab-work", "view-work"],
    ["nutrition", "tab-nutrition", "view-nutrition"],
    ["notifications", "tab-notifications", "view-notifications"],
    ["support", "tab-support", "view-support"],
    ["trip", "tab-trip", "view-trip"],
    ["testing", "tab-testing", "view-testing"],
    ["members", "tab-members", "view-members"],
    ["help", "tab-help", "view-help"],
    ["validation", null, "view-validation"],
  ];
  for (const [name, tabId, viewId] of tabs) {
    const tab = document.getElementById(tabId);
    const viewEl = document.getElementById(viewId);
    if (tab) {
      tab.classList.toggle("active", name === view);
      if (name === view) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    }
    if (viewEl) viewEl.classList.toggle("hidden", name !== view);
  }
}
function tbCanNavigateTo(view, role) {
  if (["sport", "nutrition", "work", "health"].includes(view)) return tbCanUseDailyModules();
  if (window.TBModuleAccess?.canAccessAppView) return window.TBModuleAccess.canAccessAppView(view, role);
  if (view === "members" || view === "notifications" || view === "support") return role === "admin";
  if (view === "testing") return false;
  return !!document.getElementById(`view-${view}`);
}
function showView(view, options) {
  const previousView = window.activeView || activeView;
  try { if (typeof window.tbApplyUiModeToDocument === "function") window.tbApplyUiModeToDocument(); } catch (_) {}
  if (view === "health") view = "nutrition";
  const role = String(window.sbRole || "").trim().toLowerCase();
  if (["sport", "nutrition", "work"].includes(view) && !tbCanUseDailyModules()) view = "dashboard";
  view = window.TBModuleAccess?.resolveAppView?.(view, role, tbHasVerifiedMemberPlus()) || (tbCanNavigateTo(view, role) ? view : "validation");
  activeView = view;
  try { if (typeof window !== "undefined") window.activeView = view; } catch (_) {}
  try { if (window.tbBus && typeof window.tbBus.emit === "function") window.tbBus.emit("view:changed", { view }); } catch (_) {}
  setActiveTab(view);
  const moduleGuide = { budget: "budget", subscriptions: "subscriptions", trip: "partage" }[view];
  const guideUid = window.sbUser?.id;
  if (moduleGuide && guideUid) {
    const isCurrent = () => window.sbUser?.id === guideUid && (window.activeView || activeView) === view;
    void import(new URL("guided-setup/module-videos.js", document.baseURI).href)
      .then(({ mountEntryVideo }) => {
        if (isCurrent()) mountEntryVideo(document.getElementById(`view-${view}`), moduleGuide, window.tbGetLang?.() || "fr", { uid: guideUid, isCurrent });
      }).catch(() => {}); // Optional guides never prevent a module from opening.
  }
  if (view === "accounting") {
    window.tbOpenAccounting?.().catch(() => {
      const root = document.getElementById('accounting-root');
      if (root) root.textContent = 'Comptabilité indisponible. Rouvre cet onglet pour réessayer.';
    });
  }
  if (view === "transactions") {
    renderTransactions();
    try { if (typeof window.tbEnsureDeferredData === "function") window.tbEnsureDeferredData("transactions"); } catch (_) {}
  }
  if (view === "subscriptions") {
    const showSubscriptions = async () => {
      if ((window.activeView || activeView) !== "subscriptions") return;
      window.renderRecurringRules?.("navigation");
      await window.tbEnsureDeferredData?.("subscriptions");
      if ((window.activeView || activeView) === "subscriptions") window.renderRecurringRules?.("navigation:loaded");
    };
    const onSubscriptionsError = (error) => {
      console.error("[TB] Subscriptions load failed", error);
      if ((window.activeView || activeView) === "subscriptions") alert(`Abonnements indisponibles : ${error?.message || error}`);
    };
    if (typeof window.renderRecurringRules === "function") void showSubscriptions().catch(onSubscriptionsError);
    else if (typeof window.tbLoadLegacyDomain === "function") {
      const root = document.getElementById("subscriptions-root");
      if (root) root.innerHTML = `<div class="card"><div class="muted">Chargement abonnements...</div></div>`;
      window.tbLoadLegacyDomain("subscriptions").then(showSubscriptions).catch(onSubscriptionsError);
    }
  }
  if (view === "budget") renderSettings();
  if (view === "settings") {
    renderSettings();
    initPaletteUI();
    try { if (typeof window.tbEnsureGovernanceData === "function") window.tbEnsureGovernanceData("settings"); } catch (_) {}
  }
  if (view === "analysis") {
    // A ready ad can be shown only at the deliberate tab transition, never
    // after the user has begun reading or on reload/deep-link/refresh.
    if (previousView !== "analysis" && options?.userNavigation === true) {
      try { window.tbShowAnalysisInterstitial?.(); } catch (_) {}
    }
    const root = document.getElementById("analysis-summary");
    if (root) root.innerHTML = `<div class="muted">Chargement analyse...</div>`;
    const renderAnalysis = async () => {
      try {
        if (typeof window.tbEnsureDeferredData === "function") await window.tbEnsureDeferredData("analysis");
        if ((window.activeView || activeView) !== "analysis") return;
        if (typeof window.tbRequestAnalysisRender === "function") window.tbRequestAnalysisRender("navigation");
        else if (typeof window.renderBudgetAnalysis === "function") await window.renderBudgetAnalysis();
      } catch (e) {
        console.error("[TB] Analysis render failed", e);
        alert(`Analyse indisponible : ${e?.message || e}`);
      }
    };
    if (typeof window.renderBudgetAnalysis === "function") {
      renderAnalysis();
    } else if (typeof window.tbLoadLegacyDomain === "function") {
      window.tbLoadLegacyDomain("analysis").then(renderAnalysis).catch((e) => {
        console.error("[TB] Analysis lazy load failed", e);
        alert(`Analyse indisponible : ${e?.message || e}`);
      });
    }
  }
  if (view === "assets") {
    if (typeof window.renderAssets === "function") window.renderAssets("navigation");
    else if (typeof window.tbLoadLegacyDomain === "function") {
      window.tbLoadLegacyDomain("assets").then(() => {
        if ((window.activeView || activeView) === "assets" && typeof window.renderAssets === "function") window.renderAssets("navigation:lazy");
      }).catch((e) => {
        console.error("[TB] Assets lazy load failed", e);
        alert(`Patrimoine indisponible : ${e?.message || e}`);
      });
    }
  }
  if (view === "documents") {
    if (typeof window.renderDocuments === "function") window.renderDocuments("navigation");
    else if (typeof window.tbLoadLegacyDomain === "function") {
      const root = document.getElementById("documents-root");
      if (root) root.innerHTML = `<div class="muted">Chargement documents...</div>`;
      window.tbLoadLegacyDomain("documents").then(() => {
        if ((window.activeView || activeView) === "documents" && typeof window.renderDocuments === "function") window.renderDocuments("navigation:lazy");
      }).catch((e) => {
        console.error("[TB] Documents lazy load failed", e);
        alert(`Documents indisponibles : ${e?.message || e}`);
      });
    }
  }
  if (view === "inbox") {
    if (typeof window.renderInbox === "function") window.renderInbox("navigation");
    else if (typeof window.tbLoadLegacyDomain === "function") {
      const root = document.getElementById("inbox-root");
      if (root) root.innerHTML = `<div class="muted">Chargement à traiter...</div>`;
      window.tbLoadLegacyDomain("inbox").then(() => {
        if ((window.activeView || activeView) === "inbox" && typeof window.renderInbox === "function") window.renderInbox("navigation:lazy");
      }).catch((e) => {
        console.error("[TB] Inbox lazy load failed", e);
        alert(`À traiter indisponible : ${e?.message || e}`);
      });
    }
  }
  if (view === "sport") {
    if (typeof window.renderSport === "function") window.renderSport("navigation");
    else if (typeof window.tbLoadLegacyDomain === "function") {
      const root = document.getElementById("sport-root");
      if (root) root.innerHTML = `<div class="muted">Chargement sport...</div>`;
      window.tbLoadLegacyDomain("sport").then(() => {
        if ((window.activeView || activeView) === "sport" && typeof window.renderSport === "function") window.renderSport("navigation:lazy");
      }).catch((e) => {
        console.error("[TB] Sport lazy load failed", e);
        alert(`Sport indisponible : ${e?.message || e}`);
      });
    }
  }
  if (view === "work") {
    if (typeof window.renderWork === "function") window.renderWork("navigation");
    else if (typeof window.tbLoadLegacyDomain === "function") {
      const root = document.getElementById("work-root");
      if (root) root.innerHTML = `<div class="muted">Chargement travail...</div>`;
      window.tbLoadLegacyDomain("work").then(() => {
        if ((window.activeView || activeView) === "work" && typeof window.renderWork === "function") window.renderWork("navigation:lazy");
      }).catch((e) => {
        console.error("[TB] Work lazy load failed", e);
        alert(`Travail indisponible : ${e?.message || e}`);
      });
    }
  }
  if (view === "nutrition") {
    if (typeof window.renderNutrition === "function") window.renderNutrition("navigation");
    else if (typeof window.tbLoadLegacyDomain === "function") {
      const root = document.getElementById("nutrition-root");
      if (root) root.innerHTML = `<div class="muted">Chargement alimentation...</div>`;
      window.tbLoadLegacyDomain("nutrition").then(() => {
        if ((window.activeView || activeView) === "nutrition" && typeof window.renderNutrition === "function") window.renderNutrition("navigation:lazy");
      }).catch((e) => {
        console.error("[TB] Nutrition lazy load failed", e);
        alert(`Alimentation indisponible : ${e?.message || e}`);
      });
    }
  }
  if (view === "notifications") {
    if (typeof window.renderNotifications === "function") window.renderNotifications("navigation");
    else if (typeof window.tbLoadLegacyDomain === "function") {
      const root = document.getElementById("notifications-root");
      if (root) root.innerHTML = `<div class="card"><div class="muted">Chargement notifications...</div></div>`;
      window.tbLoadLegacyDomain("notifications").then(() => {
        if ((window.activeView || activeView) === "notifications" && typeof window.renderNotifications === "function") window.renderNotifications("navigation:lazy");
      }).catch((e) => {
        console.error("[TB] Notifications lazy load failed", e);
        alert(`Notifications indisponibles : ${e?.message || e}`);
      });
    }
  }
  if (view === "dashboard") {
    try {
      if (typeof window.tbRenderDashboardCritical === "function") window.tbRenderDashboardCritical("navigation:dashboard", { cashflow: false });
      else if (typeof window.renderAll === "function") window.renderAll();
    } catch (_) {}
    try { if (typeof window.tbEnsureCashflowCurve === "function") window.tbEnsureCashflowCurve("navigation:dashboard"); } catch (_) {}
    if (typeof tbRequestRedrawCharts === "function") tbRequestRedrawCharts("10_navigation.js"); else redrawCharts();
  }
  if (view === "trip") {
    if (typeof window.renderTrip === "function") window.renderTrip();
    else if (typeof window.tbLoadLegacyDomain === "function") {
      const root = document.getElementById("trip-root");
      if (root) root.innerHTML = `<div class="card"><div class="muted">Chargement partage...</div></div>`;
      window.tbLoadLegacyDomain("trip").then(() => {
        if ((window.activeView || activeView) === "trip" && typeof window.renderTrip === "function") window.renderTrip("navigation:lazy");
      }).catch((e) => {
        console.error("[TB] Trip lazy load failed", e);
        alert(`Partage indisponible : ${e?.message || e}`);
      });
    }
  }
  if (view === "members") {
    if (typeof window.renderMembersAdmin === "function") window.renderMembersAdmin();
    else if (typeof window.tbLoadLegacyDomain === "function") {
      const root = document.getElementById("members-root");
      if (root) root.innerHTML = `<div class="card"><div class="muted">Chargement membres...</div></div>`;
      window.tbLoadLegacyDomain("trip").then(() => {
        if ((window.activeView || activeView) === "members" && typeof window.renderMembersAdmin === "function") window.renderMembersAdmin("navigation:lazy");
      }).catch((e) => {
        console.error("[TB] Members lazy load failed", e);
        alert(`Membres indisponible : ${e?.message || e}`);
      });
    }
  }
  if (view === "testing") {
    if (typeof window.renderTestCampaignApp === "function") window.renderTestCampaignApp("navigation");
  }
  if (view === "support") {
    const root = document.getElementById("support-admin-root");
    const stillHere = () => (window.activeView || activeView) === "support" && tbCanNavigateTo("support", window.sbRole);
    if (typeof window.renderSupportAdmin === "function") window.renderSupportAdmin();
    else if (root && typeof window.tbLoadLegacyDomain === "function") {
      root.textContent = window.tbT?.("support.loading") || "Chargement du support…";
      window.tbLoadLegacyDomain("help").then(() => {
        if (stillHere()) window.renderSupportAdmin?.();
      }).catch(() => {
        if (stillHere()) root.textContent = window.tbT?.("support.unavailable") || "Support indisponible. Rouvre cet onglet pour réessayer.";
      });
    }
  }
  if (view === "help") {
    if (typeof renderHelpFaq === "function") renderHelpFaq();
    else if (typeof window.tbLoadLegacyDomain === "function") {
      const root = document.getElementById("help-root");
      let status = root?.querySelector("[data-help-loading]");
      if (root && !status) {
        status = document.createElement("div");
        status.className = "muted";
        status.setAttribute("data-help-loading", "");
        status.setAttribute("role", "status");
        status.textContent = "Chargement aide...";
        root.prepend(status);
      }
      window.tbLoadLegacyDomain("help").then(() => {
        if ((window.activeView || activeView) === "help" && typeof window.renderHelpFaq === "function") window.renderHelpFaq("navigation:lazy");
      }).catch((e) => {
        console.error("[TB] Help lazy load failed", e);
        alert(`Aide indisponible : ${e?.message || e}`);
      }).finally(() => status?.remove());
    }
  }
}



function syncTabsForRole() {
  const role = String(window.sbRole || "").trim().toLowerCase();
  const roleState = window.TBModuleAccess?.roleUiState?.(role)
    || { role: role === "admin" || role === "test" ? role : "user", isAdmin: role === "admin", isTester: role === "test" };
  const guarded = ['notifications', 'members', 'testing', 'support'];
  try {
    document.body.classList.toggle("tb-role-admin", roleState.isAdmin);
    document.body.classList.toggle("tb-role-test", roleState.isTester);
    document.body.dataset.tbRole = roleState.role;
    document.body.classList.toggle("tb-allow-daily", tbCanUseDailyModules());
  } catch (_) {}
  for (const name of guarded) {
    const tab = document.getElementById(`tab-${name}`);
    if (tab) tab.style.display = tbCanNavigateTo(name, role) ? 'flex' : 'none';
  }
  if (typeof activeView !== 'undefined' && !tbCanNavigateTo(activeView, role)) {
    showView(['sport', 'nutrition', 'work', 'health'].includes(activeView) ? 'dashboard' : 'validation');
  }
}
