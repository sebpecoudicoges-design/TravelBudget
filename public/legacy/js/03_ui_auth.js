/* =========================
   UI: Auth
   ========================= */
// A public-page link selects the form only; it never starts an auth request.
const tbInitialAuthParams = new URLSearchParams(globalThis.location?.search || "");
let tbAuthMode = tbInitialAuthParams.get("auth") === "signup" ? "signup" : "signin";

function tbAuthText(fr, en, es) {
  try {
    const lang = window.tbGetLang?.();
    return lang === "es" ? es : lang === "en" ? en : fr;
  }
  catch (_) { return fr; }
}

function tbAuthIsNativeApp() {
  try {
    return !!window.Capacitor
      || document.body?.classList?.contains("tb-capacitor-app")
      || String(location.protocol || "").startsWith("capacitor");
  } catch (_) {
    return false;
  }
}

async function tbMobileAuthRedirectUrl() {
  const info = await tbAuthGetCapacitorPlugin("App")?.getInfo?.();
  if (!["com.travelbudget.app", "fr.pecloud.travelbudget"].includes(info?.id)) {
    throw new Error("Identifiant Android indisponible. Relance l'application.");
  }
  return `${info.id}://auth-callback`;
}

const TB_PUBLIC_WEB_ORIGIN = "https://stunning-dieffenbachia-2b2ed0.netlify.app";

function tbAuthWebRedirectUrl() {
  try {
    const origin = window.location.origin && window.location.origin !== "null"
      ? window.location.origin
      : TB_PUBLIC_WEB_ORIGIN;
    return `${origin}${window.location.pathname || "/"}`;
  } catch (_) {
    return TB_PUBLIC_WEB_ORIGIN + "/";
  }
}

function tbNormalizeAuthEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function tbIsValidAuthEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(String(email || "").trim());
}

function tbAuthGetCapacitorPlugin(name) {
  try {
    return window.Capacitor?.Plugins?.[name] || null;
  } catch (_) {
    return null;
  }
}

function tbAuthParamsFromUrl(url) {
  const out = new URLSearchParams();
  try {
    const parsed = new URL(String(url || ""));
    new URLSearchParams(parsed.search || "").forEach((value, key) => out.set(key, value));
    new URLSearchParams(String(parsed.hash || "").replace(/^#/, "")).forEach((value, key) => out.set(key, value));
  } catch (_) {}
  return out;
}

async function tbCompleteMobileOAuth(url) {
  const params = tbAuthParamsFromUrl(url);
  const error = params.get("error_description") || params.get("error");
  if (error) throw new Error(error);

  const code = params.get("code");
  if (code && sb?.auth?.exchangeCodeForSession) {
    const { error: codeError } = await sb.auth.exchangeCodeForSession(code);
    if (codeError) throw codeError;
    return true;
  }

  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");
  if (accessToken && refreshToken) {
    const { error: sessionError } = await sb.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (sessionError) throw sessionError;
    return true;
  }

  return false;
}

async function tbAfterOAuthSessionReady() {
  const { data } = await sb.auth.getUser();
  sbUser = data?.user || null;
  window.sbUser = sbUser;
  if (!sbUser) return false;

  tbSetAuthMessage(tbAuthText("Connexion Google reussie. Synchronisation...", "Google sign-in complete. Syncing...", "Sesión iniciada con Google. Sincronizando…"), "success");
  await ensureBootstrap();
  await refreshFromServer();
  try { if (typeof window.tbInitMobilePushNotifications === "function") await window.tbInitMobilePushNotifications(); } catch (_) {}
  showAuth(false);
  showView("dashboard");
  if (typeof tbRequestRenderAll === "function") tbRequestRenderAll("03_ui_auth.js:oauth");
  else if (typeof renderAll === "function") renderAll();
  return true;
}

function tbInitMobileOAuthListener() {
  if (!tbAuthIsNativeApp()) return;
  const App = tbAuthGetCapacitorPlugin("App");
  if (!App || typeof App.addListener !== "function") return;
  if (window.__tbMobileOAuthListenerReady) return;
  window.__tbMobileOAuthListenerReady = true;

  App.addListener("appUrlOpen", async (event) => {
    const url = String(event?.url || "");
    try {
      const expected = new URL(await tbMobileAuthRedirectUrl());
      const callback = new URL(url);
      if (callback.protocol !== expected.protocol || callback.host !== expected.host
          || callback.pathname || callback.username || callback.password) return;
    } catch (_) {
      return;
    }
    try {
      const completed = await tbCompleteMobileOAuth(url);
      if (completed) await tbAfterOAuthSessionReady();
      else showAuth(true, tbAuthText("Retour Google incomplet. Reessaie.", "Incomplete Google callback. Try again.", "El inicio con Google no se completó. Vuelve a intentarlo."));
    } catch (e) {
      tbAuthLogError("mobileOAuthCallback", e);
      showAuth(true, tbFriendlyAuthError(e));
    } finally {
      try { await tbAuthGetCapacitorPlugin("Browser")?.close?.(); } catch (_) {}
    }
  });
}

function tbAuthMessageKind(message) {
  const msg = String(message || "").toLowerCase();
  if (!msg) return "";
  if (/compte|cree|created|envoye|sent|verifie|verify|reinitialisation|reset/.test(msg)) return "success";
  if (/erreur|error|invalid|incorrect|requis|required|failed|expire|expired|provider|configure|disabled|rate|too many/.test(msg)) return "error";
  return "";
}

function tbFriendlyAuthError(error) {
  const raw = String(error?.message || error || "").trim();
  const msg = raw.toLowerCase();
  if (!raw) return tbAuthText("Une erreur est survenue.", "Something went wrong.", "Se ha producido un error.");
  if (/issued in the future|clock|skew/.test(msg)) {
    return tbAuthText("L'heure du telephone semble decalee. Active l'heure automatique puis reessaie.", "Your phone clock looks out of sync. Enable automatic time, then try again.", "El reloj de tu teléfono parece desajustado. Activa la hora automática y vuelve a intentarlo.");
  }
  if (/invalid login credentials|invalid credentials|invalid email or password/.test(msg)) {
    return tbAuthText("Email ou mot de passe incorrect.", "Incorrect email or password.", "El correo electrónico o la contraseña no son correctos.");
  }
  if (/invalid email|email address is invalid/.test(msg)) {
    return tbAuthText("Adresse email invalide.", "Invalid email address.", "La dirección de correo electrónico no es válida.");
  }
  if (/email not confirmed|not confirmed/.test(msg)) {
    return tbAuthText("Ton email n'est pas encore confirme. Verifie ta boite mail.", "Your email is not confirmed yet. Check your inbox.", "Aún no has confirmado tu correo. Revisa tu bandeja de entrada.");
  }
  if (/user already registered|already registered|already exists/.test(msg)) {
    return tbAuthText("Un compte existe deja avec cet email. Essaie de te connecter.", "An account already exists with this email. Try signing in.", "Ya hay una cuenta con este correo. Intenta iniciar sesión.");
  }
  if (/expired|otp expired|link is invalid|invalid.*token/.test(msg)) {
    return tbAuthText("Le lien a expire ou n'est plus valide. Demande un nouveau lien.", "This link has expired or is no longer valid. Request a new link.", "El enlace ha caducado o ya no es válido. Solicita uno nuevo.");
  }
  if (/code verifier|pkce|flow state|auth session missing/.test(msg)) {
    return tbAuthText("La connexion Google a ete interrompue. Relance Google depuis l'app.", "Google sign-in was interrupted. Start Google again from the app.", "El inicio de sesión con Google se interrumpió. Vuelve a intentarlo desde la aplicación.");
  }
  if (/password should be|weak password|at least/.test(msg)) {
    return tbAuthText("Mot de passe trop court ou trop faible. Utilise au moins 8 caracteres.", "Password is too short or weak. Use at least 8 characters.", "La contraseña es demasiado corta o débil. Usa al menos 8 caracteres.");
  }
  if (/provider|oauth|unsupported|disabled/.test(msg)) {
    return tbAuthText("Ce moyen de connexion n'est pas encore active cote Supabase Auth.", "This sign-in provider is not enabled in Supabase Auth yet.", "Este método de acceso aún no está habilitado en Supabase Auth.");
  }
  if (/rate limit|too many/.test(msg)) {
    return tbAuthText("Trop de tentatives. Attends un peu avant de recommencer.", "Too many attempts. Please wait before trying again.", "Demasiados intentos. Espera un poco y vuelve a intentarlo.");
  }
  return raw;
}

function tbSetAuthMessage(message, kind, modeDefault = false) {
  const elMsg = document.getElementById("auth-msg");
  if (!elMsg) return;
  elMsg.textContent = message || "";
  elMsg.toggleAttribute("data-auth-mode-message", modeDefault);
  elMsg.classList.remove("error", "success");
  const resolved = kind || tbAuthMessageKind(message);
  if (resolved) elMsg.classList.add(resolved);
}

function tbSetAuthBusy(isBusy) {
  try {
    document.querySelectorAll("#auth-overlay button, #auth-overlay input").forEach((el) => {
      if (el.id === "auth-email" || el.id === "auth-pass" || el.id === "auth-pass-confirm") el.disabled = !!isBusy;
      else el.disabled = !!isBusy;
    });
  } catch (_) {}
}

function tbAuthLogError(section, error, details) {
  try {
    if (!window.__errorBus || typeof window.__errorBus.push !== "function") return;
    window.__errorBus.push({
      type: "auth.error",
      severity: "warn",
      section: section || "auth",
      message: error?.message || String(error || "Auth error"),
      details: Object.assign({
        mode: tbAuthMode,
        isNativeApp: tbAuthIsNativeApp(),
        protocol: String(location.protocol || ""),
        host: String(location.host || ""),
      }, details || {}),
    });
  } catch (_) {}
}

const TB_SIGNUP_PASSWORD_MIN = 8;
function tbSignupPasswordFeedback({submitted = false, server = ""} = {}) {
  const pass = document.getElementById("auth-pass");
  const confirm = document.getElementById("auth-pass-confirm");
  const policy = document.getElementById("auth-pass-policy");
  const error = document.getElementById("auth-pass-error");
  const feedback = document.getElementById("auth-pass-feedback");
  if (!pass || !confirm || !policy || !error || !feedback) return true;
  const signup = tbAuthMode === "signup";
  policy.hidden = !signup;
  error.hidden = !signup;
  feedback.hidden = !signup;
  if (!signup) {
    for (const field of [pass, confirm]) {
      field.removeAttribute("aria-invalid");
      field.removeAttribute("aria-describedby");
    }
    error.textContent = "";
    feedback.textContent = "";
    return true;
  }
  policy.textContent = tbAuthText(
    "8 caractères minimum. Choisis un mot de passe unique.",
    "At least 8 characters. Choose a unique password.",
    "Al menos 8 caracteres. Elige una contraseña única."
  );
  const short = pass.value.length < TB_SIGNUP_PASSWORD_MIN;
  const mismatch = pass.value !== confirm.value;
  const invalidPass = Boolean(server || (short && (submitted || pass.value)));
  const invalidConfirm = mismatch && (submitted || !!confirm.value);
  pass.setAttribute("aria-describedby", "auth-pass-policy auth-pass-error");
  confirm.setAttribute("aria-describedby", "auth-pass-feedback");
  for (const [field, invalid] of [[pass, invalidPass], [confirm, invalidConfirm]]) {
    if (invalid) field.setAttribute("aria-invalid", "true");
    else field.removeAttribute("aria-invalid");
  }
  error.textContent = server || (invalidPass
    ? tbAuthText("Mot de passe trop court.", "Password is too short.", "La contraseña es demasiado corta.") : "");
  feedback.textContent = invalidConfirm
    ? !confirm.value
      ? tbAuthText("Retape le même mot de passe pour le confirmer.", "Re-enter the same password to confirm it.", "Vuelve a escribir la misma contraseña para confirmarla.")
      : tbAuthText("Les deux mots de passe ne correspondent pas.", "Passwords do not match.", "Las contraseñas no coinciden.")
    : "";
  if (submitted && (invalidPass || invalidConfirm)) (invalidPass ? pass : confirm).focus();
  return !short && !mismatch;
}

function tbEnsureAuthMarkup() {
  const box = document.querySelector("#auth-overlay .auth-box");
  if (!box || box.dataset.tbAuthEnhanced === "1") return;
  box.dataset.tbAuthEnhanced = "1";
  box.innerHTML = `
    <div class="auth-shell">
      <section class="auth-hero">
        <div>
          <h2 id="auth-title">${tbAuthText("Ton budget, synchronise.", "Your budget, synced.", "Tu presupuesto, sincronizado.")}</h2>
          <p id="auth-subtitle"></p>
          <ul>
            <li></li>
            <li></li>
            <li></li>
          </ul>
        </div>
        <p class="auth-muted" style="color:rgba(255,255,255,.70);"><img src="/pwa-icon.svg" width="20" height="20" alt="" style="vertical-align:middle;margin-right:.4rem">What’s Left · ${window.TB_BUILD_LABEL || "V10"}</p>
      </section>
      <section class="auth-panel">
        <div class="tb-auth-language">
          <select id="tbAuthLanguage" class="tb-language-select" aria-label="${tbAuthText("Langue", "Language", "Idioma")}">
            <option value="fr" lang="fr">Français</option>
            <option value="en" lang="en">English</option>
            <option value="es" lang="es">Español</option>
          </select>
        </div>
        <div class="auth-tabs" role="tablist">
          <button id="auth-tab-signin" class="auth-tab" type="button" onclick="setAuthMode('signin')"></button>
          <button id="auth-tab-signup" class="auth-tab" type="button" onclick="setAuthMode('signup')"></button>
          <button id="auth-tab-recovery" class="auth-tab" type="button" onclick="setAuthMode('recovery')"></button>
        </div>
        <div id="auth-msg" class="auth-msg" role="status"></div>
        <form class="auth-form" onsubmit="return submitAuthForm(event)">
          <div class="auth-field">
            <label for="auth-email">Email</label>
            <input id="auth-email" type="email" autocomplete="email" inputmode="email" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="you@email.com" required />
          </div>
          <div id="auth-password-row" class="auth-field">
            <label for="auth-pass"></label>
            <input id="auth-pass" type="password" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false" />
            <small id="auth-pass-policy" class="auth-muted" hidden></small>
            <small id="auth-pass-error" class="auth-feedback" role="status" hidden></small>
          </div>
          <div id="auth-confirm-row" class="auth-field" style="display:none;">
            <label for="auth-pass-confirm"></label>
            <input id="auth-pass-confirm" type="password" autocomplete="new-password" autocapitalize="none" autocorrect="off" spellcheck="false" />
            <small id="auth-pass-feedback" class="auth-feedback" role="status" hidden></small>
          </div>
          <p id="auth-helper" class="auth-muted"></p>
          <p id="auth-edge-note" class="auth-muted"></p>
          <div class="auth-actions">
            <button id="auth-submit" class="btn primary" type="submit">${tbAuthText("Se connecter", "Sign in", "Iniciar sesión")}</button>
            <button id="auth-secondary" class="btn" type="button" onclick="setAuthMode('recovery')">${tbAuthText("Mot de passe oublie", "Forgot password", "He olvidado la contraseña")}</button>
          </div>
        </form>
        <div class="auth-provider-row">
          <button class="btn auth-google-btn" type="button" onclick="signInWithProvider('google')" aria-label="${tbAuthText("Continuer avec Google", "Continue with Google", "Continuar con Google")}" title="${tbAuthText("Continuer avec Google", "Continue with Google", "Continuar con Google")}"><span class="auth-google-mark" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.1s.13-1.44.35-2.1V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l3.66-2.84z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06L5.84 9.9c.87-2.6 3.3-4.52 6.16-4.52z"/></svg></span></button>
        </div>
        <p class="auth-muted auth-provider-note"></p>
      </section>
    </div>`;
  box.querySelectorAll("#auth-pass, #auth-pass-confirm").forEach(field =>
    field.addEventListener("input", () => tbSignupPasswordFeedback()));
  const language = box.querySelector("#tbAuthLanguage");
  language.addEventListener("change", () => window.tbSetLang(language.value).then(tbRefreshAuthLanguage));
  (window.tbOnLangChange || []).push(tbRefreshAuthLanguage);
  tbRefreshAuthLanguage();
}

function tbRefreshAuthLanguage() {
  const language = document.getElementById("tbAuthLanguage");
  if (!language) return;
  const lang = window.tbGetLang();
  language.setAttribute("aria-label", tbAuthText("Langue", "Language", "Idioma"));
  language.value = lang;
  const texts = [
    ['label[for="auth-email"]', "Email", "Email", "Correo electrónico"],
    ["#auth-subtitle", "Connecte-toi pour retrouver tes voyages, wallets, documents, partages et analyses.", "Sign in to access your trips, wallets, documents, shared expenses and analysis.", "Inicia sesión para ver tus viajes, carteras, documentos, gastos compartidos y análisis."],
    [".auth-hero li:nth-child(1)", "Donnees protegees par Supabase Auth et RLS.", "Data protected by Supabase Auth and RLS.", "Datos protegidos mediante Supabase Auth y RLS."],
    [".auth-hero li:nth-child(2)", "Lecture hors ligne apres premiere synchronisation.", "Offline reading after first sync.", "Consulta sin conexión tras la primera sincronización."],
    [".auth-hero li:nth-child(3)", "Invitations Trip et validations visibles dans les notifications.", "Trip invites and approvals visible in notifications.", "Consulta las invitaciones a viajes y sus aprobaciones en las notificaciones."],
    ["#auth-tab-signin", "Connexion", "Sign in", "Iniciar sesión"],
    ["#auth-tab-signup", "Creer compte", "Create account", "Crear cuenta"],
    ["#auth-tab-recovery", "Mot de passe", "Password", "Contraseña"],
    ['label[for="auth-pass"]', "Mot de passe", "Password", "Contraseña"],
    ['label[for="auth-pass-confirm"]', "Confirmer le mot de passe", "Confirm password", "Confirmar contraseña"],
    [".auth-provider-note", "Les providers externes necessitent d'etre actives cote Supabase Auth.", "External providers need to be enabled in Supabase Auth.", "Los proveedores externos deben estar habilitados en Supabase Auth."],
  ];
  for (const [selector, fr, en, es] of texts) {
    const node = document.querySelector(selector);
    if (node) node.textContent = tbAuthText(fr, en, es);
  }
  const google = document.querySelector(".auth-google-btn");
  if (google) {
    const name = tbAuthText("Continuer avec Google", "Continue with Google", "Continuar con Google");
    google.setAttribute("aria-label", name);
    google.title = name;
  }
  setAuthMode(tbAuthMode, undefined, { preserveMessage: true });
}

function setAuthMode(mode, msg, { preserveMessage = false } = {}) {
  tbAuthMode = ["signin", "signup", "recovery"].includes(mode) ? mode : "signin";
  tbEnsureAuthMarkup();
  const copy = {
    signin: {
      title: tbAuthText("Connexion", "Sign in", "Iniciar sesión"),
      helper: tbAuthText("Entre ton email et ton mot de passe pour synchroniser tes donnees.", "Enter your email and password to sync your data.", "Introduce tu correo y contraseña para sincronizar tus datos."),
      submit: tbAuthText("Se connecter", "Sign in", "Iniciar sesión"),
      secondary: tbAuthText("Mot de passe oublie", "Forgot password", "He olvidado la contraseña"),
      secondaryMode: "recovery",
      passAuto: "current-password",
    },
    signup: {
      title: tbAuthText("Creer ton compte", "Create your account", "Crea tu cuenta"),
      helper: tbAuthText("Tu pourras recevoir un e-mail pour confirmer ton adresse après l’inscription.", "You may receive an email to confirm your address after signing up.", "Puedes recibir un correo para confirmar tu dirección después de registrarte."),
      submit: tbAuthText("Creer compte", "Create account", "Crear cuenta"),
      secondary: tbAuthText("J'ai deja un compte", "I already have an account", "Ya tengo una cuenta"),
      secondaryMode: "signin",
      passAuto: "new-password",
    },
    recovery: {
      title: tbAuthText("Reinitialiser le mot de passe", "Reset password", "Restablecer contraseña"),
      helper: tbAuthText("Entre ton email, on t'envoie un lien de reinitialisation.", "Enter your email and we'll send a reset link.", "Introduce tu correo y te enviaremos un enlace para restablecer la contraseña."),
      submit: tbAuthText("Envoyer le lien", "Send reset link", "Enviar enlace de restablecimiento"),
      secondary: tbAuthText("Retour connexion", "Back to sign in", "Volver al inicio de sesión"),
      secondaryMode: "signin",
      passAuto: "current-password",
    },
  }[tbAuthMode];

  document.querySelectorAll(".auth-tab").forEach((tab) => tab.classList.remove("active"));
  const activeTab = document.getElementById(`auth-tab-${tbAuthMode}`);
  if (activeTab) activeTab.classList.add("active");
  const title = document.getElementById("auth-title");
  const helper = document.getElementById("auth-helper");
  const submit = document.getElementById("auth-submit");
  const secondary = document.getElementById("auth-secondary");
  const passRow = document.getElementById("auth-password-row");
  const confirmRow = document.getElementById("auth-confirm-row");
  const pass = document.getElementById("auth-pass");
  const passConfirm = document.getElementById("auth-pass-confirm");
  const edgeNote = document.getElementById("auth-edge-note");

  if (title) title.textContent = copy.title;
  if (helper) helper.textContent = copy.helper;
  if (submit) submit.textContent = copy.submit;
  if (secondary) {
    secondary.textContent = copy.secondary;
    secondary.onclick = () => setAuthMode(copy.secondaryMode);
  }
  if (passRow) passRow.style.display = tbAuthMode === "recovery" ? "none" : "flex";
  if (confirmRow) confirmRow.style.display = tbAuthMode === "signup" ? "flex" : "none";
  if (pass) {
    pass.autocomplete = copy.passAuto;
    pass.required = tbAuthMode !== "recovery";
  }
  if (passConfirm) passConfirm.required = tbAuthMode === "signup";
  tbSignupPasswordFeedback();
  if (edgeNote) {
    edgeNote.textContent = tbAuthMode === "signin"
      ? tbAuthText("Google rattache le meme compte si Supabase recoit le meme email verifie.", "Google links to the same account when Supabase receives the same verified email.", "Si Google proporciona el mismo correo verificado, se vincula a la misma cuenta.")
      : "";
  }
  const message = document.getElementById("auth-msg");
  if (preserveMessage && message?.textContent && !message.hasAttribute("data-auth-mode-message")) return;
  tbSetAuthMessage(msg || (
    tbAuthMode === "signin"
      ? tbAuthText("Connecte-toi pour synchroniser.", "Sign in to sync.", "Inicia sesión para sincronizar tus datos.")
      : tbAuthMode === "signup"
        ? tbAuthText("Cree ton compte pour demarrer.", "Create your account to get started.", "Crea tu cuenta para empezar.")
        : tbAuthText("On t'enverra un email de reinitialisation.", "We'll send you a password reset email.", "Te enviaremos un correo para restablecer tu contraseña.")
  ), undefined, !msg);
}

function showAuth(show, msg = "") {
  tbEnsureAuthMarkup();
  const overlay = document.getElementById("auth-overlay");
  const app = document.getElementById("app-root");
  if (msg) tbSetAuthMessage(msg);
  try {
    document.body?.classList?.toggle("tb-auth-visible", !!show);
  } catch (_) {}
  if (overlay) overlay.style.display = show ? "block" : "none";
  if (app) {
    app.style.display = show ? "none" : "block";
    app.toggleAttribute("data-tb-nav-ready", !show);
  }
  if (show) window.dispatchEvent(new Event("tb:nav-suspend"));
}

function tbAuthValues() {
  return {
    email: tbNormalizeAuthEmail(document.getElementById("auth-email")?.value || ""),
    pass: document.getElementById("auth-pass")?.value || "",
    confirm: document.getElementById("auth-pass-confirm")?.value || "",
  };
}

async function submitAuthForm(ev) {
  if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
  if (tbAuthMode === "signup") await signUp();
  else if (tbAuthMode === "recovery") await resetPassword();
  else await signIn();
  return false;
}

async function signIn() {
  const { email, pass } = tbAuthValues();
  if (!email || !pass) return showAuth(true, tbAuthText("Email et mot de passe requis.", "Email and password are required.", "El correo y la contraseña son obligatorios."));
  if (!tbIsValidAuthEmail(email)) return showAuth(true, tbAuthText("Adresse email invalide.", "Invalid email address.", "La dirección de correo electrónico no es válida."));

  tbSetAuthBusy(true);
  const { error } = await sb.auth.signInWithPassword({ email, password: pass });
  tbSetAuthBusy(false);
  if (error) {
    tbAuthLogError("signInWithPassword", error, { emailDomain: email.split("@")[1] || "", emailLength: email.length, passwordLength: pass.length });
    return showAuth(true, tbFriendlyAuthError(error));
  }

  // SIGNED_IN is the single owner of bootstrap + refresh in 20_boot.js.
  // Running the same pipeline here queued a second full refresh during login.
  tbSetAuthMessage(tbAuthText("Connexion reussie. Synchronisation...", "Signed in. Syncing...", "Sesión iniciada. Sincronizando…"), "success");
}

async function signUp() {
  const { email, pass, confirm } = tbAuthValues();
  if (!email || !pass) return showAuth(true, tbAuthText("Email et mot de passe requis.", "Email and password are required.", "El correo y la contraseña son obligatorios."));
  if (!tbIsValidAuthEmail(email)) return showAuth(true, tbAuthText("Adresse email invalide.", "Invalid email address.", "La dirección de correo electrónico no es válida."));
  if (!tbSignupPasswordFeedback({submitted:true}) || pass.length < TB_SIGNUP_PASSWORD_MIN || pass !== confirm) return;

  tbSetAuthBusy(true);
  const { data, error } = await sb.auth.signUp({ email, password: pass, options: { emailRedirectTo: tbAuthWebRedirectUrl() } });
  tbSetAuthBusy(false);
  if (error) {
    tbAuthLogError("signUp", error, { emailDomain: email.split("@")[1] || "", emailLength: email.length, passwordLength: pass.length });
    if (error.code === "weak_password" || /password should be|weak password/.test(String(error.message || "").toLowerCase())) {
      const reasons = Array.isArray(error.reasons) ? error.reasons : [];
      const detail = reasons.includes("pwned")
        ? tbAuthText("Ce mot de passe est trop courant ou a été compromis. Choisis-en un autre.", "This password is too common or has been compromised. Pick a different one.", "Esta contraseña es demasiado común o se ha filtrado. Elige otra.")
        : tbAuthText("Ce mot de passe est refusé. Essaie une phrase plus longue ou mélange lettres, chiffres et symboles.", "This password was rejected. Try a longer phrase or mix letters, numbers and symbols.", "Se ha rechazado esta contraseña. Prueba una frase más larga o combina letras, números y símbolos.");
      tbSignupPasswordFeedback({submitted:true, server:detail});
      return;
    }
    return showAuth(true, tbFriendlyAuthError(error));
  }

  const user = data?.user || null;
  const session = data?.session || null;

  if (!session || !user) {
    setAuthMode("signin", tbAuthText("Compte cree. Verifie ton email puis connecte-toi.", "Account created. Check your email, then sign in.", "Cuenta creada. Revisa tu correo y después inicia sesión."));
    return;
  }

  // The authenticated SIGNED_IN event owns initialization for session-bearing signups too.
  tbSetAuthMessage(tbAuthText("Compte cree. Initialisation...", "Account created. Initializing...", "Cuenta creada. Preparando la aplicación…"), "success");
}

async function resetPassword() {
  const { email } = tbAuthValues();
  if (!email) return showAuth(true, tbAuthText("Email requis pour reinitialiser le mot de passe.", "Email is required to reset your password.", "Necesitas indicar tu correo para restablecer la contraseña."));
  if (!tbIsValidAuthEmail(email)) return showAuth(true, tbAuthText("Adresse email invalide.", "Invalid email address.", "La dirección de correo electrónico no es válida."));
  try {
    const redirectTo = tbAuthWebRedirectUrl();
    tbSetAuthBusy(true);
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo });
    tbSetAuthBusy(false);
    if (error) {
      tbAuthLogError("resetPassword", error, { emailDomain: email.split("@")[1] || "", emailLength: email.length });
      return showAuth(true, tbFriendlyAuthError(error));
    }
    tbSetAuthMessage(tbAuthText("Email de reinitialisation envoye. Verifie ta boite mail.", "Password reset email sent. Check your inbox.", "Te hemos enviado el correo de restablecimiento. Revisa tu bandeja de entrada."), "success");
  } catch (e) {
    tbSetAuthBusy(false);
    showAuth(true, tbFriendlyAuthError(e));
  }
}

async function signInWithProvider(provider) {
  try {
    tbSetAuthBusy(true);
    if (tbAuthIsNativeApp()) {
      const Browser = tbAuthGetCapacitorPlugin("Browser");
      const { data, error } = await sb.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: await tbMobileAuthRedirectUrl(),
          skipBrowserRedirect: true,
          queryParams: { prompt: "select_account" },
        },
      });
      if (error) {
        tbAuthLogError("signInWithProvider:native", error, { provider: String(provider || "") });
        tbSetAuthBusy(false);
        return showAuth(true, tbFriendlyAuthError(error));
      }
      if (!data?.url) {
        tbSetAuthBusy(false);
        return showAuth(true, tbAuthText("Lien Google indisponible. Reessaie.", "Google sign-in link unavailable. Try again.", "El enlace de acceso con Google no está disponible. Vuelve a intentarlo."));
      }
      sessionStorage.setItem("tb_oauth_provider", String(provider || ""));
      tbSetAuthMessage(tbAuthText("Ouverture de Google...", "Opening Google...", "Abriendo Google…"));
      if (Browser && typeof Browser.open === "function") await Browser.open({ url: data.url });
      else window.open(data.url, "_system");
      tbSetAuthBusy(false);
      return;
    }
    const redirectTo = tbAuthWebRedirectUrl();
    sessionStorage.setItem("tb_oauth_provider", String(provider || ""));
    const { error } = await sb.auth.signInWithOAuth({ provider, options: { redirectTo } });
    tbSetAuthBusy(false);
    if (error) {
      tbAuthLogError("signInWithProvider", error, { provider: String(provider || "") });
      tbSetAuthBusy(false);
      return showAuth(true, tbFriendlyAuthError(error));
    }
  } catch (e) {
    tbSetAuthBusy(false);
    showAuth(true, tbFriendlyAuthError(e));
  }
}

try { tbInitMobileOAuthListener(); } catch (_) {}

async function signOut() {
  await sb.auth.signOut();
  sbUser = null;
  window.sbUser = null;

  try {
    if (window.state) {
      state.wallets = [];
      state.transactions = [];
      state.allocations = [];
      state.periods = [];
      state.budgetSegments = [];
    }
  } catch (_) {}

  setAuthMode("signin", tbAuthText("Deconnecte.", "Signed out.", "Sesión cerrada."));
  try { if (typeof window.tbClearAllNotifications === "function") window.tbClearAllNotifications(); } catch (_) {}
  showAuth(true);
}
