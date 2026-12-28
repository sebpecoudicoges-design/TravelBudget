// Public web UI: does not grant or request access. The historical server stays read-only.
(() => {
  if(location.hostname!=='stunning-dieffenbachia-2b2ed0.netlify.app')return;
  const panel=document.getElementById('tb-mcp-connection-settings');
  const status=document.getElementById('tb-mcp-connection-status'),settings=document.getElementById('view-settings');
  const help=document.getElementById('tb-mcp-connection-help'),actions=document.getElementById('tb-mcp-connection-actions'),manage=document.getElementById('tb-mcp-manage-access');
  if(!panel||!status||!settings||!help||!actions||!manage)return;
  panel.hidden=false;
  let generation=0;
  async function refresh(){
    if(settings.classList.contains('hidden'))return;
    const pass=++generation;
    status.textContent='Vérification de la connexion…';actions.hidden=true;
    help.textContent='Vérification des autorisations de ce compte.';
    try{
      const client=typeof window._tbSb==='function'?window._tbSb():window.__TB_SB__||window.sb;
      const {data,error}=await client.auth.getSession();
      if(error)throw error;
      if(!data.session){if(pass===generation){status.textContent='Non connecté';help.textContent='Connecte-toi à ton compte What’s Left.';}return;}
      const response=await fetch('/mcp-auth/connections',{headers:{Authorization:'Bearer '+data.session.access_token},cache:'no-store',credentials:'omit'});
      if(!response.ok)throw Error('Status unavailable');
      const grants=await response.json();
      const current=await client.auth.getSession();
      if(pass!==generation||current.data.session?.user.id!==data.session.user.id)return;
      const fresh=g=>new Date(g.expires_at)>new Date();
      const publicWrite=grants.some(g=>g.client_id==='whatsleft-chatgpt'&&g.resource==='https://stunning-dieffenbachia-2b2ed0.netlify.app/chatgpt/mcp'&&g.scope==='finance:read finance:write'&&fresh(g));
      const publicRead=grants.some(g=>g.client_id==='whatsleft-chatgpt'&&g.resource==='https://stunning-dieffenbachia-2b2ed0.netlify.app/chatgpt/mcp'&&g.scope==='finance:read'&&fresh(g));
      const write=grants.some(g=>g.client_id==='whatsleft-chatgpt'&&g.resource==='https://mcp-pilote--stunning-dieffenbachia-2b2ed0.netlify.app/mcp'&&g.scope==='finance:read finance:write'&&fresh(g));
      const read=grants.some(g=>g.client_id==='travelbudget-chatgpt'&&g.scope==='finance:read'&&new Date(g.expires_at)>new Date());
      if(publicWrite||publicRead||write||read){
        status.textContent=publicWrite?'Connecté à ChatGPT · Lecture et écriture':publicRead?'Connecté à ChatGPT · Lecture seule':write?'Connecté à ChatGPT · Lecture et écriture (pilote)':'Connecté à ChatGPT · Lecture seule';
        help.textContent='Tu peux consulter ou révoquer tes accès à tout moment.';
        manage.href=publicWrite||publicRead?'/connect-chatgpt-public.html':write?'https://mcp-pilote--stunning-dieffenbachia-2b2ed0.netlify.app/connect-chatgpt.html':'/connect-chatgpt.html';
        actions.hidden=false;
      } else {
        status.textContent='Non connecté à ChatGPT';
        help.textContent='Le connecteur est en cours de test avant son ouverture à tous les membres.';
      }
    }catch{if(pass===generation){status.textContent='État indisponible';help.textContent='Réessaie lorsque ta connexion est disponible.';actions.hidden=true;}}
  }
  new MutationObserver(refresh).observe(settings,{attributes:true,attributeFilter:['class']});
  window.addEventListener('focus',refresh);
  refresh();
})();
