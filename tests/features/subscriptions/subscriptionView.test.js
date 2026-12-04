import { describe, expect, it } from 'vitest';
import { renderSubscriptionsModule } from '../../../src/features/subscriptions/subscriptionView.js';

describe('subscription view', () => {
  const analysis = {
    comparison: [{ currency: 'AUD', planned: 200, actual: 190, delta: -10 }],
    flowComparison: [{ type: 'expense', currency: 'AUD', planned: 200, actual: 190, delta: -10 }],
    actualTotals: [{ currency: 'AUD', expenses: 190, income: 1094, delta: 904 }],
    baseCurrency: 'AUD',
    months: [{ month: '2026-08', missing: [], flowComparison: [{ type: 'expense', currency: 'AUD', planned: 200, actual: 190, delta: -10 }], actualTotals: [{ currency: 'AUD', expenses: 190, income: 1094, delta: 904 }] }],
    occurrences: [{ id: 'tx1', occurrenceDate: '2026-08-10', amount: 190, currency: 'AUD', status: 'paid', paid: true, generated: true, rule: { id: 'r1', label: 'Loyer', type: 'expense' } }],
    rules: [{ id: 'r1', label: 'Loyer', amount: 200, currency: 'AUD', type: 'expense', isActive: true }],
    activeRules: [{ id: 'r1' }], paid: [{ id: 'tx1' }], overdue: [], modified: [], manuallyLinked: [],
    ruleInsights: [{ rule: { id: 'r1', label: 'Netflix', type: 'expense' }, trackingOnly: true, paid: [{ id: 'tx1' }], monthly: [{ currency: 'AUD', amount: 19.99, source: 'actual-average' }], totalSpent: [{ currency: 'AUD', amount: 119.94 }], nextDueAt: '2026-09-10', nextDueEstimated: true }],
    associationQueue: [{ transaction: { id: 'tx2', label: 'NETFLIX.COM', amount: 19.99, currency: 'AUD', dateStart: '2026-08-16' }, suggestion: { rule: { id: 'r1', label: 'Netflix' }, confidence: 'high', reasons: ['Même devise', 'Libellé très proche'], duplicateCandidate: null } }],
  };

  it('renders the selected month with base-currency totals', () => {
    const html = renderSubscriptionsModule({ analysis, tab: 'overview' });
    expect(html).toContain('Abonnements');
    expect(html).toContain('Prévu');
    expect(html).toContain('Prévu, réel et bilan');
    expect(html).toContain('Différence');
    expect(html).toContain('Total dépenses');
    expect(html).toContain('Total revenus');
    expect(html).toContain('tb-subscription-flow__amounts');
    expect(html).toContain('904,00 $AU');
    expect(html).toContain('id="subscriptions-range"');
    expect(html).toMatch(/200,00\s\$AU/);
    expect(html).toContain('data-subscription-tab="occurrences"');
    expect(html).toContain('Analyse par abonnement');
    expect(html).toContain('Netflix');
    expect(html).toContain('Prochaine échéance estimée');
    expect(html).toContain('tb-subscription-spotlight--expense');
    expect(html).toContain('data-subscription-detail="r1"');
    expect(html).not.toContain('data-subscription-tab="associations"');
  });

  it('does not present a partial total as the full month when FX is missing', () => {
    const html = renderSubscriptionsModule({ analysis: { ...analysis, months: [{ ...analysis.months[0], missing: ['NZD'] }] } });
    expect(html).toContain('Taux de change manquant : NZD');
    expect(html).not.toContain('tb-subscription-flow--balance');
  });

  it('renders a detailed subscription sheet with history and contextual actions', () => {
    const html = renderSubscriptionsModule({ analysis: { ...analysis, ruleInsights: [{ ...analysis.ruleInsights[0], linked: analysis.occurrences }] }, detailRuleId: 'r1' });
    expect(html).toContain('data-subscription-detail-panel="r1"');
    expect(html).toContain('Prévu par mois');
    expect(html).toContain('Transactions liées');
    expect(html).toContain('data-rr-act="edit"');
    expect(html).toContain('data-subscription-detail-close');
  });

  it('visually distinguishes income and labels its actual amount as received', () => {
    const html = renderSubscriptionsModule({ analysis: {
      ...analysis,
      months: [{ ...analysis.months[0], flowComparison: [{ type: 'income', currency: 'AUD', planned: 1050, actual: 1094, delta: 44 }] }],
      activeRules: [{ id: 'salary' }],
      ruleInsights: [{ ...analysis.ruleInsights[0], rule: { id: 'salary', label: 'Salaire', type: 'income' } }],
    }, tab: 'overview' });
    expect(html).toContain('tb-subscription-flow--income');
    expect(html).toContain('Encaissé');
    expect(html).toContain('44,00 $AU');
    expect(html).toContain('tb-subscription-spotlight--income');
    expect(html).toContain('Total encaissé');
  });

  it('renders traceable occurrences and rule actions without losing stable hooks', () => {
    const defaultDue = renderSubscriptionsModule({ analysis, tab: 'occurrences' });
    expect(defaultDue).toContain('value="unpaid" selected');
    expect(defaultDue).not.toContain('data-subscription-open-transaction="tx1"');
    const occurrences = renderSubscriptionsModule({ analysis, tab: 'occurrences', payment: 'paid' });
    const rules = renderSubscriptionsModule({ analysis, tab: 'rules' });
    expect(occurrences).toContain('data-subscription-open-transaction="tx1"');
    expect(occurrences).toContain('Créée par la règle');
    expect(rules).toContain('data-rr-act="edit"');
    expect(rules).toContain('id="tb-recurring-add-btn"');
    for (const action of ['close', 'archive', 'delete']) expect(rules).toContain(`data-rr-act="${action}"`);
  });

  it('renders tracking-only rules without automatic pause or resume actions', () => {
    const html = renderSubscriptionsModule({ analysis: { ...analysis, rules: [{ id: 'manual', label: 'Netflix', trackingOnly: true, isActive: false }] }, tab: 'rules' });
    expect(html).toContain('Suivi manuel');
    expect(html).toContain('Aucune transaction générée');
    expect(html).not.toContain('data-rr-act="resume"');
  });
});

it('keeps closed and archived groups out of active overview without hiding paid history', () => {
  const active = { id: 'a', label: 'Actif', type: 'expense' };
  const closed = { id: 'c', label: 'Fermé', type: 'expense', closedAt: '2026-08-16', isActive: false };
  const archived = { id: 'r', label: 'Ancienne archive', type: 'expense', archived: true, isActive: false };
  const paused = { id: 'p', label: 'Suspendu', type: 'expense', isActive: false };
  const rules = [active, closed, archived, paused];
  const analysis = {
    baseCurrency: 'EUR', rules, activeRules: [active], ruleInsights: rules.map(rule => ({ rule })),
    months: [{ month: '2026-08', missing: [] }, { month: '2026-09', missing: [] }], overviewMonths: [],
    occurrences: rules.map((rule) => ({ id: 'tx-' + rule.id, rule, status: 'paid', paid: true, occurrenceDate: '2026-08-10' })),
  };
  const overview = renderSubscriptionsModule({ analysis, month: '2026-08' });
  expect(overview).toContain('data-subscription-insight="a"');
  expect(overview).toContain('data-subscription-occurrence="tx-a"');
  for (const rule of [closed, archived, paused]) {
    expect(overview).not.toContain('data-subscription-insight="' + rule.id + '"');
    expect(overview).not.toContain('data-subscription-occurrence="tx-' + rule.id + '"');
  }
  expect(renderSubscriptionsModule({ analysis, month: '2026-09' })).not.toContain('data-subscription-occurrence="tx-a"');
  const grouped = renderSubscriptionsModule({ analysis, tab: 'rules', openGroups: ['closed'] });
  expect(grouped).toMatch(/data-subscription-group="closed" open>[\s\S]*data-rr-card="c"/);
  expect(grouped).toMatch(/data-subscription-group="archived">[\s\S]*data-rr-card="r"/);
  expect(renderSubscriptionsModule({ analysis, tab: 'occurrences', payment: 'paid' })).toContain('data-subscription-occurrence="tx-c"');
});
