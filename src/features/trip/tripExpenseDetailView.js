function fallbackEscape(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function renderYesNoPill(value, yes = 'Oui', no = 'Non', escapeHTML = fallbackEscape) {
  return value
    ? `<span class="pill" style="font-size:12px;">${escapeHTML(yes)}</span>`
    : `<span class="pill" style="font-size:12px;background:rgba(0,0,0,.06);color:#333;">${escapeHTML(no)}</span>`;
}

function asBudgetTransactionMap(value) {
  if (value?.get) return value;
  if (!value || typeof value !== 'object') return new Map();
  return new Map(Object.entries(value));
}

export function renderTripExpenseDetailContent({
  ex,
  shares,
  members,
  audit,
  linkIssues,
  walletNameById = () => null,
  formatMoney = (amount, currency) => `${amount} ${currency || ''}`.trim(),
  round2 = (value) => Math.round((Number(value) || 0) * 100) / 100,
  translate = (key) => key,
  escapeHTML = fallbackEscape,
  supportHref = '',
}) {
  const expense = ex || {};
  const shareRows = Array.isArray(shares) ? shares : [];
  const memberRows = Array.isArray(members) ? members : [];
  const detail = audit || {};
  const budgetLinks = Array.isArray(detail.budgetLinks) ? detail.budgetLinks : [];
  const budgetTransactionsById = asBudgetTransactionMap(detail.budgetTransactionsById);
  const issues = Array.isArray(linkIssues) ? linkIssues : [];
  const amount = Number(expense.amount) || 0;
  const currency = expense.currency || '';
  let sum = 0;

  const splitRows = shareRows.map((share) => {
    const member = memberRows.find((row) => String(row?.id || '') === String(share?.memberId || ''));
    const shareAmount = Number(share?.shareAmount) || 0;
    sum += shareAmount;
    const pct = amount > 0 ? (shareAmount / amount) * 100 : 0;
    return `
      <tr>
        <td data-label="Participant">${escapeHTML(member?.name || '—')}</td>
        <td data-label="Part" style="text-align:right;white-space:nowrap;">${escapeHTML(formatMoney(shareAmount, currency))}</td>
        <td data-label="%" style="text-align:right;white-space:nowrap;">${escapeHTML(String(round2(pct)))}%</td>
      </tr>`;
  }).join('');

  const diff = round2(sum - amount);
  const warning = Math.abs(diff) >= 0.01
    ? `<div class="muted" style="margin-top:10px;padding:10px;border-radius:10px;background:rgba(255,165,0,.12);">
         Somme des parts = ${escapeHTML(formatMoney(sum, currency))} (écart ${escapeHTML(formatMoney(diff, currency))}). Vérifie la répartition.
       </div>`
    : '';

  const linkIssueHTML = issues.length
    ? `<div class="card trip-link-audit-card"><strong>${escapeHTML(translate('trip.linked.audit_title'))}</strong><div class="muted">${escapeHTML(translate('trip.linked.audit_issue'))}</div><br><div class="trip-help-card-actions"><button class="btn small danger" type="button" data-trip-detail-repair="1">${escapeHTML(translate('trip.linked.audit_repair'))}</button>${supportHref ? `<a class="btn small" data-trip-detail-support="1" href="${escapeHTML(supportHref)}">${escapeHTML(translate('trip.linked.audit_support'))}</a>` : ''}</div></div>`
    : '';

  const mainTx = detail.walletTransaction || null;
  const mainTxWallet = mainTx?.walletId ? walletNameById(mainTx.walletId) : null;
  const mainTxButton = mainTx?.id
    ? `<button class="btn small" type="button" data-trip-detail-open-tx="${escapeHTML(String(mainTx.id))}">${escapeHTML(translate('trip.linked.open_transaction'))}</button>`
    : '';

  const budgetRows = budgetLinks.map((link) => {
    const member = memberRows.find((row) => String(row?.id || '') === String(link?.memberId || '')) || null;
    const tx = budgetTransactionsById.get(link?.transactionId) || null;
    const walletName = tx?.walletId ? walletNameById(tx.walletId) : null;
    const openButton = tx?.id
      ? `<button class="btn small" type="button" data-trip-detail-open-tx="${escapeHTML(String(tx.id))}">${escapeHTML(translate('trip.linked.open_transaction'))}</button>`
      : '—';
    return `
      <tr>
        <td data-label="Participant">${escapeHTML(member?.name || '—')}</td>
        <td data-label="Montant tx" style="text-align:right;white-space:nowrap;">${tx ? escapeHTML(formatMoney(tx.amount, tx.currency)) : '—'}</td>
        <td data-label="Catégorie">${escapeHTML(tx?.category || '—')}</td>
        <td data-label="Wallet">${escapeHTML(walletName || '—')}</td>
        <td data-label="pay_now / out">${tx ? `${renderYesNoPill(tx.payNow, 'Oui', 'Non', escapeHTML)} / ${renderYesNoPill(tx.outOfBudget, 'Oui', 'Non', escapeHTML)}` : '—'}</td>
        <td data-label="Action">${openButton}</td>
      </tr>`;
  }).join('');

  const splitPercent = amount > 0 ? round2((sum / amount) * 100) : 0;

  return `
    <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap;">
      <div style="min-width:0;">
        <div style="font-weight:700;font-size:16px;">${escapeHTML(expense.label || 'Dépense')}</div>
        <div class="muted" style="font-size:12px;margin-top:2px;">Trip expense</div>
      </div>
      <div style="font-weight:800;font-size:18px;white-space:nowrap;">${escapeHTML(formatMoney(amount, currency))}</div>
    </div>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-top:12px;">
      <div style="border:1px solid rgba(0,0,0,.08);border-radius:12px;padding:10px;">
        <div class="muted" style="font-size:12px;margin-bottom:6px;">Lien wallet principal</div>
        <div style="font-weight:700;">${mainTx ? 'Oui' : 'Non'}</div>
        <div class="muted" style="font-size:12px;margin-top:6px;">${mainTx ? `${escapeHTML(mainTxWallet || 'Wallet inconnue')} • ${escapeHTML(mainTx.category || '—')}` : 'Aucune transaction wallet principale liée.'}</div>
        ${mainTx ? `<div class="muted" style="font-size:12px;margin-top:6px;">${escapeHTML(formatMoney(mainTx.amount, mainTx.currency))} • pay_now ${mainTx.payNow ? 'oui' : 'non'} • out_of_budget ${mainTx.outOfBudget ? 'oui' : 'non'}</div>` : ''}
        ${mainTxButton ? `<div style="margin-top:8px;">${mainTxButton}</div>` : ''}
      </div>

      <div style="border:1px solid rgba(0,0,0,.08);border-radius:12px;padding:10px;">
        <div class="muted" style="font-size:12px;margin-bottom:6px;">Liens budget de parts</div>
        <div style="font-weight:700;">${escapeHTML(String(budgetLinks.length))}</div>
        <div class="muted" style="font-size:12px;margin-top:6px;">${detail.myShareLink ? 'Ta part budget est liée à une transaction.' : 'Aucun lien trouvé pour ta part.'}</div>
      </div>

      <div style="border:1px solid rgba(0,0,0,.08);border-radius:12px;padding:10px;">
        <div class="muted" style="font-size:12px;margin-bottom:6px;">Cohérence répartition</div>
        <div style="font-weight:700;">${Math.abs(diff) < 0.01 ? 'OK' : 'À vérifier'}</div>
        <div class="muted" style="font-size:12px;margin-top:6px;">Somme parts ${escapeHTML(formatMoney(sum || 0, currency))} • total ${escapeHTML(formatMoney(amount, currency))}</div>
      </div>
    </div>
    ${linkIssueHTML}

    <div style="margin-top:12px;">
      <div class="muted" style="font-size:12px;margin-bottom:6px;">Répartition</div>
      <div style="overflow:auto;border:1px solid rgba(0,0,0,.08);border-radius:12px;">
        <table class="trip-split-table" style="width:100%;border-collapse:collapse;min-width:420px;">
          <thead><tr><th>Participant</th><th style="text-align:right;">Part</th><th style="text-align:right;">%</th></tr></thead>
          <tbody>${splitRows || '<tr><td colspan="3" class="muted" style="padding:10px;">Aucune répartition trouvée.</td></tr>'}</tbody>
          <tfoot><tr><td style="font-weight:700;">Total</td><td style="text-align:right;font-weight:700;white-space:nowrap;">${escapeHTML(formatMoney(sum || 0, currency))}</td><td style="text-align:right;font-weight:700;">${escapeHTML(String(splitPercent))}%</td></tr></tfoot>
        </table>
      </div>
      ${warning}
    </div>

    <div style="margin-top:12px;">
      <div class="muted" style="font-size:12px;margin-bottom:6px;">Liens budget</div>
      <div style="overflow:auto;border:1px solid rgba(0,0,0,.08);border-radius:12px;">
        <table class="trip-split-table" style="width:100%;border-collapse:collapse;min-width:620px;">
          <thead><tr><th>Participant</th><th style="text-align:right;">Montant tx</th><th>Catégorie</th><th>Wallet</th><th>pay_now / out</th><th></th></tr></thead>
          <tbody>${budgetRows || '<tr><td colspan="6" class="muted" style="padding:10px;">Aucun lien budget enregistré pour cette dépense.</td></tr>'}</tbody>
        </table>
      </div>
    </div>`;
}

export function renderTripDisputePanel({ cases = [], canOpen = false, lang = 'fr', escapeHTML = fallbackEscape }) {
  const tr = (fr,en,es) => lang.startsWith('es') ? es : lang.startsWith('en') ? en : fr;
  if (!canOpen && !cases.length) return '';
  const statuses = {
    open: tr('En discussion','Under review','En revisión'),
    correction_needed: tr('Correction acceptée, à faire','Correction accepted, not yet done','Corrección aceptada, pendiente'),
    corrected: tr('Correction déclarée effectuée','Correction reported complete','Corrección declarada realizada'),
    disagreed: tr('Correction refusée','Correction declined','Corrección rechazada'),
    withdrawn: tr('Contestation retirée','Dispute withdrawn','Reclamación retirada'),
  };
  const active = cases.some(row => row.side === 'claimant' && ['open','correction_needed'].includes(row.status));
  const renderAction = (id, action, label) =>
    `<button class="btn small" type="button" data-trip-dispute-action="${action}" data-case-id="${escapeHTML(id)}">${escapeHTML(label)}</button>`;
  const rows = cases.map(row => {
    const payer = row.side === 'payer';
    const actions = row.status === 'open' ? (payer
      ? renderAction(row.id,'agree',tr('Accepter la correction','Accept the correction','Aceptar la corrección'))
        + renderAction(row.id,'disagree',tr('Refuser la correction','Decline the correction','Rechazar la corrección'))
      : renderAction(row.id,'withdraw',tr('Retirer ma contestation','Withdraw dispute','Retirar reclamación')))
      : row.status === 'correction_needed' && payer
        ? renderAction(row.id,'complete',tr('Marquer comme effectuée','Mark as complete','Marcar como realizada'))
          + renderAction(row.id,'disagree',tr('Refuser finalement','Decline after all','Rechazar finalmente'))
        : '';
    const guidance = row.status === 'correction_needed'
      ? (payer
        ? tr('Fais la correction manuellement dans l’app, puis reviens ici pour indiquer qu’elle est faite.',
          'Make the correction manually in the app, then return here to mark it complete.',
          'Haz la corrección manualmente en la app y vuelve aquí para marcarla como realizada.')
        : tr('Le payeur a accepté. La correction reste à faire manuellement.',
          'The payer agreed. The correction still needs to be made manually.',
          'El pagador aceptó. La corrección aún debe hacerse manualmente.'))
      : '';
    return `<div class="card"><span class="trip-badge trip-badge--dispute" data-dispute-status="${Object.hasOwn(statuses,row.status) ? row.status : ''}">${escapeHTML(statuses[row.status] || '')}</span>
      <p>${escapeHTML(row.reason)}</p>${guidance ? `<p class="muted">${escapeHTML(guidance)}</p>` : ''}
      <div class="trip-help-card-actions">${actions}</div></div>`;
  }).join('');
  const form = canOpen && !active ? `<form data-trip-dispute-form>
    <label for="tripDisputeReason">${escapeHTML(tr('Pourquoi contestes-tu ta part ?','Why are you disputing your share?','¿Por qué impugnas tu parte?'))}</label>
    <textarea id="tripDisputeReason" maxlength="500" rows="3" required></textarea>
    <button class="btn small" type="submit">${escapeHTML(tr('Contester ma part','Dispute my share','Impugnar mi parte'))}</button>
  </form>` : '';
  return `<section class="card tb-trip-dispute">
    <strong>${escapeHTML(tr('Contestation','Dispute','Reclamación'))}</strong>
    <p class="muted">${escapeHTML(tr('Visible par toi et l’autre personne concernée. La dépense et les soldes ne changent pas automatiquement.',
      'Visible to you and the other person involved. The expense and balances do not change automatically.',
      'Visible para ti y la otra persona implicada. El gasto y los saldos no cambian automáticamente.'))}</p>
    ${form}${rows}<p class="muted" data-trip-dispute-feedback role="status"></p>
  </section>`;
}
