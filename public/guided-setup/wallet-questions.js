import { loadRealStartStyles } from './real-start.js';
import { mountCurrencyCombobox } from './currency-combobox.js';
const stepCopy={
  fr:{type:'Quel type de wallet veux-tu ajouter ?', typeHelp:'Choisis ce que tu veux suivre. Pour une carte, tu peux aussi indiquer son réseau.', choose:'Choisir un type', typeRequired:'Choisis un type de wallet.', noResults:'Aucune devise trouvée.', chooseResult:'Choisis une devise dans la liste.'},
  en:{type:'What kind of wallet do you want to add?', typeHelp:'Choose what you want to track. For a card, you can also choose its network.', choose:'Choose a type', typeRequired:'Choose a wallet type.', noResults:'No matching currency.', chooseResult:'Choose a currency from the list.'},
  es:{type:'¿Qué tipo de cartera quieres añadir?', typeHelp:'Elige lo que quieres seguir. Si es una tarjeta, también puedes elegir su red.', choose:'Elige un tipo', typeRequired:'Elige un tipo de cartera.', noResults:'No se encontró ninguna moneda.', chooseResult:'Elige una moneda en la lista.'}
};
const translations={
  fr:{name:'Comment veux-tu appeler ce wallet ?', nameHelp:'Choisis un nom facile à reconnaître : « Compte courant », « Carte voyage » ou « Espèces ».', currency:'Dans quelle devise est-il ?', currencyHelp:'Indique la devise réellement utilisée dans ce wallet, même si ton budget est dans une autre devise.', balance:'Quel est son solde de départ ?', balanceHelp:'Indique ce qu’il contient déjà. Si c’est une carte reliée à un compte déjà ajouté, ne compte pas le même argent deux fois.',back:'Retour',next:'Continuer',save:'Créer le wallet',progress:'Premiers pas · 3/4 · {n}/4',required:'Donne un nom à ce wallet.'},
  en:{name:'What do you want to call this wallet?',nameHelp:'Pick a recognisable name, like “Current account”, “Travel card” or “Cash”.',currency:'What currency is it in?',currencyHelp:'Use the actual wallet currency, even if your budget uses another currency.',balance:'What’s its starting balance?',balanceHelp:'Enter what is already in it. Avoid counting the same money twice for a card tied to an account you have added.',back:'Back',next:'Continue',save:'Create wallet',progress:'First steps · 3/4 · {n}/4',required:'Give this wallet a name.'},
  es:{name:'¿Cómo quieres llamar a esta cartera?',nameHelp:'Ponle un nombre fácil de reconocer: «Cuenta corriente», «Tarjeta de viaje» o «Efectivo».',currency:'¿En qué moneda está?',currencyHelp:'Elige la moneda real de la cartera, aunque el presupuesto esté en otra moneda.',balance:'¿Cuál es su saldo inicial?',balanceHelp:'Indica cuánto tiene ya. No cuentes dos veces el mismo dinero si la tarjeta está asociada a una cuenta que ya añadiste.',back:'Atrás',next:'Continuar',save:'Crear cartera',progress:'Primeros pasos · 3/4 · {n}/4',required:'Ponle un nombre a esta cartera.'},
};

export function attachWalletQuestions(backdrop,language,defaultType) {
  const box=backdrop.querySelector('.tb-dlg');
  const body=backdrop.querySelector('.tb-dlg-b'), footer=backdrop.querySelector('.tb-dlg-f');
  const submit=backdrop.querySelector('#tbWCreate'), error=backdrop.querySelector('#tbWErr');
  if(!box||!body||!footer||!submit||!error)return false;
  loadRealStartStyles();
  box.classList.add('tb-wallet-guide');
  const t={...(translations[language]||translations.fr),...(stepCopy[language]||stepCopy.fr)};
  const title=box.querySelector('.tb-dlg-h');
  const help=document.createElement('p'),label=document.createElement('p');
  help.id='tb-wallet-guide-hint';
  label.className='tb-wallet-guide-progress';
  title.before(label);
  body.prepend(help);
  title.id='tb-wallet-guide-title';
  box.removeAttribute('aria-label');
  box.setAttribute('aria-labelledby',title.id);
  const fields=['#tbWType','#tbWName','#tbWCur','#tbWBal'].map(id=>box.querySelector(id));
  const [type,name,currency]=fields;
  if(!defaultType){
    type.prepend(new Option(t.choose,''));
    type.value='';
    type.dispatchEvent(new Event('change',{bubbles:true}));
  }
  const combo=document.createElement('div');
  combo.className='tb-currency-combobox';
  const query=document.createElement('input'), list=document.createElement('ul'), status=document.createElement('small');
  query.id='tbWCurrencySearch'; query.type='text'; query.autocomplete='off';
  query.setAttribute('role','combobox'); query.setAttribute('aria-autocomplete','list');
  query.setAttribute('aria-haspopup','listbox');
  list.id='tbWCurrencyResults'; list.setAttribute('role','listbox');
  query.setAttribute('aria-controls',list.id);
  query.setAttribute('aria-describedby',help.id);
  status.setAttribute('role','status');
  combo.append(query,list,status);
  currency.before(combo);
  currency.hidden=true;
  currency.closest('.tb-dlg-row').querySelector('label').htmlFor=query.id;
  const picker=mountCurrencyCombobox({
    input:query,list,status,codes:[...currency.options].map(o=>o.value),initial:currency.value,
    language,noResults:t.noResults,chooseResult:t.chooseResult,
    onChange:code=>{currency.value=code;currency.dispatchEvent(new Event('change',{bubbles:true}));},
  });
  const groups=fields.map(el=>el.closest('.tb-dlg-row'));
  for(const field of fields)field.setAttribute('aria-describedby',help.id);
  const network=box.querySelector('#tbWCard')?.closest('.tb-dlg-row') || box.querySelector('[data-wallet-card-network]');
  if (network) groups[0].after(network);
  const savings=box.querySelector('[data-wallet-savings-lock]') || box.querySelector('#tbWBlocked')?.closest('.tb-dlg-row');
  const back=document.createElement('button');
  back.type='button';back.className='tb-dlg-btn';back.textContent=t.back;
  footer.insertBefore(back,submit);
  const stepTitles=[t.type,t.name,t.currency,t.balance], hints=[t.typeHelp,t.nameHelp,t.currencyHelp,t.balanceHelp];
  let step=0;
  const show=n=>{
    step=n;label.textContent=t.progress.replace('{n}',n+1);title.textContent=stepTitles[n];help.textContent=hints[n];
    for(const row of body.children) {
      if(row!==help&&row!==error) row.toggleAttribute('data-wallet-guide-hidden',row!==groups[step]&&!(step===0&&row===network)&&!(step===3&&row===savings));
    }
    error.textContent='';error.style.display='none';
    back.hidden=step===0;
    submit.textContent=step===3?t.save:t.next;
    (n===2?query:fields[n]).focus();
  };
  const advance=()=>{
    const mark=(message,field)=>{error.textContent=message;error.style.display='block';field.focus();};
    if(step===0&&!type.value)return mark(t.typeRequired,type);
    if(step===1&&!name.value.trim())return mark(t.required,name);
    if(step===2&&!picker.confirm())return;
    if(step<3)show(step+1);
  };
  back.onclick=()=>show(step-1);
  submit.addEventListener('click',e=>{
    if(step<3){e.stopImmediatePropagation();advance();}
    else if(e.detail>1){e.stopImmediatePropagation();}
  },true);
  backdrop.addEventListener('keydown',e=>{
    if(e.key==='Enter'&&!e.isComposing&&step===1&&e.target===name){
      e.preventDefault();e.stopImmediatePropagation();advance();
    }
  },true);
  show(0);
  return true;
}
