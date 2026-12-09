import { expect, it, vi } from 'vitest';
import fs from 'node:fs';
import vm from 'node:vm';
const cachePrefix = `travelbudget-pwa-${JSON.parse(fs.readFileSync('package.json','utf8')).version}`;

function worker() {
  const events={}, put=vi.fn(async()=>{}), remove=vi.fn(async()=>true);
  const fetch=vi.fn(async()=>new Response('page'));
  const caches={open:vi.fn(async()=>({put,addAll:async()=>{}})),match:vi.fn(async()=>null),keys:vi.fn(async()=>[`${cachePrefix}-runtime`,`${cachePrefix}-mcp-safe-runtime`,`${cachePrefix}-mcp-safe-static`,`${cachePrefix}-mcp-safe-audit-r1-runtime`,`${cachePrefix}-mcp-safe-audit-r1-static`,`${cachePrefix}-web-login-wallet-r1-runtime`,`${cachePrefix}-web-login-wallet-r1-static`,`${cachePrefix}-web-patrimoine-events-r1-runtime`,`${cachePrefix}-web-patrimoine-events-r1-static`,`${cachePrefix}-web-spanish-localization-r1-runtime`,`${cachePrefix}-web-spanish-localization-r1-static`,`${cachePrefix}-web-whats-left-brand-r1-runtime`,`${cachePrefix}-web-whats-left-brand-r1-static`,`${cachePrefix}-web-wallet-controls-r2-static`,`${cachePrefix}-web-wallet-controls-r2-runtime`,`${cachePrefix}-web-wallet-partage-r3-static`,`${cachePrefix}-web-wallet-partage-r3-runtime`,`${cachePrefix}-web-partage-release-r5-static`,`${cachePrefix}-web-partage-release-r5-runtime`,`${cachePrefix}-web-budget-module-r6-static`,`${cachePrefix}-web-budget-module-r6-runtime`,`${cachePrefix}-web-settings-notifications-r7-static`,`${cachePrefix}-web-settings-notifications-r7-runtime`,`${cachePrefix}-web-wallet-balance-r8-static`,`${cachePrefix}-web-wallet-balance-r8-runtime`,`${cachePrefix}-web-documents-search-r9-static`,`${cachePrefix}-web-documents-search-r9-runtime`,`${cachePrefix}-web-transactions-amount-r10-static`,`${cachePrefix}-web-transactions-amount-r10-runtime`,'travelbudget-pwa-previous-runtime','other-cache']),delete:remove};
  const context=vm.createContext({Request,Response,URL,fetch,caches, self:{location:{origin:'https://budget.example'},addEventListener:(type,fn)=>{events[type]=fn;},clients:{claim:async()=>{}},skipWaiting:async()=>{}}});
  vm.runInContext(fs.readFileSync('public/sw.js','utf8'),context);
  return {events,put,remove,fetch,caches};
}
it('bypasses OAuth, consent and authenticated requests before any cache or navigation handler',()=>{
  const {events,caches,fetch}=worker();
  for(const path of ['/mcp','/mcp-auth/connections','/.well-known/oauth-protected-resource/mcp','/connect-chatgpt.html','/connect-chatgpt.js']) {
    const request=new Request('https://budget.example'+path);
    const respondWith=vi.fn();events.fetch({request,respondWith});expect(respondWith).not.toHaveBeenCalled();
  }
  for(const init of [{headers:{Authorization:'Bearer private'}},{cache:'no-store'}]) {
    const respondWith=vi.fn();events.fetch({request:new Request('https://budget.example/anything',init),respondWith});expect(respondWith).not.toHaveBeenCalled();
  }
  expect(fetch).not.toHaveBeenCalled();expect(caches.match).not.toHaveBeenCalled();
});
it('does not warm up private endpoints through the service worker message API',async()=>{
  const {events,fetch}=worker();let pending;
  events.message({data:{type:'TB_CACHE_URLS',urls:['/mcp-auth/connections','/connect-chatgpt.html','https://cdn.example/script.js']},waitUntil:p=>{pending=p;}});
  await pending;expect(fetch).not.toHaveBeenCalled();
});
it('removes the previous same-version cache on activation',async()=>{
  const {events,remove}=worker();let pending;events.activate({waitUntil:p=>{pending=p;}});await pending;
  expect(remove.mock.calls.map(([name])=>name)).toEqual([`${cachePrefix}-runtime`,`${cachePrefix}-mcp-safe-runtime`,`${cachePrefix}-mcp-safe-static`,`${cachePrefix}-mcp-safe-audit-r1-runtime`,`${cachePrefix}-mcp-safe-audit-r1-static`,`${cachePrefix}-web-login-wallet-r1-runtime`,`${cachePrefix}-web-login-wallet-r1-static`,`${cachePrefix}-web-patrimoine-events-r1-runtime`,`${cachePrefix}-web-patrimoine-events-r1-static`,`${cachePrefix}-web-spanish-localization-r1-runtime`,`${cachePrefix}-web-spanish-localization-r1-static`,`${cachePrefix}-web-whats-left-brand-r1-runtime`,`${cachePrefix}-web-whats-left-brand-r1-static`,`${cachePrefix}-web-wallet-controls-r2-static`,`${cachePrefix}-web-wallet-controls-r2-runtime`,`${cachePrefix}-web-wallet-partage-r3-static`,`${cachePrefix}-web-wallet-partage-r3-runtime`,`${cachePrefix}-web-partage-release-r5-static`,`${cachePrefix}-web-partage-release-r5-runtime`,`${cachePrefix}-web-budget-module-r6-static`,`${cachePrefix}-web-budget-module-r6-runtime`,`${cachePrefix}-web-settings-notifications-r7-static`,`${cachePrefix}-web-settings-notifications-r7-runtime`,`${cachePrefix}-web-wallet-balance-r8-static`,`${cachePrefix}-web-wallet-balance-r8-runtime`,`${cachePrefix}-web-documents-search-r9-static`,`${cachePrefix}-web-documents-search-r9-runtime`,`${cachePrefix}-web-transactions-amount-r10-static`,`${cachePrefix}-web-transactions-amount-r10-runtime`,'travelbudget-pwa-previous-runtime']);
});
it('keeps ancillary navigations from replacing the offline app shell',async()=>{
  const {events,put}=worker();let pending;
  const request={url:'https://budget.example/projet.html',method:'GET',mode:'navigate',headers:new Headers()};
  events.fetch({request,respondWith:p=>{pending=p;}});await pending;expect(put).not.toHaveBeenCalled();
  events.fetch({request:{...request,url:'https://budget.example/index.html'},respondWith:p=>{pending=p;}});await pending;
  expect(put).toHaveBeenCalledWith('/index.html',expect.any(Response));
});
it('does not cache a private response even when its request has no authorization header',async()=>{
  const {events,put,fetch}=worker();let pending;
  fetch.mockResolvedValue(new Response('private',{headers:{'Cache-Control':'private, no-store'}}));
  events.fetch({request:new Request('https://budget.example/new-api'),respondWith:p=>{pending=p;}});await pending;
  expect(put).not.toHaveBeenCalled();
});
