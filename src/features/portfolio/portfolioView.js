import { outstandingLiquidation } from './portfolioLiquidation.js';
import { KINDS, TYPES, addMovement, canManageMovement, editMovement, removeMovement, localDay, newEnvelope, safeWalletLink, summarizeEnvelope, duplicateLegacyAsset, linkLegacySource, isReclassifiedAsset, updateWithdrawal, estimateWithdrawal, portfolioNetValues } from './portfolioRules.js';
import { installPortfolioHistory } from './portfolioHistory.js';
import { readPortfolio, savePortfolio } from './portfolioData.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
const captions = {
  type: [['Retraite / Superannuation','Retirement / Superannuation'], ['Compte-titres','Brokerage'], ['PEA','PEA'], ['Assurance-vie','Life insurance'], ['PER','PER'], ['Participation','Equity stake'], ['Autre placement','Other investment']],
  kind: [['Valeur relevée','Statement value'], ['Apport employeur','Employer contribution'], ['Autre apport externe','Other external contribution'], ['Versement Wallet déjà saisi','Existing Wallet deposit'], ['Retrait vers Wallet déjà saisi','Existing Wallet withdrawal'], ['Rendement confirmé','Confirmed return'], ['Frais','Fees'], ['Taxe','Tax'], ['Assurance','Insurance'], ['Apport personnel hors Wallet','Personal contribution outside Wallet']],
};
function formatMoney(cents, currency, lang) {
  return new Intl.NumberFormat(lang, { style:'currency', currency, currencyDisplay:'code', minimumFractionDigits:2, maximumFractionDigits:2 }).format(cents / 100);
}

export function installPortfolio(win) {
  const section = win.document.getElementById('tb-financial-portfolio');
  if (!section || section.dataset.bound) return;
  section.dataset.bound = '1';
  const view = win.document.getElementById('view-assets');
  const dialog = win.document.createElement('dialog');
  dialog.className = 'tb-portfolio-dialog';
  dialog.setAttribute('aria-labelledby', 'tb-portfolio-dialog-title');
  view.append(dialog);
  let trigger = null, triggerId = '', triggerMode = '', refreshRequired = false;
  let operation = 0, current = null, busy = false, owner = '', error = '';
  const uid = () => win.sbUser?.id || '';
  const lang = () => win.tbGetLang?.() || 'fr';
  const label = (fr, en) => win.tbAssetText?.(fr,en) ?? (lang() === 'en' ? en : fr);
  const actionLabel = (fr, en, es) => lang() === 'es' ? es : label(fr,en);
  const textEdit = () => actionLabel('Modifier','Edit','Editar');
  const textDelete = () => actionLabel('Supprimer','Delete','Eliminar');
  const cancel = () => actionLabel('Annuler','Cancel','Cancelar');
  const named = (category, code) => label(...(captions[category][(category === 'type' ? TYPES : KINDS).indexOf(code)] || [code, code]));
  const display = (cents, currency) => formatMoney(cents, currency, lang());
  const txs = () => win.state?.transactions || [];
  const legacyAssets = () => win.state?.assets || [];
  win.tbPortfolioReclassifies = asset => uid() === owner && !!current && isReclassifiedAsset(asset,current.entries,owner,localDay());
  win.tbPortfolioNetValues = () => uid() === owner && current ? portfolioNetValues(current.entries) : null;
  const refreshTotals = () => win.dispatchEvent(new win.Event('tb:portfolio_totals_changed'));
  const repaintAssets = () => { if (!view.classList.contains('hidden')) void win.renderAssets?.('portfolio-reclassification'); };
  function addEnvelope(input) {
    const draft = newEnvelope(input);
    if (!input.legacyAssetId) return draft;
    if (input.legacyConfirm !== 'on') throw new Error('legacy');
    return linkLegacySource(draft, legacyAssets().find(a=>a.id===input.legacyAssetId), current.entries, owner);
  }
  const options = (cat, values) => values.map(v => `<option value="${v}">${named(cat,v)}</option>`).join('');
  const optionsForWallet = (e, kind, day, editing) => txs().filter(tx => safeWalletLink(tx, kind, e.currency, day)
    && !current.entries.some(item => item.movements.some(m => m !== editing && m.txId === String(tx.id))))
    .map(tx => `<option value="${esc(tx.id)}"${editing?.txId === String(tx.id) ? ' selected' : ''}>${esc(tx.label || tx.category || '')} · ${esc(display(Math.round(Number(tx.amount)*100), e.currency))}</option>`).join('');
  function dateInput(min = '1900-01-01', value = localDay()) {
    return `<input type="date" name="date" min="${esc(min)}" max="${localDay()}" value="${esc(value)}" required>`;
  }

  function liquidationCard(e) {
    const h = e.liquidation;
    const claim = outstandingLiquidation(e, localDay());
    const date = d => d ? `<time datetime="${esc(d)}">${esc(d.split('-').reverse().join('/'))}</time>` : label('Inconnue','Unknown');
    const premiums = h.contributions.reduce((sum,c) => sum+c.cents, 0);
    const monthLabel = new Intl.DateTimeFormat(lang(), {month:'long', year:'numeric', timeZone:'UTC'});
    return `<article class="tb-asset-card tb-financial-asset-card" data-portfolio-card="${esc(e.id)}">
      <div class="tb-asset-top"><div><div class="tb-asset-kicker">${label('Placement clôturé','Closed investment')}</div><h3>${esc(e.label)}</h3>
      <p>${esc(named('type',e.type))} · ${date(h.date)}</p></div><span>${esc(e.currency)}</span></div>
      <div class="tb-asset-metrics"><div class="tb-asset-primary"><small>${label('Créance de liquidation · hors trésorerie','Liquidation receivable · non-cash')}</small><strong>${esc(display(claim ?? h.claimCents,e.currency))}</strong></div>
      <div><small>${label('Statut','Status')}</small><strong>${claim === 0 ? label('Soldée','Settled') : label('En attente de règlement','Awaiting payment')}</strong></div></div>
      <div class="tb-asset-facts"><span>${label('Débiteur','Debtor')} : ${esc(h.debtor)}</span><span>${label('Échéance','Due date')} : ${date(h.due)}</span></div>
      <details><summary>${label('Historique du contrat','Contract history')}</summary>
      <p>${label('Souscription','Subscription')} : ${date(h.subscribed)} · ${label('Premier prélèvement','First debit')} : ${date(h.firstDebit)}</p>
      <p>${label('Valorisation connue','Known valuation')} : ${date(e.opening.date)} · ${esc(display(e.opening.cents,e.currency))}</p>
      <p>${label('Créance à la liquidation','Claim at liquidation')} : ${date(h.date)} · ${esc(display(h.claimCents,e.currency))}</p>
      <p>${label('Déclaration transmise','Claim filed')} : ${date(h.filed)} · ${label('Accusé reçu','Acknowledgment received')} : ${date(h.acknowledged)}</p>
      <p>${label('Cotisations estimées','Estimated premiums')} : ${esc(display(premiums,e.currency))}.</p>
      <p>${label('Écart brut historique, non comptabilisé comme moins-value','Historical gross difference, not booked as a loss')} : ${esc(display(premiums-h.claimCents,e.currency))}.</p>
      <details><summary>${label('Cotisations mensuelles','Monthly premiums')}</summary><ul>${h.contributions.map(c => `<li>${esc(monthLabel.format(new Date(c.month+'-01T00:00:00Z')))} · ${esc(display(c.cents,e.currency))} · ${label('Estimation','Estimate')}</li>`).join('')}</ul></details></details>
      ${claim > 0 || e.movements.some(m => canManageMovement(e,m)) ? `<div class="tb-asset-actions"><button type="button" data-portfolio-open="movements">${claim > 0 ? label('Rattacher un encaissement','Link a received payment') : label('Mouvements','Movements')}</button></div>` : ''}
      </article>`;
  }
  function card(e) {
    if (e.liquidation) return liquidationCard(e);
    const r = summarizeEnvelope(e);
    const metric = cents => {
      const amount = new Intl.NumberFormat(lang(), {minimumFractionDigits:2, maximumFractionDigits:2}).format(cents/100);
      return `<span class="tb-portfolio-metric-number">${esc(amount)}</span> <span class="tb-portfolio-metric-currency">${esc(e.currency)}</span>`;
    };
    const terms = e.withdrawal;
    const estimate = estimateWithdrawal(r.current, terms);
    const eligible = terms?.eligibleFrom;
    const percent = n => new Intl.NumberFormat(lang(),{maximumFractionDigits:2}).format(n/100) + ' %';
    const day = d => `<time datetime="${esc(d)}">${esc(d.split('-').reverse().join('/'))}</time>`;
    return `<article class="tb-asset-card tb-financial-asset-card" data-portfolio-card="${esc(e.id)}">
      <div class="tb-asset-top"><div><div class="tb-asset-kicker">${label('Placement financier','Financial investment')}</div><h3>${esc(e.label)}</h3><p>${esc(named('type',e.type))}</p></div><span>${esc(e.currency)}</span></div>
      <div class="tb-asset-metrics"><div class="tb-asset-primary"><small>${estimate ? label('Net estimé au retrait','Estimated net withdrawal') : label('Solde brut actuel','Current gross balance')}</small><strong>${metric(estimate?.net ?? r.current)}</strong></div>
      <div><small>${estimate ? label('Solde brut actuel','Current gross balance') : label('Dernier relevé','Last statement')}</small><strong>${metric(estimate ? r.current : r.latest.cents)}</strong>${estimate ? '' : `<small>${day(r.latest.date)}</small>`}</div></div>
      ${estimate || eligible ? `<div class="tb-asset-facts">
      ${estimate ? `<span>${label('Retenue estimée','Estimated withholding')} : <strong>${esc(display(estimate.tax,e.currency))}</strong> · ${esc(percent(terms.taxBps))} ${label('sur','on')} ${esc(percent(terms.taxableShareBps))}</span>` : ''}
      ${eligible ? `<span>${eligible > localDay() ? label('Demande possible à partir du','Claim possible from') : label('Date indicative de demande','Indicative claim date')} ${day(eligible)}</span>` : ''}
      </div>` : ''}
      <div class="tb-asset-progress"><div><small>${estimate ? label('Évolution du brut et du net estimé','Gross and estimated net history') : label('Évolution du solde brut','Gross balance history')}</small><small>${label('Relevé du','Statement date')} ${day(r.latest.date)}</small></div></div>
      <div data-portfolio-history><div data-history-output aria-busy="true"></div></div>
      <div class="tb-asset-actions"><div class="tb-asset-action-group"><button type="button" data-portfolio-open="movements">${label('Mouvements','Movements')}</button><button type="button" data-portfolio-open="withdrawal">${label('Retrait et fiscalité','Withdrawal and tax')}</button></div></div>
      </article>`;
  }
  function withdrawal(e) {
    const terms = e.withdrawal;
    const fieldValue = value => value == null ? '' : String(value / 100);
    return `<form data-portfolio-withdrawal="${esc(e.id)}" class="tb-portfolio-form">
      <label>${label('Retenue estimée (%)','Estimated withholding (%)')}<input name="taxRate" type="number" min="0" max="100" step=".01" value="${fieldValue(terms?.taxBps)}"></label>
      <label>${label('Part du solde imposable (%)','Taxable share of balance (%)')}<input name="taxableShare" type="number" min="0" max="100" step=".01" placeholder="100" value="${fieldValue(terms?.taxableShareBps)}"></label>
      <label>${label('Demande possible à partir du','Claim possible from')}<input name="eligibleFrom" type="date" min="1900-01-01" max="9999-12-31" value="${esc(terms?.eligibleFrom || '')}"></label>
      <p class="muted">${label('Hypothèse de retrait. Si la part imposable est vide, le calcul porte sur 100 % du solde. La date est indicative : aucun virement ne sera ajouté au Wallet ou au budget.','Withdrawal estimate. A blank taxable share means 100% of the balance. The date is indicative: no entry will be added to Wallet or Budget.')}</p>
      <button type="submit" class="btn primary">${label('Enregistrer','Save')}</button><p role="status" data-portfolio-status></p>
      </form>`;
  }
  function movementDetails(m, e) {
    return `<time datetime="${esc(m.date)}">${esc(m.date)}</time> · ${esc(named('kind',m.kind))} · ${esc(display(m.cents,e.currency))}`;
  }
  function movementRow(m,e) {
    const menuLabel = actionLabel('Actions du mouvement','Movement actions','Acciones del movimiento');
    return `<li class="tb-portfolio-journal-row" data-portfolio-movement="${esc(m.id)}">
      <span>${movementDetails(m,e)}</span>${canManageMovement(e,m) ? `<details class="tb-wallet-manage tb-portfolio-manage">
        <summary aria-label="${esc(menuLabel + ' : ' + m.date + ' · ' + named('kind',m.kind))}">⋯</summary>
        <div class="tb-wallet-manage-panel"><button type="button" class="btn" data-portfolio-movement-action="edit">${textEdit()}</button>
        <button type="button" class="btn tb-wallet-delete-btn" data-portfolio-movement-action="delete">${textDelete()}</button></div>
      </details>` : ''}</li>`;
  }
  function movementForm(e, m) {
    const closed = !!e.liquidation;
    const kind = m?.kind || (closed ? 'wallet-out' : 'snapshot');
    const wallet = kind.startsWith('wallet-');
    const min = closed ? e.liquidation.date : e.opening.date;
    const date = m?.date || localDay();
    const amount = m ? (kind === 'returns' ? m.cents : Math.abs(m.cents))/100 : '';
    const hint = wallet ? label('La transaction Wallet reste inchangée.', 'The Wallet entry is unchanged.')
      : kind === 'snapshot' ? label('Solde du relevé en fin de journée, frais inclus.', 'End-of-day statement value, including booked fees.')
      : label('Les mouvements du jour sont inclus dans le relevé.', 'Same-day movements are included in the statement.');
    return `<form data-portfolio-entry="${esc(e.id)}" ${m ? `data-portfolio-edit="${esc(m.id)}"` : ''} class="tb-portfolio-form">
      ${m ? `<h4>${actionLabel('Modifier le mouvement','Edit movement','Editar el movimiento')}</h4>` : ''}
      ${closed ? '<input name="kind" type="hidden" value="wallet-out">' : `<label>${label('Action','Action')}<select name="kind">${KINDS.map(v => `<option value="${v}"${v === kind ? ' selected' : ''}>${esc(named('kind',v))}</option>`).join('')}</select></label>`}
      <label>${closed ? label('Date d’encaissement','Payment date') : label('Date','Date')}${dateInput(min,date)}</label>
      <label data-portfolio-cash ${wallet ? 'hidden' : ''}>${label('Montant','Amount')} (${esc(e.currency)})<input name="amount" type="number" step="0.01" value="${amount}" ${wallet ? 'disabled' : 'required'}></label>
      <label data-portfolio-link ${wallet ? '' : 'hidden'}>${closed ? label('Encaissement Wallet hors budget','Out-of-budget Wallet payment') : label('Mouvement Wallet du voyage','Trip Wallet entry')}<select name="txId" ${wallet ? 'required' : 'disabled'}>${wallet ? `<option value="">${label('Mouvement réglé hors budget','Settled, out-of-budget entry')}</option>${optionsForWallet(e,kind,date,m)}` : ''}</select></label>
      <button type="submit" class="btn primary">${closed && !m ? label('Rattacher','Link payment') : actionLabel('Enregistrer','Save','Guardar')}</button>
      ${m ? `<button type="button" class="btn" data-portfolio-movement-cancel="${esc(m.id)}">${cancel()}</button>` : ''}
      <p data-portfolio-hint class="muted">${hint}</p><p role="status" data-portfolio-status></p></form>`;
  }
  function movements(e, journalOpen = false) {
    const r = summarizeEnvelope(e);
    const journal = r.movements.map(m => movementRow(m,e)).join('');
    const closed = !!e.liquidation;
    return `${!closed && r.difference !== null ? `<p>${label('Écart à expliquer entre relevés','Unreconciled change between statements')} : ${esc(display(r.difference,e.currency))}</p>` : ''}
      <details data-portfolio-journal ${journalOpen ? 'open' : ''}><summary>${label('Mouvements et relevés','Movements and statements')}</summary>
      <ul class="tb-portfolio-journal">${journal}<li>${esc(e.opening.date)} · ${label('Solde de départ','Opening value')} · ${esc(display(e.opening.cents,e.currency))}</li></ul></details>
      <div data-portfolio-movement-form>
        ${closed ? `<p>${label('Enregistre d’abord le virement réellement reçu sur le Wallet, hors budget, puis rattache-le ici. Le rattachement ne crée pas de seconde transaction.','First record the actual payment in the Wallet, out of budget, then link it here. Linking does not create a second transaction.')}</p>` : ''}
        ${!closed || outstandingLiquidation(e,localDay()) > 0 ? movementForm(e) : '<p role="status" data-portfolio-status></p>'}
      </div>`;
  }
  function deleteMovementForm(e,m) {
    return `<form class="tb-portfolio-form" data-portfolio-delete="${esc(m.id)}" data-portfolio-entry="${esc(e.id)}">
      <h4>${actionLabel('Supprimer ce mouvement ?','Delete this movement?','¿Eliminar este movimiento?')}</h4>
      <p>${movementDetails(m,e)}</p>
      ${m.txId ? `<p>${actionLabel('Seul le rattachement au placement sera supprimé. La transaction Wallet reste inchangée.','Only the investment link will be removed. The Wallet transaction remains unchanged.','Solo se eliminará el vínculo con la inversión. La transacción de la cartera no cambiará.')}</p>` : ''}
      <button type="button" class="btn" data-portfolio-movement-cancel="${esc(m.id)}">${cancel()}</button>
      <button type="submit" class="btn danger tb-portfolio-danger">${textDelete()}</button>
      <p role="status" data-portfolio-status></p></form>`;
  }
  function focusMovement(id) {
    const row = [...dialog.querySelectorAll('[data-portfolio-movement]')].find(el => el.dataset.portfolioMovement === id);
    (row?.querySelector('summary') || dialog.querySelector('[data-portfolio-journal] > summary'))?.focus();
  }
  function showMovements(entry, open = false) {
    dialog.querySelector('[data-portfolio-dialog-content]').innerHTML = movements(entry,open);
  }
  function syncAdd() {
    const add = view.querySelector('[data-portfolio-open="new"]');
    if (add) add.disabled = !current || busy || refreshRequired;
  }
  function clearCharts() {
    for (const el of section.querySelectorAll('.tb-portfolio-chart')) win.tbAssetValueChart?.dispose(el);
  }
  function draw() {
    refreshTotals();
    clearCharts();
    syncAdd();
    section.hidden = false;
    section.innerHTML = current ? current.entries.map(card).join('') : `<div class="tb-portfolio-status" role="status">${error ? label('Placements indisponibles.','Investments unavailable.') : label('Chargement des placements…','Loading investments…')}${error ? ` <button class="btn" type="button" data-portfolio-refresh>${label('Réessayer','Retry')}</button>` : ''}</div>`;
    for (const history of section.querySelectorAll('[data-portfolio-history]')) {
      history.dispatchEvent(new win.Event('tb:portfolio-history'));
    }
  }
  function openDialog(mode, button, entry) {
    const title = mode === 'new' ? label('Ajouter un placement','Add investment')
      : mode === 'withdrawal' ? label('Retrait et fiscalité','Withdrawal and tax') : label('Mouvements du placement','Investment movements');
    dialog.innerHTML = `<div class="tb-portfolio-dialog-head"><div><h3 id="tb-portfolio-dialog-title">${title}</h3>${entry ? `<p>${esc(entry.label)}</p>` : ''}</div><button class="btn" type="button" data-portfolio-close autofocus>${label('Fermer','Close')}</button></div><div data-portfolio-dialog-content>${mode === 'withdrawal' ? withdrawal(entry) : mode === 'movements' ? movements(entry) : newForm()}</div>`;
    trigger = button; triggerId = entry?.id || ''; triggerMode = mode;
    dialog.showModal();
  }
  function newForm() {
    const candidates = legacyAssets().filter(a=>duplicateLegacyAsset(a,owner,a.currency) && !current.entries.some(e=>e.legacyAssetId===a.id));
    const link = candidates.length ? `<label>${label('Ancienne fiche (facultatif)','Previous asset record (optional)')}<select name="legacyAssetId">
      <option value="">${label('Aucune ancienne fiche','No previous record')}</option>
      ${candidates.map(a=>`<option value="${esc(a.id)}">${esc(a.name)} · ${esc(display(Math.round(Number(a.purchase_value)*100),a.currency))} · ${esc(a.purchase_date)} · #${esc(a.id.slice(0,8))}</option>`).join('')}</select></label>
      <label><input type="checkbox" name="legacyConfirm">${label('Je confirme que c’est le même placement. L’ancienne fiche cesse de compter mais reste consultable.','I confirm this is the same investment. The previous record stops counting but remains accessible.')}</label>` : '';
    return `<form data-portfolio-new class="tb-portfolio-form"><label>${label('Nom','Name')}<input name="label" maxlength="100" required placeholder="Rest Super"></label><label>${label('Type','Type')}<select name="type">${options('type', TYPES)}</select></label><label>${label('Devise','Currency')}<input name="currency" maxlength="3" pattern="[A-Za-z]{3}" required placeholder="AUD"></label><label>${label('Date du solde','Balance date')}${dateInput()}</label><label>${label('Solde de départ','Opening value')}<input name="amount" type="number" step="0.01" min="0" required></label>${link}<button class="btn primary" type="submit">${label('Créer le placement','Create investment')}</button><p role="status" data-portfolio-status></p></form>`;
  }
  async function refresh() {
    const requested = uid(), token = ++operation;
    owner = requested; current = null; error = ''; busy = false; refreshRequired = false; draw();
    try {
      if (!requested || !win.sb?.from || win.tbIsOfflineMode?.() === true) throw Error();
      const read = await readPortfolio(win.sb, requested);
      if (token === operation && requested === uid()) { current = read; draw(); if (read.entries.some(e=>e.legacyAssetId)) repaintAssets(); }
    } catch {
      if (token === operation && requested === uid()) { error = 'read'; draw(); }
    }
  }
  installPortfolioHistory(win, section, { label, named, display, find: id => current?.entries.find(e => e.id === id) });
  win.addEventListener('tb:assets_grid_ready', syncAdd);
  view.addEventListener('click', event => {
    if (event.target.closest('[data-portfolio-refresh]')) { refresh(); return; }
    const button = event.target.closest('[data-portfolio-open]');
    if (!button || !current || busy || refreshRequired || dialog.open) return;
    const mode = button.dataset.portfolioOpen;
    const entry = current.entries.find(e => e.id === button.closest('[data-portfolio-card]')?.dataset.portfolioCard);
    if (mode === 'new' || entry) openDialog(mode,button,entry);
  });
  dialog.addEventListener('click', event => {
    if (event.target.closest('[data-portfolio-close]') && !busy) { dialog.close(); return; }
    if (busy || refreshRequired || !current || !owner || owner !== uid() || triggerMode !== 'movements') return;
    if (!event.target.closest('.tb-portfolio-manage')) {
      dialog.querySelectorAll('.tb-portfolio-manage[open]').forEach(menu => { menu.open = false; });
    }
    const button = event.target.closest('[data-portfolio-movement-action]');
    const cancelButton = event.target.closest('[data-portfolio-movement-cancel]');
    if (!button && !cancelButton) {
      const toggle = event.target.closest('.tb-portfolio-manage > summary')?.parentElement;
      if (toggle) dialog.querySelectorAll('.tb-portfolio-manage[open]').forEach(menu => { if (menu !== toggle) menu.open = false; });
      return;
    }
    const entry = current.entries.find(e => e.id === triggerId);
    if (!entry) return;
    if (cancelButton) { showMovements(entry,true); focusMovement(cancelButton.dataset.portfolioMovementCancel); return; }
    const id = button.closest('[data-portfolio-movement]')?.dataset.portfolioMovement;
    const movement = entry.movements.find(m => m.id === id);
    if (!canManageMovement(entry,movement)) return;
    button.closest('.tb-portfolio-manage').open = false;
    const area = dialog.querySelector('[data-portfolio-movement-form]');
    const journal = dialog.querySelector('[data-portfolio-journal]');
    journal.before(area);
    const editing = button.dataset.portfolioMovementAction === 'edit';
    area.innerHTML = editing ? movementForm(entry,movement) : deleteMovementForm(entry,movement);
    (editing ? area.querySelector('[name=date]') : area.querySelector('[data-portfolio-movement-cancel]'))?.focus();
  });
  dialog.addEventListener('cancel', event => {
    if (busy) { event.preventDefault(); return; }
    const menu = dialog.querySelector('.tb-portfolio-manage[open]');
    if (menu) { event.preventDefault(); menu.open = false; menu.querySelector('summary').focus(); }
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    dialog.replaceChildren();
    if (refreshRequired) refresh();
    (trigger?.isConnected ? trigger : section.querySelector(`[data-portfolio-card="${win.CSS.escape(triggerId)}"] [data-portfolio-open="${triggerMode}"]`)
      || view.querySelector('[data-portfolio-open="new"]:enabled'))?.focus();
    trigger = null;
  });
  dialog.addEventListener('change', event => {
    const form = event.target.closest('[data-portfolio-entry]');
    if (!form || !current || !event.target.matches('[name=kind],[name=date]')) return;
    const { kind, date, amount, txId } = form.elements;
    const wallet = kind.value.startsWith('wallet-');
    form.querySelector('[data-portfolio-cash]').hidden = wallet;
    form.querySelector('[data-portfolio-link]').hidden = !wallet;
    amount.disabled = wallet; amount.required = !wallet; txId.disabled = !wallet; txId.required = wallet;
    if (wallet) {
      const e = current.entries.find(x => x.id === form.dataset.portfolioEntry);
      txId.innerHTML = `<option value="">${label('Mouvement réglé hors budget','Settled, out-of-budget entry')}</option>` + optionsForWallet(e,kind.value,date.value,e.movements.find(m => m.id === form.dataset.portfolioEdit));
    }
    form.querySelector('[data-portfolio-hint]').textContent = wallet ? label('La transaction Wallet reste inchangée.', 'The Wallet entry is unchanged.')
      : kind.value === 'snapshot' ? label('Solde du relevé en fin de journée, frais inclus.', 'End-of-day statement value, including booked fees.')
      : label('Les mouvements du jour sont inclus dans le relevé.', 'Same-day movements are included in the statement.');
  });
  dialog.addEventListener('submit', async event => {
    const form = event.target;
    if (!form.matches('[data-portfolio-entry],[data-portfolio-new],[data-portfolio-withdrawal]')) return;
    event.preventDefault();
    if (busy || refreshRequired || !current || !owner || owner !== uid() || win.tbIsOfflineMode?.() === true) return;
    const status = form.querySelector('[data-portfolio-status]'), button = form.querySelector('button[type=submit]');
    const token = operation, userId = owner;
    const { portfolioEntry:id, portfolioEdit:editId, portfolioDelete:deleteId } = form.dataset;
    busy = true; button.disabled = true;
    try {
      const input = Object.fromEntries(new FormData(form));
      const entries = form.hasAttribute('data-portfolio-new') ? [...current.entries, addEnvelope(input)]
        : form.hasAttribute('data-portfolio-withdrawal') ? updateWithdrawal(current.entries, form.dataset.portfolioWithdrawal, input)
          : deleteId ? removeMovement(current.entries,id,deleteId)
            : editId ? editMovement(current.entries,id,editId,input,txs().find(t => String(t.id) === input.txId))
              : addMovement(current.entries,id,input,txs().find(t => String(t.id) === input.txId));
      status.textContent = label('Enregistrement…', 'Saving…');
      const saved = await savePortfolio(win.sb, userId, current, entries);
      if (token === operation && uid() === userId) {
        current = saved; draw(); if (input.legacyAssetId) repaintAssets();
        if (!form.hasAttribute('data-portfolio-entry')) dialog.close();
        else {
          const entry = current.entries.find(e => e.id === id);
          showMovements(entry, !!(editId || deleteId) || dialog.querySelector('[data-portfolio-journal]')?.open);
          dialog.querySelector('[data-portfolio-status]').textContent = deleteId
            ? actionLabel('Mouvement supprimé.','Movement deleted.','Movimiento eliminado.')
            : actionLabel('Mouvement enregistré.','Movement saved.','Movimiento guardado.');
          if (editId || deleteId) focusMovement(editId || deleteId);
          else (dialog.querySelector(entry.liquidation ? '[name=date]' : '[name=kind]') || dialog.querySelector('[data-portfolio-journal] > summary'))?.focus();
        }
      }
    } catch (e) {
      if (token !== operation || uid() !== userId) return;
      refreshRequired = e.message === 'conflict' || e.message === 'write';
      status.textContent = e.message === 'conflict' ? label('Modifié ailleurs. Ferme pour actualiser.', 'Changed elsewhere. Close to refresh.')
        : e.message === 'write' ? label('Enregistrement incertain. Ferme pour actualiser.', 'Save unconfirmed. Close to refresh.')
          : e.message === 'legacy' ? label('Confirme l’ancienne fiche et vérifie que les deux devises correspondent.','Confirm the previous record and check that both currencies match.')
        : e.message === 'withdrawal' ? label('Vérifie les pourcentages (0 à 100) et la date.', 'Check the percentages (0 to 100) and date.')
          : e.message === 'negative' ? actionLabel('Cette modification rendrait le solde négatif.','This change would make the balance negative.','Este cambio dejaría un saldo negativo.')
          : label('Vérifie le montant, la date et la référence Wallet.',  'Check the amount, date and Wallet reference.');
    } finally { if (token === operation && uid() === userId) { busy = false; button.disabled = refreshRequired; syncAdd(); } }
  });
  win.addEventListener('tb:auth_scope_changed', () => {
    operation++; owner = ''; current = null; busy = false; error = ''; refreshRequired = false;
    if (dialog.open) dialog.close();
    clearCharts();
    section.replaceChildren();
    refreshTotals();
    syncAdd();
    if (!view.classList.contains('hidden') && uid()) refresh();
  });
  (win.tbOnLangChange ||= []).push(() => { if (!busy) draw(); });
  refresh();
}
