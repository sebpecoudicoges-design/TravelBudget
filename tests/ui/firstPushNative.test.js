import { afterEach, describe, expect, it, vi } from 'vitest';
import { offerFirstPushPermission, queueFirstPushPermission } from '../../public/guided-setup/notification-opt-in.js';

const user = 'push-test';
function fixture({platform = 'android', initial = 'prompt', result = 'granted', canRequest} = {}) {
  const data = new Map();
  const app = {
    sbUser: {id:user}, navigator:{onLine:true},
    Capacitor:{getPlatform:()=>platform,isNativePlatform:()=>platform==='android'},
    localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)},
    tbLoadLegacyDomain:vi.fn(),
    tbGetNotificationPrefs:vi.fn(()=>({serverPush:true,announcementAndroid:false})),
    tbSaveNotificationPrefs:vi.fn(),tbInitMobilePushNotifications:vi.fn(),
  };
  const adapter = {
    checkPermissions:vi.fn(async()=>({receive:initial, canAttemptFirstTransactionRequest:canRequest})),
    requestPermissions:vi.fn(async()=>({receive:result})),
  };
  app.tbGetAndroidPushPermissionAdapter = vi.fn(async()=>adapter);
  return {app,doc:{hidden:false,querySelector:()=>null},adapter};
}
describe('native Android notification permission after a confirmed transaction',()=>{
  afterEach(()=>vi.restoreAllMocks());
  it('does not prompt before being queued', async()=>{
    const f=fixture();
    await offerFirstPushPermission(user,f);
    expect(f.adapter.requestPermissions).not.toHaveBeenCalled();
  });
  it('shows only one system prompt and registers after consent',async()=>{
    const f=fixture();
    await Promise.all([queueFirstPushPermission(user,f),queueFirstPushPermission(user,f)]);
    expect(f.adapter.requestPermissions).toHaveBeenCalledTimes(1);
    expect(f.app.tbSaveNotificationPrefs).toHaveBeenCalledWith({serverPush:true,announcementAndroid:true},user);
    expect(f.app.tbInitMobilePushNotifications).toHaveBeenCalledWith(false);
  });
  it.each(['granted','denied'])('does not reprompt when Android reports %s', async initial=>{
    const f=fixture({initial});
    await queueFirstPushPermission(user,f);
    expect(f.adapter.requestPermissions).not.toHaveBeenCalled();
  });
  it('lets Android arbitrate one first-transaction request even when Capacitor cached denied', async()=> {
    const f=fixture({initial:'denied',canRequest:true,result:'denied'});
    await queueFirstPushPermission(user,f);
    await queueFirstPushPermission(user,f);
    expect(f.adapter.requestPermissions).toHaveBeenCalledExactlyOnceWith({firstTransaction:true});
    expect(f.app.tbSaveNotificationPrefs).not.toHaveBeenCalled();
    expect(f.app.tbInitMobilePushNotifications).not.toHaveBeenCalled();
  });
  it('does not retrospectively request when Android signals a prior refusal',async()=> {
    const f=fixture({initial:'prompt-with-rationale',canRequest:false});
    await queueFirstPushPermission(user,f);
    expect(f.adapter.requestPermissions).not.toHaveBeenCalled();
    expect(f.app.localStorage.getItem('tb-first-push-pending-v1:'+user)).toBeUndefined();
  });
  it('does not register on a fresh refusal or request on the web',async()=>{
    const a=fixture({result:'denied'});
    await queueFirstPushPermission(user,a);
    expect(a.app.tbSaveNotificationPrefs).not.toHaveBeenCalled();
    expect(a.app.tbInitMobilePushNotifications).not.toHaveBeenCalled();
    const w=fixture({platform:'web'});
    await queueFirstPushPermission(user,w);
    expect(w.adapter.requestPermissions).not.toHaveBeenCalled();
  });
});
