const query = new URLSearchParams(location.search);
const formats = {fr:'fr-FR', en:'en-GB', es:'es-ES'};
let language = Object.hasOwn(formats, query.get('lang')) ? query.get('lang') : 'fr';
const tr = (fr,en,es) => ({fr,en,es})[language];
const guides = {
  analysis: () => ({
    title:tr('Lire son budget','Read your budget','Consultar tu presupuesto'),
    goal:tr('Comparer des chiffres sur une même période.','Compare figures for the same period.','Compara cifras del mismo periodo.'),
    prompt:tr('Quel montant reste disponible cette semaine ?','How much is left this week?','¿Cuánto queda disponible esta semana?'),
    facts:[[tr('Budget de la semaine','Weekly budget','Presupuesto semanal'), money(400)],[tr('Dépenses de la semaine','Weekly spending','Gastos de la semana'),money(240)]],
    choices:[money(240), money(160)], answer:1,
    why:tr('Il reste 160 € : 400 € de budget moins 240 € de dépenses sur cette même semaine.','You have €160 left: a €400 budget minus €240 spent over the same week.','Quedan 160 €: 400 € de presupuesto menos 240 € de gastos de esa misma semana.'),
  }),
  subscriptions: () => ({
    title:tr('Prévoir un abonnement','Plan for a subscription','Prever una suscripción'),
    goal:tr('Choisir la fréquence d’une dépense qui revient.','Choose how often an expense repeats.','Elige la frecuencia con la que se repite un gasto.'),
    prompt:tr('Quel rythme correspond à cet abonnement ?','What frequency matches this subscription?','¿Qué frecuencia corresponde a esta suscripción?'),
    facts:[[tr('Abonnement','Subscription','Suscripción'),tr('Forfait mobile','Mobile plan','Tarifa móvil')],[tr('Paiement le 8 de chaque mois','Payment on the 8th of every month','Pago el día 8 de cada mes'),money(14)]],
    choices:[tr('Tous les mois','Every month','Cada mes'),tr('Toutes les semaines','Every week','Cada semana')], answer:0,
    why:tr('Un rythme mensuel prévoit une échéance de 14 € chaque mois. Vérifie ensuite la date de la prochaine échéance.','A monthly schedule gives you one €14 payment per month. Then check the next due date.','La frecuencia mensual prevé un pago de 14 € cada mes. Después, consulta la próxima fecha de vencimiento.'),
  }),
  documents: () => ({
    title:tr('Retrouver un document','Find a document','Encontrar un documento'),
    goal:tr('Utiliser un titre et rechercher un mot distinctif.','Use a clear title and search for a distinctive word.','Usa un título claro y busca una palabra distintiva.'),
    prompt:tr('Quelle recherche retrouve la facture voulue sans afficher les deux autres ?','Which search finds the right invoice without showing the other two?','¿Qué búsqueda encuentra la factura correcta sin mostrar las otras dos?'),
    facts:[[tr('À retrouver','Find this','Busca este documento'),tr('Facture de vélo','Bike invoice','Factura de bicicleta')],[tr('Autres documents','Other documents','Otros documentos'),tr('Facture téléphone · Facture hôtel','Phone invoice · Hotel invoice','Factura de móvil · Factura de hotel')]],
    choices:[tr('Facture','Invoice','Factura'),tr('Vélo','Bike','Bicicleta')], answer:1,
    why:tr('« Vélo » distingue cette facture des autres. Un titre précis rend la recherche plus rapide.','“Bike” sets this invoice apart. A clear title makes search faster.','«Bicicleta» distingue esta factura de las demás. Un título preciso agiliza la búsqueda.'),
  }),
  assets: () => ({
    title:tr('Lire son patrimoine','Read your assets','Consultar tu patrimonio'),
    goal:tr('Distinguer le coût d’achat de la valeur actuelle.','Tell purchase cost from current value.','Distingue el coste de compra del valor actual.'),
    prompt:tr('Quelle valeur décrit ce que vaut le bien aujourd’hui ?','Which figure describes what the asset is worth today?','¿Qué importe indica cuánto vale el bien hoy?'),
    facts:[[tr('Ordinateur : prix d’achat','Laptop: purchase price','Ordenador: precio de compra'),money(900)],[tr('Dernière estimation','Latest valuation','Última valoración'),money(630)]],
    choices:[money(630),money(900)], answer:0,
    why:tr('630 € est l’estimation actuelle. Les 900 € restent le coût d’achat dans l’historique.','€630 is the current estimate. The original €900 purchase cost stays in your history.','630 € es la estimación actual. Los 900 € siguen siendo el coste de compra en el historial.'),
  }),
};

const chosen = Object.hasOwn(guides, query.get('guide')) ? query.get('guide') : 'analysis';
const root = document.getElementById('exercise');
const progress = document.getElementById('progress');
const context = document.getElementById('context');
const back = document.getElementById('back');
const badge = document.getElementById('badge');
const footer = document.getElementById('foot');
const langControl = document.getElementById('practice-language');
const langSummary = langControl.querySelector('summary');
const langOptions = Array.from(langControl.querySelectorAll('[data-practice-lang]'));
const embedded = window.parent !== window && document.referrer && new URL(document.referrer).origin === location.origin;
if (query.get('theme') === 'dark') document.documentElement.dataset.theme='dark';
let stage=0, incorrect=false;
const money = value => new Intl.NumberFormat(formats[language], {style:'currency',currency:'EUR',maximumFractionDigits:0}).format(value);
const add = (parent, type, copy, className) => {
  const node=document.createElement(type);
  node.textContent=copy;
  if(className) node.className=className;
  parent.append(node);
  return node;
};
const button = (parent, title, handler, primary=false) => {
  const control=add(parent,'button',title,primary?'btn primary':'btn');
  control.type='button';
  control.addEventListener('click', handler);
  return control;
};
function render(moveFocus=false) {
  const guide=guides[chosen]();
  document.documentElement.lang=language;
  document.title='What’s Left · '+guide.title;
  badge.textContent=tr('Simulation · données fictives','Simulation · fictional data','Simulación · datos ficticios');
  footer.textContent=tr('Cette simulation ne lit et ne modifie aucune donnée de ton compte.','This simulation does not read or change your account data.','Esta simulación no lee ni modifica los datos de tu cuenta.');
  back.textContent=embedded ? tr('Retour à l’aide','Back to Help','Volver a Ayuda') :
    tr('Retour à What’s Left','Back to What’s Left','Volver a What’s Left');
  back.parentElement.setAttribute('aria-label',back.textContent);
  for (const option of langOptions) {
    const selected = option.dataset.practiceLang === language;
    option.setAttribute('aria-pressed', String(selected));
    if (selected) {
      langSummary.setAttribute('aria-label', tr('Langue','Language','Idioma') + ' : ' + option.textContent.trim());
      langSummary.querySelector('img').src = option.querySelector('img').src;
    }
  }
  const stages=[tr('Découvrir','Overview','Introducción'),tr('Essayer','Practise','Práctica'),tr('Comprendre','Takeaway','Resultado')];
  progress.setAttribute('aria-label',tr('Étapes du guide','Guide steps','Pasos de la guía'));
  progress.replaceChildren();
  for(const [i,step] of stages.entries()) {
    const item=add(progress,'li',`${i+1} · ${step}`,i<stage?'done':'');
    if(i===stage)item.setAttribute('aria-current','step');
  }
  context.replaceChildren();
  add(context,'p',tr('Exemple fictif','Fictional example','Ejemplo ficticio'),'kicker');
  const tiles=add(context,'div','','tile-grid');
  for(const [label,value] of guide.facts) {
    const tile=add(tiles,'div','','tile');
    add(tile,'small',label);
    add(tile,'strong',value);
  }
  root.replaceChildren();
  add(root,'p',stages[stage],'kicker');
  const title=add(root,'h1',guide.title);
  title.tabIndex=-1;
  add(root,'p',stage===0?guide.goal:stage===1?guide.prompt:guide.why, stage===2?'hint':'muted');
  const actions=add(root,'div','','actions');
  if(stage===0) button(actions,tr('Commencer','Start','Empezar'),()=>{stage=1;render(true);},true);
  if(stage===1) {
    const feedback=add(root,'p','','hint');
    feedback.hidden=!incorrect;
    feedback.setAttribute('role','status');
    if(incorrect) feedback.textContent=tr('Pas tout à fait. Relis l’exemple et réessaie.','Not quite. Check the example and try again.','No del todo. Revisa el ejemplo y vuelve a intentarlo.');
    for(const [index,option] of guide.choices.entries()) button(actions,option,event=>{
      if(index===guide.answer) {stage=2;incorrect=false;render(true);}
      else {incorrect=true;feedback.hidden=false;feedback.textContent=tr('Pas tout à fait. Relis l’exemple et réessaie.','Not quite. Check the example and try again.','No del todo. Revisa el ejemplo y vuelve a intentarlo.');event.currentTarget.focus();}
    });
  }
  if(stage===2) {
    button(actions,tr('Recommencer','Start again','Volver a empezar'),()=>{stage=0;render(true);});
  }
  if(moveFocus)title.focus();
}

langControl.addEventListener('click',event=>{
  const option=event.target.closest('[data-practice-lang]');
  if(!option || !Object.hasOwn(formats,option.dataset.practiceLang)) return;
  language=option.dataset.practiceLang;
  const url=new URL(location.href);
  url.searchParams.set('lang',language);
  history.replaceState(history.state,'',url);
  langControl.open=false;
  render();
  langSummary.focus();
});
const returnToHelp=()=>window.parent.postMessage('whats-left:practice-close',location.origin);
document.addEventListener('keydown',event=>{
  if (event.key!=='Escape') return;
  if (langControl.open) {
    langControl.open=false;
    langSummary.focus();
  } else if (embedded) {
    returnToHelp();
  }
});
back.addEventListener('click',event=>{
  if (embedded) {
    event.preventDefault();
    returnToHelp();
    return;
  }
  if (!document.referrer || history.length<2) return;
  const previous=new URL(document.referrer);
  if(previous.origin===location.origin && !previous.pathname.startsWith('/premiers-pas/')){
    event.preventDefault();history.back();
  }
});
render();
