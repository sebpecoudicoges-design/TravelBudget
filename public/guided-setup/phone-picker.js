// ITU E.164 national numbering plans: https://www.itu.int/oth/t0202/en.
// NANP territories share +1.
// Accept explicit international input for any number outside the listed regions.
const callingCodes = Object.fromEntries(`
AC247 AD376 AE971 AF93 AG1 AI1 AL355 AM374 AO244 AR54 AS1 AT43 AU61 AW297 AX358 AZ994
BA387 BB1 BD880 BE32 BF226 BG359 BH973 BI257 BJ229 BL590 BM1 BN673 BO591 BQ599 BR55 BS1 BT975 BW267 BY375 BZ501
CA1 CC61 CD243 CF236 CG242 CH41 CI225 CK682 CL56 CM237 CN86 CO57 CR506 CU53 CV238 CW599 CX61 CY357 CZ420
DE49 DJ253 DK45 DM1 DO1 DZ213 EC593 EE372 EG20 EH212 ER291 ES34 ET251 FI358 FJ679 FK500 FM691 FO298 FR33
GA241 GB44 GD1 GE995 GF594 GG44 GH233 GI350 GL299 GM220 GN224 GP590 GQ240 GR30 GT502 GU1 GW245 GY592
HK852 HN504 HR385 HT509 HU36 ID62 IE353 IL972 IM44 IN91 IO246 IQ964 IR98 IS354 IT39
JE44 JM1 JO962 JP81 KE254 KG996 KH855 KI686 KM269 KN1 KP850 KR82 KW965 KY1 KZ7
LA856 LB961 LC1 LI423 LK94 LR231 LS266 LT370 LU352 LV371 LY218 MA212 MC377 MD373 ME382 MF590 MG261 MH692 MK389 ML223 MM95 MN976 MO853 MP1 MQ596 MR222 MS1 MT356 MU230 MV960 MW265 MX52 MY60 MZ258
NA264 NC687 NE227 NF672 NG234 NI505 NL31 NO47 NP977 NR674 NU683 NZ64 OM968
PA507 PE51 PF689 PG675 PH63 PK92 PL48 PM508 PR1 PS970 PT351 PW680 PY595 QA974
RE262 RO40 RS381 RU7 RW250 SA966 SB677 SC248 SD249 SE46 SG65 SH290 SI386 SJ47 SK421 SL232 SM378 SN221 SO252 SR597 SS211 ST239 SV503 SX1 SY963 SZ268
TA290 TC1 TD235 TG228 TH66 TJ992 TK690 TL670 TM993 TN216 TO676 TR90 TT1 TV688 TW886 TZ255
UA380 UG256 US1 UY598 UZ998 VA39 VC1 VE58 VG1 VI1 VN84 VU678 WF681 WS685 XK383 YE967 YT262 ZA27 ZM260 ZW263
`.trim().split(/\s+/).map(entry => [entry.slice(0,2), entry.slice(2)]));
const trunkZero = new Set('AU BE CH DE FR GB IE IN JP KR MA NZ NL PK RO SE TR ZA'.split(' '));
const clean = value => String(value || '').trim().replace(/[\s().-]/g,'');
export function internationalPhone(value, region) {
  const number = clean(value);
  if (!number) return '';
  if (number.startsWith('+')) return number;
  if (number.startsWith('00')) return '+' + number.slice(2);
  if (!/^\d+$/.test(number) || !callingCodes[region]) return number;
  return '+' + callingCodes[region] + (trunkZero.has(region) ? number.replace(/^0/, '') : number);
}
export function splitInternationalPhone(value, fallback) {
  const phone = clean(value);
  if (!/^\+[1-9]\d+$/.test(phone)) return {region:fallback, number:String(value || '')};
  const candidates = Object.entries(callingCodes).filter(([, prefix]) => phone.startsWith('+' + prefix));
  const longest = Math.max(0, ...candidates.map(([, prefix])=>prefix.length));
  const best = candidates.filter(([, prefix])=>prefix.length===longest);
  if (!best.length || phone.length <= longest+1) return {region:fallback, number:phone};
  const preferred = ['US','GB','FR','RU','AU','FI','NO','IT','MA','GP','RE','CW'];
  const match = best.find(([region])=>region===fallback) || preferred.map(region=>best.find(([code])=>code===region)).find(Boolean) || best[0];
  return {region:match[0], number:phone.slice(longest+1)};
}

const copy = {
  fr: { country:'Pays ou territoire', search:'Rechercher un pays ou un indicatif', empty:'Aucun résultat', number:'Numéro sans indicatif', invalid:'Vérifie l’indicatif et le numéro WhatsApp.' },
  en: { country:'Country or territory', search:'Search for a country or calling code', empty:'No results', number:'Phone number without calling code', invalid:'Check the calling code and WhatsApp number.' },
  es: { country:'País o territorio', search:'Buscar un país o un prefijo', empty:'Sin resultados', number:'Número sin prefijo', invalid:'Comprueba el prefijo y el número de WhatsApp.' },
};
const flag = region => Array.from(region, letter=>String.fromCodePoint(127462+letter.charCodeAt(0)-65)).join('');
const searchKey = value => value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
export function mountPhonePicker({root, input, initial, language}) {
  const t = copy[language] || copy.fr;
  const names = new Intl.DisplayNames([language || 'fr'],{type:'region'});
  let localeRegion;
  try { localeRegion = new Intl.Locale(navigator.language).region; } catch {}
  const fallback = callingCodes[localeRegion] ? localeRegion : ({en:'GB',es:'ES'})[language] || 'FR';
  let {region, number} = splitInternationalPhone(initial, fallback);
  let changed = false;
  input.value = number;
  input.addEventListener('input',()=>{changed=true;});
  input.placeholder = t.number;
  const details = document.createElement('details');
  details.className = 'tb-phone-choice';
  const summary = document.createElement('summary');
  const pane = document.createElement('div');
  const search = document.createElement('input');
  search.type = 'search';
  search.autocomplete = 'off';
  search.placeholder = t.search;
  search.setAttribute('aria-label',t.search);
  const list = document.createElement('ul');
  list.setAttribute('aria-label',t.country);
  pane.append(search,list);
  details.append(summary,pane);
  root.prepend(details);
  const entries = Object.entries(callingCodes)
    .map(([iso,prefix])=>({iso,prefix,name:names.of(iso) || iso}))
    .sort((a,b)=>a.name.localeCompare(b.name,language));
  const drawSummary = () => {
    const name = names.of(region) || region;
    summary.textContent = flag(region) + ' +' + callingCodes[region];
    summary.setAttribute('aria-label',t.country + ' : ' + name + ' +' + callingCodes[region]);
  };
  const drawList = () => {
    const term = searchKey(search.value);
    const matching = entries.filter(item=> searchKey(item.name + ' ' + item.iso + ' +' + item.prefix).includes(term));
    list.replaceChildren(...matching.map(({iso,prefix,name})=>{
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.type='button';
      button.textContent=flag(iso) + ' ' + name + ' (+' + prefix + ')';
      if (iso === region) button.setAttribute('aria-current','true');
      button.onclick=()=>{
        changed ||= region !== iso;
        region = iso;
        details.open = false;
        drawSummary();
        input.focus({preventScroll:true});
      };
      li.append(button);
      return li;
    }));
    if (!list.children.length) {
      const li = document.createElement('li');
      li.textContent = t.empty;
      list.append(li);
    }
  };
  drawSummary();
  drawList();
  details.addEventListener('toggle',()=>{
    if (details.open) {
      search.value='';
      drawList();
      search.focus({preventScroll:true});
    }
  });
  search.addEventListener('input',drawList);
  details.addEventListener('keydown',event=>{
    if (details.open && event.key==='Escape') {
      event.preventDefault();
      details.open=false;
      summary.focus();
    }
  });
  input.addEventListener('change',()=>{
    const typed = clean(input.value);
    if (!/^(?:\+|00)[1-9]\d+$/.test(typed)) return;
    const parsed = splitInternationalPhone(typed.replace(/^00/,'+'),region);
    region = parsed.region;
    input.value = parsed.number;
    drawSummary();
  });
  return {
    value:()=>changed || input.value !== number ? internationalPhone(input.value,region) : clean(initial),
    invalid:t.invalid
  };
}
