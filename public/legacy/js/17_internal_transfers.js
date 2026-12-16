(function () {
  'use strict';

  function t(k, vars) {
    try { return window.tbT ? window.tbT(k, vars) : k; } catch (_) { return k; }
  }
  function txt(fr, en) {
    try { return (typeof window.tbGetLang === 'function' && window.tbGetLang() === 'en') ? en : fr; }
    catch (_) { return fr; }
  }

  function esc(v) {
    try { return escapeHTML(String(v ?? '')); }
    catch (_) {
      return String(v ?? '').replace(/[&<>'"]/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
      }[c]));
    }
  }

  function client() {
    try { if (typeof sb !== 'undefined' && sb?.rpc) return sb; } catch (_) {}
    try { if (window.sb?.rpc) return window.sb; } catch (_) {}
    return null;
  }

  function wallets() {
    return Array.isArray(window.state?.wallets) ? window.state.wallets.filter(w => w?.archived !== true) : [];
  }

  function categories() {
    try { return typeof getCategories === 'function' ? getCategories() : []; }
    catch (_) { return []; }
  }

  function subcategories(category) {
    try { return typeof getCategorySubcategories === 'function' ? getCategorySubcategories(category) : []; }
    catch (_) { return []; }
  }

  function todayISO() {
    try { return toLocalISODate(new Date()); }
    catch (_) { return new Date().toISOString().slice(0, 10); }
  }

  function findWallet(id) {
    return wallets().find(w => String(w.id) === String(id)) || null;
  }

  function ensureStyles() {
    if (document.getElementById('tb-internal-transfer-style')) return;
    const st = document.createElement('style');
    st.id = 'tb-internal-transfer-style';
    st.textContent = `
      .tb-it-backdrop{position:fixed;inset:0;background:rgba(0,0,0,.58);z-index:10020;display:flex;align-items:center;justify-content:center;padding:18px;}
      .tb-it-modal{width:min(760px,96vw);max-height:92vh;overflow:auto;border-radius:24px;background:var(--panel,#fff);box-shadow:0 28px 90px rgba(0,0,0,.38);padding:18px;color:var(--text,#111);}
      .tb-it-details{box-sizing:border-box;border:1px solid var(--tb-line,var(--border));max-height:calc(100dvh - 24px);margin:auto;}
      .tb-it-details::backdrop{background:rgba(0,0,0,.58);}
      .tb-it-details [hidden]{display:none!important;}
      .tb-it-details [role="alert"]:empty{display:none;}
      .tb-it-details [role="alert"]{color:var(--tb-danger,var(--text));}
      .tb-it-modal h3{margin:0 0 6px;font-size:22px;}
      .tb-it-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:14px;}
      .tb-it-grid .field{min-width:0;}
      .tb-it-wide{grid-column:1/-1;}
      .tb-it-preview{margin-top:12px;border:1px solid rgba(148,163,184,.22);border-radius:18px;padding:12px;background:rgba(148,163,184,.08);font-size:13px;line-height:1.45;}
      .tb-it-actions{display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap;margin-top:16px;}
      .tb-it-msg{display:none;margin-top:12px;border:1px solid rgba(245,158,11,.35);background:rgba(245,158,11,.12);border-radius:14px;padding:10px;font-weight:700;font-size:13px;}
      @media(max-width:720px){.tb-it-grid{grid-template-columns:1fr;}.tb-it-wide{grid-column:auto;}}
    `;
    document.head.appendChild(st);
  }

  function walletOptions(selectedId) {
    return wallets().map(w => {
      const cur = String(w.currency || '').toUpperCase();
      const sel = String(w.id) === String(selectedId || '') ? ' selected' : '';
      return `<option value="${esc(w.id)}"${sel}>${esc(w.name || 'Wallet')} (${esc(cur)})</option>`;
    }).join('');
  }

  function categoryOptions(selected) {
  const cats = categories();
  const wanted = String(selected || '').trim().toLowerCase();

  return cats.map(c => {
    const sel = String(c || '').trim().toLowerCase() === wanted ? ' selected' : '';
    return `<option value="${esc(c)}"${sel}>${esc(c)}</option>`;
  }).join('');
}

function pickDefaultCategory(name, fallback) {
  const cats = categories();
  const wanted = String(name || '').trim().toLowerCase();
  const fb = String(fallback || '').trim().toLowerCase();

  return (
    cats.find(c => String(c || '').trim().toLowerCase() === wanted)
    || cats.find(c => String(c || '').trim().toLowerCase() === fb)
    || cats[0]
    || fallback
    || 'Autre'
  );
}

  function subcategoryOptions(category, selected) {
    const rows = subcategories(category);
    const out = [`<option value="">${esc(txt('Aucune', 'None'))}</option>`];
    rows.forEach(row => {
      const name = String(row?.name || '').trim();
      if (!name) return;
      const sel = name === String(selected || '') ? ' selected' : '';
      out.push(`<option value="${esc(name)}"${sel}>${esc(name)}</option>`);
    });
    return out.join('');
  }

  function setMessage(msg) {
    const el = document.getElementById('tb-it-msg');
    if (!el) return;
    el.textContent = String(msg || '');
    el.style.display = msg ? 'block' : 'none';
  }

  function refreshSubcategories() {
    const cat = document.getElementById('tb-it-category')?.value || '';
    const sub = document.getElementById('tb-it-subcategory');
    if (sub) sub.innerHTML = subcategoryOptions(cat, sub.value);
    refreshPreview();
  }

  function refreshPreview() {
    const fromId = document.getElementById('tb-it-from-wallet')?.value || '';
    const toId = document.getElementById('tb-it-to-wallet')?.value || '';
    const fromAmount = Number(document.getElementById('tb-it-from-amount')?.value || 0);
    const toAmount = Number(document.getElementById('tb-it-to-amount')?.value || 0);
    const fee = !!document.getElementById('tb-it-create-fee')?.checked;

    const fromW = findWallet(fromId);
    const toW = findWallet(toId);
    const box = document.getElementById('tb-it-preview');
    if (!box) return;

    box.innerHTML = `
      <strong>${esc(txt('Aperçu', 'Preview'))}</strong><br>
      1. ${esc(txt('Sortie wallet', 'Wallet out'))} : ${esc(fromW?.name || txt('Wallet source', 'Source wallet'))} — ${fromAmount || 0} ${esc(fromW?.currency || '')}, ${esc(txt('hors budget, impact wallet.', 'out of budget, wallet impact.'))}<br>
      2. ${esc(txt('Entrée wallet', 'Wallet in'))} : ${esc(toW?.name || txt('Wallet destination', 'Destination wallet'))} — ${toAmount || 0} ${esc(toW?.currency || '')}, ${esc(txt('hors budget, impact wallet.', 'out of budget, wallet impact.'))}<br>
      3. ${esc(txt('Frais estimés', 'Estimated fee'))} : ${esc(fee ? txt('créés automatiquement si écart positif, inclus budget, sans impact wallet.', 'created automatically when the difference is positive, included in budget, no wallet impact.') : txt('désactivés.', 'disabled.'))}
    `;
  }

  function closeModal() {
    document.getElementById('tb-internal-transfer-modal')?.remove();
  }

  async function saveTransfer() {
    setMessage('');

    const c = client();
    if (!c) {
      setMessage(txt('Supabase indisponible.', 'Supabase unavailable.'));
      return;
    }

const fromW = findWallet(document.getElementById('tb-it-from-wallet')?.value || '');
const toW = findWallet(document.getElementById('tb-it-to-wallet')?.value || '');

const feeFxRate = (
  fromW && toW && String(fromW.currency || '').toUpperCase() !== String(toW.currency || '').toUpperCase()
    && typeof window.fxRate === 'function'
)
  ? window.fxRate(
      String(toW.currency || '').toUpperCase(),
      String(fromW.currency || '').toUpperCase()
    )
  : null;

    const payload = {
      p_from_wallet_id: document.getElementById('tb-it-from-wallet')?.value || null,
      p_to_wallet_id: document.getElementById('tb-it-to-wallet')?.value || null,
      p_from_amount: Number(document.getElementById('tb-it-from-amount')?.value || 0),
      p_to_amount: Number(document.getElementById('tb-it-to-amount')?.value || 0),
      p_transfer_date: document.getElementById('tb-it-date')?.value || todayISO(),
      p_category: document.getElementById('tb-it-category')?.value || '',
      p_subcategory: document.getElementById('tb-it-subcategory')?.value || null,
      p_label: document.getElementById('tb-it-label')?.value || t('transactions.action.internal_transfer'),
      p_note: document.getElementById('tb-it-note')?.value || null,
      p_create_fee: !!document.getElementById('tb-it-create-fee')?.checked,
      p_fee_category: document.getElementById('tb-it-fee-category')?.value || 'Frais bancaires',
      p_fee_subcategory: document.getElementById('tb-it-fee-subcategory')?.value || 'Change / transfert',
      p_fee_fx_rate: feeFxRate,
      p_fee_fx_source: feeFxRate ? 'frontend_fxRate' : null,
    };

    if (!payload.p_from_wallet_id || !payload.p_to_wallet_id) return setMessage(txt('Choisis les deux wallets.', 'Choose both wallets.'));
    if (payload.p_from_wallet_id === payload.p_to_wallet_id) return setMessage(txt('Les deux wallets doivent être différents.', 'The two wallets must be different.'));
    if (!(payload.p_from_amount > 0) || !(payload.p_to_amount > 0)) return setMessage(txt('Les deux montants doivent être positifs.', 'Both amounts must be positive.'));
    if (!payload.p_category) return setMessage(txt('Choisis une catégorie.', 'Choose a category.'));

    const btn = document.getElementById('tb-it-save');
    if (btn) btn.disabled = true;

    try {
      const { error } = await c.rpc('create_wallet_transfer_v1', payload);
      if (error) throw error;

      closeModal();

      if (typeof window.tbAfterMutationRefresh === 'function') {
        await window.tbAfterMutationRefresh('wallet_transfer:create');
      } else if (typeof refreshFromServer === 'function') {
        await refreshFromServer();
      }

      if (typeof renderTransactions === 'function') renderTransactions();
      if (typeof renderAll === 'function') renderAll();
    } catch (e) {
      const msg = typeof normalizeSbError === 'function'
        ? normalizeSbError(e)
        : (e?.message || String(e));
      console.warn('[TB][internal-transfer]', e);
      setMessage(msg);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  window.tbOpenInternalTransferModal = function tbOpenInternalTransferModal() {
    ensureStyles();

    const ws = wallets();
    if (ws.length < 2) {
      alert(txt('Il faut au moins deux wallets pour créer un mouvement interne.', 'You need at least two wallets to create an internal transfer.'));
      return;
    }

    const defaultTransferCategory = pickDefaultCategory('Mouvement interne', 'Autre');
    const defaultFeeCategory = pickDefaultCategory('Frais Bancaire', 'Frais bancaires');
    const defaultFeeSubcategory = 'Frais Bancaire';
    const fromId = ws[0]?.id || '';
    const toId = ws.find(w => String(w.id) !== String(fromId))?.id || ws[1]?.id || '';

    const wrap = document.createElement('div');
    wrap.id = 'tb-internal-transfer-modal';
    wrap.className = 'tb-it-backdrop';
    wrap.onclick = (e) => { if (e.target === wrap) closeModal(); };

    wrap.innerHTML = `
      <div class="tb-it-modal" role="dialog" aria-modal="true">
        <h3>↔ ${esc(t('transactions.action.internal_transfer'))}</h3>
        <div class="muted">
          ${esc(txt('Crée automatiquement une sortie wallet, une entrée wallet, et une ligne de frais estimés optionnelle.', 'Automatically creates a wallet out transaction, a wallet in transaction, and an optional estimated fee line.'))}
        </div>

        <div class="tb-it-grid">
          <div class="field">
            <label>${esc(txt('Wallet source', 'Source wallet'))}</label>
            <select id="tb-it-from-wallet">${walletOptions(fromId)}</select>
          </div>

          <div class="field">
            <label>${esc(txt('Wallet destination', 'Destination wallet'))}</label>
            <select id="tb-it-to-wallet">${walletOptions(toId)}</select>
          </div>

          <div class="field">
            <label>${esc(txt('Montant sorti', 'Amount sent'))}</label>
            <input id="tb-it-from-amount" type="number" step="0.01" min="0" placeholder="0.00" />
          </div>

          <div class="field">
            <label>${esc(txt('Montant reçu', 'Amount received'))}</label>
            <input id="tb-it-to-amount" type="number" step="0.01" min="0" placeholder="0.00" />
          </div>

          <div class="field">
            <label>${esc(txt('Date', 'Date'))}</label>
            <input id="tb-it-date" type="date" value="${esc(todayISO())}" />
          </div>

          <div class="field">
            <label>${esc(txt('Catégorie', 'Category'))}</label>
            <select id="tb-it-category">${categoryOptions(defaultTransferCategory)}</select>
          </div>

          <div class="field">
            <label>${esc(txt('Sous-catégorie', 'Subcategory'))}</label>
            <select id="tb-it-subcategory">${subcategoryOptions(defaultTransferCategory, '')}</select>
          </div>

          <div class="field">
            <label>${esc(txt('Créer frais estimés', 'Create estimated fee'))}</label>
            <input id="tb-it-create-fee" type="checkbox" checked />
          </div>

          <div class="field">
            <label>${esc(txt('Catégorie frais', 'Fee category'))}</label>
            <select id="tb-it-fee-category">${categoryOptions(defaultFeeCategory)}</select>
          </div>

          <div class="field">
            <label>${esc(txt('Sous-catégorie frais', 'Fee subcategory'))}</label>
            <select id="tb-it-fee-subcategory">${subcategoryOptions(defaultFeeCategory, defaultFeeSubcategory)}</select>
          </div>

          <div class="field tb-it-wide">
            <label>${esc(txt('Libellé', 'Label'))}</label>
            <input id="tb-it-label" type="text" value="${esc(t('transactions.action.internal_transfer'))}" />
          </div>

          <div class="field tb-it-wide">
            <label>${esc(txt('Note', 'Note'))}</label>
            <input id="tb-it-note" type="text" placeholder="${esc(txt('Optionnel', 'Optional'))}" />
          </div>
        </div>

        <div id="tb-it-preview" class="tb-it-preview"></div>
        <div id="tb-it-msg" class="tb-it-msg"></div>

        <div class="tb-it-actions">
          <button class="btn" type="button" id="tb-it-cancel">${esc(txt('Annuler', 'Cancel'))}</button>
          <button class="btn primary" type="button" id="tb-it-save">${esc(txt('Créer le mouvement', 'Create transfer'))}</button>
        </div>
      </div>
    `;

    document.body.appendChild(wrap);

    [
      'tb-it-from-wallet',
      'tb-it-to-wallet',
      'tb-it-from-amount',
      'tb-it-to-amount',
      'tb-it-create-fee'
    ].forEach(id => {
      document.getElementById(id)?.addEventListener('input', refreshPreview);
      document.getElementById(id)?.addEventListener('change', refreshPreview);
    });

    document.getElementById('tb-it-category')?.addEventListener('change', refreshSubcategories);
    document.getElementById('tb-it-fee-category')?.addEventListener('change', () => {
  const cat = document.getElementById('tb-it-fee-category')?.value || '';
  const sub = document.getElementById('tb-it-fee-subcategory');
  if (sub) sub.innerHTML = subcategoryOptions(cat, sub.value);
});
    document.getElementById('tb-it-cancel')?.addEventListener('click', closeModal);
    document.getElementById('tb-it-save')?.addEventListener('click', saveTransfer);

    refreshPreview();
  };

  window.openInternalTransferModal = function openInternalTransferModal() {
    return window.tbOpenInternalTransferModal();
  };

  window.TBInternalTransfers = {
    isInternalTransferTx(tx) {
      return !!(tx?.internal_transfer_id || tx?.internalTransferId);
    },
    getInternalTransferLabel(tx) {
      return tx?.label || t('transactions.action.internal_transfer');
    }
  };

  window.tbOpenInternalTransferDetails = async function (id, trigger) {
    const c = client();
    if (!c || document.getElementById('tb-it-details')) return;
    ensureStyles();
    const dialog = document.createElement('dialog');
    dialog.id = 'tb-it-details';
    dialog.className = 'tb-it-modal tb-it-details';
    dialog.setAttribute('aria-labelledby', 'tb-it-details-title');
    dialog.innerHTML = `
      <h3 id="tb-it-details-title">${esc(txt('Transfert interne', 'Internal transfer'))}</h3>
      <div id="tb-it-pair" class="tb-it-preview" aria-live="polite">${esc(txt('Chargement…', 'Loading…'))}</div>
      <form id="tb-it-correction" hidden>
        <div class="tb-it-grid">
          <label class="field"><span id="tb-it-debit-label"></span><input name="debit" type="number" step="0.01" min="0.01" required /></label>
          <label class="field"><span id="tb-it-credit-label"></span><input name="credit" type="number" step="0.01" min="0.01" required /></label>
        </div>
        <p class="tb-it-preview" id="tb-it-quote" aria-live="polite" hidden></p>
        <div class="tb-it-actions"><button type="submit" class="btn primary">${esc(txt('Calculer l’aperçu', 'Calculate preview'))}</button></div>
      </form>
      <p id="tb-it-error" role="alert"></p>
      <div class="tb-it-actions">
        <button type="button" class="btn" data-close autofocus>${esc(txt('Fermer', 'Close'))}</button>
        <button type="button" class="btn primary" data-replace hidden>${esc(txt('Remplacer le transfert', 'Replace transfer'))}</button>
      </div>`;
    document.body.appendChild(dialog);
    const form = dialog.querySelector('form');
    const pair = dialog.querySelector('#tb-it-pair');
    const quote = dialog.querySelector('#tb-it-quote');
    const alertText = dialog.querySelector('[role="alert"]');
    const replace = dialog.querySelector('[data-replace]');
    const submit = form.querySelector('button');
    const debit = form.elements.namedItem('debit');
    const credit = form.elements.namedItem('credit');
    const money = (amount, currency) => typeof window.formatTransactionLedgerAmount === 'function'
      ? window.formatTransactionLedgerAmount(Number(amount), currency, window.tbGetLang?.())
      : Number(amount).toLocaleString(window.tbGetLang?.() || 'fr', { style: 'currency', currency });
    let busy = false;
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.addEventListener('cancel', e => { if (busy) e.preventDefault(); });
    dialog.addEventListener('close', () => { dialog.remove(); trigger?.focus(); });
    dialog.showModal();
    try {
      const { data: transfer, error } = await c.from('wallet_transfers')
        .select('id,from_wallet_id,to_wallet_id,from_amount,to_amount,from_currency,to_currency,fee_enabled,fee_amount,fee_currency,transfer_date,updated_at')
        .eq('id', id).single();
      if (!dialog.open) return;
      if (error || !transfer) throw error || new Error('TRANSFER_UNAVAILABLE');
      if (String(transfer.id) !== String(id)) throw new Error('TRANSFER_UNAVAILABLE');
      const walletName = (wid, fallback) =>
        window.state?.wallets?.find(w => String(w.id) === String(wid))?.name || fallback;
      pair.innerHTML = `<strong>${esc(transfer.transfer_date)}</strong>
        <p>${esc(walletName(transfer.from_wallet_id, txt('Wallet source', 'Source wallet')))} · <strong>−${esc(money(transfer.from_amount, transfer.from_currency))}</strong></p>
        <p>${esc(walletName(transfer.to_wallet_id, txt('Wallet destination', 'Destination wallet')))} · <strong>+${esc(money(transfer.to_amount, transfer.to_currency))}</strong></p>
        <p>${esc(txt('Frais estimés actuels', 'Current estimated fee'))} : ${esc(money(transfer.fee_amount || 0, transfer.fee_currency || transfer.from_currency))}</p>`;
      replace.hidden = false;
      replace.onclick = () => {
        replace.hidden = true;
        form.hidden = false;
        debit.focus();
      };
      debit.value = transfer.from_amount;
      credit.value = transfer.to_amount;
      dialog.querySelector('#tb-it-debit-label').textContent = `${txt('Montant débité', 'Amount debited')} (${transfer.from_currency})`;
      dialog.querySelector('#tb-it-credit-label').textContent = `${txt('Montant reçu', 'Amount received')} (${transfer.to_currency})`;
      let preview = null;
      function invalidate() {
        preview = null;
        quote.hidden = true;
        submit.textContent = txt('Calculer l’aperçu', 'Calculate preview');
      }
      form.addEventListener('input', invalidate);
      form.onsubmit = async (event) => {
        event.preventDefault();
        if (busy) return;
        const from = debit.valueAsNumber;
        const to = credit.valueAsNumber;
        if (from === Number(transfer.from_amount) && to === Number(transfer.to_amount)) {
          alertText.textContent = txt('Aucun montant n’a changé.', 'No amount changed.');
          return;
        }
        if (preview && (preview.from !== from || preview.to !== to)) invalidate();
        const confirmed = !!preview;
        busy = submit.disabled = debit.disabled = credit.disabled = true;
        dialog.querySelector('[data-close]').disabled = true;
        alertText.textContent = '';
        try {
          const { data, error: rpcError } = await c.rpc('correct_wallet_transfer_v1', {
            p_transfer_id: id, p_expected_updated_at: transfer.updated_at,
            p_from_amount: from, p_to_amount: to, p_preview: !confirmed,
            p_expected_fee: preview?.fee ?? null
          });
          if (rpcError) throw rpcError;
          if (confirmed) {
            dialog.close();
            try {
              if (typeof window.tbAfterMutationRefresh === 'function') await window.tbAfterMutationRefresh('wallet_transfer:correct');
              else if (typeof refreshFromServer === 'function') await refreshFromServer();
              if (typeof renderTransactions === 'function') renderTransactions();
              if (typeof renderAll === 'function') renderAll();
            } catch (_) {
              alert(txt('Transfert remplacé. Actualise la page pour voir les nouveaux montants.', 'Transfer replaced. Reload to see the updated amounts.'));
            }
            return;
          }
          if (!data || !Object.hasOwn(data, 'fee')) throw new Error('TRANSFER_UNAVAILABLE');
          preview = { from, to, fee: data.fee };
          const details = data.fee === null ? txt('Frais automatiques désactivés.', 'Automatic fees disabled.')
            : `${txt('Nouveaux frais estimés', 'New estimated fee')} : ${money(data.fee, data.feeCurrency)}`;
          quote.textContent = `−${money(from, transfer.from_currency)} / +${money(to, transfer.to_currency)} · ${details}`;
          quote.hidden = false;
          submit.textContent = txt('Confirmer le remplacement', 'Confirm replacement');
        } catch (e) {
          invalidate();
          const m = String(e?.message || '');
          alertText.textContent = m.includes('TRANSFER_RECONCILED')
            ? txt('Ce transfert est rapproché. Annule le rapprochement avant de le corriger.', 'Undo reconciliation before replacing this transfer.')
            : m.includes('TRANSFER_FX_UNAVAILABLE')
              ? txt('Le taux à la date du transfert manque. Aucun mouvement n’a changé.', 'The exchange rate on the transfer date is unavailable. Nothing was changed.')
              : m.includes('TRANSFER_STALE') || m.includes('TRANSFER_PREVIEW_CHANGED')
                ? txt('Le transfert ou son estimation a changé. Ferme et rouvre le détail avant de réessayer.', 'The transfer or estimate changed. Reopen the details before trying again.')
                : m.includes('TRANSFER_FEE_LINKED')
                  ? txt('La ligne de frais est liée à un autre élément. Le transfert n’a pas été modifié.', 'The fee line is linked to another record. The transfer was not changed.')
                  : txt('Le remplacement n’a pas pu être confirmé. Rouvre le transfert pour vérifier son état avant de réessayer.', 'The replacement could not be confirmed. Reopen the transfer to check its state before retrying.');
        } finally {
          busy = submit.disabled = debit.disabled = credit.disabled = false;
          dialog.querySelector('[data-close]').disabled = false;
        }
      };
    } catch (_) {
      pair.textContent = txt('Impossible de charger le transfert lié.', 'Could not load the linked transfer.');
    }
  };

window.deleteInternalTransfer = async function deleteInternalTransfer(transferId) {
  const id = String(transferId || '').trim();
  if (!id) return;

  if (!confirm(txt('Supprimer ce mouvement interne ? Cela supprimera la sortie, l’entrée et les frais estimés liés.', 'Delete this internal transfer? It will delete the outgoing, incoming and linked estimated fee transactions.'))) return;

  const c = client();
  if (!c) return alert(txt('Supabase indisponible.', 'Supabase unavailable.'));

  try {
    const { error } = await c.rpc('delete_wallet_transfer_v1', {
      p_transfer_id: id
    });
    if (error) throw error;

    if (typeof window.tbAfterMutationRefresh === 'function') {
      await window.tbAfterMutationRefresh('wallet_transfer:delete');
    } else if (typeof refreshFromServer === 'function') {
      await refreshFromServer();
    }

    if (typeof renderTransactions === 'function') renderTransactions();
    if (typeof renderAll === 'function') renderAll();
  } catch (e) {
    const msg = typeof normalizeSbError === 'function'
      ? normalizeSbError(e)
      : (e?.message || String(e));
    alert(msg);
  }
};

})();
