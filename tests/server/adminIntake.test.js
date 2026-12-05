import {describe,it,expect,vi} from 'vitest';
import {createAdminIntakeHandler} from '../../netlify/functions/admin-intake.js';

const owner='10000000-0000-4000-8000-000000000001';
const req=(path='?list=waitlist',token=true, method='GET')=>new Request('https://preview.example.test/.netlify/functions/admin-intake'+path,{method,
  headers:token?{authorization:'Bearer header.payload.signature'}:{}});
const json=(response,status=200)=>Response.json(response,{status});
const data={email:'demo@example.test',language:'fr',preference:'both',source:'instagram',ip:'never included',user_agent:'never included',unexpected:'never included'};
const fetcher=({role='admin', anonymous=false, netlify=true}={})=>vi.fn((url,{headers})=>{
  url=new URL(url);
  if(url.pathname==='/auth/v1/user') return json({id:owner,is_anonymous:anonymous});
  if(url.pathname==='/rest/v1/profiles') {
    expect(url.searchParams.get('id')).toBe('eq.'+owner);
    expect(headers.authorization).toBe('Bearer header.payload.signature');
    return json([{role}]);
  }
  expect(headers.authorization).toBe('Bearer a-server-secret');
  return netlify?json([{created_at:'2026-12-04T20:15:30Z',data},{created_at:'invalid',data}]):json({error:'private upstream'},401);
});
describe('admin intake',()=>{
  it('rejects anonymous, invalid filters and writes before upstream',async()=>{
    const mock=fetcher(), read=vi.fn(()=> 'a-server-secret');
    const handler=createAdminIntakeHandler(mock,read);
    expect((await handler(req(undefined,false))).status).toBe(401);
    expect((await handler(req('?list=travelbudget-support'))).status).toBe(400);
    expect((await handler(req('?list=alpha&page=-1'))).status).toBe(400);
    expect((await handler(req(undefined,true,'POST'))).status).toBe(405);
    expect(mock).not.toHaveBeenCalled();expect(read).not.toHaveBeenCalled();
  });
  it.each([{role:'user'},{role:'test'},{anonymous:true}])('does not fetch the forms for an unentitled requester %j',async props=>{
    const mock=fetcher(props), read=vi.fn(()=> 'a-server-secret');
    expect((await createAdminIntakeHandler(mock,read)(req())).status).toBe(403);
    expect(read).not.toHaveBeenCalled();
    expect(mock.mock.calls.every(([url])=>new URL(url).hostname.endsWith('.supabase.co'))).toBe(true);
  });
  it.each([['waitlist','6b132083d6e8f595814d799f',{preference:'both',source:'instagram'}],['alpha','6b110a48e9d8f1ce8b9f5b9a',{language:'fr'}]])('returns minimal private read for %s',async (list,id,details)=>{
    const mock=fetcher(), result=await createAdminIntakeHandler(mock,()=> 'a-server-secret')(req('?list='+list+'&page=2'));
    expect(result.headers.get('cache-control')).toContain('no-store');
    expect(result.headers.get('access-control-allow-origin')).toBeNull();
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({entries:[{email:'demo@example.test', receivedAt:'2026-12-04T20:15:30.000Z',...details}],hasNext:false});
    expect(String(mock.mock.calls[2][0])).toBe('https://api.netlify.com/api/v1/forms/'+id+'/submissions?page=2&per_page=30');
  });
  it('fails closed if missing credential or upstream denies it',async()=>{
    const noToken=await createAdminIntakeHandler(fetcher(),()=> '')(req());
    expect(noToken.status).toBe(503);
    const denied=await createAdminIntakeHandler(fetcher({netlify:false}),()=> 'a-server-secret')(req());
    expect(denied.status).toBe(502);
    expect(await denied.json()).toEqual({error:'unavailable'});
  });
});
