// Read-only bridge for the two public enrollment forms. The Netlify credential
// never leaves this function; the caller's role is checked fresh on each read.
const forms = Object.freeze({
  waitlist: '6b132083d6e8f595814d799f',
  alpha: '6b110a48e9d8f1ce8b9f5b9a',
});
const supabaseUrl = 'https://obznbrzarhvmlbprcfie.supabase.co';
const publishableKey = 'sb_publishable_xMHxyW0Cs9oRpGQsdatnyA_JIaaAC0D';
const size = 30;
const mask = (value, values) => typeof value === 'string' && values.includes(value) ? value : null;
const response = (status, payload) => Response.json(payload, {
  status,
  headers: {
    'cache-control': 'private, no-store, max-age=0',
    'netlify-cdn-cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    vary: 'Authorization',
  },
});

function safeEntry(row, list) {
  const data = row?.data;
  const rawEmail = typeof data?.email === 'string' ? data.email : row?.email;
  const email = typeof rawEmail === 'string' ? rawEmail.trim() : '';
  const timestamp = typeof row?.created_at === 'string' ? Date.parse(row.created_at) : NaN;
  if (!email || email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || !Number.isFinite(timestamp)) return null;
  return list === 'waitlist'
    ? { email, receivedAt: new Date(timestamp).toISOString(),
        preference: mask(data?.preference,['beta','launch','both']),
        source: mask(data?.source,['instagram','tiktok','direct']) }
    : { email, receivedAt: new Date(timestamp).toISOString(), language: mask(data?.language,['fr','en','es']) };
}

export function createAdminIntakeHandler(fetchImpl = fetch, readToken = () =>
  globalThis.Netlify?.env?.get('TB_NETLIFY_FORMS_READ_TOKEN')) {
  return async request => {
    if (request.method !== 'GET') return response(405,{ error:'method_not_allowed' });
    const bearer = request.headers.get('authorization') || '';
    if (bearer.length > 4096 || !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/i.test(bearer)) return response(401,{ error:'sign_in' });
    const params = new URL(request.url).searchParams;
    const list = params.get('list'), pageText = params.get('page') || '1';
    if (!Object.hasOwn(forms,list) || !/^[1-9]\d{0,3}$/.test(pageText)) return response(400,{ error:'invalid_list' });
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
      const token = readToken();
      if (!token) return response(503,{ error:'intake_not_configured' });
      const url = new URL('https://api.netlify.com/api/v1/forms/'+forms[list]+'/submissions');
      url.searchParams.set('page',pageText);
      url.searchParams.set('per_page',String(size));
      const dataRes = await fetchImpl(url,options({ authorization:'Bearer '+token, accept:'application/json' }));
      if (!dataRes.ok) return response(502,{ error:'unavailable' });
      const rows = await dataRes.json();
      if (!Array.isArray(rows) || rows.length > size) return response(502,{ error:'unavailable' });
      return response(200,{ entries:rows.map(row => safeEntry(row,list)).filter(Boolean), hasNext:rows.length === size });
    } catch (_) {
      return response(502,{ error:'unavailable' });
    }
  };
}

export default createAdminIntakeHandler();
