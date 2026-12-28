
import {test,expect} from '@playwright/test';import fs from 'node:fs/promises';
const root='https://stunning-dieffenbachia-2b2ed0.netlify.app';
for(const width of [1440,390])for(const dark of [false,true])test('public settings '+width+' '+(dark?'dark':'light'), async({page})=>{
 await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:dark?'dark':'light'});
 const index=await fs.readFile('index.html','utf8'),js=await fs.readFile('public/mcp-connection-settings.js','utf8');
 const markup=index.slice(index.indexOf('<div id="tb-mcp-connection-settings"'),index.indexOf('<script defer src="/mcp-connection-settings.js"'));
 let grants=[],requests=0;
 await page.route(root+'/',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<meta charset="utf-8"><div id="view-settings">'+markup+'</div><script>window._tbSb=()=>({auth:{getSession:async()=>({data:{session:{user:{id:"synthetic"},access_token:"fake-session"}}})}})</script><script src="/mcp-connection-settings.js" defer></script>'}));
 await page.route(root+'/mcp-connection-settings.js',r=>r.fulfill({contentType:'application/javascript; charset=utf-8',body:js}));
 await page.route(root+'/mcp-auth/connections',r=>{requests++;expect(r.request().headers().authorization).toBe('Bearer fake-session');return r.fulfill({json:grants});});
 await page.goto(root+'/');await expect(page.locator('#tb-mcp-connection-status')).toContainText('Non connecté');await expect(page.locator('#tb-mcp-connection-actions')).toBeHidden();
 grants=[{client_id:'travelbudget-chatgpt',scope:'finance:read',expires_at:'2099-01-01'}];await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(page.locator('#tb-mcp-connection-status')).toContainText('Lecture seule');
 grants=[...grants,{client_id:'whatsleft-chatgpt',scope:'finance:read finance:write',expires_at:'2099-01-01'}];await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(page.locator('#tb-mcp-connection-status')).toContainText('Lecture et écriture (pilote)');await expect(page.locator('#tb-mcp-connection-actions')).toBeVisible();await expect(page.locator('#tb-mcp-manage-access')).toHaveAttribute('href','https://mcp-pilote--stunning-dieffenbachia-2b2ed0.netlify.app/connect-chatgpt.html');
 expect(requests).toBeGreaterThan(2);expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
});
