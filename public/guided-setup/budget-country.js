// ISO 3166-1 alpha-2 countries and territories, independent from benchmarks.
const codes = new Set("AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" "));
const copy = {
  fr: {label:"Pays du budget (facultatif)", blank:"Aucun pays", hint:"Ce choix ne modifie pas la devise."},
  en: {label:"Budget country (optional)", blank:"No country", hint:"This choice does not change the currency."},
  es: {label:"País del presupuesto (opcional)", blank:"Sin país", hint:"Esta opción no cambia la moneda."},
};
export const budgetCountryCopy = language => copy[language] || copy.fr;
export const isBudgetCountryCode = code => codes.has(code);
export function mountBudgetCountrySelect({select,language}) {
  const lang=Object.hasOwn(copy,language)?language:"fr";
  const names=typeof Intl.DisplayNames==="function"?new Intl.DisplayNames([lang],{type:"region"}):null;
  const collator=new Intl.Collator(lang);
  const choices=[...codes].map(code=>[code,names?.of(code)||code]).sort((a,b)=>collator.compare(a[1],b[1]));
  select.replaceChildren(new Option(copy[lang].blank,""),...choices.map(([code,name])=>new Option(name,code)));
  return ()=>isBudgetCountryCode(select.value)?select.value:"";
}
