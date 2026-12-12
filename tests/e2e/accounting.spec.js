import { test, expect } from '@playwright/test';
import fs from 'node:fs';

test.setTimeout(60_000);

const html = fs.readFileSync('index.html', 'utf8');
const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');
const nav = html.slice(html.indexOf('<div class="tabs app-tabs" id="tb-app-navigation"'), html.indexOf('<!-- DASHBOARD -->'));
const menu = html.match(/<button[^>]*id="tb-mobile-nav-toggle"[^>]*>[\s\S]*?<\/button>/)?.[0];
if (!nav.includes('id="tab-accounting"') || !menu) throw new Error('Accounting navigation fixture is missing app markup.');
async function setup(page, width = 1440, theme = 'light') {
  await page.setViewportSize({ width, height: 1000 });
  await page.clock.setFixedTime(new Date('2026-01-31T12:00:00'));
  await page.route('**/accounting-test', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${styles}</style></head><body><div id="app-root" data-tb-nav-ready>${menu}<div class="wrap"><header><h1>TravelBudget</h1></header><div id="kpi"></div>${nav}<div id="view-dashboard"></div><div id="view-validation" class="hidden"></div><div id="view-accounting" class="hidden"><div id="accounting-root"></div></div></div></div></body></html>` }));
  await page.goto('/accounting-test');
  await page.addStyleTag({ url: '/src/ui/premium-theme.css' });
  await page.evaluate(async theme => {
    document.body.classList.toggle('theme-dark', theme === 'dark');
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.themeResolved = theme;
    window.activeView = 'dashboard'; window.sbUser = { id: 'user-a' }; window.sbRole = 'admin';
    window.TBModuleAccess = await import('/src/core/moduleAccessRules.js');
    const common = { user_id: 'user-a', travel_id: 'trip-a', currency: 'EUR' };
    const tx = { ...common, type: 'expense', category: 'Repas', date_start: '2026-01-05', pay_now: true, wallet_id: 'w', created_at: '2026-01-05T00:00:00Z' };
    window.fixture = {
      trip_groups: [{ id: 'g1', closed_at: null }, { id: 'g2', closed_at: null }],
      transactions: [{ ...tx, id: 'purchase', label: 'Ordinateur', amount: 1200 }, { ...tx, id: 'food', label: '<Repas>', amount: 500 }, { ...tx, id: 'salary', type: 'income', category: 'Salaire', label: 'Salaire', amount: 2000 }, { ...tx, id: 'gross', label: 'Repas Trip brut', amount: 99.7, trip_expense_id: 'te', out_of_budget: true }, { ...tx, id: 'share', label: '[Trip] Repas', amount: 49.85, pay_now: false, is_internal: true, affects_budget: true }],
      wallets: [{ ...common, id: 'w', name: 'Compte principal', balance: 2000 }],
      assets: [{ ...common, id: 'a', name: 'Ordinateur', purchase_value: 1200, residual_value: 0, depreciation_months: 12, purchase_date: '2026-01-01', status: 'active' }],
      asset_owners: [],
      asset_transaction_links: [{ user_id: 'user-a', id: 'l', asset_id: 'a', transaction_id: 'purchase', relation_type: 'purchase' }],
    };
    window.state = { activeTravelId: 'trip-a', user: { baseCurrency: 'EUR' }, travels: [{ id: 'trip-a', name: 'Voyage personnel' }], transactions: window.fixture.transactions };
    window.sb = { from(table) {
      let rows = window.fixture[table] || [];
      const query = {
        select() { return query; }, eq(key, value) { rows = rows.filter(r => r[key] === value); return query; },
        in(key, values) { rows = rows.filter(r => values.includes(r[key])); return query; }, order() { return query; },
        async range(from, to) { if (window.failData) return { error: new Error('offline') }; if (window.delayData) await new Promise(resolve => { (window.pendingData ||= []).push({ table, resolve }); }); return { data: rows.slice(from, to + 1) }; },
      }; return query;
    } };
    window.openTxEditModal = id => { window.openedTx = id; };
    window.tbOpenAccounting = async () => {
      const runtime = await import('/src/features/accounting/accountingController.js');
      runtime.installAccountingRuntime(window);
      if (window.activeView === 'accounting') await window.renderAccounting();
    };
    (await import('/src/app/pwa.js')).registerPwa();
  }, theme);
  await page.addScriptTag({ url: '/legacy/js/10_navigation.js' });
  if (await page.locator('#tb-mobile-nav-toggle').isVisible()) await page.locator('#tb-mobile-nav-toggle').click();
  await page.locator('#tab-accounting').click();
  await expect(page.locator('.tb-accounting-kpi').first()).toContainText('1 350,15'.replace(' ', '\u202f'));
}

async function openComplements(page) {
 if (!(await page.locator('#ac-complements').isVisible())) await page.locator('[data-ac-dialog="ac-complements"]').click();
}

for (const width of [1440, 390]) for (const theme of ['light', 'dark']) {
  test(`repairs stored automatic bank classifications and preserves manual choices ${width} ${theme}`, async ({ page }) => {
    await setup(page, width, theme);
    await page.evaluate(() => {
      const storageKey = 'tb-accounting-v1:user-a:trip-a';
      const settings = JSON.parse(localStorage.getItem(storageKey));
      settings.classificationVersion = 3;
      settings.mapping['["expense","Repas",""]'] = '512100';
      settings.inferredMapping['["expense","Repas",""]'] = '512100';
      settings.mapping['["income","Salaire",""]'] = '758110';
      delete settings.inferredMapping['["income","Salaire",""]'];
      localStorage.setItem(storageKey, JSON.stringify(settings));
    });
    await page.locator('[data-ac-refresh]').click();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('tb-accounting-v1:user-a:trip-a')).classificationVersion)).toBe(4);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tb-accounting-v1:user-a:trip-a')));
    expect(saved.mapping['["expense","Repas",""]']).toBe('625710');
    expect(saved.mapping['["income","Salaire",""]']).toBe('758110');
    expect(saved.inferredMapping['["income","Salaire",""]']).toBeUndefined();
    await expect(page.locator('.tb-accounting-kpi').first()).toContainText('1\u202f350,15');
    await page.locator('[data-ac-refresh]').click();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tb-accounting-v1:user-a:trip-a')))).toEqual(saved);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
async function saveAccountingSettings(page) {
 if (await page.locator('#ac-complements').isVisible()) await page.locator('#ac-complements [data-ac-dialog-close]').click();
 await page.getByRole('button',{name:'Enregistrer et recalculer',exact:true}).click();
}

async function openAccountDetails(page) {
  for (const detail of await page.locator('.tb-accounting-content details').all()) {
    if (await detail.getAttribute('open') === null) await detail.locator(':scope > summary').click();
  }
}

for (const width of [1440, 900, 600, 390]) for (const theme of ['light', 'dark']) {
  test(`accounting drilldown, balance and settings ${width} ${theme}`, async ({ page }) => {
    await setup(page, width, theme);
    expect((await page.locator('#accounting-root').boundingBox()).width).toBeGreaterThan(width * 0.6);
    await page.screenshot({ path: `test-results/accounting-summary-${width}-${theme}.png`, fullPage: true });
    await page.locator('.tb-accounting-tabs [data-ac-tab="result"]').click();
    await page.getByText('681120 · Dotations aux amortissements', { exact: true }).click();
    await page.locator('.tb-accounting-account[open] .tb-accounting-account > summary').click();
    await page.locator('[data-ac-source="depreciation:a:2026-01-31"]').click();
    await expect(page.locator('#tb-accounting-detail')).toContainText('100,00 EUR');
    await expect(page.locator('#tb-accounting-detail')).toContainText('Sans mouvement de trésorerie');
    await page.locator('[data-ac-back]').click();
    await expect(page.locator('.tb-accounting-tabs [data-ac-tab="result"]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('.tb-accounting-tabs [data-ac-tab="balance"]').click();
    await expect(page.locator('.tb-accounting-content')).toContainText('Écart actif − passif');
    await expect(page.locator('[data-ac-balance-status]')).toHaveAttribute('data-ac-balance-status','calculated');
    await page.getByRole('button', { name: 'Renseigner les soldes' }).click();
    await openComplements(page);
  await page.getByLabel('Autres dettes', { exact: true }).fill('300');
    await page.getByLabel('Créances complémentaires', { exact: true }).fill('50');
    await openComplements(page);
  await page.locator('[name="equityMode"]').selectOption('declared');
  await page.getByLabel('Capital de référence (facultatif)', { exact: true }).fill('3050.30');
    await page.getByLabel('Justificatif ou note (facultatif)', { exact: true }).fill('Inventaire et relevés vérifiés');
    await page.locator('#ac-complements [data-ac-dialog-close]').click();
    await page.locator('[data-ac-mapping]').filter({ has: page.locator('option[value="613220"]') }).first().selectOption('613220');
    await saveAccountingSettings(page);
    await expect(page.locator('.tb-accounting-status')).toContainText('enregistré');
    await page.locator('.tb-accounting-tabs [data-ac-tab="balance"]').click();
    await expect(page.locator('.tb-accounting-content')).toContainText('3\u202f050,30 EUR');
    await page.getByText('218310 · Ordinateurs', { exact: true }).click();
    await expect(page.locator('.tb-accounting-content')).toContainText('brut 1\u202f200,00 EUR');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (theme === 'dark') expect(await page.locator('.tb-accounting-panel').first().evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe('rgb(255, 255, 255)');
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `test-results/accounting-${width}-${theme}.png`, fullPage: true });
    await page.locator('.tb-accounting-tabs [data-ac-tab="result"]').click();
    await openAccountDetails(page);
    await page.locator('[data-ac-source="tx:food"]').click();
    await expect(page.locator('#tb-accounting-detail')).toContainText('<Repas>');
    await page.getByRole('button', { name: 'Ouvrir la transaction', exact: true }).click();
    expect(await page.evaluate(() => window.openedTx)).toBe('food');
    await page.locator('.tb-accounting-tabs [data-ac-tab="settings"]').click();
    await expect(page.getByLabel('Autres dettes', { exact: true })).toHaveValue('300');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `test-results/accounting-settings-${width}-${theme}.png`, fullPage: true });
    await page.locator('.tb-accounting-tabs [data-ac-tab="chart"]').click();
    await expect(page.locator('.tb-accounting-content')).toContainText('118 comptes');
    await page.locator('.tb-accounting-content details').first().locator(':scope > summary').click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/accounting-chart-${width}-${theme}.png`, fullPage: true });
  });
}

test('scope isolation, persistence, invalid periods and refresh failure', async ({ page }) => {
  await setup(page);
  await page.locator('.tb-accounting-tabs [data-ac-tab="settings"]').click();
  await openComplements(page);
  await page.getByLabel('Autres dettes', { exact: true }).fill('42');
  await saveAccountingSettings(page);
  await page.locator('[data-ac-refresh]').click();
  await expect(page.getByLabel('Autres dettes', { exact: true })).toHaveValue('42');
  await page.locator('[name="start"]').fill('2026-02-01');
  await page.getByRole('button', { name: 'Appliquer', exact: true }).click();
  await expect(page.locator('.tb-accounting-status')).toContainText('antérieure');
  await page.evaluate(() => { window.failData = true; });
  await page.locator('[data-ac-refresh]').click();
  await expect(page.locator('.tb-accounting-status')).toContainText('indisponible');
  await page.evaluate(() => { window.failData = false; window.sbUser = { id: 'user-b' }; window.dispatchEvent(new Event('tb:auth_scope_changed')); });
  await expect(page.locator('#accounting-root')).toBeEmpty();
  await page.locator('#tab-accounting').click();
  await expect(page.locator('.tb-accounting-head')).toBeVisible();
  await page.locator('.tb-accounting-tabs [data-ac-tab="settings"]').click();
  await expect(page.getByLabel('Autres dettes', { exact: true })).toHaveValue('');
  await page.evaluate(() => { window.sbRole = 'user'; window.syncTabsForRole(); window.showView('accounting'); });
  await expect(page.locator('#tab-accounting')).toBeVisible();
  await expect(page.locator('.tb-accounting-head')).toBeVisible();
  expect(await page.evaluate(() => window.activeView)).toBe('accounting');
});

test('ignores in-flight data after account change and preserves explicitly dated offline snapshot', async ({ page }) => {
  await setup(page);
  await page.evaluate(() => { window.tbIsOfflineMode = () => true; });
  await page.locator('[data-ac-refresh]').click();
  await expect(page.locator('.tb-accounting-status')).toContainText('Hors ligne');
  await page.evaluate(() => {
    window.tbIsOfflineMode = () => false;
    window.delayData = true;
    window.inFlight = window.renderAccounting();
  });
  await expect.poll(() => page.evaluate(() => (window.pendingData || []).map(entry => entry.table).sort())).toEqual([
    'asset_transaction_links', 'assets', 'financial_portfolios', 'transactions', 'v_trip_user_net_balances', 'wallets',
  ]);
  await page.evaluate(async () => {
    window.sbUser = { id: 'user-b' };
    window.dispatchEvent(new Event('tb:auth_scope_changed'));
    window.delayData = false;
    window.pendingData.forEach(({ resolve }) => resolve());
    await window.inFlight;
  });
  await expect(page.locator('#accounting-root')).toBeEmpty();
});

for (const width of [1440, 390]) for (const theme of ['light', 'dark']) {
  test(`daily FX consolidation and subcategory inference ${width} ${theme}`, async ({ page }) => {
    await setup(page, width, theme);
    await page.route('https://api.frankfurter.dev/v2/rates?**', async route => {
      const url = new URL(route.request().url());
      expect([...url.searchParams.keys()].sort()).toEqual(['base', 'from', 'quotes', 'to']);
      await route.fulfill({ json: [
        { base: 'AUD', quote: 'EUR', date: '2026-01-05', rate: 0.5 },
        { base: 'AUD', quote: 'EUR', date: '2026-01-30', rate: 0.6 },
      ] });
    });
    await page.evaluate(() => {
      window.fixture.transactions.push({ ...window.fixture.transactions[1], id: 'insurance', currency: 'AUD', amount: 100, category: 'Santé', subcategory: 'Assurance santé', label: 'Assurance voyage', wallet_id: 'aud' });
      window.fixture.wallets.push({ ...window.fixture.wallets[0], id: 'aud', name: 'Compte AUD', currency: 'AUD', balance: 1000 });
    });
    await page.locator('[data-ac-refresh]').click();
    await expect(page.locator('.tb-accounting-kpi').first()).toContainText('1\u202f300,15 EUR');
    await expect(page.locator('.tb-accounting-kpi').nth(1)).toContainText('2\u202f740,30 EUR');
    await page.locator('.tb-accounting-tabs [data-ac-tab="result"]').click();
    await page.getByText('616130 · Assurance santé', { exact: true }).click();
    await page.locator('.tb-accounting-account[open] .tb-accounting-account > summary').click();
    await page.locator('[data-ac-source="tx:insurance"]').click();
    await expect(page.locator('#tb-accounting-detail')).toContainText('50,00 EUR');
    await expect(page.locator('#tb-accounting-detail')).toContainText('100,00 AUD');
    await expect(page.locator('#tb-accounting-detail')).toContainText('taux du 2026-01-05');
    await expect(page.locator('#tb-accounting-detail')).toContainText('sous-catégorie');
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `test-results/accounting-fx-${width}-${theme}.png`, fullPage: true });
    await page.locator('.tb-accounting-tabs [data-ac-tab="settings"]').click();
    const mapping = page.locator('select[data-ac-mapping*="Assurance santé"]');
    await expect(mapping).toHaveValue('auto');
    await expect(mapping.locator('option:checked')).toContainText('616130');
    await mapping.selectOption('622610');
    await saveAccountingSettings(page);
    await expect(mapping).toHaveValue('622610');
    await page.locator('[data-ac-refresh]').click();
    await expect(mapping).toHaveValue('622610');
    await mapping.selectOption('auto');
    await saveAccountingSettings(page);
    await expect(mapping).toHaveValue('auto');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.locator('[name="mode"]').selectOption('native');
    await page.getByRole('button', { name: 'Appliquer', exact: true }).click();
    await page.locator('.tb-accounting-tabs [data-ac-tab="summary"]').click();
    await expect(page.locator('.tb-accounting-kpi').first()).toContainText('1\u202f350,15 EUR');
  });
}

test('missing FX never displays an incomplete sum as a complete result', async ({ page }) => {
  await setup(page);
  await page.route('https://api.frankfurter.dev/v2/rates?**', route => route.fulfill({ status: 422, json: { message: 'Missing currency' } }));
  await page.evaluate(() => window.fixture.transactions.push({ ...window.fixture.transactions[1], id: 'missing', currency: 'XXX', amount: 100 }));
  await page.locator('[data-ac-refresh]').click();
  await expect(page.locator('.tb-accounting-kpi').first()).toContainText('Non disponible');
  await page.locator('.tb-accounting-tabs [data-ac-tab="result"]').click();
    await openAccountDetails(page);
  await page.locator('[data-ac-source="tx:missing"]').click();
  await expect(page.locator('#tb-accounting-detail')).toContainText('100,00 XXX');
  await expect(page.locator('#tb-accounting-detail')).toContainText('Taux FX indisponible');
});

test('one-time enrichment preserves user classification and shows signed subtotals and performance', async ({ page }) => {
  await setup(page);
  await page.evaluate(() => {
    const key = 'tb-accounting-v1:user-a:trip-a';
    localStorage.setItem(key, JSON.stringify({ mapping: { '["expense","Repas"]': '602' } }));
    window.fixture.transactions.push({ ...window.fixture.transactions[1], id: 'refund', amount: -500 });
  });
  await page.locator('[data-ac-refresh]').click();
  await page.locator('.tb-accounting-extra > summary').click();
  await expect(page.getByRole('region', { name: 'Indicateurs de performance' })).toBeVisible();
  await expect(page.locator('.tb-accounting-kpi').nth(2)).not.toContainText('Non disponible');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tb-accounting-v1:user-a:trip-a')));
  expect(saved.classificationVersion).toBe(4);
  expect(saved.mapping['["expense","Repas"]']).toBe('602');
  expect(saved.mapping['["income","Salaire",""]']).toBe('758110');
  await page.locator('.tb-accounting-tabs [data-ac-tab="result"]').click();
  await page.getByText('625710 · Restaurants et repas', { exact: true }).click();
  await expect(page.locator('.tb-accounting-account[open] > strong')).toHaveCount(0);
  await expect(page.locator('.tb-accounting-account[open] > summary')).toContainText('49,85 EUR');
  await page.locator('[data-ac-refresh]').click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tb-accounting-v1:user-a:trip-a')))).toEqual(saved);
});

test('budget dates, real balance reconciliation and personal Trip amounts', async ({ page }) => {
  await setup(page, 390, 'dark');
  await expect(page.locator('[data-ac-tab="entries"]')).toHaveCount(0);
  await page.evaluate(() => {
    window.fixture.transactions.push({ ...window.fixture.transactions[1], id:'budget-rent', category:'Logement', subcategory:'Loyer', label:'Loyer janvier', amount:310, date_start:'2025-12-15', budget_date_start:'2026-01-01', budget_date_end:'2026-01-31' });
  });
  await page.locator('[data-ac-refresh]').click();
  await expect(page.locator('.tb-accounting-kpi').first()).toContainText('1\u202f040,15 EUR');
  await page.locator('.tb-accounting-tabs [data-ac-tab="result"]').click();
  await openAccountDetails(page);
  await expect(page.locator('[data-ac-source="tx:share"]')).toHaveCount(1);
  await page.locator('[data-ac-source="tx:budget-rent"]').click();
  await expect(page.locator('#tb-accounting-detail')).toContainText('2026-01-01 → 2026-01-31');
  await expect(page.locator('#tb-accounting-detail')).toContainText('2025-12-15');
  await page.locator('.tb-accounting-tabs [data-ac-tab="settings"]').click();
  await openComplements(page);
  await page.getByLabel('Autres dettes',{exact:true}).fill('0');
  await page.getByLabel('Créances complémentaires',{exact:true}).fill('0');
  await openComplements(page);
  await page.locator('[name="equityMode"]').selectOption('declared');
  await page.getByLabel('Capital de référence (facultatif)',{exact:true}).fill('2990.30');
  await page.getByLabel('Justificatif ou note (facultatif)',{exact:true}).fill('Inventaire confirmé');
  await saveAccountingSettings(page);
  await page.locator('.tb-accounting-tabs [data-ac-tab="balance"]').click();
  await expect(page.locator('[data-ac-balance-status]')).toHaveAttribute('data-ac-balance-status','balanced');
  await expect(page.locator('[data-ac-balance-status]')).toContainText('0,00 EUR');
  await page.locator('.tb-accounting-tabs [data-ac-tab="settings"]').click();
  await openComplements(page);
  await page.locator('[name="equityMode"]').selectOption('declared');
  await page.getByLabel('Capital de référence (facultatif)',{exact:true}).fill('2900');
  await saveAccountingSettings(page);
  await page.locator('.tb-accounting-tabs [data-ac-tab="balance"]').click();
  await expect(page.locator('[data-ac-balance-status]')).toHaveAttribute('data-ac-balance-status','unbalanced');
  await expect(page.locator('[data-ac-balance-status]')).toContainText('90,30 EUR');
  await page.locator('.tb-accounting-tabs [data-ac-tab="chart"]').click();
  await expect(page.locator('.tb-accounting-content')).toContainText('118 comptes');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const width of [1440,390]) for (const theme of ['light','dark']) test(`dated debts, funding, repayments and adjustments ${width} ${theme}`, async ({page}) => {
  await setup(page,width,theme);
  await page.locator('.tb-accounting-tabs [data-ac-tab="balance"]').click();
  await page.getByRole('button',{name:'Ajouter une dette',exact:true}).click();
  const create=page.locator('#tb-accounting-debts');
  await create.getByLabel('Nom de la dette / créancier').fill('Prêt <famille>');
  await create.getByLabel('Capital dû à la date de départ').fill('2000');
  await create.getByLabel('Date de départ du suivi').fill('2026-01-05');
  await create.getByLabel('Bien lié').selectOption('a');
  await create.locator('[name="originTransactionId"]').selectOption('salary');
  await create.getByRole('button',{name:'Ajouter la dette'}).click();
  const debt=page.locator('[data-ac-debt-id]');
  await expect(debt).toContainText('2\u202f000,00 EUR');
  await expect(debt).toContainText('Prêt <famille>');
  await expect(debt).toContainText('Ordinateur');
  await debt.getByRole('button',{name:'Rembourser',exact:true}).click();
  await debt.locator('[data-ac-repayment] select').selectOption('food');
  await debt.getByLabel('Capital remboursé (EUR)').fill('400');
  await debt.getByRole('button',{name:'Rattacher le remboursement'}).click();
  await expect(debt).toContainText('1\u202f600,00 EUR');
  await debt.getByRole('button',{name:'Ajuster',exact:true}).click();
  await debt.getByLabel('Date de l’ajustement').fill('2026-01-06');
  await debt.getByLabel('Variation signée').fill('-100');
  await debt.getByLabel('Motif de l’ajustement').fill('Remise familiale');
  await debt.getByRole('button',{name:'Enregistrer l’ajustement'}).click();
  await expect(debt).toContainText('1\u202f500,00 EUR');
  await debt.getByRole('button',{name:'Ajuster',exact:true}).click();
  await debt.getByLabel('Date de l’ajustement').fill('2026-01-07');
  await debt.getByLabel('Variation signée').fill('50');
  await debt.getByLabel('Motif de l’ajustement').fill('Correction du relevé');
  await debt.getByRole('button',{name:'Enregistrer l’ajustement'}).click();
  await expect(debt).toContainText('1\u202f550,00 EUR');
  await debt.getByText('Historique daté (3)',{exact:true}).click();
  await expect(debt).toContainText('2026-01-06 · Ajustement manuel : Remise familiale');
  await expect(debt).toContainText('2026-01-07 · Ajustement manuel : Correction du relevé');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.evaluate(()=>scrollTo(0,0));
  await page.screenshot({path:`test-results/accounting-debts-${width}-${theme}.png`,fullPage:true});
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('tb-accounting-v1:user-a:trip-a')));
  expect(saved.debts[0].adjustments).toHaveLength(2);
  expect(saved.debts[0].repayments).toEqual([{transactionId:'food',principal:400}]);
  await page.getByRole('button',{name:'Actualiser',exact:true}).click();
  await expect(debt).toContainText('1\u202f550,00 EUR');
  await page.locator('.tb-accounting-tabs [data-ac-tab="result"]').click();
  await expect(page.locator('.tb-accounting-content')).toContainText('-249,85 EUR');
  await page.locator('.tb-accounting-tabs [data-ac-tab="balance"]').click();
  await debt.getByRole('button',{name:'Ajuster',exact:true}).click();
  await debt.getByLabel('Variation signée').fill('-9999');
  await debt.getByLabel('Motif de l’ajustement').fill('Erreur');
  await debt.getByRole('button',{name:'Enregistrer l’ajustement'}).click();
  await expect(page.locator('dialog[open] [data-ac-dialog-status]')).toContainText('Opération refusée');
  await page.getByRole('button',{name:'Fermer',exact:true}).click();
  await debt.getByText('Historique daté (3)',{exact:true}).click();
  await debt.getByRole('button',{name:'Détacher ce remboursement'}).click();
  await expect(debt).toContainText('1\u202f950,00 EUR');
  await debt.getByText('Corriger cette dette',{exact:true}).click();
  await debt.getByRole('button',{name:'Retirer cette dette du suivi'}).click();
  await expect(debt).toHaveCount(0);
  await expect(page.getByText('Dettes retirées du suivi (1)',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('tb-accounting-v1:user-a:trip-a')).archivedDebts[0].adjustments.length)).toBe(2);
});

test('debt storage failure preserves previous state and account change hides its history',async({page})=>{
 await setup(page);
 await page.locator('.tb-accounting-tabs [data-ac-tab="balance"]').click();
 await page.getByRole('button',{name:'Ajouter une dette',exact:true}).click();
 const form=page.locator('#tb-accounting-debts');
 await form.getByLabel('Nom de la dette / créancier').fill('Dette privée');
 await form.getByLabel('Capital dû à la date de départ').fill('100');
 await page.evaluate(()=>{window.originalStorageSet=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw new Error('quota');};});
 await form.getByRole('button',{name:'Ajouter la dette'}).click();
 await expect(page.locator('.tb-accounting-status')).toContainText('Enregistrement local impossible');
 await expect(page.locator('[data-ac-debt-id]')).toHaveCount(0);
 await page.evaluate(()=>{Storage.prototype.setItem=window.originalStorageSet;});
 await form.getByRole('button',{name:'Ajouter la dette'}).click();
 await expect(page.locator('[data-ac-debt-id]')).toHaveCount(1);
 await page.evaluate(()=>{window.sbUser={id:'user-b'};window.dispatchEvent(new Event('tb:auth_scope_changed'));});
 await expect(page.locator('#accounting-root')).toBeEmpty();
});

for(const width of [1440,390]) for(const theme of ['light','dark']) test(`operation search and clear balance confirmations ${width} ${theme}`,async({page})=>{
 await setup(page,width,theme);
 await page.evaluate(async()=>{localStorage.setItem('tb-accounting-v1:user-a:trip-a',JSON.stringify({balances:{EUR:{debt:10,receivable:20,equity:30,asOf:'2026-01-30',evidence:'Relevé'}}}));await window.renderAccounting();});
 await page.locator('.tb-accounting-tabs [data-ac-tab="balance"]').click();
 await expect(page.locator('.tb-accounting-balance-checks')).toHaveCount(0);
 await expect(page.locator('[data-ac-balance-status]')).toContainText('Capital personnel net');
 await page.getByRole('button',{name:'Ajouter une dette',exact:true}).click();
 const search=page.getByRole('searchbox',{name:'Rechercher : Opération d’origine (facultative)',exact:true});
 const select=page.locator('[name="originTransactionId"]');
 await search.fill('2 000 salaire 05/01/2026');
 await expect(select.locator('option')).toHaveCount(2);
 await select.selectOption('salary');
 await search.fill('aucun résultat possible');
 await expect(select).toHaveValue('salary');
 await expect(page.locator('#ac-debt-create [data-ac-search-count]')).toContainText('0 résultat(s) · sélection actuelle conservée');
 await select.selectOption('');
 await search.fill('repas 500');
 await expect(select.locator('option')).toHaveCount(2);
 await search.fill('');
 await expect(select.locator('option')).toHaveCount(6);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.evaluate(()=>scrollTo(0,0));
 await page.screenshot({path:`test-results/accounting-search-${width}-${theme}.png`,fullPage:true});
});

test('Trip sources feed net worth once, bank codes classify internals, modal escapes retain focus',async({page})=>{
 await setup(page);
 await page.evaluate(()=>{window.fixture.transactions.push({...window.fixture.transactions[1],id:'transfer',category:'Mouvement interne',amount:0,is_internal:true,internal_transfer_id:'transfer'});window.fixture.v_trip_user_net_balances=[{trip_id:'g1',trip_name:'Paris',currency:'EUR',net:120},{trip_id:'g2',trip_name:'Berlin',currency:'EUR',net:-50}];});
 await page.locator('[data-ac-refresh]').click();
 await page.locator('.tb-accounting-tabs [data-ac-tab="balance"]').click();
 await expect(page.locator('[data-ac-balance-status]')).toContainText('3\u202f420,30 EUR');
 await expect(page.locator('.tb-accounting-content')).toContainText('3\u202f370,30 EUR');
 await expect(page.locator('[data-ac-source="trip:g1"]')).toHaveCount(1);
 await expect(page.locator('[data-ac-source="trip:g2"]')).toHaveCount(1);
 await page.evaluate(() => { window.fixture.trip_groups[0].closed_at = '2026-01-05T12:00:00Z'; });
 await page.locator('[data-ac-refresh]').click();
 await expect(page.locator('[data-ac-balance-status]')).toContainText('3\u202f300,30 EUR');
 await expect(page.locator('[data-ac-source="trip:g1"]')).toHaveCount(0);
 await expect(page.locator('[data-ac-source="trip:g2"]')).toHaveCount(1);
 await page.evaluate(() => { window.fixture.trip_groups[0].closed_at = null; });
 await page.locator('[data-ac-refresh]').click();
 await expect(page.locator('[data-ac-source="trip:g1"]')).toHaveCount(1);
 await page.getByRole('button',{name:'Ajouter une dette',exact:true}).click();
 await expect(page.locator('#ac-debt-create')).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(page.locator('#ac-debt-create')).not.toBeVisible();
 await expect(page.getByRole('button',{name:'Ajouter une dette',exact:true})).toBeFocused();
 await page.locator('.tb-accounting-tabs [data-ac-tab="settings"]').click();
 const mapping=page.locator('.tb-accounting-mapping').filter({hasText:'interne · hors résultat'}).locator('select');
 await expect(mapping).toHaveCount(1);await expect(mapping).toHaveValue('auto');
 await expect(mapping.locator('option[value="218310"]')).toHaveCount(1);
 await expect(mapping.locator('option[value="512001"]')).toHaveCount(1);
 await page.locator('.tb-accounting-tabs [data-ac-tab="chart"]').click();
 await expect(page.locator('.tb-accounting-content')).toContainText('512001 · Compte principal');
});

for (const width of [1440,390]) for (const theme of ['light','dark']) test(`balance attachments and detailed accounts ${width} ${theme}`,async({page})=>{
 await setup(page,width,theme);
 await page.evaluate(()=>{
  const base={...window.fixture.transactions[1],category:'Avance',subcategory:'Logement'};
  window.fixture.transactions.push({...base,id:'deposit',label:'Avance logement',amount:800},{...base,id:'return',type:'income',label:'Retour avance',amount:300,date_start:'2026-01-20'});
 });
 await page.locator('[data-ac-refresh]').click();
 await page.locator('.tb-accounting-tabs [data-ac-tab="balance"]').click();
 await expect(page.getByText('Amortissements cumulés · déduction de l’actif',{exact:true})).toBeVisible();
 await page.locator('[data-ac-dialog="ac-position-link"]').click();
 await page.locator('[name="positionName"]').fill('Avance logement');
 await page.locator('#tb-accounting-position [name="transactionId"]').selectOption('deposit');
 await page.getByRole('button',{name:'Rattacher et recalculer'}).click();
 await expect(page.locator('#ac-position-link')).not.toBeVisible();
 await page.locator('[data-ac-dialog="ac-position-link"]').click();
 await page.locator('[name="positionId"]').selectOption({label:'Avance logement · EUR'});
 await page.locator('#tb-accounting-position [name="transactionId"]').selectOption('return');
 await page.getByRole('button',{name:'Rattacher et recalculer'}).click();
 await expect(page.locator('summary').filter({hasText:'Avance logement · 500,00 EUR'})).toBeVisible();
 await page.locator('[data-ac-refresh]').click();
 await expect(page.locator('summary').filter({hasText:'Avance logement · 500,00 EUR'})).toBeVisible();
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('tb-accounting-v1:user-a:trip-a')));
 expect(saved.positions[0].transactionIds).toEqual(['deposit','return']);
 await page.locator('[data-ac-dialog="ac-position-link"]').click();
 await page.locator('[name="positionId"]').selectOption(saved.positions[0].id);
 await page.locator('#tb-accounting-position [name="transactionId"]').selectOption('return');
 await page.getByRole('button',{name:'Rattacher et recalculer'}).click();
 await expect(page.locator('#ac-position-link [role="alert"]')).toContainText('déjà utilisée');
 await page.locator('#ac-position-link [data-ac-dialog-close]').click();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:`test-results/balance-attachments-${width}-${theme}.png`,fullPage:true});
});

test('asset attachment preserves one asset, survives refresh and local storage failure',async({page})=>{
 await setup(page);
 await page.evaluate(()=>{window.fixture.asset_transaction_links=[];});
 await page.locator('[data-ac-refresh]').click();
 await page.locator('.tb-accounting-tabs [data-ac-tab="balance"]').click();
 await page.locator('[data-ac-dialog="ac-position-link"]').click();
 await page.locator('[name="positionId"]').selectOption('asset:a');
 await page.locator('#tb-accounting-position [name="transactionId"]').selectOption('purchase');
 await page.evaluate(()=>{window.originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw new Error('full');};});
 await page.getByRole('button',{name:'Rattacher et recalculer'}).click();
 await expect(page.locator('#ac-position-link [role="alert"]')).toContainText('Enregistrement local impossible');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('tb-accounting-v1:user-a:trip-a')).assetLinks)).toBeUndefined();
 await page.evaluate(()=>{Storage.prototype.setItem=window.originalSetItem;});
 await page.getByRole('button',{name:'Rattacher et recalculer'}).click();
 await expect(page.locator('[data-ac-unlink-asset="purchase"]')).toBeVisible();
 await page.locator('[data-ac-refresh]').click();
 await expect(page.locator('[data-ac-unlink-asset="purchase"]')).toBeVisible();
 await page.locator('.tb-accounting-tabs [data-ac-tab="summary"]').click();
 await expect(page.locator('.tb-accounting-kpi').first()).toContainText('1 350,15'.replace(' ','\u202f'));
 await page.locator('.tb-accounting-tabs [data-ac-tab="balance"]').click();
 await page.locator('[data-ac-unlink-asset="purchase"]').click();
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('tb-accounting-v1:user-a:trip-a')).assetLinks)).toEqual([]);
});

test('accounting rejects saving over edits from another tab and reloads their value', async ({ page, context }) => {
  await setup(page);
  const second = await context.newPage();
  await setup(second);
  for (const tab of [page, second]) {
    await tab.locator('.tb-accounting-tabs [data-ac-tab="settings"]').click();
    await openComplements(tab);
  }
  const debt = tab => tab.locator('[data-ac-balance="EUR"] [data-ac-debt]');
  await debt(page).fill('55');
  await page.getByRole('button', { name: 'Enregistrer les compléments' }).click();
  await expect(page.getByRole('status')).toContainText('Paramétrage enregistré');
  await debt(second).fill('88');
  await second.getByRole('button', { name: 'Enregistrer les compléments' }).click();
  await expect(second.locator('#ac-complements [role="alert"]')).toContainText('autre onglet');
  await expect(debt(second)).toHaveValue('88');
  await second.locator('#ac-complements [data-ac-dialog-close]').click();
  await second.locator('[data-ac-refresh]').click();
  await openComplements(second);
  await expect(debt(second)).toHaveValue('55');
});

test('accounting leaves unreadable local settings intact instead of showing incomplete totals', async ({ page }) => {
  await setup(page);
  const key = 'tb-accounting-v1:user-a:trip-a';
  await page.evaluate(key => localStorage.setItem(key, '{interrompu'), key);
  await page.locator('[data-ac-refresh]').click();
  await expect(page.getByRole('alert')).toContainText('Paramétrage local illisible');
  await expect(page.locator('.tb-accounting-kpi')).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe('{interrompu');
});

test('Bilan includes a dated investment separately from cash and result', async ({ page }) => {
 await setup(page, 390, 'light');
 await page.evaluate(() => {
  window.fixture.financial_portfolios = [{user_id:'user-a',entries:[{id:'demo-rest',label:'Rest fictif',currency:'EUR',type:'retirement',
   opening:{date:'2026-01-01',cents:200000},movements:[{id:'m',date:'2026-01-09',kind:'employer',cents:45000}]}]}];
 });
 await page.locator('[data-ac-refresh]').click();
 await page.locator('.tb-accounting-tabs [data-ac-tab="balance"]').click();
 await page.getByText('271000 · Titres immobilisés',{exact:true}).first().click();
 await expect(page.locator('[data-ac-source="investment:demo-rest"]')).toContainText('2\u202f450,00 EUR');
 await page.locator('[data-ac-source="investment:demo-rest"]').click();
 await expect(page.locator('#tb-accounting-detail')).toContainText('Dernier relevé : 2026-01-01');
});

for (const width of [1440, 390]) for (const theme of ['light', 'dark']) {
  test(`investment balance counts estimated net withdrawal and keeps gross traceability ${width} ${theme}`, async ({ page }) => {
    await setup(page, width, theme);
    await page.evaluate(() => {
      window.fixture.financial_portfolios = [{ user_id:'user-a', entries:[{
        id:'retirement', label:'Super fictif', type:'retirement', currency:'EUR',
        opening:{ date:'2026-01-01', cents:245000 }, movements: [],
        withdrawal:{ eligibleFrom:'2027-05-09', taxBps:6500, taxableShareBps:10000 },
      }] }];
    });
    await page.locator('[data-ac-refresh]').click();
    await page.locator('.tb-accounting-tabs [data-ac-tab="balance"]').click();
    const main = page.locator('.tb-accounting-content');
    const assetSubtotal = main.locator('.tb-accounting-line').filter({ hasText: 'Immobilisations nettes' });
    await expect(assetSubtotal).toContainText('1\u202f100,00 EUR');
    const holding = main.locator('summary').filter({ hasText: /^271000/ });
    await expect(holding).toContainText('857,50 EUR');
    await holding.click();
    await page.locator('[data-ac-source="investment:retirement"]').click();
    const detail = page.locator('#tb-accounting-detail');
    await expect(detail).toContainText('857,50 EUR');
    await expect(detail).toContainText('solde brut 2\u202f450,00 EUR');
    await expect(detail).toContainText('retenue estimée 1\u202f592,50 EUR');
    await expect(detail.getByRole('button', { name: 'Ouvrir Patrimoine' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

for (const width of [1440,390]) for (const theme of ['light','dark']) test(`Trip consolidates one signed position and cautions show only a balance ${width} ${theme}`,async({page})=>{
 await setup(page,width,theme);
 await page.route('**/api.frankfurter.dev/**', route=>route.fulfill({json:[]}));
 await page.evaluate(()=>{
   window.fxRate = (from,to) => ({'NZD:EUR':1/2.0015,'AUD:EUR':0.55}[`${from}:${to}`] ?? null);
   window.fixture.v_trip_user_net_balances = [
    {trip_id:'g1',trip_name:'New Zealand test',currency:'NZD',net:-40.09},
    {trip_id:'g1',trip_name:'New Zealand test',currency:'EUR',net:20.03},
    {trip_id:'g2',trip_name:'Australie test',currency:'AUD',net:1200},
    {trip_id:'g2',trip_name:'Australie test',currency:'EUR',net:-60},
   ];
   const base={...window.fixture.transactions[1],category:'Caution',subcategory:'Logement'};
   window.fixture.transactions.push({...base,id:'deposit',label:'Dépôt test',amount:800},{...base,id:'return',type:'income',label:'Retour test',amount:300,date_start:'2026-01-20'});
 });
 await page.locator('[data-ac-refresh]').click();
 await page.locator('.tb-accounting-tabs [data-ac-tab="balance"]').click();
 await expect(page.getByText('New Zealand test',{exact:true})).toHaveCount(0);
 const deposit = page.locator('.tb-accounting-line').filter({hasText:'275000 · Dépôts et cautions versés'});
 await expect(deposit).toHaveCount(1);
 await expect(deposit).toContainText('500,00 EUR');
 await page.getByText('Opérations à rapprocher (0)',{exact:true}).click();
 await expect(page.getByText('Dépôt test',{exact:true})).toHaveCount(0);
 await page.locator('[data-ac-dialog="ac-position-link"]').click();
 await expect(page.locator('#tb-accounting-position option[value="deposit"], #tb-accounting-position option[value="return"]')).toHaveCount(0);
 await page.locator('#ac-position-link [data-ac-dialog-close]').click();
 const trip=page.locator('[data-ac-source="trip:g2"]');
 await trip.locator('xpath=ancestor::details[1]').locator(':scope > summary').click();
 await expect(trip).toContainText('600,00 EUR');
 await trip.click();
 await expect(page.getByRole('heading',{name:'Détail par devise'})).toBeVisible();
 await expect(page.getByText('−60,00 EUR'.replace('−','-'),{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('Spanish accounting preserves financial balances, account codes and labels entered by the user', async ({ page }) => {
  await setup(page, 390, 'dark');
  await page.evaluate(async () => {
    window.fixture.transactions.push({ ...window.fixture.transactions.find(x => x.id === 'salary'),
      id: 'interest-es', label: 'Intérêts épargne NZ', category: 'Revenu', subcategory: 'Intérêts', amount: 30 });
    await window.renderAccounting();
  });
  await page.locator('.tb-accounting-tabs [data-ac-tab="result"]').click();
  const result = () => page.locator('.tb-accounting-line').filter({ hasText: /^(Résultat financier|Resultado financiero)/ });
  const oldAmount = await result().locator('strong').innerText();
  await expect(result()).toContainText('30,00 EUR');
  await expect(page.locator('.tb-accounting-content summary').filter({ hasText: '762100' })).toContainText('Intérêts de placements');
  const storage = await page.evaluate(() => localStorage.getItem('tb-accounting-v1:user-a:trip-a'));
  await page.addScriptTag({ url: '/legacy/js/00_i18n_es.js' });
  await page.evaluate(() => {
    window.TB_I18N = { es: window.TB_I18N_ES };
    document.documentElement.lang = 'es';
    window.tbOnLangChange.forEach(fn => fn('es'));
  });
  await expect(page.getByRole('heading', { name: 'Contabilidad' })).toBeVisible();
  await expect(page.locator('.tb-accounting-tabs [data-ac-tab="result"]')).toHaveText('Cuenta de resultados');
  await expect(result()).toContainText('Resultado financiero');
  await expect(result().locator('strong')).toHaveText(oldAmount);
  const account = page.locator('.tb-accounting-content summary').filter({ hasText: '762100' });
  await expect(account).toContainText('Intereses de inversiones');
  await account.click();
  await page.locator('summary').filter({ hasText: 'Intérêts' }).click();
  await expect(page.getByRole('button', { name: /Intérêts épargne NZ/ })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('tb-accounting-v1:user-a:trip-a'))).toBe(storage);
});

test('keeps the sold car depreciation visible after the balance-sheet exit', async ({ page, isMobile }) => {
  await setup(page, isMobile ? 390 : 1440, isMobile ? 'dark' : 'light');
  await page.evaluate(() => {
    window.fixture.assets[0].name = 'Voiture de test';
    window.fixture.assets[0].status = 'sold';
    window.fixture.asset_owners = [{ asset_id: 'a', id: 'me', user_id: 'user-a', ownership_percent: 50 }];
    window.fixture.asset_ownership_events = [{ id: 'sale', asset_id: 'a', from_owner_id: 'me', to_owner_id: null,
      event_type: 'sell_share', event_date: '2026-01-15', percent: 50 }];
  });
  await page.locator('[data-ac-refresh]').click();
  await page.locator('.tb-accounting-tabs [data-ac-tab="result"]').click();
  await page.getByText('681120 · Dotations aux amortissements', { exact: true }).click();
  await page.locator('.tb-accounting-account[open] .tb-accounting-account > summary').click();
  const row = page.locator('[data-ac-source="depreciation:a:2026-01-15"]');
  await expect(row).toBeAttached();
  expect(await row.textContent()).toContain('Voiture de test');
  await page.locator('.tb-accounting-tabs [data-ac-tab="balance"]').click();
  await expect(page.locator('.tb-accounting-content')).not.toContainText('Voiture de test');
});

test('renders a legacy co-owner exit once in Compta and Patrimoine', async ({ page, isMobile }) => {
  await setup(page, isMobile ? 390 : 1440, isMobile ? 'dark' : 'light');
  await page.evaluate(() => {
    const car = Object.assign(window.fixture.assets[0], { name: 'Voiture de test', status: 'active',
      purchase_value: 3600, residual_value: 3200, depreciation_months: 1 });
    const owners = window.fixture.asset_owners = [
      { asset_id: 'a', id: 'me', user_id: 'user-a', ownership_percent: 0 },
      { asset_id: 'a', id: 'other', ownership_percent: 100 },
    ];
    const shared = { asset_id: 'a', event_date: '2026-01-31', percent: 50, currency: 'EUR' };
    const events = window.fixture.asset_ownership_events = [
      { ...shared, id: 'exit', from_owner_id: 'me', to_owner_id: 'other', event_type: 'transfer_share', amount: 1600, note: 'Trip' },
      ...owners.map(o => ({ ...shared, id: 'full-' + o.id, from_owner_id: o.id, to_owner_id: null,
        event_type: 'sell_share', amount: 800, note: '[VENTE_TOTALE] Trip' })),
    ];
    window.fixture.asset_transaction_links = [];
    const panel = document.createElement('div');
    panel.id = 'asset-regression';
    document.body.append(panel);
    window.renderAssetRegression = async () => {
      const { renderAssetCard } = await import('/src/features/assets/assetView.js');
      panel.innerHTML = renderAssetCard({ asset: car, owners, events, userId: 'user-a' });
    };
  });
  await page.locator('[data-ac-refresh]').click();
  await page.locator('.tb-accounting-tabs [data-ac-tab="result"]').click();
  await page.getByText('681120 · Dotations aux amortissements', { exact: true }).click();
  await page.locator('.tb-accounting-account[open] .tb-accounting-account > summary').click();
  const dotation = page.locator('[data-ac-source="depreciation:a:2026-01-31"]');
  await expect(dotation).toHaveCount(1);
  await dotation.click();
  await expect(page.locator('#tb-accounting-detail')).toContainText('200,00 EUR');
  await expect(page.locator('#tb-accounting-detail')).toContainText('Sans mouvement de trésorerie');
  await page.evaluate(() => window.renderAssetRegression());
  await expect(page.locator('#asset-regression')).toContainText('Amortissement cumulé à la cession : 200 EUR');
  await expect(page.locator('#asset-regression .tb-asset-pnl').nth(1)).toContainText('0 EUR');
});

test('shows an Australian car’s historical amortization in Compta from another travel', async ({ page, isMobile }) => {
  await setup(page, isMobile ? 390 : 1440, isMobile ? 'dark' : 'light');
  await page.clock.setFixedTime(new Date('2026-12-04T12:00:00'));
  await page.evaluate(() => {
    window.fixture.assets.push({ id:'car', user_id:'user-a', travel_id:'australia',
      name:'Toyota de test', currency:'AUD', purchase_date:'2026-05-14', purchase_value:3250, residual_value:3000,
      depreciation_months:6, status:'active' });
    window.fixture.asset_owners = [
      { asset_id:'car', id:'mine', user_id:'user-a', ownership_percent:0 },
      { asset_id:'car', id:'peer', ownership_percent:100 },
    ];
    window.fixture.asset_ownership_events = [{
      id:'sale', asset_id:'car', from_owner_id:'mine', to_owner_id:'peer', event_type:'sell_share',
      event_date:'2026-11-22', percent:50, amount:1500, currency:'AUD', note:'Règlement via Trip',
    }];
  });
  await page.locator('[data-ac-refresh]').click();
  await page.locator('.tb-accounting-tabs [data-ac-tab="result"]').click();
  const archived = page.locator('[data-ac-disposed-history]');
  await expect(archived).toHaveCount(1);
  await expect(archived).toContainText('Toyota de test');
  await expect(archived).toContainText('125,00 AUD');
  await expect(archived).toContainText('Autre voyage');
  await archived.locator('summary').click();
  await expect(archived.locator('.tb-accounting-line')).toHaveCount(6);
  await expect(archived).toContainText('2026-10-31');
  await expect(page.getByText('681120 · Dotations aux amortissements', { exact: true })).not.toContainText('125,00');
  await page.locator('.tb-accounting-tabs [data-ac-tab="balance"]').click();
  await expect(page.locator('.tb-accounting-content')).not.toContainText('Toyota de test');
});

test('monthly view changes the accounting period, not the current cash or net worth', async ({ page }) => {
  await setup(page, 390, 'dark');
  const summary = page.locator('.tb-accounting-kpis--three').first();
  const snapshots = await summary.locator('.tb-accounting-kpi strong').allTextContents();
  await expect(page.locator('[data-ac-month]')).toHaveCount(6);
  await page.locator('[data-ac-month="2025-12"]').click();
  await expect(page.locator('[name="start"]')).toHaveValue('2025-12-01');
  await expect(page.locator('[name="end"]')).toHaveValue('2025-12-31');
  await expect(page.locator('[data-ac-month="2025-12"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-ac-month="2025-12"]')).toBeFocused();
  const switched = await summary.locator('.tb-accounting-kpi strong').allTextContents();
  expect(switched[0]).not.toBe(snapshots[0]);
  expect(switched.slice(1)).toEqual(snapshots.slice(1));
  await page.locator('.tb-accounting-tabs [data-ac-tab="result"]').click();
  await expect(page.locator('[name="start"]')).toHaveValue('2025-12-01');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('classification only omits proven capital, with normal refunds and interest still editable', async ({page}) => {
  await setup(page);
  const balances = await page.evaluate(async () => {
    const template = window.fixture.transactions.find(t => t.id === 'food');
    window.fixture.transactions.push(
      {...template,id:'borrowing',type:'income',category:'Emprunt familial',label:'Financement fictif',amount:4000},
      {...template,id:'loan-principal',category:'Remboursement de capital',label:'Capital seul',amount:100,date_start:'2026-01-07'},
      {...template,id:'loan-partial',category:'Intérêts emprunt',label:'Capital et intérêts',amount:110,date_start:'2026-01-07'},
      {...template,id:'unmatched',type:'income',category:'Capital à vérifier',label:'Opération non liée',amount:20,date_start:'2026-01-07'},
      {...template,id:'actual-refund',type:'income',category:'Remboursement',subcategory:'Pharmacie',label:'Vrai avoir',amount:10,date_start:'2026-01-07'},
    );
    await window.renderAccounting();
    return JSON.stringify(window.fixture.wallets);
  });
  const tab = view => page.locator('.tb-accounting-tabs [data-ac-tab="'+view+'"]');
  const mapping = name => page.locator('.tb-accounting-mapping').filter({hasText:name});
  await tab('settings').click();
  await expect(mapping('Emprunt familial')).toBeVisible();
  await tab('balance').click();
  await page.getByRole('button',{name:'Ajouter une dette',exact:true}).click();
  const form = page.locator('#tb-accounting-debts');
  await form.getByLabel('Nom de la dette / créancier').fill('Prêt fictif');
  await form.getByLabel('Capital dû à la date de départ').fill('4000');
  await form.getByLabel('Date de départ du suivi').fill('2026-01-05');
  await form.locator('[name="originTransactionId"]').selectOption('borrowing');
  await form.getByRole('button',{name:'Ajouter la dette'}).click();
  const debt = page.locator('[data-ac-debt-id]');
  await expect(debt).toContainText('4\u202f000,00 EUR');
  for (const id of ['loan-principal','loan-partial']) {
    await debt.getByRole('button',{name:'Rembourser',exact:true}).click();
    await debt.locator('[data-ac-repayment] select').selectOption(id);
    await debt.getByLabel('Capital remboursé (EUR)').fill('100');
    await debt.getByRole('button',{name:'Rattacher le remboursement'}).click();
    await expect(debt.locator('[data-ac-repayment]')).toBeHidden();
  }
  await expect(debt).toContainText('3\u202f800,00 EUR');
  await tab('settings').click();
  await expect(mapping('Emprunt familial')).toHaveCount(0);
  await expect(mapping('Remboursement de capital')).toHaveCount(0);
  for (const category of ['Capital à vérifier','Remboursement → Pharmacie','Intérêts emprunt']) await expect(mapping(category)).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(window.fixture.wallets))).toBe(balances);
});

test('debt book sync imports and updates the same budget on two browsers without duplicating payments', async ({browser, page}, testInfo) => {
  const remote = new Map();
  const writes = [];
  const keys = ['debts', 'archivedDebts'];
  const balanceTab = p => p.locator('.tb-accounting-tabs [data-ac-tab="balance"]');
  const status = p => p.locator('[data-ac-debt-sync-status]');
  const localKey = 'tb-accounting-v1:user-a:trip-a';
  const localDebt = {id:'legacy-debt', account:'467200', name:'Prêt historique fictif', currency:'EUR', openingAmount:600,
    openingDate:'2026-01-05', originTransactionId:null, repayments:[{transactionId:'loan-payment',principal:100}]};
  const empty = {revision:0, book:{debts:[], archivedDebts:[]}};
  async function connect(p) {
    await p.exposeFunction('debtBookTestRpc', (name, request) => {
      const key = request.p_owner + ':' + request.p_travel;
      const previous = remote.get(key) || empty;
      if (name === 'accounting_debt_book_get') return {data:structuredClone(previous)};
      expect(name).toBe('accounting_debt_book_save');
      expect(Object.keys(request.p_book).sort()).toEqual([...keys].sort());
      if (request.p_expected !== previous.revision) return {data:null};
      const data = {revision:previous.revision+1, book:structuredClone(request.p_book)};
      writes.push(request);
      remote.set(key,data);
      return {data};
    });
    await p.evaluate(() => {
      window.sb.rpc = window.debtBookTestRpc;
      window.fixture.transactions.push({...window.fixture.transactions[1],id:'loan-payment',amount:100,date_start:'2026-01-06'});
    });
  }
  const width = testInfo.project.name === 'mobile-chromium' ? 390 : 1440;
  await setup(page, width);
  await connect(page);
  await page.evaluate(({localKey, localDebt}) => {
    const existing = JSON.parse(localStorage.getItem(localKey));
    localStorage.setItem(localKey, JSON.stringify({...existing, debts:[localDebt]}));
  }, {localKey, localDebt});
  const wallets = await page.evaluate(() => window.fixture.wallets);
  await page.locator('[data-ac-refresh]').click();
  await expect(status(page)).toContainText('synchronisés');
  expect(writes).toHaveLength(1);
  expect(writes[0].p_book.debts).toEqual([localDebt]);
  await page.locator('[data-ac-refresh]').click();
  await expect(status(page)).toContainText('synchronisés');
  expect(writes).toHaveLength(1);

  const secondContext = await browser.newContext({baseURL:testInfo.project.use.baseURL});
  try {
    const second = await secondContext.newPage();
    await setup(second,width);
    await connect(second);
    await second.locator('[data-ac-refresh]').click();
    await expect(status(second)).toContainText('synchronisés');
    await balanceTab(second).click();
    const debt = second.locator('[data-ac-debt-id="legacy-debt"]');
    await expect(debt).toContainText('500,00 EUR');
    await debt.locator('select[data-ac-debt-account]').selectOption('164100');
    await expect(status(second)).toContainText('synchronisés');
    expect(writes).toHaveLength(2);

    await page.locator('[data-ac-refresh]').click();
    await expect(status(page)).toContainText('synchronisés');
    await balanceTab(page).click();
    await expect(page.locator('[data-ac-debt-id="legacy-debt"] select[data-ac-debt-account]')).toHaveValue('164100');
    expect(await page.evaluate(() => window.fixture.wallets)).toEqual(wallets);
    expect(writes).toHaveLength(2);

    await second.evaluate(() => { window.tbIsOfflineMode = () => true; });
    const offlineSelection = debt.locator('select[data-ac-debt-account]');
    await offlineSelection.selectOption('168000');
    expect(writes).toHaveLength(2);
    await second.evaluate(() => { window.tbIsOfflineMode = () => false; window.dispatchEvent(new Event('online')); });
    await expect(status(second)).toContainText('synchronisés');
    expect(writes).toHaveLength(3);
    expect(remote.get('user-a:trip-a').book.debts[0].account).toBe('168000');

    await page.evaluate(() => {
      window.sbUser = {id:'user-b'};
      window.state.activeTravelId = 'trip-b';
      window.dispatchEvent(new Event('tb:auth_scope_changed'));
      void window.renderAccounting();
    });
    await expect(status(page)).toContainText('synchronisés');
    await balanceTab(page).click();
    await expect(page.locator('[data-ac-debt-id]')).toHaveCount(0);
    expect(writes).toHaveLength(3);
  } finally { await secondContext.close(); }
});
