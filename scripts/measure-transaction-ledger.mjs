import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import {fixtureTables,fixtureUser,installConnectedFixture} from './fixtures/connectedStartup.mjs';
// Run from the repository root after building the baseline and candidate:
// node scripts/measure-transaction-ledger.mjs /path/to/baseline-dist dist [report.json]
// PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH optionally pins a local Chromium binary.
const [baseArg, afterArg, report = 'test-results/transaction-ledger.json'] = process.argv.slice(2);
if (!baseArg || !afterArg) throw new Error('Provide the baseline and candidate dist directories');
const base=path.resolve(baseArg), after=path.resolve(afterArg);
for (const dir of [base, after]) assert.ok(fs.existsSync(path.join(dir,'index.html')), 'Build the compared versions before measuring');
let root=base;
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{
  const n=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/$/,'/index.html');
  const p=path.resolve(root,'.'+n);
  if(!p.startsWith(root+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile())return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':types[path.extname(p)]||'application/octet-stream','Cache-Control':'no-store'});
  fs.createReadStream(p).pipe(res);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
const results=[];
try{
 browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined});
 for(const [round,variant] of ['before','after','after','before','before','after'].entries()){
  root=variant==='before'?base:after;
  const context=await browser.newContext({viewport:{width:390,height:850},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const page=await context.newPage();
  const tables={...fixtureTables,transaction_documents:[]};
  const fixture=await installConnectedFixture(page,origin,{tables:{...tables,inbox_items:[]}});
  await page.route(url => url.origin==='https://obznbrzarhvmlbprcfie.supabase.co' && ['/rest/v1/rpc/trip_pilot_notices_v1','/rest/v1/rpc/list_my_announcements'].includes(url.pathname),route=>route.fulfill({json:[]}));
  await page.addInitScript(user=>{
    localStorage.setItem('tb_lang_v1','fr');
    localStorage.setItem('travelbudget_guided_tour_done_v2_'+user,'1');
  },fixtureUser);
  const cdp=await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:40,downloadThroughput:1250000,uploadThroughput:625000});
  await page.goto(origin,{waitUntil:'domcontentloaded',timeout:40000});
  await page.waitForFunction(()=>window.__TB_BOOT_COMPLETED__===true&&!window.__TB_AUTH_TRANSITION_ACTIVE__&&window.state?.transactions?.length===1200,null,{timeout:40000});
  await page.locator('#view-dashboard').waitFor();
  const cold=await page.evaluate(()=>({dataMs:performance.now(),fcp:performance.getEntriesByName('first-contentful-paint')[0]?.startTime}));
  await page.locator('#tb-mobile-nav-toggle').click({timeout:10000});
  await page.locator('#tab-transactions').click({timeout:10000});
  await page.waitForFunction(()=>Boolean(document.getElementById('tb-transaction-ledger-css')?.sheet));
  const metrics=await page.evaluate(async()=>{
    const q=document.getElementById('f-q');
    const read=()=>Array.from(document.querySelectorAll('#tx-list [data-tx-id]')).map(e=>[e.getAttribute('data-tx-id'),e.querySelector('.tx-amount')?.textContent]);
    const initial=read();
    const runs=[];
    q.focus();
    for(const value of ['Synthetic','Synthetic expense 11','Synthetic expense','']){
      const t=performance.now();
      q.value=value;
      q.dispatchEvent(new Event('input',{bubbles:true}));
      const syncMs=performance.now()-t;
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      runs.push({value,syncMs,frameMs:performance.now()-t,count:document.querySelectorAll('#tx-list [data-tx-id]').length,focused:document.activeElement===q});
    }
    return {initial,runs,final:read()};
  });
  assert.equal(metrics.initial.length,1200);
  assert.ok(metrics.runs.every(x=>x.focused));
  assert.equal(metrics.runs[1].count,111);
  assert.deepEqual(metrics.initial,metrics.final);
  const target=page.locator('[data-tx-id="synthetic-tx-27"]');
  const edit=target.locator('button[onclick*="openTxEditModal"]');
  await edit.click({timeout:8000});
  const modal=page.locator('#tb-transaction-modal');
  await modal.waitFor({timeout:8000});
  assert.match(await modal.locator('#m-label').inputValue({timeout:8000}),/Synthetic expense 27/);
  await page.keyboard.press('Escape');
  const hash=(await import('node:crypto')).createHash('sha256').update(JSON.stringify(metrics.initial)).digest('hex');
  const requestsByPath = Object.create(null);
  for (const call of fixture.calls) requestsByPath[call.path] = (requestsByPath[call.path] || 0) + 1;
  assert.deepEqual(fixture.failures, [], 'A missing synthetic response invalidates comparison');
  results.push({variant,round,cold,hash,runs:metrics.runs,requestCount:fixture.calls.length,requestsByPath});
  console.log(JSON.stringify(results.at(-1)));
  await context.close();
 }
 assert.equal(new Set(results.map(r=>r.hash)).size,1,'The complete list, order and amounts must stay identical');
}finally{
 fs.mkdirSync(path.dirname(report),{recursive:true});
 fs.writeFileSync(report,JSON.stringify(results,null,2));
 await browser?.close();
 await new Promise(resolve=>server.close(resolve));
}
