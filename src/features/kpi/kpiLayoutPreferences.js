import { DAILY_KPI_IDS } from '../../core/moduleAccessRules.js';
import { kpiLayoutLabels } from './kpiLayoutLabels.js';
export { kpiLayoutLabels } from './kpiLayoutLabels.js';

const keyPrefix = 'travelbudget_kpi_layout_v1';
const scopes = new WeakMap();
const layouts = new WeakMap();
const steeringIds = ['steering-decision','steering-budget','steering-balance','steering-break','steering-days'];
const defaultOverviewOrder = ['wallet', 'projection', 'available', 'sport', 'work', 'fx-rate', 'health', 'converter'];
const hiddenByDefault = ['available', 'sport', 'work', 'health', ...steeringIds, 'cash'];
function approvedSequence(saved, defaults) {
  return [...new Set([...(Array.isArray(saved) ? saved.filter(id => defaults.includes(id)) : []), ...defaults])];
}

export function normalizeKpiLayout(raw, groups) {
  const all = Object.values(groups).flat();
  return {
    order: Object.fromEntries(Object.entries(groups).map(([name, ids]) => {
      const initial = name === 'overview' ? approvedSequence(defaultOverviewOrder, ids) : ids;
      return [name, approvedSequence(raw?.order?.[name], initial)];
    })),
    aboveBudget: Array.isArray(raw?.aboveBudget) ? [...new Set(raw.aboveBudget.filter(id => [...(groups.overview || []), ...(groups.cash || [])].includes(id) && id !== 'health'))] : [],
    hidden: [...new Set((Array.isArray(raw?.hidden) ? raw.hidden : hiddenByDefault).filter(id => all.includes(id)))],
  };
}

export function kpiEditorWasOpen(root, account) {
  return scopes.get(root) === account && root.querySelector('#kpiLayoutToggle')?.getAttribute('aria-expanded') === 'true';
}

export function bindKpiLayoutPreferences({ root, storage, account = '', language, savedOpen = false, chart, chartGroup, resumeChart } = {}) {
  const editor = root?.querySelector('#kpiLayoutEditor');
  const trigger = root?.querySelector('#kpiLayoutToggle');
  if (!editor || !trigger) return;
  layouts.get(root)?.();
  scopes.set(root, account);
  const labels = kpiLayoutLabels(language);
  const key = keyPrefix + ':' + (account ? encodeURIComponent(account) : 'guest');
  const hosts = Object.fromEntries([...root.querySelectorAll('[data-tb-kpi-group]')].map(node => [node.dataset.tbKpiGroup, node]));
  const doc = root.ownerDocument;
  const cards = new Map();
  const defaults = Object.fromEntries(Object.entries(hosts).map(([group, host]) => [group, [...host.children].filter(node => node.dataset.tbKpiId).map(node => {
    cards.set(node.dataset.tbKpiId, node);
    return node.dataset.tbKpiId;
  })]));
  defaults.steering = steeringIds;
  if (chart) {
    defaults.charts = ['cashflow'];
    cards.set('cashflow', chart);
  }
  let raw;
  try { raw = JSON.parse(storage?.getItem(key) || 'null'); } catch {}
  let prefs = normalizeKpiLayout(raw, defaults);
  let drag = null;
  const status = editor.querySelector('[role=status]');
  const settings = editor.querySelector('[data-kpi-settings]');
  const priorityHost = root.querySelector('[data-tb-kpi-mobile-priority]');
  const mobile = doc.defaultView?.matchMedia?.('(max-width: 720px)');
  function save() {
    // A downgrade removes controls, not the user's saved Daily layout.
    const unavailable = new Set(DAILY_KPI_IDS.filter(id => !cards.has(id)));
    const merge = (visible, previous) => {
      let index = 0;
      const remaining = new Set(visible);
      const result = (Array.isArray(previous) ? previous : [])
        .flatMap(id => unavailable.has(id) ? [id] : index < visible.length ? [visible[index++]] : []);
      for (const id of result) remaining.delete(id);
      return [...new Set([...result, ...remaining])];
    };
    const next = {
      order: Object.fromEntries(Object.entries(prefs.order).map(([group, ids]) =>
        [group, merge(ids, raw?.order?.[group] ?? (group === "overview" ? defaultOverviewOrder : []))])),
      hidden: merge(prefs.hidden, raw?.hidden ?? hiddenByDefault),
      aboveBudget: merge(prefs.aboveBudget, raw?.aboveBudget),
    };
    try { storage?.setItem(key, JSON.stringify(next)); raw = next; } catch {}
  }
  function apply() {
    const mobileOrder = mobile?.matches && priorityHost ? prefs.aboveBudget : [];
    const hidden = new Set(prefs.hidden);
    if (chart) {
      const wasHidden = chart.hidden;
      chart.hidden = hidden.has('cashflow');
      if (wasHidden && !chart.hidden) resumeChart?.();
    }
    const overview = hosts.overview;
    const budget = root.querySelector('.tb-kpi-budget-frame');
    if (overview && budget && overview.parentElement === budget.parentElement) {
      if (mobile?.matches && budget.nextElementSibling !== overview) overview.before(budget);
      if (!mobile?.matches && overview.nextElementSibling !== budget) budget.before(overview);
    }

    const place = (host, order) => {
      if (!host) return;
      let next = null;
      for (const id of [...order].reverse()) {
        const node = cards.get(id);
        if (!node) continue;
        node.hidden = hidden.has(id);
        if (node.parentElement !== host || node.nextElementSibling !== next) host.insertBefore(node, next);
        next = node;
      }
      host.hidden = order.every(id => !cards.has(id) || hidden.has(id));
    };
    const canMoveAbove = group => group === 'overview' || group === 'cash';
    const first = Object.entries(prefs.order).flatMap(([group, order]) =>
      canMoveAbove(group) ? order.filter(id => mobileOrder.includes(id)) : []);
    place(priorityHost, first);
    for (const [group, order] of Object.entries(prefs.order)) {
      place(hosts[group], canMoveAbove(group) ? order.filter(id => !mobileOrder.includes(id)) : order);
    }
    const steering = root.querySelector("[data-kpi-steering]");
    if (steering && hosts.steering) steering.hidden = hosts.steering.hidden;
  }
  function makeButton(text, name, disabled, handler) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'kpi-input tb-kpi-move';
    button.textContent = text;
    button.setAttribute('aria-label', name);
    button.disabled = disabled;
    button.addEventListener('click', handler);
    return button;
  }
  function move(group, from, to, direction) {
    const order = prefs.order[group];
    const index = order.indexOf(from);
    if (index < 0 || to < 0 || to >= order.length || to === index) return;
    if (!cards.has(order[to])) return;
    order.splice(index, 1);
    order.splice(to, 0, from);
    apply(); save(); renderSettings();
    const row = [...settings.querySelectorAll('[data-kpi-setting]')].find(node => node.dataset.kpiSetting === from);
    (row?.querySelector('[data-direction="' + direction + '"]:not(:disabled)') || row?.querySelector('input'))?.focus();
    status.textContent = cards.get(from).dataset.tbKpiLabel + ' · ' + labels.position + ' ' + (to + 1);
  }
  function renderSettings() {
    settings.replaceChildren();
    for (const [group, saved] of Object.entries(prefs.order)) {
      const order = saved.filter(id => cards.has(id));
      if (!order.length) continue;
      const field = doc.createElement('fieldset');
      field.className = 'tb-kpi-setting-group';
      const title = doc.createElement('legend');
      title.textContent = labels[group] || chartGroup;
      field.append(title);
      order.forEach((id, index) => {
        const row = doc.createElement('div');
        row.className = 'tb-kpi-setting';
        row.dataset.kpiSetting = id;
        const name = cards.get(id).dataset.tbKpiLabel;
        const label = doc.createElement('label');
        const checkbox = doc.createElement('input');
        checkbox.type = 'checkbox';
        if (id === 'cashflow') checkbox.setAttribute('aria-controls', chart.id);
        checkbox.checked = !prefs.hidden.includes(id);
        checkbox.addEventListener('change', () => {
          prefs.hidden = checkbox.checked ? prefs.hidden.filter(item => item !== id) : [...prefs.hidden, id];
          apply(); save();
        });
        label.append(checkbox, doc.createTextNode(name));
        if (order.length > 1) {
          const grip = doc.createElement('span');
          grip.className = 'tb-kpi-grip';
          grip.textContent = '⠿';
          grip.draggable = true;
          grip.setAttribute('aria-hidden', 'true');
          grip.addEventListener('dragstart', event => {
            drag = { group, id };
            event.dataTransfer.setData('text/plain', id);
            event.dataTransfer.effectAllowed = 'move';
          });
          grip.addEventListener('dragend', () => { drag = null; });
          row.addEventListener('dragover', event => {
            if (drag?.group === group && drag.id !== id) event.preventDefault();
          });
          row.addEventListener('drop', event => {
            if (drag?.group !== group || drag.id === id) return;
            event.preventDefault();
            const from = drag.id;
            drag = null;
            move(group, from, saved.indexOf(id), 0);
          });
          row.append(grip);
        }
        row.append(label);
        if ((group === 'overview' || group === 'cash') && id !== 'health' && mobile?.matches && priorityHost) {
          const placement = makeButton(labels.aboveBudget, labels.aboveBudgetFor + ' ' + name, false, () => {
            const selected = prefs.aboveBudget.includes(id);
            prefs.aboveBudget = selected ? prefs.aboveBudget.filter(item => item !== id) : [...prefs.aboveBudget, id];
            placement.setAttribute('aria-pressed', String(!selected));
            apply(); save();
          });
          placement.classList.add('tb-kpi-priority-toggle');
          placement.setAttribute('aria-pressed', String(prefs.aboveBudget.includes(id)));
          row.append(placement);
        }
        if (order.length > 1) {
          const up = makeButton('↑', labels.up + ' : ' + name, index === 0, () => move(group, id, saved.indexOf(order[index - 1]), -1));
          const down = makeButton('↓', labels.down + ' : ' + name, index === order.length - 1, () => move(group, id, saved.indexOf(order[index + 1]), 1));
          up.dataset.direction = '-1';
          down.dataset.direction = '1';
          row.append(up, down);
        }
        field.append(row);
      });
      settings.append(field);
    }
  }
  function setOpen(value, focus = false) {
    if (value && !settings.childElementCount) renderSettings();
    editor.hidden = !value;
    trigger.setAttribute('aria-expanded', String(value));
    if (focus) (value ? settings.querySelector('input') : trigger)?.focus();
  }
  trigger.addEventListener('click', () => setOpen(editor.hidden, true));
  editor.querySelector('[data-kpi-layout-close]').addEventListener('click', () => setOpen(false, true));
  editor.querySelector('[data-kpi-layout-reset]').addEventListener('click', () => {
    prefs = normalizeKpiLayout(null, defaults);
    apply(); save(); renderSettings();
    status.textContent = labels.reset;
  });
  editor.addEventListener('keydown', event => { if (event.key === 'Escape') setOpen(false, true); });
  const adapt = () => { apply(); if (!editor.hidden) renderSettings(); };
  mobile?.addEventListener?.('change', adapt);
  layouts.set(root, () => mobile?.removeEventListener?.('change', adapt));
  apply();
  setOpen(savedOpen);
}
