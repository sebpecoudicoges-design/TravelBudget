(() => {
  const url = new URL(location.href);
  if (!url.searchParams.has('freeze')) {
    url.searchParams.set('freeze','1');
    history.replaceState(null,'',url);
  }
  const owner = 'test-local-compte', trip = 'test-local-voyage';
  const tx = { id:'versement-demo',user_id:owner,travel_id:trip,date_start:'2026-06-02',date_end:'2026-06-02',
    dateStart:'2026-06-02',dateEnd:'2026-06-02',pay_now:true,out_of_budget:true,amount:100,currency:'AUD',
    wallet_id:'wallet-demo',type:'expense',category:'Placement',label:'Versement Rest fictif' };
  const samples = {
    transactions:[tx],
    wallets:[{id:'wallet-demo',user_id:owner,travel_id:trip,name:'Wallet fictif',currency:'AUD',balance:1000}],
    assets:[{id:'car-demo',user_id:owner,travel_id:trip,name:'Toyota · exemple fictif',asset_type:'car',status:'active',
      currency:'AUD',purchase_value:3250,residual_value:3000,depreciation_months:6,budget_day:14,purchase_date:'2026-05-14'}, {id:'camera-demo',user_id:owner,travel_id:trip,name:'Appareil photo · exemple fictif',asset_type:'equipment',status:'active',currency:'EUR',purchase_value:600,residual_value:250,depreciation_months:24,budget_day:14,purchase_date:'2026-05-14'}],
    asset_owners:[
      {id:'owner-demo',asset_id:'car-demo',user_id:owner,display_name:'Moi',ownership_percent:0,is_me:true},
      {id:'other-demo',asset_id:'car-demo',display_name:'Autre propriétaire',ownership_percent:100},
      {id:'owner-camera-demo',asset_id:'camera-demo',user_id:owner,display_name:'Moi',ownership_percent:100,is_me:true},
    ],
    asset_ownership_events:[{id:'sale-demo',asset_id:'car-demo',from_owner_id:'owner-demo',to_owner_id:'other-demo',
      event_type:'sell_share',event_date:'2026-11-14',percent:50,amount:1500,currency:'AUD'}],
    financial_portfolios:[{user_id:owner,revision:1,entries:[{id:'rest-demo',label:'Rest Super · exemple fictif',type:'retirement',currency:'AUD',
      opening:{date:'2026-06-01',cents:200000},withdrawal:{eligibleFrom:'2027-05-09',taxBps:6500,taxableShareBps:10000},movements:[
        {id:'employer-demo',date:'2026-06-02',kind:'employer',cents:30000},
        {id:'transfer-demo',date:'2026-06-02',kind:'wallet-in',cents:10000,txId:tx.id},
        {id:'fees-demo',date:'2026-06-03',kind:'fees',cents:-1500},
        {id:'value-demo',date:'2026-06-04',kind:'snapshot',cents:245000},
      ]}]}],
  };
  if (url.searchParams.get('reprise') === '1') {
    const asset = {user_id:owner,travel_id:trip,name:'Ancien placement fictif',asset_type:'equipment',status:'active',
      currency:'AUD',purchase_value:2400,residual_value:2400,depreciation_months:12,purchase_date:'2026-05-14',include_in_budget:false};
    samples.assets.push({...asset,id:'legacy-investment-demo'}, {...asset,id:'homonym-demo',purchase_value:110,residual_value:110});
    samples.asset_owners.push({id:'legacy-owner-demo',asset_id:'legacy-investment-demo',user_id:owner,display_name:'Moi',ownership_percent:35,is_me:true});
  }
  // All reads and writes stay inside this preview. Only its demo portfolio persists.
  try { const saved = localStorage.getItem('tb-local-demo-financial-withdrawal'); if (saved) samples.financial_portfolios = JSON.parse(saved); } catch {}
  function from(table) {
    const rows = samples[table] ||= [];
    const filters = [];
    let write, insert, bounds;
    const q = {
      select(){return q;}, or(){return q;}, eq(k,v){filters.push(r=>r[k]===v);return q;},
      neq(k,v){filters.push(r=>r[k]!==v);return q;}, in(k,v){filters.push(r=>v.includes(r[k]));return q;},
      order(){return q;}, limit(n){bounds=[0,n];return q;}, range(a,b){bounds=[a,b+1];return q;},
      insert(v){if(table!=='financial_portfolios')return q;write=v;insert=true;return q;},
      update(v){if(table!=='financial_portfolios')return q;write=v;return q;},
      run(){
        let data=rows.filter(r=>filters.every(f=>f(r)));
        if(write){
          if(insert){if(rows.some(r=>r.user_id===write.user_id))return {error:{code:'23505'}}; rows.push(write);data=[write];}
          else if(data.length)Object.assign(data[0],write);
          localStorage.setItem('tb-local-demo-financial-withdrawal',JSON.stringify(rows));
        }
        return {data:bounds?data.slice(...bounds):data};
      },
      then(resolve){resolve(q.run());},
      async maybeSingle(){const r=q.run();return r.error?r:{data:r.data[0]||null};},
      async single(){return q.maybeSingle();},
    };
    return q;
  }
  const localFetch = window.fetch.bind(window);
  window.fetch = (input, options) => {
    const request = new URL(typeof input === 'string' ? input : input.url, location.href);
    if (request.origin === location.origin) return localFetch(input, options);
    const fixture = request.hostname === 'api.frankfurter.dev'
      && request.searchParams.get('base') === 'AUD' && request.searchParams.get('quotes') === 'EUR';
    const rows = fixture ? [['2026-06-01',0.6],['2026-06-02',0.6],['2026-06-03',0.6],['2026-06-04',0.62],
      [new Date().toISOString().slice(0,10),0.625]].map(([date,rate])=>({date,rate,base:'AUD',quote:'EUR'})) : [];
    return Promise.resolve(new Response(JSON.stringify(rows), {headers:{'Content-Type':'application/json'}}));
  };
  window.__tbDemoClient = { from, rpc:async()=>({data:[]}), auth:{
    getSession:async()=>({data:{session:null}}), getUser:async()=>({data:{user:{id:owner}}}),
    onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),
  } };
  function start(){
    if(!window.__tbBootReady||!window.__TB_BOOT_COMPLETED__||!window.showView){setTimeout(start,50);return;}
    window.sbUser={id:owner};window.sbRole='admin';window.sb=window.__tbDemoClient;
    window.tbIsOfflineMode=()=>false;
    window.tbFxGetManualRates=()=>({AUD:{rate:1.6,asOf:new Date().toISOString().slice(0,10)}});
    window.tbSetLang('fr');
    Object.assign(window.state,{user:{baseCurrency:url.searchParams.get('base') === 'AUD' ? 'AUD' : 'EUR'},activeTravelId:trip,travels:[{id:trip,name:'Voyage fictif'}],
      period:{id:'demo-period',travel_id:trip,baseCurrency:'AUD',dailyBudgetBase:60,start:'2026-05-01',end:'2026-12-31'},
      wallets:samples.wallets,transactions:samples.transactions});
    if (typeof window.showAuth === 'function') window.showAuth(false);
    document.querySelector('#auth-overlay').style.display='none';
    document.body.classList.remove('tb-auth-visible');
    const root=document.querySelector('#app-root');root.style.display='block';root.setAttribute('data-tb-nav-ready','');
    window.showView(url.searchParams.get('vue') === 'compta' ? 'accounting' : 'assets');
    document.getElementById('tb-preview-banner').hidden=false;
  }
  window.addEventListener('DOMContentLoaded',start,{once:true});
})();
