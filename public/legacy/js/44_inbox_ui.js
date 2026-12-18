/* TravelBudget V9.7.3 - Inbox / A traiter UI
   Scope V1: display WhatsApp inbox items, preview stored documents, create core transactions, classify documents, snooze/delete soft actions.
   Trip expense action is visible but intentionally disabled. */
(function(){
  const BUCKET = 'inbox-documents';
  const TABLE = (window.TB_CONST?.TABLES?.inbox_items || 'inbox_items');
  const CACHE = {
    items: [],
    loading: false,
    error: '',
    status: 'active',
    search: '',
    signedUrls: {},
    pendingNotifications: [],
  };

  const NOTIF_STATE = window.__tbNotificationState || { buckets: {} };
  window.__tbNotificationState = NOTIF_STATE;

  function client(){
    try { if (typeof sb !== 'undefined' && sb && sb.from) return sb; } catch(_) {}
    try { if (window.sb && window.sb.from) return window.sb; } catch(_) {}
    return null;
  }

  function esc(v){
    try { return escapeHTML(String(v ?? '')); } catch(_) {
      return String(v ?? '').replace(/[&<>'"]/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;' }[c]));
    }
  }

  function inboxLang(){
    try {
      if(typeof window.tbGetLang === 'function') return String(window.tbGetLang() || 'fr').toLowerCase();
      return String(window.__tbLang || localStorage.getItem('tb_lang_v1') || navigator.language || 'fr').toLowerCase();
    } catch(_) { return 'fr'; }
  }

  function tr(fr, en, es){
    const lang = inboxLang();
    if (lang.startsWith('es') && es) return es;
    return lang.startsWith('en') ? (en || fr) : fr;
  }

  function notificationReadKey(){
    return window.TB_CONST?.LS_KEYS?.notification_read || 'travelbudget_notification_read_v1';
  }

  function readNotificationMap(){
    try { return JSON.parse(localStorage.getItem(notificationReadKey()) || '{}') || {}; }
    catch(_) { return {}; }
  }

  function writeNotificationMap(map){
    try { localStorage.setItem(notificationReadKey(), JSON.stringify(map || {})); } catch(_) {}
  }

  function notificationKeyForRow(row){
    const explicit = String(row?.notificationKey || row?.notification_key || '').trim();
    if (explicit) return explicit;
    const source = String(row?.source || row?.view || row?.href || 'notification').trim();
    const id = String(row?.id || row?.target_id || row?.body || row?.title || '').trim();
    return `${source}:${id}`.slice(0, 240);
  }

  function isNotificationRead(row){
    const key = notificationKeyForRow(row);
    if (!key) return false;
    const map = readNotificationMap();
    return !!map[key];
  }

  function markNotificationRead(row){
    try {
      const key = notificationKeyForRow(row);
      if (!key) return;
      const map = readNotificationMap();
      map[key] = new Date().toISOString();
      writeNotificationMap(map);
      if (String(key).startsWith('daily-budget:')) {
        const day = key.split(':')[1] || new Date().toISOString().slice(0, 10);
        try { localStorage.setItem(window.TB_CONST?.LS_KEYS?.notification_daily_sent || 'travelbudget_notification_daily_sent_v1', day); } catch(_) {}
      }
    } catch(_) {}
  }

  function clearAllNotifications(){
    try {
      Object.keys(NOTIF_STATE.buckets || {}).forEach((key) => {
        NOTIF_STATE.buckets[key] = { items: [] };
      });
      syncNotificationCenter();
    } catch(_) {}
  }

  function ensureNotificationCenterStyles(){
    if(document.getElementById('tb-notification-center-style')) return;
    const style = document.createElement('style');
    style.id = 'tb-notification-center-style';
    style.textContent = window.UI?.inboxView?.notificationCenterStyles?.() || '';
    document.head.appendChild(style);
  }

  function syncNotificationCenter(){
    try {
      const actor = window.sbUser?.id;
      let host = document.getElementById('tb-notification-center');
      if (!actor || document.body.classList.contains('tb-auth-visible')) {
        host?.remove();
        return;
      }
      ensureNotificationCenterStyles();
      const buckets = NOTIF_STATE.buckets || {};
      const rows = Object.values(buckets)
        .flatMap((bucket) => Array.isArray(bucket?.items) ? bucket.items : [])
        .filter((row) => (!["admin_announcement","trip_invites","trip_joined","trip_pilot"].includes(row?.source) || row.actor === actor) && !isNotificationRead(row));
      if(!host){
        host = document.createElement('div');
        host.id = 'tb-notification-center';
        host.innerHTML = window.UI?.inboxView?.renderNotificationCenterHost?.({
          label: tr('Notifications', 'Notifications'),
          count: 0,
          api: { escapeHTML: esc },
        }) || '';
        document.body.appendChild(host);
        host.addEventListener('click', (event) => {
          if (!event.target.closest('#tb-notification-button')) return;
          setPanelOpen(host, host.querySelector('#tb-notification-panel').hidden);
          if (!host.querySelector('#tb-notification-panel').hidden) void refreshAnnouncementNotifications();
        });
        host.addEventListener('keydown', (event) => {
          const button = host.querySelector('#tb-notification-button');
          if (event.key === 'Escape' && button.getAttribute('aria-expanded') === 'true') {
            event.stopPropagation();
            setPanelOpen(host, false);
            button.focus();
          }
        });
      }
      const total = rows.length;
      const label = tr('Notifications', 'Notifications', 'Notificaciones');
      const button = host.querySelector('#tb-notification-button');
      button.setAttribute('aria-label', total ? `${label} (${total})` : label);
      host.classList.toggle('tb-notification-quiet', !total);
      const dot = host.querySelector('.tb-notification-dot');
      dot.textContent = String(total);
      dot.hidden = total === 0;
      const panel = host.querySelector('#tb-notification-panel');
      panel.setAttribute('aria-label', label);
      if(panel){
        panel.innerHTML = window.UI?.inboxView?.renderNotificationCenterPanel?.({
          rows, android: window.Capacitor?.getPlatform?.() === "android",
          api: { escapeHTML: esc, translate: tr },
        }) || '';
        panel.querySelector('[data-notification-android]')?.addEventListener('click', () => {
          setPanelOpen(host, false);
          void openRecipientAnnouncementDialog(null, true);
        });
        panel.querySelectorAll('[data-notification-idx]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const row = rows[Number(btn.getAttribute('data-notification-idx') || 0)];
            markNotificationRead(row);
            if (row?.source === "admin_announcement" && row.actor === window.sbUser?.id) {
              void openRecipientAnnouncementDialog(row.id);
            } else if(row?.source === "trip_pilot" && row.actor === window.sbUser?.id && row.expenseId) {
              window.__tbTripNoticeFocus = {tripId:row.tripId,expenseId:row.expenseId,uid:row.actor};
              window.showView?.("trip");
            } else if(row?.view && typeof window.showView === 'function') window.showView(row.view);
            else if(row?.href) window.location.href = row.href;
            setPanelOpen(host, false);
            syncNotificationCenter();
          });
        });
      }
    } catch(e) {
      console.warn('[TB][notifications] sync failed', e);
    }
  }

  function setPanelOpen(host, open) {
    host.querySelector('#tb-notification-panel').hidden = !open;
    host.querySelector('#tb-notification-button').setAttribute('aria-expanded', String(open));
  }

  window.tbSetNotificationBucket = function tbSetNotificationBucket(name, items){
    try {
      const key = String(name || 'default');
      NOTIF_STATE.buckets[key] = { items: Array.isArray(items) ? items : [] };
      syncNotificationCenter();
    } catch(_) {}
  };
  const ANNOUNCEMENT_UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
  let announcementScope = "", announcementLastFetch = 0, announcementAttempt = 0;
  function announcementNotificationKey(id, actor) { return `announcement:${actor}:${id}`; }

  async function refreshAnnouncementNotifications() {
    const actor = window.sbUser?.id || "";
    const c = client();
    if (actor !== announcementScope) {
      announcementScope = actor;
      announcementLastFetch = 0;
      announcementAttempt++;
      window.tbSetNotificationBucket("announcements", []);
    }
    if (!actor || !c?.rpc || document.body.classList.contains("tb-auth-visible") || navigator.onLine === false) return;
    if (Date.now() - announcementLastFetch < 120_000) return;
    announcementLastFetch = Date.now();
    const request = ++announcementAttempt;
    try {
      const { data, error } = await c.rpc("list_my_announcements");
      if (error || request !== announcementAttempt || actor !== window.sbUser?.id
        || document.body.classList.contains("tb-auth-visible")) return;
      window.tbSetNotificationBucket("announcements", (Array.isArray(data) ? data : [])
        .filter(row => ANNOUNCEMENT_UUID.test(row?.id || "")).map(row => ({
          source:"admin_announcement", id:row.id, actor, title:row.title, body:row.body,
          notificationKey:announcementNotificationKey(row.id, actor),
        })));
    } catch (_) {}
  }
  function clearAnnouncementNotificationScope() {
    announcementScope = "";
    announcementLastFetch = 0;
    announcementAttempt++;
    window.tbSetNotificationBucket("announcements", []);
  }

  window.tbSyncNotificationCenter = syncNotificationCenter;
  window.tbMarkNotificationRead = markNotificationRead;
  window.tbClearAllNotifications = clearAllNotifications;

  const NOTIF_PREF_DEFAULTS = Object.freeze({
    inbox: true,
    trip: true,
    dailyBudget: false,
    morningBudget: false,
    eveningSummary: false,
    dailyBudgetTime: '20:00',
    serverPush: true,
    lowBudget: true,
    localDevice: false,
    emojis: true,
    motivationalTone: true,
    sportReminder: true,
    workReminder: true,
    healthMealReminders: false,
    timezone: '',
  });

  function notificationPrefKey(){
    return window.TB_CONST?.LS_KEYS?.notification_prefs || 'travelbudget_notification_prefs_v1';
  }

  function notificationSentKey(){
    return window.TB_CONST?.LS_KEYS?.notification_daily_sent || 'travelbudget_notification_daily_sent_v1';
  }

  function normalizeNotificationPrefs(raw){
    const src = raw && typeof raw === 'object' ? raw : {};
    const time = /^\d{2}:\d{2}$/.test(String(src.dailyBudgetTime || '')) ? String(src.dailyBudgetTime) : NOTIF_PREF_DEFAULTS.dailyBudgetTime;
    let timezone = String(src.timezone || '').trim();
    if (!timezone) {
      try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch(_) { timezone = ''; }
    }
    const daily = src.dailyBudget === true || src.morningBudget === true || src.eveningSummary === true;
    return {
      inbox: src.inbox !== false,
      trip: src.trip !== false,
      dailyBudget: daily,
      morningBudget: src.morningBudget === true || src.dailyBudget === true,
      eveningSummary: src.eveningSummary === true,
      dailyBudgetTime: time,
      serverPush: src.serverPush !== false,
      announcementAndroid: src.announcementAndroid === true,
      lowBudget: src.lowBudget !== false,
      localDevice: src.localDevice === true,
      emojis: src.emojis !== false,
      motivationalTone: src.motivationalTone !== false,
      sportReminder: src.sportReminder !== false,
      workReminder: src.workReminder !== false,
      healthMealReminders: src.healthMealReminders === true || src.nutritionReminders === true,
      timezone,
    };
  }

  function getNotificationPrefs(){
    try {
      const fromState = window.state?.user?.notificationPrefs;
      if (fromState && typeof fromState === 'object') return normalizeNotificationPrefs(fromState);
    } catch(_) {}
    try { return normalizeNotificationPrefs(JSON.parse(localStorage.getItem(notificationPrefKey()) || '{}')); }
    catch(_) { return normalizeNotificationPrefs({}); }
  }

  function rememberNotificationPrefs(prefs, { registerPush = true } = {}){
    const normalized = normalizeNotificationPrefs(prefs);
    try { localStorage.setItem(notificationPrefKey(), JSON.stringify(normalized)); } catch(_) {}
    try {
      if (!window.state) window.state = {};
      if (!state.user) state.user = {};
      state.user.notificationPrefs = normalized;
    } catch(_) {}
    syncPreferenceDrivenNotifications();
    try { if (normalized.localDevice) initLocalNotifications(); } catch(_) {}
    try { if (registerPush && (normalized.localDevice || normalized.announcementAndroid)) initMobilePushNotifications(); } catch(_) {}
    return normalized;
  }

  async function saveNotificationPrefs(prefs, expectedUid){
    const normalized = expectedUid ? normalizeNotificationPrefs(prefs) : rememberNotificationPrefs(prefs);
    const c = client();
    if (expectedUid && (!c?.auth?.getUser || !c?.from || navigator.onLine === false)) throw new Error("announcement_preferences_offline");
    if (c?.auth?.getUser && c?.from && navigator.onLine !== false) {
      const user = (await c.auth.getUser())?.data?.user;
      if (expectedUid && (user?.id !== expectedUid || window.sbUser?.id !== expectedUid)) throw new Error("announcement_session_changed");
      if (user?.id) {
        const { error } = await c
          .from(window.TB_CONST?.TABLES?.settings || 'settings')
          .upsert({ user_id: user.id, notification_prefs: normalized, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
        if (error) throw error;
      }
    }
    if (expectedUid) {
      if (window.sbUser?.id !== expectedUid) throw new Error("announcement_session_changed");
      rememberNotificationPrefs(normalized, { registerPush: false });
    }
    return normalized;
  }

  function isNativeApp(){
    try {
      return !!window.Capacitor || document.body?.classList?.contains('tb-capacitor-app') || String(location.protocol || '').startsWith('capacitor');
    } catch(_) { return false; }
  }

  function pushPlugin(){
    try { return window.Capacitor?.Plugins?.PushNotifications || null; }
    catch(_) { return null; }
  }
  const canPromptAndroid = state => ["prompt", "prompt-with-rationale"].includes(state);
  const knownAndroidPermission = state => state === "granted" || state === "denied" || canPromptAndroid(state);
  let androidSettingsIntentUid = null;
  async function androidPushAdapter() {
    const stock = pushPlugin();
    const native = window.Capacitor?.Plugins?.TravelBudgetDistribution;
    try {
      const status = await native?.pushPermission?.();
      if (knownAndroidPermission(status?.receive)) {
        return {
          nativePush: native,
          permissionAdapter: {
            checkPermissions: () => native.pushPermission(),
            requestPermissions: options => native.requestPushPermission(options || {}),
          },
        };
      }
    } catch (_) {}
    return {nativePush: native || null, permissionAdapter: stock};
  }
  async function resumeAndroidSettingsActivation(uid) {
    if (androidSettingsIntentUid !== uid || window.sbUser?.id !== uid) return false;
    const prefs = getNotificationPrefs();
    if (!prefs.serverPush) return false;
    const adapter = (await androidPushAdapter()).permissionAdapter;
    if ((await adapter?.checkPermissions?.())?.receive !== "granted" || window.sbUser?.id !== uid) return false;
    if (!prefs.announcementAndroid) await saveNotificationPrefs({...prefs,announcementAndroid:true},uid);
    if (window.sbUser?.id !== uid) return false;
    androidSettingsIntentUid = null;
    return initMobilePushNotifications(false);
  }
  function localNotificationPlugin(){
    try { return window.Capacitor?.Plugins?.LocalNotifications || null; }
    catch(_) { return null; }
  }

  async function currentAuthUser(){
    try {
      if (window.sbUser?.id) return window.sbUser;
      const c = client();
      if (!c?.auth?.getUser) return null;
      return (await c.auth.getUser())?.data?.user || null;
    } catch(_) { return null; }
  }

  async function savePushToken(token, uid){
    const c = client();
    const user = await currentAuthUser();
    const cleanToken = String(token || '').trim();
    if (!c?.from || !uid || user?.id !== uid || !cleanToken) return false;
    // No platform or locale inference: only the native installation check can opt this token in.
    let source = null;
    let nativeVersion = null;
    try {
      const distribution = await window.Capacitor?.Plugins?.TravelBudgetDistribution?.inspect?.();
      if (/^\d+\.\d+\.\d+$/.test(distribution?.versionName || "")) nativeVersion = distribution.versionName;
      if (["google_play", "other"].includes(distribution?.source)) source = distribution.source;
    } catch (_) {}
    if ((await currentAuthUser())?.id !== user.id) return false;
    const payload = {
      user_id: user.id,
      token: cleanToken,
      platform: 'android',
      ...(source ? { installation_source: source } : {}),
      device_label: navigator.userAgent ? String(navigator.userAgent).slice(0, 180) : 'Android',
      app_version: nativeVersion || window.TB_VERSION || window.__TB_BUILD || null,
      revoked_at: null,
      last_seen_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const { error } = await c
      .from(window.TB_CONST?.TABLES?.mobile_push_tokens || 'mobile_push_tokens')
      .upsert(payload, { onConflict: 'token' });
    if (error) throw error;
    return (await currentAuthUser())?.id === uid;
  }

  async function initMobilePushNotifications(force){
    const prefs = getNotificationPrefs();
    if (!force && prefs.localDevice !== true && !(prefs.announcementAndroid && prefs.serverPush)) return false;
    if (!isNativeApp()) return false;
    const PushNotifications = pushPlugin();
    // The distribution bridge can register the same installation even when the older bridge returns no permission.
    const uid = window.sbUser?.id;
    if (!uid || window.Capacitor?.getPlatform?.() !== "android" || navigator.onLine === false) return false;
    try {
      const {registerAndroidPush} = await import("/guided-setup/push-registration.js");
      const adapters = await androidPushAdapter();
      return await registerAndroidPush({push: PushNotifications, ...adapters, force, uid, save: savePushToken,
        onTap: data => {
          if (['admin_announcement','trip_pilot'].includes(data.source)) return;
          markNotificationRead({
            notificationKey: data.notificationKey || data.notification_key || (data.source && data.id ? `${data.source}:${data.id}` : ''),
            source: data.source, id: data.id, view: data.view,
          });
          syncNotificationCenter();
          if (data.view) window.showView?.(data.view);
        }});
    } catch (_) { return false; }
  }

  async function initLocalNotifications(){
    const LocalNotifications = localNotificationPlugin();
    if (!isNativeApp() || !LocalNotifications) return false;
    try {
      if (LocalNotifications.createChannel) {
        await LocalNotifications.createChannel({
          id: 'travelbudget',
          name: 'What’s Left',
          description: 'Notifications What’s Left',
          importance: 5,
          visibility: 1,
          sound: 'default',
        });
      }
      if (!window.__tbLocalNotificationListenersReady && LocalNotifications.addListener) {
        window.__tbLocalNotificationListenersReady = true;
        LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
          try {
            const data = event?.notification?.extra || {};
            if (data.view && typeof window.showView === 'function') window.showView(data.view);
          } catch(_) {}
        });
      }
      return true;
    } catch(e) {
      console.warn('[TB][local notifications] init failed', e?.message || e);
      return false;
    }
  }

  async function requestLocalNotificationPermission(){
    try {
      const LocalNotifications = localNotificationPlugin();
      if (isNativeApp() && LocalNotifications?.requestPermissions) {
        await initLocalNotifications();
        const current = LocalNotifications.checkPermissions ? await LocalNotifications.checkPermissions() : null;
        if (current?.display === 'granted') return 'granted';
        const permission = await LocalNotifications.requestPermissions();
        return permission?.display === 'granted' ? 'granted' : (permission?.display || 'denied');
      }
      if (typeof Notification === 'undefined') return 'unsupported';
      if (Notification.permission === 'granted') return 'granted';
      if (Notification.permission === 'denied') return 'denied';
      return await Notification.requestPermission();
    } catch(_) { return 'unsupported'; }
  }

  async function sendLocalNotification(title, body, data, options){
    const prefs = getNotificationPrefs();
    if (!prefs.localDevice) return false;
    try {
      const permission = await requestLocalNotificationPermission();
      if (permission !== 'granted') return false;
      const LocalNotifications = localNotificationPlugin();
      if (isNativeApp() && LocalNotifications?.schedule) {
        await LocalNotifications.schedule({
          notifications: [{
            id: Number(options?.id || Math.floor(Date.now() % 2147483647)),
            title: String(title || tr('Notification', 'Notification')),
            body: String(body || ''),
            schedule: options?.schedule || { at: new Date(Date.now() + 250) },
            sound: 'default',
            channelId: 'travelbudget',
            extra: Object.assign({}, data || {}),
          }],
        });
        return true;
      }
      const n = new Notification(String(title || tr('Notification', 'Notification')), {
        body: String(body || ''),
        tag: String(data?.tag || 'travelbudget'),
      });
      n.onclick = () => {
        try { window.focus(); } catch(_) {}
        if (data?.view && typeof window.showView === 'function') window.showView(data.view);
      };
      return true;
    } catch(_) { return false; }
  }

  function nextDailyBudgetNotificationDate(timeValue){
    const clean = /^\d{2}:\d{2}$/.test(String(timeValue || '')) ? String(timeValue) : NOTIF_PREF_DEFAULTS.dailyBudgetTime;
    return nextNotificationDateForTime(clean);
  }

  function nextNotificationDateForTime(timeValue){
    const clean = /^\d{2}:\d{2}$/.test(String(timeValue || '')) ? String(timeValue) : '20:00';
    const [hh, mm] = clean.split(':').map((v) => Number(v));
    const next = new Date();
    next.setHours(Number.isFinite(hh) ? hh : 20, Number.isFinite(mm) ? mm : 0, 0, 0);
    if (next.getTime() <= Date.now() + 30000) next.setDate(next.getDate() + 1);
    return next;
  }

  async function scheduleDailyBudgetLocalNotification(){
    const prefs = getNotificationPrefs();
    if (!(prefs.dailyBudget || prefs.morningBudget || prefs.eveningSummary) || !prefs.localDevice) return false;
    const LocalNotifications = localNotificationPlugin();
    if (!isNativeApp() || !LocalNotifications?.schedule) return false;
    const msg = await buildMorningBudgetPushPayload('morning');
    const at = nextDailyBudgetNotificationDate(prefs.dailyBudgetTime);
    try {
      if (LocalNotifications.cancel) await LocalNotifications.cancel({ notifications: [{ id: 1001 }] });
    } catch(_) {}
    return sendLocalNotification(
      msg.title,
      msg.body,
      Object.assign({ tag: 'travelbudget-daily-budget', view: 'dashboard' }, msg.data || {}),
      { id: 1001, schedule: { at, repeats: true, every: 'day', allowWhileIdle: true } }
    );
  }

  function healthMealSlots(){
    const slots = window.Core?.notificationRules?.HEALTH_MEAL_SLOTS;
    if (Array.isArray(slots) && slots.length) return slots;
    return [
      { slot: 'breakfast', mealType: 'breakfast', time: '08:00', expectedPct: 0.22, waterPct: 0.22, proteinPct: 0.20 },
      { slot: 'morning_snack', mealType: 'morning_snack', time: '10:00', expectedPct: 0.34, waterPct: 0.36, proteinPct: 0.30 },
      { slot: 'lunch', mealType: 'lunch', time: '12:30', expectedPct: 0.58, waterPct: 0.56, proteinPct: 0.58 },
      { slot: 'afternoon_snack', mealType: 'afternoon_snack', time: '16:00', expectedPct: 0.72, waterPct: 0.75, proteinPct: 0.72 },
      { slot: 'dinner', mealType: 'dinner', time: '19:30', expectedPct: 0.90, waterPct: 0.92, proteinPct: 0.92 },
    ];
  }

  function bodyMetricForHealth(key, fallback){
    try {
      const ls = window.TB_CONST?.LS_KEYS || {};
      const map = {
        weight: ls.sport_body_weight || 'travelbudget_sport_body_weight_v1',
        height: ls.sport_body_height || 'travelbudget_sport_body_height_v1',
        birthdate: ls.body_birthdate || 'travelbudget_body_birthdate_v1',
        age: ls.body_age || 'travelbudget_body_age_v1',
        sex: ls.body_sex || 'travelbudget_body_sex_v1',
        bmr: ls.body_bmr || 'travelbudget_body_bmr_v1',
      };
      const raw = (key === 'weight' || key === 'height')
        ? (window.tbReadScopedLocalStorage ? window.tbReadScopedLocalStorage(map[key], fallback) : localStorage.getItem(map[key]))
        : localStorage.getItem(map[key]);
      return raw === null || raw === '' ? fallback : raw;
    } catch(_) { return fallback; }
  }

  function ageFromBirthDateForHealth(value){
    if (window.Core?.bodyEnergyRules?.ageFromBirthDate) return window.Core.bodyEnergyRules.ageFromBirthDate(value);
    const m = String(value || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return 0;
    const now = new Date();
    let age = now.getFullYear() - Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const currentMonth = now.getMonth() + 1;
    if (currentMonth < month || (currentMonth === month && now.getDate() < day)) age -= 1;
    return age > 0 && age < 130 ? age : 0;
  }

  function baselineKcalForHealth(){
    const custom = Number(bodyMetricForHealth('bmr', 0));
    if (Number.isFinite(custom) && custom > 900) return custom;
    const weight = Number(bodyMetricForHealth('weight', 70));
    const height = Number(bodyMetricForHealth('height', 175));
    const age = ageFromBirthDateForHealth(bodyMetricForHealth('birthdate', '')) || Number(bodyMetricForHealth('age', 35));
    const sex = String(bodyMetricForHealth('sex', 'male')).toLowerCase();
    const offset = sex === 'female' || sex === 'f' ? -161 : 5;
    return Math.max(1200, Math.round(10 * (Number.isFinite(weight) ? weight : 70) + 6.25 * (Number.isFinite(height) ? height : 175) - 5 * (Number.isFinite(age) ? age : 35) + offset));
  }

  function nutritionNotificationSummary(){
    const today = todayISO();
    const sameDay = (v) => String(v || '').slice(0, 10) === today;
    const meals = (Array.isArray(window.state?.nutritionMeals) ? window.state.nutritionMeals : []).filter((meal) => sameDay(meal.meal_date || meal.mealDate));
    const mealIds = new Set(meals.map((meal) => String(meal.id || '')));
    const items = (Array.isArray(window.state?.nutritionMealItems) ? window.state.nutritionMealItems : []).filter((item) => mealIds.has(String(item.meal_id || item.mealId || '')));
    const itemMealIds = new Set(items.map((item) => String(item.meal_id || item.mealId || '')));
    const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const isWaterOnly = (meal) => !itemMealIds.has(String(meal.id || '')) && ['eau', 'water'].includes(norm(meal.label));
    const sum = (keyA, keyB) => items.reduce((acc, item) => acc + (Number(item?.[keyA] ?? item?.[keyB]) || 0), 0);
    const activity = todayActivitySummary();
    const needsKcal = Math.max(1200, baselineKcalForHealth() + (Number(activity.sportKcal) || 0) + (Number(activity.workKcal) || 0));
    const weight = Number(bodyMetricForHealth('weight', 70));
    return {
      today,
      consumedKcal: sum('kcal', 'kcal'),
      protein: sum('protein_g', 'proteinG'),
      proteinTarget: Math.max(70, (Number.isFinite(weight) ? weight : 70) * 1.35),
      drinkWaterMl: meals.reduce((acc, meal) => acc + (isWaterOnly(meal) ? (Number(meal?.water_ml ?? meal?.waterMl) || 0) : 0), 0),
      waterTargetMl: 2000,
      needsKcal,
    };
  }

  async function buildHealthMealPushPayload(slot){
    const prefs = getNotificationPrefs();
    const summary = nutritionNotificationSummary();
    const composed = window.Core?.notificationRules?.composeHealthMealNotification
      ? window.Core.notificationRules.composeHealthMealNotification({ slot: slot?.slot || slot?.mealType || slot, prefs, ...summary })
      : null;
    const title = composed ? tr(composed.titleFr, composed.titleEn) : tr('Point nutrition', 'Nutrition check');
    const body = composed ? tr(composed.bodyFr, composed.bodyEn) : tr('Ouvre Alimentation pour ajuster le prochain repas.', 'Open Nutrition to adjust the next meal.');
    const slotKey = String(slot?.slot || composed?.slot || 'meal');
    return {
      title,
      body,
      source: 'health_meal',
      view: 'nutrition',
      slot: slotKey,
      meal_type: String(slot?.mealType || composed?.mealType || slotKey),
      notification_key: `health-meal:${slotKey}:${summary.today}`,
      data: {
        kind: 'health_meal',
        slot: slotKey,
        today: summary.today,
        consumed_kcal: Math.round(summary.consumedKcal),
        needs_kcal: Math.round(summary.needsKcal),
        drink_water_ml: Math.round(summary.drinkWaterMl),
        protein_g: Math.round(summary.protein),
        tone: composed?.tone || 'steady',
      },
    };
  }

  async function scheduleHealthMealLocalNotifications(){
    const prefs = getNotificationPrefs();
    if (!prefs.healthMealReminders || !prefs.localDevice) return false;
    const LocalNotifications = localNotificationPlugin();
    if (!isNativeApp() || !LocalNotifications?.schedule) return false;
    const slots = healthMealSlots();
    try {
      if (LocalNotifications.cancel) {
        await LocalNotifications.cancel({ notifications: slots.map((_, idx) => ({ id: 1301 + idx })) });
      }
    } catch(_) {}
    let delivered = false;
    for (let idx = 0; idx < slots.length; idx += 1) {
      const slot = slots[idx];
      const msg = await buildHealthMealPushPayload(slot);
      const at = nextNotificationDateForTime(slot.time || '12:00');
      const ok = await sendLocalNotification(
        msg.title,
        msg.body,
        Object.assign({ tag: `travelbudget-health-${slot.slot || idx}`, view: 'nutrition' }, msg.data || {}),
        { id: 1301 + idx, schedule: { at, repeats: true, every: 'day', allowWhileIdle: true } }
      );
      delivered = delivered || ok;
    }
    return delivered;
  }

  function syncPreferenceDrivenNotifications(){
    const prefs = getNotificationPrefs();
    const rows = [];
    if (prefs.dailyBudget || prefs.morningBudget || prefs.eveningSummary) {
      const now = new Date();
      const day = now.toISOString().slice(0, 10);
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      let sent = '';
      try { sent = localStorage.getItem(notificationSentKey()) || ''; } catch(_) {}
      if (hhmm >= prefs.dailyBudgetTime && sent !== day) {
        rows.push({
          notificationKey: `daily-budget:${day}`,
          title: tr('Point budget quotidien', 'Daily budget check'),
          body: tr('Ouvre le dashboard pour verifier ton budget restant et ta cadence.', 'Open the dashboard to check remaining budget and pace.'),
          view: 'dashboard',
        });
      }
    }
    window.tbSetNotificationBucket('daily-budget', rows);
    if (prefs.healthMealReminders) {
      const now = new Date();
      const day = todayISO();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const healthRows = healthMealSlots()
        .filter((slot) => hhmm >= String(slot.time || '23:59'))
        .slice(-1)
        .map((slot) => {
          const summary = nutritionNotificationSummary();
          const composed = window.Core?.notificationRules?.composeHealthMealNotification
            ? window.Core.notificationRules.composeHealthMealNotification({ slot: slot?.slot || slot?.mealType || slot, prefs, ...summary })
            : null;
          return {
            notificationKey: `health-meal:${slot.slot}:${day}`,
            title: composed ? tr(composed.titleFr, composed.titleEn) : tr('Point alimentation', 'Nutrition check'),
            body: composed ? tr(composed.bodyFr, composed.bodyEn) : tr('Un rappel simple pour ajuster eau, energie et proteines selon l’heure.', 'A simple reminder to adjust water, energy and protein for this time.'),
            view: 'nutrition',
          };
        });
      window.tbSetNotificationBucket('health-meal', healthRows);
    } else {
      window.tbSetNotificationBucket('health-meal', []);
    }
    try { if ((prefs.dailyBudget || prefs.morningBudget || prefs.eveningSummary) && prefs.localDevice) scheduleDailyBudgetLocalNotification(); } catch(_) {}
    try { if (prefs.healthMealReminders && prefs.localDevice) scheduleHealthMealLocalNotifications(); } catch(_) {}
  }

  async function triggerDailyBudgetNotificationTest(){
    const msg = await buildMorningBudgetPushPayload('test');
    window.tbSetNotificationBucket('daily-budget-test', [{ notificationKey: msg.notification_key, title: msg.title, body: msg.body, view: 'dashboard' }]);
    const delivered = await sendLocalNotification(msg.title, msg.body, Object.assign({ tag: 'travelbudget-daily-test', view: 'dashboard' }, msg.data || {}));
    msg.localDelivered = delivered;
    return msg;
  }

  function money(value, currency){
    try { if (typeof window.fmtMoney === 'function') return window.fmtMoney(Number(value) || 0, currency || ''); } catch(_) {}
    const n = Number(value) || 0;
    return `${Math.round(n * 100) / 100} ${currency || ''}`.trim();
  }

  function todayISO(){
    try { if (typeof window.toLocalISODate === 'function') return window.toLocalISODate(new Date()); } catch(_) {}
    return new Date().toISOString().slice(0, 10);
  }

  function signedPctText(value){
    const n = Number(value) || 0;
    const sign = n > 0 ? '+' : '';
    return `${sign}${Math.round(n)}%`;
  }

  async function budgetAnalysisNotificationSummary(){
    try {
      if (typeof window.tbGetBudgetAnalysisNotificationSummary !== 'function' && typeof window.tbLoadLegacyDomain === 'function') {
        await window.tbLoadLegacyDomain('analysis');
      }
      if (typeof window.tbGetBudgetAnalysisNotificationSummary === 'function') {
        const out = await window.tbGetBudgetAnalysisNotificationSummary();
        if (out && String(out.base || '').trim()) return out;
      }
    } catch(_) {}
    return window.__tbLastBudgetAnalysisNotificationSummary || null;
  }

  function todayActivitySummary(){
    const today = todayISO();
    const sameDay = (v) => String(v || '').slice(0, 10) === today;
    const sportRows = Array.isArray(window.state?.sportSessions) ? window.state.sportSessions : [];
    const workRows = Array.isArray(window.state?.workDays) ? window.state.workDays : [];
    const sport = sportRows.filter((x) => sameDay(x.started_at || x.startedAt));
    const work = workRows.filter((x) => sameDay(x.work_date || x.workDate));
    const sum = (rows, keys) => rows.reduce((acc, row) => acc + keys.reduce((v, k) => Number.isFinite(Number(row?.[k])) ? Number(row[k]) : v, 0), 0);
    return {
      sportCount: sport.length,
      sportKcal: sum(sport, ['estimated_kcal', 'estimatedKcal']),
      workCount: work.length,
      workKcal: sum(work, ['estimated_kcal', 'estimatedKcal']),
      workMinutes: sum(work, ['duration_minutes', 'durationMinutes']),
    };
  }

  async function buildMorningBudgetPushPayload(slot){
    const today = todayISO();
    const info = (typeof window.getDailyBudgetInfoForDate === 'function')
      ? window.getDailyBudgetInfoForDate(today)
      : { remaining: 0, daily: window.state?.period?.dailyBudgetBase || 0, baseCurrency: window.state?.period?.baseCurrency || 'EUR' };
    const analysis = await budgetAnalysisNotificationSummary();
    const currency = String(info?.baseCurrency || window.state?.period?.baseCurrency || analysis?.base || 'EUR').toUpperCase();
    const analysisCurrency = String(analysis?.base || '').toUpperCase();
    const remainingToday = Number(info?.remaining ?? analysis?.remainingToday ?? 0);
    const delta = analysisCurrency === currency ? Number(analysis?.deltaBudgetAmount || 0) : 0;
    const pct = Number(analysis?.deltaBudgetPct || 0);
    const pctText = signedPctText(pct);
    const prefs = getNotificationPrefs();
    const daily = Number(info?.daily || 0);
    const spentToday = Math.max(0, daily - remainingToday);
    const variant = window.Core?.notificationRules?.selectBudgetNotificationVariant
      ? window.Core.notificationRules.selectBudgetNotificationVariant({ remainingToday, delta, pct, currency, emojis: prefs.emojis !== false })
      : null;
    const activity = todayActivitySummary();
    const isEvening = String(slot || '').toLowerCase() === 'evening';
    const formatters = { money, pctText };
    const composed = window.Core?.notificationRules?.composeDailyBudgetNotification
      ? window.Core.notificationRules.composeDailyBudgetNotification({ slot: isEvening ? 'evening' : 'morning', remainingToday, daily, spentToday, delta, pct, currency, activity, prefs, ...formatters })
      : null;
    const title = composed
      ? tr(composed.titleFr, composed.titleEn)
      : (isEvening ? tr('Bilan du soir', 'Evening summary') : (variant ? tr(variant.titleFr, variant.titleEn) : tr('Budget du matin', 'Morning budget')));
    const budgetText = composed
      ? tr(composed.bodyFr, composed.bodyEn)
      : (variant
        ? tr(variant.bodyFr(formatters), variant.bodyEn(formatters))
      : tr(
        `Reste aujourd'hui ${money(remainingToday, currency)}. Ecart tendance vs budget app : ${pctText}, ${money(delta, currency)}.`,
        `Today left ${money(remainingToday, currency)}. Trend gap vs app budget: ${pctText}, ${money(delta, currency)}.`
      ));
    const body = isEvening
      ? (composed ? budgetText : tr(
        `${budgetText} Sport ${Math.round(activity.sportKcal)} kcal, travail ${Math.round(activity.workKcal)} kcal.`,
        `${budgetText} Sport ${Math.round(activity.sportKcal)} kcal, work ${Math.round(activity.workKcal)} kcal.`
      ))
      : budgetText;
    return {
      title,
      body,
      source: 'daily_budget',
      view: 'dashboard',
      slot: isEvening ? 'evening' : 'morning',
      notification_key: `daily-budget:${isEvening ? 'evening' : 'morning'}:${today}`,
      data: {
        kind: 'daily_budget',
        slot: isEvening ? 'evening' : 'morning',
        today,
        remaining_today: remainingToday,
        currency,
        spent_to_date: Number(analysis?.spentToToday || 0),
        target_to_date: Number(analysis?.targetToToday || 0),
        delta,
        pct,
        tone: composed?.tone || variant?.tone || 'steady',
        sport_kcal: Math.round(activity.sportKcal),
        work_kcal: Math.round(activity.workKcal),
      },
    };
  }

  async function sendMobilePushNotification(payload){
    const c = client();
    if (!c?.auth?.getSession) throw new Error('Supabase session indisponible.');
    const { data: sess } = await c.auth.getSession();
    const token = sess?.session?.access_token;
    if (!token) throw new Error('Session requise pour envoyer une notification mobile.');
    const url = c.supabaseUrl;
    const key = c.supabaseKey;
    if (!url || !key) throw new Error('Client Supabase incomplet.');
    const res = await fetch(`${url}/functions/v1/send-mobile-notification`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: key,
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload || {}),
    });
    const text = await res.text();
    let json;
    try { json = text ? JSON.parse(text) : {}; } catch(_) { json = { raw: text }; }
    if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
    return json;
  }

  async function openRecipientAnnouncementDialog(announcementId, settingsOnly = false) {
    const id = typeof announcementId === "string" && ANNOUNCEMENT_UUID.test(announcementId) ? announcementId : null;
    const actor = window.sbUser?.id;
    const c = client();
    if (!actor || (!settingsOnly && !c?.rpc) || document.body.classList.contains("tb-auth-visible")) return;
    const existing = document.getElementById("tb-recipient-announcements");
    if (existing) {
      if (!id || existing.dataset.announcementId === id) return;
      existing.close();
      existing.remove();
    }
    const language = inboxLang().slice(0, 2);
    const t = (fr, en, es) => ({ fr, en, es }[language] || fr);
    const dialog = document.createElement("dialog");
    dialog.id = "tb-recipient-announcements";
    if (id) dialog.dataset.announcementId = id;
    dialog.className = "tb-support-draft";
    dialog.setAttribute("aria-labelledby", "tb-recipient-announcements-title");
    dialog.innerHTML = `
      <h3 id="tb-recipient-announcements-title">${esc(settingsOnly ? t("Notifications Android", "Android notifications", "Notificaciones de Android") : t("Annonces What’s Left", "What’s Left announcements", "Avisos de What’s Left"))}</h3>
      <div data-recipient-announcement-list role="status"></div>
      <div data-recipient-announcement-android hidden>
        <p data-android-push-os role="status"></p>
        <p data-android-push-result role="status"></p>
        <button class="btn" type="button" data-android-push-activate>${esc(t("Activer les notifications", "Enable notifications", "Activar notificaciones"))}</button>
      </div>
      <div class="tb-support-actions"><button type="button" class="btn" data-recipient-announcement-close>${esc(t("Fermer", "Close", "Cerrar"))}</button></div>`;
    const list = dialog.querySelector("[data-recipient-announcement-list]");
    const close = () => { if (dialog.open) dialog.close(); };
    const active = () => dialog.open && window.sbUser?.id === actor && !document.body.classList.contains("tb-auth-visible");
    dialog.querySelector("[data-recipient-announcement-close]").addEventListener("click", close);
    let auth;
    try {
      auth = c.auth?.onAuthStateChange?.((_event, session) => { if (session?.user?.id !== actor) close(); });
    } catch (_) {}
    dialog.addEventListener("close", () => {
      list.replaceChildren();
      dialog.remove();
      window.removeEventListener("tb:nav-suspend", close);
      auth?.data?.subscription?.unsubscribe?.();
    }, { once: true });
    window.addEventListener("tb:nav-suspend", close);
    document.body.append(dialog);
    dialog.showModal();
    if (settingsOnly) list.hidden = true;
    else list.textContent = t("Chargement…", "Loading…", "Cargando…");

    const settings = dialog.querySelector("[data-recipient-announcement-android]");
    if (window.Capacitor?.getPlatform?.() === "android") {
      const status = settings.querySelector("[data-android-push-result]");
      const osStatus = settings.querySelector("[data-android-push-os]");
      const activate = settings.querySelector("[data-android-push-activate]");
      let busy = false;
      let settingsFallback = false;
      const defaultActivate = activate.textContent;
      settings.hidden = false;

      const settingsLabel = t("Ouvrir les réglages Android", "Open Android settings", "Abrir ajustes de Android");
      const manualSettings = () => t("Réglages Android → Applications → What's Left → Notifications.",
        "Android Settings → Apps → What's Left → Notifications.",
        "Ajustes de Android → Aplicaciones → What's Left → Notificaciones.");
      function offerSettings() {
        settingsFallback = true;
        activate.textContent = settingsLabel;
        status.textContent = manualSettings();
      }
      async function openSettings() {
        const bridge = window.Capacitor?.Plugins?.TravelBudgetDistribution;
        status.textContent = manualSettings();
        if (!bridge?.openNotificationSettings) return;
        androidSettingsIntentUid = actor;
        try {
          await bridge.openNotificationSettings();
        } catch (_) {
          if (androidSettingsIntentUid === actor) androidSettingsIntentUid = null;
        }
      }
      async function refresh({enable = false} = {}) {
        if (busy || !active()) return;
        busy = activate.disabled = true;
        if (enable) status.textContent = t("Vérification.","Checking.","Comprobando.");
        try {
          let prefs = getNotificationPrefs();
          if (enable && prefs.serverPush && settingsFallback) {
            await openSettings();
            return;
          }
          let permissionSnapshot, adapter, permission;
          try {
            adapter = (await androidPushAdapter()).permissionAdapter;
            if (!active()) return;
            permissionSnapshot = await adapter?.checkPermissions?.();
            permission = permissionSnapshot?.receive;
          } catch (_) {
            if (!active()) return;
            osStatus.textContent = t("Android : état indisponible", "Android: status unavailable", "Android: estado no disponible");
            if (prefs.serverPush) offerSettings();
            else activate.hidden = true;
            return;
          }
          if (!active()) return;
          if (permission === "granted") settingsFallback = false;
          if (enable && prefs.serverPush
            && (canPromptAndroid(permission) || permissionSnapshot?.canAttemptUnresolvedRequest === true)) {
            try {
              permission = (await adapter.requestPermissions())?.receive;
              if (!active()) return;
            } catch (_) {
              if (active()) offerSettings();
              return;
            }
            settingsFallback = permission !== "granted";
          } else if (prefs.serverPush && (permission === "denied" || !knownAndroidPermission(permission))
            && permissionSnapshot?.canAttemptUnresolvedRequest !== true) {
            settingsFallback = true;
            if (enable) {
              offerSettings();
              return;
            }
          }
          if (!active()) return;
          const granted = permission === "granted";
          const explicitActivation = enable || androidSettingsIntentUid === actor;
          if (granted && explicitActivation && prefs.serverPush && !prefs.announcementAndroid) {
            prefs = await saveNotificationPrefs({...prefs, announcementAndroid:true},actor);
          }
          if (!active()) return;
          if (granted && explicitActivation && prefs.serverPush) androidSettingsIntentUid = null;
          const confirmed = granted && prefs.announcementAndroid && prefs.serverPush
            ? await initMobilePushNotifications(false) : false;
          if (!active()) return;
          osStatus.textContent = granted ? t("Android : autorisées","Android: allowed","Android: permitidas")
            : permission === "denied" ? t("Android : bloquées","Android: blocked","Android: bloqueadas")
            : canPromptAndroid(permission) ? t("Android : autorisation non accordée","Android: permission not granted","Android: permiso no concedido")
            : t("Android : état indisponible","Android: status unavailable","Android: estado no disponible");
          status.textContent = !prefs.serverPush ? t("Les notifications sont désactivées dans les préférences de What’s Left.",
              "Notifications are disabled in What’s Left settings.", "Las notificaciones están desactivadas en los ajustes de What’s Left.")
            : confirmed ? t("Cet appareil est enregistré.","This device is registered.","Este dispositivo está registrado.")
            : granted && prefs.announcementAndroid ? t("Enregistrement non confirmé. Réessaie avec une connexion Internet.",
                "Registration not confirmed. Try again with an Internet connection.","Registro no confirmado. Inténtalo de nuevo con conexión a Internet.")
            : enable && !granted ? t("L’autorisation n’a pas été accordée.","Permission wasn't granted.","No se concedió el permiso.")
            : settingsFallback ? manualSettings() : "";
          activate.textContent = settingsFallback ? settingsLabel : defaultActivate;
          activate.hidden = confirmed || !prefs.serverPush;
        } catch (_) {
          if (!active()) return;
          status.textContent = t("Enregistrement non confirmé.","Registration not confirmed.","Registro no confirmado.");
        } finally {
          busy = activate.disabled = false;
        }
      }
      activate.addEventListener("click", () => { void refresh({enable:true}); });
      const foreground = () => { if (!document.hidden) void refresh(); };
      document.addEventListener("visibilitychange",foreground);
      dialog.addEventListener("close",() => document.removeEventListener("visibilitychange",foreground),{once:true});
      dialog.addEventListener("tb:push-foreground",foreground);
      void refresh();

    }

    if (settingsOnly) return;
    try {
      const { data, error } = id
        ? await c.rpc("get_my_announcement", { p_id: id })
        : await c.rpc("list_my_announcements");
      if (!active()) return close();
      if (error) throw error;
      list.textContent = "";
      if (!Array.isArray(data) || !data.length) {
        list.textContent = id
          ? t("Cette annonce n’est plus disponible pour ton compte.", "This announcement is no longer available for your account.", "Este aviso ya no está disponible para tu cuenta.")
          : t("Aucune annonce pour ton compte.", "No announcements for your account.", "No hay avisos para tu cuenta.");
        return;
      }
      if (id && data.some(row => row.id === id)) {
        markNotificationRead({notificationKey:announcementNotificationKey(id, actor)});
        syncNotificationCenter();
      }
      for (const row of (id ? data.filter(row => row.id === id) : data).slice(0,40)) {
        const card = document.createElement("article");
        card.className = "card";
        const heading = document.createElement("h4");
        heading.textContent = [row.emoji, row.title].filter(Boolean).join(" ");
        const body = document.createElement("p");
        body.textContent = row.body || "";
        card.append(heading, body);
        if (row.link_url) {
          try {
            const url = new URL(row.link_url);
            if (url.protocol === "https:" && !url.username && !url.password) {
              const link = document.createElement("a");
              link.href = url.href;
              link.target = "_blank";
              link.rel = "noopener noreferrer";
              link.className = "btn";
              link.textContent = row.link_label || t("Cliquer ici", "Open link", "Abrir enlace");
              card.append(link);
            }
          } catch (_) {}
        }
        list.append(card);
      }
    } catch (_) {
      if (active()) list.textContent = t("Annonces indisponibles. Réessaie en ligne.", "Announcements are unavailable. Try again online.", "Avisos no disponibles. Vuelve a intentarlo con conexión.");
    }
  }

  window.tbOpenRecipientAnnouncementDialog = openRecipientAnnouncementDialog;
  window.tbGetNotificationPrefs = getNotificationPrefs;
  window.tbNormalizeNotificationPrefs = normalizeNotificationPrefs;
  window.tbRememberNotificationPrefs = rememberNotificationPrefs;
  window.tbSaveNotificationPrefs = saveNotificationPrefs;
  window.tbRequestLocalNotificationPermission = requestLocalNotificationPermission;
  window.tbInitLocalNotifications = initLocalNotifications;
  window.tbTriggerDailyBudgetNotificationTest = triggerDailyBudgetNotificationTest;
  window.tbBuildMorningBudgetPushPayload = buildMorningBudgetPushPayload;
  window.tbScheduleDailyBudgetLocalNotification = scheduleDailyBudgetLocalNotification;
  window.tbScheduleHealthMealLocalNotifications = scheduleHealthMealLocalNotifications;
  window.tbSendLocalNotification = sendLocalNotification;
  window.tbBuildHealthMealPushPayload = buildHealthMealPushPayload;
  window.tbSendMobilePushNotification = sendMobilePushNotification;
  window.tbSyncPreferenceDrivenNotifications = syncPreferenceDrivenNotifications;
  window.tbInitMobilePushNotifications = initMobilePushNotifications;
  window.tbGetAndroidPushPermissionAdapter = async () => (await androidPushAdapter()).permissionAdapter;
  if (window.Capacitor?.getPlatform?.() === "android") {
    const foreground = () => {
      if (document.hidden || !window.sbUser?.id) return;
      const dialog = document.querySelector("#tb-recipient-announcements[open]");
      if (dialog) dialog.dispatchEvent(new Event("tb:push-foreground"));
      else {
        const prefs = getNotificationPrefs();
        if (androidSettingsIntentUid === window.sbUser.id) void resumeAndroidSettingsActivation(window.sbUser.id).catch(() => {});
        else if (prefs.serverPush && prefs.announcementAndroid) void initMobilePushNotifications(false);
      }
    };
    document.addEventListener("visibilitychange",foreground);
    try { Promise.resolve(window.Capacitor.Plugins?.App?.addListener?.("appStateChange",({isActive}) => {
      if (isActive) foreground();
    })).catch(() => {}); } catch (_) {}
  }


  function fmtDateTime(v){
    if(!v) return '—';
    try { return new Date(v).toLocaleString(inboxLang().startsWith('en') ? 'en-AU' : 'fr-FR', { dateStyle:'short', timeStyle:'short' }); }
    catch(_) { return String(v).slice(0, 16); }
  }

  function statusLabel(s){
    const v = String(s || 'pending');
    if(v === 'pending') return tr('À traiter', 'Pending');
    if(v === 'snoozed') return tr('Reporté', 'Snoozed');
    if(v === 'processed') return tr('Traité', 'Processed');
    if(v === 'deleted') return tr('Supprimé', 'Deleted');
    if(v === 'error') return tr('Refusé / erreur', 'Declined / error');
    return v;
  }

  function isImage(item){ return /^image\//i.test(String(item?.media_content_type || '')); }
  function isPdf(item){ return /pdf/i.test(String(item?.media_content_type || '')) || /\.pdf$/i.test(String(item?.storage_path || item?.raw_text || '')); }

  function normalizeText(v){
    return String(v || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function parseQuickText(raw){
    try {
      if(window.Core?.inboxRules?.parseInboxText) return window.Core.inboxRules.parseInboxText(raw);
    } catch(_) {}
    const text = String(raw || '').trim();
    if(!text) return null;
    const m = text.match(/(?:^|\s)(AUD|EUR|USD|JPY|THB|LAK|VND|GBP|CHF|CAD|NZD|SGD)?\s*([0-9]+(?:[,.][0-9]{1,2})?)\s*(€|eur|aud|usd|jpy|thb|lak|vnd|gbp|chf|cad|nzd|sgd)?\b/i);
    if(!m) return null;
    const amount = Number(String(m[2] || '').replace(',', '.'));
    if(!Number.isFinite(amount) || amount <= 0) return null;
    const symbol = String(m[3] || '').toUpperCase();
    const prefix = String(m[1] || '').toUpperCase();
    const currency = symbol === '€' ? 'EUR' : (prefix || symbol || '');
    const label = text.replace(m[0], ' ').replace(/\s+/g, ' ').trim();
    return { amount, currency, label };
  }


  function tableName(name, fallback){
    return (window.TB_CONST && window.TB_CONST.TABLES && window.TB_CONST.TABLES[name]) || fallback || name;
  }

  async function currentUserId(){
    try { if(window.sbUser && window.sbUser.id) return window.sbUser.id; } catch(_) {}
    try { if(typeof sbUser !== 'undefined' && sbUser && sbUser.id) return sbUser.id; } catch(_) {}
    if ((typeof window.tbIsOfflineMode === "function" && window.tbIsOfflineMode()) || (navigator && navigator.onLine === false)) return '';
    const c = client();
    try {
      if(c && c.auth && typeof c.auth.getUser === 'function'){
        const res = await c.auth.getUser();
        return res?.data?.user?.id || '';
      }
    } catch(_) {}
    return '';
  }

  function activeTravelId(){
    try { return window.state?.activeTravelId || window.state?.travel?.id || window.state?.currentTravelId || ''; } catch(_) { return ''; }
  }

  function cleanFilename(name){
    return String(name || 'document')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g,'')
      .replace(/[^a-zA-Z0-9._-]+/g,'-')
      .replace(/-+/g,'-')
      .replace(/^-|-$/g,'')
      .slice(0,120) || 'document';
  }

  function nameFromInbox(item){
    const text = String(item?.raw_text || '').trim();
    if(text) return text.slice(0,90);
    const path = String(item?.storage_path || item?.media_url || 'document');
    return path.split('/').pop() || tr('Document reçu', 'Received document');
  }

  function mimeExtension(mime, fallbackPath){
    const m = String(mime || '').toLowerCase();
    if(m.includes('pdf')) return '.pdf';
    if(m.includes('png')) return '.png';
    if(m.includes('webp')) return '.webp';
    if(m.includes('jpeg') || m.includes('jpg')) return '.jpg';
    const ext = String(fallbackPath || '').match(/\.([a-z0-9]{1,8})(?:\?|$)/i);
    return ext ? `.${ext[1].toLowerCase()}` : '';
  }

  function walletOptionsHtml(selectedCurrency){
    const wallets = (Array.isArray(window.state?.wallets) ? window.state.wallets : []).filter(w => w?.archived !== true);
    return wallets.map(w => {
      const id = w.id || w.wallet_id;
      const cur = String(w.currency || '').toUpperCase();
      const selected = selectedCurrency && cur === String(selectedCurrency).toUpperCase() ? 'selected' : '';
      return `<option value="${esc(id)}" ${selected}>${esc(w.name || 'Wallet')} · ${esc(cur)}</option>`;
    }).join('');
  }

  function findWallet(id){
    const sid = String(id || '');
    return (Array.isArray(window.state?.wallets) ? window.state.wallets : [])
      .find(w => String(w.id || w.wallet_id || '') === sid) || null;
  }

  function defaultCategory(){
    return (window.TB_CONST?.CATS?.other || 'Autre');
  }

  function categoriesList(){
    try { if (typeof window.getCategories === 'function') return window.getCategories() || []; } catch(_) {}
    try { return Array.isArray(window.state?.categories) ? window.state.categories : []; } catch(_) { return []; }
  }

  function categoryOptionsHtml(selected){
    const cats = categoriesList();
    const selectedKey = String(selected || '').trim().toLowerCase();
    const out = [];
    const seen = new Set();
    for (const c of cats) {
      const name = String(c || '').trim();
      if (!name) continue;
      const k = name.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(`<option value="${esc(name)}" ${k === selectedKey ? 'selected' : ''}>${esc(name)}</option>`);
    }
    if (selected && !seen.has(selectedKey)) out.unshift(`<option value="${esc(selected)}" selected>${esc(selected)}</option>`);
    return out.join('');
  }

  function subcategoryOptionsHtml(categoryName, selected){
    let rows = [];
    try { if (typeof window.getCategorySubcategories === 'function') rows = window.getCategorySubcategories(categoryName) || []; } catch(_) {}
    const selectedKey = String(selected || '').trim().toLowerCase();
    const out = [`<option value="">${esc(tr('Aucune', 'None'))}</option>`];
    const seen = new Set();
    for (const row of rows) {
      const name = String(row?.name || row || '').trim();
      if (!name) continue;
      const k = name.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(`<option value="${esc(name)}" ${k === selectedKey ? 'selected' : ''}>${esc(name)}</option>`);
    }
    if (selected && !seen.has(selectedKey)) out.push(`<option value="${esc(selected)}" selected>${esc(selected)}</option>`);
    return out.join('');
  }

  function transactionDateValue(tx){
    return String(tx?.dateStart || tx?.date_start || tx?.cashDate || tx?.date || tx?.created_at || '').slice(0,10);
  }

  function inferDraft(item){
    try {
      if(window.Core?.inboxRules?.inferInboxDraft){
        return window.Core.inboxRules.inferInboxDraft(item, {
          categories: categoriesList(),
          defaultCategory: defaultCategory()
        });
      }
    } catch(_) {}
    const parsed = parseQuickText(item?.raw_text) || {};
    return {
      amount: parsed.amount || '',
      currency: parsed.currency || '',
      label: parsed.label || String(item?.raw_text || '').trim() || nameFromInbox(item),
      category: defaultCategory(),
      type: 'expense'
    };
  }

  function tripApprovalMeta(item){
    const raw = item?.media;
    if(raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
    return {};
  }

  function isTripPayerApproval(item){
    return String(item?.source || '') === 'trip_payer_approval'
      || String(tripApprovalMeta(item)?.kind || '') === 'trip_payer_approval';
  }

  function tripApprovalCreatesCash(item){
    const meta = tripApprovalMeta(item);
    const memberId = String(meta.member_id || '').trim();
    const payerId = String(meta.payer_member_id || '').trim();
    return !!payerId && (!memberId || memberId === payerId);
  }

  function tripApprovalActionLabel(item){
    return tripApprovalCreatesCash(item)
      ? tr('Ajouter la dépense', 'Add expense')
      : tr('Ajouter au Budget', 'Add to Budget');
  }

  function openTripPayerApprovalModal(item){
    const meta = tripApprovalMeta(item);
    const createsCash = tripApprovalCreatesCash(item);
    const amount = Number(meta.amount || 0);
    const currency = String(meta.currency || '').toUpperCase();
    const wallets = (Array.isArray(window.state?.wallets) ? window.state.wallets : [])
      .filter(w => w?.archived !== true && String(w.currency || '').toUpperCase() === currency);
    if(!wallets.length) return alert(tr('Aucun wallet disponible dans cette devise.', 'No wallet available in this currency.'));

    closeInboxModal();
    const wrap = document.createElement('div');
    wrap.className = 'tb-inbox-modal-backdrop';
    wrap.onclick = (e) => { if(e.target === wrap) closeInboxModal(); };
    wrap.innerHTML = window.UI?.inboxView?.renderTripApprovalModal?.({
      meta,
      createsCash,
      amount,
      currency,
      wallets,
      actionLabel: tripApprovalActionLabel(item),
      api: inboxViewApi(),
    }) || '';
    document.body.appendChild(wrap);
    wrap.querySelectorAll('[data-inbox-modal-close]').forEach(b => b.onclick = closeInboxModal);
    const save = wrap.querySelector('#tb-trip-approval-save');
    save.onclick = async () => {
      save.disabled = true;
      try {
        const walletId = wrap.querySelector('#tb-trip-approval-wallet')?.value || '';
        const rpcName = window.TB_CONST?.RPCS?.trip_accept_payer_approval || 'trip_accept_payer_approval';
        const c = client();
        if(!c) throw new Error(tr('Client Supabase indisponible.', 'Supabase client unavailable.'));
        const { error } = await c.rpc(rpcName, { p_inbox_id: item.id, p_wallet_id: walletId });
        if(error) throw error;
        closeInboxModal();
        await loadInbox();
        try { if(typeof window.tbAfterMutationRefresh === 'function') await window.tbAfterMutationRefresh('trip:payer-approval'); else if(typeof window.refreshFromServer === 'function') await window.refreshFromServer(); } catch(_) {}
        alert(createsCash ? tr('Dépense Trip ajoutée.', 'Trip expense added.') : tr('Part Budget Trip ajoutée.', 'Trip budget share added.'));
      } catch(e) {
        save.disabled = false;
        alert(e?.message || String(e));
      }
    };
  }

  async function ensureInvoiceFolder(userId){
    const c = client();
    if(!c || !userId) return null;
    const names = ['Factures', 'Facture'];
    const { data: existing, error: selectError } = await c
      .from(tableName('document_folders','document_folders'))
      .select('id,name')
      .eq('user_id', userId)
      .in('name', names)
      .limit(1);
    if(selectError) {
      console.warn('[TB][inbox] invoice folder lookup failed', selectError);
      return null;
    }
    if(existing?.[0]?.id) return existing[0].id;
    const { data: created, error: insertError } = await c
      .from(tableName('document_folders','document_folders'))
      .insert({ user_id: userId, name: 'Factures', parent_id: null })
      .select('id')
      .single();
    if(insertError) {
      console.warn('[TB][inbox] invoice folder creation failed', insertError);
      return null;
    }
    return created?.id || null;
  }

  async function createDocumentFromInbox(item, opts = {}){
    const c = client();
    if(!c) throw new Error(tr('Client Supabase indisponible.', 'Supabase client unavailable.'));
    const uid = await currentUserId();
    if(!uid) throw new Error(tr('Utilisateur non connecté.', 'User not connected.'));
    if(!item?.storage_path) throw new Error(tr('Aucun fichier Storage associé à cet élément.', 'No Storage file linked to this item.'));

    const asInvoice = !!opts.asInvoice;
    const docId = (crypto && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const baseName = nameFromInbox(item).replace(/\.[a-z0-9]{1,8}$/i, '') || tr('Document reçu', 'Received document');
    const ext = mimeExtension(item.media_content_type, item.storage_path);
    const original = cleanFilename(baseName + ext);
    const invoiceFolderId = asInvoice ? await ensureInvoiceFolder(uid) : null;
    const existing = await c.from(tableName('documents','documents'))
      .select('id,tags,folder_id')
      .eq('user_id', uid)
      .eq('storage_bucket', BUCKET)
      .eq('storage_path', item.storage_path)
      .maybeSingle();
    if(existing.error) throw existing.error;
    if(existing.data?.id){
      if(asInvoice && invoiceFolderId){
        const tags = Array.isArray(existing.data.tags) ? existing.data.tags.map(String) : [];
        const nextTags = window.Core?.documentRules?.normalizeTagsForFolder
          ? window.Core.documentRules.normalizeTagsForFolder(tags, 'Factures')
          : Array.from(new Set([...tags, 'Facture']));
        const up = await c.from(tableName('documents','documents'))
          .update({ folder_id: invoiceFolderId, tags: nextTags })
          .eq('id', existing.data.id);
        if(up.error) throw up.error;
      }
      return existing.data.id;
    }

    const { error } = await c.from(tableName('documents','documents')).insert({
      id: docId,
      user_id: uid,
      folder_id: invoiceFolderId,
      name: baseName,
      original_filename: original,
      storage_bucket: BUCKET,
      storage_path: item.storage_path,
      mime_type: item.media_content_type || '',
      size_bytes: 0,
      tags: asInvoice ? ['Facture'] : [],
      notes: `${tr('Importé depuis WhatsApp / À traiter', 'Imported from WhatsApp / Inbox')}${item.raw_text ? ` — ${item.raw_text}` : ''}`
    });
    if(error) throw error;
    return docId;
  }

  async function linkDocumentToTransaction(docId, txId){
    const c = client();
    if(!c || !docId || !txId) return;
    const uid = await currentUserId();
    if(!uid) throw new Error(tr('Utilisateur non connecté.', 'User not connected.'));
    const existing = await c.from(tableName('transaction_documents','transaction_documents'))
      .select('id')
      .eq('user_id', uid)
      .eq('document_id', docId)
      .eq('transaction_id', txId)
      .limit(1);
    if(existing.error) throw existing.error;
    if(existing.data?.[0]?.id) return existing.data[0].id;
    const { error } = await c.from(tableName('transaction_documents','transaction_documents')).insert({
      user_id: uid,
      document_id: docId,
      transaction_id: txId,
      relation_type: 'invoice'
    });
    if(error && error.code !== '23505') throw error;
  }

  async function createTransactionFromInbox(item, form){
    const c = client();
    if(!c) throw new Error(tr('Client Supabase indisponible.', 'Supabase client unavailable.'));
    const wallet = findWallet(form.walletId);
    if(!wallet) throw new Error(tr('Wallet invalide.', 'Invalid wallet.'));
    const amount = Number(String(form.amount || '').replace(',', '.'));
    if(!Number.isFinite(amount) || amount <= 0) throw new Error(tr('Montant invalide.', 'Invalid amount.'));

    const txType = String(form.type || 'expense') === 'income' ? 'income' : 'expense';
    const cashStart = String(form.cashDateStart || form.date || todayISO()).slice(0,10);
    const cashEnd = String(form.cashDateEnd || cashStart).slice(0,10);
    const budgetStart = String(form.budgetDateStart || cashStart).slice(0,10);
    const budgetEnd = String(form.budgetDateEnd || budgetStart).slice(0,10);

    const core = {
      walletId: form.walletId,
      type: txType,
      label: String(form.label || '').trim() || nameFromInbox(item),
      amount,
      currency: String(wallet.currency || form.currency || '').toUpperCase(),
      category: String(form.category || '').trim() || (txType === 'income' ? 'Revenu' : defaultCategory()),
      subcategory: String(form.subcategory || '').trim() || null,
      cashDate: cashStart,
      dateStart: cashStart,
      dateEnd: cashEnd,
      budgetDateStart: budgetStart,
      budgetDateEnd: budgetEnd,
      payNow: !!form.payNow,
      outOfBudget: !!form.outOfBudget,
      nightCovered: false,
      affectsBudget: !form.outOfBudget,
      tripExpenseId: null,
      tripShareLinkId: null
    };

    const args = (typeof window._txBuildApplyV2Args === 'function')
      ? window._txBuildApplyV2Args(core)
      : {
          p_wallet_id: core.walletId,
          p_type: core.type,
          p_label: core.label,
          p_amount: core.amount,
          p_currency: core.currency,
          p_date_start: core.dateStart,
          p_date_end: core.dateEnd,
          p_budget_date_start: core.budgetDateStart,
          p_budget_date_end: core.budgetDateEnd,
          p_category: core.category,
          p_subcategory: core.subcategory,
          p_pay_now: core.payNow,
          p_out_of_budget: core.outOfBudget,
          p_night_covered: false,
          p_affects_budget: core.affectsBudget,
          p_trip_expense_id: null,
          p_trip_share_link_id: null,
          p_user_id: await currentUserId()
        };

    const rpcName = window.TB_CONST?.RPCS?.apply_transaction_v2 || 'apply_transaction_v2';
    const res = (typeof window.tbRpcWithRetry === 'function')
      ? await window.tbRpcWithRetry(rpcName, args)
      : await c.rpc(rpcName, args);
    if(res.error) throw res.error;

    let txId = typeof res.data === 'string' ? res.data : (res.data?.id || res.data?.tx_id || null);
    if(!txId){
      const { data, error } = await c.from(tableName('transactions','transactions'))
        .select('id')
        .eq('wallet_id', core.walletId)
        .eq('label', core.label)
        .eq('date_start', core.dateStart)
        .order('created_at', { ascending:false })
        .limit(1);
      if(error) throw error;
      txId = data?.[0]?.id || null;
    }
    if(!txId) throw new Error(tr('Transaction créée mais identifiant introuvable.', 'Transaction created but identifier not found.'));
    return txId;
  }

  async function linkInboxDocumentToExistingTransaction(item, txId){
    if(!item?.storage_path) throw new Error(tr('Aucun document Storage associé à cet élément.', 'No Storage document linked to this item.'));
    if(!txId) throw new Error(tr('Transaction cible invalide.', 'Invalid target transaction.'));
    const docId = await createDocumentFromInbox(item, { asInvoice: true });
    await linkDocumentToTransaction(docId, txId);
    await updateItem(item.id, {
      status:'processed',
      processed_at:new Date().toISOString(),
      target_type:'transaction',
      target_id:txId,
      error_message:null
    });
    try { if(typeof window.tbAfterMutationRefresh === 'function') await window.tbAfterMutationRefresh('inbox:link-transaction'); else if(typeof window.refreshFromServer === 'function') await window.refreshFromServer(); } catch(_) {}
    alert(tr('Document classé et lié à la transaction.', 'Document filed and linked to the transaction.'));
  }

  function closeInboxModal(){
    document.querySelector('.tb-inbox-modal-backdrop')?.remove();
  }

  function openTransactionModalForInbox(item){
    const draft = inferDraft(item);
    const wallets = (Array.isArray(window.state?.wallets) ? window.state.wallets : []).filter(w => w?.archived !== true);
    if(!wallets.length) return alert(tr('Aucun wallet disponible.', 'No wallet available.'));
    const preferredCurrency = draft.currency || String(window.state?.period?.baseCurrency || window.state?.period?.base_currency || '').toUpperCase();
    const firstWallet = wallets.find(w => String(w.currency || '').toUpperCase() === preferredCurrency) || wallets[0];
    const date = String(item.created_at || '').slice(0,10) || todayISO();
    const label = draft.label || String(item.raw_text || '').trim() || nameFromInbox(item);
    const initialType = draft.type || 'expense';
    const initialCategory = draft.category || defaultCategory();

    closeInboxModal();
    const wrap = document.createElement('div');
    wrap.className = 'tb-inbox-modal-backdrop';
    wrap.onclick = (e) => { if(e.target === wrap) closeInboxModal(); };
    wrap.innerHTML = window.UI?.inboxView?.renderTransactionModal?.({
      initialType,
      walletOptions: walletOptionsHtml(preferredCurrency),
      amount: draft.amount || '',
      label,
      date,
      categoryOptions: categoryOptionsHtml(initialCategory),
      subcategoryOptions: subcategoryOptionsHtml(initialCategory, ''),
      api: inboxViewApi(),
    }) || '';
    document.body.appendChild(wrap);
    const walletEl = wrap.querySelector('#tb-inbox-tx-wallet');
    const currencyEl = wrap.querySelector('#tb-inbox-tx-currency');
    const typeEl = wrap.querySelector('#tb-inbox-tx-type');
    const catEl = wrap.querySelector('#tb-inbox-tx-category');
    const subEl = wrap.querySelector('#tb-inbox-tx-subcategory');
    if(firstWallet?.id) walletEl.value = firstWallet.id;
    const syncCurrency = () => { const w = findWallet(walletEl.value); if(currencyEl) currencyEl.value = String(w?.currency || '').toUpperCase(); };
    const syncSubcategories = () => { if(subEl && catEl) subEl.innerHTML = subcategoryOptionsHtml(catEl.value, ''); };
    const syncCategoryForType = () => {
      if(!catEl) return;
      if(typeEl?.value === 'income'){
        const cats = categoriesList().map(x => String(x || ''));
        const rev = cats.find(x => x.toLowerCase() === 'revenu') || cats.find(x => /revenu|income/i.test(x));
        if(rev) catEl.value = rev;
      }
      syncSubcategories();
    };
    syncCurrency();
    syncSubcategories();
    walletEl?.addEventListener('change', syncCurrency);
    catEl?.addEventListener('change', syncSubcategories);
    typeEl?.addEventListener('change', syncCategoryForType);
    wrap.querySelectorAll('[data-inbox-modal-close]').forEach(b => b.onclick = closeInboxModal);
    wrap.querySelector('#tb-inbox-tx-save').onclick = async () => {
      const btn = wrap.querySelector('#tb-inbox-tx-save');
      try{
        btn.disabled = true;
        const form = {
          type: wrap.querySelector('#tb-inbox-tx-type')?.value,
          walletId: wrap.querySelector('#tb-inbox-tx-wallet')?.value,
          currency: wrap.querySelector('#tb-inbox-tx-currency')?.value,
          cashDateStart: wrap.querySelector('#tb-inbox-tx-cash-start')?.value,
          cashDateEnd: wrap.querySelector('#tb-inbox-tx-cash-end')?.value,
          budgetDateStart: wrap.querySelector('#tb-inbox-tx-budget-start')?.value,
          budgetDateEnd: wrap.querySelector('#tb-inbox-tx-budget-end')?.value,
          amount: wrap.querySelector('#tb-inbox-tx-amount')?.value,
          category: wrap.querySelector('#tb-inbox-tx-category')?.value,
          subcategory: wrap.querySelector('#tb-inbox-tx-subcategory')?.value,
          label: wrap.querySelector('#tb-inbox-tx-label')?.value,
          payNow: wrap.querySelector('#tb-inbox-tx-paynow')?.checked,
          outOfBudget: wrap.querySelector('#tb-inbox-tx-out')?.checked
        };
        const txId = await createTransactionFromInbox(item, form);
        let docId = null;
        if(item.storage_path){
          docId = await createDocumentFromInbox(item, { asInvoice: true });
          await linkDocumentToTransaction(docId, txId);
        }
        await updateItem(item.id, {
          status:'processed',
          processed_at:new Date().toISOString(),
          target_type:'transaction',
          target_id:txId,
          error_message:null
        });
        closeInboxModal();
        try { if(typeof window.tbAfterMutationRefresh === 'function') await window.tbAfterMutationRefresh('inbox:transaction'); else if(typeof window.refreshFromServer === 'function') await window.refreshFromServer(); } catch(_) {}
        alert(docId ? tr('Transaction créée et document lié/classé en Factures.', 'Transaction created and document linked/filed in Invoices.') : tr('Transaction créée.', 'Transaction created.'));
      }catch(e){
        console.error('[TB][inbox] create transaction failed', e);
        alert(e.message || String(e));
        btn.disabled = false;
      }
    };
  }

  function openLinkTransactionModalForInbox(item){
    if(!item?.storage_path) return alert(tr('Aucun document à lier.', 'No document to link.'));
    const rawTxs = Array.isArray(window.state?.transactions) ? window.state.transactions : [];
    const scored = window.Core?.inboxRules?.sortInboxTransactionCandidates
      ? window.Core.inboxRules.sortInboxTransactionCandidates(item, rawTxs, 120)
      : rawTxs.map(tx => ({ tx, match:{ score:0, reasons:[] } }));
    const allTxs = scored.map(x => x.tx);
    if(!allTxs.length) return alert(tr('Aucune transaction chargée.', 'No loaded transaction.'));

    const txLabel = (tx) => {
      const scoredRow = scored.find(row => String(row.tx?.id || '') === String(tx?.id || ''));
      const score = Number(scoredRow?.match?.score || 0);
      const date = transactionDateValue(tx);
      const label = tx.label || tx.description || 'Transaction';
      const amount = tx.amount ?? '';
      const cur = tx.currency || tx.currencyCode || '';
      const prefix = score >= 70 ? tr('Probable', 'Likely') : (score >= 40 ? tr('Possible', 'Possible') : '');
      return `${prefix ? `${prefix} ${score}% · ` : ''}${date} · ${label} · ${amount} ${cur}`.trim();
    };

    const txSearchText = (tx) => [
      tx.id,
      transactionDateValue(tx),
      tx.label,
      tx.description,
      tx.category,
      tx.subcategory,
      tx.amount,
      tx.currency,
      tx.currencyCode,
    ].map(v => String(v || '').toLowerCase()).join(' ');

    const buildOptions = (q = '') => {
      const needle = String(q || '').trim().toLowerCase();
      const rows = needle
        ? allTxs.filter(tx => txSearchText(tx).includes(needle))
        : allTxs;
      const limited = rows.slice(0, 80);
      if(!limited.length) return `<option value="">${esc(tr('Aucune transaction trouvée', 'No transaction found'))}</option>`;
      return limited.map(tx => `<option value="${esc(tx.id)}">${esc(txLabel(tx))}</option>`).join('');
    };

    closeInboxModal();
    const wrap = document.createElement('div');
    wrap.className = 'tb-inbox-modal-backdrop';
    wrap.onclick = (e) => { if(e.target === wrap) closeInboxModal(); };
    wrap.innerHTML = window.UI?.inboxView?.renderLinkTransactionModal?.({
      optionsHtml: buildOptions(''),
      api: inboxViewApi(),
    }) || '';
    document.body.appendChild(wrap);
    const searchEl = wrap.querySelector('#tb-inbox-link-search');
    const selectEl = wrap.querySelector('#tb-inbox-link-tx');
    searchEl?.addEventListener('input', () => {
      if(selectEl) selectEl.innerHTML = buildOptions(searchEl.value);
    });
    wrap.querySelectorAll('[data-inbox-modal-close]').forEach(b => b.onclick = closeInboxModal);
    wrap.querySelector('#tb-inbox-link-save').onclick = async () => {
      const btn = wrap.querySelector('#tb-inbox-link-save');
      try{
        btn.disabled = true;
        const txId = wrap.querySelector('#tb-inbox-link-tx')?.value;
        if(!txId) throw new Error(tr('Choisis une transaction.', 'Choose a transaction.'));
        await linkInboxDocumentToExistingTransaction(item, txId);
        closeInboxModal();
      }catch(e){
        console.error('[TB][inbox] link transaction failed', e);
        alert(e.message || String(e));
        btn.disabled = false;
      }
    };
  }

  async function classifyInboxDocument(item){
    if(!item.storage_path) throw new Error(tr('Aucun document Storage à classer.', 'No Storage document to file.'));
    const docId = await createDocumentFromInbox(item);
    await updateItem(item.id, {
      status:'processed',
      processed_at:new Date().toISOString(),
      target_type:'document',
      target_id:docId,
      error_message:null
    });
    try {
      if (typeof window.renderDocuments !== 'function' && typeof window.tbLoadLegacyDomain === 'function') {
        await window.tbLoadLegacyDomain('documents');
      }
      if(typeof window.renderDocuments === 'function') window.renderDocuments('inbox-classified');
    } catch(_) {}
    alert(tr('Document classé.', 'Document filed.'));
  }

  function root(){ return document.getElementById('inbox-root'); }

  function ensureStyles(){
    if(document.getElementById('tb-inbox-style')) return;
    const style = document.createElement('style');
    style.id = 'tb-inbox-style';
    style.textContent = `
      #view-inbox{display:flex;flex-direction:column;gap:18px;}
      .tb-inbox-shell{display:flex;flex-direction:column;gap:14px;}
      .tb-inbox-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap;}
      .tb-inbox-title{display:flex;flex-direction:column;gap:4px;}
      .tb-inbox-title h2{margin:0;font-size:22px;letter-spacing:-.03em;}
      .tb-inbox-title p{margin:0;color:var(--muted);font-size:13px;}
      .tb-inbox-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap;}
      .tb-inbox-actions select,.tb-inbox-actions input{padding:9px 11px;border:1px solid var(--border);border-radius:13px;background:var(--panel);color:var(--text);font-size:13px;}
      .tb-inbox-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px;}
      .tb-inbox-card{border:1px solid var(--border);border-radius:22px;padding:14px;background:linear-gradient(180deg,rgba(255,255,255,.9),rgba(255,255,255,.72));box-shadow:0 10px 30px rgba(15,23,42,.06);display:flex;flex-direction:column;gap:12px;min-width:0;}
      .tb-inbox-card[data-status="snoozed"]{opacity:.82;}
      .tb-inbox-card[data-status="deleted"]{opacity:.55;}
      .tb-inbox-meta{display:flex;justify-content:space-between;gap:10px;align-items:center;color:var(--muted);font-size:12px;}
      .tb-inbox-badge{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--border);border-radius:999px;padding:4px 9px;background:rgba(255,255,255,.7);font-size:12px;color:var(--muted);}
      .tb-inbox-text{font-size:15px;font-weight:750;letter-spacing:-.02em;word-break:break-word;}
      .tb-inbox-parse{display:flex;gap:6px;flex-wrap:wrap;}
      .tb-inbox-chip{font-size:12px;border-radius:999px;border:1px solid var(--border);padding:4px 8px;background:rgba(124,58,237,.06);color:var(--text);}
      .tb-inbox-preview{border:1px solid var(--border);border-radius:16px;overflow:hidden;background:rgba(15,23,42,.035);min-height:86px;display:flex;align-items:center;justify-content:center;}
      .tb-inbox-preview img{width:100%;max-height:220px;object-fit:cover;display:block;}
      .tb-inbox-file{display:flex;align-items:center;gap:10px;padding:14px;color:var(--text);font-weight:700;}
      .tb-inbox-buttons{display:flex;gap:8px;flex-wrap:wrap;}
      .tb-inbox-buttons button,.tb-inbox-buttons a{border:1px solid var(--border);border-radius:13px;padding:8px 10px;background:var(--panel);color:var(--text);font-size:12px;cursor:pointer;text-decoration:none;}
      .tb-inbox-buttons button.primary{background:linear-gradient(135deg,#7c3aed,#06b6d4);border-color:transparent;color:#fff;}
      .tb-inbox-buttons button.danger{color:#b91c1c;}
      .tb-inbox-buttons button:disabled{opacity:.5;cursor:not-allowed;}
      .tb-inbox-empty{border:1px dashed var(--border);border-radius:22px;padding:24px;text-align:center;color:var(--muted);background:rgba(255,255,255,.55);}
      .tb-inbox-note{font-size:12px;color:var(--muted);line-height:1.35;}
      .tb-inbox-modal-backdrop{position:fixed;inset:0;background:rgba(15,23,42,.38);backdrop-filter:blur(8px);z-index:9999;display:flex;align-items:center;justify-content:center;padding:18px;}
      .tb-inbox-modal{width:min(720px,100%);max-height:88vh;overflow:auto;border:1px solid var(--border);border-radius:24px;background:var(--panel);color:var(--text);box-shadow:0 28px 80px rgba(15,23,42,.26);padding:18px;display:flex;flex-direction:column;gap:14px;}
      .tb-inbox-modal-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;}
      .tb-inbox-modal-head h3{margin:0;font-size:19px;letter-spacing:-.03em;}
      .tb-inbox-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;}
      .tb-inbox-form-grid .field{display:flex;flex-direction:column;gap:6px;}
      .tb-inbox-form-grid label{font-size:12px;color:var(--muted);font-weight:800;}
      .tb-inbox-form-grid input,.tb-inbox-form-grid select{padding:10px 11px;border:1px solid var(--border);border-radius:13px;background:var(--bg);color:var(--text);font-size:14px;}
      .tb-inbox-form-grid input:disabled{opacity:1;color:var(--text);background:rgba(127,127,127,.06);font-weight:800;}
      .tb-inbox-form-grid .span-2{grid-column:1/-1;}
      .tb-inbox-modal-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;}
      @media(max-width:720px){.tb-inbox-form-grid{grid-template-columns:1fr}}
      #tab-inbox{display:inline-flex;align-items:center;gap:7px;}
      .tb-inbox-nav-badge{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 6px;border-radius:999px;background:#ef4444;color:#fff;font-size:11px;font-weight:900;line-height:1;box-shadow:0 6px 14px rgba(239,68,68,.22);}
      @media(max-width:720px){.tb-inbox-head{flex-direction:column}.tb-inbox-actions{width:100%}.tb-inbox-actions input{flex:1;min-width:0}.tb-inbox-list{grid-template-columns:1fr}}
    `;
    document.head.appendChild(style);
  }


  function setInboxTabBadge(count){
    try{
      const tab = document.getElementById('tab-inbox');
      if(!tab) return;

      let label = tab.querySelector('.tb-inbox-tab-label');
      if(!label){
        const current = String(tab.textContent || '').replace(/\s+/g, ' ').trim() || tr('À traiter', 'Inbox');
        tab.textContent = '';
        label = document.createElement('span');
        label.className = 'tb-inbox-tab-label';
        label.textContent = current.replace(/\s*\d+\s*$/, '') || tr('À traiter', 'Inbox');
        tab.appendChild(label);
      }

      tab.querySelector('.tb-inbox-nav-badge')?.remove();

      const n = Number(count || 0);
      if(n <= 0) {
        syncInboxNotificationBucket();
        return;
      }

      const badge = document.createElement('span');
      badge.className = 'tb-inbox-nav-badge';
      badge.textContent = n > 99 ? '99+' : String(n);
      badge.title = `${n} ${tr('élément(s) à traiter', 'pending item(s)')}`;
      tab.appendChild(badge);
      syncInboxNotificationBucket();
    }catch(e){
      console.warn('[TB][inbox] tab badge render failed', e);
    }
  }

  function syncInboxNotificationBucket(){
    try {
      if(typeof window.tbSetNotificationBucket !== 'function') return;
      const prefs = getNotificationPrefs();
      if (prefs.inbox === false) {
        window.tbSetNotificationBucket('inbox', []);
        return;
      }
      const source = Array.isArray(CACHE.pendingNotifications) ? CACHE.pendingNotifications : CACHE.items || [];
      const items = source
        .filter(x => x.status === 'pending')
        .filter(x => !(isTripPayerApproval(x) || x.source === 'trip_payer_decision') || prefs.trip !== false)
        .map((item) => {
          if(isTripPayerApproval(item)){
            const meta = tripApprovalMeta(item);
            const createsCash = tripApprovalCreatesCash(item);
            return {
              notificationKey: `inbox:${item.id}`,
              title: createsCash ? tr('Dépense Trip à ajouter', 'Trip expense to add') : tr('Part Budget Trip à ajouter', 'Trip budget share to add'),
              body: `${meta.trip_name || 'Trip'} · ${meta.expense_label || tr('Dépense', 'Expense')} · ${meta.amount || ''} ${meta.currency || ''}`.trim(),
              view: 'inbox'
            };
          }
          return {
            notificationKey: `inbox:${item.id}`,
            title: tr('À traiter', 'Inbox'),
            body: String(item.raw_text || item.source_from || tr('Élément en attente', 'Pending item')).slice(0, 120),
            view: 'inbox'
          };
        });
      window.tbSetNotificationBucket('inbox', items);
    } catch (_) {}
  }

  async function hasInboxAuthSession(c){
    try {
      const localUid = window.sbUser?.id || window.sbUser?.user?.id || null;
      if(localUid) return true;
      if(!c?.auth?.getSession) return false;
      const { data, error } = await c.auth.getSession();
      if(error) return false;
      return !!(data?.session?.user?.id || data?.session?.access_token);
    } catch(_) {
      return false;
    }
  }

  function clearInboxBadgeAndNotifications(){
    try {
      CACHE.pendingNotifications = [];
      setInboxTabBadge(0);
    } catch(_) {}
  }

  async function refreshInboxTabBadge(){
    try{
      ensureView();
      if (!window.__TB_BOOT_COMPLETED__) {
        setTimeout(refreshInboxTabBadge, 1500);
        return;
      }
      const offline = (typeof window.tbShouldUseOfflineMode === "function")
        ? await window.tbShouldUseOfflineMode("inbox-badge")
        : ((typeof window.tbIsOfflineMode === "function" && window.tbIsOfflineMode()) || (navigator && navigator.onLine === false));
      if (offline) return;
      const c = client();
      if(!c) return;
      if(!(await hasInboxAuthSession(c))) {
        clearInboxBadgeAndNotifications();
        return;
      }
      const actor = window.sbUser?.id;
      if (!actor) return;
      const { data, count, error } = await c
        .from(TABLE)
        .select('id,user_id,source,source_from,status,raw_text,media,target_type,target_id,created_at', { count:'exact' })
        .eq('status', 'pending')
        .order('created_at', { ascending:false })
        .limit(20);
      if (window.sbUser?.id !== actor) return;
      if(error){
        if(error?.code === '42501' || error?.status === 401 || /unauthorized|permission denied/i.test(String(error?.message || ''))) {
          clearInboxBadgeAndNotifications();
          return;
        }
        console.warn('[TB][inbox] tab badge count failed', error);
        return;
      }
      if(Array.isArray(data)) {
        CACHE.pendingNotifications = data;
        const activeIds = new Set(data.map((item) => String(item.id)));
        const merged = [...data, ...(CACHE.items || []).filter((item) => !activeIds.has(String(item.id)))];
        CACHE.items = merged;
      }
      setInboxTabBadge(count || 0);
      syncPreferenceDrivenNotifications();
    }catch(e){
      console.warn('[TB][inbox] tab badge refresh failed', e);
    }
  }

  function ensureView(){
    ensureStyles();
    const tabs = document.querySelector('.tabs') || document.querySelector('nav') || document.getElementById('tabs');
    if(tabs && !document.getElementById('tab-inbox')){
      const tab = document.createElement('div');
      tab.id = 'tab-inbox';
      tab.className = 'tab';
      tab.innerHTML = `<span class="tb-inbox-tab-label">${esc(tr('À traiter', 'Inbox'))}</span>`;
      tab.onclick = () => window.showView ? window.showView('inbox') : renderInbox('tab');
      const ref = document.getElementById('tab-documents') || document.getElementById('tab-transactions') || tabs.lastElementChild;
      if(ref && ref.parentNode === tabs) tabs.insertBefore(tab, ref.nextSibling);
      else tabs.appendChild(tab);
    }

    const existingTab = document.getElementById('tab-inbox');
    if(existingTab && !existingTab.querySelector('.tb-inbox-tab-label')){
      const txt = String(existingTab.textContent || '').replace(/\s+/g, ' ').trim() || tr('À traiter', 'Inbox');
      existingTab.innerHTML = `<span class="tb-inbox-tab-label">${esc(txt)}</span>`;
    }

    if(!document.getElementById('view-inbox')){
      const main = document.querySelector('main') || document.querySelector('.main') || document.querySelector('.content') || document.body;
      const view = document.createElement('div');
      view.id = 'view-inbox';
      view.className = 'hidden';
      view.innerHTML = '<div id="inbox-root" class="card"></div>';
      const docs = document.getElementById('view-documents');
      if(docs && docs.parentNode) docs.parentNode.insertBefore(view, docs.nextSibling);
      else main.appendChild(view);
    }
  }

  let payerDecisionModule;
  async function loadPayerDecision() {
    if (!payerDecisionModule && CACHE.items.some(i => i.source === 'trip_payer_decision'))
      payerDecisionModule = await window.tbLoadTripPayerDecision().catch(() => null);
  }

  async function loadInbox(){
    const offline = (typeof window.tbShouldUseOfflineMode === "function")
      ? await window.tbShouldUseOfflineMode("inbox:load")
      : ((typeof window.tbIsOfflineMode === "function" && window.tbIsOfflineMode()) || (navigator && navigator.onLine === false));
    if (offline) {
      CACHE.loading = false;
      CACHE.error = '';
      CACHE.items = Array.isArray(state?.inboxItems) ? state.inboxItems : [];
      await loadPayerDecision();
      renderInboxShell();
      setInboxTabBadge((CACHE.items || []).filter(x => x.status === 'pending').length);
      return;
    }
    const c = client();
    if(!c) throw new Error(tr('Client Supabase indisponible.', 'Supabase client unavailable.'));
    CACHE.loading = true;
    CACHE.error = '';
    renderInboxShell();

    let q = c
      .from(TABLE)
      .select('id,user_id,travel_id,source,source_from,source_to,source_message_id,status,raw_text,media_count,media_url,media_content_type,media,storage_path,snoozed_until,deleted_at,target_type,target_id,created_at,processed_at,error_message')
      .order('created_at', { ascending:false })
      .limit(200);

    if(CACHE.status === 'active') q = q.in('status', ['pending', 'snoozed']);
    else if(CACHE.status && CACHE.status !== 'all') q = q.eq('status', CACHE.status);

    const { data, error } = await q;
    if(error) throw error;
    CACHE.items = data || [];
    await loadPayerDecision();
    try {
      if (window.state) state.inboxItems = CACHE.items;
      if (typeof window.tbSaveOfflineSnapshot === 'function') window.tbSaveOfflineSnapshot('inbox:load');
    } catch (_) {}
    CACHE.loading = false;
    await hydrateSignedUrls();
    renderInboxShell();
    setInboxTabBadge((CACHE.items || []).filter(x => x.status === 'pending').length);
    refreshInboxTabBadge();
  }

  async function hydrateSignedUrls(){
    const c = client();
    if(!c || !c.storage) return;
    const paths = (CACHE.items || []).map(x => x.storage_path).filter(Boolean);
    for(const path of paths){
      if(CACHE.signedUrls[path]) continue;
      try{
        const { data, error } = await c.storage.from(BUCKET).createSignedUrl(path, 60 * 10);
        if(!error && data?.signedUrl) {
          CACHE.signedUrls[path] = data.signedUrl;
        } else {
          console.warn('[TB][inbox] signed url failed', { path, error });
        }
      }catch(e){
        console.warn('[TB][inbox] signed url failed', { path, error:e });
      }
    }
  }

  function filteredItems(){
    const q = normalizeText(CACHE.search);
    let items = CACHE.items || [];
    if(q){
      items = items.filter(item => normalizeText(`${item.raw_text || ''} ${item.source_from || ''} ${item.media_content_type || ''} ${item.storage_path || ''}`).includes(q));
    }
    return items;
  }

  function inboxViewApi(){
    return {
      lang: inboxLang().slice(0, 2),
      escapeHTML: esc,
      translate: tr,
      formatDateTime: fmtDateTime,
      statusLabel,
      parseQuickText,
      isImage,
      isPdf,
      renderPayerDecision: payerDecisionModule && (item => payerDecisionModule.renderPayerDecision(item, { escapeHTML:esc, tr, fmtDateTime, wallets: window.state?.wallets || [] })),
      isTripPayerApproval,
      tripApprovalMeta,
      tripApprovalCreatesCash,
      tripApprovalActionLabel,
    };
  }

  function renderPreview(item){
    return window.UI?.inboxView?.renderInboxPreview?.({
      item,
      signedUrls: CACHE.signedUrls,
      api: inboxViewApi(),
    }) || '';
  }

  function renderCard(item){
    return window.UI?.inboxView?.renderInboxCard?.({
      item,
      signedUrls: CACHE.signedUrls,
      api: inboxViewApi(),
    }) || '';
  }

  function renderInboxShell(){
    ensureView();
    const el = root();
    if(!el) return;
    const items = filteredItems();
    el.innerHTML = window.UI?.inboxView?.renderInboxShell?.({
      items,
      allItems: CACHE.items,
      status: CACHE.status,
      search: CACHE.search,
      loading: CACHE.loading,
      error: CACHE.error,
      signedUrls: CACHE.signedUrls,
      api: inboxViewApi(),
    }) || '';

    const announcements = el.querySelector("[data-inbox-announcements]");
    if (announcements) {
      announcements.hidden = !window.sbUser?.id;
      announcements.onclick = () => { void openRecipientAnnouncementDialog(); };
    }
    const statusEl = document.getElementById('inbox-status-filter');
    if(statusEl) statusEl.onchange = () => { CACHE.status = statusEl.value; loadInbox().catch(showError); };
    const searchEl = document.getElementById('inbox-search');
    if(searchEl) searchEl.oninput = () => { CACHE.search = searchEl.value; renderInboxShell(); };
    const refreshEl = document.getElementById('inbox-refresh');
    if(refreshEl) refreshEl.onclick = () => loadInbox().catch(showError);

    el.querySelectorAll('[data-inbox-action]').forEach(btn => {
      btn.addEventListener('click', () => handleAction(btn.dataset.inboxAction, btn.dataset.id, btn));
    });
  }

  function showError(e){
    CACHE.loading = false;
    const msg = String(e?.message || e || tr('Erreur inbox', 'Inbox error'));
    if (/offline mode|supabase request skipped|failed to fetch|network/i.test(msg)) {
      CACHE.error = '';
      CACHE.items = Array.isArray(state?.inboxItems) ? state.inboxItems : [];
    } else {
      CACHE.error = msg;
      console.error('[TB][inbox]', e);
    }
    renderInboxShell();
  }

  async function updateItem(id, patch){
    const c = client();
    if(!c) throw new Error(tr('Client Supabase indisponible.', 'Supabase client unavailable.'));
    const { error } = await c.from(TABLE).update(patch).eq('id', id);
    if(error) throw error;
    await loadInbox();
  }

  async function handleAction(action, id, button){
    if(!id) return;
    try{
      if(action === 'snooze'){
        const until = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
        await updateItem(id, { status:'snoozed', snoozed_until: until });
        return;
      }
      if(action === 'delete'){
        const ok = confirm(tr('Supprimer cet élément de la liste active ?', 'Delete this item from the active list?'));
        if(!ok) return;
        await updateItem(id, { status:'deleted', deleted_at: new Date().toISOString() });
        return;
      }
      const item = (CACHE.items || []).find(x => String(x.id) === String(id));
      if(!item) throw new Error(tr('Élément inbox introuvable.', 'Inbox item not found.'));
      if(action === 'trip-decision-confirm' || action === 'trip-decision-decline'){
        if(item.source !== 'trip_payer_decision') return;
        const walletId = button?.closest('.tb-inbox-card')?.querySelector('[data-trip-payer-wallet]')?.value || null;
        await payerDecisionModule?.handleTripPayerDecision(item, action === 'trip-decision-confirm', { currentUserId, client, tr, loadInbox, walletId });
        return;
      }
      if(action === 'transaction'){
        openTransactionModalForInbox(item);
        return;
      }
      if(action === 'document'){
        await classifyInboxDocument(item);
        return;
      }
      if(action === 'link-transaction'){
        openLinkTransactionModalForInbox(item);
        return;
      }
      if(action === 'trip-payer-approve'){
        openTripPayerApprovalModal(item);
        return;
      }
      if(action === 'trip-payer-decline'){
        const ok = confirm(tr('Refuser cette demande Trip ? Aucune dépense ni part Budget ne sera créée.', 'Decline this Trip request? No expense or Budget share will be created.'));
        if(!ok) return;
        const reason = prompt(tr('Raison du refus (optionnel)', 'Decline reason (optional)')) || '';
        const c = client();
        if(!c) throw new Error(tr('Client Supabase indisponible.', 'Supabase client unavailable.'));
        const rpcName = window.TB_CONST?.RPCS?.trip_decline_payer_approval || 'trip_decline_payer_approval';
        const { error } = await c.rpc(rpcName, { p_inbox_id: item.id, p_reason: reason });
        if(error) throw error;
        await loadInbox();
        try { if(typeof window.tbAfterMutationRefresh === 'function') await window.tbAfterMutationRefresh('trip:payer-decline'); } catch(_) {}
        return;
      }
    }catch(e){ showError(e); }
  }

  function renderInbox(reason){
    ensureView();
    void refreshAnnouncementNotifications();
    return loadInbox(reason).catch(showError);
  }

  function patchNavigation(){
    ensureView();
    if(window.__tbInboxNavPatched) return;
    window.__tbInboxNavPatched = true;

    const oldSetActive = window.setActiveTab;
    if(typeof oldSetActive === 'function'){
      window.setActiveTab = function(view){
        oldSetActive(view);
        try {
          document.getElementById('tab-inbox')?.classList.toggle('active', view === 'inbox');
          document.getElementById('view-inbox')?.classList.toggle('hidden', view !== 'inbox');
        } catch(_) {}
      };
    }

    const oldShow = window.showView;
    if(typeof oldShow === 'function'){
      window.showView = function(view, options){
        if(view === 'inbox'){
          try { if(typeof activeView !== 'undefined') activeView = 'inbox'; window.activeView = 'inbox'; } catch(_) {}
          try { if(typeof window.setActiveTab === 'function') window.setActiveTab('inbox'); } catch(_) {}
          renderInbox('navigation');
          return;
        }
        return oldShow(view, options);
      };
    }

    const oldRenderAll = window.renderAll;
    if(typeof oldRenderAll === 'function'){
      window.renderAll = function(){
        const view = (typeof activeView === 'string' && activeView) ? activeView : window.activeView;
        if(view === 'inbox') return renderInbox('renderAll');
        return oldRenderAll();
      };
    }
  }

  window.renderInbox = renderInbox;
  window.tbInboxRefresh = renderInbox;
  window.refreshInboxTabBadge = refreshInboxTabBadge;
  window.tbRefreshInboxBadge = refreshInboxTabBadge;

  function boot(){
    patchNavigation();
    try {
      window.tbOnLangChange = window.tbOnLangChange || [];
      window.tbOnLangChange.push(() => {
        try { ensureView(); } catch(_) {}
        try {
          const tabLabel = document.querySelector('#tab-inbox .tb-inbox-tab-label');
          if(tabLabel) tabLabel.textContent = tr('À traiter', 'Inbox');
        } catch(_) {}
        try {
          const view = (typeof activeView === 'string' && activeView) ? activeView : window.activeView;
          if(view === 'inbox') renderInboxShell();
          syncNotificationCenter();
        } catch(_) {}
      });
    } catch(_) {}
    refreshInboxTabBadge();
    syncPreferenceDrivenNotifications();
    void refreshAnnouncementNotifications();
    window.addEventListener("tb:auth_scope_changed", () => {
      CACHE.items = [];
      CACHE.pendingNotifications = [];
      clearAllNotifications();
      clearAnnouncementNotificationScope();
      void refreshAnnouncementNotifications();
    });
    document.addEventListener('pointerdown', (event) => {
      const host = document.getElementById('tb-notification-center');
      if (host && !host.contains(event.target)) setPanelOpen(host, false);
    });
    window.addEventListener("tb:nav-suspend", clearAnnouncementNotificationScope);
    window.addEventListener("tb:auth-ready", () => { void refreshAnnouncementNotifications(); });
    window.addEventListener("online", () => { announcementLastFetch = 0; void refreshAnnouncementNotifications(); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) void refreshAnnouncementNotifications(); });
    setTimeout(() => {
      try { initMobilePushNotifications(); } catch(_) {}
    }, 2000);
    if(!window.__tbInboxBadgePollStarted){
      window.__tbInboxBadgePollStarted = true;
      setInterval(() => {
        try { refreshInboxTabBadge(); } catch(_) {}
        try { syncPreferenceDrivenNotifications(); } catch(_) {}
      }, 30000);
      document.addEventListener('visibilitychange', () => {
        if(!document.hidden) {
          try { refreshInboxTabBadge(); } catch(_) {}
        }
      });
      window.addEventListener('focus', () => {
        try { refreshInboxTabBadge(); } catch(_) {}
      });
    }
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
