import { expect, test } from '@playwright/test';

test.use({ serviceWorkers:'block' });
test('Patrimoine reconciles a fictional retirement portfolio without writing to Wallet or Budget', async ({ page }, testInfo) => {
  if (testInfo.project.name === 'desktop-chromium') await page.setViewportSize({width:1440,height:900});
  if (testInfo.project.name === 'mobile-chromium') await page.setViewportSize({width:390,height:844});
  await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await page.route(url => url.pathname === '/rest/v1/assets' && url.hostname.endsWith('.supabase.co'), route => route.fulfill({json:[]}));
  await page.goto('/?freeze=1');
  await page.waitForFunction(() => window.__tbBootReady && window.__TB_BOOT_COMPLETED__);
  await page.evaluate(() => {
    window.sbUser = { id:'portfolio-user' };
    window.sbRole = 'admin';
    window.tbIsOfflineMode = () => false;
    window.tbSetLang('fr');
    window.state.user = { baseCurrency:'AUD' };
    const rows = {};
    window.portfolioWrites = [];
    window.bumpPortfolioRevision = () => rows['portfolio-user'].revision++;
    window.sb = { from(table) {
      let scope, revision, write, insert;
      const q = {
        select() { return q; }, neq() { return q; }, in() { return q; }, order() { return q; }, limit() { return q; },
        eq(k,v) { if (k === 'user_id') scope=v; if (k === 'revision') revision=v; return q; },
        insert(v) { write=v; insert=true; return q; }, update(v) { write=v; return q; },
        then(resolve){ resolve({data:[]}); },
        async maybeSingle() {
          if (table !== 'financial_portfolios') return {data:null};
          const id = scope || write?.user_id;
          if (write) {
            if (insert && rows[id]) return {error:{code:'23505'}};
            if (!insert && rows[id]?.revision !== revision) return {data:null};
            rows[id]={...rows[id],...write};
            window.portfolioWrites.push(table);
          }
          return {data:rows[id] || null};
        }
      };
      return q;
    } };
    window.showView('assets');
    document.querySelector('#app-root').style.display='block';
    document.querySelector('#auth-overlay').style.display='none';
    document.body.classList.remove('tb-auth-visible');
  });
  const panel = page.locator('#tb-financial-portfolio');
  const combined = page.locator('[data-tb-assets-totals] .tb-assets-summary-card.primary');
  await expect(combined).toContainText('Ton patrimoine hors trésorerie');
  await expect(page.locator('#tb-patrimoine #tb-financial-portfolio')).toHaveCount(1);
  await expect(page.locator('#tb-patrimoine #assets-root')).toHaveCount(1);
  await page.getByRole('button',{name:'Ajouter un placement'}).click();
  const dialog = page.getByRole('dialog');
  const creation = dialog.locator('[data-portfolio-new]');
  await creation.locator('[name=label]').fill('Rest Super fictif');
  await creation.locator('[name=currency]').fill('AUD');
  await creation.locator('[name=date]').fill('2026-01-01');
  await creation.locator('[name=amount]').fill('2000');
  await creation.getByRole('button',{name:'Créer le placement'}).click();
  const card = panel.locator('article');
  await expect(card).toContainText('Rest Super fictif');
  await expect(combined).toContainText(/2[\s,\u202f]?000(?:[.,]00)?\s*AUD/);
  await expect(dialog).not.toBeVisible();
  await expect(page.locator('#assets-root [data-tb-unified-assets] .tb-financial-asset-card')).toContainText('Rest Super fictif');
  await expect(card.locator('form,details')).toHaveCount(0);
  await expect(card.locator('.tb-asset-chart canvas')).toBeVisible();
  await card.getByRole('button',{name:'Mouvements'}).click();
  const form = dialog.locator('form');
  async function entry(kind,date,value,writes) {
    await form.locator('[name=kind]').selectOption(kind);
    await form.locator('[name=date]').fill(date);
    await form.locator('[name=amount]').fill(value);
    await form.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await expect.poll(() => page.evaluate(() => window.portfolioWrites.length)).toBe(writes);
    await expect(form.locator('[name=amount]')).toHaveValue('');
  }
  await entry('employer','2026-01-02','300',2);
  await entry('external','2026-01-02','100',3);
  await entry('fees','2026-01-03','15',4);
  await entry('snapshot','2026-01-04','2450',5);
  await expect(dialog).toContainText('Écart à expliquer entre relevés : 65,00');
  await dialog.getByText('Mouvements et relevés',{exact:true}).click();
  const lightMenu = dialog.locator('[data-portfolio-movement]').filter({hasText:'2026-01-04'});
  await lightMenu.locator('summary').click();
  await expect(lightMenu.getByRole('button',{name:'Supprimer',exact:true})).toHaveCSS('color','rgb(161, 36, 36)');
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await dialog.getByRole('button',{name:'Fermer'}).click();
  await expect(card.getByRole('button',{name:'Mouvements'})).toBeFocused();
  const history = card.locator('[data-portfolio-history]');
  await expect(history.locator('.tb-asset-chart canvas')).toBeVisible();
  await expect(history.locator('[data-history-detail]')).toContainText('04/01/2026');
  await expect(history.locator('[data-history-detail]')).toContainText('Écart de relevé non expliqué : +65,00');
  await history.locator('[data-history-date]').selectOption('1');
  await expect(history.locator('[data-history-detail]')).toContainText('Apport employeur : +300,00');
  const chart = history.locator('.tb-asset-chart');
  const appearance = await chart.evaluate(el => {
    const p = window.echarts.getInstanceByDom(el), series = p.getOption().series[0];
    return { length:series.data.length, smooth:series.smooth, symbol:series.symbol, color:series.lineStyle.color };
  });
  expect(appearance).toEqual({length:5,smooth:false,symbol:'circle',color:'#0891b2'});
  const x = await chart.evaluate(el => window.echarts.getInstanceByDom(el).convertToPixel({xAxisIndex:0},3));
  await chart.hover({position:{x,y:40}});
  await expect.poll(()=>chart.evaluate(el=>{
    const chart=window.echarts.getInstanceByDom(el);
    return chart.getOption().tooltip[0].formatter([{dataIndex:3}]);
  })).toContain('Frais : -15,00');
  await chart.click({position:{x,y:40}});
  await expect(history.locator('[data-history-detail]')).toContainText('Frais : -15,00');

  await card.getByRole('button',{name:'Retrait et fiscalité'}).click();
  await dialog.locator('[name=taxRate]').fill('65');
  await dialog.locator('[name=eligibleFrom]').fill('2027-05-09');
  await dialog.getByRole('button',{name:'Enregistrer'}).click();
  await expect(dialog).not.toBeVisible();
  await expect(card.getByRole('button',{name:'Retrait et fiscalité'})).toBeFocused();
  await expect(card).toContainText('857,50');
  await expect(combined).toContainText(/857[.,]50\s*AUD/);
  await expect(card.locator('.tb-asset-primary')).toContainText('Net estimé au retrait');
  await expect(card.locator('.tb-asset-primary')).toContainText('857,50');
  await expect(card.locator('.tb-asset-metrics').getByText('Solde brut actuel')).toBeVisible();
  await expect(card).toContainText('09/05/2027');
  await expect(card.locator('.tb-portfolio-legend')).toContainText('Net estimé au retrait');
  const lines = await card.locator('.tb-asset-chart').evaluate(el => window.echarts.getInstanceByDom(el)
    .getOption().series.map(s=>({ values:s.data, line:s.lineStyle.type ?? 'solid' })));
  expect(lines.map(l=>l.values.at(-1))).toEqual([2450,857.5]);
  expect(lines[1].line).toBe('dashed');
  await history.locator('[data-history-date]').selectOption('1');
  await expect(history.locator('[data-history-detail]')).toContainText('Net estimé au retrait : 840,00');
  await card.getByRole('button',{name:'Retrait et fiscalité'}).click();
  await expect(dialog.locator('[name=taxRate]')).toHaveValue('65');
  await expect(dialog.locator('[name=taxableShare]')).toHaveValue('100');
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await page.evaluate(() => window.renderAssets('retest unified grid'));
  await expect(page.locator('#assets-root [data-tb-unified-assets] [data-portfolio-card]')).toHaveCount(1);
  await expect(card).toContainText('2 450,00');
  const widths = await card.evaluate(el=>({
    card:el.getBoundingClientRect().width, grid:el.closest('[data-tb-unified-assets]').clientWidth, screen:innerWidth,
  }));
  if (widths.grid >= 700) expect(widths.card).toBeLessThan(widths.grid * 0.61);
  if (widths.screen <= 600) expect(widths.card).toBeGreaterThan(widths.grid - 3);
  expect(await page.evaluate(() => [...new Set(window.portfolioWrites)])).toEqual(['financial_portfolios']);
  await page.evaluate(() => {
    window.state.user.baseCurrency = 'EUR';
    window.fxConvert = (amount, from, to) => from === 'AUD' && to === 'EUR' ? amount * 0.5 : null;
    window.applyTheme('dark');
    window.dispatchEvent(new Event('tb:portfolio_totals_changed'));
  });
  await expect(page.locator('body')).toHaveClass(/theme-dark/);
  await expect(combined).toContainText(/428[.,]75\s*EUR/);
  await page.evaluate(() => {
    window.fxConvert = () => null;
    window.dispatchEvent(new Event('tb:portfolio_totals_changed'));
  });
  await expect(combined).toContainText('Non disponible');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await card.getByRole('button',{name:'Mouvements'}).click();
  await dialog.getByText('Mouvements et relevés',{exact:true}).click();
  const statement = dialog.locator('[data-portfolio-movement]').filter({hasText:'2026-01-04'});
  const menu = statement.locator('summary');
  await menu.focus();
  await page.keyboard.press('Enter');
  await expect(statement.getByRole('button',{name:'Supprimer',exact:true})).toHaveCSS('color','rgb(255, 171, 171)');
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(statement.getByRole('button',{name:'Supprimer',exact:true})).not.toBeVisible();
  await menu.click();
  await statement.getByRole('button',{name:'Modifier',exact:true}).click();
  const edit = dialog.locator('[data-portfolio-edit]');
  await expect(edit.locator('[name=kind]')).toHaveValue('snapshot');
  await expect(edit.locator('[name=date]')).toHaveValue('2026-01-04');
  await expect(edit.locator('[name=amount]')).toHaveValue('2450');
  await edit.locator('[name=amount]').fill('2420');
  await edit.getByRole('button',{name:'Enregistrer'}).click();
  await expect(dialog.getByRole('status')).toHaveText('Mouvement enregistré.');
  await expect(statement).toContainText(/2[\s\u202f]420,00/);
  await expect(menu).toBeFocused();
  await menu.click();
  await statement.getByRole('button',{name:'Supprimer',exact:true}).click();
  const deletion = dialog.locator('[data-portfolio-delete]');
  await expect(deletion.getByRole('button',{name:'Annuler'})).toBeFocused();
  await deletion.getByRole('button',{name:'Annuler'}).click();
  await expect(statement).toBeVisible();
  await menu.click();
  await statement.getByRole('button',{name:'Supprimer',exact:true}).click();
  await deletion.getByRole('button',{name:'Supprimer',exact:true}).click();
  await expect(dialog.getByRole('status')).toHaveText('Mouvement supprimé.');
  await expect(statement).toHaveCount(0);
  await expect(card).toContainText(/2[\s\u202f]385,00/);
  expect(await page.evaluate(() => [...new Set(window.portfolioWrites)])).toEqual(['financial_portfolios']);
  await expect(dialog.getByText('Solde de départ')).toBeVisible();
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  const fee = dialog.locator('[data-portfolio-movement]').filter({hasText:'2026-01-03'});
  await fee.locator('summary').click();
  await fee.getByRole('button',{name:'Modifier',exact:true}).click();
  await expect(edit.locator('[name=amount]')).toHaveValue('15');
  await edit.locator('[name=amount]').fill('20');
  await page.evaluate(() => window.bumpPortfolioRevision());
  await edit.getByRole('button',{name:'Enregistrer'}).click();
  await expect(dialog.getByRole('status')).toHaveText('Modifié ailleurs. Ferme pour actualiser.');
  await expect(edit.getByRole('button',{name:'Enregistrer'})).toBeDisabled();
  await expect(card).toContainText(/2[\s\u202f]385,00/);
  await dialog.getByRole('button',{name:'Fermer'}).click();
  await page.evaluate(() => { window.sbUser={id:'different-user'}; window.dispatchEvent(new Event('tb:auth_scope_changed')); });
  await expect(card).toHaveCount(0);
});
