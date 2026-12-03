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
    expect(result[2]).toMatchObject({ label: 'Este mes', remaining: null, missing: ['NZD'], days: [{ used: 19, currency: 'NZD' }] });
    const html = renderKpiBudgetPeriods(result, { language: 'es' });
    expect(html).toContain('Tipo de cambio no disponible : NZD');
    expect(html).toContain('19 NZD');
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
