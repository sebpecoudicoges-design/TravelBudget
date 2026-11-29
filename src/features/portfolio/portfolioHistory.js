import { convertAccountingAmount, loadAccountingFx } from '../accounting/accountingFx.js';
import { estimateWithdrawal, localDay } from './portfolioRules.js';

export function buildPortfolioHistory(envelope, today, convert) {
  const byDate = new Map([[envelope.opening.date, []]]);
  for (const m of envelope.movements) if (m.date <= today) {
    if (!byDate.has(m.date)) byDate.set(m.date, []);
    byDate.get(m.date).push(m);
  }
  let native = envelope.opening.cents, prior;
  return [...byDate.keys()].sort().map((date, index) => {
    const records = byDate.get(date), flows = new Map();
    const reported = records.filter(m => m.kind === 'snapshot').at(-1);
    if (index) {
      for (const m of records) if (m.kind !== 'snapshot') flows.set(m.kind, (flows.get(m.kind) || 0) + m.cents);
      for (const n of flows.values()) native += n;
      if (reported && reported.cents !== native) flows.set('unexplained', reported.cents - native);
    }
    if (reported) native = reported.cents;
    const value = convert(native, date);
    const netNative = estimateWithdrawal(native, envelope.withdrawal)?.net ?? null;
    const net = netNative === null || value === null ? null : convert(netNative, date);
    const delta = typeof prior === 'number' && value !== null ? value - prior : null;
    const parts = [...flows].filter(([, n]) => n).map(([kind,n]) => ({kind, original:n, value:convert(n,date)}));
    if (delta !== null) {
      const exchange = delta - parts.reduce((sum,p) => sum + (p.value ?? 0), 0);
      if (exchange) parts.push({kind:'fx', value:exchange});
    }
    prior = value;
    return { date, native, value, netNative, net, delta, parts, opening:!index };
  });
}

// The ledger stores calendar dates, not event times. Multiple events on one
// date get separate markers at the same end-of-day value, not invented balances.
export function expandPortfolioEvents(points, envelope) {
  const movements = new Map();
  for (const row of envelope.movements) {
    if (!movements.has(row.date)) movements.set(row.date, []);
    movements.get(row.date).push(row);
  }
  return points.flatMap(point => {
    const rows = movements.get(point.date) || [];
    const events = point.opening ? [{kind:'opening',cents:envelope.opening.cents},...rows] : rows;
    return (events.length ? events : [{kind:'snapshot',cents:point.native}])
      .map((event,index) => ({...point,event,eventIndex:index,eventCount:events.length || 1}));
  });
}

export function installPortfolioHistory(win, root, {label, named, display, find}) {
  const active = new WeakMap();
  const pending = new WeakMap();
  function mount(el) {
    const args = pending.get(el);
    if (!args || !win.tbAssetValueChart) return;
    win.tbAssetValueChart.mount(el,...args);
    pending.delete(el);
  }
  win.addEventListener('tb:assets_grid_ready', () => {
    for (const el of root.querySelectorAll('.tb-portfolio-chart')) mount(el);
  });
  const names = kind => kind === 'opening' ? label('Solde de départ','Opening balance')
    : kind === 'unexplained' ? label('Écart de relevé non expliqué','Unexplained statement change')
    : kind === 'fx' ? label('Effet de change et arrondis','Currency and rounding effect')
      : kind === 'wallet-in' ? label('Apport personnel depuis Wallet','Personal contribution from Wallet') : named('kind',kind);
  const dayText = date => date.split('-').reverse().join('/');
  const money = (value, currency, sign = false) => value === null ? label('Taux daté indisponible','Historical rate unavailable') : (sign && value > 0 ? '+' : '') + display(value,currency);

  function draw(output, points, currency, original, hasEstimate) {
    const hasValues = points.some(p => p.value !== null);
    const grossLabel = label('Solde brut','Gross balance');
    const netLabel = label('Net estimé au retrait','Estimated net withdrawal');
    const hasNetChart = hasValues && hasEstimate;
    const eventTitle = p => `${dayText(p.date)} · ${names(p.event.kind)}`;
    const eventValue = p => money(p.event.cents,original,!['opening','snapshot'].includes(p.event.kind));
    const eventInfo = p => `${names(p.event.kind)} : ${eventValue(p)}`;
    const closing = label('Solde brut du jour','Daily closing gross balance');
    output.innerHTML = `${hasValues ? '<div class="tb-asset-chart tb-portfolio-chart" aria-hidden="true"></div>' : ''}
      <label class="tb-portfolio-date">${label('Date à explorer','Explore date')} <select data-history-date>${points.map((p,i) => `<option value="${i}">${eventTitle(p)}</option>`).join('')}</select></label><div data-history-detail class="tb-history-detail" aria-live="polite"></div>`;
    if (hasNetChart) {
      const legend = win.document.createElement('div');
      legend.className = 'tb-portfolio-legend';
      for (const [kind,text] of [['gross',grossLabel],['net',netLabel]]) {
        const entry = win.document.createElement('span');
        entry.dataset.series = kind;
        entry.textContent = text;
        legend.append(entry);
      }
      output.querySelector('.tb-portfolio-chart').after(legend);
    }
    const select = output.querySelector('[data-history-date]');
    const detail = output.querySelector('[data-history-detail]');
    function update(i) {
      const p = points[i];
      if (!p) return;
      select.value = String(i);
      detail.replaceChildren();
      const add = (tag,text,parent=detail) => { const el=win.document.createElement(tag);el.textContent=text;parent.append(el);return el; };
      add('strong', `${dayText(p.date)} · ${money(p.value,currency)}`);
      add('p', eventInfo(p));
      if (p.eventCount > 1) add('small', label('Plusieurs événements ce jour : les points montrent le même solde de fin de journée.','Multiple events that day: the points share the closing balance.'));
      if (hasEstimate) add('p', `${netLabel} : ${p.netNative === null ? '—' : money(p.net,currency)}${original !== currency && p.netNative !== null ? ` (${display(p.netNative,original)})` : ''}`);
      if (original !== currency) add('p', `${label('Valeur d’origine','Original value')} : ${display(p.native,original)}`);
      if (!p.opening) add('p', p.delta === null ? label('Évolution non calculable sur cette date.','Change unavailable on this date.')
        : `${label('Variation depuis la clôture précédente','Change since the previous closing balance')} : ${money(p.delta,currency,true)}`);
      if (p.parts.length) {
        const list=add('ul','');
        for(const part of p.parts) add('li', `${names(part.kind)} : ${money(part.value,currency,true)}${part.value === null && part.original != null ? ` (${money(part.original,original,true)})` : ''}`,list);
      }
    }
    select.addEventListener('change',()=>update(Number(select.value)));
    if (hasValues) {
      const chart = output.querySelector('.tb-portfolio-chart');
      pending.set(chart,[
        points.map((p,i) => ({date:String(i),value:p.value === null ? null : p.value/100,net:p.net === null ? null : p.net/100})),
        value => money(typeof value === 'number' && Number.isFinite(value) ? Math.round(value*100) : null,currency),
        update,
        {gross:grossLabel,net:hasNetChart ? netLabel : null,events:true,
          axisLabel:i => dayText(points[i].date).slice(0,5),
          tooltip:i => {
            const p = points[i];
            if (!p) return '';
            return [dayText(p.date),eventInfo(p),`${closing} : ${money(p.value,currency)}`,
              ...(hasEstimate ? [`${netLabel} : ${p.netNative === null ? '—' : money(p.net,currency)}`] : [])].join('\n');
          }},
      ]);
      mount(chart);
    }
    update(points.length-1);
  }
  root.addEventListener('tb:portfolio-history', async event => {
    const details = event.target;
    if (!details.matches?.('[data-portfolio-history]')) return;
    const envelope = find(details.closest('[data-portfolio-card]')?.dataset.portfolioCard);
    const out = details.querySelector('[data-history-output]');
    if (!envelope || !out || active.get(out)) return;
    active.set(out,true);
    const raw = String(win.state?.user?.baseCurrency || '').toUpperCase();
    const currency = /^[A-Z]{3}$/.test(raw) ? raw : envelope.currency;
    const today = localDay(), dates=[envelope.opening.date,...envelope.movements.map(m=>m.date)];
    let fx = {};
    if (currency !== envelope.currency) {
      out.textContent = label('Lecture des taux datés…','Loading historical rates…');
      try {
        fx = await loadAccountingFx({currencies:[envelope.currency],target:currency,dates,today,
          offline:win.tbIsOfflineMode?.() === true,manualRates:win.tbFxGetManualRates?.() || {}});
      } catch { /* no conversion for dates without a validated rate */ }
    }
    if (!out.isConnected) return;
    const points=buildPortfolioHistory(envelope,today,(amount,date)=>{
      const result=convertAccountingAmount(Math.abs(amount)/100,envelope.currency,currency,date,fx);
      return result.amount === null ? null : Math.sign(amount)*Math.round(result.amount*100);
    });
    draw(out,expandPortfolioEvents(points,envelope),currency,envelope.currency,envelope.withdrawal?.taxBps != null);
    out.removeAttribute('aria-busy');
  },true);
}
