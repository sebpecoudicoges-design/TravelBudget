// Optional Android-only prompt after a confirmed first transaction.
const promptable = status => status === "prompt" || status === "prompt-with-rationale";
const KEY = "tb-first-push-offer-v1:";
const pendingKey = uid => "tb-first-push-pending-v1:" + uid;
const waiting = new WeakMap();
const requesting = new WeakMap();

export function queueFirstPushPermission(uid, options = {}) {
  const app = options.app || window;
  if (!uid || app.sbUser?.id !== uid || app.Capacitor?.getPlatform?.() !== "android") return;
  if (!app.localStorage.getItem(pendingKey(uid))) app.localStorage.setItem(pendingKey(uid), "1");
  return offerFirstPushPermission(uid, options);
}

export async function offerFirstPushPermission(uid, { app = window, doc = document } = {}) {
  const current = () => app.sbUser?.id === uid;
  const cap = app.Capacitor;
  if (!uid || !current() || cap?.getPlatform?.() !== "android" || cap.isNativePlatform?.() === false ||
      app.navigator.onLine === false || doc.hidden) return;
  const storage = app.localStorage, key = KEY + uid, pending = pendingKey(uid);
  if (!storage.getItem(pending) || storage.getItem(key)) { if (storage.getItem(key)) storage.removeItem(pending); return; }
  await app.tbLoadLegacyDomain?.("inbox");
  const prefs = app.tbGetNotificationPrefs?.();
  if (!prefs?.serverPush || !current()) return;
  const push = await app.tbGetAndroidPushPermissionAdapter?.();
  if (!push?.checkPermissions || !push?.requestPermissions || requesting.get(app)) return;
  const snapshot = await push.checkPermissions();
  const permission = snapshot?.receive;
  const canRequest = snapshot?.canAttemptFirstTransactionRequest ?? promptable(permission);
  if (!current() || doc.hidden || storage.getItem(key) || requesting.get(app)) return;
  const blocker = doc.querySelector("dialog[open]");
  if (blocker) {
    if (!waiting.has(blocker)) {
      waiting.set(blocker, true);
      blocker.addEventListener("close", () => {
        waiting.delete(blocker);
        queueMicrotask(() => { if (current()) void offerFirstPushPermission(uid, {app, doc}).catch(() => {}); });
      }, {once:true});
    }
    return;
  }
  const markHandled = () => { storage.setItem(key, "1"); storage.removeItem(pending); };
  if (!promptable(permission) && permission !== "granted" && permission !== "denied") return;
  const nativeConsentRecorded = storage.getItem(pending) === "granted";
  requesting.set(app, uid);
  try {
    let result = permission;
    if (canRequest && permission !== "granted") {
      if (nativeConsentRecorded) { markHandled(); return; }
      result = (await push.requestPermissions({firstTransaction:true}))?.receive;
      if (!current()) return;
      if (result === "granted") storage.setItem(pending, "granted");
    }
    if (!current()) return;
    if (result !== "granted") {
      // A denied / unchanged result is not consent. Never repeat this automatic offer.
      if (result === "denied" || promptable(result)) markHandled();
      return;
    }
    const now = app.tbGetNotificationPrefs?.();
    if (!now?.serverPush) return;
    const optedInHere = storage.getItem(pending) === "granted";
    if (optedInHere && !now.announcementAndroid) await app.tbSaveNotificationPrefs({...now, announcementAndroid:true}, uid);
    if (!current()) return;
    markHandled();
    if (optedInHere || now.announcementAndroid) await app.tbInitMobilePushNotifications?.(false);
  } finally {
    requesting.delete(app);
  }
}
