import { findPeriodForDate } from '../../core/recurringRules.js';

const translations = {
  fr: ['Répartition dans le budget','Le jour du paiement','Sur tout le mois','Sur toute la semaine (lun.–dim.)','Autour du paiement','Jours avant','Jours après','Paiement le','Budget du','au','par jour en moyenne','Période budget incomplète : le montant reste sur le jour du paiement.','Indique un nombre entier entre 0 et 31.'],
  en: ['Budget allocation','On the payment day','Across the calendar month','Across the week (Mon–Sun)','Around the payment','Days before','Days after','Payment on','Budget from','to','per day on average','Missing budget dates: the full amount stays on the payment day.','Enter a whole number from 0 to 31.'],
  es: ['Reparto en el presupuesto','El día del pago','Durante todo el mes','Durante toda la semana (lun.–dom.)','Alrededor del pago','Días antes','Días después','Pago el','Presupuesto del','al','por día de media','Faltan fechas de presupuesto: se mantiene el importe íntegro en el día del pago.','Introduce un número entero de 0 a 31.'],
};
const modes = ['payment','month','week','around'];
export const spreadText = lang => translations[lang] || translations.fr;

export function normalizeBudgetSpread(mode,before=0,after=0) {
  if (!modes.includes(mode)) throw new Error('invalid_spread');
  if (mode !== 'around') return { mode, before:0, after:0 };
  const offsets = [before,after].map(Number);
  if (offsets.some(n=>!Number.isInteger(n)||n<0||n>31)) throw new Error('invalid_spread');
  return {mode,before:offsets[0],after:offsets[1]};
}

export function recurringBudgetWindow(due, {mode,before,after} = {}) {
  const date = new Date(`${due}T00:00:00Z`);
  const iso = d => d.toISOString().slice(0,10);
  if (!Number.isFinite(+date)||iso(date)!==due) return null;
  const range = normalizeBudgetSpread(mode || 'payment',before,after);
  const first=new Date(date), last=new Date(date);
  if (range.mode==='month') { first.setUTCDate(1); last.setUTCMonth(last.getUTCMonth()+1,0); }
  if (range.mode==='week') { const offset=(date.getUTCDay()+6)%7; first.setUTCDate(date.getUTCDate()-offset);last.setUTCDate(date.getUTCDate()+6-offset); }
  if (range.mode==='around') { first.setUTCDate(date.getUTCDate()-range.before);last.setUTCDate(date.getUTCDate()+range.after); }
  return {start:iso(first),end:iso(last),days:Math.round((last-first)/86400000)+1};
}

export function spreadHasBudgetCoverage(range, periods, travelId) {
  if (!range || !Number.isInteger(range.days) || range.days<1 || range.days>63) return false;
  const day = new Date(range.start + 'T00:00:00Z');
  for (let n=0;n<range.days;n++,day.setUTCDate(day.getUTCDate()+1)) {
    if (!findPeriodForDate(periods,travelId,day.toISOString().slice(0,10))) return false;
  }
  return true;
}

export function renderBudgetSpreadFields(config, lang) {
  const [label,...text] = spreadText(lang);
  return `<div class="field field--span-2" id="rr-spread-block"><label for="rr-budget-spread">${label}</label><select id="rr-budget-spread">${modes.map((m,i) => `<option value="${m}"${config.mode===m?' selected':''}>${text[i]}</option>`).join('')}</select></div>
  <div class="field field--span-3" id="rr-spread-before-wrap"><label for="rr-spread-before">${text[4]}</label><input id="rr-spread-before" type="number" min="0" max="31" step="1" value="${config.before}"></div>
  <div class="field field--span-3" id="rr-spread-after-wrap"><label for="rr-spread-after">${text[5]}</label><input id="rr-spread-after" type="number" min="0" max="31" step="1" value="${config.after}"></div>
  <p class="muted field--span-2" id="rr-spread-preview" role="status"></p>`;
}
