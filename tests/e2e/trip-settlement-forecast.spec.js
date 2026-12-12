import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, projectOrigin, installConnectedFixture } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block', timezoneId: 'UTC', locale: 'fr-FR' });

for (const [width, theme] of [[1440, 'light'], [390, 'dark']]) {
  test(`a dated Partage payment changes both forecasts once, not actual cash (${width}, ${theme})`, async ({ page, baseURL }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width, height: 1000 });
    const period = { ...fixtureTables.periods[0], start_date:'2026-10-24', end_date:'2026-10-27', daily_budget_base:10 };
    const tripGroups = ['A', 'B', 'C', 'Figé avec date', 'Clos sans date'].map(letter => ({
      id: 'dated-trip-' + letter, name: 'Partage ' + letter, user_id: fixtureUser, base_currency:'EUR',
      period_id:period.id, expected_settlement_date:letter === 'Figé avec date' ? '2026-10-26' : null,
      closed_at:letter.length > 1 ? '2026-10-24T02:00:00Z' : null, created_at:'2026-10-24T01:00:00Z',
    }));
    const tables = {
      ...structuredClone(fixtureTables),
      transactions: [], inbox_items:[], trip_expenses:[], trip_expense_shares:[], trip_expense_budget_links:[],
      trip_settlement_events:[], trip_expense_documents:[], trip_settlements:[], trip_invites:[],
      profiles: [{ ...fixtureTables.profiles[0], role: 'test' }],
      settings: [{ ...fixtureTables.settings[0], base_currency:'EUR', theme }],
      periods: [period],
      budget_segments:[{ ...fixtureTables.budget_segments[0], period_id:period.id, start_date:period.start_date, end_date:period.end_date, daily_budget_base:10 }],
      wallets:[{ ...fixtureTables.wallets[0], balance:500 }],
      trip_groups: tripGroups,
      trip_participants: tripGroups.map(g => ({ trip_id:g.id, auth_user_id:fixtureUser, role:'owner' })),
      trip_members: tripGroups.map(g => ({ trip_id:g.id, id:g.id+'-me', name:'Moi', user_id:fixtureUser, auth_user_id:fixtureUser })),
      v_trip_user_net_balances: tripGroups.map((g,i) => ({trip_id:g.id, trip_name:g.name, net:[60,-25,90,300,-500][i], currency:'EUR'})),
    };
    const fixture = await installConnectedFixture(page, baseURL, { tables });
    await page.routeWebSocket(url => url.origin === baseURL.replace(/^http/, 'ws'), ws => ws.connectToServer());
    await page.addInitScript(uid => {
      localStorage.setItem('travelbudget_guided_tour_done_v2_' + uid, '1');
      localStorage.setItem('travelbudget_kpi_projection_scope_v1', 'period');
      localStorage.setItem('travelbudget_kpi_projection_include_unpaid_v1', '1');
    }, fixtureUser);
    const writes = [];
    await page.route(url => url.origin === projectOrigin, async route => {
      const req = route.request(), url = new URL(req.url());
      if (req.method() === 'PATCH' && url.pathname === '/rest/v1/trip_groups') {
        const id = url.searchParams.get('id').replace('eq.', '');
        const row = tripGroups.find(trip => trip.id === id);
        const body = req.postDataJSON();
        writes.push([id, body]);
        Object.assign(row, body);
        if (Object.hasOwn(body, 'closed_at')) return route.fulfill({ status: 204 });
        expect(url.searchParams.get('user_id')).toBe('eq.' + fixtureUser);
        return route.fulfill({ json: { expected_settlement_date: row.expected_settlement_date } });
      }
      if (req.method() === 'POST' && /\/rpc\/(?:bind_trip_member_to_auth|trip_bind_member_to_auth|trip_pending_invites_for_current_user|trip_pilot_notices_v1|trip_joined_notices_v1|list_my_announcements)$/.test(url.pathname)) return route.fulfill({ json:[] });
      if (req.method() === 'POST' && url.pathname.endsWith('/trip_web_pilot_available_v2')) return route.fulfill({json:false});
      return route.fallback();
    });
    await page.goto(baseURL + '/');
    const chart = page.locator('#solde-projection-container');
    const projection = page.locator('#kpi .kpi-mini-card').filter({ hasText:'Total wallets fin de période' });
    const read = () => page.evaluate(() => {
      const [actual,,forecast] = window.__cashflowChart.w.config.series;
      return { actual:actual.data.findLast(p => p.y != null)?.y, forecast:forecast.data.map(p => p.y).filter(Number.isFinite) };
    });
    await expect(chart.locator('#cashflowCurve svg').first()).toBeVisible();
    const before = await read();
    await expect(projection.locator('.kpi-mini-value')).not.toBeEmpty();
    const baseline = Number((await projection.locator('.kpi-mini-value').textContent()).match(/-?\d+/)[0]);
    await projection.locator('.kpi-pending-detail summary').click();
    await expect(projection.locator('.kpi-pending-pop')).toContainText('Sans échéance');
    await expect(projection.locator('.kpi-pending-pop')).toContainText('Partage C');
    await expect(projection.locator('.kpi-pending-pop')).not.toContainText('Figé avec date');
    await expect(projection.locator('.kpi-pending-pop')).not.toContainText('Clos sans date');
    expect(before.forecast).toEqual([500, 490, 480, 470]);

    const navigate = async view => {
      await page.evaluate(view => document.querySelector('#tab-' + view).click(), view);
      await expect(page.locator('#view-' + view)).toBeVisible();
    };
    await navigate('trip');
    const groupInput = page.locator('#trip-active');
    const dateInput = page.locator('#trip-settlement-forecast-date');
    const setDate = async (key, day) => {
      const manage = page.locator('.trip-manage-panel');
      await manage.evaluate(el => { el.open = true; });
      await groupInput.selectOption(key);
      await expect(page.locator('#trip-settlement-forecast-form')).toHaveAttribute('data-trip-id',key);
      await manage.evaluate(el => { el.open = true; });
      await dateInput.fill(day);
      await dateInput.locator('xpath=ancestor::form').getByRole('button', { name:'Enregistrer la date' }).click();
      await expect.poll(() => writes.findLast(row => row[0] === key)?.[1].expected_settlement_date).toBe(day || null);
      await expect(page.getByText('Date de règlement enregistrée.', { exact:true }).first()).toBeVisible();
    };
    await setDate(tripGroups[0].id, '2026-10-25');
    await setDate(tripGroups[1].id, '2026-10-27');
    await navigate('dashboard');
    await expect(projection.locator('.kpi-mini-value')).toHaveText(`${baseline + 35} EUR`);
    await expect.poll(read).toEqual({ actual:before.actual, forecast:before.forecast.map((value,i) => value + [0,60,60,35][i]) });
    await projection.locator('.kpi-pending-detail summary').click();
    await expect(projection.locator('.kpi-pending-pop')).toContainText('25 oct. 2026');
    await expect(projection.locator('.kpi-pending-pop')).toContainText('27 oct. 2026');
    await expect(projection.locator('.kpi-pending-pop')).toContainText('Partage C');
    await projection.locator('#kpiIncludeUnpaidToggle').uncheck();
    await expect(projection.locator('.kpi-mini-value')).toHaveText(`${baseline} EUR`);
    await expect.poll(read).toEqual(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await navigate('trip');
    await setDate(tripGroups[0].id, '');
    await navigate('dashboard');
    await projection.locator('#kpiIncludeUnpaidToggle').check();
    await expect(projection.locator('.kpi-mini-value')).toHaveText(`${baseline - 25} EUR`);
    await expect.poll(read).toEqual({ actual:before.actual, forecast:before.forecast.map((v,i) => v - (i === 3 ? 25 : 0)) });

    // Closing removes the forecast immediately and preserves the configured date for a later reopening.
    await navigate('trip');
    const manage = page.locator('.trip-manage-panel');
    await manage.evaluate(el => { el.open = true; });
    await groupInput.selectOption(tripGroups[1].id);
    await manage.evaluate(el => { el.open = true; });
    page.on('dialog', dialog => dialog.accept());
    await page.locator('#trip-close').click();
    await expect(page.getByText('Trip clos et snapshot figé.', { exact:true }).first()).toBeVisible();
    await expect(dateInput).toHaveCount(0);
    await navigate('dashboard');
    await expect(projection.locator('.kpi-mini-value')).toHaveText(`${baseline} EUR`);
    await expect.poll(read).toEqual(before);
    await navigate('trip');
    await manage.evaluate(el => { el.open = true; });
    await page.locator('#trip-reopen-inline').click();
    await expect(dateInput).toHaveValue('2026-10-27');
    await navigate('dashboard');
    await expect(projection.locator('.kpi-mini-value')).toHaveText(`${baseline - 25} EUR`);
    await expect.poll(read).toEqual({ actual:before.actual, forecast:before.forecast.map((v,i) => v - (i === 3 ? 25 : 0)) });

    // A settled incoming share no longer appears as receivable. Cash starts at the posted balance once.
    tripGroups[0].expected_settlement_date = '2026-10-25';
    tables.v_trip_user_net_balances[0].net = 0;
    tables.wallets[0].balance += 60;
    await page.reload();
    await expect(chart.locator('#cashflowCurve svg').first()).toBeVisible();
    await expect(projection.locator('.kpi-mini-value')).toHaveText(`${baseline + 35} EUR`);
    await expect.poll(read).toEqual({ actual:before.actual + 60, forecast:before.forecast.map((v,i) => v + 60 - (i === 3 ? 25 : 0)) });
    expect(fixture.failures).toEqual([]);
  });
}
