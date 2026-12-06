import test from 'node:test';
import assert from 'node:assert/strict';
import { startPayerDecision, decidePayment, projectPayerDecision, openDispute } from './payer-lifecycle.mjs';

const fixture = (overrides = {}) => startPayerDecision({
  expenseId: 'shared-60-aud', authorId: 'alice', payerId: 'bob', amountMinor: 6000, currency: 'AUD',
  shares: [
    { memberId: 'member-a', shareMinor: 3000, budget: { entryId: 'budget-a', currency: 'NZD', amountMinor: 2700 } },
    { memberId: 'member-b', shareMinor: 3000, budget: { entryId: 'budget-b', currency: 'AUD', amountMinor: 3000 } },
  ],
  ...overrides,
});
const decide = (expense, decision, opts = {}) => decidePayment(expense, { actorId:'bob', decisionId:'decision-1', decision, ...opts });

test('pending expenses count in both budgets and trip balance, not in automatic repayment', () => {
  const totals = projectPayerDecision(fixture());
  assert.equal(totals.provisional, true);
  assert.deepEqual(totals.budget.map(x => [x.amountMinor, x.currency]), [[2700,'NZD'],[3000,'AUD']]);
  assert.equal(totals.tripAmountMinor, 6000);
  assert.equal(totals.eligibleForSettlement, false);
});
test('acceptance keeps the exact same posting identities and can be replayed', () => {
  const pending = fixture(), accepted = decide(pending, 'accept');
  assert.equal(projectPayerDecision(accepted).provisional, false);
  assert.deepEqual(projectPayerDecision(accepted).budget, projectPayerDecision(pending).budget);
  assert.equal(projectPayerDecision(accepted).eligibleForSettlement, true);
  assert.equal(decide(accepted, 'accept'), accepted);
});
test('refusal leaves history but removes every share and is idempotent', () => {
  const refused = decide(fixture(), 'decline');
  assert.deepEqual(projectPayerDecision(refused), { historyStatus:'declined', provisional:false, budget:[],
    tripAmountMinor:0, shares:[], eligibleForSettlement:false });
  assert.equal(decide(refused, 'decline'), refused);
  assert.throws(() => decide(refused, 'accept'), /already final/);
  assert.throws(() => decide(refused, 'decline', {decisionId:'other-phone'}), /already final/);
});
test('an unrelated participant and the author cannot decide for a different payer', () => {
  for (const actorId of ['alice','charlie']) assert.throws(() => decide(fixture(), 'decline', { actorId }), /designated/);
});
test('self-paid expenses are already confirmed; no decline path for any actor', () => {
  const expense = fixture({ payerId:'alice' });
  assert.equal(expense.status, 'confirmed');
  for (const actorId of ['alice','bob']) assert.throws(() => decide(expense,'decline',{actorId}), /designated/);
});
test('a guest without an account never leaves the expense waiting indefinitely', () => {
  const expense = fixture({ payerId:null });
  assert.equal(expense.status, 'guest');
  assert.equal(projectPayerDecision(expense).eligibleForSettlement, true);
  assert.throws(() => decide(expense, 'accept'), /designated/);
});
test('opening a dispute leaves the expense and budget unchanged', () => {
  const expense = fixture({ payerId:'alice' });
  const before = projectPayerDecision(expense);
  assert.deepEqual(openDispute(expense,{ actorMemberId:'member-b', disputeId:'q-1' }),
    { disputeId:'q-1', expenseId:'shared-60-aud', actorMemberId:'member-b', status:'open' });
  assert.deepEqual(projectPayerDecision(expense),before);
  assert.throws(() => openDispute(expense,{actorMemberId:'other',disputeId:'q-2'}), /No confirmed share/);
});
test('invalid share totals cannot create an expense state', () => {
  assert.throws(() => fixture({ shares:[{ memberId:'member-a',shareMinor:3000 }] }), /add up/);
});
