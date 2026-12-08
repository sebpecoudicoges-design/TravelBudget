import { expect,test } from '@playwright/test';
import { installConnectedFixture,fixtureTables,fixtureUser,projectOrigin } from '../../scripts/fixtures/connectedStartup.mjs';
test.use({serviceWorkers:'block',locale:'fr-FR'});
for(const width of [320,390,1440]) for(const theme of ['light','dark']) test(`Real Partage and Aide visual refresh ${width} ${theme}`,async({page,baseURL})=>{
 test.setTimeout(60_000);
 await page.setViewportSize({width,height:900});
 await page.routeWebSocket('**/*',ws=>ws.onMessage(()=>{}));
 const tripId='3e5aded3-109f-455d-af81-06a447915b2d', memberId='3e5aded3-109f-455d-af81-06a447915b2f';
 const tables={...structuredClone(fixtureTables),settings:[{...fixtureTables.settings[0],theme}],transactions:[],
   trip_groups:[{id:tripId,name:'Partage de test',base_currency:'EUR',user_id:fixtureUser}],
   trip_participants:[{id:'pa-me',trip_id:tripId,auth_user_id:fixtureUser,role:'owner'}],
   trip_members:[{id:memberId,trip_id:tripId,name:'Camille',auth_user_id:fixtureUser,user_id:fixtureUser}],
   trip_expenses:[],trip_expense_shares:[],trip_expense_budget_links:[],trip_settlement_events:[],trip_expense_documents:[],trip_settlements:[],trip_payer_approvals:[],v_wallet_balances:[]};
 await installConnectedFixture(page,baseURL,{tables});
 await page.addInitScript(user=>localStorage.setItem('travelbudget_guided_tour_done_v2_'+user,'1'),fixtureUser);
 await page.route(u=>u.origin===projectOrigin,route=>{
   if(route.request().method()!=='POST')return route.fallback();
   const path=new URL(route.request().url()).pathname;
   if(path.endsWith('/trip_pending_invites_for_current_user'))return route.fulfill({json:[]});
   if(/\/(bind_trip_member_to_auth|trip_bind_member_to_auth|app_error_logs)$/.test(path))return route.fulfill({status:204});
   return route.fallback();
 });
 await page.goto('/');
 await expect(page.locator('#tb-boot-overlay')).toHaveCount(0);
 await expect(page.locator('html')).toHaveClass(/wl-visual-refresh/);
 for(const key of ['trip','help']){
   await page.evaluate(k=>window.showView(k),key);
   const v=page.locator('#view-'+key);
   await expect(v).toBeVisible();
   if(key==='trip'){
     await expect(v.locator('#trip-tab-recap')).toBeVisible({timeout:15000});
     const recap=v.locator('#trip-tab-content-recap>div').first();
     await expect(recap).toHaveCSS('border-top-style','solid');
     expect(await recap.evaluate(el=>{
       const style=getComputedStyle(el), color=s=>s.match(/[0-9.]+/g).slice(0,3).map(Number);
       const lum=c=>c.map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((a,x,i)=>a+x*[.2126,.7152,.0722][i],0);
       const pair=[style.color,style.backgroundColor].map(color).map(lum).sort((a,b)=>a-b);
       return (pair[1]+.05)/(pair[0]+.05);
     })).toBeGreaterThan(4.5);
     await v.locator('#trip-tab-history').click();
     await expect(v.locator('#trip-hist-q')).toBeVisible();
     await v.locator('#trip-tab-recap').click();
   }else{
     await expect(v.locator('.form-row:has(#help-search)')).toHaveCSS('border-top-style','solid');
     await v.locator('#help-search').fill('budget');
     await expect(v.locator('#help-results')).not.toBeEmpty();
     await v.locator('#help-search').clear();
     await expect(v.locator('[data-diag-support]')).toBeVisible();
   }
   expect(await v.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(2);
 }
});
