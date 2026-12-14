const amount = value => Number.isFinite(Number(value)) ? Number(value) : 0;

// Estimated fees remain in budget projections but are not payable cash commitments.
export function projectExpenseCommitments({ spent, paidSpent, estimatedTxDetails = [] } = {}) {
  const pending = amount(spent) - amount(paidSpent);
  const estimated = estimatedTxDetails.reduce((sum, row) => sum + amount(row.visibleAmount), 0);
  return { cashPending: Math.max(0, pending - estimated), budgetPending: Math.max(0, pending) };
}
