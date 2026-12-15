import { expect, test } from '@playwright/test';

async function shell(page, width, html) {
  await page.setViewportSize({ width, height: 850 });
  await page.route('**/push-test', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><meta charset="utf-8"><main>${html}</main>`,
  }));
  await page.goto('/push-test');
  await page.addStyleTag({ url: '/src/ui/premium-theme.css' });
}

test('optional Android audience is verified, counted and distinguished from delivery', async ({ page }) => {
  await shell(page, 1440, '<section id="view-members"></section><section id="notifications-root"></section>');
  await page.evaluate(() => {
    window.TB_CONST = {};
    window.sbRole = "admin";
    window.sbUser = {id:"demo"};
    window.tbIsOfflineMode = () => true;
    window.calls = [];
    window.pilot = false;
    window.sb = {
      rpc: async (name, payload) => {
        window.calls.push({name,payload});
        if (name === 'admin_preview_announcement') return {data:{in_app:1,android:window.pilot?1:0,android_available:window.pilot}};
        return {data:{id:payload.p_id,target:payload.p_target,in_app:1,android_queued:1,status:'sent'}};
      },
      from: () => ({select: () => ({order: () => ({limit: async () => ({data:[]})})})}),
    };
  });
  await page.addScriptTag({ url: '/legacy/js/30_members_admin.js' });
  await page.evaluate(() => window._ensureMembersAdminDOM());
  await expect(page.locator('#view-members').locator('#admin-announcement')).toHaveCount(0);
  await page.addScriptTag({ url: '/legacy/js/49_notifications_ui.js' });
  await page.evaluate(() => window.renderNotifications());
  const form = page.locator('#notifications-root #admin-announcement');
  await expect(page.locator('#notifications-root').getByRole('heading', {name:'Envoyer une notification'})).toBeVisible();
  const verify = form.getByRole('button', {name:'Vérifier et prévisualiser'});
  await form.getByLabel('Titre', {exact:true}).fill('Annonce');
  await form.getByLabel('Emoji (facultatif)').fill('📣');
  await form.getByLabel('Message', {exact:true}).fill('Message de test.');
  await form.getByLabel('Lien HTTPS facultatif').fill('https://example.test/');
  await form.getByRole('checkbox').check();
  await verify.click();
  await expect(form.getByRole('status')).toContainText('Push Android non activé');
  await expect(form.locator('[data-aa-confirm]')).toBeHidden();
  await page.evaluate(() => {window.pilot = true;});
  const target = form.getByLabel('Destinataires');
  await expect(target.locator('option')).toHaveText(['Test : mon compte','Membres','Testeurs','Administrateurs','Tous les comptes']);
  await target.selectOption('members');
  await verify.click();
  await expect(form.locator('[data-aa-confirm]')).toHaveText('Publier : 1 compte(s), 1 éligible(s) au push');
  await expect(form.locator('[data-aa-link]')).toHaveText('Cliquer ici : https://example.test/');
  expect(await page.evaluate(() => window.calls.filter(call => call.name==='admin_publish_announcement'))).toHaveLength(0);
  expect(await page.evaluate(() => window.calls.filter(call => call.name==='admin_preview_announcement').at(-1).payload)).toEqual({p_target:'members'});
  await form.locator('[data-aa-confirm]').click();
  await expect(form.getByRole('status')).toContainText('alerte(s) Android en file pour le prochain passage horaire');
  const [call] = await page.evaluate(() => window.calls.filter(call => call.name==='admin_publish_announcement'));
  expect(call.payload).toMatchObject({p_target:'members',p_android:true,p_expected_in_app:1,p_expected_android:1});

});

test('recipient owns the Android opt-in without access to admin Notifications', async ({ page }) => {
  await shell(page, 390, '<div id="app-root" data-tb-nav-ready><div id="wallets-container"></div><div id="notifications-root"></div></div>');
  await page.evaluate(() => {
    document.body.classList.add('theme-dark');
    window.Capacitor = {getPlatform: () => 'android', Plugins: { PushNotifications: {
      addListener: async (event, callback) => { if (event === 'pushNotificationActionPerformed') window.announcementTap=callback; },
      requestPermissions: async () => {window.registrationAttempted=true;return {receive:'denied'};}, register: () => {},
      checkPermissions: async () => ({receive:window.registrationAttempted ? 'denied' : 'prompt'}),
    } }};
    window.sbRole = 'user';
    window.tbGetLang = () => 'fr';
    window.sbUser = { id:'test-member' };
    window.state = { wallets: [], user: { id:'test-member', notificationPrefs:{serverPush:true,localDevice:false,announcementAndroid:false} } };
    window.toLocalISODate = () => '2026-12-04';
    window.getDailyBudgetInfoForDate = () => ({remaining:100,daily:100,baseCurrency:'EUR'});
    window.sb = {from: () => ({upsert:async row=>{window.saved=row;return {error:null};}}),
      auth:{getUser:async()=>({data:{user:{id:'test-member'}}})},
      rpc:async (...args)=>{
        window.feedArgs=args;
        return {data:[{id:'11111111-0000-0000-0000-000000000001',title:'Annonce',body:'Message',link_url:'https://example.test/',link_label:'Ouvrir'},{id:'11111111-0000-0000-0000-000000000002',title:'Ancien avis',link_url:'http://unsecured.example/',link_label:'Lien refusé'}]};

      }
    };
  });
  await page.evaluate(async () => {
    window.UI = {inboxView: await import('/src/features/inbox/inboxView.js')};
    window.tbShouldUseOfflineMode = async () => true;
  });
  await page.addScriptTag({ url:'/legacy/js/12_dashboard_render.js' });
  await page.addScriptTag({ url:'/legacy/js/44_inbox_ui.js' });
  await page.addScriptTag({ url:'/legacy/js/49_notifications_ui.js' });
  await page.evaluate(() => {window.renderWallets();window.renderNotifications('navigation');});
  await expect(page.locator('#notifications-root')).toBeEmpty();
  await expect(page.locator('#wallets-container').getByRole('button',{name:'Annonces',exact:true})).toHaveCount(0);
  await page.locator('#tb-notification-button').click();
  await page.locator('#tb-notification-panel').getByRole('button',{name:'Annonce Message'}).click();
  const dialog = page.getByRole('dialog',{name:'Annonces What’s Left'});
  await expect(dialog.getByText('Message', {exact:true})).toBeVisible();
  expect(await page.evaluate(() => window.feedArgs)).toEqual(['get_my_announcement',{p_id:'11111111-0000-0000-0000-000000000001'}]);
  await dialog.getByRole('button',{name:'Fermer'}).click();
  await page.evaluate(async () => { await window.renderInbox(); document.querySelector('#view-inbox').classList.remove('hidden'); });
  await page.getByRole('button',{name:'Annonces reçues'}).click();
  await expect(dialog.getByText('Ancien avis')).toBeVisible();
  expect(await page.evaluate(() => window.feedArgs)).toEqual(['list_my_announcements']);
  const box = dialog.locator('[data-recipient-announcement-android]');
  await box.getByRole('checkbox').check();
  await expect(box.getByRole('status')).toContainText('autorisation Android non confirmée');
  expect(await page.evaluate(() => ({userId:window.saved.user_id,prefs:window.saved.notification_prefs,attempted:window.registrationAttempted}))).toMatchObject({
    userId:'test-member',prefs:{serverPush:true,localDevice:false,announcementAndroid:true},attempted:true,
  });
  await expect(dialog.getByRole('link',{name:'Ouvrir'})).toHaveAttribute('rel','noopener noreferrer');
  await expect(dialog.getByRole('link',{name:'Lien refusé'})).toHaveCount(0);
  await expect(dialog.locator('form')).toHaveCount(0);
});

test('member’s authorized device reports its native install source with its token', async ({ page }) => {
  await shell(page, 390, '<div id="app-root" data-tb-nav-ready></div>');
  await page.evaluate(() => {
    const listeners = {};
    window.Capacitor = {getPlatform:()=> 'android', Plugins:{
      TravelBudgetDistribution:{inspect:async()=>({source:'google_play'})},
      PushNotifications:{
        addListener:async (name, fn) => { listeners[name] = fn; },
        checkPermissions:async()=>({receive:'granted'}),
        requestPermissions:async()=>({receive:'granted'}),
        register:async()=>listeners.registration({value:'fake-token'}),
      },
    }};
    window.sbUser={id:'fixture-member'};
    window.sbRole='user';
    window.TB_VERSION='10.5.411';
    window.state={user:{notificationPrefs:{serverPush:true,announcementAndroid:true}}};
    window.sb={from:name=>({upsert:async payload=>{
      window.savedPushToken={name,payload};
      return {error:null};
    }})};
  });
  await page.addScriptTag({url:'/legacy/js/44_inbox_ui.js'});
  expect(await page.evaluate(() => window.tbInitMobilePushNotifications(true))).toBe(true);
  expect(await page.evaluate(() => window.savedPushToken)).toMatchObject({name:'mobile_push_tokens',payload:{
    user_id:'fixture-member', token:'fake-token', platform:'android', installation_source:'google_play',
    app_version:'10.5.411', revoked_at:null,
  }});
});

test('a cold Android tap waits for auth, then opens the exact announcement and discards changed-session results', async ({ page }) => {
  await shell(page, 390, '<div id="app-root"><div id="wallets-container"></div><div id="notifications-root"></div></div>');
  await page.evaluate(() => {
    document.body.classList.add('tb-auth-visible');
    window.Capacitor = {getPlatform: () => 'android', Plugins: { PushNotifications: {
      addListener: async (event, callback) => { if (event === 'pushNotificationActionPerformed') window.announcementTap=callback; }
    } }};
    window.views = [];
    window.showView = index => window.views.push(index);
    window.state = { wallets: [], user: {} };
    window.sb = {from:()=>({}), rpc: (name,args) => name==='get_my_announcement' ? new Promise(resolve => {window.pendingName=name;window.pendingArgs=args;window.resolveFeed=resolve;}) : Promise.resolve({data:[]})};
    window.tbLoadLegacyDomain = async key => {
      window.loadedDomain = key;
      const node = document.createElement('script');
      node.src = '/legacy/js/44_inbox_ui.js';
      await new Promise(resolve => {node.onload=resolve;document.head.append(node);});
    };
  });
  await page.addScriptTag({ url:'/legacy/js/12_dashboard_render.js' });
  await page.evaluate(() => window.announcementTap({notification:{data:{source:'admin_announcement',announcement_id:'11111111-0000-0000-0000-000000000001',view:'members',url:'https://example.test'}}}));
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.evaluate(() => window.views)).toEqual([]);
  await page.evaluate(() => {
    window.sbUser={id:'test-member'};
    document.body.classList.remove('tb-auth-visible');
    document.getElementById('app-root').setAttribute('data-tb-nav-ready','');
  });
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await page.evaluate(() => ({views:window.views,domain:window.loadedDomain,name:window.pendingName,args:window.pendingArgs}))).toEqual({
    views:['inbox'],domain:'inbox',name:'get_my_announcement',args:{p_id:'11111111-0000-0000-0000-000000000001'},
  });
  await page.evaluate(() => {
    window.sbUser={id:'new-member'};
    window.resolveFeed({data:[{title:'Ancien compte : privé'}]});
  });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Ancien compte : privé')).toHaveCount(0);
});

test('only verified members and other admins offer a confirmed role change', async ({page})=>{
  await shell(page,390,'<section id="view-members"></section>');
  await page.evaluate(()=>{
    const me='10000000-0000-4000-8000-000000000003';
    const uid='10000000-0000-4000-8000-000000000001';
    const tid='10000000-0000-4000-8000-000000000002';
    window.sbRole='admin';window.sbUser={id:me};
    window.roleCalls=[];
    const users=[{id:me,email:'admin@example.test',role:'admin'},{id:uid,email:'member@example.test',role:'user'},{id:tid,email:'tester@example.test',role:'test'}];
    window.__users=users;
    window.sb={auth:{getUser:async()=>({data:{user:{id:me}}})},rpc:async(name,params)=>{
      if(name==='admin_read_member_roles')return {data:users.map(u=>({user_id:u.id,role:u.role}))};
      window.roleCalls.push(params);
      const user=users.find(u=>u.id===params.p_target);
      user.role=params.p_next;
      return {data:user.role};
    }};
  });
  await page.addScriptTag({url:'/legacy/js/30_members_admin.js'});
  await page.evaluate(async()=>{
    window.callEdge=async()=>({users:window.__users});
    window._ensureMembersAdminDOM();
    await window.adminRefreshUsers();
  });
  const promote=page.getByRole('button',{name:'Passer en admin'});
  await expect(promote).toHaveCount(1);
  await expect(page.getByRole('button',{name:'Passer en membre'})).toHaveCount(0);
  page.once('dialog',dialog=>dialog.dismiss());
  await promote.click();
  expect(await page.evaluate(()=>window.roleCalls)).toHaveLength(0);
  page.once('dialog',dialog=>dialog.accept());
  await promote.click();
  const demote=page.getByRole('button',{name:'Passer en membre'});
  await expect(demote).toHaveCount(1);
  page.once('dialog',dialog=>dialog.accept());
  await demote.click();
  await expect(promote).toHaveCount(1);
  expect(await page.evaluate(()=>window.roleCalls.map(x=>[x.p_expected,x.p_next]))).toEqual([['user','admin'],['admin','user']]);
});
