import { expect, it } from 'vitest';
import { tripForecastEntries, pendingProjectionItems } from '../../../src/features/kpi/kpiProjectionRules.js';

const inputs = [
  { tripId:'incoming', tripName:'New Zealand', expectedSettlementDate:'2026-12-25', net:60, currency:'NZD' },
  { trip_id:'outgoing', trip_name:'Amsterdam', expected_settlement_date:'2026-12-31', net:-25, currency:'EUR' },
  { trip_id:'unknown', trip_name:'No date', net:90, currency:'EUR' },
  { trip_id:'outside', expected_settlement_date:'2027-01-01', net:1000, currency:'EUR' },
  { tripId:'frozen', expectedSettlementDate:'2026-12-25', closedAt:'2026-12-20T14:00:00Z', net:100, currency:'EUR' },
  { trip_id:'closed-no-date', closed_at:'2026-12-20T14:00:00Z', net:-200, currency:'EUR' },
  { trip_id:'settled', expected_settlement_date:'2026-12-25', net:0, currency:'EUR' },
  { trip_id:'overdue', expected_settlement_date:'2026-12-20', net:5, currency:'EUR' },
  { trip_id:'bad-date', expected_settlement_date:'2026-12-33', net:3, currency:'EUR' },
];
const scope = { asOfISO:'2026-12-21', startISO:'2026-12-01', endISO:'2026-12-31' };

it('assigns signed balances by forecast date, keeping undated visible and excluding settled and out-of-window rows', () => {
  expect(tripForecastEntries({ rows:inputs, ...scope })).toMatchObject([
    { id:'incoming', date:'2026-12-25', value:60, currency:'NZD' },
    { id:'outgoing', date:'2026-12-31', value:-25, currency:'EUR' },
    { id:'unknown', date:'', value:90, currency:'EUR' },
    { id:'overdue', date:'2026-12-22', dueDate:'2026-12-20', value:5 },
    { id:'bad-date', date:'', value:3 },
  ]);
});

it('shows incoming and outgoing at the rate of each forecast date, and places undated outside the forecast', () => {
  const entries = tripForecastEntries({ rows:inputs, ...scope });
  const items = pendingProjectionItems({
    datedTripEntries:entries, displayDateISO:'2026-12-21',
    toPivotStrict: (amount, currency, at) => currency === 'NZD' ? amount / (at === '2026-12-25' ? 2 : 3) : amount,
  });
  expect(items.find(x => x.label === 'New Zealand')).toMatchObject({dateISO:'2026-12-25', value:30, undated:false});
  expect(items.find(x => x.label === 'Amsterdam')).toMatchObject({dateISO:'2026-12-31', value:-25, undated:false});
  expect(items.find(x => x.label === 'No date')).toMatchObject({dateISO:'', value:90, undated:true});
  expect(items.reduce((sum,row) => sum + (!row.undated ? row.value : 0),0)).toBe(10);
});
