/* =========================
   Supabase config
   ========================= */

const SUPABASE_URL = "https://obznbrzarhvmlbprcfie.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_xMHxyW0Cs9oRpGQsdatnyA_JIaaAC0D";
window.SUPABASE_URL = SUPABASE_URL;
window.__TB_SUPABASE_URL = SUPABASE_URL;
window.SUPABASE_ANON_KEY = SUPABASE_ANON_KEY;
window.__TB_SUPABASE_ANON_KEY = SUPABASE_ANON_KEY;

function tbSupabaseFetch(input, init) {
  const url = String(typeof input === "string" ? input : (input && input.url) || "");
  let endpoint;
  try { endpoint = new URL(url); } catch (_) {}
  const isProjectRequest = endpoint?.origin === SUPABASE_URL;
  const operation = isProjectRequest ? ({
    auth: "auth", rest: endpoint.pathname.startsWith("/rest/v1/rpc/") ? "rpc" : "rest",
    storage: "storage", functions: "functions",
  })[endpoint.pathname.split("/")[1]] : null;
  const method = String(init?.method || input?.method || "GET").toUpperCase();
  const clock = () => globalThis.performance?.now?.() ?? Date.now();
  const start = clock();
  const technical = (status) => ({ operation, method, status, duration: clock() - start });
  try {
    if (isProjectRequest && typeof window.tbIsOfflineMode === "function" && window.tbIsOfflineMode()) {
      return Promise.reject(new TypeError("Offline mode: Supabase request skipped"));
    }
  } catch (_) {}
  return fetch(input, init).then((res) => {
    try {
      if (isProjectRequest && res && res.status < 500 && typeof window.tbClearNetworkUnavailable === "function") {
        window.tbClearNetworkUnavailable();
      }
    } catch (_) {}
    if (operation && res.status >= 400 && !endpoint.pathname.startsWith("/rest/v1/app_error_logs")) {
      try {
        window.__errorBus?.push?.({ type: "supabase.fetch.error", message: "Supabase HTTP " + res.status, localOnly: true, technical: technical(res.status) });
      } catch (_) {}
    }
    return res;
  }).catch((err) => {
    try {
      const cancelled = err?.name === "AbortError" || init?.signal?.aborted || input?.signal?.aborted;
      if (isProjectRequest && !cancelled && typeof window.tbReportNetworkFailure === "function") {
        window.tbReportNetworkFailure(err?.name || "supabase-fetch-failed");
      }
    } catch (_) {}
    try {
      if (operation && !endpoint.pathname.startsWith("/rest/v1/app_error_logs") && err?.name !== "AbortError" && !init?.signal?.aborted && !input?.signal?.aborted && window.__errorBus && typeof window.__errorBus.push === "function") {
        window.__errorBus.push({
          type: "supabase.fetch.error",
          message: err?.message || String(err),
          error: err,
          technical: technical(null),
        });
      }
    } catch (_) {}
    throw err;
  });
}

const sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  global: {
    fetch: tbSupabaseFetch,
  },
  auth: {
    detectSessionInUrl: true,
    persistSession: true,
    autoRefreshToken: true,
  },
});
// Expose Supabase client for Doctor/debug
window.sb = sb;
window.__TB_SB__ = sb;

/* =========================
   Auth scope guard (Trip)
   - Prevent cross-account leakage from localStorage caches
   ========================= */
(function () {
  const LAST_UID_KEY = "travelbudget_last_auth_uid_v1";
  const TRIP_PREFIX = "travelbudget_trip_";
  const TRIP_ACTIVE_KEY = "travelbudget_trip_active_id_v1";
  const SESSION_SCOPED_KEYS = [
    "travelbudget_active_travel_id_v1",
    "travelbudget_active_period_id_v1",
    "travelbudget_cashflow_curve_scope_v1",
    "travelbudget_cashflow_curve_range_v1",
  ];

  function _lsSafeGet(k) {
    try { return localStorage.getItem(k); } catch (_) { return null; }
  }
  function _lsSafeSet(k, v) {
    try { localStorage.setItem(k, v); } catch (_) {}
  }

  function tbClearTripLocalState() {
    try {
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (k === TRIP_ACTIVE_KEY || k.startsWith(TRIP_PREFIX)) toRemove.push(k);
      }
      SESSION_SCOPED_KEYS.forEach((k) => toRemove.push(k));
      Array.from(new Set(toRemove)).forEach((k) => { try { localStorage.removeItem(k); } catch (_) {} });
    } catch (_) {}
  }

  // Expose for debugging/manual recovery
  window.tbClearTripLocalState = tbClearTripLocalState;

  // Call this whenever auth user changes (login/logout/switch account)
  window.tbAuthScopeSync = function tbAuthScopeSync(currentUid) {
    const uid = currentUid || "";
    const prev = _lsSafeGet(LAST_UID_KEY) || "";
    if (prev !== uid) {
      window.__tbMemberPlusUid = null;
      try { window.sbRole = "user"; } catch (_) {}
      try { if (typeof window.syncTabsForRole === "function") window.syncTabsForRole(); } catch (_) {}
      tbClearTripLocalState();
      _lsSafeSet(LAST_UID_KEY, uid);
      try {
        window.dispatchEvent(new CustomEvent("tb:auth_scope_changed", { detail: { prev, uid } }));
      } catch (_) {}
      try {
        const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(String(location.hostname || ""));
        console.warn("[AuthScope] user changed -> cleared scoped local state", isLocal
          ? { prev, uid }
          : { hadPrev: !!prev, hasUid: !!uid });
      } catch (_) {}
    }
    return { prev, uid, changed: prev !== uid };
  };
})();




/* =========================
   Freeze mode (V6.5)
   - Enable with ?freeze=1 to prevent any write to Supabase from the browser
   ========================= */
(function () {
  try {
    const qs = new URLSearchParams(location.search || "");
    const freeze = qs.get("freeze") === "1" || qs.get("freeze") === "true";
    window.TB_FREEZE = freeze;

    if (!freeze) return;

    console.warn("[TB_FREEZE] Write operations are disabled (read-only mode).");

    const _origRpc = sb.rpc.bind(sb);
    sb.rpc = function (fnName, args, options) {
      const name = String(fnName || "");
      // Allow read-only RPCs if you ever add them; block everything by default.
      return Promise.reject(new Error(`[TB_FREEZE] RPC blocked: ${name}`));
    };

    const _origFrom = sb.from.bind(sb);
    sb.from = function (table) {
      const q = _origFrom(table);
      const wrap = (method) => {
        if (typeof q[method] !== "function") return;
        const _orig = q[method].bind(q);
        q[method] = function () {
          return Promise.reject(new Error(`[TB_FREEZE] ${method} blocked on ${String(table)}`));
        };
      };
      ["insert","update","delete","upsert"].forEach(wrap);
      return q;
    };
  } catch (e) {
    console.warn("[TB_FREEZE] init failed", e);
  }
})();
let sbUser = null;
window.sbUser = null;
let activeView = "dashboard";
if (typeof window !== "undefined") window.activeView = activeView;
let redrawPending = false;

const THEME_KEY = "travelbudget_theme_v1";
const ACTIVE_PERIOD_KEY = "travelbudget_active_period_id_v1";

/* Palette sync */
const PALETTE_KEY = "travelbudget_palette_v1";
const PRESET_KEY = "travelbudget_palette_preset_v1";

/* Presets */
const PALETTES = {
  "Ocean":   { accent:"#2563eb", good:"#16a34a", warn:"#f59e0b", bad:"#ef4444" },
  "Sunset":  { accent:"#f97316", good:"#22c55e", warn:"#fbbf24", bad:"#ef4444" },
  "Grape":   { accent:"#7c3aed", good:"#22c55e", warn:"#f59e0b", bad:"#fb7185" },
  "Mint":    { accent:"#06b6d4", good:"#22c55e", warn:"#fbbf24", bad:"#f43f5e" },
  "Rose":    { accent:"#e11d48", good:"#22c55e", warn:"#fbbf24", bad:"#ef4444" },
  "Mono":    { accent:"#334155", good:"#16a34a", warn:"#f59e0b", bad:"#ef4444" },
  "Custom":  null,
};

let editingTxId = null;


/* =========================
   Auth redirect handler
   (Invite / Recovery flow)
   ========================= */

async function handleAuthRedirectFlow() {

  const hash = window.location.hash || "";
  const search = window.location.search || "";
  const params = new URLSearchParams(search || "");
  const hashParams = new URLSearchParams(String(hash || "").replace(/^#/, ""));
  const flowType = String(hashParams.get("type") || params.get("type") || "").toLowerCase();
  const hasOAuthCode = !!params.get("code");

  const isPasswordFlow = flowType === "recovery" || flowType === "invite";
  if (hasOAuthCode && !isPasswordFlow) {
    sessionStorage.setItem("tb_post_auth_redirect", "1");
    return;
  }

  if (!isPasswordFlow) return;

  const { data: sessionData } = await sb.auth.getSession();
  if (!sessionData?.session) return;

  // Affiche écran set password
  document.body.innerHTML = `
    <div style="display:flex;justify-content:center;align-items:center;height:100vh;font-family:sans-serif;">
      <div style="max-width:420px;width:100%;">
        <h2>Définir un nouveau mot de passe</h2>

        <input id="new-password" type="password"
          placeholder="Nouveau mot de passe (min 8 caractères)"
          style="width:100%;padding:10px;margin-top:14px;" />

        <input id="new-password-2" type="password"
          placeholder="Confirmer le mot de passe"
          style="width:100%;padding:10px;margin-top:10px;" />

        <button id="save-password"
          style="margin-top:14px;padding:10px;width:100%;">
          Valider
        </button>

        <div id="pwd-status" style="margin-top:10px;"></div>
      </div>
    </div>
  `;

  const statusEl = document.getElementById("pwd-status");
  const btn = document.getElementById("save-password");

  btn.onclick = async () => {
    const p1 = document.getElementById("new-password").value || "";
    const p2 = document.getElementById("new-password-2").value || "";

    if (p1.length < 8) {
      statusEl.textContent = "Mot de passe trop court.";
      return;
    }

    if (p1 !== p2) {
      statusEl.textContent = "Les mots de passe ne correspondent pas.";
      return;
    }

    statusEl.textContent = "Mise à jour...";

    const { error } = await sb.auth.updateUser({ password: p1 });

    if (error) {
      statusEl.textContent = "Erreur : " + error.message;
      return;
    }

    // Marque qu’on sort d’un flow auth
    sessionStorage.setItem("tb_post_auth_redirect", "1");

    // Nettoie URL
    window.history.replaceState({}, document.title, window.location.pathname);

    setTimeout(() => {
      window.location.href = "/";
    }, 800);
  };
}


/* =========================
   BOOT INTERCEPT
   ========================= */

handleAuthRedirectFlow();

// Debug-only: expose env to console checks
try {
  const isDebug = new URLSearchParams(location.search).get("debug") === "1";
  if (isDebug) {
    window.__TB_ENV = {
      SUPABASE_URL,
      SUPABASE_ANON_KEY,
    };
  }
} catch (_) {}
