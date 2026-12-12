import { describe, expect, it } from 'vitest';
import { kpiBudgetPeriods } from '../../../src/features/kpi/kpiBudgetPeriods.js';
import { normalizeKpiLayout } from '../../../src/features/kpi/kpiLayoutPreferences.js';
import { renderKpiBudgetPeriods, renderKpiMiniCard, renderKpiTodayPanel, renderKpiHeader } from '../../../src/features/kpi/kpiView.js';

describe('KPI budget periods', () => {
  it('uses a Monday–Sunday calendar week across months, includes signed amounts, and reads each day once', () => {
    const visited = [];
    const entries = {
      '2026-11-30': { daily: 40, used: -15, baseCurrency: 'EUR' },
      '2026-12-02': { daily: 60, used: 80, baseCurrency: 'AUD' },
      '2026-12-06': { daily: 60, used: 0, baseCurrency: 'AUD' },
      '2026-12-18': { daily: 60, used: 35, baseCurrency: 'AUD' },
    };
    const [day, week, month] = kpiBudgetPeriods({
      dateISO: '2026-12-02', language: 'fr', currency: 'AUD',
      includesDate: date => Object.hasOwn(entries, date),
      getDaily: date => { visited.push(date); return entries[date]; },
      convert: (n, from, to, date) => {
        expect([from, to, date]).toEqual(['EUR', 'AUD', '2026-11-30']);
        return n * 2;
      },
    });
    expect(day).toMatchObject({ id: 'today', budget: 60, used: 80, remaining: -20 });
    expect(week).toMatchObject({ id: 'week', budget: 200, used: 50, remaining: 150 });
    expect(month).toMatchObject({ id: 'month', budget: 180, used: 115, remaining: 65 });
    expect(visited).toHaveLength(4);
    expect(week.range).toContain('30 nov');
    expect(week.range).toContain('6 déc');
  });

  it('does not label a partial multi-currency total as available', () => {
    const result = kpiBudgetPeriods({
      dateISO: '2028-02-29', language: 'es', currency: 'EUR',
      includesDate: date => date === '2028-02-28',
      getDaily: () => ({ daily: 45, used: 19, baseCurrency: 'NZD' }), convert: () => null,
    });
    expect(result[0]).toMatchObject({ label: 'Hoy', budget: null, missing: [] });
    expect(result[2]).toMatchObject({ label: 'Este mes', remaining: null, missing: ['NZD'], categories: [{ amount: 19, currency: 'NZD' }] });
    const html = renderKpiBudgetPeriods(result, { language: 'es' });
    expect(html).toContain('Tipo de cambio no disponible : NZD');
    expect(html).toContain('19 NZD');
    expect(html).not.toContain('data-budget-tone');
  });

  it('groups signed allocations by category and subcategory after FX and reconciles rounded details', () => {
    const rows = [
      { txId: 'hotel', amountBase: 10.004 },
      { txId: 'camp', amountBase: 5.004 },
      { txId: 'refund', amountBase: -2 },
      { txId: 'fuel', amountBase: 3.006 },
      { assetBudget: true, amountBase: 1.004 },
    ];
    const transactions = [
      { id: 'hotel', category: 'Logement', subcategory: 'Hôtel' },
      { id: 'camp', category: 'Logement', subcategory: 'Camping' },
      { id: 'refund', category: 'Logement', subcategory: 'Hôtel' },
      { id: 'fuel', category: 'Transport' },
    ];
    const [,week,month] = kpiBudgetPeriods({
      dateISO: '2026-12-08', currency: 'EUR', transactions,
      includesDate: date => date === '2026-12-08' || date === '2026-12-02',
      getDaily: date => date === '2026-12-08'
        ? { daily: 60, used: 17.018, baseCurrency: 'AUD', rows }
        : { daily: 60, used: 8, baseCurrency: 'EUR', rows: [{ txId: 'hotel', amountBase: 8 }] },
      convert: () => 0.5,
    });
    expect(week.categories.map(g => g.label)).toEqual(['Logement', 'Transport', true]);
    expect(week.categories[0].children.map(s => s.label)).toEqual(['Hôtel', 'Camping']);
    expect(month.categories[0].amount - week.categories[0].amount).toBeCloseTo(8);
    for (const span of [week, month]) {
      expect(span.categories.reduce((sum,g) => sum + Math.round(g.amount * 100), 0)).toBe(Math.round(span.used * 100));
      for (const group of span.categories) {
        expect(group.children.reduce((sum,c) => sum + Math.round(c.amount * 100), 0)).toBe(Math.round(group.amount * 100));
      }
    }
    const html = renderKpiBudgetPeriods([week]);
    expect(html).toContain('Sans sous-catégorie');
    expect(html).toContain('Patrimoine');
  });

  it('sorts week and month by signed category totals without comparing different currencies', () => {
    const transactions = [
      { id: 'small', category: 'Transport' },
      { id: 'big', category: 'Logement' },
      { id: 'refund', category: 'Remboursement' },
      { id: 'meal', category: 'Alimentation' },
    ];
    const entries = {
      '2026-12-07': { daily: 500, used: 13, baseCurrency: 'EUR', rows: [
        { txId: 'small', amountBase: 7 }, { txId: 'refund', amountBase: -6 }, { txId: 'big', amountBase: 12 },
      ] },
      '2026-12-08': { daily: 500, used: 200, baseCurrency: 'JPY', rows: [{ txId: 'meal', amountBase: 200 }] },
    };
    const [, week, month] = kpiBudgetPeriods({
      dateISO: '2026-12-08', currency: 'EUR', transactions, includesDate: date => Object.hasOwn(entries, date),
      getDaily: date => entries[date], convert: () => null,
    });
    for (const span of [week, month]) {
      expect(span.categories.map(({ label, amount, currency }) => [label, amount, currency])).toEqual([
        ['Logement', 12, 'EUR'], ['Transport', 7, 'EUR'], ['Remboursement', -6, 'EUR'], ['Alimentation', 200, 'JPY'],
      ]);
    }
  });

  it.each([
    [100, 'healthy'], [60, 'healthy'], [59.99, 'watch'],
    [40, 'watch'], [30.01, 'watch'], [30, 'low'], [29.99, 'low'], [10, 'low'], [9.99, 'critical'], [0, 'critical'], [-12, 'critical'],
  ])('styles %s percent remaining as %s', (remaining, tone) => {
    const period = { id: 'week', label: 'Cette semaine', currency: 'EUR', budget: 100, remaining, used: 100 - remaining, categories: [], missing: [] };
    expect(renderKpiBudgetPeriods([period])).toContain(`data-budget-tone="${tone}"`);
    expect(renderKpiMiniCard({ id: "available", budgetStatus: period })).toContain(`data-budget-tone="${tone}"`);
  });

  it('keeps zero goals neutral unless spending has already caused an overrun', () => {
    const period = { id: 'week', label: 'Cette semaine', currency: 'EUR', budget: 0, remaining: 0, used: 0, categories: [], missing: [] };
    expect(renderKpiBudgetPeriods([period])).not.toContain('data-budget-tone');
    expect(renderKpiMiniCard({ id: 'available', budgetStatus: period })).not.toContain('data-budget-tone');
    expect(renderKpiMiniCard({ id: 'wallet' })).not.toContain('data-budget-tone');
    expect(renderKpiBudgetPeriods([{ ...period, remaining: -5, used: 5 }])).toContain('data-budget-tone="critical"');
  });

  it('rejects an invalid date and keeps steering after every visible period in the same frame', () => {
    expect(kpiBudgetPeriods({ dateISO: '2027-02-29' })).toEqual([]);
    const html = renderKpiTodayPanel({
      periodCardsHtml: '<article data-period="week">Cette semaine</article>',
      pilot: { kind: 'range' },
    });
    expect(html.indexOf('data-period="week"')).toBeLessThan(html.indexOf('data-kpi-steering'));
    expect(html).not.toContain('id="kpiLayoutToggle"');
    expect(renderKpiHeader()).toContain('id="kpiLayoutToggle"');
    expect(renderKpiHeader()).toContain('⚙');
  });

  it('uses the agreed dashboard defaults only before customization or on reset', () => {
    const groups = {
      overview: ['available', 'wallet', 'sport', 'work', 'fx-rate', 'health', 'projection', 'converter'],
      periods: ['today', 'week', 'month'],
      steering: ['steering-decision', 'steering-budget', 'steering-balance', 'steering-break', 'steering-days'],
      cash: ['cash'], charts: ['cashflow'],
    };
    const initial = normalizeKpiLayout(null, groups);
    expect(initial.order.overview).toEqual(['wallet', 'projection', 'available', 'sport', 'work', 'fx-rate', 'health', 'converter']);
    expect(initial.order.periods).toEqual(['today', 'week', 'month']);
    expect(Object.values(initial.order).flat().filter(id => !initial.hidden.includes(id))).toEqual(
      ['wallet', 'projection', 'fx-rate', 'converter', 'today', 'week', 'month', 'cashflow'],
    );
    expect(initial.aboveBudget).toEqual([]);
    const old = normalizeKpiLayout({hidden: [], order: {overview: ['available', 'wallet']}, aboveBudget: ['cash']}, groups);
    expect(old.hidden).toEqual([]);
    expect(old.order.overview.slice(0, 2)).toEqual(['available', 'wallet']);
    expect(old.aboveBudget).toEqual(['cash']);
  });

  it('normalizes old settings without silently hiding new cards or mixing groups', () => {
    expect(normalizeKpiLayout({
      order: { periods: ['month', 'projection', 'month'], overview: ['projection'] },
      hidden: ['today', 'today', 'removed'], aboveBudget: ['wallet', 'today', 'wallet'],
    }, { periods: ['today', 'week', 'month'], overview: ['wallet', 'projection'] })).toEqual({
      order: { periods: ['month', 'today', 'week'], overview: ['projection', 'wallet'] }, hidden: ['today'], aboveBudget: ['wallet'],
    });
  });
});
