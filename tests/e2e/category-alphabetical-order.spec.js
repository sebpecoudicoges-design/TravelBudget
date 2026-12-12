import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture, projectOrigin } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block' });
test('sorts categories through Settings and persists their order after a reload', async ({ page, baseURL }, testInfo) => {
  const mobile = testInfo.project.use.isMobile;
  const width = mobile ? 390 : 1440;
  await page.setViewportSize({ width, height: 900 });
  const tables = structuredClone(fixtureTables);
  const initial = ['Travail', 'Équipement', 'Mouvement interne', 'Autre'];
  tables.categories = initial.map((name, i) => ({ id: 'synthetic-cat-' + i, user_id: fixtureUser, name, color: '#123456', sort_order: (i + 1) * 10 }));
  tables.transactions = tables.transactions.slice(0, 3).map(t => ({ ...t, category: 'Autre' }));
  await installConnectedFixture(page, baseURL, { tables });
  await page.addInitScript(user => {
    localStorage.setItem('tb_lang_v1', 'fr');
    localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1');
  }, fixtureUser);
  const writes = [];
  await page.route(url => url.origin === projectOrigin && url.pathname === '/rest/v1/categories', async route => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    const params = new URL(route.request().url()).searchParams;
    const row = tables.categories.find(c => params.get('id') === 'eq.' + c.id && params.get('user_id') === 'eq.' + c.user_id);
    if (!row) return route.fulfill({ status: 403 });
    const data = route.request().postDataJSON();
    writes.push(Object.keys(data).sort());
    Object.assign(row, data);
    return route.fulfill({ status: 204 });
  });
  const openCategories = async () => {
    await page.goto('/');
    await expect(page.locator('#tb-boot-overlay')).toHaveCount(0);
    if (mobile) await page.locator('#tb-mobile-nav-toggle').click();
    await page.locator('#tab-settings').click();
    const button = page.locator('#cat-sort-az');
    if (!(await button.isVisible())) {
      await page.locator('.tb-settings-card--categories').locator('.tb-settings-panel-head').click();
    }
    await expect(button).toBeVisible();
    return button;
  };
  const names = page.locator('#cat-list .tb-category-name');
  const button = await openCategories();
  await expect(names).toHaveText(initial);
  await button.click();
  await expect(names).toHaveText(['Autre', 'Équipement', 'Mouvement interne', 'Travail']);
  expect(writes).toEqual([['sort_order', 'updated_at'], ['sort_order', 'updated_at']]);
  await openCategories();
  await expect(names).toHaveText(['Autre', 'Équipement', 'Mouvement interne', 'Travail']);
  await page.evaluate(() => window.applyTheme('dark'));
  await expect(page.locator('body')).toHaveClass(/theme-dark/);
  await expect(button).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
});

for (const [width, theme] of [[1440, 'light'], [390, 'dark']]) {
  test(`compact category actions preserve rules and history at ${width}px`, async ({page,baseURL}) => {
    await page.setViewportSize({width,height:900});
    const tables = structuredClone(fixtureTables);
    const category = {id:'synthetic-category',user_id:fixtureUser,name:'Sorties QA',color:'#123456',sort_order:10};
    tables.settings[0].theme = theme;
    tables.categories = [category];
    tables.transactions = tables.transactions.slice(0,2).map(row => ({...row,category:category.name,subcategory:'Cinéma'}));
    tables.category_subcategories = [{id:'synthetic-subcat',user_id:fixtureUser,category_id:category.id,category_name:category.name,name:'Cinéma',is_active:true,sort_order:10}];
    const categoryRule = {id:'mapping-parent',user_id:fixtureUser,category_name:category.name,subcategory_name:null,mapping_status:'mapped',analytic_family:'activities'};
    tables.analytic_category_mappings = [categoryRule];
    tables.v_analytic_mapping_audit = [{user_id:fixtureUser,category:category.name,subcategory:'Cinéma',tx_count:2}];
    await installConnectedFixture(page,baseURL,{tables});
    await page.routeWebSocket(url => url.origin === baseURL.replace('http','ws'), ws => ws.connectToServer());
    await page.addInitScript(user => {
      localStorage.setItem('tb_lang_v1','fr');
      localStorage.setItem('travelbudget_guided_tour_done_v2_' + user,'1');
    },fixtureUser);
    const saved = [];
    await page.route(url => url.origin === projectOrigin && url.pathname === '/rest/v1/rpc/save_analytic_mapping_rule', route => {
      const body = route.request().postDataJSON();
      saved.push(body);
      tables.analytic_category_mappings.push({
        id:'child-rule', user_id:fixtureUser, category_name:body.p_category_name,
        subcategory_name:body.p_subcategory_name, mapping_status:body.p_mapping_status, analytic_family:body.p_analytic_family,
      });
      return route.fulfill({json:null});
    });
    let deleteCalls = 0;
    await page.route(url => url.origin === projectOrigin && /delete_(sub)?category_bundle$/.test(url.pathname), route => {
      deleteCalls++;
      return route.abort();
    });
    await page.goto('/');
    await expect(page.locator('#tb-boot-overlay')).toHaveCount(0);
    if(width === 390) await page.locator('#tb-mobile-nav-toggle').click();
    await page.locator('#tab-settings').click();
    const section = page.locator('.tb-settings-card--categories');
    if(!(await section.locator('#cat-sort-az').isVisible())) await section.locator('.tb-settings-panel-head').click();
    const row = section.locator('.tb-category-card').filter({hasText:category.name});
    await expect(row).toBeVisible();
    await expect(row.getByRole('button',{name:'Supprimer',exact:true})).toHaveCount(0);
    const mainMenu = row.getByLabel('Actions : Sorties QA',{exact:true});
    await mainMenu.click();
    await expect(row.getByRole('button',{name:'Supprimer',exact:true})).toBeVisible();
    let confirmation;
    page.once('dialog',async dial => {confirmation = dial.message();await dial.dismiss();});
    await row.getByRole('button',{name:'Supprimer',exact:true}).click();
    expect(confirmation).toContain('Sous-catégories enregistrées : 1');
    expect(deleteCalls).toBe(0);
    await mainMenu.press('Escape');
    await expect(row.getByRole('button',{name:'Supprimer',exact:true})).toHaveCount(0);
    await row.locator('.tb-category-fold > summary').click();
    const child = row.locator('.tb-subcat-row').filter({hasText:'Cinéma'});
    await expect(child).toContainText('Héritée');
    await child.getByLabel('Actions : Cinéma').click();
    const rule = child.getByRole('combobox',{name:'Règle d’analyse : Cinéma'});
    await expect(rule).toHaveValue('__inherit__');
    await rule.selectOption('__excluded__');
    await expect(child).toContainText('Règle propre · Exclue');
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({p_category_name:category.name,p_subcategory_name:'Cinéma',p_mapping_status:'excluded'});
    await mainMenu.click();
    await row.getByRole('button',{name:'Modifier',exact:true}).click();
    const name = page.locator('#tb-cat-create-name');
    await expect(name).toHaveValue(category.name);
    await expect(page.locator('#tb-cat-create-color')).toHaveValue(category.color);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    await page.getByRole('button',{name:'Annuler',exact:true}).click();
    expect(deleteCalls).toBe(0);
  });
}
