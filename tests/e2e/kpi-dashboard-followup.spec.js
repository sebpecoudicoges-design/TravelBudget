import { expect,test } from '@playwright/test';

async function shell(page, html) {
  await page.route('**/dashboard-followup-test', route => route.fulfill({
    body:`<!doctype html><meta charset="utf-8">${html}`,
    contentType:'text/html',
  }));
  await page.goto('/dashboard-followup-test');
}

test('puts the gear by KPIs and mobile priority stays above budget without moving desktop cards', async ({page}) => {
  await page.setViewportSize({width:390,height:900});
  await shell(page,'<main id="kpi"></main>');
  await page.addStyleTag({url:'/legacy/css/kpi_view.css'});
  await page.evaluate(async () => {
    const view=await import('/src/features/kpi/kpiView.js');
    window.kpiFixture=()=>{
      const root=document.querySelector('#kpi');
      root.innerHTML=view.renderKpiHeader()+view.renderKpiLayoutEditor()+view.renderKpiMainLayout({
        cardsHtml:view.renderKpiMiniCard({id:'wallet',title:'Total wallets',valueHtml:'500 EUR'}),
        todayPanelHtml:view.renderKpiTodayPanel({periodCardsHtml:'<div data-tb-kpi-id="today" data-tb-kpi-label="Aujourd’hui">Aujourd’hui</div>'}),
      });
      view.bindKpiLayoutPreferences({root,storage:localStorage,account:'fixture',language:'fr'});
    };
    window.kpiFixture();
  });
  const button = page.getByRole('button',{name:'Personnaliser',exact:true});
  await expect(page.locator('.tb-kpi-header-title').getByRole('button',{name:'Personnaliser',exact:true})).toBeVisible();
  await expect(button).toContainText('⚙');
  await expect(page.locator('.tb-kpi-budget-frame').getByRole('button',{name:'Personnaliser'})).toHaveCount(0);
  await button.click();
  const placement=page.getByRole('button',{name:'Au-dessus du suivi budget pour Total wallets',exact:true});
  await placement.click();
  await expect(placement).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('[data-tb-kpi-mobile-priority] [data-tb-kpi-id="wallet"]')).toBeVisible();
  expect(await page.locator('[data-tb-kpi-id=wallet]').evaluate(el=>el.getBoundingClientRect().top))
    .toBeLessThan(await page.locator('.tb-kpi-budget-frame').evaluate(el=>el.getBoundingClientRect().top));
  await page.evaluate(() => window.kpiFixture());
  await expect(page.locator('[data-tb-kpi-mobile-priority] [data-tb-kpi-id="wallet"]')).toBeVisible();
  await page.setViewportSize({width:1440,height:900});
  await expect(page.locator('[data-tb-kpi-group="overview"] [data-tb-kpi-id="wallet"]')).toBeVisible();
  await expect(page.locator('[data-tb-kpi-mobile-priority]')).toBeHidden();
  await page.setViewportSize({width:390,height:900});
  await expect(page.locator('[data-tb-kpi-mobile-priority] [data-tb-kpi-id="wallet"]')).toBeVisible();
});

test('Budget journalier starts on today and recenters an open page at local midnight',async ({page})=>{
  await page.clock.install({time:new Date(2026,11,8,23,59,45)});
  await shell(page,'<main id="daily-budget-container"></main>');
  await page.evaluate(async () => {
    window.TBDashboardView=await import('/src/features/dashboard/dashboardView.js');
    window.TBDashboardDailyBudgetState=await import('/src/features/dashboard/dashboardDailyBudgetState.js');
    window.toLocalISODate=date=>[date.getFullYear(),date.getMonth()+1,date.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
    window.parseISODateOrNull=v=>new Date(v+'T00:00:00');
    window.forEachDateInclusive=(start,end,fn)=>{
      for(let d=new Date(start);d<=end;d.setDate(d.getDate()+1)) fn(d);
    };
    window.budgetClass=()=> 'good';
    window.state={period:{start:'2026-12-01',end:'2026-12-31',baseCurrency:'EUR'}};
    window.getDailyBudgetInfoForDate=()=>({remaining:45,used:15,daily:60,baseCurrency:'EUR'});
    localStorage.setItem('tb_daily_budget_view_v1',JSON.stringify({mode:'voyage',startISO:'2026-12-01'}));
  });
  await page.addScriptTag({url:'/legacy/js/12_dashboard_render.js'});
  await page.evaluate(()=>window.renderDailyBudget());
  const first=page.locator('#daily-budget-container .day').first();
  await expect(first).toContainText('2026-12-08');
  await page.locator('#db-prev').click();
  await expect(first).toContainText('2026-12-01');
  await page.evaluate(()=>window.renderDailyBudget());
  await expect(first).toContainText('2026-12-01');
  await page.clock.runFor(16_000);
  await expect(first).toContainText('2026-12-09');
  await expect(page.locator('#db-mode')).toHaveValue('voyage');
});

test('the unpaid toggle updates the KPI immediately even when the page render is deferred',async ({page})=>{
  await shell(page,'<main id="kpi"></main>');
  await page.addScriptTag({url:'/legacy/js/11_kpi_controller.js'});
  await page.evaluate(async ()=>{
    const view=await import('/src/features/kpi/kpiView.js');
    const key='travelbudget_kpi_projection_include_unpaid_v1';
    const root=document.querySelector('#kpi');
    window.recalc=0;
    window.paintForTest=()=>{
      const includeUnpaid=localStorage.getItem(key)==='1';
      root.innerHTML='<strong data-projection>'+String(500-(includeUnpaid?90:0))+' EUR</strong>'+view.renderKpiPendingToggle({includeUnpaid,label:'Inclure les impayés'});
      window.TBKpiView.bindKpiPendingToggle({
        root,storage:localStorage,renderKPI:()=>{window.recalc++;window.paintForTest();},
        requestRenderAll:()=>{throw new Error('Should update the KPI directly');},
      });
    };
    window.paintForTest();
  });
  const amount=page.locator('[data-projection]');
  const check=page.getByRole('checkbox',{name:'Inclure les impayés'});
  await expect(amount).toHaveText('500 EUR');
  await check.focus();
  await check.press('Space');
  await expect(amount).toHaveText('410 EUR');
  await expect(check).toBeFocused();
  await check.press('Space');
  await expect(amount).toHaveText('500 EUR');
  expect(await page.evaluate(()=>window.recalc)).toBe(2);
});
