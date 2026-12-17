import { isBudgetCountryCode } from "./budget-country.js";

const rawDate = value => String(value || '').slice(0,10);
export function budgetDraftDays(start,end) {
  const ms = raw => {
    if(!/^\d{4}-\d{2}-\d{2}$/.test(raw))return NaN;
    const date=new Date(raw+'T00:00:00Z');
    return Number.isFinite(+date)&&date.toISOString().slice(0,10)===raw ? +date : NaN;
  };
  return (ms(end)-ms(start))/86400000+1;
}

export function rollingBudgetEnd(today = new Date()) {
  const year = today.getFullYear()+1;
  const month = today.getMonth();
  const lastDay = new Date(year, month+1, 0).getDate();
  const pad = n => String(n).padStart(2,'0');
  return Number.isFinite(lastDay) ? `${year}-${pad(month+1)}-${pad(Math.min(today.getDate(),lastDay))}` : '';
}

const cols = {
  travel:'id,user_id,name,start_date,end_date,base_currency',
  period:'id,user_id,travel_id,start_date,end_date,base_currency,eur_base_rate,daily_budget_base',
  segment:'id,user_id,period_id,start_date,end_date,base_currency,daily_budget_base,fx_mode,eur_base_rate_fixed',
};
const fieldMatch=(a,b)=>Object.keys(b).every(key=>a&&String(a[key]??'')===String(b[key]??''));

export async function readFirstBudgetDraft({sb,tables,uid,marker,isCurrent}) {
  if(!marker?.travelId||!marker?.periodId||!isCurrent()) return null;
  const withRolling = async (query, columns) => {
    const result=await query(columns+',rolling_12_months');
    return result.error&&/rolling_12_months/i.test(String(result.error.message||'')) ? query(columns) : result;
  };
  const fetchPeriod=async()=>{
    const query=(columns)=>sb.from(tables.periods).select(columns).eq('id',marker.periodId).eq('user_id',uid).maybeSingle();
    const res=await withRolling(query,cols.period+',renewal_days');
    if(res.error&&/renewal_days/i.test(String(res.error.message||'')))return query(cols.period);
    return res;
  };
  const fetchTravel = async () => {
    const query = columns => sb.from(tables.travels).select(columns).eq('id',marker.travelId).eq('user_id',uid).maybeSingle();
    const res = await withRolling(query,cols.travel+',budget_country_code');
    return res.error && /budget_country_code/i.test(String(res.error.message||'')) ? withRolling(query,cols.travel) : res;
  };
  const [travel,period,segments,wallets,transactions,periods] = await Promise.all([
    fetchTravel(),
    fetchPeriod(),
    sb.from(tables.budget_segments).select(cols.segment).eq('period_id',marker.periodId).eq('user_id',uid).limit(2),
    sb.from(tables.wallets).select('id').eq('travel_id',marker.travelId).eq('user_id',uid).limit(1),
    sb.from(tables.transactions).select('id').eq('travel_id',marker.travelId).eq('user_id',uid).limit(1),
    sb.from(tables.periods).select('id').eq('travel_id',marker.travelId).eq('user_id',uid).limit(2),
  ]);
  if(!isCurrent())return null;
  if([travel,period,segments,wallets,transactions,periods].some(result=>result.error))throw Error('offline');
  const t=travel.data,p=period.data,s=segments.data?.[0];
  if(!t||!p||!s||p.travel_id!==t.id||segments.data.length!==1||wallets.data?.length||transactions.data?.length||
    periods.data?.length!==1||Number(p.daily_budget_base)!==0||Number(s.daily_budget_base)!==0||
    [p,s].some(row=>rawDate(row.start_date)!==rawDate(t.start_date)||rawDate(row.end_date)!==rawDate(t.end_date)))return null;
  return {travel:t,period:p,segment:s};
}

export async function saveFirstBudgetDraft(context, initial, draft, getRate) {
  const {sb,tables,uid,isCurrent}=context;
  const {name,start,end,currency,daily,autoRenew,rolling12,countryCode}=draft;
  if(!String(name).trim()||String(name).length>80||!Number.isFinite(budgetDraftDays(start,end))||budgetDraftDays(start,end)<1||
    !/^[A-Z]{3}$/.test(currency)||!Number.isFinite(daily)||daily<=0)throw Error('invalid');
  const current=await readFirstBudgetDraft(context);
  if(!current||!Object.keys(initial).every(key=>fieldMatch(current[key],initial[key])))throw Error('stale');
  const rate=currency==='EUR'?1:await getRate(currency);
  if(!Number.isFinite(rate)||rate<=0)throw Error('fx');
  const dates={start_date:start,end_date:end,base_currency:currency};
  const renewalAvailable=Object.hasOwn(current.period,'renewal_days');
  if(autoRenew && !renewalAvailable)throw Error('renewal');
  const rollingAvailable=Object.hasOwn(current.period,'rolling_12_months')&&Object.hasOwn(current.travel,'rolling_12_months');
  if(rolling12 && !rollingAvailable)throw Error('renewal');
  const rolling=rollingAvailable?{rolling_12_months:!!rolling12}:{};
  const renewal=renewalAvailable?{renewal_days:!rolling12&&autoRenew?30:null}:{};
  if (countryCode && (!Object.hasOwn(current.travel,'budget_country_code') || !isBudgetCountryCode(countryCode))) throw Error('invalid');
  const country = Object.hasOwn(current.travel,'budget_country_code') ? {budget_country_code:countryCode||null} : {};
  const roles=[
    [tables.travels,current.travel,{...dates,name,...rolling,...country}],
    [tables.periods,current.period,{...dates,eur_base_rate:rate,daily_budget_base:daily,...renewal,...rolling}],
    [tables.budget_segments,current.segment,{...dates,daily_budget_base:daily,fx_mode:currency==='EUR'?'fixed':'live_ecb',eur_base_rate_fixed:rate}],
  ];
  const narrow=(table,id,wanted,payload)=>{
    let change=sb.from(table).update(payload).eq('id',id).eq('user_id',uid);
    for(const [key,value] of Object.entries(wanted)){
      change=value===null?change.is(key,null):change.eq(key,value);
    }
    return change.select('id').maybeSingle();
  };
  const applied=[];
  try {
    for(const [table,old,patch] of roles) {
      if(!isCurrent())throw Error('stale');
      const previous=Object.fromEntries(Object.keys(patch).map(key=>[key,old[key]??null]));
      // Conditional change: don't overwrite edits from another session.
      let res;
      try { res=await narrow(table,old.id,previous,patch); }
      catch (_) { throw Error('unconfirmed'); }
      if(res.error)throw Error('unconfirmed');
      if(!res.data?.id)throw Error('stale');
      applied.push([table,old.id,patch,previous]);
    }
  } catch(error) {
    // Restore only confirmed changes, only if they still match our own write.
    let uncertain=error.message==='unconfirmed';
    for(const [table,id,patch,previous] of applied.reverse()){
      if(!isCurrent()){uncertain=true;break;}
      try {const result=await narrow(table,id,patch,previous); if(result.error||!result.data?.id)uncertain=true;}
      catch(_){uncertain=true;}
    }
    if(uncertain)throw Error('unconfirmed');
    throw error;
  }
}
