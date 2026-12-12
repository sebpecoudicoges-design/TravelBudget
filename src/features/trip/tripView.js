function fallbackEscape(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

export function renderPendingTripInvites({ invites, language = 'fr', escapeHTML = fallbackEscape }) {
  const rows = Array.isArray(invites) ? invites.filter((row) => row?.token && row?.tripId) : [];
  if (!rows.length) return '';
  const en = language === 'en';
  const roleLabel = (role) => {
    const value = String(role || 'member');
    if (value === 'viewer') return en ? 'viewer' : 'lecteur';
    if (value === 'owner') return en ? 'owner' : 'proprietaire';
    return en ? 'member' : 'membre';
  };
  return `
<div class="card" style="margin-bottom:12px;border-color:rgba(59,130,246,.35);background:rgba(59,130,246,.08);"><div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap;"><div><h2 style="margin:0 0 6px 0;">${escapeHTML(en ? 'Pending Trip invitation' : 'Invitation Trip en attente')}</h2><div class="muted">${escapeHTML(en ? 'You have been invited to join a shared trip.' : 'Tu as une invitation pour rejoindre un partage Trip.')}</div></div><span class="trip-badge">${rows.length}</span></div><div style="display:flex;flex-direction:column;gap:8px;margin-top:10px;">${rows.map((invite) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;"><div><strong>${escapeHTML(invite.tripName)}</strong><div class="muted" style="font-size:12px;">${escapeHTML(en ? 'Invited by' : 'Invité par')} ${escapeHTML(invite.inviterName || invite.inviterEmail || 'TravelBudget')} &middot; ${escapeHTML(en ? 'as' : 'en tant que')} ${escapeHTML(invite.memberName)} &middot; ${escapeHTML(roleLabel(invite.role))}</div></div><button class="btn primary" type="button" data-accept-pending-invite="${escapeHTML(invite.token)}">${escapeHTML(en ? 'Join' : 'Rejoindre')}</button></div>`).join('')}</div></div>`;
}

export function renderTripManagementCard({
  title = 'Trip',
  members,
  tripOptions = '',
  tripStatusHTML = '',
  trip,
  tripClosed = false,
  myRole = 'viewer',
  canWrite = false,
  isMobile = false,
  selfRenameMemberId = null,
  forecastHTML = "",
  labels = {},
  escapeHTML = fallbackEscape,
}) {
  const rows = Array.isArray(members) ? members : [];
  const txt = (key, fallback) => labels[key] || fallback;
  const canManageTrip = trip && myRole !== 'viewer';
  const memberStatus = (member) => {
    const joined = member?.joined ?? Boolean(member?.authUserId);
    if (joined) return ['joined', txt('memberJoined', 'A rejoint')];
    if (member?.email) return ['pending', txt('pendingInvite', 'Invitation en attente')];
    return ['guest', txt('memberGuest', 'Sans invitation')];
  };
  const renderMemberStatus = (member) => {
    const [status, label] = memberStatus(member);
    return `<span class="tb-trip-member-status" data-member-status="${status}">${escapeHTML(label)}</span>`;
  };
  const memberPillsHTML = rows.length
    ? `<div class="trip-mobile-member-pills">${rows.map((member) => {
      const [status, label] = memberStatus(member);
      const isSelfEditable = selfRenameMemberId && member?.id === selfRenameMemberId;
      const tag = isSelfEditable ? 'button' : 'span';
      return `<${tag} class="trip-participant-pill" data-trip-member-id="${escapeHTML(member?.id || '')}" data-member-status="${status}"${isSelfEditable ? ` type="button" data-rename-self aria-label="${escapeHTML(txt('renameSelf','Changer mon nom'))}"` : ''}>${escapeHTML(member?.name || '—')}${member?.isMe && member?.name?.toLowerCase() !== txt('me','moi').toLowerCase() ? ` · ${escapeHTML(txt('me', 'moi'))}` : ''}<span class="tb-trip-member-status-label"> · ${escapeHTML(label)}</span></${tag}>`;
    }).join('')}</div>`
    : `<div class="muted">${escapeHTML(txt('noParticipants', 'Aucun participant.'))}</div>`;
  const memberRowsHTML = rows.length
    ? rows.map((member) => {
      const id = String(member?.id || '');
      const [status] = memberStatus(member);
      const settingsLabel = `${txt('memberSettings', 'Réglages du participant')} : ${member?.name || '—'}`;
      return `
              <div class="tb-trip-member-row" data-trip-member-id="${escapeHTML(id)}" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid rgba(0,0,0,0.04); gap:12px;">
                <div style="min-width:0;">
                  <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <strong>${escapeHTML(member?.name || '—')}</strong>
                    ${member?.isMe ? `<span class="pill" style="font-size:12px;">${escapeHTML(txt('mePill', 'Moi'))}</span>` : ''}
                    ${renderMemberStatus(member)}
                  </div>
                  ${member?.email ? `<div class="muted tb-trip-member-email">${escapeHTML(member.email)}</div>` : ''}
                </div>
                ${canWrite ? `<details class="tb-trip-member-settings">
                  <summary class="btn" aria-label="${escapeHTML(settingsLabel)}" title="${escapeHTML(settingsLabel)}"><span aria-hidden="true">⚙</span></summary>
                  <div class="tb-trip-member-settings-actions">
                    ${!member?.isMe && status !== 'joined' ? `<button class="btn" type="button" data-resend-invite="${escapeHTML(id)}">${escapeHTML(status === 'pending' ? txt('resendInvite', 'Renvoyer l’invitation') : txt('inviteMember', 'Inviter'))}</button>` : ''}
                    ${id === selfRenameMemberId ? `<button class="btn" type="button" data-rename-self>${escapeHTML(txt('renameSelf','Changer mon nom'))}</button>` : `<button class="btn" type="button" data-rename-member="${escapeHTML(id)}">${escapeHTML(txt('renameMember', 'Renommer'))}</button>`}
                    <button class="btn danger" type="button" data-del-member="${escapeHTML(id)}">${escapeHTML(txt('delete', 'Supprimer'))}</button>
                  </div>
                </details>` : ''}
              </div>
            `;
    }).join('')
    : `<div class="muted">${escapeHTML(txt('noParticipants', 'Aucun participant.'))}</div>`;

  return `
        <div class="card">
          <div class="trip-mobile-title-row">
            <div>
              <h2>${escapeHTML(title)}</h2>
              ${memberPillsHTML}
            </div>
            ${trip && canWrite ? `<div class="tb-trip-mobile-quick-actions" style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;">
              <button class="btn primary trip-mobile-add-expense" type="button" data-trip-open-add-exp ${trip && canWrite ? '' : 'disabled'}>${escapeHTML(txt('quickAddExpense', '+ Depense partagee'))}</button>
              <button class="btn trip-mobile-add-income" type="button" data-trip-open-add-income ${trip && canWrite ? '' : 'disabled'}>${escapeHTML(txt('quickAddIncome', '+ Entree partagee'))}</button>
            </div>` : ''}
          </div>
          <details class="trip-manage-panel" ${isMobile ? '' : 'open'}>
            <summary>${escapeHTML(txt('manageSummary', 'Gerer le partage'))}</summary>
            <div class="row" style="margin-bottom:10px;">
              <div class="field" style="min-width:260px;">
                <label>${escapeHTML(txt('activeTrip', 'Voyage actif'))}</label>
                <select id="trip-active">${tripOptions || ''}</select>
                ${tripStatusHTML || ''}
              </div>
              <div class="field" style="flex:1;">
                <label>${escapeHTML(txt('newTrip', 'Nouveau voyage'))}</label>
                <input id="trip-new-name" placeholder="${escapeHTML(txt('newTripPlaceholder', 'Ex: Laos'))}" />
              </div>
              <div class="field" style="align-self:flex-end;">
                <button class="btn primary" id="trip-create" type="button">${escapeHTML(txt('createTrip', 'Creer'))}</button>
              </div>
              <div class="field" style="align-self:flex-end;">
                <button class="btn danger" id="trip-delete" type="button" ${trip ? '' : 'disabled'}>${escapeHTML(txt('delete', 'Supprimer'))}</button>
              </div>
              <div class="field" style="align-self:flex-end;">
                ${tripClosed
                  ? `<button class="btn" id="trip-reopen-inline" type="button" ${canManageTrip ? '' : 'disabled'}>${escapeHTML(txt('reopenInline', 'Reouvrir / defiger'))}</button>`
                  : `<button class="btn" id="trip-close" type="button" ${canManageTrip ? '' : 'disabled'}>${escapeHTML(txt('closeInline', 'Clore / figer'))}</button>`}
              </div>
            </div>

            ${forecastHTML}

            <h2 style="margin-top:14px;">${escapeHTML(txt('participants', 'Participants'))}</h2>
            <div class="row" style="margin-bottom:10px;">
              <div class="field" style="flex:1;">
                <label>${escapeHTML(txt('memberName', 'Nom'))}</label>
                <input id="trip-member-name" placeholder="${escapeHTML(txt('memberNamePlaceholder', 'Ex: Paul'))}" />
              </div>
              <div class="field" style="min-width:240px;">
                <label>${escapeHTML(txt('memberEmail', 'Email'))}</label>
                <input id="trip-member-email" placeholder="${escapeHTML(txt('memberEmailPlaceholder', 'ex: paul@email.com'))}" />
              </div>
              <div class="field" style="align-self:flex-end;">
                <button class="btn" id="trip-add-member" type="button" ${trip && !tripClosed ? '' : 'disabled'}>${escapeHTML(txt('addMember', 'Ajouter'))}</button>
              </div>
            </div>

            <div id="trip-members-list">
              ${memberRowsHTML}
            </div>
          </details>
        </div>`;
}

export function renderTripExpenseForm({
  editingExpenseId,
  editingDraft,
  trip,
  canWrite,
  memberOptions,
  walletOptions,
  categoryOptions,
  modal = false,
  language = 'fr',
  todayISO,
  defaultCurrency = 'THB',
  translate = (key) => key,
  escapeHTML = fallbackEscape,
  currencyOptionsHTML = () => '',
}) {
  const kind = editingDraft?.kind === 'income' ? 'income' : 'expense';
  const incomeSource = editingDraft?.incomeSource === 'participant' ? 'participant' : 'external';
  const incomeDueBack = editingDraft?.incomeDueBack === false ? false : true;
  const title = editingExpenseId ? translate('trip.expense.edit') : (kind === 'income' ? (language === 'en' ? 'Shared income' : 'Entree partagee') : translate('trip.expense'));
  const subtitle = editingExpenseId
    ? `<div class="muted" style="margin:4px 0 10px 0;">${escapeHTML(translate('trip.expense.edit_hint'))}</div>`
    : '';
  const date = editingDraft?.date || todayISO;
  const budgetStart = editingDraft?.budgetDateStart || date;
  const budgetEnd = editingDraft?.budgetDateEnd || budgetStart;
  const selectedCurrency = editingDraft?.currency || trip?.base_currency || defaultCurrency;
  const submitDisabled = canWrite && trip ? '' : 'disabled';
  const body = `
    <div class="trip-expense-form-grid trip-expense-form-grid--payer">
      <div class="field">
        <label>${escapeHTML(language === 'en' ? 'Type' : 'Type')}</label>
        <select id="trip-exp-kind">
          <option value="expense" ${kind === 'expense' ? 'selected' : ''}>${escapeHTML(language === 'en' ? 'Shared expense' : 'Depense partagee')}</option>
          <option value="income" ${kind === 'income' ? 'selected' : ''}>${escapeHTML(language === 'en' ? 'Shared income' : 'Entree / revenu partage')}</option>
        </select>
      </div>
      <div class="field trip-exp-income-only" ${kind === 'income' ? '' : 'hidden style="display:none!important;"'}>
        <label>${escapeHTML(language === 'en' ? 'Income source' : 'Source entree')}</label>
        <select id="trip-exp-income-source">
          <option value="external" ${incomeSource === 'external' ? 'selected' : ''}>${escapeHTML(language === 'en' ? 'External source' : 'Source externe')}</option>
          <option value="participant" ${incomeSource === 'participant' ? 'selected' : ''}>${escapeHTML(language === 'en' ? 'Participant' : 'Participant')}</option>
        </select>
      </div>
      <div class="field trip-exp-income-only" ${kind === 'income' ? '' : 'hidden style="display:none!important;"'}>
        <label>${escapeHTML(language === 'en' ? 'Trip balance' : 'Balance Trip')}</label>
        <select id="trip-exp-income-due">
          <option value="yes" ${incomeDueBack ? 'selected' : ''}>${escapeHTML(language === 'en' ? 'To redistribute' : 'A redistribuer')}</option>
          <option value="no" ${!incomeDueBack ? 'selected' : ''}>${escapeHTML(language === 'en' ? 'Not due back' : 'Non du en retour')}</option>
        </select>
      </div>
      <div class="field">
        <label id="trip-exp-paidby-label">${escapeHTML(kind === 'income' ? translate('trip.income.received_by') : translate('trip.expense.paid_by'))}</label>
        <select id="trip-exp-paidby">${memberOptions}</select>
      </div>
    </div>
    <div class="trip-expense-form-grid trip-expense-form-grid--meta">
      <div class="field">
        <label>${escapeHTML(translate('trip.expense.wallet'))}</label>
        <select id="trip-exp-wallet"><option value="">&mdash;</option>${walletOptions}</select>
      </div>
      <div class="field">
        <label>${escapeHTML(translate('trip.expense.category'))}</label>
        <select id="trip-exp-category">${categoryOptions}</select>
      </div>
      <div class="field">
        <label>${escapeHTML(translate('trip.expense.subcategory'))}</label>
        <select id="trip-exp-subcategory"></select>
      </div>
    </div>
    <div class="trip-expense-form-grid trip-expense-form-grid--amount">
      <div class="field trip-expense-field--label">
        <label>${escapeHTML(translate('trip.expense.label'))}</label>
        <input id="trip-exp-label" placeholder="${escapeHTML(translate('trip.expense.label_placeholder'))}" value="${escapeHTML(editingDraft?.label || '')}" />
      </div>
      <div class="field">
        <label>${escapeHTML(translate('trip.expense.amount'))}</label>
        <input id="trip-exp-amount" type="number" step="0.01" placeholder="0" value="${escapeHTML(editingDraft?.amount ?? '')}" />
      </div>
      <div class="field">
        <label>${escapeHTML(translate('trip.expense.currency'))}</label>
        <select id="trip-exp-currency">${currencyOptionsHTML(selectedCurrency)}</select>
        <div id="trip-exp-currency-help" class="muted trip-expense-help"></div>
      </div>
    </div>
    <div class="trip-expense-form-grid trip-expense-form-grid--dates">
      <div class="field">
        <label>${escapeHTML(translate('trip.expense.cash_date'))}</label>
        <input id="trip-exp-date" type="date" value="${escapeHTML(date)}" />
      </div>
    </div>
    <details class="trip-expense-advanced" ${modal ? '' : 'open'}>
      <summary>${escapeHTML(language === 'en' ? 'Advanced' : 'Avance')}</summary>
      <div class="trip-expense-form-grid trip-expense-form-grid--advanced">
        <div class="field">
          <label>${escapeHTML(translate('trip.expense.out_budget'))}</label>
          <select id="trip-exp-out"><option value="no">${escapeHTML(translate('common.no'))}</option><option value="yes">${escapeHTML(translate('common.yes'))}</option></select>
        </div>
        <div class="field">
          <label for="trip-exp-budget-start">${escapeHTML(translate('trip.expense.budget_start'))}</label>
          <input id="trip-exp-budget-start" type="date" value="${escapeHTML(budgetStart)}" />
        </div>
        <div class="field">
          <label for="trip-exp-budget-end">${escapeHTML(translate('trip.expense.budget_end'))}</label>
          <input id="trip-exp-budget-end" type="date" value="${escapeHTML(budgetEnd)}" />
        </div>
      </div>
    </details>
    <div class="trip-expense-form-grid trip-expense-form-grid--split">
      <div class="field">
        <label for="trip-split-mode">${escapeHTML(translate('trip.expense.split'))}</label>
        <select id="trip-split-mode">
          <option value="equal">${escapeHTML(translate('trip.expense.split_equal'))}</option>
          <option value="percent">%</option>
          <option value="amount">${escapeHTML(translate('trip.expense.split_amounts'))}</option>
        </select>
      </div>
    </div>
    <div id="trip-split-participants-box" class="trip-split-participants-box"></div>
    <div id="trip-split-box" class="trip-split-box"></div>
    <div class="muted trip-expense-budget-hint">${escapeHTML(translate('trip.expense.budget_hint'))}</div>
    <div class="trip-expense-actions-row">
      ${editingExpenseId ? `<button class="btn" type="button" id="trip-cancel-edit-exp">${escapeHTML(translate('trip.expense.cancel_edit'))}</button>` : ''}
      <button class="btn primary" id="trip-add-exp" data-expense-label="${escapeHTML(translate('trip.expense.add'))}" data-income-label="${escapeHTML(translate('trip.income.add'))}" ${submitDisabled}>${escapeHTML(editingExpenseId ? translate('trip.expense.save_edit') : (kind === 'income' ? translate('trip.income.add') : translate('trip.expense.add')))}</button>
    </div>`;

  return modal
    ? `<template id="trip-expense-modal-template" data-title="${escapeHTML(title)}"><div class="trip-expense-sheet-body">${body}</div></template>`
    : `<div class="card"><h2>${title}</h2>${subtitle}${body}</div>`;
}

export function renderTripContextHelp({
  title,
  bullets,
  openLabel,
  hideLabel,
  escapeHTML = fallbackEscape,
}) {
  const lines = Array.isArray(bullets) ? bullets.filter(Boolean) : [];
  return `
<div class="trip-help-card-row"><div class="trip-help-card-copy"><h2>${escapeHTML(title)}</h2><div class="muted">${lines.map((line) => `<div>• ${escapeHTML(line)}</div>`).join('')}</div></div><div class="trip-help-card-actions"><button class="btn" type="button" data-trip-help-open="1">${escapeHTML(openLabel)}</button><button class="btn" type="button" data-trip-help-close="1">${escapeHTML(hideLabel)}</button></div></div>`;
}

export function renderTripLinkAuditCard({
  count = 0,
  title,
  body,
  escapeHTML = fallbackEscape,
}) {
  const n = Number(count) || 0;
  if (n <= 0) return '';
  return `
<div class="card trip-link-audit-card"><div class="trip-link-audit-card-row"><div><h2>${escapeHTML(title)}</h2><div class="muted">${escapeHTML(body)}</div></div><span class="trip-badge trip-badge--audit">${escapeHTML(String(n))}</span></div></div>`;
}

export function renderTripShell({
  pendingInvitesHTML = '',
  tripClosed = false,
  closedAt = '',
  myRole = 'viewer',
  labels = {},
  tripManagementHTML = '',
  editingExpenseId = '',
  isMobile = false,
  canWrite = false,
  hasTrip = false,
  quickAddLabel = '',
  expenseFormHTML = '',
  linkAuditHTML = '',
  tabsHTML = '',
  balancesHTML = '',
  settlementsHTML = '',
  analysisHTML = '',
  historyToolbarHTML = '',
  expensesHTML = '',
  editExpenseModalHTML = '',
  escapeHTML = fallbackEscape,
}) {
  const txt = (key, fallback) => labels[key] || fallback;
  const closedHTML = tripClosed ? `<div class="card" style="margin-bottom:12px;border-color:rgba(34,197,94,.35);background:rgba(34,197,94,.08);">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
          <div>
            <h2 style="margin:0 0 4px 0;">${escapeHTML(txt('closedTitle', 'Partage clos'))}</h2>
            <div class="muted">${escapeHTML(txt('closedBody', 'Les balances sont figées depuis le snapshot de clôture.'))} ${escapeHTML(String(closedAt || '').slice(0, 10))}</div>
          </div>
          ${myRole !== 'viewer' ? `<button class="btn" id="trip-reopen" type="button">${escapeHTML(txt('reopen', 'Réouvrir'))}</button>` : ''}
        </div>
      </div>` : '';
  const expenseHTML = editingExpenseId
    ? `<div class="card"><h2>${escapeHTML(txt('expenseTitle', 'Dépense'))}</h2><div class="muted">${escapeHTML(txt('expenseHint', 'Ajout rapide'))}</div></div>`
    : (isMobile
      ? `<div class="card trip-mobile-expense-launcher">
                  <h2>${escapeHTML(txt('expenseTitle', 'Dépense'))}</h2>
                  <div class="muted">${escapeHTML(txt('expenseHint', 'Ajout rapide'))}</div>
                  <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button class="btn primary" type="button" data-trip-open-add-exp ${hasTrip && canWrite ? '' : 'disabled'}>${escapeHTML(quickAddLabel)}</button>
                    <button class="btn" type="button" data-trip-open-add-income ${hasTrip && canWrite ? '' : 'disabled'}>${escapeHTML(txt('quickAddIncome', '+ Entree partagee'))}</button>
                  </div>
                </div>`
      : expenseFormHTML);

  return `
      ${pendingInvitesHTML}
      ${closedHTML}
      <div class="grid">
        ${tripManagementHTML}

        ${expenseHTML}
      </div>
      ${linkAuditHTML}

      <div class="card" style="margin-top:12px;">
        <div style="display:flex; gap:8px; align-items:center; justify-content:space-between; flex-wrap:wrap;">
          <h2 style="margin:0;">${escapeHTML(txt('recapHistoryTitle', 'Récap / Historique'))}</h2>
          ${tabsHTML}
        </div>

        <div id="trip-tab-content-recap" style="margin-top:10px; display:grid; gap:14px;">
          <div style="display:flex; gap:14px; align-items:flex-start; flex-wrap:wrap;">
            <div style="flex:1 1 260px; min-width:260px;">
              ${balancesHTML}
            </div>
            <div style="flex:2 1 320px; min-width:320px;">
              ${settlementsHTML}
            </div>
          </div>
          ${analysisHTML}
        </div>

        <div id="trip-tab-content-history" style="margin-top:10px; display:none;">
          ${historyToolbarHTML}
          ${expensesHTML}
        </div>
      </div>
      ${editExpenseModalHTML}
    `;
}

export function renderTripTransactionMatchContent({
  rows,
  query = '',
  exactOnly = true,
  targetDate = '',
  targetAmount = 0,
  targetCurrency = '',
  walletName = () => 'Wallet',
  matchSubtitle = () => '',
  formatMoney = (amount, currency) => `${amount} ${currency || ''}`.trim(),
  escapeHTML = fallbackEscape,
}) {
  const list = Array.isArray(rows) ? rows : [];
  return `
        <div class="tb-trip-match-layout">
          <div style="display:grid;grid-template-columns:1fr auto;gap:10px;align-items:end;margin-bottom:12px;">
            <div>
              <label class="muted" style="display:block;font-size:12px;margin-bottom:4px;">Recherche</label>
              <input id="trip-match-search" class="input" type="search" value="${escapeHTML(query)}" placeholder="Libellé, catégorie, wallet, montant…" style="width:100%;" />
            </div>

            <label style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:700;">
              <input id="trip-match-exact" type="checkbox" ${exactOnly ? 'checked' : ''} />
              Match exact date + montant
            </label>
          </div>

          <div class="muted" style="font-size:12px;margin-bottom:10px;">
            Dépense Trip : ${escapeHTML(targetDate || '—')} · ${escapeHTML(formatMoney(targetAmount, targetCurrency))}
          </div>

          <div style="display:grid;gap:10px;">
            ${list.length ? list.map((tx, index) => {
              const checked = index === 0 ? 'checked' : '';
              const label = tx.label || 'Sans libellé';
              const wallet = walletName(tx.wallet_id || tx.walletId);
              const category = [tx.category || '—', tx.subcategory || ''].filter(Boolean).join(' / ');
              const dates = tx.date_start === tx.date_end ? tx.date_start : `${tx.date_start || '—'} → ${tx.date_end || tx.date_start || '—'}`;
              const sameDate = String(tx.date_start || '') === String(targetDate || '');
              const sameAmount = Math.abs(Number(tx.amount || 0) - Number(targetAmount || 0)) < 0.005;

              return `
                <label style="display:grid;grid-template-columns:auto 1fr;gap:10px;border:1px solid rgba(15,23,42,.12);border-radius:16px;padding:12px;background:${index === 0 ? 'rgba(59,130,246,.06)' : 'rgba(255,255,255,.78)'};cursor:pointer;">
                  <input type="radio" name="trip-match-tx" value="${escapeHTML(tx.id)}" ${checked} style="margin-top:4px;" />
                  <span>
                    <span style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap;">
                      <strong>${escapeHTML(label)}</strong>
                      <strong>${escapeHTML(formatMoney(Number(tx.amount || 0), tx.currency || ''))}</strong>
                    </span>

                    <span class="muted" style="display:block;margin-top:4px;font-size:12px;">
                      ${escapeHTML(matchSubtitle(tx))}
                    </span>

                    <span style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:6px;margin-top:9px;font-size:12px;color:#475569;">
                      <span>Wallet : <b>${escapeHTML(wallet)}</b></span>
                      <span>Catégorie : <b>${escapeHTML(category)}</b></span>
                      <span>Date : <b>${escapeHTML(dates)}</b></span>
                      <span>Montant : <b>${escapeHTML(String(tx.amount || 0))} ${escapeHTML(tx.currency || '')}</b></span>
                    </span>

                    <span style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
                      ${sameDate ? '<span class="pill" style="font-size:12px;">Même date</span>' : ''}
                      ${sameAmount ? '<span class="pill" style="font-size:12px;">Même montant</span>' : ''}
                      ${index === 0 ? '<span class="pill" style="font-size:12px;">Recommandé</span>' : ''}
                    </span>
                  </span>
                </label>
              `;
            }).join('') : `
              <div class="muted" style="padding:18px;border:1px dashed rgba(148,163,184,.35);border-radius:16px;">
                Aucun résultat avec ces filtres.
              </div>
            `}
          </div>

          <div style="display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap;margin-top:16px;">
            <button type="button" class="btn" data-trip-match-new>Créer une nouvelle transaction</button>
            <button type="button" class="btn primary" data-trip-match-link ${list.length ? '' : 'disabled'}>Lier la sélection</button>
          </div>
        </div>
      `;
}

export function renderTripSettlementModalContent({ escapeHTML = fallbackEscape } = {}) {
  return `
      <div class="tb-trip-modal-form">
        <div class="muted" id="tripSettleContext"></div>
        <div class="field">
          <label for="tripSettleWallet">${escapeHTML('Wallet')}</label>
          <select id="tripSettleWallet" class="input"></select>
          <div class="muted" id="tripSettleWalletNote"></div>
        </div>
        <div class="field">
          <label for="tripSettleCurrency">${escapeHTML('Devise du wallet')}</label>
          <input id="tripSettleCurrency" class="input" type="text" readonly aria-describedby="tripSettleWalletNote" />
        </div>
        <div class="field">
          <label for="tripSettleAmount">${escapeHTML('Montant dans la devise du wallet')}</label>
          <input id="tripSettleAmount" class="input" type="number" step="0.01" />
        </div>
        <div class="field hidden" id="tripSettleDebtRow">
          <label for="tripSettleDebtAmount" id="tripSettleDebtLabel"></label>
          <input id="tripSettleDebtAmount" class="input" type="number" step="0.01" min="0.01" />
        </div>
      </div>`;
}

export function renderTripSettlementModalActions({ escapeHTML = fallbackEscape } = {}) {
  return `
      <button id="tripSettleOnly" class="btn" type="button">${escapeHTML('Régler sans wallet')}</button>
      <button id="tripSettleConfirm" class="btn primary" type="button">${escapeHTML('Valider')}</button>`;
}

export function renderTripAnalysisBars({
  data,
  pivotCurrency,
  language = 'fr',
  formatMoney = (amount, currency) => `${amount} ${currency || ''}`.trim(),
  escapeHTML = fallbackEscape,
}) {
  const pivot = String(data?.pivot || pivotCurrency || '').toUpperCase();
  const isEn = language === 'en';
  const txt = (fr, en) => (isEn ? en : fr);
  const categories = Array.isArray(data?.categories) ? data.categories : [];
  const participants = Array.isArray(data?.participants) ? data.participants : [];
  const totalCat = categories.reduce((sum, row) => sum + (Number(row?.amount) || 0), 0);
  const totalCatAbs = categories.reduce((sum, row) => sum + Math.abs(Number(row?.amount) || 0), 0);
  const maxCat = Math.max(1, ...categories.map((row) => Math.abs(Number(row?.amount) || 0)));
  const maxParticipant = Math.max(1, ...participants.map((row) => Math.max(Math.abs(Number(row?.net) || 0), Number(row?.paid) || 0, Number(row?.owed) || 0)));
  const topCategory = categories[0] || null;
  const highestAdvance = [...participants].sort((a, b) => (Number(b?.net) || 0) - (Number(a?.net) || 0))[0] || null;
  const highestDebt = [...participants].sort((a, b) => (Number(a?.net) || 0) - (Number(b?.net) || 0))[0] || null;
  const settledParticipants = participants.filter((row) => Math.abs(Number(row?.net) || 0) < 0.01).length;

  const catHTML = categories.length
    ? categories.map((row) => {
      const amount = Number(row?.amount) || 0;
      const pct = totalCatAbs > 0 ? (Math.abs(amount) / totalCatAbs) * 100 : 0;
      const width = Math.max(8, Math.min(100, (Math.abs(amount) / maxCat) * 100));
      return `
            <div class="trip-analysis-row">
              <div class="trip-analysis-row-head">
                <strong class="trip-analysis-row-title">${escapeHTML(row?.name)}</strong>
                <div class="trip-analysis-row-values">
                  <strong>${escapeHTML(formatMoney(amount, pivot))}</strong>
                  <div class="muted" style="font-size:12px;">${pct.toFixed(1)}%</div>
                </div>
              </div>
              <div class="trip-analysis-meter"><span style="width:${width.toFixed(1)}%;"></span></div>
            </div>`;
    }).join('')
    : `<div class="muted">${escapeHTML(txt("Aucune dépense exploitable pour l’analyse catégorie.", 'No usable expense for category analysis.'))}</div>`;

  const participantHTML = participants.length
    ? participants.map((row) => {
      const net = Number(row?.net) || 0;
      const tone = net > 0.009 ? '#16a34a' : (net < -0.009 ? '#dc2626' : '#475569');
      const widthPaid = Math.max(6, Math.min(100, ((Number(row?.paid) || 0) / maxParticipant) * 100));
      const widthOwed = Math.max(6, Math.min(100, ((Number(row?.owed) || 0) / maxParticipant) * 100));
      return `
            <div class="trip-analysis-row">
              <div class="trip-analysis-row-head">
                <div>
                  <strong class="trip-analysis-row-title">${escapeHTML(row?.name)}${row?.isMe ? ` (${escapeHTML(txt('moi', 'me'))})` : ''}</strong>
                  <div class="muted" style="font-size:12px;">${Number(row?.expenseCount) || 0} ${escapeHTML(txt('dépense(s) payée(s)', 'paid expense(s)'))}</div>
                </div>
                <div class="trip-analysis-row-values">
                  <strong style="color:${tone};">${escapeHTML(formatMoney(net, pivot))}</strong>
                  <div class="muted" style="font-size:12px;">${escapeHTML(txt('Solde après règlements', 'Balance after settlements'))}</div>
                </div>
              </div>
              <div style="display:grid; gap:6px;">
                <div style="display:flex; justify-content:space-between; gap:10px; font-size:12px;"><span class="muted">${escapeHTML(txt('Payé', 'Paid'))}</span><span>${escapeHTML(formatMoney(row?.paid, pivot))}</span></div>
                <div class="trip-analysis-meter trip-analysis-meter--paid"><span style="width:${widthPaid.toFixed(1)}%;"></span></div>
                <div style="display:flex; justify-content:space-between; gap:10px; font-size:12px;"><span class="muted">${escapeHTML(txt('Part due', 'Owed share'))}</span><span>${escapeHTML(formatMoney(row?.owed, pivot))}</span></div>
                <div class="trip-analysis-meter trip-analysis-meter--owed"><span style="width:${widthOwed.toFixed(1)}%;"></span></div>
              </div>
            </div>`;
    }).join('')
    : `<div class="muted">${escapeHTML(txt('Aucune donnée exploitable pour l’analyse participant.', 'No usable data for participant analysis.'))}</div>`;

  const debtCopy = highestDebt
    ? (isEn
      ? `${escapeHTML(highestDebt.name)} owes ${escapeHTML(formatMoney(Math.abs(Number(highestDebt.net) || 0), pivot))}`
      : `${escapeHTML(highestDebt.name)} doit ${escapeHTML(formatMoney(Math.abs(Number(highestDebt.net) || 0), pivot))}`)
    : escapeHTML(txt('Aucun écart notable', 'No notable gap'));

  return `
      <div class="trip-analysis-shell">
        <div class="trip-analysis-summary">
          <div class="trip-analysis-kpi">
            <span>${escapeHTML(txt('Total du trip', 'Trip total'))}</span>
            <strong>${escapeHTML(formatMoney(totalCat, pivot))}</strong>
            <small>${categories.length} ${escapeHTML(txt('catégorie(s)', 'category/categories'))} · ${participants.length} ${escapeHTML(txt('participant(s)', 'participant(s)'))}</small>
          </div>
          <div class="trip-analysis-kpi">
            <span>${escapeHTML(txt('Catégorie dominante', 'Dominant category'))}</span>
            <strong>${escapeHTML(topCategory?.name || '—')}</strong>
            <small>${topCategory ? escapeHTML(formatMoney(topCategory.amount, pivot)) : escapeHTML(txt('Aucune donnée', 'No data'))}</small>
          </div>
          <div class="trip-analysis-kpi">
            <span>${escapeHTML(txt('Avance la plus forte', 'Highest advance'))}</span>
            <strong>${escapeHTML(highestAdvance?.name || '—')}</strong>
            <small>${highestAdvance ? escapeHTML(formatMoney(highestAdvance.net, pivot)) : escapeHTML(txt('Aucune donnée', 'No data'))}</small>
          </div>
          <div class="trip-analysis-kpi">
            <span>${escapeHTML(txt('Équilibre', 'Balance'))}</span>
            <strong>${settledParticipants}/${participants.length || 0}</strong>
            <small>${debtCopy}</small>
          </div>
        </div>
        <div class="trip-analysis-grid">
          <div class="trip-analysis-card">
            <div class="trip-analysis-card-head">
              <div>
                <h3 style="margin:0;">${escapeHTML(txt('Analyse catégorie', 'Category analysis'))}</h3>
                <div class="muted" style="font-size:12px;">${escapeHTML(txt('Lecture du trip en devise pivot du compte.', 'Trip readout in the account pivot currency.'))}</div>
              </div>
              <div class="pill">${escapeHTML(pivot)}</div>
            </div>
            ${catHTML}
          </div>
          <div class="trip-analysis-card">
            <div class="trip-analysis-card-head">
              <div>
                <h3 style="margin:0;">${escapeHTML(txt('Analyse participant', 'Participant analysis'))}</h3>
                <div class="muted" style="font-size:12px;">${escapeHTML(txt('Qui paie, qui consomme, qui avance.', 'Who pays, who consumes, who advances.'))}</div>
              </div>
              <div class="pill">${escapeHTML(txt('Pivot', 'Pivot'))} ${escapeHTML(pivot)}</div>
            </div>
            ${participantHTML}
          </div>
        </div>
      </div>`;
}

export function renderTripTabs(options) {
  const escapeHTML = options.escapeHTML || fallbackEscape;
  return `<div class="trip-tabs"><button class="btn primary" id="trip-tab-recap" type="button">${escapeHTML(options.recapLabel)}</button><button class="btn trip-tab-btn" id="trip-tab-history" type="button">${escapeHTML(options.historyLabel)}</button></div>`;
}

export function renderTripSplitParticipants({
  members,
  selectedMemberIds,
  title = 'Participants concernés',
  hint = 'En mode égal, le total est réparti seulement entre les participants cochés. Les autres ont une part à 0.',
  meLabel = '(moi)',
  emptyLabel = '—',
  escapeHTML = fallbackEscape,
}) {
  const rows = Array.isArray(members) ? members : [];
  const defaultSelected = rows.map((member) => String(member?.id ?? '')).filter(Boolean);
  const selected = new Set(
    Array.isArray(selectedMemberIds)
      ? selectedMemberIds.map(String)
      : defaultSelected,
  );

  return `
    <div class="muted trip-split-participants-title">${escapeHTML(title)}</div>
    <div class="trip-split-participants-list">
      ${rows.map((member) => {
        const id = String(member?.id ?? '');
        const checked = selected.has(id) ? 'checked' : '';
        const name = member?.name || emptyLabel;
        const suffix = member?.isMe ? ` ${meLabel}` : '';
        return `
        <label class="trip-split-participant-choice">
          <input type="checkbox" data-trip-split-member="${escapeHTML(id)}" ${checked} />
          <span>${escapeHTML(name)}${escapeHTML(suffix)}</span>
        </label>`;
      }).join('')}
    </div>
    <div class="muted trip-split-participants-hint">${escapeHTML(hint)}</div>
  `;
}

export function renderTripSplitBox({
  mode = 'equal',
  members,
  selectedMemberIds,
  activeCount,
  amountAutoParts,
  previousPercents,
  previousAmounts,
  seedPercents,
  seedAmounts,
  labels = {},
  escapeHTML = fallbackEscape,
}) {
  const rows = Array.isArray(members) ? members : [];
  const selected = new Set(Array.isArray(selectedMemberIds) ? selectedMemberIds.map(String) : []);
  const activeRows = Number(activeCount) || rows.filter((member) => selected.has(String(member?.id ?? ''))).length;
  const previousPct = previousPercents || {}, previousAmt = previousAmounts || {}, seededPct = seedPercents || {}, seededAmt = seedAmounts || {};
  const nameCell = (member) => `${escapeHTML(member?.name || '—')}${member?.isMe ? ` <span class='muted'>${escapeHTML(labels.me || '(moi)')}</span>` : ''}`;

  if (mode === 'equal') {
    return `<div class="muted">${escapeHTML(labels.equalSummary || `Égal entre ${activeRows} participant(s) coché(s).`)}</div>`;
  }

  if (mode === 'percent') {
    const def = activeRows ? (100 / activeRows) : 0;
    const body = rows.map((member) => {
      const id = String(member?.id ?? '');
      const isActive = selected.has(id);
      const disabled = isActive ? '' : 'disabled';
      const value = (previousPct[id] ?? seededPct[id] ?? def).toString();
      return `<tr>
            <td data-label="${escapeHTML(labels.participant || 'Participant')}">${nameCell(member)}</td>
            <td data-label="%">
              <input id="trip-split-pct-${escapeHTML(id)}" type="number" step="0.01" min="0" value="${escapeHTML(isActive ? value : '0')}" ${disabled} />
            </td>
          </tr>`;
    }).join('');

    return `
          <div class="muted trip-split-table-note">${escapeHTML(labels.percentTotal || 'Somme = 100%')}</div>
          <table class="trip-split-table">
            <thead><tr><th>${escapeHTML(labels.participant || 'Participant')}</th><th>%</th></tr></thead>
            <tbody>${body}</tbody>
          </table>
          <div class="muted trip-split-table-note">${escapeHTML(labels.rounding || 'Les montants seront arrondis au centime et ajustés pour retomber exactement sur le total.')}</div>
        `;
  }

  if (mode === 'amount') {
    const autoParts = Array.isArray(amountAutoParts) ? amountAutoParts : [];
    const body = rows.map((member, index) => {
      const id = String(member?.id ?? '');
      const isActive = selected.has(id);
      const disabled = isActive ? '' : 'disabled';
      const autoValue = autoParts[index] ?? 0;
      const hasManualValue = previousAmt[id] !== undefined || seededAmt[id] !== undefined;
      const value = hasManualValue
        ? (previousAmt[id] ?? seededAmt[id] ?? '').toString()
        : (isActive ? Number(autoValue || 0).toFixed(2) : '0');
      const autoAttr = !hasManualValue && isActive ? 'data-auto="1"' : 'data-auto="0"';
      return `<tr>
            <td data-label="${escapeHTML(labels.participant || 'Participant')}">${nameCell(member)}</td>
            <td data-label="${escapeHTML(labels.amount || 'Montant')}">
              <input id="trip-split-amt-${escapeHTML(id)}" type="number" step="0.01" min="0" value="${escapeHTML(isActive ? value : '0')}" ${autoAttr} ${disabled} />
            </td>
          </tr>`;
    }).join('');
    return `
          <table class="trip-split-table">
            <thead><tr><th>${escapeHTML(labels.participant || 'Participant')}</th><th>${escapeHTML(labels.amount || 'Montant')}</th></tr></thead>
            <tbody>${body}</tbody>
          </table>
        `;
  }

  return '';
}
