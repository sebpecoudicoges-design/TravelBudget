import { expect, test } from '@playwright/test';
import { createAdminIntakeHandler } from '../../netlify/functions/admin-intake.js';
import { createSubmissionHandler } from '../../netlify/functions/submission-created.js';

const created = '2026-12-04T23:00:00Z';
async function setup(page, role = 'user', width = 390) {
  await page.setViewportSize({width, height: 820});
  await page.route('**/support-ticket-test', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><meta charset="utf-8"><style>.hidden{display:none}</style><nav><button id="tab-help" onclick="showView(\'help\')">Aide</button><button id="tab-support" style="display:none" onclick="showView(\'support\')">Support</button></nav><div id="view-help"><div id="help-root"><div class="form-row"></div></div></div><div id="view-support" class="hidden"><div id="support-admin-root" class="card"></div></div><div id="view-validation" class="hidden">Validation</div>',
  }));
  await page.goto('/support-ticket-test');
  await page.addStyleTag({url:'/src/ui/premium-theme.css'});
  await page.evaluate(role => {
    window.sbUser = {id:'owner'};
    window.sbRole = role;
    window.tbT = key => key;
    window.tbGetLang = () => 'fr';
    window.__errorBus = {get: () => [{type:'auth.error',severity:'error',message:'private trace'}]};
    window.__calls = [];
    window.__tickets = [];
    window.sb = {auth:{getSession:async()=>({data:{session:{access_token:"header.payload.signature"}}})},rpc: async (name, args) => {
      window.__calls.push([name,structuredClone(args)]);
      if (args.p_admin && window.sbRole !== 'admin') return {error:{code:'42501'}};
      if (name === 'support_list_tickets') return {data:window.__tickets.filter(t => !args.p_status || args.p_status === t.status)};
      const ticket = window.__tickets.find(t => t.id === args.p_id);
      if (name === 'support_create_ticket') {
        window.__tickets.push({id:args.p_id,status:'open',summary:args.p_body,diagnostic:args.p_diagnostic,
          created_at:'2026-12-04T23:00:00Z',updated_at:'2026-12-04T23:00:00Z',messages:[{side:'user',body:args.p_body}]});
        return {data:args.p_id};
      }
      if (name === 'support_set_status') ticket.status = args.p_status;
      if (name === 'support_reply') {
        ticket.messages.push({side:args.p_admin?'support':'user',body:args.p_body});
        ticket.status=args.p_admin?'waiting_user':'open';
      }
      return {data:name==='support_read_ticket'?ticket:null};
    }};
  }, role);
  await page.addScriptTag({url:'/legacy/js/31_help_faq.js'});
  await page.addScriptTag({url:'/legacy/js/10_navigation.js'});
  await page.evaluate(() => {window.activeView='help'; window.syncTabsForRole(); window.showView('help');});
}
test('user submits from Help, no diagnostic by default, sees their ticket and not the admin desk',async ({page})=>{
  await setup(page);
  await expect(page.locator('#tab-support')).toBeHidden();
  await page.evaluate(() => window.showView('support'));
  await expect(page.locator('#view-validation')).toBeVisible();
  await expect(page.locator('#view-support')).toBeHidden();
  expect(await page.evaluate(()=>window.__calls)).toHaveLength(0);
  await page.getByRole('button',{name:'Aide',exact:true}).click();
  await page.getByRole('button',{name:'Contacter le support',exact:true}).click();
  const dialog=page.getByRole('dialog');
  await expect(dialog.getByRole('checkbox')).not.toBeChecked();
  await dialog.getByLabel('Ton commentaire').fill('Erreur lors de mon voyage.');
  await dialog.getByRole('button',{name:'Envoyer au support'}).click();
  await expect(dialog.getByRole('status')).toHaveText(/Demande envoyée/);
  const post=await page.evaluate(()=>window.__calls.find(([name])=>name==='support_create_ticket')[1]);
  expect(post.p_diagnostic).toBeNull();
  expect(Object.keys(post).sort()).toEqual(['p_body','p_diagnostic','p_id']);
  await dialog.getByRole('button',{name:'Fermer'}).click();
  await page.getByRole('button',{name:'Mes demandes'}).click();
  await dialog.getByRole('button',{name:'Erreur lors de mon voyage.'}).click();
  await expect(dialog.getByText('Erreur lors de mon voyage.',{exact:true})).toBeVisible();
  await expect(dialog.getByRole('button',{name:'Clôturer'})).toHaveCount(0);
});
test('admin can reply, close and reopen; untrusted text stays plain',async ({page})=>{
  await setup(page,'admin',1280);
  await page.evaluate(created=>window.__tickets.push({id:'00000000-0000-4000-8000-000000000001',status:'open',
    summary:'Une demande',updated_at:created,messages:[{side:'user',created_at:created,body:'<img src=x> Notes'}]}),created);
  await expect(page.getByRole('button',{name:'Gestion du support'})).toHaveCount(0);
  await page.getByRole('button',{name:'Support',exact:true}).click();
  await expect(page.locator('#tab-support')).toHaveAttribute('aria-current','page');
  const dialog=page.locator('#view-support');
  await expect(dialog.getByRole('heading',{name:'Gestion du support'})).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await dialog.getByRole('button',{name:'Une demande'}).click();
  await expect(dialog.getByText('<img src=x> Notes',{exact:true})).toBeVisible();
  await expect(dialog.locator('img')).toHaveCount(0);
  await dialog.getByLabel('Ta réponse').fill('Peux-tu préciser la version ?');
  await dialog.getByRole('button',{name:'Envoyer dans l’app'}).click();
  await expect(dialog.getByText('Peux-tu préciser la version ?', {exact:true})).toBeVisible();
  await expect(dialog.getByText(/En attente de l’utilisateur/).filter({visible:true})).toBeVisible();
  await dialog.getByRole('button',{name:'Clôturer'}).click();
  await expect(dialog.getByRole('button',{name:'Rouvrir'})).toBeVisible();
  await dialog.getByRole('button',{name:'Rouvrir'}).click();
  await expect(dialog.getByRole('button',{name:'Clôturer'})).toBeVisible();
  await page.evaluate(()=>{window.sbRole='user';window.syncTabsForRole()});
  await expect(dialog).toBeHidden();
  await expect(page.locator('#support-admin-root')).toBeEmpty();
});

test('admin can open both separate enrollment lists and return to help tickets', async ({page})=>{
  const rows = new Map(), secret = Buffer.alloc(32, 17);
  const store = {
    set: (key, value, {onlyIfNew}) => { if (!rows.has(key) || !onlyIfNew) rows.set(key,value); },
    get: key => rows.get(key) ?? null,
    list: ({prefix}) => ({blobs:[...rows.keys()].filter(key=>key.startsWith(prefix)).map(key=>({key}))}),
  };
  const open = () => ({ store, secret });
  const receive = createSubmissionHandler(open);
  const admin = createAdminIntakeHandler(url => new URL(url).pathname === '/auth/v1/user'
    ? Response.json({id:'10000000-0000-4000-8000-000000000001'}) : Response.json([{role:'admin'}]), open);
  // Captures the real browser POST without touching an external form account.
  await page.route(/(?:thanks\/|alpha-demande-recue)$/, async route => {
    const req = route.request();
    expect(req.method()).toBe('POST');
    const data = Object.fromEntries(new URLSearchParams(req.postData()));
    const event = new Request('https://preview.example.test/.netlify/functions/submission-created',{
      method:'POST',body:JSON.stringify({payload:{id:data['form-name'],form_name:data['form-name'],
        created_at:new Date().toISOString(),data}}),
    });
    expect((await receive(event)).status).toBe(204);
    await route.fulfill({body:'<h1>QA Accepted</h1>',contentType:'text/html'});
  });
  await page.goto('/whats-left/index.html?source=instagram');
  const waitlist=page.locator('form[name="whats-left-waitlist"]');
  await waitlist.locator('[name="email"]').fill('voyageur@example.test');
  await waitlist.locator('[name="preference"]').selectOption('both');
  await waitlist.locator('[name="source"]').evaluate(input=>{input.value='instagram'});
  await waitlist.locator('[type="submit"]').click();
  await expect(page.getByText('QA Accepted')).toBeVisible();
  await page.goto('/projet.html');
  const alpha=page.locator('form[name="travelbudget-alpha"]');
  await alpha.locator('[name="email"]').fill('testeur@example.test');
  await alpha.locator('[name="language"]').evaluate(input=>{input.value='fr'});
  await alpha.locator('[type="submit"]').click();
  await expect(page.getByText('QA Accepted')).toBeVisible();
  expect(rows.size).toBe(2);
  await setup(page,'admin');
  await page.route('**/.netlify/functions/admin-intake?*',async route=>{
    const req=route.request();
    const res=await admin(new Request(req.url(),{method:req.method(),headers:req.headers()}));
    return route.fulfill({status:res.status,json:await res.json()});
  });
  await page.getByRole('button',{name:'Support',exact:true}).click();
  await page.getByRole('button',{name:'Waitlist What’s Left'}).click();
  await expect(page.getByText('voyageur@example.test',{exact:true})).toBeVisible();
  await expect(page.getByText(/Bêta et lancement · Instagram/)).toBeVisible();
  await page.getByRole('button',{name:'Accès au test Android'}).click();
  await expect(page.getByText('testeur@example.test',{exact:true})).toBeVisible();
  await expect(page.getByText('voyageur@example.test',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Demandes d’aide'}).click();
  await expect(page.getByText('Aucune demande pour ce filtre.')).toBeVisible();
  await expect(page.getByText('testeur@example.test',{exact:true})).toHaveCount(0);
});

test('an opted-in member can send safe error context without a comment', async ({page})=>{
  await setup(page);
  await page.evaluate(()=>{
    window.__errorBus = {get:()=>[{
      type:'supabase.fetch.error', severity:'error', view:'documents', created_at:'2026-12-05T07:00:00Z',
      message:'private-filename.pdf', url:'https://example.test/private-filename.pdf?private',
      technical:{operation:'storage',method:'GET',status:403,duration:220},
    }]};
  });
  await page.getByRole('button',{name:'Contacter le support',exact:true}).click();
  const dialog=page.getByRole('dialog');
  const send=dialog.getByRole('button',{name:'Envoyer au support'});
  await expect(send).toBeDisabled();
  await dialog.getByRole('checkbox').check();
  await expect(dialog.getByLabel('Aperçu du message')).toHaveValue(/documents · storage GET · HTTP 403 · 220 ms/);
  await expect(dialog.getByLabel('Aperçu du message')).not.toHaveValue(/private-filename/);
  await send.click();
  await expect(dialog.getByRole('status')).toHaveText(/Demande envoyée/);
  const sent=await page.evaluate(()=>window.__calls.find(([name])=>name==='support_create_ticket')[1]);
  expect(sent.p_body).toBe('Diagnostic technique sans commentaire.');
  expect(sent.p_diagnostic).toContain('Context: documents · storage GET · HTTP 403 · 220 ms');
  expect(sent.p_diagnostic).not.toContain('private-filename');
});
