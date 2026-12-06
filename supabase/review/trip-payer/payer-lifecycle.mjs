// Executable contract for the new write flow. This is not an authorization
// boundary: account IDs, membership and allocations must be resolved server-side.
const FINAL = new Set(['confirmed', 'declined']);

function identifier(value) {
  return typeof value === 'string' && !!value.trim() && value.trim() === value;
}

function requireId(value, name) {
  if (!identifier(value)) throw new TypeError(name + ' is required');
  return value;
}

function minorUnits(value, name) {
  if (!Number.isSafeInteger(value) || value < 0) throw new TypeError(name + ' must be non-negative minor units');
  return value;
}

function currencyCode(value) {
  if (typeof value !== 'string' || !/^[A-Z]{3}$/.test(value)) throw new TypeError('Invalid currency');
  return value;
}

export function startPayerDecision({ expenseId, authorId, payerId, amountMinor, currency, shares }) {
  requireId(expenseId, 'Expense');
  requireId(authorId, 'Author');
  if (payerId !== null) requireId(payerId, 'Payer');
  minorUnits(amountMinor, 'Amount');
  currencyCode(currency);
  if (!amountMinor || !Array.isArray(shares) || !shares.length) throw new TypeError('Expense and shares required');
  const members = new Set();
  let allocated = 0n;
  const split = shares.map(({ memberId, shareMinor, budget }) => {
    requireId(memberId, 'Member');
    minorUnits(shareMinor, 'Share');
    if (members.has(memberId)) throw new TypeError('Duplicate share');
    members.add(memberId);
    allocated += BigInt(shareMinor);
    if (budget !== null && budget !== undefined) {
      requireId(budget.entryId, 'Budget entry');
      currencyCode(budget.currency);
      minorUnits(budget.amountMinor, 'Budget share');
      if (shareMinor === 0 && budget.amountMinor !== 0) throw new TypeError('Zero share cannot affect budget');
    }
    return Object.freeze({ memberId, shareMinor, budget: budget ? Object.freeze({ ...budget }) : null });
  });
  if (allocated !== BigInt(amountMinor)) throw new RangeError('Shares do not add up');
  const ids = split.filter(x => x.budget).map(x => x.budget.entryId);
  if (new Set(ids).size !== ids.length) throw new TypeError('Budget entry reused');
  return Object.freeze({
    expenseId, authorId, payerId, amountMinor, currency,
    shares: Object.freeze(split),
    // Guests without a sign-in cannot be sent an approval to accept.
    status: payerId === null ? 'guest' : payerId === authorId ? 'confirmed' : 'pending',
    decisionId: null
  });
}

export function decidePayment(current, { actorId, decisionId, decision }) {
  requireId(actorId, 'Actor');
  requireId(decisionId, 'Decision');
  if (!['accept', 'decline'].includes(decision)) throw new TypeError('Unknown decision');
  if (!current.payerId || current.payerId === current.authorId || actorId !== current.payerId) {
    throw new Error('Only the designated external payer may decide');
  }
  const requested = decision === 'accept' ? 'confirmed' : 'declined';
  if (FINAL.has(current.status)) {
    if (current.decisionId === decisionId && current.status === requested) return current;
    throw new Error('Decision is already final');
  }
  if (current.status !== 'pending') throw new Error('Expense is not pending');
  return Object.freeze({ ...current, status: requested, decisionId });
}

export function projectPayerDecision(current) {
  const removed = current.status === 'declined';
  const provisional = current.status === 'pending';
  return {
    historyStatus: current.status,
    provisional,
    // Same accounting keys in pending/confirmed: acceptance never adds a second posting.
    budget: removed ? [] : current.shares.filter(x => x.budget).map(({ memberId, budget }) =>
      ({ memberId, entryId: budget.entryId, amountMinor: budget.amountMinor, currency: budget.currency })),
    tripAmountMinor: removed ? 0 : current.amountMinor,
    shares: removed ? [] : current.shares.map(({ memberId, shareMinor }) => ({ memberId, shareMinor })),
    // A pending allocation belongs in the displayed balance, not in a payment suggestion.
    eligibleForSettlement: !removed && !provisional,
  };
}

export function openDispute(current, { actorMemberId, disputeId }) {
  requireId(actorMemberId, 'Member');
  requireId(disputeId, 'Dispute');
  if (!['confirmed','guest'].includes(current.status) ||
      !current.shares.some(s => s.memberId === actorMemberId && s.shareMinor > 0)) {
    throw new Error('No confirmed share to dispute');
  }
  return Object.freeze({ disputeId, expenseId: current.expenseId, actorMemberId, status: 'open' });
}
