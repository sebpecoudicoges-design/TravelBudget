// Optional Android-only prompt after a confirmed first transaction.
const promptable = status => status === "prompt" || status === "prompt-with-rationale";
const KEY = "tb-first-push-offer-v1:";
const pendingKey = uid => "tb-first-push-pending-v1:" + uid;
const waiting = new WeakMap();

export function queueFirstPushPermission(uid, options = {}) {
  const app = options.app || window;
  if (!uid || app.sbUser?.id !== uid || app.Capacitor?.getPlatform?.() !== "android") return;
  app.localStorage.setItem(pendingKey(uid), "1");
  return offerFirstPushPermission(uid, options);
}

const copy = {
  fr: ["Recevoir les notifications ?", "Reçois les rappels et les nouvelles de tes partages sur ce téléphone. Tu peux changer d’avis dans la cloche Notifications.", "Activer", "Plus tard", "Fermer", "Autorisation refusée. Tu peux l’activer dans les réglages Android.", "L’activation n’a pas abouti. Réessaie depuis la cloche Notifications."],
  en: ["Receive notifications?", "Get reminders and updates from your shared groups on this phone. You can change this from the Notifications bell.", "Enable", "Not now", "Close", "Permission declined. You can enable it in Android Settings.", "Couldn't enable notifications. Try again from the Notifications bell."],
  es: ["¿Recibir notificaciones?", "Recibe recordatorios y novedades de tus grupos en este teléfono. Puedes cambiarlo desde la campana de Notificaciones.", "Activar", "Ahora no", "Cerrar", "Permiso rechazado. Puedes activarlo en los ajustes de Android.", "No se pudo activar. Vuelve a intentarlo desde la campana de Notificaciones."],
};

export async function offerFirstPushPermission(uid, { app = window, doc = document } = {}) {
  const current = () => app.sbUser?.id === uid;
  const cap = app.Capacitor;
  if (!uid || !current() || cap?.getPlatform?.() !== "android" || cap.isNativePlatform?.() === false) return;
  const push = cap.Plugins?.PushNotifications;
  if (!push?.checkPermissions || !push?.requestPermissions || !push?.register) return;
  if (app.navigator.onLine === false) return;
  const storage = app.localStorage, key = KEY + uid;
  const clearPending = () => storage.removeItem(pendingKey(uid));
  if (storage.getItem(key)) { clearPending(); return; }
  // Load the same preferences and registration code as the Notifications bell.
  await app.tbLoadLegacyDomain?.("inbox");
  const prefs = app.tbGetNotificationPrefs?.();
  const permission = (await push.checkPermissions())?.receive;
  if (!current() || storage.getItem(key) || !prefs) return;
  if (!prefs.serverPush || prefs.announcementAndroid || permission === "denied") { clearPending(); return; }
  if (permission !== "granted" && !promptable(permission)) return;
  const blocker = doc.querySelector("dialog[open]");
  if (blocker) {
    if (!waiting.has(blocker)) {
      waiting.set(blocker, true);
      blocker.addEventListener("close", () => {
        waiting.delete(blocker);
        queueMicrotask(() => { if (current()) void offerFirstPushPermission(uid, {app, doc}).catch(() => {}); });
      }, { once: true });
    }
    return;
  }
  const dialog = doc.createElement("dialog");
  if (!dialog.showModal) return;
  const [title, text, enable, later, close, denied, failed] = copy[app.tbGetLang?.()] || copy.fr;
  dialog.className = "card tb-start-step";
  dialog.setAttribute("aria-labelledby", "tb-first-push-title");
  const heading = doc.createElement("h2");
  heading.id = "tb-first-push-title";
  heading.textContent = title;
  const detail = doc.createElement("p");
  detail.textContent = text;
  const status = doc.createElement("p");
  status.setAttribute("role", "status");
  const actions = doc.createElement("div");
  actions.className = "tb-start-actions";
  const button = (label, primary) => {
    const node = doc.createElement("button");
    node.type = "button";
    node.className = primary ? "btn primary" : "btn";
    node.textContent = label;
    actions.append(node);
    return node;
  };
  const allow = button(enable, true), dismiss = button(later, false);
  dismiss.autofocus = true;
  const dismissDialog = () => dialog.close();
  dismiss.onclick = dismissDialog;
  dialog.addEventListener("close", () => {
    dialog.remove();
    app.removeEventListener("tb:nav-suspend", dismissDialog);
    app.removeEventListener("tb:auth_scope_changed", dismissDialog);
  }, {once:true});
  allow.onclick = async () => {
    if (allow.disabled || !current()) return;
    allow.disabled = true;
    dismiss.textContent = close;
    try {
      const lastPrefs = app.tbGetNotificationPrefs?.();
      if (!lastPrefs?.serverPush || !dialog.isConnected) return;
      const previous = (await push.checkPermissions())?.receive;
      if (!current() || !dialog.isConnected) return;
      const granted = previous === "granted" || (promptable(previous) && (await push.requestPermissions())?.receive === "granted");
      if (!current()) return;
      if (!granted) { status.textContent = denied; return; }
      const savedPrefs = app.tbGetNotificationPrefs?.();
      if (!savedPrefs?.serverPush) return;
      await app.tbSaveNotificationPrefs({...savedPrefs, announcementAndroid:true}, uid);
      if (!current()) return;
      if (!await app.tbInitMobilePushNotifications?.()) { status.textContent = failed; return; }
      dismissDialog();
    } catch (_) { status.textContent = failed; }
  };
  // Device-scoped one-time offer. Never turn a refusal into an automatic OS prompt.
  dialog.append(heading,detail,status,actions);
  app.addEventListener("tb:nav-suspend", dismissDialog);
  app.addEventListener("tb:auth_scope_changed", dismissDialog);
  doc.body.append(dialog);
  try { dialog.showModal(); storage.setItem(key, "1"); clearPending(); } catch (_) { dialog.remove(); app.removeEventListener("tb:nav-suspend", dismissDialog);
    app.removeEventListener("tb:auth_scope_changed", dismissDialog);
  }
}
