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

test('Android opt-in does not claim that denied system permission is granted', async ({ page }) => {
  await shell(page, 390, '<section id="view-notifications"><div id="notifications-root"></div></section>');
  await page.evaluate(() => {
    document.body.classList.add('theme-dark');
    window.Capacitor = {getPlatform: () => 'android', Plugins: { PushNotifications: {checkPermissions: async () => ({receive:'denied'})} }};
    window.state = { user: { id: 'test-member' } };
    const query = { select: () => query, eq: () => query, order: () => query, limit: () => query, then: resolve => resolve({data:[]}) };
    window.sb = { from: () => query, auth:{getUser:async()=>({data:{user:{id:'test-member'}}})}, rpc:async()=>({data:[{title:'Annonce',body:'Message',link_url:'https://example.test/',link_label:'Ouvrir'}]}) };
    window.tbGetNotificationPrefs = () => ({serverPush:true,localDevice:false,announcementAndroid:false});
    window.tbSaveNotificationPrefs = async prefs => {window.saved = prefs;};
    window.tbInitMobilePushNotifications = async () => {window.registrationAttempted=true;return false;};
  });
  await page.addScriptTag({ url:'/legacy/js/49_notifications_ui.js' });
  await page.evaluate(() => window.renderNotifications('navigation'));
  const box = page.locator('[data-announcement-android]');
  await box.getByRole('checkbox').check();
  await expect(box.getByRole('status')).toContainText('autorisation Android non confirmée');
  expect(await page.evaluate(() => ({saved:window.saved,attempted:window.registrationAttempted}))).toEqual({
    saved:{serverPush:true,localDevice:false,announcementAndroid:true},attempted:true,
  });
  await expect(page.locator('[data-announcement-feed]').getByRole('link',{name:'Ouvrir'})).toHaveAttribute('rel','noopener noreferrer');
  await expect(page.locator('#admin-announcement')).toHaveCount(0);
});
