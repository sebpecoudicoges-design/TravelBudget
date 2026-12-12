import {describe,it,expect,vi} from 'vitest';
import {createAdminIntakeHandler} from '../../netlify/functions/admin-intake.js';
import {createSubmissionHandler} from '../../netlify/functions/submission-created.js';
import {expireEnrollment} from '../../netlify/lib/enrollment-archive.js';
const req=(path='?list=waitlist', token=true, method='GET')=>new Request('https://preview.example.test/.netlify/functions/admin-intake'+path,{method,
  headers:token?{authorization:'Bearer header.payload.signature'}:{}});
const fetcher=(role='admin',anonymous=false)=>vi.fn(url=>new URL(url).pathname==='/auth/v1/user'
  ? Response.json({id:'10000000-0000-4000-8000-000000000001',is_anonymous:anonymous}) : Response.json([{role}]));
const fresh=()=>{
  const rows=new Map(), list=prefix=>({blobs:[...rows.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))});
  return {rows,secret:Buffer.alloc(32,3),store:{
    set:(key,value,{onlyIfNew})=>{ if (!rows.has(key)||!onlyIfNew) rows.set(key,value); },
    get:key=>rows.get(key)??null, delete:key=>rows.delete(key),
    list:({prefix,paginate})=>paginate?(async function*(){yield list(prefix);})():list(prefix),
  }};
};
const fixture=(form_name,at)=>new Request('https://preview.example.test/.netlify/functions/submission-created',{
  method:'POST',body:JSON.stringify({payload:{id:'fixture-001',form_name,created_at:new Date(at).toISOString(),
    data:{email:'overnight-qa@example.test',language:'fr',preference:'both',source:'instagram',ip:'never copied',user_agent:'never copied'}}}),
});
describe('admin enrollment',()=>{
  it('denies missing auth, unsupported lists and writes before contacting upstream',async()=>{
    const mock=fetcher(), open=vi.fn(fresh), handler=createAdminIntakeHandler(mock,open);
    expect((await handler(req(undefined,false))).status).toBe(401);
    expect((await handler(req('?list=travelbudget-support'))).status).toBe(400);
    expect((await handler(req('?list=alpha&page=-1'))).status).toBe(400);
    expect((await handler(req(undefined,true,'POST'))).status).toBe(405);
    expect(mock).not.toHaveBeenCalled();expect(open).not.toHaveBeenCalled();
  });
  it.each([['member',false],['test',false],['admin',true]])('refuses ineligible callers (%s %s)',async (role,anonymous)=>{
    const open=vi.fn(fresh);
    expect((await createAdminIntakeHandler(fetcher(role,anonymous),open)(req())).status).toBe(403);
    expect(open).not.toHaveBeenCalled();
  });
  it.each([['waitlist','whats-left-waitlist',{preference:'both',source:'instagram'}],['alpha','travelbudget-alpha',{language:'fr'}]])('keeps private and minimal enrollment data for %s',async (list,form,metadata)=>{
    const archive=fresh(), open=()=>archive, now=Date.now(), receive=createSubmissionHandler(open,()=>now);
    expect((await receive(fixture(form,now))).status).toBe(204);
    expect((await receive(fixture(form,now))).status).toBe(204);
    expect(archive.rows.size).toBe(1);
    expect(JSON.stringify([...archive.rows])).not.toContain('overnight-qa');
    const mock=fetcher(), result=await createAdminIntakeHandler(mock,open)(req('?list='+list));
    expect(result.status).toBe(200);
    expect(result.headers.get('cache-control')).toContain('no-store');
    expect(result.headers.get('access-control-allow-origin')).toBeNull();
    expect(await result.json()).toEqual({entries:[{email:'overnight-qa@example.test',receivedAt:new Date(now).toISOString(),...metadata}],hasNext:false});
    expect(mock).toHaveBeenCalledTimes(2);
  });
  it('ignores unrelated form and removes only expired archive records',async()=>{
    const archive=fresh(), now=Date.now(), day=86400000, receive=createSubmissionHandler(()=>archive,()=>now);
    await receive(fixture('travelbudget-support',now));
    expect(archive.rows.size).toBe(0);
    await receive(fixture('travelbudget-alpha',now-89*day));
    await receive(fixture('travelbudget-alpha',now));
    await expireEnrollment(archive,now+2*day);
    expect([...archive.rows.keys()]).toEqual([`alpha/${now}-fixture-001`]);
  });
  it('fails closed if no encryption key',async()=>{
    expect((await createAdminIntakeHandler(fetcher(),()=>null)(req())).status).toBe(503);
  });
});
