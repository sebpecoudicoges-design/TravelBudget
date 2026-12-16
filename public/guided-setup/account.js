import { mountCurrencyCombobox } from './currency-combobox.js';
import { accountQuestions, validBirthDate } from './account-questions.js';
import { loadRealStartStyles, keepGuidedDialogInViewport } from './real-start.js';

const errors = {
  threshold: ["Saisis un seuil positif dans la devise affichée.", "Enter a positive threshold in the currency shown."],
  fx: ["Taux de change indisponible. Le seuil n’a pas été modifié.", "Exchange rate unavailable. Your threshold has not changed."],
  storage: ["Le seuil n’a pas pu être enregistré sur cet appareil.", "The threshold could not be saved on this device."],
  session: ["Session modifiée. Reconnecte-toi.", "Your session changed. Sign in again."],
  offline: ["Réglages indisponibles. Réessaie en ligne.", "Settings are unavailable. Try again when online."],
  invalid: ["Vérifie la devise et la date de naissance.", "Check the currency and date of birth."],
  stale: ["Les réglages ont changé. Relance le guide pour revoir les valeurs actuelles.", "These settings changed. Restart the guide to review the current values."],
  prefs: ["Les préférences n’ont pas pu être confirmées. Relance le guide avant de réessayer.", "Your preferences could not be confirmed. Restart the guide before trying again."],
  phone: ["Le numéro n’a pas pu être confirmé. Les préférences précédentes ont peut-être été enregistrées.", "The number could not be confirmed. Your other preferences may already be saved."],
  verify: ["Les valeurs enregistrées n’ont pas pu être confirmées. Relance le guide.", "The saved values could not be confirmed. Restart the guide."],
  unknown: ["Réglages non confirmés. Réessaie.", "Settings could not be confirmed. Try again."],
};

async function readGuidedAccount(sb, tables, accountId) {
  const auth = await sb.auth.getUser();
  const user = auth.data?.user;
  if (auth.error || !accountId || user?.id !== accountId) throw new Error('session');
  const prefs = await sb.from(tables.settings).select('base_currency,birth_date').eq('user_id', accountId).single();
  if (prefs.error || !prefs.data) throw new Error('offline');
  return {
    email: user.email || '',
    baseCurrency: String(prefs.data.base_currency || 'EUR').toUpperCase(),
    birthDate: prefs.data.birth_date || '',
    firstName: String(user.user_metadata?.first_name || ''),
  };
}

async function saveGuidedAccount(sb, tables, accountId, initial, draft) {
  const baseCurrency = String(draft.baseCurrency || '').toUpperCase();
  const birthDate = draft.birthDate || '';
  const firstName = String(draft.firstName || '').trim();
  if (!/^[A-Z]{3}$/.test(baseCurrency) || firstName.length>80 || !birthDate || !validBirthDate(birthDate)) {
    throw new Error('invalid');
  }
  const current = await readGuidedAccount(sb, tables, accountId);
  if (['baseCurrency', 'birthDate', 'firstName'].some(key => current[key] !== initial[key] && current[key] !== {baseCurrency,birthDate,firstName}[key])) {
    throw new Error('stale');
  }
  const update = {};
  if (baseCurrency !== current.baseCurrency) update.base_currency = baseCurrency;
  if (birthDate !== current.birthDate) update.birth_date = birthDate || null;
  const changed = Object.keys(update).length > 0;
  if (changed) {
    const result = await sb.from(tables.settings).update(update).eq('user_id', accountId).select('base_currency,birth_date').single();
    if (result.error || !result.data) throw new Error('prefs');
  }
  if (firstName !== current.firstName) {
    const result = await sb.auth.updateUser({data:{first_name:firstName}});
    if (result.error || result.data?.user?.id!==accountId) throw new Error('prefs');
  }
  const verified = changed || firstName !== current.firstName ? await readGuidedAccount(sb, tables, accountId) : current;
  if (verified.baseCurrency !== baseCurrency || verified.birthDate !== birthDate || verified.firstName !== firstName) {
    throw new Error('verify');
  }
  return verified;
}

export async function openGuidedAccount({ uid, getUid, sb, tables, currencies, onSave, nextStep, onReady, language, thresholdKey = "travelbudget_cashflow_threshold_eur_v1", fx }) {
  if (!uid || getUid() !== uid || document.querySelector('.tb-guided-account')) return;
  const english = language === 'en';
  const es = language === "es" ? (await import("./account.es.js")).default : null;
  if (getUid() !== uid || document.querySelector(".tb-guided-account")) return;
  const t = (fr, en) => es?.[en] ?? (english ? en : fr);
  const message = error => t(...(Object.hasOwn(errors, error?.message) ? errors[error.message] : errors.unknown));
  loadRealStartStyles();
  const dialog = document.createElement('dialog');
  dialog.setAttribute('closedby', 'closerequest');
  dialog.className = 'card tb-guided-account';
  dialog.id = 'tb-guided-account-quiz';
  dialog.setAttribute('aria-labelledby', 'tb-guided-account-title');
  const q = accountQuestions(language);
  dialog.innerHTML = `
    <div class="tb-guided-account-body">
    <div class="tb-start-brand"><img src="${new URL('../pwa-icon-192.png',import.meta.url).href}" width="34" height="34" alt=""><span>What’s Left</span></div>
    <div class="tb-account-quiz-meta"><span class="tb-start-kicker">${t("Premiers pas · 1/4", "First steps · 1/4")}</span></div>

    <h2 id="tb-guided-account-title" tabindex="-1">${q.group}</h2>
    <p class="muted" id="tb-quiz-hint"></p>
    <form id="tb-guided-account-form" hidden novalidate>
      <p class="muted"><span>${q.fields[0]} :</span> <strong data-account-email></strong></p>
      <div class="tb-quiz-field" >
        <label class="field" for="tb-quiz-currency">${q.fields[1]}</label>
        <div class="tb-currency-combobox">
          <div class="tb-currency-query">
            <input id="tb-quiz-currency" type="text" role="combobox" aria-controls="tb-quiz-currency-options" aria-expanded="false" aria-autocomplete="list" aria-describedby="tb-quiz-hint" autocomplete="off" spellcheck="false" placeholder="${q.currencyPlaceholder}">
            <span aria-hidden="true">⌄</span>
          </div>
          <ul id="tb-quiz-currency-options" role="listbox" aria-label="${q.fields[1]}" hidden></ul>
          <p data-quiz-currency-status role="status"></p>
        </div>
      </div>
      <div class="tb-quiz-field"><label class="field">${language==="es"?"Nombre (opcional)":t("Prénom (facultatif)", "First name (optional)")}<input name="firstName" autocomplete="given-name" maxlength="80"></label></div>
      <div class="tb-quiz-field"><label class="field">${language==="es"?"Fecha de nacimiento":t("Date de naissance", "Date of birth")}<input name="birth" type="date" required autocomplete="bday" aria-describedby="tb-guided-birth-error"></label><p id="tb-guided-birth-error" class="tb-guided-inline-error" role="alert"></p></div>
      <div class="tb-quiz-field" >
        <label class="field">${q.fields[4]}
          <span class="tb-settings-threshold-input"><input name="threshold" type="number" min="1" step="1" aria-describedby="tb-optional-threshold tb-guided-threshold-unit"><span id="tb-guided-threshold-unit"></span></span>
        </label><p class="muted tb-optional-help" id="tb-optional-threshold">${q.hints[4]}</p>
        <p class="muted" data-threshold-fx hidden>${q.fxNote}</p>
      </div>
    </form>
    </div>
    <div class="tb-guided-account-footer">
      <p data-setup-status role="status">${t("Chargement de tes réglages…", "Loading your settings…")}</p>
      <div class="tb-quiz-actions">
        <button class="btn primary" type="submit" form="tb-guided-account-form" hidden>${q.save}</button>
        <button class="btn tb-quiz-close" type="button" data-setup-close>${t("Fermer", "Close")}</button>
      </div>
    </div>`;
  document.body.append(dialog);
  const status = dialog.querySelector('[data-setup-status]');
  const form = dialog.querySelector('form');
  const close = dialog.querySelector('[data-setup-close]');
  close.onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  keepGuidedDialogInViewport(dialog);
  dialog.showModal();
  try {
    const initial = await readGuidedAccount(sb, tables, uid);
    if (!dialog.isConnected || getUid() !== uid) return;
    dialog.querySelector('[data-account-email]').textContent = initial.email || '—';
    form.elements.firstName.value = initial.firstName;
    form.elements.birth.value = initial.birthDate;
    const field = form.elements.threshold;
    const unit = form.querySelector('#tb-guided-threshold-unit');
    const fxNote = form.querySelector('[data-threshold-fx]');
    const readThreshold = () => { try { return localStorage.getItem(thresholdKey); } catch { return null; } };
    const original = readThreshold();
    const reference = Number(original) > 0 ? Number(original) : 500;
    const format = value => Number.isFinite(value) && value > 0 ? String(Math.max(1, Math.round(value))) : '';
    let shown = '';
    function updateThreshold(nextCurrency) {
      const changed = field.value !== shown;
      const next = changed ? format(fx?.(Number(field.value), unit.textContent, nextCurrency)) : '';
      if (changed && !next) {
        fxNote.hidden = unit.textContent === nextCurrency;
        return; // No FX: do not relabel an unconverted amount.
      }
      unit.textContent = nextCurrency;
      shown = format(fx?.(reference, 'EUR', nextCurrency));
      field.value = changed ? next : shown;
      fxNote.hidden = !!field.value;
    }
    const picker = mountCurrencyCombobox({
      input:form.querySelector('#tb-quiz-currency'),
      list:form.querySelector('#tb-quiz-currency-options'),
      status:form.querySelector('[data-quiz-currency-status]'),
      codes:[initial.baseCurrency,...(currencies || ['EUR','AUD','NZD','USD']), 'XPF'],
      initial:initial.baseCurrency, language, noResults:q.empty, chooseResult:q.select, onChange:updateThreshold
    });
    updateThreshold(picker.currency());
    const submit = dialog.querySelector('button[type="submit"]');
    const heading = dialog.querySelector('h2');
    const birthField = form.elements.birth;
    const birthError = form.querySelector('#tb-guided-birth-error');
    birthField.addEventListener('input', () => {
      birthError.textContent = '';
      birthField.removeAttribute('aria-invalid');
    });
    let saving = false;
    status.textContent = '';
    form.hidden = submit.hidden = false;
    heading.textContent = q.titles[1];
    dialog.querySelector('#tb-quiz-hint').textContent = q.hints[1];
    heading.focus({preventScroll:true});
    onReady?.();
    dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (saving || getUid() !== uid) return;
      if (!birthField.value || birthField.validity.badInput || !validBirthDate(birthField.value)) {
        birthField.setAttribute('aria-invalid', 'true');
        birthError.textContent = q.invalidDate;
        birthField.focus();
        return;
      }
      if (!picker.confirm()) return;
      saving = close.disabled = submit.disabled = true;
      status.textContent = t("Enregistrement…", "Saving…");
      try {
        let nextThreshold = null;
        if (field.validity.badInput || (field.value.trim() && field.value !== shown)) {
          if (readThreshold() !== original) throw new Error('stale');
          const amount = Number(field.value);
          if (!Number.isFinite(amount) || amount <= 0) throw new Error('threshold');
          const eur = fx?.(amount, unit.textContent, 'EUR');
          if (!Number.isFinite(eur) || eur <= 0) throw new Error('fx');
          nextThreshold = String(Math.max(1, Math.round(eur)));
        }
        const saved = await saveGuidedAccount(sb, tables, uid, initial, {
          baseCurrency: picker.currency(), birthDate: form.elements.birth.value, firstName: form.elements.firstName.value,
        });
        if (!dialog.isConnected || getUid() !== uid) return;
        if (nextThreshold !== null) {
          if (readThreshold() !== original) throw new Error('stale');
          try { localStorage.setItem(thresholdKey, nextThreshold); } catch { throw new Error('storage'); }
        }
        onSave(saved);
        dialog.close();
        nextStep?.();
      } catch (error) {
        status.textContent = message(error);
      } finally {
        saving = close.disabled = submit.disabled = false;
      }
    };
  } catch (error) {
    status.textContent = message(error);
  }
}
