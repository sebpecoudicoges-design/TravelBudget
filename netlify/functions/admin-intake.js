// Server-verified admin access for the two public enrollment forms.
import { openEnrollmentArchive, readEnrollmentPage, pageSize } from '../lib/enrollment-archive.js';
const lists = new Set(['waitlist', 'alpha']);
const supabaseUrl = 'https://obznbrzarhvmlbprcfie.supabase.co';
const publishableKey = 'sb_publishable_xMHxyW0Cs9oRpGQsdatnyA_JIaaAC0D';
const response = (status, payload) => Response.json(payload, {
  status,
  headers: {
    'cache-control': 'private, no-store, max-age=0',
    'netlify-cdn-cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    vary: 'Authorization',
  },
});

export function createAdminIntakeHandler(fetchImpl = fetch, openArchive = openEnrollmentArchive) {
  return async request => {
    if (request.method !== 'GET') return response(405,{ error:'method_not_allowed' });
    const bearer = request.headers.get('authorization') || '';
    if (bearer.length > 4096 || !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/i.test(bearer)) return response(401,{ error:'sign_in' });
    const params = new URL(request.url).searchParams;
    const list = params.get('list'), pageText = params.get('page') || '1';
    if (!lists.has(list) || !/^[1-9]\d{0,3}$/.test(pageText)) return response(400,{ error:'invalid_list' });
    try {
      const authHeaders = { apikey:publishableKey, authorization:bearer, accept:'application/json' };
      const options = headers => ({ headers, signal: AbortSignal.timeout(6000), redirect:'error' });
      const userRes = await fetchImpl(supabaseUrl+'/auth/v1/user', options(authHeaders));
      if (userRes.status === 401 || userRes.status === 403) return response(401,{ error:'sign_in' });
      if (!userRes.ok) return response(502,{ error:'unavailable' });
      const user = await userRes.json();
      if (!user || user.is_anonymous || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(user.id || '')) return response(403,{ error:'admin_only' });
      const profile = new URL(supabaseUrl+'/rest/v1/profiles');
      profile.searchParams.set('select','role');
      profile.searchParams.set('id','eq.'+user.id);
      profile.searchParams.set('limit','2');
      const roleRes = await fetchImpl(profile, options(authHeaders));
      if (roleRes.status === 401 || roleRes.status === 403) return response(403,{ error:'admin_only' });
      if (!roleRes.ok) return response(502,{ error:'unavailable' });
      const roles = await roleRes.json();
      if (!Array.isArray(roles) || roles.length !== 1 || String(roles[0]?.role || '').toLowerCase() !== 'admin') return response(403,{ error:'admin_only' });
      const archive = await openArchive();
      if (!archive) return response(503,{ error:'intake_not_configured' });
      const entries = await readEnrollmentPage(archive, list, (Number(pageText) - 1) * pageSize);
      return response(200,{ entries:entries.slice(0, pageSize), hasNext:entries.length > pageSize });
    } catch (_) {
      return response(502,{ error:'unavailable' });
    }
  };
}

export default createAdminIntakeHandler();
