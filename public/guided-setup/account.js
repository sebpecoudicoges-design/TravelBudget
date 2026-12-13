import { mountCurrencyCombobox } from './currency-combobox.js';
import { accountQuestions, normalizePhone, validBirthDate } from './account-questions.js';
import { mountPhonePicker } from './phone-picker.js';
import { loadRealStartStyles } from './real-start.js';

const errors = {
  threshold: ["Saisis un seuil positif dans la devise affichée.", "Enter a positive threshold in the currency shown."],
  fx: ["Taux de change indisponible. Le seuil n’a pas été modifié.", "Exchange rate unavailable. Your threshold has not changed."],
  storage: ["Le seuil n’a pas pu être enregistré sur cet appareil.", "The threshold could not be saved on this device."],
  session: ["Session modifiée. Reconnecte-toi.", "Your session changed. Sign in again."],
  offline: ["Réglages indisponibles. Réessaie en ligne.", "Settings are unavailable. Try again when online."],
  invalid: ["Vérifie la devise, le format international du numéro et la date de naissance.", "Check the currency, international phone number and date of birth."],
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
  const [prefs, profile] = await Promise.all([
    sb.from(tables.settings).select('base_currency,birth_date').eq('user_id', accountId).single(),
    sb.from(tables.profiles).select('whatsapp_phone_e164').eq('id', accountId).single(),
  ]);
  if (prefs.error || profile.error || !prefs.data || !profile.data) throw new Error('offline');
  return {
    email: user.email || '',
    baseCurrency: String(prefs.data.base_currency || 'EUR').toUpperCase(),
    birthDate: prefs.data.birth_date || '',
    phone: profile.data.whatsapp_phone_e164 || '',
  };
}

async function saveGuidedAccount(sb, tables, accountId, initial, draft) {
  const baseCurrency = String(draft.baseCurrency || '').toUpperCase();
  const birthDate = draft.birthDate || '';
  const phone = normalizePhone(draft.phone);
  if (!/^[A-Z]{3}$/.test(baseCurrency) || (phone && !/^\+[1-9]\d{6,14}$/.test(phone)) || !validBirthDate(birthDate)) {
    throw new Error('invalid');
  }
  const current = await readGuidedAccount(sb, tables, accountId);
  if (['baseCurrency', 'birthDate', 'phone'].some(key => current[key] !== initial[key])) {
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
  if (phone !== current.phone) {
    const result = await sb.from(tables.profiles).update({ whatsapp_phone_e164: phone || null }).eq('id', accountId).select('whatsapp_phone_e164').single();
    if (result.error || !result.data) throw new Error('phone');
  }
  const verified = changed || phone !== current.phone ? await readGuidedAccount(sb, tables, accountId) : current;
  if (verified.baseCurrency !== baseCurrency || verified.birthDate !== birthDate || verified.phone !== phone) {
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
    <div class="tb-start-brand"><img src="${new URL('../pwa-icon-192.png',import.meta.url).href}" width="34" height="34" alt=""><span>What’s Left</span></div>
    <div class="tb-account-quiz-meta"><span class="tb-start-kicker">${t("Premiers pas · 1/4", "First steps · 1/4")}</span></div>

    <h2 id="tb-guided-account-title" tabindex="-1">${q.group}</h2>
    <p class="muted" id="tb-quiz-hint"></p>
    <form hidden novalidate>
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
      <details class="tb-setup-disclosure" data-account-options>
        <summary>${t("Réglages facultatifs", "Optional settings")}</summary>
      <div class="tb-quiz-field"><label class="field" for="tb-guided-phone">${q.fields[2]}</label><div class="tb-phone-picker" data-phone-picker><input id="tb-guided-phone" name="phone" type="tel" autocomplete="tel-national" inputmode="tel" maxlength="28" aria-describedby="tb-optional-phone tb-phone-error"></div><p id="tb-phone-error" role="status"></p><p class="muted tb-optional-help" id="tb-optional-phone">${q.hints[2]}</p></div>
      <div class="tb-quiz-field" ><label class="field">${q.fields[3]}<input name="birth" type="date" autocomplete="bday" aria-describedby="tb-optional-birth"></label><p class="muted tb-optional-help" id="tb-optional-birth">${q.hints[3]}</p></div>
      <div class="tb-quiz-field" >
        <label class="field">${q.fields[4]}
          <span class="tb-settings-threshold-input"><input name="threshold" type="number" min="1" step="1" aria-describedby="tb-optional-threshold tb-guided-threshold-unit"><span id="tb-guided-threshold-unit"></span></span>
        </label><p class="muted tb-optional-help" id="tb-optional-threshold">${q.hints[4]}</p>
        <p class="muted" data-threshold-fx hidden>${q.fxNote}</p>
      </div>
      </details>
      <div class="tb-quiz-actions">
        <button class="btn primary" type="submit">${q.save}</button>
      </div>
    </form>
    <p data-setup-status role="status">${t("Chargement de tes réglages…", "Loading your settings…")}</p>
    <button class="btn tb-quiz-close" type="button" data-setup-close>${t("Fermer", "Close")}</button>`;
  document.body.append(dialog);
  const status = dialog.querySelector('[data-setup-status]');
  const form = dialog.querySelector('form');
  const close = dialog.querySelector('[data-setup-close]');
  close.onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.showModal();
  try {
    const initial = await readGuidedAccount(sb, tables, uid);
    if (!dialog.isConnected || getUid() !== uid) return;
    dialog.querySelector('[data-account-email]').textContent = initial.email || '—';
    const phoneInput = form.elements.phone;
    const phoneStatus = form.querySelector('#tb-phone-error');
    const phonePicker = mountPhonePicker({root:form.querySelector('[data-phone-picker]'), input:phoneInput, initial:initial.phone, language});
    form.querySelector('[data-phone-picker]').addEventListener('input', () => {
      phoneStatus.textContent = '';
      phoneInput.removeAttribute('aria-invalid');
    });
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
    const submit = form.querySelector('button[type="submit"]');
    const options = form.querySelector('[data-account-options]');
    const heading = dialog.querySelector('h2');
    let saving = false;
    form.hidden = false;
    heading.textContent = q.titles[1];
    dialog.querySelector('#tb-quiz-hint').textContent = q.hints[1];
    heading.focus({preventScroll:true});
    onReady?.();
    dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (saving || getUid() !== uid) return;
      if (!picker.confirm()) return;
      const phone = phonePicker.value();
      if (phone && !/^\+[1-9]\d{6,14}$/.test(phone)) {
        phoneStatus.textContent = phonePicker.invalid;
        options.open = true;
        phoneInput.setAttribute('aria-invalid','true');
        phoneInput.focus();
        return;
      }
      if (form.elements.birth.validity.badInput || !validBirthDate(form.elements.birth.value)) {
        status.textContent = q.invalidDate;
        options.open = true;
        form.elements.birth.focus();
        return;
      }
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
          baseCurrency: picker.currency(), birthDate: form.elements.birth.value, phone,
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
