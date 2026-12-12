import { outstandingLiquidation } from '../portfolio/portfolioLiquidation.js';
import { depreciationSchedule, closeDepreciationAtSale } from '../../core/assetDepreciation.js';
export { depreciationSchedule };
import { assetBudgetDisposals } from '../../core/assetRules.js';
import { estimateWithdrawal, isReclassifiedAsset, safeWalletLink, summarizeEnvelope } from '../portfolio/portfolioRules.js';
import { hasTripPaymentOrigin } from '../../core/tripPaymentOrigin.js';
import { advanceSettings, depositBalance, depositMatcher, positionLedger, assetRattachements } from './accountingPositions.js';
import { debtLedger } from './accountingDebts.js';
// Personal management statements, not a statutory or closed general ledger.
import { mappedAccount, resolveAccount, assetAccount, walletAccount } from './accountingMapping.js';
import { accountInfo } from './accountingChart.js';
import { budgetWindow, allocateBudgetAmount, internalAccounting, personalTripShare, accountingFxDate, settledAt, needsAccountingTransaction } from './accountingRecognition.js';
import { financialIndicators } from './accountingIndicators.js';
import { buildAccountingTripRows } from './accountingTripBalances.js';
import { convertAccountingAmount } from './accountingFx.js';
export { ACCOUNTS, categoryKey, mappedAccount } from './accountingMapping.js';
export const money = value => Number.isFinite(value) ? (value || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : 'Non disponible';
const cents = value => Math.round(Number(value) * 100);
const round = value => Math.round(value * 100) / 100;
export function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value || '') && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
const field = (row, camel, snake) => row[camel] ?? row[snake];
const currencyOf = row => String(row.currency || '').toUpperCase();
const inScope = (row, travelId) => !field(row, 'travelId', 'travel_id') || String(field(row, 'travelId', 'travel_id')) === String(travelId);
const unique = rows => [...new Map(rows.filter(r => r?.id).map(r => [String(r.id), r])).values()];

export function buildAccountingReport(data, { start, end, currency, travelId, today, settings = {}, mode = 'consolidated' }) {
  if (!validDate(start) || !validDate(end) || start > end || !validDate(today)) throw new Error('Période invalide.');
  const entries = [], excluded = [], accrualRows = [], warnings = new Set();
  const transactions = unique(data.transactions || []).filter(t => inScope(t, travelId));
  const accountAssets = unique(data.assets || []);
  const assets = accountAssets.filter(a => inScope(a, travelId));
  const attachments = assetRattachements(settings, { ...data, assets, transactions }, today);
  const links = attachments.links;
  attachments.errors.forEach(w => warnings.add(w));
  const ledger = debtLedger(settings, transactions, today, links);
  ledger.warnings.forEach(w => warnings.add(w));
  const positions = positionLedger(advanceSettings(settings), transactions, links, today);
  positions.errors.forEach(w => warnings.add(w));
  const fullyLinkedCapital = new Set([...ledger.fundingTransactions, ...positions.claimed]);
  for (const tx of transactions) {
    const id = String(tx.id), principal = ledger.principalByTransaction.get(id);
    if (principal && cents(tx.amount) === cents(principal)) fullyLinkedCapital.add(id);
  }
  const selected = row => mode !== 'native' || currencyOf(row) === currency;
  const missingFx = new Set();
  const convert = (value, from, at) => {
    const result = convertAccountingAmount(value, from, currency, at, data.fx);
    if (result.amount === null && Number.isFinite(value)) missingFx.add(`${from}/${currency} ${at}`);
    return result;
  };
  const isDeposit = depositMatcher(settings);
  const attached = new Set(links.map(l => String(l.transaction_id)));
  const deposits = transactions.filter(t => selected(t) && isDeposit(t) && ['income','expense'].includes(t.type)
    && !attached.has(String(t.id)) && !positions.claimed.has(String(t.id)) && !ledger.fundingTransactions.has(String(t.id))
    && !ledger.principalByTransaction.has(String(t.id)) && !internalAccounting(t) && !hasTripPaymentOrigin(t)
    && !t.virtualBudgetOnly && field(t, 'recurringInstanceStatus', 'recurring_instance_status') !== 'skipped');
  const depositIds = new Set(deposits.map(t => String(t.id)));
  const depositsNet = depositBalance(deposits, today, convert);
  if (depositsNet === null) warnings.add('Solde du compte 275000 indisponible : vérifie les montants et les taux FX.');
  const portfolio = data.financialPortfolio || [];
  const linkedInvestments = new Map();
  const ambiguousInvestmentLinks = new Set();
  for (const envelope of portfolio) for (const movement of envelope.movements) {
    if (!['wallet-in','wallet-out'].includes(movement.kind) || !movement.txId) continue;
    if (linkedInvestments.has(movement.txId)) ambiguousInvestmentLinks.add(movement.txId);
    linkedInvestments.set(movement.txId, { envelope, movement });
  }
  if (data.financialPortfolio === null) warnings.add('Placements hors trésorerie indisponibles : bilan incomplet.');
  for (const envelope of portfolio.filter(selected)) {
    const claim = outstandingLiquidation(envelope, today);
    if (!(claim > 0)) continue;
    const details = envelope.liquidation;
    accrualRows.push({ id: `liquidation:${envelope.id}`, sourceType:'investment', sourceId:envelope.id,
      date:details.date, label:details.label, ...convert(claim / 100, currencyOf(envelope), today),
      side:'asset', account:'467100', explanation:`${details.debtor} · ${details.due ? 'Échéance : '+details.due : 'Échéance inconnue'}. Créance de liquidation hors trésorerie et hors résultat.` });
  }
  const investmentRows = portfolio.filter(e => e.opening.date <= today && selected(e) && outstandingLiquidation(e, today) === null).map(e => {
    const { current, latest } = summarizeEnvelope(e, today);
    // Withholding is an estimate of realizable value, not a booked payment or liability.
    const estimate = estimateWithdrawal(current, e.withdrawal), nativeCurrency = currencyOf(e);
    const grossOriginalAmount = current / 100;
    const estimatedWithholdingOriginalAmount = estimate ? estimate.tax / 100 : null;
    const basis = estimate
      ? `Net estimé au retrait : solde brut ${money(grossOriginalAmount)} ${nativeCurrency} − retenue estimée ${money(estimatedWithholdingOriginalAmount)} ${nativeCurrency}. Aucun impôt ni mouvement Wallet enregistré.`
      : 'Solde brut retenu en l’absence d’estimation de retrait.';
    return { id:`investment:${e.id}`, sourceId:e.id, sourceType:'investment', label:e.label,
      account:e.type === 'equity' ? '261000' : '271000', date:today,
      ...convert((estimate?.net ?? current) / 100, nativeCurrency, today),
      grossOriginalAmount, estimatedWithholdingOriginalAmount,
      explanation:`${basis} Placement à l’échelle du compte, hors trésorerie. Dernier relevé : ${latest.date} ; mouvements ultérieurs inclus.` };
  });
  const addExcluded = (tx, reason) => excluded.push({ id: `tx:${tx.id}`, sourceId: tx.id, sourceType: 'transaction', label: tx.label || tx.category || 'Transaction', date: String(tx.dateStart ?? tx.date_start ?? '').slice(0, 10), amount: Number(tx.amount), currency: currencyOf(tx), reason });
  const addAccrual = (tx, value, side, account, label) => {
    if (value === 0) return;
    const reversed = value !== null && value < 0;
    accrualRows.push({ id: `accrual:${tx.id}`, sourceId: tx.id, sourceType: 'transaction', date: today, label: `${label} · ${tx.label || tx.category || 'Transaction'}`, amount: value === null ? null : Math.abs(value), currency, side: reversed ? (side === 'asset' ? 'liability' : 'asset') : side, account: reversed ? (side === 'asset' ? '467200' : '467100') : account, explanation: 'Régularisation calculée sur les dates budgétaires, distincte des compléments déclarés. Ne pas la saisir une seconde fois.' });
  };
  for (const tx of transactions.filter(selected)) {
    const window = budgetWindow(tx), cashDate = String(tx.cashDate || tx.dateStart || tx.date_start || '').slice(0, 10);
    const principal = ledger.principalByTransaction.get(String(tx.id)) || 0;
    const amount = round(Number(tx.amount) - principal), txLinks = links.filter(l => String(l.transaction_id) === String(tx.id));
    const investment = linkedInvestments.get(String(tx.id));
    const validInvestment = investment && !ambiguousInvestmentLinks.has(String(tx.id)) && !txLinks.length && !principal
      && !positions.claimed.has(String(tx.id)) && !ledger.fundingTransactions.has(String(tx.id))
      && investment.movement.date <= today && safeWalletLink(tx, investment.movement.kind, investment.envelope.currency, investment.movement.date)
      && Math.round(Number(tx.amount) * 100) === Math.abs(investment.movement.cents);
    if (investment && !validInvestment) warnings.add('Certains transferts de placements ne correspondent plus à l’opération Wallet.');
    let reason = '';
    if (validInvestment) reason = investment.envelope.liquidation ? 'Encaissement d’une créance de liquidation, hors résultat' : 'Transfert Wallet / placement hors trésorerie, hors résultat';
    else if (internalAccounting(tx)) reason = 'Mouvement interne de trésorerie exclu';
    else if (depositIds.has(String(tx.id))) reason = 'Caution suivie au compte 275000, hors résultat';
    else if (positions.claimed.has(String(tx.id))) reason = 'Capital rattaché à une avance, hors résultat';
    else if (ledger.fundingTransactions.has(String(tx.id))) reason = 'Emprunt reçu affecté à une dette, hors revenus';
    else if (principal && fullyLinkedCapital.has(String(tx.id))) reason = 'Remboursement de capital affecté à une dette, hors charges';
    else if (isDeposit(tx) && hasTripPaymentOrigin(tx)) reason = 'Caution suivie dans Trip, hors résultat';
    else if (!window) { reason = 'Dates budgétaires invalides'; warnings.add('Des dates budgétaires sont invalides : résultat et bilan à vérifier.'); }
    else if (tx.amount == null || String(tx.amount).trim() === '' || !Number.isFinite(amount)) { reason = 'Montant invalide'; warnings.add('Des montants sources sont invalides.'); }
    else if (tx.virtualBudgetOnly || field(tx, 'recurringInstanceStatus', 'recurring_instance_status') === 'skipped') reason = 'Simulation ou occurrence ignorée';
    else if (hasTripPaymentOrigin(tx) && (field(tx, 'outOfBudget', 'out_of_budget') === true || field(tx, 'affectsBudget', 'affects_budget') === false)) reason = 'Décaissement Trip brut hors résultat personnel';
    else if (txLinks.some(l => l.relation_type === 'purchase')) reason = 'Achat immobilisé : charge répartie par amortissement';
    else if (txLinks.some(l => ['sale', 'financing', 'extra_cost'].includes(l.relation_type))) { reason = 'Opération patrimoniale à rapprocher'; warnings.add('Cessions, financements ou coûts annexes à rapprocher : bilan non validé.'); }
    else if (/^ajustement wallet$/i.test(tx.category || '')) reason = 'Ajustement de solde hors résultat';
    else if (!['income', 'expense'].includes(tx.type)) reason = 'Type non pris en charge';
    else if (mappedAccount(tx, settings) === '471000') { reason = 'Affectation patrimoniale à rapprocher'; warnings.add('Des affectations patrimoniales restent à rapprocher.'); }
    if (!reason && !['income','expense'].includes(accountInfo(mappedAccount(tx, settings))?.kind || (/^512/.test(mappedAccount(tx, settings)) ? 'asset' : tx.type))) { reason = 'Affectation au bilan : hors revenus et charges, valeur issue des comptes, biens ou dettes suivies'; if (!/^512/.test(mappedAccount(tx, settings))) warnings.add('Des opérations affectées au bilan restent à rapprocher avec leurs biens ou dettes sources.'); }
    if (reason) { addExcluded(tx, reason); continue; }
    if (field(tx, 'payNow', 'pay_now') !== false && !validDate(cashDate)) warnings.add('Date de trésorerie manquante pour une opération indiquée réglée : contrepartie à confirmer.');
    const resolved = resolveAccount(tx, settings), kind = accountInfo(resolved.account)?.kind || tx.type;
    const direction = kind === tx.type ? 1 : -1;
    const paid = settledAt(tx, today);
    if (!needsAccountingTransaction(tx, start, end, today)) continue;
    if (field(tx, 'payNow', 'pay_now') !== false && cashDate > today) warnings.add('Une opération est indiquée réglée avec une date de trésorerie future : solde du compte et dette à rapprocher.');
    const converted = convert(amount, currencyOf(tx), accountingFxDate(tx, today));
    const recognized = allocateBudgetAmount(converted.amount, window, window.start, today);
    const deferred = converted.amount === null ? null : round(converted.amount - recognized);
    // Trip balances already carry settlements/claims: a personal share is not a second payable.
    if (!personalTripShare(tx)) {
      if (!paid) addAccrual(tx, recognized, tx.type === 'expense' ? 'liability' : 'asset', tx.type === 'expense' ? '401000' : '411000', tx.type === 'expense' ? 'Charge à payer' : 'Revenu à recevoir');
      else if (window.end > today) addAccrual(tx, deferred, tx.type === 'expense' ? 'asset' : 'liability', tx.type === 'expense' ? '486000' : '487000', tx.type === 'expense' ? 'Charge constatée d’avance' : 'Produit constaté d’avance');
    }
    const until = end < today ? end : today;
    if (window.start > until || window.end < start) continue;
    const allocated = allocateBudgetAmount(converted.amount, window, start, until);
    entries.push({ id: `tx:${tx.id}`, sourceId: tx.id, sourceType: 'transaction', date: window.start > start ? window.start : start, ...converted, amount: allocated === null ? null : direction * allocated, originalAmount: direction * allocateBudgetAmount(amount, window, start, until), sourceAmount: Number(tx.amount), principalRepaid: principal, budgetStart: window.start, budgetEnd: window.end, cashDate, paid, kind, ...resolved, category: tx.category || 'Sans catégorie', subcategory: tx.subcategory || '', label: tx.label || tx.category || 'Transaction', explanation: `${principal ? `Capital remboursé exclu des charges : ${principal} ${currencyOf(tx)}. ` : ''}Rattachement budgétaire du ${window.start} au ${window.end}, au prorata des jours inclus dans la période. ${personalTripShare(tx) ? 'Quote-part personnelle ; créances et dettes suivies dans les soldes Trip, sans seconde régularisation' : paid ? 'Réglé' : 'Non réglé : contrepartie au bilan'}. Les dates de trésorerie ne déterminent pas la période du résultat.` });
  }
  const assetRows = [];
  // A manual archive is not proof of sale. Try the two existing exit
  // validators against its ownership events before allowing historical entries.
  const archived = accountAssets.filter(a => a.status === 'archived');
  const saleCandidates = [...accountAssets,
    ...archived.map(a => ({ ...a, status: 'active' })),
    ...archived.map(a => ({ ...a, status: 'sold' }))];
  const disposals = new Map(assetBudgetDisposals(saleCandidates, data.owners, data.ownershipEvents || [], data.userId)
    .map(d => [d.assetId, d]));
  // Display native historical evidence separately. Never inject another
  // trip's amortization (or another period's charge) into the active report.
  const disposedDepreciation = accountAssets.flatMap(a => {
    const disposal = disposals.get(a.id);
    if (!disposal || disposal.date > today) return [];
    const schedule = depreciationSchedule(a, disposal.percent / 100);
    const history = schedule && closeDepreciationAtSale(schedule, a, disposal.date);
    return [{ id:a.id, label:a.name || 'Bien', currency:currencyOf(a), date:disposal.date,
      otherTravel:!inScope(a, travelId), cumulative: history ? history.at(-1)?.cumulative ?? 0 : null,
      installments:history?.filter(row => row.amount > 0) || [] }];
  }).sort((a, b) => b.date.localeCompare(a.date));
  if (data.ownershipEvents === null) warnings.add('Historique des cessions indisponible : actualise pour vérifier les amortissements des biens vendus.');
  for (const asset of assets.filter(selected)) {
    const owners = (data.owners || []).filter(o => String(o.asset_id) === String(asset.id));
    const identity = owners.filter(o => data.userId && o.user_id === data.userId);
    const mine = identity.length ? identity : owners.filter(o => o.is_me === true || /^(toi|moi|you|me)$/i.test(String(o.display_name || '').trim()));
    const share = owners.length ? (mine.length === 1 ? Number(mine[0].ownership_percent) / 100 : NaN) : 1;
    const disposal = disposals.get(asset.id);
    if (!disposal && (['archived', 'sold'].includes(asset.status) || share === 0)) {
      warnings.add('Biens vendus ou archivés exclus : leur historique de sortie reste à rapprocher.'); continue;
    }
    const originalShare = disposal ? disposal.percent / 100 : share;
    if (!Number.isFinite(originalShare) || originalShare < 0 || originalShare > 1) { warnings.add('Quote-part de propriété non identifiée : certains biens sont exclus.'); continue; }
    const fullSchedule = depreciationSchedule(asset, originalShare);
    if (!fullSchedule) { warnings.add('Certains biens ont des paramètres d’amortissement incomplets et sont exclus.'); continue; }
    const disposed = !!disposal && disposal.date <= today;
    const schedule = disposed ? closeDepreciationAtSale(fullSchedule, asset, disposal.date) : fullSchedule;
    if (asset.purchase_date > today) continue;
    const gross = round(Number(asset.purchase_value) * originalShare);
    const accumulated = schedule.filter(r => r.date <= today).at(-1)?.cumulative || 0;
    const assetFx = convert(gross, currencyOf(asset), asset.purchase_date);
    const accumulatedFx = convert(accumulated, currencyOf(asset), asset.purchase_date).amount;
    if (!disposed && asset.status !== 'archived' && !isReclassifiedAsset(asset, portfolio, data.userId, today)) assetRows.push({ id: `asset:${asset.id}`, sourceType: 'asset', sourceId: asset.id, account: assetAccount(asset), label: asset.name || 'Bien', ...assetFx, originalAmount: round(gross - accumulated), gross: assetFx.amount, accumulated: accumulatedFx, amount: assetFx.amount === null ? null : round(assetFx.amount - accumulatedFx), share: originalShare, date: today, explanation: 'Valeur d’acquisition à ta quote-part − amortissements cumulés. Taux historique d’acquisition conservé pour le bien et ses dotations ; valeur résiduelle conservée.' });
    for (const row of schedule.filter(r => r.date >= start && r.date <= end && r.date <= today && r.amount > 0)) {
      const conversion = convert(row.amount, currencyOf(asset), asset.purchase_date);
      const cumulative = convert(row.cumulative, currencyOf(asset), asset.purchase_date).amount;
      const before = convert(round(row.cumulative - row.amount), currencyOf(asset), asset.purchase_date).amount;
      entries.push({ ...row, ...conversion, amount: cumulative === null ? null : round(cumulative - before), id: `depreciation:${asset.id}:${row.date}`, sourceType: 'asset', sourceId: asset.id, kind: 'expense', account: '681120', category: 'Amortissements', label: asset.name || 'Bien', explanation: disposed && row.date === disposal.date ? 'Dotation à la date de cession, à la quote-part de propriété et au taux d’acquisition. Sans mouvement de trésorerie.' : 'Dotation linéaire de fin de mois, à la quote-part de propriété et au taux d’acquisition. Arrondis par différence des cumuls. Sans mouvement de trésorerie.' });
    }
    if (!links.some(l => String(l.asset_id) === String(asset.id) && l.relation_type === 'purchase')) warnings.add('Certains biens n’ont pas de transaction d’achat liée : vérifier les doubles charges dans Patrimoine.');
  }
  if (data.partial) warnings.add('Données hors ligne ou incomplètes : vérifier les chiffres après actualisation.');
  const wallets = unique(data.wallets || []).filter(w => inScope(w, travelId) && selected(w));
  const walletRows = wallets.map(w => {
    const balance = (data.walletBalances || []).find(b => String(b.walletId ?? b.wallet_id) === String(w.id));
    const raw = balance?.effectiveBalance ?? balance?.effective_balance;
    const amount = raw == null ? null : Number(raw);
    if (amount === null || !Number.isFinite(amount)) warnings.add('Certains soldes de comptes ne sont pas disponibles.');
    return { id: `wallet:${w.id}`, sourceId: w.id, sourceType: 'wallet', account: walletAccount(w.id, settings), label: w.name || 'Compte', date: today, ...convert(amount, currencyOf(w), today), explanation: 'Solde courant calculé par TravelBudget depuis le solde de référence et les mouvements réglés. Conversion au taux journalier de la date du bilan. Inclut les comptes archivés encore porteurs d’un solde.' };
  });
  const sum = (rows, key = 'amount') => rows.every(r => Number.isFinite(r[key])) ? rows.reduce((total, row) => total + cents(row[key]), 0) / 100 : null;
  const income = sum(entries.filter(e => e.kind === 'income'));
  const expenses = sum(entries.filter(e => e.kind === 'expense'));
  const depreciation = sum(entries.filter(e => e.account === '681120'));
  const cash = walletRows.every(w => w.amount !== null) ? sum(walletRows) : null;
  const declarationCurrencies = mode === 'native' ? [currency] : [...new Set([currency, ...transactions.map(currencyOf), ...assets.map(currencyOf), ...wallets.map(currencyOf), ...Object.keys(settings.balances || {}), ...ledger.rows.map(currencyOf)])].filter(Boolean).sort();
  const unconfirmed = [], declaredRows = [];
  const equityMode = settings.equityMode === 'declared' ? 'declared' : 'calculated';
  const declaredValue = (cur, key) => {
    const declared = settings.balances?.[cur] || {};
    const raw = declared[key];
    if (raw === '' || raw == null) return 0;
    if (!Number.isFinite(Number(raw)) || (key !== 'equity' && Number(raw) < 0)) { warnings.add('Solde complémentaire invalide : corrige le paramétrage.'); return null; }
    const amount = convert(Number(raw), cur, today).amount;
    declaredRows.push({ currency: cur, key, amount });
    return amount;
  };
  const positionRows = positions.rows.filter(selected).map(p => ({ ...p, ...convert(p.amount, p.currency, today), explanation: 'Versements moins remboursements rattachés, sans nouvelle écriture bancaire. Paramétrage local à cet appareil.' }));
  const positionAssets = sum([...positionRows, { amount: depositsNet }]);
  const declaredDebt = sum(declarationCurrencies.map(cur => ({ amount: declaredValue(cur, 'debt') })));
  const declaredReceivable = sum(declarationCurrencies.map(cur => ({ amount: declaredValue(cur, 'receivable') })));
  const declaredEquity = equityMode === 'declared' ? sum(declarationCurrencies.map(cur => ({ amount: declaredValue(cur, 'equity') }))) : null;
  if (equityMode === 'declared' && !declarationCurrencies.some(cur => settings.balances?.[cur]?.equity !== '' && settings.balances?.[cur]?.equity != null)) unconfirmed.push('Capital de référence non saisi : renseigne un montant dans les compléments facultatifs.');
  const tripResult = buildAccountingTripRows((data.tripBalances || []).filter(selected), {
    today, currency, mode, convert, tripCurrency: data.tripCurrency, tripRate: data.tripRate,
  });
  const tripRows = tripResult.rows;
  if (data.tripBalances === null) warnings.add('Soldes Trip indisponibles : les créances, dettes et le patrimoine net ne peuvent pas être entièrement calculés.');
  if (tripResult.incomplete) warnings.add('Un solde Trip ou son taux FX est indisponible : le bilan Trip est incomplet.');
  const tripReceivable = data.tripBalances === null || tripResult.incomplete ? null : sum(tripRows.filter(t => t.side === 'asset'));
  const tripDebt = data.tripBalances === null || tripResult.incomplete ? null : sum(tripRows.filter(t => t.side === 'liability'));
  const accrualAssets = sum(accrualRows.filter(r => r.side === 'asset')), accrualLiabilities = sum(accrualRows.filter(r => r.side === 'liability'));
  const debtRows = ledger.rows.filter(selected).map(d => { const balanceFx = convert(d.remaining, d.currency, today); return { ...d, balanceFx, amount: balanceFx.amount }; });
  const trackedDebt = sum(debtRows);
  const debt = sum([{ amount: declaredDebt }, { amount: accrualLiabilities }, { amount: trackedDebt }, { amount: tripDebt }]);
  const receivable = sum([{ amount: positionAssets }, { amount: declaredReceivable }, { amount: accrualAssets }, { amount: tripReceivable }]);
  const investments = data.financialPortfolio === null ? null : sum(investmentRows);
  const netAssets = sum([...assetRows, { amount: investments }]);
  const netWorth = [cash, debt, receivable, netAssets].every(Number.isFinite) ? round(cash + netAssets + receivable - debt) : null;
  const availableCash = sum(walletRows.filter(w => w.amount === null || w.amount >= 0));
  const overdraft = sum(walletRows.filter(w => w.amount === null || w.amount < 0).map(w => ({ amount: w.amount === null ? null : -w.amount })));
  const totalAssets = sum([{ amount: availableCash }, { amount: netAssets }, { amount: receivable }]);
  const liabilities = sum([{ amount: overdraft }, { amount: debt }]);
  const confirmedEquity = equityMode === 'calculated' ? netWorth : unconfirmed.length ? null : declaredEquity;
  const totalFunding = sum([{ amount: confirmedEquity }, { amount: liabilities }]);
  const knownSum = rows => sum(rows.filter(r => Number.isFinite(r.amount)));
  const knownAssets = knownSum([{ amount: depositsNet }, ...positionRows, ...tripRows.filter(t => t.side === 'asset'), ...walletRows.filter(w => w.amount >= 0), ...assetRows, ...investmentRows, ...accrualRows.filter(r => r.side === 'asset'), ...declaredRows.filter(r => r.key === 'receivable')]);
  const knownFunding = knownSum([{ amount: confirmedEquity }, ...tripRows.filter(t => t.side === 'liability'), ...debtRows, ...walletRows.filter(w => w.amount < 0).map(w => ({ amount: -w.amount })), ...accrualRows.filter(r => r.side === 'liability'), ...declaredRows.filter(r => r.key === 'debt')]);
  const balanceGap = totalAssets !== null && totalFunding !== null ? round(totalAssets - totalFunding) : null;
  const periodDays = Math.floor((Date.parse(end < today ? end : today) - Date.parse(start)) / 86400000) + 1;
  const cashExpenses = expenses !== null && depreciation !== null ? round(expenses - depreciation) : null;
  const monthlyExpenses = cashExpenses !== null && periodDays > 0 ? cashExpenses * 365.25 / (12 * periodDays) : null;
  const autonomyMonths = monthlyExpenses > 0 && cash !== null ? round(Math.max(0, cash) / monthlyExpenses) : null;
  const debtRatio = totalAssets > 0 && liabilities !== null ? round(liabilities / totalAssets * 100) : null;
  if (unconfirmed.length) warnings.add(unconfirmed.join(' '));
  if (balanceGap !== null && balanceGap !== 0) warnings.add('Écart actif/passif réel à rapprocher : les capitaux propres déclarés ne couvrent pas les actifs nets recensés.');
  const result = income !== null && expenses !== null ? round(income - expenses) : null;
  if (missingFx.size) warnings.add(`${missingFx.size} conversion(s) sans taux FX daté : les totaux concernés sont non disponibles. Déplie les comptes pour identifier les sources.`);
  if (data.fx?.errors?.length) warnings.add('Certaines séries FX n’ont pas pu être actualisées ; seuls les taux datés disponibles sont utilisés.');
  const reviewCount = entries.filter(e => e.origin === 'review').length;
  if (reviewCount) warnings.add(`${reviewCount} mouvement(s) à classer ou à confirmer dans le paramétrage.`);
  const indicators = financialIndicators({ entries, income, expenses, depreciation, cash, totalAssets, liabilities, confirmedEquity, netAssets, availableCash, result, periodDays });
  const balanceStatus = balanceGap === null ? 'incomplete' : balanceGap !== 0 ? 'unbalanced' : warnings.size || data.partial ? 'review' : equityMode === 'calculated' ? 'calculated' : 'balanced';
  return { fullyLinkedCapital, disposedDepreciation, positionRows, depositsNet, investmentRows, investments, equityMode, tripRows, tripDebt, tripReceivable, accountLabels: Object.fromEntries(wallets.map(w => [walletAccount(w.id, settings), w.name || 'Compte bancaire'])), debtRows, trackedDebt, knownAssets, knownFunding, indicators, balanceGap, balanceStatus, confirmedEquity, declaredDebt, declaredReceivable, accrualRows, accrualAssets, accrualLiabilities, entries: entries.sort((a, b) => a.account.localeCompare(b.account, 'fr', { numeric: true }) || a.category.localeCompare(b.category, 'fr', { numeric: true }) || (a.subcategory || '').localeCompare(b.subcategory || '', 'fr', { numeric: true }) || a.date.localeCompare(b.date) || a.id.localeCompare(b.id)), excluded, assetRows, walletRows, warnings: [...warnings], income, expenses, depreciation, result, cash, debt, receivable, netAssets, netWorth, declarationCurrencies, unconfirmed, availableCash, overdraft, totalAssets, liabilities, totalFunding, autonomyMonths, debtRatio, cashExpenses, mode, savingRate: income > 0 && expenses !== null && depreciation !== null ? round((income - (expenses - depreciation)) / income * 100) : null, currency, start, end, today };
}
