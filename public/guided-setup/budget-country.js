import { loadRealStartStyles } from './real-start.js';

// ISO 3166-1 alpha-2 countries and territories, independent from benchmarks.
const codes = new Set("AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" "));
const copy = {
  fr: {label:"Pays du budget (facultatif)", blank:"Aucun pays", hint:"Ce choix ne modifie pas la devise.", placeholder:"Rechercher ou choisir un pays", empty:"Aucun pays trouvé.", choose:"Choisis un pays dans la liste ou efface la recherche."},
  en: {label:"Budget country (optional)", blank:"No country", hint:"This choice does not change the currency.", placeholder:"Search or choose a country", empty:"No countries found.", choose:"Choose a country from the list or clear the search."},
  es: {label:"País del presupuesto (opcional)", blank:"Sin país", hint:"Esta opción no cambia la moneda.", placeholder:"Buscar o elegir un país", empty:"No se encontraron países.", choose:"Elige un país de la lista o borra la búsqueda."},
};
export const budgetCountryCopy = language => copy[language] || copy.fr;
export const isBudgetCountryCode = code => codes.has(code);
export function mountNewBudgetCountry(language) {
  const host = document.querySelector('[data-country-input="tb-vcountry"]');
  return host ? mountBudgetCountryCombobox({host, language}) : null;
}

export function mountBudgetCountryCombobox({host,language,initial}) {
  loadRealStartStyles();
  const lang=Object.hasOwn(copy,language)?language:"fr";
  const labels=copy[lang];
  const names=typeof Intl.DisplayNames==="function"?new Intl.DisplayNames([lang],{type:"region"}):null;
  const collator=new Intl.Collator(lang);
  const clean=value=>String(value).normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase();
  const none={code:'',name:labels.blank,terms:[clean(labels.blank)]};
  const choices=[...codes].map(code=>{
    const name=names?.of(code)||code;
    const terms=[clean(code),clean(name)];
    if(code==='PF')terms.push('tahiti');
    return {code,name,terms};
  }).sort((a,b)=>collator.compare(a.name,b.name));
  const rows=[none,...choices];
  let selected=choices.find(row=>row.code===initial)||none;
  let shown=[], active=-1, open=false;
  const input=document.createElement('input');
  input.id=host.dataset.countryInput;
  input.type='text';
  input.autocomplete='off';
  input.spellcheck=false;
  input.maxLength=100;
  input.placeholder=labels.placeholder;
  input.setAttribute('role','combobox');
  input.setAttribute('aria-autocomplete','list');
  input.setAttribute('aria-expanded','false');

  const list=document.createElement('ul');
  list.id=input.id+'-options';
  list.setAttribute('role','listbox');
  list.setAttribute('aria-label',labels.label);
  list.hidden=true;
  input.setAttribute('aria-controls',list.id);
  const status=document.createElement('p');
  status.id=input.id+'-status';
  status.setAttribute('role','status');
  input.setAttribute('aria-describedby',[host.dataset.countryHint,status.id].filter(Boolean).join(' '));
  const query=document.createElement('div');
  query.className='tb-budget-country-query';
  const indicator=document.createElement('span');
  indicator.textContent='⌄';
  indicator.setAttribute('aria-hidden','true');
  query.append(input,indicator);
  host.classList.add('tb-budget-country-combobox');
  host.replaceChildren(query,status,list);

  const close=()=>{
    open=false;
    list.hidden=true;
    input.setAttribute('aria-expanded','false');
    input.removeAttribute('aria-activedescendant');
  };
  const choose=row=>{
    selected=row;
    input.value=row.code?row.name:'';
    input.removeAttribute('aria-invalid');
    status.textContent='';
    close();
  };
  function highlight(index){
    active=index;
    [...list.children].forEach((item,i)=>item.classList.toggle('is-current',i===active));
    if(active<0){input.removeAttribute('aria-activedescendant');return;}
    const item=list.children[active];
    input.setAttribute('aria-activedescendant',item.id);
    const listBox=list.getBoundingClientRect(), itemBox=item.getBoundingClientRect();
    if(itemBox.top<listBox.top)list.scrollTop+=itemBox.top-listBox.top;
    else if(itemBox.bottom>listBox.bottom)list.scrollTop+=itemBox.bottom-listBox.bottom;
  }
  function matches(queryValue){
    const term=clean(queryValue);
    if(!term)return rows;
    const score=row=>row.terms.includes(term)?0:row.terms.some(value=>value.startsWith(term))?1:2;
    return rows.filter(row=>row.terms.some(value=>value.includes(term))).sort((a,b)=>score(a)-score(b));
  }
  function show(queryValue){
    shown=matches(queryValue);
    const fragment=document.createDocumentFragment();
    for(const row of shown){
      const option=document.createElement('li');
      option.id=list.id+'-'+(row.code||'none');
      option.setAttribute('role','option');
      option.setAttribute('aria-selected',String(row===selected));
      option.textContent=row.name;
      if(row.code){
        const code=document.createElement('small');
        code.textContent=row.code;
        code.setAttribute('aria-hidden','true');
        option.append(code);
      }
      option.addEventListener('pointerdown',event=>{if(event.pointerType==='mouse')event.preventDefault();});
      option.addEventListener('click',()=>choose(row));
      fragment.append(option);
    }
    list.replaceChildren(fragment);
    open=true;
    list.hidden=!shown.length;
    list.scrollTop=0;
    input.setAttribute('aria-expanded',String(!list.hidden));
    status.textContent=shown.length?'':labels.empty;
    highlight(-1);
  }
  function confirm(){
    const term=clean(input.value);
    if(!term){choose(none);return true;}
    if(input.value===selected.name){choose(selected);return true;}
    const result=matches(term);
    const exact=result.filter(row=>row.terms.includes(term));
    if(exact.length===1 || result.length===1){choose(exact[0]||result[0]);return true;}
    input.focus();
    show(input.value);
    input.setAttribute('aria-invalid','true');
    status.textContent=result.length?labels.choose:labels.empty;
    return false;
  }
  choose(selected);
  input.addEventListener('click',()=>{
    if(open)return;
    const unchanged=input.value===selected.name;
    show(unchanged?'':input.value);
    if(unchanged)input.select();
  });
  input.addEventListener('input',()=>{input.removeAttribute('aria-invalid');show(input.value);});
  input.addEventListener('blur',()=>{
    setTimeout(()=>{if(document.activeElement!==input)close();},180);
  });
  input.addEventListener('keydown',event=>{
    if(event.isComposing)return;
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){
      event.preventDefault();
      if(!open)show(input.value===selected.name?'':input.value);
      if(shown.length)highlight(active<0?(event.key==='ArrowDown'?0:shown.length-1):
        (active+(event.key==='ArrowDown'?1:-1)+shown.length)%shown.length);
    }else if(event.key==='Enter'&&open){
      event.preventDefault();
      if(active>=0)choose(shown[active]);else confirm();
    }else if(event.key==='Escape'&&open){
      event.preventDefault();event.stopPropagation();choose(selected);
    }
  });
  return {country:()=>selected.code,confirm};
}
