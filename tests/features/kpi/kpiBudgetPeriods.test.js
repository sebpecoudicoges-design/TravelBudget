import { describe, expect, it } from 'vitest';
import { kpiBudgetPeriods } from '../../../src/features/kpi/kpiBudgetPeriods.js';
import { normalizeKpiLayout } from '../../../src/features/kpi/kpiLayoutPreferences.js';
import { renderKpiBudgetPeriods, renderKpiTodayPanel } from '../../../src/features/kpi/kpiView.js';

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

  it('rejects an invalid date and keeps steering after every visible period in the same frame', () => {
    expect(kpiBudgetPeriods({ dateISO: '2027-02-29' })).toEqual([]);
    const html = renderKpiTodayPanel({
      periodCardsHtml: '<article data-period="week">Cette semaine</article>',
      pilot: { kind: 'range' },
    });
    expect(html.indexOf('data-period="week"')).toBeLessThan(html.indexOf('data-kpi-steering'));
    expect(html).toContain('id="kpiLayoutToggle"');
  });

  it('normalizes old settings without silently hiding new cards or mixing groups', () => {
    expect(normalizeKpiLayout({
      order: { periods: ['month', 'projection', 'month'], overview: ['projection'] },
      hidden: ['today', 'today', 'removed'],
    }, { periods: ['today', 'week', 'month'], overview: ['wallet', 'projection'] })).toEqual({
      order: { periods: ['month', 'today', 'week'], overview: ['projection', 'wallet'] }, hidden: ['today'],
    });
  });
});
