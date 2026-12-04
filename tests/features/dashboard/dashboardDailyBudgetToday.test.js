import { describe, expect, it } from 'vitest';
import { millisecondsToNextDashboardDay, resolveDailyBudgetView } from '../../../src/features/dashboard/dashboardDailyBudgetState.js';

describe('daily budget anchor', () => {
  const limits = { periodStart:'2026-12-01', periodEnd:'2026-12-20', segmentStart:'2026-12-05', segmentEnd:'2026-12-12' };
  const pick = (saved, today) => resolveDailyBudgetView(saved, {...limits,today});
  it('starts on today in the selected segment', () => {
    expect(pick(null,'2026-12-08')).toEqual({mode:'segment',startISO:'2026-12-08',anchorDay:'2026-12-08'});
  });
  it('keeps manual paging on the same day and clears it on a new local day', () => {
    const saved={mode:'voyage',startISO:'2026-12-01',anchorDay:'2026-12-08'};
    expect(pick(saved,'2026-12-08')).toEqual(saved);
    expect(pick(saved,'2026-12-09')).toEqual({mode:'voyage',startISO:'2026-12-09',anchorDay:'2026-12-09'});
    expect(pick({mode:'voyage',startISO:'2026-12-01'},'2026-12-09').startISO).toBe('2026-12-09');
  });
  it('clamps a date outside the active period and uses local, not UTC midnight', () => {
    expect(pick(null,'2026-12-04').startISO).toBe('2026-12-05');
    expect(pick(null,'2026-12-18').startISO).toBe('2026-12-12');
    expect(millisecondsToNextDashboardDay(new Date(2026,11,8,23,59,59,500))).toBe(500);
  });
});
