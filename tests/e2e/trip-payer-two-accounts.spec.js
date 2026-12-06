import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadWalletRpc } from '../../supabase/review/trip-payer/load-wallet-rpc.mjs';
import { fixtureTables, fixtureTime, projectOrigin, installConnectedFixture, fixtureResponse } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers:'block',timezoneId:'UTC',locale:'fr-FR' });
const b='00000000-0000-0000-0000-000000000002';
const t='10000000-0000-0000-0000-000000000001';
const ma='20000000-0000-0000-0000-000000000001';
const mb='20000000-0000-0000-0000-000000000002';
const a='00000000-0000-0000-0000-000000000001';
const baseDir='supabase/review/trip-payer/';
const day=fixtureTime.slice(0,10);
const constAt='2026-10-01T00:00:00Z';
const payerWallet='55555555-5555-4555-8555-555555555555';
const wallet=fixtureTables.wallets[0].id, period=fixtureTables.periods[0].id, travel=fixtureTables.travels[0].id;

test('Partage V2: author creates, payer alone receives, refuse then post one payment and one budget share on confirmation', async ({ browser,baseURL }) => {
  test.skip(!process.env.PGLITE_MODULE,'PGlite binary fixture required');
  test.setTimeout(100000);
  const { PGlite }=await import(process.env.PGLITE_MODULE);
  const db=new PGlite();
  const contexts=[];
  // Serialise local test identities; the client can never set a DB identity in this fixture.
  let chain=Promise.resolve();
  function as(uid,sql,args=[]){
    const job=chain.then(()=>db.transaction(async tx=>{
      await tx.query("select set_config('fixture.user',$1,true)",[uid]);
      return (await tx.query(sql,args)).rows;
    }));
    chain=job.catch(()=>{});
    return job;
  }
  try {
    for(const f of [baseDir+'fixture.sql',baseDir+'bridge-fixture.sql',baseDir+'decision.candidate.sql',
      'docs/audit/f2-f7/atomic-third-party.candidate.sql',baseDir+'bridge.candidate.sql','supabase/review/trip-disputes/dispute.candidate.sql']) {
      await db.exec(await readFile(resolve(f),'utf8'));
      if(f.endsWith('/bridge-fixture.sql')){
        await loadWalletRpc(db);
        await db.exec(`
          alter table auth.users add column email text, add column created_at timestamptz default now();
          alter table trip_members add column name text not null default 'Compte de test',add column email text;
          alter table trip_expenses add column created_at timestamptz not null default now();
          alter table trip_expense_shares add column id uuid default gen_random_uuid(),add column trip_id uuid references trip_groups,
            add column user_id uuid,add column created_at timestamptz not null default now();
          alter table inbox_items add column travel_id uuid,add column source_from text,add column error_message text;
        `);
        await db.exec(await readFile(resolve(baseDir+'hosted-rpcs.snapshot.sql'),'utf8'));
      }
    }
    await db.exec(`create role service_role;
      alter table auth.users add column banned_until timestamptz, add column email_confirmed_at timestamptz;
      create table trip_invites(token text primary key,trip_id uuid,member_id uuid,created_by uuid,expires_at timestamptz,used_at timestamptz);`);
    await db.exec(await readFile(resolve('supabase/migrations/20261206060000_trip_pilot_notices.sql'),'utf8'));
    await db.exec(await readFile(resolve('supabase/migrations/20261206061500_trip_own_display_name.sql'),'utf8'));
    await db.exec("update trip_dispute_private.settings set accepting_new=true;");
    await db.query("insert into wallets values($1,$2,'NZD',false,$3,$4)",[wallet,a,period,travel]);
    await db.query("insert into wallets values($1,$2,'AUD',false,$3,$4)",[payerWallet,b,period,travel]);
    await db.query("insert into periods values($1,$2,$3,'NZD','2026-10-23','2026-10-25')",[period,a,travel]);
    await db.exec('update trip_offline_pilot_private.settings set accepting_new=true; update trip_payer_review_private.bridge_config set accepting_new=true;');
    await db.query('insert into trip_offline_pilot_private.accounts values($1)',[a]);
    await db.query('insert into trip_payer_review_private.pilot_accounts values($1),($2)',[a,b]);
    await db.query("update trip_groups set name='Pilote Partage' where id=$1",[t]);
    await db.query('delete from trip_participants where auth_user_id not in($1,$2)',[a,b]);
    await db.query("update auth.users set email='pilot-invite@example.test',email_confirmed_at=now() where id=$1",[b]);
    await db.query("update trip_members set auth_user_id=null,email='pilot-invite@example.test' where id=$1",[mb]);
    await db.query("insert into trip_invites values('synthetic-token',$1,$2,$3,now()+interval '1 day',null)",[t,mb,a]);
    expect((await db.query("select kind,user_id from claim_trip_pilot_push_v1()")).rows).toEqual([{kind:'invitation',user_id:b}]);
    async function open(uid){
      const transfer = o => ({...o,user_id:uid});
      const account={id:uid,email:uid===a?(process.env.PILOT_AUTHOR_EMAIL || 'alice@example.invalid'):(process.env.PILOT_PAYER_EMAIL || 'bob@example.invalid')};
      const tables={
        ...structuredClone(fixtureTables), transactions:[],
        profiles:[{...fixtureTables.profiles[0],id:uid,email:account.email,role:uid===a?'admin':'member'}],
        settings:[{...transfer(fixtureTables.settings[0]),base_currency:'NZD'}],
        travels:[{...transfer(fixtureTables.travels[0]),base_currency:'NZD'}],
        periods:[{...transfer(fixtureTables.periods[0]),base_currency:'NZD',start_date:'2026-10-23',end_date:'2026-10-25',eur_base_rate:1.8,daily_budget_base:150}],
        budget_segments:[{...transfer(fixtureTables.budget_segments[0]),base_currency:'NZD',start_date:'2026-10-23',end_date:'2026-10-25',eur_base_rate_fixed:1.8,daily_budget_base:150}],
        wallets:[{...transfer(fixtureTables.wallets[0]),id:uid===b?payerWallet:wallet,name:uid===b?'Carte AUD chargée':'Carte voyage',currency:uid===b?'AUD':'NZD',balance:300}],
        categories:[{...transfer(fixtureTables.categories[0]),name:'Repas',color:'#e77d54',icon:'🍽️'}],
        fx_manual_rates:[{user_id:uid,base_currency:'EUR',currency:'NZD',rate_to_eur:1.8,as_of:day},{user_id:uid,base_currency:'EUR',currency:'AUD',rate_to_eur:2,as_of:day}],
        trip_groups:[{id:t,name:'Pilote Partage',base_currency:'AUD',user_id:a}],
        trip_participants:[{id:uid,trip_id:t,auth_user_id:uid,role:uid===a?'owner':'member'}],
        trip_members:[{id:ma,trip_id:t,name:'Alice',auth_user_id:a,user_id:a,created_at:constAt},{id:mb,trip_id:t,name:'Bob',auth_user_id:b,user_id:b,created_at:constAt}],
        trip_settlement_events:[],trip_expense_documents:[],trip_settlements:[],trip_payer_approvals:[],
        v_wallet_balances:[],budget_segment_budget_reference_override:[],v_country_budget_reference_latest:[],travel_budget_reference_profile:[],v_transaction_analytic_expenses:[],fx_rates:[],
      };
      const context=await browser.newContext({serviceWorkers:'block',locale:'fr-FR',viewport:uid===b?{width:390,height:844}:{width:1440,height:1000}});
      contexts.push(context);
      const page=await context.newPage();
      page.setDefaultTimeout(9000);
      await installConnectedFixture(page,baseURL,{tables,account});
      await page.routeWebSocket(u=>u.origin===baseURL.replace('http','ws'),ws=>ws.connectToServer());
      await page.addInitScript(user=>localStorage.setItem('travelbudget_guided_tour_done_v2_'+user,'1'),uid);
      const lostReceipts=new Set();
      const errors=[];
      await page.route(u=>u.origin===projectOrigin,async route=>{
        const req=route.request(), url=new URL(req.url()), path=url.pathname, method=req.method();
        const table=path.split('/').at(-1);
        const json=body=>route.fulfill({json:body});
        const d=['POST','PATCH'].includes(method)?req.postDataJSON():null;
        try {
          switch (table) {
            case 'trip_web_pilot_available_v2': return json((await as(uid,'select trip_web_pilot_available_v2($1) as enabled',[d.p_trip_id]))[0].enabled);
            case 'trip_reserve_offline_budget_pilot_v1': return json((await as(uid,'select trip_reserve_offline_budget_pilot_v1($1) as value',[d.p_device_id]))[0].value);
            case 'trip_create_payer_decision_expense_v2': return json(await as(uid,'select * from trip_create_payer_decision_expense_v2($1,$2,$3,$4)',[d.p_trip_id,d.p_request_id,d.p_wallet_id,JSON.stringify(d.p_payload)]));
            case 'trip_rename_own_member_v1': return json((await as(uid,'select trip_rename_own_member_v1($1,$2,$3) as value',[d.p_trip_id,d.p_member_id,d.p_name]))[0].value);
            case 'trip_pilot_notices_v1': return json(await as(uid,'select * from trip_pilot_notices_v1()'));
            case 'trip_share_disputes_v1': return json(await as(uid,'select * from trip_share_disputes_v1($1,$2)',[d.p_trip_id,d.p_expense_id]));
            case 'trip_open_share_dispute_v1': return json((await as(uid,'select trip_open_share_dispute_v1($1,$2,$3) as value',[d.p_expense_id,d.p_request_id,d.p_reason]))[0].value);
            case 'trip_reply_share_dispute_v1': return json((await as(uid,'select trip_reply_share_dispute_v1($1,$2,$3) as value',[d.p_case_id,d.p_response_id,d.p_action]))[0].value);
            case 'trip_payer_statuses_v2': return json(await as(uid,'select * from trip_payer_statuses_v2($1)',[d.p_trip_id]));
            case 'trip_decide_payer_request_v2': {
              const rows=await as(uid,'select trip_decide_payer_request_v2($1,$2,$3,$4) as value',[d.p_inbox_id,d.p_request_id,d.p_accept,d.p_wallet_id]);
              if (!lostReceipts.has(d.p_accept)) { lostReceipts.add(d.p_accept); return route.abort('connectionreset'); }
              return json(rows[0].value);
            }
            case 'trip_pending_invites_for_current_user':
              return json(uid===b ? await as(b,"select token,trip_id,member_id,'Pilote Partage' as trip_name,'Alice' as inviter_name,'Bob' as member_name,'member' as role from trip_invites where used_at is null") : []);
            case 'accept_trip_invite':
              if (uid!==b || d.p_token!=='synthetic-token') throw Error('Unexpected invite acceptance');
              await db.transaction(async tx => {
                await tx.query("update trip_invites set used_at=now() where token='synthetic-token'");
                await tx.query("update trip_members set auth_user_id=$1 where id=$2",[b,mb]);
              });
              return json([{trip_id:t,member_id:mb,role:'member'}]);
            case 'list_my_announcements':
            case 'trip_joined_notices_v1': return json([]);
            case 'bind_trip_member_to_auth':
            case 'trip_bind_member_to_auth':
            case 'app_error_logs': return route.fulfill({status:204});
            case 'fx-latest': if(method==='POST') return json({base:'EUR',date:day,rates:{EUR:1,NZD:1.8,AUD:2}}); break;
          }
          if(method!=='GET' && method!=='HEAD') throw Error('Unexpected fixture write '+path);
          let rows;
          if(table==='trip_members') rows=await as(uid,'select * from trip_members where trip_id=$1',[t]);
          if(table==='inbox_items') rows=await as(uid,'select * from inbox_items where user_id=$1',[uid]);
          if(table==='trip_expenses') rows=await as(uid,'select *, $1::date as date,$2::timestamptz as created_at from trip_expenses',[day,constAt]);
          if(table==='trip_expense_shares') rows=await as(uid,"select (s.expense_id::text||s.member_id::text) as id,s.* from trip_expense_shares s");
          if(table==='trip_expense_budget_links') rows=await as(uid,'select * from trip_expense_budget_links');
          if(table==='transactions') rows=await as(uid,'select * from transactions where user_id=$1',[uid]);
          if(rows) return json(fixtureResponse(req.url(),method,req.headers(),{[table]:rows},account));
          if(path.startsWith('/rest/v1/') && !path.includes('/rpc/') && !Object.hasOwn(tables,table)) return json([]);
          return route.fallback();
        } catch(e) {
          errors.push({table,error:e.message}); console.warn('Fixture route',table,e.message);
          return route.fulfill({status:400,json:{code:e.code||'FIXTURE',message:e.message}});
        }
      });
      await page.goto(baseURL+'/');
      await expect(page.locator('#wallets-container [data-wallet-id="'+(uid===b?payerWallet:wallet)+'"] .tb-wallet-card-main p strong').first()).toHaveText(/^300[,.]00/);
      return {page,errors};
    }
    const author=await open(a), payer=await open(b);
    const navigate=async(page,key)=>{
      if (key === 'inbox') {
        await page.evaluate(async () => {
          await window.tbLoadLegacyDomain('inbox');
          await window.renderInbox();
          document.querySelector('#view-inbox').classList.remove('hidden');
        });
      } else {
        await page.locator('#tab-'+key).click();
        if (key === "trip") await page.evaluate(async () => { await window.tbLoadLegacyDomain("trip"); await window.__tripRefresh({ activeOnly:true }); });
      }
      await expect(page.locator('#view-'+key)).toBeVisible();
    };
    await payer.page.evaluate(async () => {
      await window.tbLoadLegacyDomain('trip');
      await window.renderTrip();
      document.querySelector('#view-trip').classList.remove('hidden');
    });
    await payer.page.locator('[data-accept-pending-invite]').click();
    const joinedName=payer.page.getByRole('dialog',{name:'Changer mon nom'});
    await joinedName.locator('input').fill('Bob à l’arrivée');
    await joinedName.getByRole('button',{name:'Enregistrer'}).click();
    await expect(joinedName).toHaveCount(0);
    expect(await as(b,'select name from trip_members where id=$1',[mb])).toEqual([{name:'Bob à l’arrivée'}]);
    expect((await db.query("select kind,user_id from claim_trip_pilot_push_v1()")).rows).toEqual([{kind:'joined',user_id:a}]);
    await navigate(author.page,'transactions');
    await navigate(author.page,'trip');
    await expect.poll(()=>author.page.evaluate(uid=>JSON.parse(localStorage.getItem('travelbudget_trip_offline_pilot_v1_'+uid)||'{}').permit,a)).toMatch(/^[\da-f-]{36}$/);
    await author.page.locator('button.trip-participant-pill[data-rename-self]').click();
    const rename=author.page.getByRole('dialog',{name:'Changer mon nom'});
    await rename.locator('input').fill('Alice pilote');
    await rename.getByRole('button',{name:'Enregistrer'}).click();
    await expect(rename).toHaveCount(0);
    await expect(author.page.locator('button.trip-participant-pill[data-rename-self]')).toContainText('Alice pilote');
    expect(await as(a,'select name from trip_members where id=$1',[ma])).toEqual([{name:'Alice pilote'}]);
    await author.page.locator('[data-trip-open-add-income]').click();
    await expect(author.page.locator('#trip-exp-kind')).toHaveValue('income');
    await author.page.locator('[data-trip-open-add-exp]').click();
    await expect(author.page.locator('#trip-exp-kind')).toHaveValue('expense');
    // An otherwise eligible share with dates outside the author's budget must
    // give an actionable message, with no ledger write or queued fallback.
    const outside=author.page.locator('#trip-exp-label');
    await outside.fill('Ticket hors période');
    await author.page.locator('#trip-exp-amount').fill('60');
    await author.page.locator('#trip-exp-paidby').selectOption(mb);
    await author.page.locator('#trip-exp-currency').selectOption('AUD');
    await author.page.locator('#trip-exp-date').fill('2026-10-26');
    await author.page.locator('#trip-exp-budget-start').fill('2026-10-26');
    await author.page.locator('#trip-exp-budget-end').fill('2026-10-26');
    await author.page.locator('#trip-add-exp').click();
    await expect(author.page.getByText(/comprises dans la période active/)).toBeVisible();
    expect(await as(a,'select id from trip_expenses')).toEqual([]);
    expect(await author.page.evaluate(()=>window.tbOfflineQueuePending())).toEqual([]);
    await author.page.locator('#trip-exp-date').fill(day);
    await author.page.locator('#trip-exp-budget-start').fill(day);
    await author.page.locator('#trip-exp-budget-end').fill(day);
    const readQueue=()=>author.page.evaluate(()=>window.tbOfflineQueuePending());
    const draft=async (label,offline)=>{
      await expect.poll(()=>author.page.evaluate(uid=>JSON.parse(localStorage.getItem('travelbudget_trip_offline_pilot_v1_'+uid)||'{}').permit,a)).toMatch(/^[\da-f-]{36}$/);
      const field=author.page.locator('#trip-exp-label');
      if(!await field.isVisible()) await author.page.locator('[data-trip-open-add-exp]:visible').first().click();
      await field.fill(label);
      await author.page.locator('#trip-exp-amount').fill('60');
      await author.page.locator('#trip-exp-paidby').selectOption(mb);
      await author.page.locator('#trip-exp-currency').selectOption('AUD');
      await author.page.locator('#trip-exp-category').selectOption('Repas');
      await author.page.evaluate(value=>{window.tbShouldUseOfflineMode=async()=>value;},offline);
      await author.page.locator('#trip-add-exp').click();
      if(offline){
        await expect.poll(async()=> (await readQueue())[0]?.kind).toBe('trip.expense.create_payer_v2');
        await author.page.evaluate(()=>{window.tbShouldUseOfflineMode=async()=>false;});
        expect(await author.page.evaluate(()=>window.tbOfflineQueueSync('manual'))).toMatchObject({synced:1,failed:0});
      }
      await expect.poll(()=>as(a,'select id from trip_expenses where label=$1',[label])).toHaveLength(1);
      await expect.poll(readQueue).toHaveLength(0);
    };
    payer.page.on('dialog',d=>d.accept());
    let confirmedExpenseId;
    let expectedPayerRows;
    const payerRows=()=>as(b,'select amount,pay_now,affects_budget,is_internal,wallet_id from transactions where user_id=$1 order by pay_now desc',[b]);
    for(const action of ['decline','confirm']){
      const label=action==='decline'?'Ticket à refuser':'Ticket à confirmer';
      await draft(label,action==='decline');
      const [[row],[movement]]=await Promise.all([as(a,'select * from trip_expenses where label=$1',[label]),
        as(a,'select amount,pay_now from transactions where user_id=$1',[a])]);
      expect(movement).toMatchObject({amount:'27.00',pay_now:false});
      expect(await as(a,"select id from inbox_items where target_id=$1 and status='pending' and user_id=$2",[row.id,a])).toHaveLength(0);
      await navigate(author.page,'trip');
      await author.page.locator('#trip-tab-history').click();
      await expect(author.page.locator('[data-trip-expense-row="'+row.id+'"]')).toContainText('En attente du payeur');
      await navigate(payer.page,'inbox');
      const card=payer.page.locator('.tb-inbox-card').filter({hasText:label});
      await expect(card).toContainText('Paiement à confirmer');
      await expect(card).toContainText('60');

      if(action==='confirm') await card.locator('[data-trip-payer-wallet]').selectOption(payerWallet);
      await card.locator('[data-inbox-action="trip-decision-'+action+'"]').click();
      if(action==='decline'){
        // The DB committed despite an intentionally lost browser response.
        await expect.poll(()=>as(a,'select id from trip_expenses where id=$1',[row.id])).toHaveLength(0);
        await card.locator('[data-inbox-action="trip-decision-decline"]').click();
        await expect(card).toHaveCount(0);
        expect(await as(a,'select id from transactions where user_id=$1',[a])).toHaveLength(0);
      } else {
        // The first response was lost, so replay the same Wallet and decision.
        await expect.poll(payerRows).toHaveLength(2);
        await card.locator('[data-inbox-action="trip-decision-confirm"]').click();
        await expect(card).toHaveCount(0);
        expect(await as(a,'select amount,pay_now from transactions where user_id=$1',[a])).toEqual([{amount:'27.00',pay_now:false}]);
        expectedPayerRows=[
          {amount:'60',pay_now:true,affects_budget:false,is_internal:false,wallet_id:payerWallet},
          {amount:'30',pay_now:false,affects_budget:true,is_internal:true,wallet_id:payerWallet},
        ];
        expect((await payerRows()).map(row=>({...row,amount:String(Number(row.amount))}))).toEqual(expectedPayerRows);
        await payer.page.reload();
        await expect(payer.page.locator('#wallets-container [data-wallet-id="'+payerWallet+'"] .tb-wallet-card-main p strong').first()).toHaveText(/^240[,.]00/);
        const eligibleBudget = page => page.evaluate(()=>window.state.transactions
          .filter(tx=>window.tbTxAffectsBudget(tx)).map(tx=>({amount:Number(tx.amount),currency:tx.currency})));
        await expect.poll(()=>eligibleBudget(payer.page)).toEqual([{amount:30,currency:'AUD'}]);
        await author.page.reload();
        await expect(author.page.locator('#wallets-container [data-wallet-id="'+wallet+'"] .tb-wallet-card-main p strong').first()).toHaveText(/^300[,.]00/);
        await expect.poll(()=>eligibleBudget(author.page)).toEqual([{amount:27,currency:'NZD'}]);
        await navigate(author.page,'trip');
      }
      await author.page.evaluate(async () => { await window.__tripRefresh({activeOnly:true}); });
      await author.page.locator('#trip-tab-history').click();
      const visibleExpense=author.page.locator('[data-trip-expense-row="'+row.id+'"]');
      if (action==='decline') await expect(visibleExpense).toHaveCount(0);
      else {
        confirmedExpenseId=row.id;
        await expect(visibleExpense).toContainText(label);
        await expect(visibleExpense).not.toContainText('En attente du payeur');
      }
    }
    const authorRow=author.page.locator('[data-trip-expense-row="'+confirmedExpenseId+'"]');
    await authorRow.locator('[data-exp-detail]').click();
    const authorDispute=author.page.locator('.tb-trip-dispute');
    await authorDispute.locator('textarea').fill('Ma part de transport est à vérifier.');
    await authorDispute.getByRole('button',{name:'Contester ma part'}).click();
    await expect(authorDispute).toContainText('En discussion');
    expect((await as(b,'select kind from trip_pilot_notices_v1()')).map(r=>r.kind)).toContain('dispute_open');
    expect((await as(a,'select kind from trip_pilot_notices_v1()')).map(r=>r.kind)).not.toContain('dispute_open');

    // Open the same accessible Partage route in the narrower second window.
    await payer.page.evaluate(async () => {
      await window.tbLoadLegacyDomain('trip');
      await window.renderTrip();
      document.querySelector('#view-trip').classList.remove('hidden');
    });
    await payer.page.locator('#trip-tab-history').click();
    const payerRow=payer.page.locator('[data-trip-expense-row="'+confirmedExpenseId+'"]');
    await expect(payerRow).toContainText('Contestation');
    await expect(payer.page.locator('button.trip-participant-pill[data-rename-self]')).toHaveCount(1);
    expect(await as(b,'select trip_rename_own_member_v1($1,$2,$3) as ok',[t,ma,'Wrong'])).toEqual([{ok:false}]);
    expect(await as(b,'select trip_rename_own_member_v1($1,$2,$3) as ok',[t,mb,'Bob pilote'])).toEqual([{ok:true}]);
    await expect(payerRow.locator('.trip-badge--dispute')).toBeVisible();
    await expect(payer.page.locator('.trip-link-audit-card')).toHaveCount(0);
    await payer.page.locator('#tb-notification-button').click();
    await expect(payer.page.locator('#tb-notification-panel')).toContainText('Une part a été contestée');
    await payerRow.locator('[data-exp-detail]').click();
    const payerDispute=payer.page.locator('.tb-trip-dispute');
    await expect(payerDispute).toContainText('Ma part de transport est à vérifier.');
    await payerDispute.getByRole('button',{name:'Accepter la correction'}).click();
    await expect(payerDispute).toContainText('Correction acceptée, à faire');
    await expect(payerDispute).toContainText('Fais la correction manuellement');
    await payerDispute.getByRole('button',{name:'Marquer comme effectuée'}).click();
    await expect(payerDispute).toContainText('Correction déclarée effectuée');
    expect((await as(a,'select kind from trip_pilot_notices_v1()')).map(r=>r.kind)).toEqual(expect.arrayContaining(['dispute_agree','dispute_complete']));
    expect((await as('00000000-0000-0000-0000-000000000003','select kind from trip_pilot_notices_v1()'))).toEqual([]);
    await as(a,'select trip_report_own_link_issue_v1($1)',[t]);
    await as(b,'select trip_report_own_link_issue_v1($1)',[t]);
    expect((await db.query("select 1 from trip_notice_private.events where kind='link_issue'")).rows).toEqual([]);
    expect((await db.query("select has_function_privilege('authenticated','claim_trip_pilot_push_v1()','execute') as allowed")).rows).toEqual([{allowed:false}]);
    const pushed = (await db.query("select * from claim_trip_pilot_push_v1()")).rows;
    expect(pushed).toEqual(expect.arrayContaining([
      expect.objectContaining({kind:'dispute_open',user_id:b}),
      expect.objectContaining({kind:'dispute_complete',user_id:a}),
    ]));
    const nextBatch = (await db.query("select * from claim_trip_pilot_push_v1()")).rows;
    expect(nextBatch.some(r=>pushed.some(p=>p.id===r.id))).toBe(false);
    expect(await as(a,'select count(*)::int as n from trip_expenses where id=$1',[confirmedExpenseId])).toEqual([{n:1}]);
    expect(await as(a,'select amount,pay_now from transactions where user_id=$1',[a])).toEqual([{amount:'27.00',pay_now:false}]);
    expect((await payerRows()).map(row=>({...row,amount:String(Number(row.amount))}))).toEqual(expectedPayerRows);

    expect(author.errors).toEqual([]);
    expect(payer.errors).toEqual([]);
  } finally {
    for(const context of contexts) await context.close();
    await db.close();
  }
});
