const keyPrefix = 'travelbudget_kpi_layout_v1';
const scopes = new WeakMap();
const translations = {
  fr: ['Personnaliser', 'Personnaliser les KPI', 'Décochez un indicateur pour le masquer. Utilisez les flèches ou, sur ordinateur, la poignée pour le déplacer.', 'Vue d’ensemble', 'Au-dessus de Pilotage', 'Rétablir', 'Terminer', 'Monter', 'Descendre', 'Affichage rétabli', 'Position', 'Suivi du budget', 'Disponible', 'Budget', 'Dépenses imputées', 'Détail des dépenses', 'Aucun budget sur ces dates.', 'Taux de change indisponible', 'Aucune dépense imputée.', 'Cash'],
  en: ['Customize', 'Customize KPIs', 'Clear a checkbox to hide an indicator. Use the arrows or, on desktop, the drag handle to move it.', 'Overview', 'Above Steering', 'Reset', 'Done', 'Move up', 'Move down', 'Layout reset', 'Position', 'Budget tracking', 'Available', 'Budget', 'Budgeted spending', 'Spending details', 'No budget for these dates.', 'Exchange rate unavailable', 'No spending allocated.', 'Cash'],
  es: ['Personalizar', 'Personalizar indicadores', 'Desmarca un indicador para ocultarlo. Usa las flechas o, en el ordenador, arrastra el control para moverlo.', 'Vista general', 'Sobre el panel de control', 'Restablecer', 'Listo', 'Subir', 'Bajar', 'Diseño restablecido', 'Posición', 'Seguimiento del presupuesto', 'Disponible', 'Presupuesto', 'Gastos imputados', 'Detalle de gastos', 'No hay presupuesto para estas fechas.', 'Tipo de cambio no disponible', 'No hay gastos imputados.', 'Efectivo'],
};

export function kpiLayoutLabels(language) {
  const [open, title, hint, overview, periods, restore, done, up, down, reset, position, budgetTitle, available, budget, spending, details, empty, fx, noSpending, cash] = translations[language] || translations.fr;
  return { open, title, hint, overview, periods, restore, done, up, down, reset, position, budgetTitle, available, budget, spending, details, empty, fx, noSpending, cash };
}

function approvedSequence(saved, defaults) {
  return [...new Set([...(Array.isArray(saved) ? saved.filter(id => defaults.includes(id)) : []), ...defaults])];
}

export function normalizeKpiLayout(raw, groups) {
  const all = Object.values(groups).flat();
  return {
    order: Object.fromEntries(Object.entries(groups).map(([name, ids]) => [name, approvedSequence(raw?.order?.[name], ids)])),
    hidden: Array.isArray(raw?.hidden) ? [...new Set(raw.hidden.filter(id => all.includes(id)))] : [],
  };
}

export function kpiEditorWasOpen(root, account) {
  return scopes.get(root) === account && root.querySelector('#kpiLayoutToggle')?.getAttribute('aria-expanded') === 'true';
}

export function bindKpiLayoutPreferences({ root, storage, account = '', language, savedOpen = false } = {}) {
  const editor = root?.querySelector('#kpiLayoutEditor');
  const trigger = root?.querySelector('#kpiLayoutToggle');
  if (!editor || !trigger) return;
  scopes.set(root, account);
  const labels = kpiLayoutLabels(language);
  const key = keyPrefix + ':' + (account ? encodeURIComponent(account) : 'guest');
  const hosts = Object.fromEntries([...root.querySelectorAll('[data-tb-kpi-group]')].map(node => [node.dataset.tbKpiGroup, node]));
  const cards = new Map();
  const defaults = Object.fromEntries(Object.entries(hosts).map(([group, host]) => [group, [...host.children].filter(node => node.dataset.tbKpiId).map(node => {
    cards.set(node.dataset.tbKpiId, node);
    return node.dataset.tbKpiId;
  })]));
  let raw;
  try { raw = JSON.parse(storage?.getItem(key) || 'null'); } catch {}
  let prefs = normalizeKpiLayout(raw, defaults);
  let drag = null;
  const status = editor.querySelector('[role=status]');
  const settings = editor.querySelector('[data-kpi-settings]');
  const doc = root.ownerDocument;
  const save = () => { try { storage?.setItem(key, JSON.stringify(prefs)); } catch {} };
  function apply() {
    for (const [group, order] of Object.entries(prefs.order)) {
      // Insert in reverse order before the next card. Any non-card anchor remains in place.
      let next = null;
      for (const id of [...order].reverse()) {
        const node = cards.get(id);
        node.hidden = prefs.hidden.includes(id);
        if (node.nextElementSibling !== next) hosts[group].insertBefore(node, next);
        next = node;
      }
      hosts[group].hidden = order.every(id => prefs.hidden.includes(id));
    }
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
    order.splice(index, 1);
    order.splice(to, 0, from);
    apply(); save(); renderSettings();
    const row = [...settings.querySelectorAll('[data-kpi-setting]')].find(node => node.dataset.kpiSetting === from);
    (row?.querySelector('[data-direction="' + direction + '"]:not(:disabled)') || row?.querySelector('input'))?.focus();
    status.textContent = cards.get(from).dataset.tbKpiLabel + ' · ' + labels.position + ' ' + (to + 1);
  }
  function renderSettings() {
    settings.replaceChildren();
    for (const [group, order] of Object.entries(prefs.order)) {
      if (!order.length) continue;
      const field = doc.createElement('fieldset');
      field.className = 'tb-kpi-setting-group';
      const title = doc.createElement('legend');
      title.textContent = labels[group];
      field.append(title);
      order.forEach((id, index) => {
        const row = doc.createElement('div');
        row.className = 'tb-kpi-setting';
        row.dataset.kpiSetting = id;
        const name = cards.get(id).dataset.tbKpiLabel;
        const label = doc.createElement('label');
        const checkbox = doc.createElement('input');
        checkbox.type = 'checkbox';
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
            move(group, from, index, 0);
          });
          row.append(grip);
        }
        row.append(label);
        if (order.length > 1) {
          const up = makeButton('↑', labels.up + ' : ' + name, index === 0, () => move(group, id, index - 1, -1));
          const down = makeButton('↓', labels.down + ' : ' + name, index === order.length - 1, () => move(group, id, index + 1, 1));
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
  apply();
  setOpen(savedOpen);
}
