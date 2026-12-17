// Capacitor register() only starts the native request. Report success after its
// registration event has been persisted for the same signed-in account.
let operation, tapHandle;
export async function registerAndroidPush({push, nativePush, permissionAdapter = push, force, uid, save, onTap}) {
  const current = () => window.sbUser?.id === uid;
  if (!current()) return false;
  if (operation) {
    if (operation.uid === uid) return operation.promise;
    await operation.promise;
    return current() && registerAndroidPush({push, nativePush, permissionAdapter, force, uid, save, onTap});
  }
  const attempt = {uid};
  operation = attempt;
  attempt.promise = start().catch(() => false).finally(() => {
    if (operation === attempt) operation = null;
  });
  return attempt.promise;

  async function start() {
    let permission = (await permissionAdapter?.checkPermissions?.())?.receive;
    if (force && current() && ["prompt", "prompt-with-rationale"].includes(permission)) {
      permission = (await permissionAdapter?.requestPermissions?.())?.receive;
    }
    if (permission !== "granted" || !current()) return false;
    try {
      await push?.createChannel?.({id:"travelbudget", name:"What's Left", description:"Notifications What's Left", importance:5, visibility:1});
    } catch (_) {}
    try {
      if (!tapHandle && push?.addListener) tapHandle = await push.addListener("pushNotificationActionPerformed", event => {
        try { onTap(event?.notification?.data || {}); } catch (_) {}
      });
    } catch (_) {}
    if (!current()) return false;
    if (nativePush) {
      await nativePush.preparePushAccount({owner:uid});
      if (!current()) return false;
      const token = await nativePush.scopedPushToken({owner:uid});
      if (!current() || !token?.value) return false;
      return (await save(token.value, uid)) === true && current();
    }
    if (!push?.addListener || !push?.register) return false;
    const handles = [];
    let finish, timer, persisting = false, finished = false;
    const result = new Promise(resolve => { finish = value => { finished = true; resolve(value); }; });
    try {
      handles.push(await push.addListener("registration", async token => {
        if (finished || persisting || !current()) return;
        persisting = true;
        try { if (!finished) finish((await save(token?.value || token, uid)) === true && current()); }
        catch (_) { if (!finished) finish(false); }
      }));
      handles.push(await push.addListener("registrationError", () => finish(false)));
      if (!current()) return false;
      timer = setTimeout(() => finish(false), 8000);
      Promise.resolve(push.register()).catch(() => finish(false));
      return await result;
    } finally {
      clearTimeout(timer);
      for (const handle of handles) { try { await handle?.remove?.(); } catch (_) {} }
    }
  }
}
