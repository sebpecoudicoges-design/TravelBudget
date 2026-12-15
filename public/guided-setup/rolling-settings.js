export function mountRollingSettings({budgetHost,periodHost,travel,state,getSb,today,win=window}) {
  if (budgetHost.parentElement.querySelector('[data-budget-end-mode]')) return;
  const lang=win.tbGetLang?.() || 'fr';
  const str=(fr,en,es)=>lang==='en'?en:lang==='es'?es:fr;
  const travelId=travel.id, periodId=state.period.id;

  function mountChoice(host,kind,caption,enabled) {
    const field=document.createElement('div');
    field.className='field';
    const label=document.createElement('label');
    const select=document.createElement('select');
    select.id='tb-'+kind+'-end-mode';
    select.setAttribute('data-'+kind+'-end-mode','');
    label.htmlFor=select.id;
    label.textContent=caption;
    select.add(new Option(str('Date de fin','End date','Fecha de fin'),'fixed'));
    select.add(new Option(str('12 mois glissants','Rolling 12 months','12 meses móviles'),'rolling'));
    select.value=enabled?'rolling':'fixed';
    const status=document.createElement('small');
    status.className='muted';
    status.setAttribute('role','status');
    field.append(label,select,status);
    if(kind==='budget')host.after(field);
    else host.append(field);
    return {select,status};
  }
  const budget=mountChoice(budgetHost,'budget',str('Fin du budget','Budget end','Fin del presupuesto'),travel.rolling12Months);
  const period=mountChoice(periodHost,'period',str('Fin de la période active','Active period end','Fin del periodo activo'),state.period.rolling12Months);
  let saving=false;
  const current=(uid)=>uid&&win.sbUser?.id===uid&&state.activeTravelId===travelId&&state.period?.id===periodId;
  const save=async ({status})=>{
    const uid=win.sbUser?.id;
    if(!current(uid)||saving)return;
    saving=true;
    budget.select.disabled=period.select.disabled=true;
    status.textContent=str('Enregistrement…','Saving…','Guardando…');
    const rollBudget=budget.select.value==='rolling',rollPeriod=period.select.value==='rolling';
    try {
      const result=await getSb().rpc('set_rolling_budget_horizon_v1',{
        p_travel_id:travelId,p_period_id:periodId,p_roll_budget:rollBudget,
        p_roll_period:rollPeriod,p_today:today(),
      });
      if(result.error||!result.data)throw new Error();
      if(!current(uid))return;
      travel.rolling12Months=rollBudget;
      state.period.rolling12Months=rollPeriod;
      state.period.renewalDays=0;
      status.textContent=str('Enregistré.','Saved.','Guardado.');
      if(typeof win.refreshFromServer==='function') await win.refreshFromServer();
    } catch (_) {
      if(!current(uid))return;
      budget.select.value=travel.rolling12Months?'rolling':'fixed';
      period.select.value=state.period.rolling12Months?'rolling':'fixed';
      status.textContent=str('Enregistrement non confirmé. Vérifie les dates et réessaie.','Save not confirmed. Check the dates and try again.','Guardado sin confirmar. Revisa las fechas y vuelve a intentarlo.');
    } finally {
      saving=false;
      budget.select.disabled=period.select.disabled=false;
    }
  };
  budget.select.onchange=()=>save(budget);
  period.select.onchange=()=>save(period);
}
