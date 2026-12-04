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
  await shell(page, 1440, '<section id="view-members"></section>');
  await page.evaluate(() => {
    window.TB_CONST = {};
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
  const form = page.locator('#admin-announcement');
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
  await verify.click();
  await expect(form.locator('[data-aa-confirm]')).toHaveText('Publier : 1 compte(s), 1 éligible(s) au push');
  await expect(form.locator('[data-aa-link]')).toHaveText('Cliquer ici : https://example.test/');
  expect(await page.evaluate(() => window.calls.filter(call => call.name==='admin_publish_announcement'))).toHaveLength(0);
  await form.locator('[data-aa-confirm]').click();
  await expect(form.getByRole('status')).toContainText('alerte(s) Android en file pour le prochain passage horaire');
  const [call] = await page.evaluate(() => window.calls.filter(call => call.name==='admin_publish_announcement'));
  expect(call.payload).toMatchObject({p_target:'test',p_android:true,p_expected_in_app:1,p_expected_android:1});
});

test('recipient owns the Android opt-in without access to admin Notifications', async ({ page }) => {
  await shell(page, 390, '<div id="app-root" data-tb-nav-ready><div id="wallets-container"></div><div id="notifications-root"></div></div>');
  await page.evaluate(() => {
    document.body.classList.add('theme-dark');
    window.Capacitor = {getPlatform: () => 'android', Plugins: { PushNotifications: {
      addListener: async (event, callback) => { if (event === 'pushNotificationActionPerformed') window.announcementTap=callback; },
      requestPermissions: async () => {window.registrationAttempted=true;return {receive:'denied'};}, register: () => {},
      checkPermissions: async () => ({receive:'denied'}),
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
        return {data:[{title:'Annonce',body:'Message',link_url:'https://example.test/',link_label:'Ouvrir'},{title:'Ancien avis',link_url:'http://unsecured.example/',link_label:'Lien refusé'}]};
      }
    };
  });
  await page.addScriptTag({ url:'/legacy/js/12_dashboard_render.js' });
  await page.addScriptTag({ url:'/legacy/js/44_inbox_ui.js' });
  await page.addScriptTag({ url:'/legacy/js/49_notifications_ui.js' });
  await page.evaluate(() => {window.renderWallets();window.renderNotifications('navigation');});
  await expect(page.locator('#notifications-root')).toBeEmpty();
  await page.getByRole('button',{name:'Annonces',exact:true}).click();
  const dialog = page.getByRole('dialog',{name:'Annonces TravelBudget'});
  await expect(dialog.getByText('Message', {exact:true})).toBeVisible();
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

test('a cold Android tap waits for auth, then opens Dashboard and discards changed-session results', async ({ page }) => {
  await shell(page, 390, '<div id="app-root"><div id="wallets-container"></div><div id="notifications-root"></div></div>');
  await page.evaluate(() => {
    document.body.classList.add('tb-auth-visible');
    window.Capacitor = {getPlatform: () => 'android', Plugins: { PushNotifications: {
      addListener: async (event, callback) => { if (event === 'pushNotificationActionPerformed') window.announcementTap=callback; }
    } }};
    window.views = [];
    window.showView = index => window.views.push(index);
    window.state = { wallets: [], user: {} };
    window.sb = {from:()=>({}), rpc: name => new Promise(resolve => {window.pendingName=name;window.resolveFeed=resolve;})};
    window.tbLoadLegacyDomain = async key => {
      window.loadedDomain = key;
      const node = document.createElement('script');
      node.src = '/legacy/js/44_inbox_ui.js';
      await new Promise(resolve => {node.onload=resolve;document.head.append(node);});
    };
  });
  await page.addScriptTag({ url:'/legacy/js/12_dashboard_render.js' });
  await page.evaluate(() => window.announcementTap({notification:{data:{source:'admin_announcement',view:'members',url:'https://example.test'}}}));
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.evaluate(() => window.views)).toEqual([]);
  await page.evaluate(() => {
    window.sbUser={id:'test-member'};
    document.body.classList.remove('tb-auth-visible');
    document.getElementById('app-root').setAttribute('data-tb-nav-ready','');
  });
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await page.evaluate(() => ({views:window.views,domain:window.loadedDomain,name:window.pendingName}))).toEqual({
    views:['dashboard'],domain:'inbox',name:'list_my_announcements',
  });
  await page.evaluate(() => {
    window.sbUser={id:'new-member'};
    window.resolveFeed({data:[{title:'Ancien compte : privé'}]});
  });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Ancien compte : privé')).toHaveCount(0);
});
