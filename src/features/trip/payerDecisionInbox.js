export function renderPayerDecision(item, { escapeHTML, tr, fmtDateTime, wallets = [] }) {
    const isActionBlocked = ['deleted','processed','error'].includes(item?.status);
    const status = item?.media?.payer_status;
    const resolved = status === 'confirmed' || status === 'declined';
    const label = status === 'confirmed' ? tr('Paiement confirmé', 'Payment confirmed', 'Pago confirmado')
      : status === 'declined' ? tr('Paiement refusé', 'Payment declined', 'Pago rechazado')
      : tr('Paiement à confirmer', 'Payment to confirm', 'Pago por confirmar');
    const text = resolved ? '' : tr(
      'Cette dépense est déjà incluse à titre provisoire. Si tu la refuses, ses parts sont retirées du budget et du solde du voyage.',
      'This expense is included provisionally. Declining it removes its shares from the budget and trip balance.',
      'El gasto está incluido de forma provisional. Si lo rechazas, sus partes se retiran del presupuesto y del saldo del viaje.'
    );
    const m = item?.media || {};
    const currency = String(m.currency || '').toUpperCase();
    const eligible = wallets.filter(w => !w.archived && String(w.currency || '').toUpperCase() === currency);
    const walletPicker = `<label>${escapeHTML(tr('Wallet du paiement', 'Payment wallet', 'Cartera del pago'))}
      <select data-trip-payer-wallet aria-label="${escapeHTML(tr('Wallet du paiement', 'Payment wallet', 'Cartera del pago'))}">
        <option value="">${escapeHTML(tr('Sélectionner un Wallet', 'Choose a wallet', 'Elige una cartera'))}</option>
        ${eligible.map(w=>`<option value="${escapeHTML(w.id || w.wallet_id)}">${escapeHTML(w.name)} · ${escapeHTML(currency)}</option>`).join('')}
      </select></label>`;
    const detail = [m.trip_name, m.expense_label, [m.amount, m.currency].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
    return `
        <article class="tb-inbox-card" data-id="${escapeHTML(item.id)}" data-status="${escapeHTML(item.status || 'pending')}">
          <div class="tb-inbox-meta"><span class="tb-inbox-badge">${escapeHTML(label)}</span><span>${escapeHTML(fmtDateTime(item.created_at))}</span></div>
          ${detail ? `<div class="tb-inbox-text">${escapeHTML(detail)}</div>` : ''}
          ${text ? `<div class="tb-inbox-note">${escapeHTML(text)}</div>` : ''}
          ${resolved || isActionBlocked ? '' : `${walletPicker}<div class="tb-inbox-buttons">
            <button class="primary" type="button" data-inbox-action="trip-decision-confirm" data-id="${escapeHTML(item.id)}">${escapeHTML(tr('Confirmer le paiement', 'Confirm payment', 'Confirmar el pago'))}</button>
            <button type="button" data-inbox-action="trip-decision-decline" data-id="${escapeHTML(item.id)}">${escapeHTML(tr('Refuser', 'Decline', 'Rechazar'))}</button>
          </div>`}
        </article>`;
}

const pendingTripDecisions = new Set();

export async function handleTripPayerDecision(item, accept, { currentUserId, client, tr, loadInbox, walletId = null }) {
  if (pendingTripDecisions.has(item.id)) return;
  const uid = await currentUserId();
  if (!uid) throw new Error(tr('Utilisateur non connecté.', 'User not connected.'));
  if (pendingTripDecisions.has(item.id)) return;
  pendingTripDecisions.add(item.id);
  try {
    const key = 'tb-trip-payer-v2:' + uid + ':' + item.id;
    let attempt = null;
    try { attempt = JSON.parse(localStorage.getItem(key) || 'null'); } catch (_) {}
    if (attempt && attempt.accept !== accept) {
      throw new Error(tr('Une réponse est déjà en cours. Réessaie le même choix pour vérifier son résultat.', 'A decision is already in progress. Retry the same choice to check its result.'));
    }
    if (accept && attempt && walletId && attempt.walletId !== walletId)
      throw new Error(tr('Réessaie avec le Wallet choisi au départ.', 'Retry with the wallet you originally selected.', 'Vuelve a intentarlo con la cartera elegida inicialmente.'));
    if (!attempt) {
      if (accept && !walletId) throw new Error(tr('Choisis un Wallet actif dans la devise du paiement.', 'Choose an active wallet in the payment currency.', 'Elige una cartera activa en la moneda del pago.'));
      const ok = accept
        ? confirm(tr('Confirmer ? Le montant total sera débité du Wallet choisi. Seule ta part comptera dans ton budget.', 'Confirm? The total will be posted to the selected wallet. Only your share will count toward your budget.', '¿Confirmar? El importe total se cargará a la cartera elegida. Solo tu parte contará en tu presupuesto.'))
        : confirm(tr('Refuser ? Les parts de cette dépense seront retirées du budget et du solde du voyage.', 'Decline? The shares will be removed from the budget and trip balance.'));
      if (!ok) return;
      attempt = { id: globalThis.crypto.randomUUID(), accept, walletId: accept ? walletId : null };
      // Store before sending; if the network response is lost, replay this token.
      localStorage.setItem(key, JSON.stringify(attempt));
    }
    if (await currentUserId() !== uid) return;
    const c = client();
    if (!c) throw new Error(tr('Client Supabase indisponible.', 'Supabase client unavailable.'));
    const { data, error } = await c.rpc('trip_decide_payer_request_v2', {
      p_inbox_id: item.id, p_request_id: attempt.id, p_accept: accept, p_wallet_id: attempt.walletId || null,
    });
    if (error) {
      // Definitive SQL rejections never commit; network failures keep the request.
      if (/^(22|23|42|P000)/.test(String(error.code || ''))) localStorage.removeItem(key);
      throw error;
    }
    if (data !== (accept ? 'confirmed' : 'declined')) throw new Error(tr('Décision non confirmée.', 'Decision not confirmed.'));
    localStorage.removeItem(key);
    await loadInbox();
    try { await globalThis.tbAfterMutationRefresh?.('trip:payer-decision'); } catch (_) {}
  } finally { pendingTripDecisions.delete(item.id); }
}
