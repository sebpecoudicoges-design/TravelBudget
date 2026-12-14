export function mountRollingSettings({overview,travel,state,getSb,today,win=window}) {
  const lang = win.tbGetLang?.() || "fr";
  const str = (fr,en,es) => lang==="en"?en:lang==="es"?es:fr;
  const travelId=travel.id, periodId=state.period.id;
  const fieldset=document.createElement("fieldset");
  fieldset.className="tb-budget-renew-settings";
  fieldset.id="tb-budget-horizon-settings";
  const legend=document.createElement("legend");
  legend.textContent=str("Horizon du budget et de la période","Budget and period horizon","Horizonte del presupuesto y del periodo");
  fieldset.append(legend);
  const createChoice=(caption,enabled)=>{
    const label=document.createElement("label"), select=document.createElement("select");
    label.append(document.createTextNode(caption+" "),select);
    select.add(new Option(str("Date de fin fixe","Fixed end date","Fecha de fin fija"),"fixed"));
    select.add(new Option(str("12 mois glissants","Rolling 12 months","12 meses móviles"),"rolling"));
    select.value=enabled?"rolling":"fixed";
    fieldset.append(label);
    return select;
  };
  const budgetChoice=createChoice(str("Budget","Budget","Presupuesto"),travel.rolling12Months);
  const periodChoice=createChoice(str("Période active","Active period","Periodo activo"),state.period.rolling12Months);
  const hint=document.createElement("p");
  hint.className="muted";
  hint.textContent=str("L’horizon avance avec la date du jour, sans chevaucher la période suivante. Pour une fin fixe, utilise les dates du budget ou de la période.","The horizon moves with today’s date and stops before the next period. Use the budget or period dates for a fixed end.","El horizonte avanza con la fecha de hoy sin solapar el periodo siguiente. Para una fecha fija, usa las fechas del presupuesto o del periodo.");
  const status=document.createElement("p");
  status.setAttribute("role","status");
  const save=document.createElement("button");
  save.type="button";
  save.className="btn";
  save.textContent=str("Enregistrer l’horizon","Save horizon","Guardar horizonte");
  fieldset.append(hint,save,status);
  overview.append(fieldset);
  save.onclick=async()=>{
    const uid=win.sbUser?.id;
    if(!uid||state.activeTravelId!==travelId||state.period?.id!==periodId)return;
    const rollBudget=budgetChoice.value==="rolling", rollPeriod=periodChoice.value==="rolling";
    fieldset.disabled=true;
    try {
      const result=await getSb().rpc("set_rolling_budget_horizon_v1",{
        p_travel_id:travelId,p_period_id:periodId,p_roll_budget:rollBudget,
        p_roll_period:rollPeriod,p_today:today(),
      });
      if(result.error||!result.data)throw Error();
      if(win.sbUser?.id!==uid||state.activeTravelId!==travelId||state.period?.id!==periodId)return;
      travel.rolling12Months=rollBudget;
      state.period.rolling12Months=rollPeriod;
      state.period.renewalDays=0;
      status.textContent=str("Horizon enregistré.","Horizon saved.","Horizonte guardado.");
      if(typeof win.refreshFromServer==="function") await win.refreshFromServer();
    }catch(_){
      status.textContent=str("Enregistrement non confirmé. Vérifie les dates et réessaie.","Save not confirmed. Check the dates and try again.","Guardado sin confirmar. Revisa las fechas y vuelve a intentarlo.");
    }finally{fieldset.disabled=false;}
  };
}
