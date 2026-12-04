/* ======================================================
   MEMBERS ADMIN (ADMIN ONLY) — SELF-CONTAINED UI
====================================================== */

let __membersCache = { users: [], loadedAt: 0 };

/* =========================
   DOM / UI
========================= */

function _ensureMembersAdminDOM() {
  // Essaie plusieurs containers possibles (selon ton app)
  const root =
    document.getElementById("view-members") ||
    document.querySelector("[data-view='members']") ||
    document.getElementById("view") ||
    document.body;

  // Si déjà injecté, ne rien faire
  if (document.getElementById("admin-users-list")) return;

  root.innerHTML = `
    <div class="page">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
        <div>
          <div style="font-size:20px;font-weight:700;">Membres</div>
          <div id="admin-users-status" style="opacity:.7;margin-top:4px;">Ready</div>
        </div>
        <button class="btn" id="admin-users-refresh-btn">Refresh</button>
      </div>

      <div class="card" style="margin-top:12px;">
        <div style="font-weight:700;margin-bottom:8px;">Inviter / liens</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <input id="admin-email" placeholder="email@domaine.com" style="min-width:260px;flex:1;" />
          <button class="btn" id="admin-invite-btn">Inviter (email)</button>
          <button class="btn" id="admin-invite-link-btn">Lien invite</button>
          <button class="btn" id="admin-recovery-link-btn">Lien reset MDP</button>
        </div>
      </div>

      <div class="card" style="margin-top:12px;">
        <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap;">
          <div>
            <div style="font-weight:700;margin-bottom:4px;">Notifications mobiles</div>
            <div style="font-size:12px;opacity:.65;">Espace admin pour preparer et tester les push mobiles FCM.</div>
          </div>
          <button class="btn" id="admin-mobile-notifications-refresh-btn">Refresh</button>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin-top:12px;align-items:center;">
          <input id="admin-mobile-notification-title" placeholder="Titre" />
          <input id="admin-mobile-notification-body" placeholder="Message court" />
          <select id="admin-mobile-notification-target">
            <option value="all">Tous</option>
            <option value="admins">Admins</option>
            <option value="test">Test</option>
          </select>
          <select id="admin-mobile-notification-status">
            <option value="draft">Brouillon</option>
            <option value="ready">Pret</option>
          </select>
          <button class="btn primary" id="admin-mobile-notification-create-btn">Ajouter</button>
          <button class="btn" id="admin-mobile-notification-test-btn">Test push moi</button>
        </div>
        <div id="admin-mobile-notifications-list" style="margin-top:12px;">Chargement...</div>
      </div>

      <div class="card" style="margin-top:12px;">
        <h3>Annonces TravelBudget</h3>
        <p class="muted">Annonce dans Notifications, avec alerte Android facultative pour les comptes qui l’ont activée.</p>
        <form id="admin-announcement" class="form-row">
          <div class="field"><label for="aa-target">Destinataires</label><select id="aa-target" name="target">
            <option value="test">Test : mon compte</option><option value="admins">Administrateurs</option><option value="all">Tous les comptes (web et Android)</option>
          </select></div>
          <div class="field"><label for="aa-title">Titre</label><input id="aa-title" name="title" maxlength="120" required></div>
          <div class="field"><label for="aa-emoji">Emoji (facultatif)</label><input id="aa-emoji" name="emoji" maxlength="12" placeholder="📣"></div>
          <div class="field"><label for="aa-body">Message</label><textarea id="aa-body" name="body" rows="3" maxlength="500" required></textarea></div>
          <div class="field"><label for="aa-url">Lien HTTPS facultatif</label><input id="aa-url" type="url" name="url" maxlength="2048"></div>
          <div class="field"><label for="aa-label">Texte du lien</label><input id="aa-label" name="linkLabel" maxlength="60" placeholder="Cliquer ici"></div>
          <label><input type="checkbox" name="android"> Ajouter une alerte système Android (message neutre, ouvre Notifications)</label>
          <p><button class="btn" type="submit">Vérifier et prévisualiser</button></p>
          <div data-aa-preview hidden class="field" style="overflow-wrap:anywhere">
            <strong data-aa-title></strong><p data-aa-body></p><small data-aa-link></small>
            <button class="btn primary" type="button" data-aa-confirm disabled>Publier</button>
          </div>
          <p data-aa-status role="status" class="muted"></p>
        </form>
      </div>

      <div class="card" style="margin-top:12px;">
        <div style="font-weight:700;margin-bottom:8px;">Liste des comptes</div>
        <div id="admin-users-list">Loading...</div>
      </div>
    </div>
  `;

  // Bind events
  document.getElementById("admin-users-refresh-btn")?.addEventListener("click", adminRefreshUsers);

  document.getElementById("admin-invite-btn")?.addEventListener("click", async () => {
    const email = (document.getElementById("admin-email")?.value || "").trim();
    if (!email) return alert("Email manquant");
    await adminInviteUser(email);
  });

  document.getElementById("admin-invite-link-btn")?.addEventListener("click", async () => {
    const email = (document.getElementById("admin-email")?.value || "").trim();
    if (!email) return alert("Email manquant");
    await adminGenerateInviteLink(email);
  });

  document.getElementById("admin-recovery-link-btn")?.addEventListener("click", async () => {
    const email = (document.getElementById("admin-email")?.value || "").trim();
    if (!email) return alert("Email manquant");
    await adminGenerateRecoveryLink(email);
  });

  document.getElementById("admin-mobile-notifications-refresh-btn")?.addEventListener("click", adminRefreshMobileNotifications);
  document.getElementById("admin-mobile-notification-create-btn")?.addEventListener("click", adminCreateMobileNotification);
  document.getElementById("admin-mobile-notification-test-btn")?.addEventListener("click", adminSendMobilePushTest);
  bindAdminAnnouncement(document.getElementById("admin-announcement"));
}

function bindAdminAnnouncement(form) {
  if (!form) return;
  const target = selector => form.querySelector(selector);
  const preview = target("[data-aa-preview]"), confirmButton = target("[data-aa-confirm]");
  const status = target("[data-aa-status]"), verify = target('button[type="submit"]');
  const fields = form.elements;
  let snapshot = null, version = 0, busy = false;
  function resetPreview() {
    snapshot = null;
    version++;
    preview.hidden = confirmButton.disabled = true;
    status.textContent = "";
    verify.disabled = false;
  }
  function draft() {
    const value = name => fields.namedItem(name).value.trim();
    let url = value("url");
    if (url) {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" || parsed.username || parsed.password || url.includes(String.fromCharCode(92))) throw new Error("https_required");
      url = parsed.href;
    }
    return { p_target: value("target"), p_title: value("title"), p_emoji: value("emoji"), p_body: value("body"),
      p_url: url, p_link_label: url ? value("linkLabel") || "Cliquer ici" : "", p_android: fields.namedItem("android").checked };
  }
  form.addEventListener("input", resetPreview);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy) return;
    resetPreview();
    const current = version;
    let reviewed;
    try { reviewed = draft(); } catch (_) { status.textContent = "Utilise un lien HTTPS valide et sans identifiants."; return; }
    if (!reviewed.p_title || !reviewed.p_body) return;
    verify.disabled = true;
    status.textContent = "Vérification des destinataires…";
    try {
      const { data, error } = await sb.rpc("admin_preview_announcement", { p_target: reviewed.p_target });
      if (current !== version) return;
      if (error || !Number.isInteger(data?.in_app) || !Number.isInteger(data?.android)) throw new Error("preview_unavailable");
      if (!data.in_app) { status.textContent = "Aucun compte ne correspond à cette sélection."; return; }
      if (reviewed.p_android && data.android_available !== true) {
        status.textContent = "Push Android non activé pour cette sélection. Décoche l’alerte pour publier seulement dans l’app.";
        return;
      }
      snapshot = { ...reviewed, p_id: crypto.randomUUID(), p_expected_in_app: data.in_app, p_expected_android: reviewed.p_android ? data.android : 0 };
      target("[data-aa-title]").textContent = [reviewed.p_emoji,reviewed.p_title].filter(Boolean).join(" ");
      target("[data-aa-body]").textContent = reviewed.p_body;
      target("[data-aa-link]").textContent = reviewed.p_url ? `${reviewed.p_link_label} : ${reviewed.p_url}` : "";
      confirmButton.textContent = `Publier : ${snapshot.p_expected_in_app} compte(s), ${snapshot.p_expected_android} éligible(s) au push`;
      preview.hidden = confirmButton.disabled = false;
      status.textContent = "Vérifie la portée et le message avant de publier.";
    } catch (_) {
      if (current === version) status.textContent = "Publication indisponible : service non activé ou accès administrateur requis.";
    } finally {
      if (current === version) verify.disabled = false;
    }
  });
  confirmButton.addEventListener("click", async () => {
    if (!snapshot || busy) return;
    const approved = snapshot;
    const { p_id, p_expected_in_app, p_expected_android, ...fieldsApproved } = approved;
    try { if (JSON.stringify(draft()) !== JSON.stringify(fieldsApproved)) return resetPreview(); } catch (_) { return resetPreview(); }
    busy = true;
    Array.from(fields).forEach(field => { field.disabled = true; });
    status.textContent = "Publication en cours…";
    let keep = true;
    try {
      const { data, error } = await sb.rpc("admin_publish_announcement", approved);
      if (error?.message === "announcement_audience_changed" || error?.message === "announcement_android_disabled") {
        keep = false;
        resetPreview();
        status.textContent = "La sélection ou la disponibilité du push a changé : refais la prévisualisation.";
        return;
      }
      if (error || data?.id !== p_id || data?.target !== approved.p_target || data?.in_app !== p_expected_in_app
        || data?.android_queued !== p_expected_android || !["sent","archived"].includes(data.status)) throw new Error("publication_not_confirmed");
      keep = false;
      form.reset();
      resetPreview();
      status.textContent = data.status === "archived" ? "Cette annonce a déjà été publiée puis archivée."
        : `Publié dans Notifications pour ${data.in_app} compte(s). ${data.android_queued} alerte(s) Android en file pour le prochain passage horaire (ou les suivants si nécessaire).`;
      void adminRefreshMobileNotifications();
    } catch (_) {
      status.textContent = "Publication non confirmée. Réutilise le même bouton pour vérifier sans doublon.";
    } finally {
      busy = false;
      Array.from(fields).forEach(field => { field.disabled = keep; });
      confirmButton.disabled = !keep;
    }
  });
}

function _setStatus(txt) {
  const el = document.getElementById("admin-users-status");
  if (el) el.textContent = txt;
}

function _escapeHtml(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

/* =========================
   Guard
========================= */

async function guard(label, fn) {
  try {
    return await fn();
  } catch (err) {
    console.error(`[MembersAdmin] ${label} failed`, err);
    const msg = err?.message || String(err);
    _setStatus(`❌ ${msg}`);
    alert(`❌ ${label}: ${msg}`);
    throw err;
  }
}

/* =========================
   Edge call
========================= */

async function callEdge(fnName, body) {
  const { data: sess } = await sb.auth.getSession();
  const token = sess?.session?.access_token;
  if (!token) throw new Error("No session token (not logged in?)");

  const url = sb.supabaseUrl;
  const key = sb.supabaseKey;
  if (!url || !key) throw new Error("Supabase client not initialized");

  const res = await fetch(`${url}/functions/v1/${fnName}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apikey": key,
      "Authorization": `Bearer ${token}`,
    },
    body: JSON.stringify(body || {}),
  });

  const text = await res.text();
  let json;
  try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text }; }

  if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
  return json;
}

/* =========================
   List users
========================= */

async function adminRefreshUsers() {
  await guard("List users", async () => {
    _setStatus("Loading users...");
    const data = await callEdge("admin-list-users", {});
    __membersCache.users = data?.users || [];
    renderUsers();
    _setStatus(`✅ Loaded ${__membersCache.users.length} user(s)`);
  });
}

function renderUsers() {
  const container = document.getElementById("admin-users-list");
  if (!container) return;

  const users = __membersCache.users;

  if (!users.length) {
    container.innerHTML = `<div style="opacity:.7;">Aucun compte renvoyé.</div>`;
    return;
  }

  container.innerHTML = users.map(u => `
    <div class="card" style="margin-bottom:8px;">
      <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap;">
        <div>
          <div><b>${_escapeHtml(u.email || "(no email)")}</b></div>
          <div style="font-size:12px;opacity:.6;">ID: ${_escapeHtml(u.id)}</div>
          <div style="font-size:12px;opacity:.6;">Created: ${_escapeHtml(u.created_at || "")}</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <button class="btn" onclick="adminSetUserRole('${_escapeHtml(u.id)}','test')">Passer testeur</button>
          <button class="btn" onclick="adminSetUserRole('${_escapeHtml(u.id)}','user')">Retirer testeur</button>
          <button class="btn danger" onclick="adminWipeUser('${_escapeHtml(u.id)}','${_escapeHtml(u.email || "")}')">Vider compte</button>
        </div>
      </div>
    </div>
  `).join("");
}

/* =========================
   Actions
========================= */


async function adminWipeUser(userId, email, mode = "all") {
  await guard("Wipe user", async () => {
    console.log("[MembersAdmin] adminWipeUser:start", { userId, email, mode });

    const { data: u } = await sb.auth.getUser();
    const me = u?.user?.id;
    if (me && String(me) === String(userId)) {
      throw new Error("Refusé : tu ne peux pas vider ton compte courant via cette action.");
    }

    const label = (email ? `${email} (${userId})` : userId);
    const isAll = (mode === "all");
    const word = isAll ? "WIPE" : "RESET";

    const explain = isAll
      ? `Supprime : périodes, wallets, transactions, trips, settings, catégories.\nLe login reste.`
      : `Supprime : périodes, wallets, transactions, trips, settings.\nConserve : catégories.\nLe login reste.`;

    const token = prompt(
      `⚠️ Action admin : ${isAll ? "VIDER COMPTE" : "RESET TRAVEL"}
${label}

${explain}

Tape EXACTEMENT ${word} pour confirmer :`
    );

    console.log("[MembersAdmin] adminWipeUser:promptResult", { token });

    if (token !== word) {
      _setStatus("Action annulée.");
      return;
    }

    _setStatus(isAll ? "Wipe en cours..." : "Reset travel en cours...");
    console.log("[MembersAdmin] adminWipeUser:beforeCallEdge");

    const out = await callEdge("admin-wipe-user", {
      targetUserId: userId,
      mode,
      confirm: token
    });

    console.log("[MembersAdmin] adminWipeUser:callEdgeResult", out);

    const msg = out?.message
      || (out?.success
        ? (isAll ? "✅ Compte vidé avec succès." : "✅ Données Travel réinitialisées avec succès.")
        : "✅ Action terminée.");

    _setStatus(msg);
    alert(msg); // feedback visible immédiat

    console.log("[MembersAdmin] adminWipeUser:beforeRefreshUsers");

    __membersCache.loadedAt = 0;
    await adminRefreshUsers();

    console.log("[MembersAdmin] adminWipeUser:done");
  });
}

async function adminSetUserRole(userId, role) {
  const label = role === "test" ? "Passer ce compte en testeur ?" : "Retirer le role testeur de ce compte ?";
  if (!confirm(label)) return;
  await guard("Modifier role utilisateur", async () => {
    const out = await callEdge("admin-set-user-role", { targetUserId: userId, role });
    _setStatus(out?.profile?.role === "test" ? "Compte passe en testeur." : "Role testeur retire.");
    await adminRefreshUsers();
  });
}

async function adminInviteUser(email) {
  await guard("Invite user", async () => {
    _setStatus("Inviting...");
    await callEdge("admin-invite", { email, redirectTo: window.location.origin });
    _setStatus("✅ Invitation sent");
    await adminRefreshUsers();
  });
}

async function adminGenerateInviteLink(email) {
  await guard("Generate invite link", async () => {
    const data = await callEdge("admin-generate-invite-link", {
      email,
      redirectTo: window.location.origin,
    });

    const link = data?.link;
    if (!link) return alert("No link returned");

    try { await navigator.clipboard?.writeText(link); } catch (_) {}
    window.open(link, "_blank");
  });
}

async function adminGenerateRecoveryLink(email) {
  await guard("Generate recovery link", async () => {
    const data = await callEdge("admin-generate-recovery-link", {
      email,
      redirectTo: window.location.origin,
    });

    const link = data?.action_link;
    if (!link) return alert("No link returned");

    try { await navigator.clipboard?.writeText(link); } catch (_) {}
    window.open(link, "_blank");
  });
}

/* =========================
   Mobile notifications admin
========================= */

function adminMobileNotificationsTable() {
  return TB_CONST?.TABLES?.mobile_notification_campaigns || "mobile_notification_campaigns";
}

async function adminRefreshMobileNotifications() {
  await guard("List mobile notifications", async () => {
    const list = document.getElementById("admin-mobile-notifications-list");
    if (list) list.textContent = "Chargement...";
    const { data, error } = await sb
      .from(adminMobileNotificationsTable())
      .select("id,title,body,target,status,created_at,scheduled_at,sent_at")
      .order("created_at", { ascending: false })
      .limit(20);
    if (error) throw error;
    renderMobileNotifications(data || []);
  });
}

function renderMobileNotifications(rows) {
  const list = document.getElementById("admin-mobile-notifications-list");
  if (!list) return;
  if (!rows.length) {
    list.innerHTML = `<div style="opacity:.7;">Aucune notification preparee.</div>`;
    return;
  }
  list.innerHTML = rows.map((row) => `
    <div class="card" style="margin-bottom:8px;">
      <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap;">
        <div style="min-width:0;">
          <div><b>${_escapeHtml(row.title)}</b> <span style="font-size:12px;opacity:.65;">${_escapeHtml(row.status)} / ${_escapeHtml(row.target)}</span></div>
          <div style="font-size:13px;opacity:.78;margin-top:4px;">${_escapeHtml(row.body)}</div>
          <div style="font-size:12px;opacity:.55;margin-top:4px;">${_escapeHtml(row.created_at || "")}</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          ${row.status !== "archived" ? `<button class="btn" onclick="adminArchiveMobileNotification('${_escapeHtml(row.id)}')">Archiver</button>` : ""}
        </div>
      </div>
    </div>
  `).join("");
}

async function adminCreateMobileNotification() {
  await guard("Create mobile notification", async () => {
    const title = (document.getElementById("admin-mobile-notification-title")?.value || "").trim();
    const body = (document.getElementById("admin-mobile-notification-body")?.value || "").trim();
    const target = (document.getElementById("admin-mobile-notification-target")?.value || "all").trim();
    const status = (document.getElementById("admin-mobile-notification-status")?.value || "draft").trim();
    if (!title || !body) return alert("Titre et message requis.");

    const { data: userRes } = await sb.auth.getUser();
    const userId = userRes?.user?.id;
    if (!userId) throw new Error("Session admin introuvable.");

    const { error } = await sb.from(adminMobileNotificationsTable()).insert([{
      created_by: userId,
      title,
      body,
      target,
      status,
      payload: { source: "admin-ui", build: window.TB_BUILD_LABEL || "" },
    }]);
    if (error) throw error;

    const titleInput = document.getElementById("admin-mobile-notification-title");
    const bodyInput = document.getElementById("admin-mobile-notification-body");
    if (titleInput) titleInput.value = "";
    if (bodyInput) bodyInput.value = "";
    _setStatus("Notification mobile preparee.");
    await adminRefreshMobileNotifications();
  });
}

async function adminSendMobilePushTest() {
  await guard("Send mobile push test", async () => {
    const { data: userRes } = await sb.auth.getUser();
    const userId = userRes?.user?.id;
    if (!userId) throw new Error("Session admin introuvable.");
    const morning = (typeof window.tbBuildMorningBudgetPushPayload === "function")
      ? await window.tbBuildMorningBudgetPushPayload()
      : null;
    const title = (document.getElementById("admin-mobile-notification-title")?.value || morning?.title || "Budget du matin").trim();
    const body = (document.getElementById("admin-mobile-notification-body")?.value || morning?.body || "Point budget quotidien.").trim();
    const send = window.tbSendMobilePushNotification || (async (payload) => callEdge("send-mobile-notification", payload));
    const out = await send({
      ...(morning || {}),
      user_id: userId,
      title,
      body,
      source: morning?.source || "daily_budget",
      view: morning?.view || "dashboard",
      force: true,
      notification_key: `admin-test:${Date.now()}`,
    });
    const msg = out?.skipped
      ? `Test ignore: ${out.reason || "préférence désactivée"}`
      : `Test push envoyé: ${out?.sent || 0} OK, ${out?.failed || 0} erreur(s).`;
    _setStatus(msg);
    alert(msg);
  });
}

async function adminArchiveMobileNotification(id) {
  await guard("Archive mobile notification", async () => {
    const { error } = await sb
      .from(adminMobileNotificationsTable())
      .update({ status: "archived", updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) throw error;
    await adminRefreshMobileNotifications();
  });
}

/* =========================
   Entry point
========================= */

function renderMembersAdmin() {
  _ensureMembersAdminDOM();
  adminRefreshMobileNotifications();
  adminRefreshUsers();
}
