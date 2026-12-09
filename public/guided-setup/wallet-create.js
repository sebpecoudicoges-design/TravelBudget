import { mountCurrencyCombobox } from './currency-combobox.js';

const translations = {
  fr:{intro:'Ajoute un compte, une carte ou une réserve.',choose:'Choisir un type', saving:'Création…', discard:'Quitter sans créer ce wallet ?', noResults:'Aucune devise trouvée.', chooseResult:'Choisis une devise dans la liste.', available:'Disponible', blocked:'Le montant bloqué ne peut pas dépasser le solde positif.', balance:'Saisis un solde valide.', name:'Donne un nom à ce wallet.', type:'Choisis un type de wallet.', nameSamples:{bank:'Ex. Compte courant',cash:'Ex. Espèces voyage',card:'Ex. Carte voyage',savings:'Ex. Livret',other:'Ex. Cagnotte'},cardNote:'Aucun numéro de carte demandé.', savingsNote:'C’est la partie du solde que tu ne peux pas utiliser. Mets ce montant à jour si elle se débloque.'},
  en:{intro:'Add an account, card or savings pot.',choose:'Choose a type',saving:'Creating…',discard:'Leave without creating this wallet?',noResults:'No matching currency.',chooseResult:'Choose a currency from the list.',available:'Available',blocked:'The locked amount cannot exceed the positive balance.',balance:'Enter a valid balance.',name:'Name this wallet.',type:'Choose a wallet type.',nameSamples:{bank:'E.g. Current account',cash:'E.g. Travel cash',card:'E.g. Travel card',savings:'E.g. Savings',other:'E.g. Other funds'},cardNote:'No card number required.',savingsNote:'This is the part of the balance you cannot use. Update the amount when funds are unlocked.'},
  es:{intro:'Añade una cuenta, tarjeta o reserva.',choose:'Elige un tipo',saving:'Creando…',discard:'¿Salir sin crear esta cartera?',noResults:'No se encontró ninguna moneda.',chooseResult:'Elige una moneda de la lista.',available:'Disponible',blocked:'El importe bloqueado no puede superar el saldo positivo.',balance:'Introduce un saldo válido.',name:'Pon un nombre a la cartera.',type:'Elige un tipo de cartera.',nameSamples:{bank:'Ej. Cuenta corriente',cash:'Ej. Efectivo para viajar',card:'Ej. Tarjeta de viaje',savings:'Ej. Ahorros',other:'Ej. Otros fondos'},cardNote:'No se pide el número de la tarjeta.',savingsNote:'Es la parte del saldo que no puedes usar. Actualiza el importe cuando se desbloquee.'}
};
export const walletCreateText = language => translations[language] || translations.fr;
const number = input => Number(String(input || '').trim().replace(',','.'));
export function mountStandardWallet(backdrop, language, defaultType, network, locked) {
  const t = walletCreateText(language);
  const q = selector => backdrop.querySelector(selector);
  const panel=q('.tb-dlg'), title=q('.tb-dlg-h'), body=q('.tb-dlg-b');
  const type=q('#tbWType'), name=q('#tbWName'), currency=q('#tbWCur'), balance=q('#tbWBal');
  const networkRow=q('[data-wallet-card-network]'), savingsRow=q('[data-wallet-savings-lock]'), blocked=savingsRow.querySelector('input');
  const error=q('#tbWErr');
  const row=field=>field.closest('.tb-dlg-row');
  if (!['bank','card','cash','savings','other'].includes(defaultType)) {
    type.prepend(new Option(t.choose,''));
    type.value='';
    type.dispatchEvent(new Event('change',{bubbles:true}));
  } else {
    type.value=defaultType;
    type.dispatchEvent(new Event('change',{bubbles:true}));
  }
  panel.classList.add('tb-wallet-standard');
  title.id='tbWStandardTitle';
  panel.removeAttribute('aria-label');
  panel.setAttribute('aria-labelledby',title.id);
  const intro=document.createElement('p');
  intro.className='tb-wallet-intro muted';
  intro.textContent=t.intro;
  body.prepend(intro,row(type),row(name),row(currency),row(balance),networkRow,savingsRow,error);
  const typeHint=row(type).querySelector('.hint');
  if(typeHint)typeHint.hidden=true;
  const savingsHint=savingsRow.querySelector('.hint');
  if(savingsHint)savingsHint.textContent=t.savingsNote;
  const cardNote=document.createElement('small');
  cardNote.className='muted';
  cardNote.textContent=t.cardNote;
  networkRow.append(cardNote);
  const shell=document.createElement('div');
  shell.className='tb-wallet-currency';
  const input=document.createElement('input');
  input.id='tbWStandardCurrency';
  input.type='text';
  input.autocomplete='off';
  input.spellcheck=false;
  input.setAttribute('role','combobox');
  input.setAttribute('aria-autocomplete','list');
  const list=document.createElement('ul');
  list.id='tbWStandardCurrencies';
  list.setAttribute('role','listbox');
  list.setAttribute('aria-labelledby',row(currency).querySelector('label').id='tbWStandardCurrencyLabel');
  input.setAttribute('aria-controls',list.id);
  const status=document.createElement('small');
  status.setAttribute('role','status');
  shell.append(input,list,status);
  currency.before(shell);
  currency.hidden=true;
  row(currency).querySelector('label').htmlFor=input.id;
  const unit=document.createElement('span');
  unit.id='tbWStandardCurrencyUnit'; unit.className='tb-wallet-unit';
  const amountWrap=document.createElement('div');
  amountWrap.className='tb-wallet-amount-wrap';
  balance.before(amountWrap);amountWrap.append(balance,unit);
  const available=document.createElement('output');
  available.id='tbWStandardAvailable'; available.setAttribute('for',balance.id+' '+blocked.id);
  savingsRow.append(available);
  const recalc=()=>{
    name.placeholder=t.nameSamples[type.value] || '';
    const code=currency.value;
    unit.textContent=code;
    if(type.value!=='savings') { available.textContent=''; return; }
    const total=number(balance.value), lock=number(blocked.value);
    if(!Number.isFinite(total)||!Number.isFinite(lock)||lock<0||lock>Math.max(0,total)){
      available.textContent='';return;
    }
    available.textContent=t.available+' : '+new Intl.NumberFormat(language||'fr',{style:'currency',currency:code}).format(total-lock);
  };
  const picker=mountCurrencyCombobox({input,list,status,codes:[...currency.options].map(o=>o.value),initial:currency.value,
    language,noResults:t.noResults,chooseResult:t.chooseResult,onChange:code=>{currency.value=code;recalc();}});
  for(const el of [type,name,input,balance,blocked]){
    el.setAttribute('aria-describedby',error.id+(el===balance?' '+unit.id:''));
    const reset=()=>el.removeAttribute('aria-invalid');
    el.addEventListener('input',reset);
    el.addEventListener('change',reset);
  }
  type.addEventListener('change',recalc);
  balance.addEventListener('input',recalc);
  blocked.addEventListener('input',recalc);
  error.setAttribute('role','alert');
  recalc();
  const snapshot=()=>JSON.stringify([type.value,name.value,input.value,balance.value,network(),locked()]);
  const initial=snapshot();
  return {
    dirty:()=>snapshot()!==initial,
    check(showError){
      const fail=(el,text)=>{el.setAttribute('aria-invalid','true');showError(text,el);el.focus();return false;};
      if(!type.value)return fail(type,t.type);
      if(!name.value.trim())return fail(name,t.name);
      if(!picker.confirm())return false;
      if(!Number.isFinite(number(balance.value)))return fail(balance,t.balance);
      if(type.value==='savings'){
        const b=number(blocked.value);
        if(!(b>=0 && b<=Math.max(0,number(balance.value))))return fail(blocked,t.blocked);
      }
      return true;
    }
  };
}
