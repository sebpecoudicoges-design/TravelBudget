/* =========================
   Help / FAQ (V9.7.0.1)
   - Static FAQ entries (FR/EN)
   - Search helper for assistant
   - Quick guides for current modules
   ========================= */

(function () {
  const FAQ = [
    {
      id: "start_order",
      tags: ["démarrage", "start", "voyage", "wallet", "transaction", "settings"],
      q: { fr: "Dans quel ordre configurer l’app ?", en: "What is the best setup order?" },
      a: {
        fr: "Commence par <b>Settings → Voyage</b> pour les dates et périodes, crée ensuite tes <b>wallets</b>, puis ajoute les transactions. Ensuite seulement, affine l’analyse, les documents, le patrimoine et le partage.",
        en: "Start with <b>Settings → Trip</b> for dates and periods, then create your <b>wallets</b>, then add transactions. After that, refine analysis, documents, assets and split expenses."
      }
    },
    {
      id: "budget_daily",
      tags: ["budget", "journalier", "daily", "projection", "kpi"],
      q: { fr: "Comment fonctionne le budget journalier ?", en: "How does the daily budget work?" },
      a: {
        fr: "Le budget journalier vient de la période ou du budget source. Il sert à projeter ton solde futur et à mesurer le reste disponible. Les dépenses hors budget ne consomment pas cet objectif journalier.",
        en: "The daily budget comes from the period or reference budget. It projects future balance and measures what remains available. Out-of-budget expenses do not consume that daily target."
      }
    },
    {
      id: "budget_dates",
      tags: ["date", "budget", "paiement", "transaction", "réalité", "projection"],
      q: { fr: "Pourquoi distinguer date de paiement et date budget ?", en: "Why separate payment date and budget date?" },
      a: {
        fr: "La date de paiement dit quand l’argent bouge réellement. La date budget dit sur quels jours la dépense doit peser dans l’analyse. Exemple : un hôtel payé aujourd’hui peut couvrir plusieurs nuits futures.",
        en: "The payment date says when money actually moves. The budget date says which days the expense should affect in analysis. Example: a hotel paid today can cover several future nights."
      }
    },
    {
      id: "personal_accounting",
      tags: ["comptabilité", "accounting", "compte de résultat", "income statement", "bilan comptable", "balance sheet", "plan comptable", "chart of accounts"],
      q: { fr: "Où consulter ma comptabilité personnelle ?", en: "Where can I see my personal accounting reports?" },
      a: {
        fr: "Si le module est accessible à ton compte, ouvre Finances → Comptabilité pour consulter la synthèse, le compte de résultat, le bilan et le plan de comptes. Le résultat distingue les charges des amortissements et ne correspond pas au solde de tes comptes. Les réglages manuels restent sur cet appareil : ils ne se synchronisent pas. Ce sont des états de gestion personnelle, pas des comptes réglementaires.",
        en: "If the module is available to your account, go to Finances → Accounting for the summary, income statement, balance sheet and chart of accounts. The income statement shows expenses separately from depreciation; its result is not your wallet balance. Manual settings stay on this device and do not sync. These are personal management reports, not statutory accounts."
      }
    },
    {
      id: "paid_pending",
      tags: ["payé", "à payer", "à recevoir", "cashflow", "wallet", "pending"],
      q: { fr: "“Payé maintenant” vs “À payer” : quelle différence ?", en: "“Paid now” vs “To pay”: what is the difference?" },
      a: {
        fr: "<b>Payé maintenant</b> modifie le solde wallet. <b>À payer / à recevoir</b> garde l’opération dans la projection mais ne change pas encore le cash réel.",
        en: "<b>Paid now</b> changes the wallet balance. <b>To pay / to receive</b> keeps the item in projection but does not change real cash yet."
      }
    },
    {
      id: "out_of_budget",
      tags: ["hors budget", "out of budget", "exceptionnel", "objectif"],
      q: { fr: "À quoi sert “Hors budget” ?", en: "What is “Out of budget” for?" },
      a: {
        fr: "Utilise-le pour une dépense réelle qui ne doit pas fausser ton objectif quotidien : dépôt, achat exceptionnel, avance, correction. Elle reste dans le réel mais pas dans la consommation du budget jour.",
        en: "Use it for a real expense that should not distort your daily target: deposit, one-off purchase, advance, correction. It remains in actuals but not in daily budget consumption."
      }
    },
    {
      id: "wallet_balance",
      tags: ["wallet", "solde", "balance", "cash", "banque", "ajuster"],
      q: { fr: "Pourquoi le solde wallet ne correspond pas exactement à ma banque ?", en: "Why does my wallet balance not exactly match my bank?" },
      a: {
        fr: "Le solde affiché dépend du solde de base, des transactions payées et des conversions. Si tu veux recaler sans casser l’historique, utilise <b>Ajuster solde</b> : l’app crée une transaction de correction propre.",
        en: "Displayed balance depends on base balance, paid transactions and conversions. To realign without breaking history, use <b>Adjust balance</b>: the app creates a clean correction transaction."
      }
    },
    {
      id: "fx_auto_manual",
      tags: ["fx", "taux", "devise", "auto", "manuel", "fallback", "ecb"],
      q: { fr: "Taux FX : automatique ou manuel ?", en: "FX rates: automatic or manual?" },
      a: {
        fr: "L’app privilégie le taux automatique daté. Si une devise n’est pas couverte ou si tu veux une référence précise, tu peux saisir un taux manuel. L’important est de savoir quel taux est utilisé pour l’analyse.",
        en: "The app prioritizes dated automatic rates. If a currency is not covered or you need a precise reference, you can enter a manual rate. The key is knowing which rate is used for analysis."
      }
    },
    {
      id: "periods",
      tags: ["période", "period", "dates", "devise", "budget", "overlap", "trou"],
      q: { fr: "À quoi servent les périodes ?", en: "What are periods for?" },
      a: {
        fr: "Une période porte des dates, une devise/base de lecture et un budget. Les périodes structurent le voyage : pas de chevauchement, pas de double comptage, et une analyse plus propre.",
        en: "A period carries dates, a reading/base currency and a budget. Periods structure the trip: no overlap, no double counting, cleaner analysis."
      }
    },
    {
      id: "reference_budget",
      tags: ["budget sourcé", "référence", "pays", "analyse", "recommandé"],
      q: { fr: "Budget sourcé : comment le lire ?", en: "How should I read the reference budget?" },
      a: {
        fr: "Le budget sourcé compare tes dépenses réelles à une base pays/style de voyage. Ce n’est pas une vérité absolue : c’est un repère pour comprendre où tu dépenses plus ou moins que prévu.",
        en: "The reference budget compares actual spending to a country/travel-style baseline. It is not absolute truth: it is a benchmark to see where you spend more or less than expected."
      }
    },
    {
      id: "analysis_mapping",
      tags: ["analyse", "mapping", "catégorie", "sous-catégorie", "budget", "réel"],
      q: { fr: "Pourquoi mapper les catégories analytiques ?", en: "Why map analytic categories?" },
      a: {
        fr: "Le mapping relie tes catégories personnalisées aux familles d’analyse : logement, repas, transport, activités, divers. Sans mapping clair, la comparaison réel vs budget sourcé devient moins fiable.",
        en: "Mapping links your custom categories to analysis families: accommodation, food, transport, activities, misc. Without clear mapping, actual vs reference comparison becomes less reliable."
      }
    },
    {
      id: "analysis_remaining_budget",
      tags: ["analyse", "budget restant", "projection", "solde", "prévu"],
      q: { fr: "Que signifie le budget restant dans l’analyse ?", en: "What does remaining budget mean in analysis?" },
      a: {
        fr: "C’est la part de budget non encore consommée sur la période filtrée. Elle aide à projeter le solde fin de période avec les dépenses déjà payées, à payer et le budget encore disponible.",
        en: "It is the unconsumed budget over the selected period. It helps project end-of-period balance with paid expenses, pending items and remaining budget."
      }
    },
    {
      id: "recurring_rules",
      tags: ["récurrence", "échéance", "mensuel", "salaire", "abonnement", "recurring"],
      q: { fr: "À quoi servent les échéances périodiques ?", en: "What are recurring rules for?" },
      a: {
        fr: "Elles servent aux revenus ou dépenses répétitives : salaire, abonnement, loyer, assurance. La règle génère des transactions traçables, que tu peux ensuite confirmer, détacher ou supprimer selon le cas.",
        en: "They handle repeated income or expenses: salary, subscription, rent, insurance. The rule generates traceable transactions that you can confirm, detach or delete depending on the case."
      }
    },
    {
      id: "documents",
      tags: ["documents", "papier", "passeport", "expiration", "dossier", "favori", "tag"],
      q: { fr: "À quoi sert le module Documents ?", en: "What is the Documents module for?" },
      a: {
        fr: "Il centralise tes documents utiles : passeport, visa, assurance, permis, billets, justificatifs. Tu peux classer par dossier, tags, favoris et surveiller les dates d’expiration.",
        en: "It centralizes useful documents: passport, visa, insurance, driving license, tickets, proofs. You can organize by folder, tags, favorites and monitor expiry dates."
      }
    },
    {
      id: "documents_expiry",
      tags: ["documents", "expiration", "renouvellement", "alerte", "renewal"],
      q: { fr: "Comment gérer les documents expirés ?", en: "How should expired documents be handled?" },
      a: {
        fr: "Aujourd’hui, l’app suit surtout la date d’expiration. Évolution recommandée : ajouter <b>Renouvellement requis Oui/Non</b>, pour éviter les alertes sur un document expiré mais non renouvelable.",
        en: "Today, the app mostly tracks expiry date. Recommended evolution: add <b>Renewal required Yes/No</b>, to avoid alerts for expired documents that do not need renewal."
      }
    },
    {
      id: "documents_share",
      tags: ["documents", "partage", "lien", "invite", "temporaire", "share"],
      q: { fr: "Le partage de document est-il permanent ?", en: "Is document sharing permanent?" },
      a: {
        fr: "Le partage doit rester temporaire et contrôlé. Utilise les liens uniquement pour transmettre un document précis, puis révoque ou laisse expirer l’accès quand ce n’est plus nécessaire.",
        en: "Sharing should remain temporary and controlled. Use links only for a specific document, then revoke or let access expire when it is no longer needed."
      }
    },
    {
      id: "assets",
      tags: ["patrimoine", "asset", "actif", "vente", "achat", "copropriétaire", "amortissement"],
      q: { fr: "À quoi sert le module Patrimoine ?", en: "What is the Assets module for?" },
      a: {
        fr: "Il suit les biens importants : valeur d’achat, valeur estimée, amortissement, copropriétaires, achats/ventes et transferts de parts. Il reste séparé du budget quotidien pour ne pas polluer l’analyse voyage.",
        en: "It tracks important assets: purchase value, estimated value, depreciation, co-owners, purchases/sales and ownership transfers. It stays separate from daily budget to avoid polluting trip analysis."
      }
    },
    {
      id: "assets_transactions",
      tags: ["patrimoine", "transaction", "cash", "wallet", "vente", "achat"],
      q: { fr: "Une opération patrimoine doit-elle créer une transaction ?", en: "Should an asset operation create a transaction?" },
      a: {
        fr: "Oui si l’argent bouge réellement dans un wallet. Non si tu modifies seulement une estimation de valeur. L’objectif est de garder le cash réel propre et l’historique patrimoine lisible.",
        en: "Yes if money actually moves in a wallet. No if you only update an estimated value. The goal is to keep real cash clean and asset history readable."
      }
    },
    {
      id: "trip_split",
      tags: ["partage", "split", "participant", "membre", "parts", "dépense"],
      q: { fr: "Comment fonctionne Partage ?", en: "How does Split work?" },
      a: {
        fr: "Partage sert aux dépenses entre plusieurs personnes. Tu ajoutes les membres, la dépense, qui a payé et qui participe. L’app calcule les balances et peut suggérer des remboursements.",
        en: "Split handles expenses between several people. Add members, the expense, who paid and who participates. The app computes balances and can suggest settlements."
      }
    },
    {
      id: "simple_advanced",
      tags: ["mode simple", "mode avancé", "advanced", "simple", "interface"],
      q: { fr: "Quand utiliser le mode simple ou avancé ?", en: "When should I use simple or advanced mode?" },
      a: {
        fr: "Le mode simple garde les écrans lisibles au quotidien. Le mode avancé sert quand tu dois régler finement les périodes, FX, analyse, récurrences, patrimoine ou mapping analytique.",
        en: "Simple mode keeps daily screens readable. Advanced mode is for precise control over periods, FX, analysis, recurring rules, assets or analytic mapping."
      }
    }
  ];

  function _lang() {
    try { return (window.tbGetLang && tbGetLang()) || "fr"; } catch (_) { return "fr"; }
  }

  function _norm(s) {
    try {
      return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
    } catch (_) { return String(s || "").toLowerCase().trim(); }
  }

  function tbGetFaqEntries() { return FAQ.slice(); }

  function tbSearchFaq(query, limit) {
    const qn = _norm(query);
    if (!qn) return [];
    const tokens = qn.split(" ").filter(Boolean);
    const l = _lang();
    return FAQ.map(item => {
      const haystack = _norm([item.id, (item.q && item.q[l]) || "", (item.a && item.a[l]) || "", (item.tags || []).join(" ")].join(" "));
      let score = 0;
      tokens.forEach(tok => {
        if (!tok) return;
        if (haystack.includes(tok)) score += tok.length >= 5 ? 3 : 2;
        if ((item.tags || []).some(tag => _norm(tag) === tok)) score += 4;
      });
      return { item, score };
    }).filter(x => x.score > 0).sort((a,b) => b.score - a.score).slice(0, Math.max(1, Number(limit) || 6)).map(x => x.item);
  }

  window.tbGetFaqEntries = tbGetFaqEntries;
  window.tbSearchFaq = tbSearchFaq;

  function _t(k){ return (window.tbT ? tbT(k) : k); }
  function _esc(s) {
    if (typeof window.escapeHTML === "function") return window.escapeHTML(s);
    return String(s || "").replace(/[&<>"']/g, ch => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[ch]));
  }

  function renderHelpFaq() {
    const root = document.getElementById("help-root");
    if (!root) return;
    try { if (window.tbApplyI18nDom) tbApplyI18nDom(root); } catch (_) {}

    const input = document.getElementById("help-search");
    if (input && !input.__tbBound) {
      input.__tbBound = true;
      input.addEventListener("input", () => doSearch());
    }
    if (input) input.placeholder = _t("help.search_placeholder");

    renderQuickSetup(root);
    renderDiagnostics(root);
    renderSupportEntrypoints(root);
    try { if (typeof window.tbInjectGuidedTourHelpButton === "function") window.tbInjectGuidedTourHelpButton(); } catch (_) {}
    renderGuides(root);

    const list = document.getElementById("help-list");
    if (list) list.innerHTML = FAQ.map(item => _renderFaqItem(item)).join("");
    doSearch(true);
  }

  const HELP_SETUP_STORAGE_KEY = "tb_help_quick_setup_v1";
  const HELP_SETUP_OPEN_KEY = "tb_help_quick_setup_open_v1";

  function _helpSetupStored() {
    try {
      const parsed = JSON.parse(localStorage.getItem(HELP_SETUP_STORAGE_KEY) || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function _saveHelpSetupStored(rows) {
    try { localStorage.setItem(HELP_SETUP_STORAGE_KEY, JSON.stringify(rows || {})); } catch (_) {}
  }

  function renderQuickSetup(root) {
    let setup = document.getElementById("help-quick-setup");
    if (!setup) {
      setup = document.createElement("div");
      setup.id = "help-quick-setup";
      setup.style.marginTop = "12px";
      setup.style.marginBottom = "12px";
      root.insertBefore(setup, root.firstChild);
    }
    const s = window.state || {};
    const wallets = Array.isArray(s.wallets) ? s.wallets : [];
    const txs = Array.isArray(s.transactions) ? s.transactions.filter(x => !x?.isInternal) : [];
    const trips = Array.isArray(s.trips) ? s.trips : [];
    const periods = Array.isArray(s.budgetSegments) ? s.budgetSegments : [];
    const docs = Array.isArray(s.documents) ? s.documents : [];
    const assets = Array.isArray(s.assets) ? s.assets : [];
    const stored = _helpSetupStored();
    const steps = [
      ["periods", periods.length > 0, _t("help.quick_start.periods"), "settings"],
      ["wallets", wallets.length > 0, _t("help.quick_start.wallets"), "dashboard"],
      ["transactions", txs.length > 0, _t("help.quick_start.transactions"), "transactions"],
      ["trip", trips.length > 0, _t("help.quick_start.trip"), "trip"],
      ["documents", docs.length > 0, _t("help.quick_start.documents"), "documents"],
      ["assets", assets.length > 0, _t("help.quick_start.assets"), "assets"],
    ];
    const complete = steps.filter(([key, automatic]) => automatic || stored[key] === true).length;
    const actionLabel = (view) => view === "trip" ? _t("help.action.open_trip") : view === "settings" ? _t("help.action.open_settings") : view === "dashboard" ? _t("help.action.open_dashboard") : view === "transactions" ? _t("assistant.action.transactions") : view === "documents" ? _t("assistant.action.documents") : view === "assets" ? _t("assistant.action.assets") : view;
    const row = (key, automatic, label, view) => {
      const checked = automatic || stored[key] === true;
      return `<div class="tb-help-setup-row${checked ? " is-ok" : ""}">
        <label class="tb-help-setup-check"><input type="checkbox" data-help-setup-key="${_esc(key)}" ${checked ? "checked" : ""}><span>${_esc(label)}</span></label>
        <button class="btn" type="button" data-help-setup-view="${_esc(view)}">${_esc(actionLabel(view))}</button>
      </div>`;
    };
    let open = true;
    try { open = localStorage.getItem(HELP_SETUP_OPEN_KEY) !== "0"; } catch (_) {}
    setup.innerHTML = `
      <details class="tb-help-setup-card" ${open ? "open" : ""}>
        <summary><span><strong>${_esc(_t("help.quick_start.title"))}</strong><small>${complete}/${steps.length}</small></span><span class="tb-help-setup-toggle">⌄</span></summary>
        <div class="muted tb-help-setup-copy">${_esc(_t("help.quick_start.body"))}</div>
        ${steps.map((step) => row(...step)).join("")}
      </details>`;
    if (!setup.__tbBound) {
      setup.__tbBound = true;
      setup.addEventListener("change", (event) => {
        const input = event.target?.closest?.("[data-help-setup-key]");
        if (!input) return;
        const next = _helpSetupStored();
        next[input.getAttribute("data-help-setup-key") || ""] = !!input.checked;
        _saveHelpSetupStored(next);
        renderQuickSetup(root);
      });
      setup.addEventListener("click", (event) => {
        const button = event.target?.closest?.("[data-help-setup-view]");
        if (button && typeof window.showView === "function") window.showView(button.getAttribute("data-help-setup-view") || "dashboard");
      });
      setup.addEventListener("toggle", (event) => {
        if (event.target?.matches?.(".tb-help-setup-card")) {
          try { localStorage.setItem(HELP_SETUP_OPEN_KEY, event.target.open ? "1" : "0"); } catch (_) {}
        }
      }, true);
    }
  }

  function _diagPlatform() {
    try {
      const capacitorPlatform = window.Capacitor?.getPlatform?.();
      const isApp = capacitorPlatform ? capacitorPlatform !== "web"
        : !!window.Capacitor || document.body?.classList?.contains("tb-capacitor-app") || String(location.protocol || "").startsWith("capacitor");
      const mobile = /android|iphone|ipad|ipod|mobile/i.test(String(navigator.userAgent || "")) || (window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
      return isApp ? "android_app" : (mobile ? "web_mobile" : "web_desktop");
    } catch (_) {
      return "web";
    }
  }

  function _diagNetwork() {
    try {
      const online = !(navigator && navigator.onLine === false);
      const offlineMode = typeof window.tbIsOfflineMode === "function" ? window.tbIsOfflineMode() : !online;
      return { online, offlineMode };
    } catch (_) {
      return { online: true, offlineMode: false };
    }
  }

  function _diagRows() {
    const logs = (window.__errorBus && typeof window.__errorBus.get === "function") ? window.__errorBus.get() : [];
    const pendingLogs = (window.__errorBus && typeof window.__errorBus.pending === "function") ? window.__errorBus.pending() : [];
    const pendingActions = typeof window.tbOfflineQueuePending === "function" ? window.tbOfflineQueuePending() : [];
    const queueCount = typeof window.tbOfflineQueueCount === "function" ? Number(window.tbOfflineQueueCount() || 0) : 0;
    const net = _diagNetwork();
    return {
      logs: Array.isArray(logs) ? logs : [],
      pendingLogs: Array.isArray(pendingLogs) ? pendingLogs : [],
      pendingActions: Array.isArray(pendingActions) ? pendingActions : [],
      queueCount,
      net,
      platform: _diagPlatform(),
      version: String(window.TB_VERSION || window.__TB_BUILD || "dev"),
    };
  }

  const SUPPORT_FORM = "travelbudget-support";
  const SUPPORT_ENDPOINT = "/__forms.html";
  const SUPPORT_RECEIPT = 'name="travelbudget-support-receipt"';
  const SUPPORT_EMAIL = "seb.pecoud.icoges@gmail.com";
  const SUPPORT_LOG_TYPES = new Set([
    "error", "console.error", "window.error", "unhandledrejection",
    "render", "render_async", "auth.error", "supabase.fetch.error",
    "fx_snapshot_update", "fx_snapshot_exception",
  ]);
  const SUPPORT_LOG_LEVELS = new Set(["error", "warn", "info"]);

  function _supportDiagnostic(d) {
    // Only send allowlisted technical fields. Free-text errors, URLs, stacks,
    // payloads and identifiers can contain account or transaction data.
    const version = /^\d{1,3}(?:\.\d{1,6}){1,3}$/.test(d.version) ? d.version : "unknown";
    const recent = d.logs.slice(-5).reverse().map(row => {
      const kind = SUPPORT_LOG_TYPES.has(row?.type) ? row.type : "error";
      const level = SUPPORT_LOG_LEVELS.has(row?.severity) ? row.severity : "error";
      const date = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}):\d{2}(?:\.\d{1,3})?Z$/.exec(row?.created_at || row?.ts || "");
      return `${date ? date[1] + " " + date[2] + " UTC · " : ""}${kind} (${level})`;
    });
    return [
      `TravelBudget ${version} · ${d.platform}`,
      `Network: ${d.net.online ? "online" : "offline"} · Offline mode: ${d.net.offlineMode ? "on" : "off"}`,
      `Pending actions: ${Math.max(0, Math.trunc(d.queueCount) || 0)} · Pending logs: ${d.pendingLogs.length}`,
      ...recent,
    ].join("\n");
  }

  function supportActor() { return String(window.sbUser?.id || ""); }

  async function supportRpc(name, args) {
    if (typeof sb === "undefined" || !supportActor()) throw new Error("support_signed_out");
    const request = sb.rpc(name, args);
    const controller = new AbortController();
    let timeout;
    try {
      const outcome = await Promise.race([
        typeof request.abortSignal === "function" ? request.abortSignal(controller.signal) : request,
        new Promise((_, reject) => { timeout = setTimeout(() => {
          controller.abort();
          reject(new Error("support_timeout"));
        }, 12000); }),
      ]);
      if (outcome.error) throw outcome.error;
      return outcome.data;
    } finally { clearTimeout(timeout); }
  }

  function openSupportDraft() {
    if (document.getElementById("tb-support-draft")) return;
    const l = _lang();
    const tx = (fr, en, es) => l === "en" ? en : l === "es" ? es : fr;
    const d = _diagRows();
    const diagnostic = _supportDiagnostic(d);
    const canUseWebIntake = d.platform !== "android_app" && /^https?:$/.test(location.protocol);
    const title = tx("Contacter le support", "Contact support", "Contactar con soporte");
    const subject = "[TravelBudget] " + title;
    const dialog = document.createElement("dialog");
    dialog.id = "tb-support-draft";
    dialog.className = "tb-support-draft";
    dialog.setAttribute("aria-labelledby", "tb-support-title");
    dialog.setAttribute("aria-describedby", "tb-support-hint");
    dialog.innerHTML = `
      <h3 id="tb-support-title">${_esc(title)}</h3>
      <p id="tb-support-hint">${_esc(tx("Vérifie le message ci-dessous. N’indique ni mot de passe, ni données financières.", "Review the message below. Do not include passwords or financial information.", "Revisa el mensaje. No incluyas contraseñas ni datos financieros."))}</p>
      <form data-support-form>
        <fieldset data-support-fields>
          <p data-support-contact hidden><strong>${_esc(tx("Destinataire", "To", "Para"))} :</strong> ${SUPPORT_EMAIL}</p>
          <label for="tb-support-comment"><strong>${_esc(tx("Ton commentaire", "Your comment", "Tu comentario"))}</strong></label>
          <textarea id="tb-support-comment" rows="3" maxlength="250" required autofocus></textarea>
          <div data-support-reply hidden>
            <label for="tb-support-reply"><strong>${_esc(tx("E-mail pour te répondre (facultatif)", "Reply email (optional)", "Correo para responderte (opcional)"))}</strong></label>
            <input id="tb-support-reply" type="email" maxlength="254" autocomplete="email">
          </div>
          <input name="bot-field" hidden tabindex="-1" autocomplete="off">
          <label class="tb-support-optin"><input type="checkbox" data-support-include checked><span>${_esc(tx("Inclure le résumé des logs sans données de compte", "Include the log summary without account data", "Incluir el resumen de registros sin datos de la cuenta"))}</span></label>
          <label for="tb-support-preview"><strong>${_esc(tx("Aperçu du message", "Message preview", "Vista previa del mensaje"))}</strong></label>
          <textarea id="tb-support-preview" rows="5" readonly></textarea>
          <p data-support-privacy hidden><a href="/privacy.html#${l === "fr" ? "fr" : "en"}-support" target="_blank" rel="noopener noreferrer">${_esc(tx("Confidentialité de la demande", "Support request privacy", "Privacidad de la solicitud"))}</a></p>
        </fieldset>
        <p data-support-status role="status" aria-live="polite"></p>
        <div class="tb-support-actions">
          <button class="btn" type="button" data-support-cancel>${_esc(tx("Fermer", "Close", "Cerrar"))}</button>
          <button class="btn primary" type="submit" data-support-send hidden disabled>${_esc(tx("Envoyer au support", "Send to support", "Enviar a soporte"))}</button>
          <a class="btn primary" data-support-email hidden>${_esc(tx("Ouvrir le brouillon e-mail", "Open email draft", "Abrir borrador de correo"))}</a>
        </div>
      </form>`;
    const comment = dialog.querySelector("#tb-support-comment");
    const include = dialog.querySelector("[data-support-include]");
    const preview = dialog.querySelector("#tb-support-preview");
    const link = dialog.querySelector("[data-support-email]");
    const form = dialog.querySelector("[data-support-form]");
    const fields = dialog.querySelector("[data-support-fields]");
    const address = dialog.querySelector("#tb-support-reply");
    const send = dialog.querySelector("[data-support-send]");
    const status = dialog.querySelector("[data-support-status]");
    const close = dialog.querySelector("[data-support-cancel]");
    let webReady = false, inApp = false, sending = false, sent = false, ticketDraft = null;
    const uid = supportActor();
    if (uid) include.checked = false;
    function setChannel(ready, app = false) {
      if (!dialog.isConnected) return;
      webReady = ready;
      inApp = app;
      send.hidden = !ready;
      link.hidden = ready;
      dialog.querySelector("[data-support-contact]").hidden = ready;
      dialog.querySelector("[data-support-reply]").hidden = !ready || app;
      dialog.querySelector("[data-support-privacy]").hidden = !ready;
      address.disabled = !ready || app;
      status.textContent = app ? tx("Suis la demande et les réponses dans Aide → Mes demandes.", "Follow your request and replies in Help → My requests.", "Consulta tu solicitud y las respuestas en Ayuda → Mis solicitudes.") : ready ? tx("L’envoi passe par le formulaire de support TravelBudget (Netlify).", "This uses the TravelBudget support form (Netlify).", "Envío mediante el formulario de soporte de TravelBudget (Netlify).")
        : tx("L’envoi direct est disponible sur le web. Si le formulaire est indisponible, utilise le brouillon e-mail.", "Direct submission is available on the web. If the form is unavailable, use the email draft.", "El envío directo está disponible en la web. Si el formulario no está disponible, usa el borrador de correo.");
      sync();
    }
    const sync = () => {
      const body = [comment.value.trim(), include.checked ? diagnostic : ""].filter(Boolean).join("\n\n");
      preview.value = body;
      send.disabled = !webReady || sending || sent || !comment.value.trim();
      link.href = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(Array.from(body, c => c.length === 1 && /[\uD800-\uDFFF]/.test(c) ? "\uFFFD" : c).join("").replace(/\n/g, "\r\n"))}`;
    };
    comment.addEventListener("input", sync);
    const onScopeChanged = event => { if ((event.detail?.uid || "") !== uid) dialog.close(); };
    window.addEventListener("tb:auth_scope_changed", onScopeChanged);
    dialog.addEventListener("close", () => window.removeEventListener("tb:auth_scope_changed", onScopeChanged), { once: true });
    include.addEventListener("change", sync);
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("cancel", event => { if (sending) event.preventDefault(); });
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (send.disabled || !form.reportValidity()) return;
      if (inApp && supportActor() !== uid) return dialog.close();
      const body = new URLSearchParams({
        "form-name": SUPPORT_FORM,
        "bot-field": form.elements.namedItem("bot-field").value,
        email: address.value.trim(),
        message: preview.value,
      });
      sending = true;
      fields.disabled = close.disabled = true;
      sync();
      status.textContent = tx("Envoi en cours…", "Sending…", "Enviando…");
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      try {
        if (inApp) {
          const message = comment.value.trim();
          const summary = include.checked ? diagnostic : null;
          if (!ticketDraft || ticketDraft.p_body !== message || ticketDraft.p_diagnostic !== summary) {
            ticketDraft = { p_id: crypto.randomUUID(), p_body: message, p_diagnostic: summary };
          }
          const id = await supportRpc("support_create_ticket", ticketDraft);
          if (id !== ticketDraft.p_id) throw new Error("support_receipt_missing");
        } else {
        const res = await fetch(SUPPORT_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: body.toString(),
          credentials: "omit",
          referrerPolicy: "no-referrer",
          signal: controller.signal,
        });
        if (!res.ok || !(await res.text()).includes(SUPPORT_RECEIPT)) throw Error("support receipt missing");
        }
        sent = true;
        fields.hidden = send.hidden = true;
        status.textContent = inApp ? tx("Demande envoyée. Retrouve-la dans Mes demandes.", "Request sent. Find it in My requests.", "Solicitud enviada. Consúltala en Mis solicitudes.") : tx("Demande transmise au formulaire de support.", "Request submitted to the support form.", "Solicitud enviada al formulario de soporte.");
      } catch (err) {
        if (err?.message === "support_daily_limit") {
          status.textContent = tx("Limite quotidienne atteinte. Réessaie demain.", "Daily limit reached. Try again tomorrow.", "Has alcanzado el límite diario. Inténtalo mañana.");
        } else status.textContent = tx("Envoi non confirmé. Vérifie ta connexion avant de réessayer. Ton texte est conservé.", "Submission not confirmed. Check your connection before trying again. Your text is still here.", "Envío sin confirmar. Comprueba tu conexión antes de volver a intentarlo. Tu texto sigue aquí.");
      } finally {
        clearTimeout(timeout);
        sending = false;
        fields.disabled = close.disabled = false;
        sync();
        if (sent) close.focus();
      }
    });
    sync();
    document.body.append(dialog);
    dialog.showModal();
    if (uid) {
      setChannel(false);
      status.textContent = tx("Connexion au support…", "Connecting to support…", "Conectando con soporte…");
      supportRpc("support_list_tickets", { p_admin: false, p_status: null, p_offset: 0 })
        .then(rows => { if (supportActor() === uid) setChannel(Array.isArray(rows), Array.isArray(rows)); })
        .catch(() => {
          if (supportActor() !== uid || !dialog.isConnected) return;
          setChannel(false);
          status.textContent = tx("Le suivi dans l’app est indisponible. Tu peux préparer un e-mail.", "In-app support is unavailable. You can prepare an email.", "El soporte en la app no está disponible. Puedes preparar un correo.");
        });
      return;
    }
    if (!canUseWebIntake) return setChannel(false);
    status.textContent = tx("Vérification du formulaire…", "Checking the support form…", "Comprobando el formulario…");
    const verification = new AbortController();
    const timeout = setTimeout(() => verification.abort(), 5000);
    dialog.addEventListener("close", () => verification.abort(), { once: true });
    fetch(SUPPORT_ENDPOINT, { credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer", signal: verification.signal })
      .then(async res => {
        const source = res.ok ? await res.text() : "";
        const skeleton = new DOMParser().parseFromString(source, "text/html").forms.namedItem(SUPPORT_FORM);
        // Netlify removes this marker when it registers the static form.
        setChannel(!!skeleton && !skeleton.hasAttribute("data-netlify") && skeleton.elements.namedItem("form-name")?.value === SUPPORT_FORM);
      })
      .catch(() => setChannel(false))
      .finally(() => clearTimeout(timeout));
  }

  function renderSupportEntrypoints(root) {
    let area = root.querySelector("#tb-support-requests");
    if (!area) {
      area = document.createElement("div");
      area.id = "tb-support-requests";
      area.className = "tb-support-actions";
      const diag = root.querySelector("#help-diagnostics");
      if (diag) diag.before(area);
      else root.prepend(area);
    }
    const uid = supportActor();
    const l = _lang();
    const key = JSON.stringify([uid,l]);
    if (area.__supportScope === key) return;
    area.__supportScope = key;
    area.replaceChildren();
    area.hidden = !uid;
    if (!uid) return;
    const button = document.createElement("button");
    button.className = "btn";
    button.type = "button";
    button.textContent = l === "es" ? "Mis solicitudes" : l === "en" ? "My requests" : "Mes demandes";
    button.addEventListener("click", () => openSupportTickets());
    area.append(button);
  }

  let dismissSupportAdmin = null;
  function clearSupportAdmin() {
    dismissSupportAdmin?.();
    document.getElementById("support-admin-root")?.replaceChildren();
  }

  function renderSupportAdmin() {
    clearSupportAdmin();
    const root = document.getElementById("support-admin-root");
    if (root && window.activeView === "support") openSupportTickets(root);
  }

  function openSupportTickets(host = null) {
    const admin = !!host;
    const uid = supportActor();
    const entitled = () => !!uid && uid === supportActor() &&
      (!admin || (window.activeView === "support" && String(window.sbRole || "").trim().toLowerCase() === "admin"));
    if (!entitled() || document.getElementById("tb-ticket-desk")) return;
    const l = _lang();
    const tx = (fr, en, es) => l === "en" ? en : l === "es" ? es : fr;
    const labels = {
      open: tx("À traiter", "Open", "Pendiente"),
      waiting_user: tx("En attente de l’utilisateur", "Waiting for user", "En espera del usuario"),
      closed: tx("Clôturée", "Closed", "Cerrada"),
    };
    const title = admin ? tx("Gestion du support", "Support management", "Gestión del soporte") : tx("Mes demandes", "My requests", "Mis solicitudes");
    const dialog = document.createElement(admin ? "section" : "dialog");
    dialog.id = "tb-ticket-desk";
    if (admin) dialog.style.overflowWrap = "anywhere";
    else {
      dialog.className = "tb-support-draft";
      dialog.style.cssText = "width:min(42rem,calc(100% - 1.5rem));max-height:calc(100dvh - 1.5rem);overflow:auto;overflow-wrap:anywhere";
    }
    dialog.setAttribute("aria-labelledby", "tb-ticket-title");
    dialog.innerHTML = `
      <${admin ? "h2" : "h3"} id="tb-ticket-title">${_esc(title)}</${admin ? "h2" : "h3"}>
      ${admin ? '<nav data-support-views class="tb-support-actions"></nav>' : ''}
      <div data-ticket-filters class="tb-support-actions">
        <label for="tb-ticket-filter">${_esc(tx("Statut", "Status", "Estado"))}</label>
        <select id="tb-ticket-filter"><option value="">${_esc(tx("Tous", "All", "Todos"))}</option>
          ${Object.entries(labels).map(([value,label]) => `<option value="${value}">${_esc(label)}</option>`).join("")}
        </select>
        <button type="button" class="btn" data-ticket-refresh>${_esc(tx("Actualiser", "Refresh", "Actualizar"))}</button>
      </div>
      <div data-ticket-content></div>
      <p data-ticket-status role="status" aria-live="polite"></p>
      ${admin ? `<details class="tb-support-admin-links">
        <summary>${_esc(tx("Campagne What’s Left et archives", "What’s Left campaign and archives", "Campaña What’s Left y archivos"))}</summary>
        <p>${_esc(tx("Les visites restent dans Netlify et les vues sur chaque réseau. Les anciennes demandes de support restent dans le formulaire « travelbudget-support ».", "Visit data stays in Netlify; views stay on their platforms. Older support requests are in the travelbudget-support form.", "Las visitas se consultan en Netlify y las vistas en cada plataforma. Las solicitudes antiguas están en el formulario travelbudget-support."))}</p>
        <div class="tb-support-actions">
          <a href="https://app.netlify.com/projects/stunning-dieffenbachia-2b2ed0" target="_blank" rel="noopener noreferrer">Netlify</a>
          <a href="https://www.instagram.com/whatsleftdaily/" target="_blank" rel="noopener noreferrer">Instagram</a>
          <a href="https://www.tiktok.com/@whatsleftdaily" target="_blank" rel="noopener noreferrer">TikTok</a>
        </div>
      </details>` : ""}
      ${admin ? "" : `<div class="tb-support-actions"><button class="btn" type="button" data-ticket-close>${_esc(tx("Fermer", "Close", "Cerrar"))}</button></div>`}`;
    const area = dialog.querySelector("[data-ticket-content]");
    const status = dialog.querySelector("[data-ticket-status]");
    const filter = dialog.querySelector("#tb-ticket-filter");
    const filters = dialog.querySelector("[data-ticket-filters]");
    let generation = 0, writing = false;
    const pending = tx("Chargement…", "Loading…", "Cargando…");
    const failure = tx("Le support est indisponible. Réessaie dans un instant.", "Support is unavailable. Try again shortly.", "El soporte no está disponible. Inténtalo en un momento.");
    const notSent = tx("Action non confirmée. Ton texte reste dans le champ.", "Action not confirmed. Your text is still here.", "Acción sin confirmar. Tu texto sigue en el campo.");
    const stamp = value => {
      const date = new Date(value);
      return Number.isNaN(+date) ? "" : date.toLocaleString(l);
    };
    function append(tag, content, parent = area) {
      const node = document.createElement(tag);
      node.textContent = content;
      parent.append(node);
      return node;
    }
    function button(text, handler, parent = area) {
      const b = append("button", text, parent);
      b.className = "btn";
      b.type = "button";
      b.addEventListener("click", handler);
      return b;
    }
    let selected = "tickets", intakePage = 1;
    const switcher = dialog.querySelector("[data-support-views]");
    const intakeNames = {
      tickets: tx("Demandes d’aide", "Help requests", "Solicitudes de ayuda"),
      waitlist: tx("Waitlist What’s Left", "What’s Left waitlist", "Lista de espera What’s Left"),
      alpha: tx("Accès au test Android", "Android test access", "Acceso a la prueba de Android"),
    };
    function chooseView(key) {
      if (writing || !entitled()) return;
      selected = key;
      intakePage = 1;
      for (const tab of switcher?.querySelectorAll("button") || []) {
        const on = tab.dataset.supportView === key;
        tab.setAttribute("aria-pressed",String(on));
        tab.classList.toggle("primary",on);
        tab.classList.toggle("active",on);
      }
      filter.hidden = key !== "tickets";
      filter.previousElementSibling.hidden = key !== "tickets";
      if (key === "tickets") list();
      else showIntake();
    }
    if (switcher) {
      for (const [key, name] of Object.entries(intakeNames)) {
        const tab = button(name, () => chooseView(key), switcher);
        tab.dataset.supportView = key;
        tab.setAttribute("aria-pressed",String(key === selected));
        if (key === selected) tab.classList.add("primary","active");
      }
    }
    async function showIntake() {
      if (!admin || !entitled() || selected === "tickets") return;
      const turn = ++generation, key = selected;
      filters.hidden = false;
      area.replaceChildren();
      append("h3",intakeNames[key]);
      append("p",key === "waitlist"
        ? tx("Inscriptions à la bêta et au lancement. Lecture seule.", "Beta and launch sign-ups. Read-only.", "Inscripciones a la beta y al lanzamiento. Solo lectura.")
        : tx("Demandes reçues depuis la page projet. Aucun ajout automatique à Google Play.", "Requests from the project page. No automatic additions to Google Play.", "Solicitudes desde la página del proyecto. No se añaden automáticamente a Google Play."));
      status.textContent = pending;
      const fallback = message => {
        status.textContent = message;
        const link = append("a","Netlify");
        link.href = "https://app.netlify.com/projects/stunning-dieffenbachia-2b2ed0/forms";
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      };
      if (!/^https?:$/.test(location.protocol) || window.Capacitor?.getPlatform?.() === "android") {
        fallback(tx("Ces listes sont disponibles dans l’app web.", "These lists are available in the web app.", "Estas listas están disponibles en la app web."));
        return;
      }
      try {
        const login = await sb.auth.getSession();
        if (!active(turn)) return;
        const token = login.data?.session?.access_token;
        if (!token || login.error) throw new Error("session_missing");
        const query = new URLSearchParams({list:key,page:String(intakePage)});
        const result = await fetch("/.netlify/functions/admin-intake?"+query, {
          headers:{Authorization:"Bearer "+token},cache:"no-store",credentials:"omit",
          referrerPolicy:"no-referrer",signal:AbortSignal.timeout(13000),
        });
        if (!active(turn)) return;
        if (result.status === 503 || result.status === 404) {
          fallback(tx("La connexion aux formulaires Netlify n’est pas encore activée.", "The Netlify forms connection is not active yet.", "La conexión con los formularios de Netlify aún no está activa."));
          return;
        }
        if (!result.ok) throw new Error("intake_unavailable");
        const payload = await result.json();
        if (!active(turn)) return;
        if (!Array.isArray(payload.entries)) throw new Error("intake_unavailable");
        status.textContent = payload.entries.length
          ? tx("Page", "Page", "Página")+" "+intakePage
          : tx("Aucune inscription sur cette page.", "No entries on this page.", "No hay inscripciones en esta página.");
        const captions = {
          beta:tx("Invitation bêta", "Beta invitation", "Invitación a la beta"),
          launch:tx("Annonce du lancement", "Launch announcement", "Aviso de lanzamiento"),
          both:tx("Bêta et lancement", "Beta and launch", "Beta y lanzamiento"),
          instagram:"Instagram", tiktok:"TikTok", direct:tx("Accès direct", "Direct", "Acceso directo"),
          fr:"Français",en:"English",es:"Español",
        };
        const listEl = append("ul","");
        listEl.style.cssText = "padding:0;list-style:none;display:grid;gap:.65rem";
        for (const row of payload.entries) {
          const li = append("li","",listEl);
          li.style.cssText = "border:1px solid currentColor;border-radius:.45rem;padding:.6rem .8rem;overflow-wrap:anywhere";
          append("strong",row.email,li);
          append("small",[stamp(row.receivedAt),captions[row.preference],captions[row.source],captions[row.language]].filter(Boolean).join(" · "),li).style.display = "block";
        }
        const pager = append("div","");
        pager.className = "tb-support-actions";
        if (intakePage > 1) button(tx("Précédent", "Previous", "Anterior"), () => { intakePage--; showIntake(); },pager);
        if (payload.hasNext === true) button(tx("Suivant", "Next", "Siguiente"), () => { intakePage++; showIntake(); },pager);
      } catch (_) {
        if (active(turn)) fallback(tx("Impossible de charger les inscriptions.", "Could not load sign-ups.", "No se pudieron cargar las inscripciones."));
      }
    }
    const dispose = () => {
      generation++;
      onRoleChanged.disconnect();
      window.removeEventListener("tb:auth_scope_changed", onScopeChanged);
      if (dismissSupportAdmin === dispose) dismissSupportAdmin = null;
      dialog.remove();
    };
    const hide = () => admin ? dispose() : dialog.close();
    const onScopeChanged = event => { if (!entitled() || (event?.detail && (event.detail.uid || "") !== uid)) hide(); };
    const onRoleChanged = new MutationObserver(() => onScopeChanged());
    window.addEventListener("tb:auth_scope_changed", onScopeChanged);
    onRoleChanged.observe(document.body, { attributes: true, attributeFilter: ["data-tb-role","data-tb-view"] });
    const close = dialog.querySelector("[data-ticket-close]");
    close?.addEventListener("click", hide);
    filter.addEventListener("change", () => list());
    dialog.querySelector("[data-ticket-refresh]").addEventListener("click", () => selected === "tickets" ? list() : showIntake());
    if (admin) {
      dismissSupportAdmin = dispose;
      host.replaceChildren(dialog);
    } else {
      dialog.addEventListener("close", dispose, { once: true });
      dialog.addEventListener("cancel", event => { if (writing) event.preventDefault(); });
      document.body.append(dialog);
      dialog.showModal();
    }
    list();

    function active(turn) { return turn === generation && dialog.isConnected && entitled(); }

    async function list(offset = 0) {
      if (writing || !entitled()) return;
      const turn = ++generation;
      filters.hidden = false;
      area.replaceChildren();
      status.textContent = pending;
      try {
        const tickets = await supportRpc("support_list_tickets", { p_admin: admin, p_status: filter.value || null, p_offset: offset });
        if (!active(turn)) return;
        if (!Array.isArray(tickets)) throw new Error("support_list_invalid");
        if (!tickets.length) status.textContent = tx("Aucune demande pour ce filtre.", "No requests match this filter.", "No hay solicitudes para este filtro.");
        else status.textContent = "";
        const listEl = append("ul", "");
        listEl.style.cssText = "padding:0;list-style:none;display:grid;gap:.65rem";
        for (const ticket of tickets.slice(0, 20)) {
          const row = append("li", "", listEl);
          button(ticket.summary || String(ticket.id).slice(0, 8), () => detail(ticket.id, offset), row).style.cssText = "max-width:100%;white-space:normal;text-align:start";
          append("small", [labels[ticket.status], "#" + String(ticket.id).slice(0, 8), stamp(ticket.updated_at)].filter(Boolean).join(" · "), row).style.display = "block";
        }
        const pagination = append("div", "");
        pagination.className = "tb-support-actions";
        if (offset > 0) button(tx("Précédent", "Previous", "Anterior"), () => list(offset - 20), pagination);
        if (tickets.length > 20) button(tx("Suivant", "Next", "Siguiente"), () => list(offset + 20), pagination);
      } catch (_) { if (active(turn)) status.textContent = failure; }
    }

    async function detail(id, offset, confirmed) {
      if (writing || !entitled()) return;
      const turn = ++generation;
      filters.hidden = true;
      area.replaceChildren();
      status.textContent = pending;
      button(tx("Retour aux demandes", "Back to requests", "Volver a las solicitudes"), () => list(offset));
      try {
        const ticket = await supportRpc("support_read_ticket", { p_id: id, p_admin: admin });
        if (!active(turn)) return;
        if (!ticket || !Array.isArray(ticket.messages)) throw new Error("support_thread_unavailable");
        append("p", `#${String(ticket.id).slice(0, 8)} · ${labels[ticket.status] || ""}`);
        const thread = append("ol", "");
        thread.style.cssText = "padding:0;list-style:none;display:grid;gap:.65rem";
        for (const message of ticket.messages) {
          const msg = append("li", "", thread);
          append("strong", (message.side === "support" ? tx("Support", "Support", "Soporte") :
            admin ? tx("Utilisateur", "User", "Usuario") : tx("Toi", "You", "Tú")) + " · " + stamp(message.created_at), msg);
          append("p", message.body, msg).style.whiteSpace = "pre-wrap";
        }
        if (ticket.diagnostic) {
          const logs = append("details", "");
          append("summary", tx("Résumé technique joint", "Attached technical summary", "Resumen técnico adjunto"), logs);
          append("pre", ticket.diagnostic, logs).style.whiteSpace = "pre-wrap";
        }
        let textarea, reply, statusButton;
        if (ticket.status !== "closed") {
          const form = append("form", "");
          const label = append("label", tx("Ta réponse", "Your reply", "Tu respuesta"), form);
          textarea = append("textarea", "", label);
          textarea.required = true;
          textarea.maxLength = 2000;
          textarea.rows = 3;
          reply = append("button", tx("Envoyer dans l’app", "Send in the app", "Enviar en la app"), form);
          reply.className = "btn";
          reply.type = "submit";
          let draft;
          form.addEventListener("submit", event => {
            event.preventDefault();
            const body = textarea.value.trim();
            if (!body) return;
            if (!draft || draft.p_body !== body) draft = { p_id: id, p_body: body, p_admin: admin, p_message: crypto.randomUUID() };
            write("support_reply", draft, tx("Réponse envoyée.", "Reply sent.", "Respuesta enviada."));
          });
        }
        if (admin) statusButton = button(ticket.status === "closed" ? tx("Rouvrir", "Reopen", "Reabrir") : tx("Clôturer", "Close request", "Cerrar solicitud"),
          () => write("support_set_status", { p_id: id, p_status: ticket.status === "closed" ? "open" : "closed" },
            tx("Statut mis à jour.", "Status updated.", "Estado actualizado.")));
        status.textContent = confirmed || "";
        async function write(name,args,message) {
          if (!active(turn) || writing) return;
          const controls = [close, textarea, reply, statusButton, ...area.querySelectorAll("button")].filter(Boolean);
          writing = true;
          for (const control of controls) control.disabled = true;
          status.textContent = tx("Enregistrement…", "Saving…", "Guardando…");
          let saved = false;
          try {
            await supportRpc(name,args);
            saved = true;
          } catch (_) {
            if (active(turn)) status.textContent = notSent;
          } finally {
            writing = false;
            for (const control of controls) control.disabled = false;
          }
          if (saved && active(turn)) detail(id,offset,message);
        }
      } catch (_) { if (active(turn)) status.textContent = failure; }
    }
  }

  function renderDiagnostics(root) {
    let diag = document.getElementById("help-diagnostics");
    if (!diag) {
      diag = document.createElement("div");
      diag.id = "help-diagnostics";
      diag.style.marginTop = "12px";
      diag.style.marginBottom = "12px";
      root.insertBefore(diag, root.querySelector("#help-guides") || root.querySelector(".form-row") || root.firstChild);
    }
    const l = _lang();
    const tx = (fr, en) => l === "en" ? en : fr;
    const d = _diagRows();
    const contactLabel = l === "es" ? "Contactar con soporte" : tx("Contacter le support", "Contact support");
    const recent = d.logs.slice(-4).reverse();
    const pendingActionLabel = (item) => {
      const kind = String(item?.kind || "");
      const meta = item?.meta || {};
      const label = meta.label || item?.payload?.form?.label || item?.payload?.coreArgs?.label || item?.payload?.args?.p_label || kind;
      const amount = Number(meta.amount ?? item?.payload?.form?.amount ?? item?.payload?.coreArgs?.amount ?? item?.payload?.args?.p_amount);
      const currency = meta.currency || item?.payload?.form?.currency || item?.payload?.coreArgs?.currency || item?.payload?.args?.p_currency || "";
      const money = Number.isFinite(amount) && currency ? ` - ${amount.toFixed(2)} ${currency}` : "";
      return `${kind}${label ? ` - ${label}` : ""}${money}`;
    };
    const badge = (label, value, tone) => `
      <div style="border:1px solid rgba(15,23,42,.08);border-radius:14px;padding:10px;background:${tone || "rgba(255,255,255,.58)"};">
        <div class="muted" style="font-size:11px;font-weight:800;text-transform:uppercase;">${_esc(label)}</div>
        <div style="font-weight:900;margin-top:4px;">${_esc(value)}</div>
      </div>`;
    diag.innerHTML = `
      <div class="help-guide-card" style="border-color:rgba(37,99,235,.18);">
        <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap;margin-bottom:12px;">
          <div>
            <div style="font-weight:800;font-size:16px;">${_esc(tx("Diagnostic", "Diagnostics"))}</div>
            <div class="muted" style="margin-top:4px;">${_esc(tx("Statut technique utile pour les tests et le support.", "Technical status for testing and support."))}</div>
          </div>
          <button class="btn" type="button" data-diag-refresh>${_esc(tx("Actualiser", "Refresh"))}</button>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin-bottom:12px;">
          ${badge("Version", d.version)}
          ${badge(tx("Plateforme", "Platform"), d.platform)}
          ${badge("Online", d.net.online ? "OK" : "Offline", d.net.online ? "rgba(16,185,129,.08)" : "rgba(244,63,94,.08)")}
          ${badge(tx("Mode offline", "Offline mode"), d.net.offlineMode ? "Actif" : "Non")}
          ${badge(tx("Actions attente", "Pending actions"), String(d.queueCount))}
          ${badge(tx("Logs attente", "Pending logs"), String(d.pendingLogs.length))}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
          <button class="btn primary" type="button" data-diag-sync-logs>${_esc(tx("Synchroniser les journaux", "Sync logs"))}</button>
          <button class="btn" type="button" data-diag-sync-queue>${_esc(tx("Synchroniser les actions", "Sync actions"))}</button>
          <button class="btn" type="button" data-diag-clear-failed>${_esc(tx("Retirer erreurs action", "Remove failed actions"))}</button>
          <button class="btn danger" type="button" data-diag-clear-trip>${_esc(tx("Vider conflits Trip", "Clear Trip conflicts"))}</button>
          <button class="btn" type="button" data-diag-export>${_esc(tx("Exporter logs", "Export logs"))}</button>
          <button class="btn" type="button" data-diag-support>${_esc(contactLabel)}</button>
          <button class="btn" type="button" data-diag-clear>${_esc(tx("Vider logs locaux", "Clear local logs"))}</button>
        </div>
        <details class="tb-help-diag-help">
          <summary>${_esc(tx("À quoi sert ce diagnostic ?", "What is this diagnostic for?"))}</summary>
          <p>${_esc(tx("Il indique la version, la plateforme, la connexion et les actions encore en attente sur cet appareil. En cas de problème, ouvre le formulaire de contact pour vérifier le résumé des logs et ajouter un commentaire. L’export complet reste disponible séparément. Les boutons de nettoyage agissent seulement sur les files locales de cet appareil.", "It shows the version, platform, connection and actions still pending on this device. If a problem occurs, open the support form to review the log summary and add a comment. Full export remains available separately. Cleanup buttons only affect local queues on this device."))}</p>
        </details>
        <div style="margin-bottom:12px;">
          <div class="muted" style="font-size:12px;font-weight:800;margin-bottom:6px;">${_esc(tx("Actions en attente", "Pending actions"))}</div>
          ${d.pendingActions.length ? d.pendingActions.map((item) => `
            <div style="display:grid;grid-template-columns:84px minmax(0,1fr) 56px;gap:8px;align-items:center;padding:8px 0;border-top:1px solid rgba(15,23,42,.07);font-size:12px;">
              <span class="muted">${_esc(String(item.createdAt || "").replace("T", " ").slice(0, 16))}</span>
              <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"><b>${_esc(item.status || "pending")}</b> - ${_esc(pendingActionLabel(item))}</span>
              <span class="muted">${_esc(String(item.attempts || 0))}x</span>
            </div>`).join("") : `<div class="muted" style="font-size:12px;">${_esc(tx("Aucune action en attente.", "No pending action."))}</div>`}
        </div>
        <div>
          <div class="muted" style="font-size:12px;font-weight:800;margin-bottom:6px;">${_esc(tx("Derniers logs locaux", "Latest local logs"))}</div>
          ${recent.length ? recent.map((row) => `
            <div style="display:grid;grid-template-columns:120px minmax(0,1fr);gap:8px;padding:7px 0;border-top:1px solid rgba(15,23,42,.07);font-size:12px;">
              <span class="muted">${_esc(String(row.created_at || row.ts || "").replace("T", " ").slice(0, 19))}</span>
              <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"><b>${_esc(row.type || "error")}</b> - ${_esc(row.message || "")}</span>
            </div>`).join("") : `<div class="muted" style="font-size:12px;">${_esc(tx("Aucun log local.", "No local log."))}</div>`}
        </div>
      </div>`;
    if (!diag.__tbBound) {
      diag.__tbBound = true;
      diag.addEventListener("click", async (ev) => {
        const target = ev.target && ev.target.closest && ev.target.closest("button");
        if (!target) return;
        if (target.hasAttribute("data-diag-refresh")) return renderDiagnostics(root);
        if (target.hasAttribute("data-diag-support")) return openSupportDraft();
        if (target.hasAttribute("data-diag-export")) {
          if (window.__errorBus && typeof window.__errorBus.exportFile === "function") window.__errorBus.exportFile();
          return;
        }
        if (target.hasAttribute("data-diag-clear")) {
          if (confirm(tx("Vider les logs locaux sur cet appareil ?", "Clear local logs on this device?"))) {
            if (window.__errorBus && typeof window.__errorBus.clearLocal === "function") window.__errorBus.clearLocal();
            renderDiagnostics(root);
          }
          return;
        }
        if (target.hasAttribute("data-diag-sync-logs")) {
          target.disabled = true;
          try { if (window.__errorBus && typeof window.__errorBus.sync === "function") await window.__errorBus.sync("diagnostic"); } catch (_) {}
          target.disabled = false;
          renderDiagnostics(root);
          return;
        }
        if (target.hasAttribute("data-diag-sync-queue")) {
          target.disabled = true;
          try { if (typeof window.tbOfflineQueueSync === "function") await window.tbOfflineQueueSync("diagnostic"); } catch (_) {}
          target.disabled = false;
          renderDiagnostics(root);
          return;
        }
        if (target.hasAttribute("data-diag-clear-failed")) {
          if (confirm(tx("Retirer les actions offline en erreur sur cet appareil ?", "Remove failed offline actions on this device?"))) {
            try { if (typeof window.tbOfflineQueueDiscardFailed === "function") await window.tbOfflineQueueDiscardFailed(); } catch (_) {}
            renderDiagnostics(root);
          }
        }
        if (target.hasAttribute("data-diag-clear-trip")) {
          if (confirm(tx("Retirer les anciennes actions Trip bloquees sur cet appareil ?", "Remove old blocked Trip actions on this device?"))) {
            try {
              await window.tbOfflineQueueDiscardTripConflicts?.();
              window.tbClearOfflineSnapshots?.();
            } catch (_) {}
            renderDiagnostics(root);
          }
        }
      });
      window.addEventListener("tb:error_log_changed", () => {
        const view = document.getElementById("view-help");
        if (view && !view.classList.contains("hidden")) renderDiagnostics(root);
      });
      window.addEventListener("tb:offline_queue_changed", () => {
        const view = document.getElementById("view-help");
        if (view && !view.classList.contains("hidden")) renderDiagnostics(root);
      });
    }
  }

  function renderGuides(root) {
    let guides = document.getElementById("help-guides");
    if (!guides) {
      guides = document.createElement("div");
      guides.id = "help-guides";
      guides.style.marginTop = "12px";
      guides.style.marginBottom = "12px";
      root.insertBefore(guides, root.querySelector(".form-row"));
    }
    const l = _lang();
    const tx = (fr, en) => l === "en" ? en : fr;
    const guideDefs = [
      {
        kt: "help.guide.create_trip.title",
        kb: "help.guide.create_trip.body",
        action: "settings",
        target: "#s-period-name",
        cmds: [
          { cmd: "settings_trip", label: tx("Paramétrer voyage", "Set trip") },
          { cmd: "settings_periods", label: tx("Périodes", "Periods") }
        ]
      },
      {
        kt: "help.guide.wallets.title",
        kb: "help.guide.wallets.body",
        action: "dashboard",
        target: "#wallets-container",
        cmds: [
          { cmd: "wallet_create", label: tx("Ajouter wallet", "Add wallet") },
          { cmd: "tx_add_expense", label: tx("Ajouter dépense", "Add expense") },
          { cmd: "tx_add_income", label: tx("Ajouter entrée", "Add income") }
        ]
      },
      {
        kt: "help.guide.transactions.title",
        kb: "help.guide.transactions.body",
        action: "transactions",
        target: "#view-transactions",
        cmds: [
          { cmd: "tx_add_expense", label: tx("Ajouter transaction", "Add transaction") },
          { cmd: "tx_edit_first", label: tx("Modifier une ligne", "Edit a row") },
          { cmd: "tx_bulk", label: tx("Classement en lot", "Bulk classify") }
        ]
      },
      {
        kt: "help.guide.analysis.title",
        kb: "help.guide.analysis.body",
        action: "analysis",
        target: "#analysis-summary",
        cmds: [
          { cmd: "analysis_budget", label: tx("Lire budget", "Read budget") }
        ]
      },
      {
        kt: "help.guide.recurring.title",
        kb: "help.guide.recurring.body",
        action: "subscriptions",
        target: "#subscriptions-root",
        cmds: [
          { cmd: "recurring_create", label: tx("Nouvelle règle", "New rule") },
          { cmd: "recurring_list", label: tx("Voir règles", "View rules") }
        ]
      },
      {
        kt: "help.guide.documents.title",
        kb: "help.guide.documents.body",
        action: "documents",
        target: "#documents-root",
        cmds: [
          { cmd: "documents_upload", label: tx("Ajouter document", "Add document") },
          { cmd: "documents_tags", label: tx("Tags / dossiers", "Tags / folders") }
        ]
      },
      {
        kt: "help.guide.assets.title",
        kb: "help.guide.assets.body",
        action: "assets",
        target: "#assets-root",
        cmds: [
          { cmd: "asset_create", label: tx("Ajouter un actif", "Add asset") },
          { cmd: "asset_docs", label: tx("Documents liés", "Linked docs") }
        ]
      },
      {
        kt: "help.guide.trip.title",
        kb: "help.guide.trip.body",
        action: "trip",
        target: "#trip-root",
        cmds: [
          { cmd: "trip_member", label: tx("Ajouter membre", "Add member") },
          { cmd: "trip_expense", label: tx("Ajouter dépense", "Add expense") },
          { cmd: "trip_balances", label: tx("Soldes", "Balances") }
        ]
      }
    ];
    const label = (action) => {
      if (action === "settings") return _t("help.action.open_settings");
      if (action === "dashboard") return _t("help.action.open_dashboard");
      if (action === "trip") return _t("help.action.open_trip");
      if (action === "transactions") return _t("assistant.action.transactions");
      if (action === "analysis") return _t("assistant.action.analysis");
      if (action === "documents") return _t("assistant.action.documents");
      if (action === "assets") return _t("assistant.action.assets");
      return action;
    };
    const guideLabel = _lang() === "en" ? "Interactive guide" : "Guide interactif";
    guides.innerHTML = `
      <div style="font-weight:700; margin-bottom:10px;">${_esc(_t("help.guides.title"))}</div>
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:10px;">
        ${guideDefs.map(g => `
          <div class="help-guide-card">
            <div style="font-weight:600; margin-bottom:6px;">${_esc(_t(g.kt))}</div>
            <div class="muted" style="margin-bottom:10px;">${_t(g.kb)}</div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button class="btn" style="padding:6px 10px; font-size:12px;" data-help-action="${_esc(g.action)}" data-help-target="${_esc(g.target)}">${_esc(label(g.action))}</button>
              <button class="btn primary" style="padding:6px 10px; font-size:12px;" data-help-tour="${_esc(g.action)}">${_esc(guideLabel)}</button>
              ${(g.cmds || []).map(cmd => `<button class="btn" style="padding:6px 10px; font-size:12px;" data-help-cmd="${_esc(cmd.cmd)}">${_esc(cmd.label)}</button>`).join("")}
            </div>
          </div>`).join("")}
      </div>`;
    if (!guides.__tbBound) {
      guides.__tbBound = true;
      guides.addEventListener("click", ev => {
        const btn = ev.target && ev.target.closest && ev.target.closest("[data-help-action]");
        const tourBtn = ev.target && ev.target.closest && ev.target.closest("[data-help-tour]");
        const cmdBtn = ev.target && ev.target.closest && ev.target.closest("[data-help-cmd]");
        if (cmdBtn) {
          ev.preventDefault();
          _runHelpCommand(cmdBtn.getAttribute("data-help-cmd") || "");
          return;
        }
        if (tourBtn) {
          ev.preventDefault();
          const mode = tourBtn.getAttribute("data-help-tour") || "";
          try {
            if (typeof window.tbStartGuidedTour === "function") window.tbStartGuidedTour({ mode: mode });
            else _runHelpAction(mode, "");
          } catch (_) {}
          return;
        }
        if (!btn) return;
        ev.preventDefault();
        _runHelpAction(btn.getAttribute("data-help-action") || "", btn.getAttribute("data-help-target") || "");
      });
    }
  }

  function _renderFaqItem(item) {
    const l = _lang();
    const q = (item.q && item.q[l]) || "";
    const a = (item.a && item.a[l]) || "";
    return `<div class="help-faq-card"><div class="help-faq-q">${_esc(q)}</div><div class="help-faq-a">${a}</div></div>`;
  }

  function doSearch() {
    const input = document.getElementById("help-search");
    const q = String(input && input.value || "").trim();
    const results = document.getElementById("help-results");
    const empty = document.getElementById("help-empty");
    if (!results || !empty) return;
    if (!q) { results.innerHTML = ""; empty.classList.add("hidden"); return; }
    const hits = tbSearchFaq(q, 8);
    if (!hits.length) { results.innerHTML = ""; empty.classList.remove("hidden"); return; }
    empty.classList.add("hidden");
    results.innerHTML = `<div class="muted" style="margin:8px 0;">${_esc(_t("help.top_results"))}</div>${hits.map(item => _renderFaqItem(item)).join("")}`;
  }

  window.renderHelpFaq = renderHelpFaq;
  window.renderSupportAdmin = renderSupportAdmin;
  window.clearSupportAdmin = clearSupportAdmin;
  try {
    window.tbOnLangChange = window.tbOnLangChange || [];
    if (!window.__tbHelpLangBound) {
      window.__tbHelpLangBound = true;
      window.tbOnLangChange.push(() => {
        try {
          const view = document.getElementById("view-help");
          if (view && !view.classList.contains("hidden")) renderHelpFaq();
          if (window.activeView === "support" && !document.querySelector("#support-admin-root textarea")?.value.trim()) renderSupportAdmin();
        } catch (_) {}
      });
    }
  } catch (_) {}

  function _runHelpAction(action, targetSel) {
    try { if (typeof window.showView === "function" && action) showView(action); } catch (_) {}
    _scrollAndHighlight(targetSel);
  }

  function _firstWalletId() {
    try {
      const rows = Array.isArray(window.state?.wallets) ? window.state.wallets : [];
      const activeTravelId = String(window.state?.activeTravelId || "");
      const found = rows.find(w => !activeTravelId || String(w.travelId || w.travel_id || "") === activeTravelId) || rows[0];
      return found ? String(found.id || "") : "";
    } catch (_) { return ""; }
  }

  function _firstTransactionId() {
    try {
      const rows = Array.isArray(window.state?.transactions) ? window.state.transactions : [];
      const found = rows.find(t => !t?.isInternal && !t?.is_internal) || rows[0];
      return found ? String(found.id || "") : "";
    } catch (_) { return ""; }
  }

  function _afterView(action, cb) {
    try { if (typeof window.showView === "function" && action) showView(action); } catch (_) {}
    setTimeout(() => { try { cb && cb(); } catch (e) { console.warn("[Help] command failed", e?.message || e); } }, 220);
  }

  function _highlightFirst(selectors) {
    const list = Array.isArray(selectors) ? selectors : [selectors];
    for (const sel of list) {
      const el = sel ? document.querySelector(sel) : null;
      if (el) { _scrollAndHighlight(sel); return true; }
    }
    return false;
  }

  function _runHelpCommand(cmd) {
    const c = String(cmd || "").trim();
    if (!c) return;
    if (c === "wallet_create") {
      _afterView("dashboard", () => {
        if (typeof window.createWallet === "function") window.createWallet();
        else _scrollAndHighlight("#wallets-container");
      });
      return;
    }
    if (c === "tx_add_expense" || c === "tx_add_income") {
      _afterView("dashboard", () => {
        const type = c === "tx_add_income" ? "income" : "expense";
        const walletId = _firstWalletId();
        if (typeof window.openTxModal === "function") window.openTxModal(type, walletId || null);
        else _scrollAndHighlight("#wallets-container");
      });
      return;
    }
    if (c === "tx_edit_first") {
      _afterView("transactions", () => {
        const txId = _firstTransactionId();
        if (txId && typeof window.openTxEditModal === "function") window.openTxEditModal(txId);
        else _highlightFirst(["[data-tx-id]", "#tx-list", "#view-transactions"]);
      });
      return;
    }
    if (c === "tx_bulk") {
      _afterView("transactions", () => _highlightFirst(["#tx-bulk-panel", "#tx-list", "#view-transactions .card", "#view-transactions"]));
      return;
    }
    if (c === "settings_trip") {
      _afterView("settings", () => _highlightFirst(["#s-period-name", "#tb-inline-travel-start", "#settings-root", "#view-settings"]));
      return;
    }
    if (c === "settings_periods") {
      _afterView("settings", () => _highlightFirst([".tb-period-card", "#s-start", "#settings-root", "#view-settings"]));
      return;
    }
    if (c === "recurring_create") {
      _afterView("subscriptions", () => {
        if (typeof window.openRecurringRuleModal === "function") window.openRecurringRuleModal();
        else _highlightFirst(["#subscriptions-root", "#view-subscriptions"]);
      });
      return;
    }
    if (c === "recurring_list") {
      _afterView("subscriptions", () => _highlightFirst(["#subscriptions-root", ".tb-subscription-list", "#view-subscriptions"]));
      return;
    }
    if (c === "analysis_budget") {
      _afterView("analysis", () => _highlightFirst(["#analysis-summary", "#view-analysis"]));
      return;
    }
    if (c === "documents_upload") {
      _afterView("documents", () => _highlightFirst(["#documents-root input[type='file']", ".tb-doc-drop", "#documents-root", "#view-documents"]));
      return;
    }
    if (c === "documents_tags") {
      _afterView("documents", () => _highlightFirst(["#documents-root select", ".tb-doc-filters", "#documents-root", "#view-documents"]));
      return;
    }
    if (c === "asset_create") {
      _afterView("assets", () => {
        const btn = document.querySelector("[data-tb-asset-open]");
        if (btn) btn.click();
        else _highlightFirst(["#assets-root", "#view-assets"]);
      });
      return;
    }
    if (c === "asset_docs") {
      _afterView("assets", () => _highlightFirst(["[data-tb-asset-docs]", "#assets-root", "#view-assets"]));
      return;
    }
    if (c === "trip_member") {
      _afterView("trip", () => {
        const btn = document.getElementById("trip-add-member");
        if (btn) btn.click();
        else _highlightFirst(["#trip-root", "#view-trip"]);
      });
      return;
    }
    if (c === "trip_expense") {
      _afterView("trip", () => {
        const btn = document.getElementById("trip-add-exp");
        if (btn) btn.click();
        else _highlightFirst(["#trip-root", "#view-trip"]);
      });
      return;
    }
    if (c === "trip_balances") {
      _afterView("trip", () => _highlightFirst(["#trip-balances", "#trip-root", "#view-trip"]));
    }
  }

  function _scrollAndHighlight(sel) {
    const selector = String(sel || "").trim();
    let tries = 0;
    const tick = () => {
      tries += 1;
      const el = selector ? document.querySelector(selector) : null;
      if (el) {
        const hEl = (/^(INPUT|SELECT|TEXTAREA)$/i.test(String(el.tagName || ""))) ? (el.closest(".field") || el.closest(".row") || el) : el;
        try { hEl.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (_) { try { hEl.scrollIntoView(); } catch (_) {} }
        try { el.focus && el.focus({ preventScroll: true }); } catch (_) {}
        try { hEl.classList.add("tb-highlight"); setTimeout(() => { try { hEl.classList.remove("tb-highlight"); } catch (_) {} }, 1500); } catch (_) {}
        return;
      }
      if (tries < 18) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
})();
