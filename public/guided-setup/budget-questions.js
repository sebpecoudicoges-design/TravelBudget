import { mountCurrencyCombobox } from './currency-combobox.js';
import { budgetDraftDays, rollingBudgetEnd } from './budget-draft.js';
import { loadRealStartStyles, keepGuidedDialogInViewport } from './real-start.js';
import { accountQuestions } from './account-questions.js';
import { budgetCountryCopy, mountBudgetCountryCombobox } from './budget-country.js';

const content = {
  fr:{
    badge:'Premiers pas · 2/4', counter:'Question {n} sur 3', previous:'Retour', next:'Continuer', later:'Plus tard',
    save:'Créer mon budget', saving:'Enregistrement…',
    titles:['Comment s’appelle ton budget ?', 'Quelles dates veux-tu suivre ?', 'Dans quelle devise veux-tu budgéter ?', 'Combien veux-tu dépenser par jour ?'],
    hints:[
      '« Quotidien », « Études », « Tahiti »… Donne-lui un nom qui te parle. Le budget rassemble ce que tu veux suivre.',
      'Ces dates définissent ta première période. C’est pendant cette période que l’objectif s’applique. Tu pourras en ajouter d’autres dans ce budget.',
      'Tu peux garder la devise de ton compte ou en choisir une autre pour cette période.',
      'C’est un objectif de dépenses, pas le solde de ton compte. Pars d’un montant qui te paraît tenable.'
    ],
    names:['Nom du budget','Début de la période','Fin de la période','Devise de la période','Objectif par jour'],
    endMode:'Le budget a-t-il déjà une date de fin ?', fixed:'Oui, choisir une date', open:'Non, pas encore', rolling:'La première période dure 30 jours.', renew:'Renouveler automatiquement tous les 30 jours à l’ouverture de l’app. Tu peux arrêter dans Budget.', until:'Première période jusqu’au',
    example:'Ex. Budget du quotidien', day:n=>n===1?'1 jour':n+' jours', total:'Objectif sur la période',
    errors:{renewal:'Le renouvellement n’est pas disponible sur cette version. Décoche-le pour continuer.',name:'Donne un nom à ton budget.',dates:'Choisis une date de fin égale ou postérieure à la date de début.',daily:'Saisis un montant par jour supérieur à zéro.',fx:'Le taux pour cette devise est indisponible. Choisis une autre devise ou réessaie plus tard.',invalid:'Vérifie le nom, les dates et le montant.',stale:'Le brouillon a changé. Ouvre Budget pour vérifier ses réglages.',unconfirmed:'Enregistrement non confirmé. Ouvre Budget et vérifie les valeurs avant de réessayer.',offline:'Impossible de confirmer le budget pour le moment. Réessaie en ligne.'},
  },
  en:{
    badge:'First steps · 2/4',counter:'Question {n} of 3',previous:'Back',next:'Continue',later:'Later',
    save:'Create my budget',saving:'Saving…',
    titles:['What’s your budget called?', 'Which dates do you want to track?', 'Which currency will you budget in?', 'How much do you want to spend per day?'],
    hints:['Everyday, College, Tahiti… Pick a name that means something to you. A budget groups what you want to track.','These dates define your first period, when the target applies. You can add more periods to this budget later.','You can use your account currency or choose a different one for this period.','This is a spending target, not your account balance. Start with an amount that feels realistic.'],
    names:['Budget name','Period start','Period end','Period currency','Daily target'],example:'E.g. Everyday budget',
    endMode:'Does this budget have an end date yet?', fixed:'Yes, choose an end date', open:'No, not yet', rolling:'The first period lasts 30 days.', renew:'Renew every 30 days when the app opens. You can stop this in Budget.', until:'First period ends on',
    day:n=>n===1?'1 day':n+' days',total:'Target for the period',
    errors:{renewal:'Renewal is not available in this version. Turn it off to continue.',name:'Give your budget a name.',dates:'Choose an end date on or after the start date.',daily:'Enter a daily amount greater than zero.',fx:'The exchange rate is unavailable. Choose a different currency or try again later.',invalid:'Check the name, dates and amount.',stale:'The draft has changed. Open Budget to review your settings.',unconfirmed:'Save not confirmed. Open Budget to check the values before trying again.',offline:'Budget settings could not be confirmed. Try again online.'},
  },
  es:{
    badge:'Primeros pasos · 2/4',counter:'Pregunta {n} de 3',previous:'Atrás',next:'Continuar',later:'Más tarde',
    save:'Crear mi presupuesto',saving:'Guardando…',
    titles:['¿Cómo se llama tu presupuesto?', '¿Qué fechas quieres controlar?', '¿En qué moneda quieres hacer tu presupuesto?', '¿Cuánto quieres gastar al día?'],
    hints:['Día a día, Estudios, Tahití… Ponle un nombre fácil de reconocer. El presupuesto agrupa lo que quieres controlar.','Estas fechas definen tu primer periodo, cuando se aplica el objetivo. Después podrás añadir otros periodos.','Puedes usar la moneda de tu cuenta o elegir otra para este periodo.','Es un objetivo de gasto, no el saldo de tu cuenta. Empieza por una cantidad que te parezca realista.'],
    names:['Nombre del presupuesto','Inicio del periodo','Fin del periodo','Moneda del periodo','Objetivo diario'],example:'P. ej., Presupuesto diario',
    endMode:'¿Tiene este presupuesto fecha de fin?', fixed:'Sí, elegir una fecha', open:'Todavía no', rolling:'El primer periodo dura 30 días.', renew:'Renovar cada 30 días al abrir la aplicación. Puedes desactivarlo en Presupuesto.', until:'El primer periodo termina el',
    day:n=>n===1?'1 día':n+' días',total:'Objetivo del periodo',
    errors:{renewal:'La renovación no está disponible en esta versión. Desactívala para continuar.',name:'Ponle un nombre al presupuesto.',dates:'Elige una fecha de fin igual o posterior a la de inicio.',daily:'Introduce un importe diario mayor que cero.',fx:'No hay un tipo de cambio disponible. Elige otra moneda o inténtalo más tarde.',invalid:'Revisa el nombre, las fechas y el importe.',stale:'El borrador ha cambiado. Abre Presupuesto para revisar tus ajustes.',unconfirmed:'No se confirmó el guardado. Abre Presupuesto y revisa los valores antes de reintentar.',offline:'No se pudo confirmar el presupuesto. Vuelve a intentarlo con conexión.'},
  },
};

export function openBudgetQuestions({language,initial,currencies,baseCurrency,isCurrent,save,done,defer}) {
  if(!initial||!isCurrent()||document.querySelector('.tb-guided-budget'))return;
  loadRealStartStyles();
  const t=content[language]||content.fr;
  const labels=accountQuestions(language);
  const countryLabels=budgetCountryCopy(language);
  const countryAvailable=Object.hasOwn(initial.travel,"budget_country_code");
  const rollingAvailable=Object.hasOwn(initial.period,'rolling_12_months')&&Object.hasOwn(initial.travel,'rolling_12_months');
  const rollingCopy=({
    fr:['Date de fin fixe','12 mois glissants','L’horizon avance chaque jour : toujours 12 mois à partir d’aujourd’hui.'],
    en:['Fixed end date','Rolling 12 months','The horizon moves each day: always 12 months from today.'],
    es:['Fecha de fin fija','12 meses móviles','El horizonte avanza cada día: siempre 12 meses desde hoy.'],
  })[language]||['Date de fin fixe','12 mois glissants','L’horizon avance chaque jour : toujours 12 mois à partir d’aujourd’hui.'];
  const dialog=document.createElement('dialog');
  dialog.setAttribute('closedby','closerequest');
  dialog.className='card tb-guided-account tb-guided-budget';
  dialog.id='tb-guided-budget-quiz';
  dialog.setAttribute('aria-labelledby','tb-budget-quiz-title');
  dialog.innerHTML=`
    <form class="tb-guided-budget-form" novalidate>
    <div class="tb-guided-account-body">
    <div class="tb-start-brand"><img src="${new URL('../pwa-icon-192.png',import.meta.url).href}" width="34" height="34" alt=""><span>What’s Left</span></div>
    <div class="tb-account-quiz-meta"><span class="tb-start-kicker">${t.badge}</span><span class="muted" data-budget-counter></span></div>
    <div class="tb-start-track tb-account-quiz-track" aria-hidden="true"><span></span><span></span><span></span></div>
    <h2 tabindex="-1" id="tb-budget-quiz-title"></h2>
    <p class="muted" id="tb-budget-hint"></p>
      <div class="tb-quiz-field" data-budget-question>
        <label class="field">${t.names[0]}<input name="name" maxlength="80" placeholder="${t.example}" aria-describedby="tb-budget-hint"></label>
        ${countryAvailable ? `<label class="field" for="tb-budget-country">${countryLabels.label}</label><div data-country-input="tb-budget-country" data-country-hint="tb-budget-country-hint"></div>
        <p class="muted" id="tb-budget-country-hint">${countryLabels.hint}</p>` : ''}
      </div>
      <div class="tb-quiz-field" data-budget-question hidden>
        <fieldset class="tb-budget-end-mode">
          <legend>${t.endMode}</legend>
          <label><input type="radio" name="end-mode" value="fixed" checked> ${rollingAvailable?rollingCopy[0]:t.fixed}</label>
          <label><input type="radio" name="end-mode" value="open"> ${rollingAvailable?rollingCopy[1]:t.open}</label>
        </fieldset>
        <div class="tb-budget-quiz-dates">
          <label class="field">${t.names[1]}<input name="start" type="date" aria-describedby="tb-budget-hint"></label>
          <label class="field" data-budget-end-field>${t.names[2]}<input name="end" type="date" aria-describedby="tb-budget-hint"></label>
        </div><p class="muted" data-budget-rolling hidden>${rollingAvailable?rollingCopy[2]:t.rolling}</p>
        <label class="tb-budget-renew-choice" data-budget-renew-field hidden><input name="renew" type="checkbox"> ${t.renew}</label>
        <p data-budget-days role="status"></p>
      </div>
      <div class="tb-quiz-field" data-budget-question hidden>
        <label class="field">${t.names[4]}<span class="tb-settings-threshold-input"><input name="daily" type="number" min="0.01" step="0.01" inputmode="decimal" aria-describedby="tb-budget-hint"><span data-budget-unit></span></span></label>
        <details class="tb-setup-disclosure" data-budget-currency-details>
          <summary><span data-budget-current-currency></span> · ${({fr:'Changer',en:'Change',es:'Cambiar'})[language]||'Changer'}</summary>
        <label class="field" for="tb-budget-quiz-currency">${t.names[3]}</label>
        <div class="tb-currency-combobox">
          <div class="tb-currency-query">
            <input id="tb-budget-quiz-currency" type="text" role="combobox" aria-controls="tb-budget-quiz-options" aria-expanded="false" aria-autocomplete="list" aria-describedby="tb-budget-hint" autocomplete="off" spellcheck="false" placeholder="${labels.currencyPlaceholder}"><span aria-hidden="true">⌄</span>
          </div>
          <ul id="tb-budget-quiz-options" role="listbox" aria-label="${t.names[3]}" hidden></ul>
          <p data-budget-currency-status role="status"></p>
        </div>
        </details>
        <p data-budget-total role="status"></p>
      </div>
    </div>
    <footer class="tb-guided-account-footer">
      <p data-budget-error role="alert"></p>
      <div class="tb-quiz-actions">
        <button class="btn" type="button" data-budget-back>${t.previous}</button>
        <button class="btn primary" type="submit">${t.next}</button>
        <button class="btn" type="button" data-budget-later>${t.later}</button>
      </div>
    </footer>
    </form>`;
  document.body.append(dialog);
  const form=dialog.querySelector('form');
  const element=s=>dialog.querySelector(s);
  const {name,start,end,daily}=form.elements;
  const countryPicker=countryAvailable ? mountBudgetCountryCombobox({host:element('[data-country-input]'),language,initial:initial.travel.budget_country_code}) : null;
  start.value=String(initial.travel.start_date).slice(0,10);
  end.value=String(initial.travel.end_date).slice(0,10);
  const initCur=baseCurrency||initial.period.base_currency||'EUR';
  const picker=mountCurrencyCombobox({
    input:element('#tb-budget-quiz-currency'),list:element('#tb-budget-quiz-options'),
    status:element('[data-budget-currency-status]'),
    codes:[initCur,initial.period.base_currency,...(currencies||['EUR','AUD','NZD','USD']),'XPF'],
    initial:initCur,language,noResults:labels.empty,chooseResult:labels.select,
    onChange:()=>renderSummary(),
  });
  const button=element('[type=submit]'),back=element('[data-budget-back]'),later=element('[data-budget-later]'),error=element('[data-budget-error]');
  let step=0;
  let saving=false;
  let committed=false;
  let blocked=false;
  const updateEnabled=()=>{button.disabled=saving||blocked;back.disabled=saving||blocked;later.disabled=saving;};
  function starterEnd() {
    const date=new Date(start.value+'T00:00:00Z');
    if(!Number.isFinite(+date))return '';
    date.setUTCDate(date.getUTCDate()+29);
    return date.toISOString().slice(0,10);
  }
  const inStarterMode=()=>form.elements['end-mode'].value==='open';
  const periodEnd=()=>inStarterMode()?(rollingAvailable?rollingBudgetEnd():starterEnd()):end.value;
  function renderSummary() {
    const rolling=inStarterMode();
    element('[data-budget-end-field]').hidden=rolling;
    element('[data-budget-rolling]').hidden=!rolling;
    element('[data-budget-renew-field]').hidden=rollingAvailable || !rolling || !Object.hasOwn(initial.period,'renewal_days');
    const days=budgetDraftDays(start.value,periodEnd());
    const valid=Number.isFinite(days)&&days>0;
    const endLabel=valid ? new Intl.DateTimeFormat(language||'fr',{dateStyle:'long',timeZone:'UTC'}).format(new Date(periodEnd()+'T00:00:00Z')) : '';
    element('[data-budget-days]').textContent=valid?(rollingAvailable&&rolling?t.until+' '+endLabel:t.day(days)+' · '+t.until+' '+endLabel):'';
    const currency=picker.currency();
    element('[data-budget-unit]').textContent=currency;
    element('[data-budget-current-currency]').textContent=currency;
    const amount=Number(daily.value), value=amount*days;
    const total=element('[data-budget-total]');
    if(!valid||!(amount>0)||!Number.isFinite(amount*30)||!Number.isFinite(value)){
      total.textContent='';
      return;
    }
    const format=new Intl.NumberFormat(language||'fr',{style:'currency',currency,currencyDisplay:'code'});
    const week=format.format(amount*7), month=format.format(amount*30);
    const summary={
      fr:`${week} par semaine · environ ${month} par mois (30 jours)`,
      en:`${week} per week · about ${month} per month (30 days)`,
      es:`${week} por semana · unos ${month} al mes (30 días)`,
    };
    const estimate=summary[language]||summary.fr;
    const periodTotal=`${t.total} · ${t.day(days)} : ${format.format(value)}. ${t.until} ${endLabel}.`;
    total.textContent=rolling ? (rollingAvailable?estimate:periodTotal) : `${periodTotal} ${estimate}.`;
  }
  function show(index) {
    step=index;
    element('.tb-guided-account-body').scrollTop=0;
    element('[data-budget-counter]').textContent=t.counter.replace('{n}',index+1);
    [...dialog.querySelectorAll('.tb-account-quiz-track > span')].forEach((el,i)=>el.classList.toggle('filled',i<=index));
    element('h2').textContent=t.titles[index===2?3:index];
    element('#tb-budget-hint').textContent=t.hints[index===2?3:index];
    [...dialog.querySelectorAll('[data-budget-question]')].forEach((el,i)=>{el.hidden=i!==index;});
    button.textContent=index===2?t.save:t.next;
    back.hidden=index===0;
    error.textContent='';
    renderSummary();
    element('h2').focus({preventScroll:true});
  }
  for(const field of [start,end,daily])field.addEventListener('input',renderSummary);
  for(const radio of form.elements['end-mode'])radio.addEventListener('change',renderSummary);
  back.onclick=()=>{if(!saving&&step>0)show(step-1);};
  later.onclick=()=>{if(!saving)dialog.close();};
  dialog.addEventListener('close',()=>{dialog.remove();if(!committed&&isCurrent())defer?.();},{once:true});
  dialog.addEventListener('cancel',e=>{if(saving)e.preventDefault();});
  form.onsubmit=async e=>{
    e.preventDefault();
    if(saving||blocked||!isCurrent())return;
    if(step===0&&!name.value.trim()){error.textContent=t.errors.name;name.focus();return;}
    if(step===0&&countryPicker&&!countryPicker.confirm())return;
    if(step===1&&!(budgetDraftDays(start.value,periodEnd())>0)){error.textContent=t.errors.dates;(inStarterMode()?start:end).focus();return;}
    if(step===2&&!picker.confirm())return;
    if(step<2){show(step+1);return;}
    const amount=Number(daily.value);
    if(!(amount>0)||!Number.isFinite(amount)||daily.validity.stepMismatch){error.textContent=t.errors.daily;daily.focus();return;}
    saving=true;
    updateEnabled();
    error.textContent='';
    button.textContent=t.saving;
    try {
      await save({name:name.value.trim(),start:start.value,end:periodEnd(),currency:picker.currency(),daily:amount,countryCode:countryPicker?.country()||'',rolling12:rollingAvailable&&inStarterMode(),autoRenew:!rollingAvailable&&inStarterMode()&&form.elements.renew.checked});
      if(!isCurrent()){committed=true;dialog.close();return;}
      committed=true;
      dialog.close();
      done?.();
    } catch(e) {
      const key=Object.hasOwn(t.errors,e?.message)?e.message:'offline';
      blocked=key==='unconfirmed'||key==='stale';
      error.textContent=t.errors[key];
    } finally { saving=false;updateEnabled();button.textContent=t.save; }
  };
  keepGuidedDialogInViewport(dialog);
  dialog.showModal();
  show(0);
}
