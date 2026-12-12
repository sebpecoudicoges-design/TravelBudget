const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function defaultEsc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ESC[char]);
}

export function sortCategoryRowsAlphabetically(rows, language = 'fr') {
  const locale = ['fr', 'en', 'es'].includes(language) ? language : 'fr';
  const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
  return (Array.isArray(rows) ? rows : []).filter(row => row?.id).sort((a, b) =>
    collator.compare(String(a.name ?? '').trim(), String(b.name ?? '').trim()));
}

export function renderSettingsCategoriesList({
  categories = [], colors = {}, simpleMode = false, expanded = [],
  getSubRows = () => [], getMapping = () => ({}), getUsage = () => ({}),
  analyticSelectOptions = () => '', analyticFamilyLabel = (value) => value,
  esc = defaultEsc,
} = {}) {
  const cats = Array.isArray(categories) ? categories : [];
  const args = (...values) => values.map(value => esc(JSON.stringify(value))).join(',');
  const action = (label, fn, params, cls = '', aria = label) =>
    `<button class="btn ${cls}" type="button" aria-label="${esc(aria)}" onclick="${fn}(${args(...params)})">${label}</button>`;
  const order = (fn, key, label, text = false) => [
    action(text ? 'Monter' : '↑', fn, [key, 'up'], '', 'Monter ' + label),
    action(text ? 'Descendre' : '↓', fn, [key, 'down'], '', 'Descendre ' + label),
  ].join('');
  const menu = (name, actions) => `<details class="tb-cat-menu" name="tb-category-actions"><summary aria-label="Actions : ${esc(name)}">⋯</summary><div>${actions}</div></details>`;
  const color = (value, cls = 'tb-category-swatch') => /^#[0-9a-f]{6}$/i.test(value) ? `<span class="${cls}" aria-hidden="true" style="background:${value}"></span>` : '';
  const setMapping = (label, fn, fields, value, inherit) => `<select class="input" aria-label="${esc(label)}" onchange="${fn}(${args(...fields)},this.value)">${analyticSelectOptions(value, inherit)}</select>`;
  const analysis = (mapping) => mapping.mappingStatus === 'mapped' ? analyticFamilyLabel(mapping.analyticFamily) : mapping.mappingStatus === 'excluded' ? 'Exclue' : 'À classer';
  const valueFor = (mapping) => mapping.mappingStatus === 'mapped' ? String(mapping.analyticFamily || '').trim().toLowerCase() : mapping.mappingStatus === 'excluded' ? '__excluded__' : '__unmapped__';
  const count = (n, label) => `${n} ${label}${n === 1 ? '' : 's'}`;
  const body = cats.map(category => {
    const name = String(category || '').trim();
    const rows = getSubRows(name);
    const subs = Array.isArray(rows) ? rows : [];
    const isActive = row => row?.isActive !== false && row?.is_active !== false;
    const active = subs.filter(isActive).length;
    const usage = Number(getUsage(name, null)?.txCount) || 0;
    const mapping = getMapping(name, null) || {};
    const subHtml = subs.map(row => {
      const sub = String(row?.name || '').trim();
      const id = String(row?.id || '');
      const rule = getMapping(name, sub) || {};
      const usages = Number(getUsage(name, sub)?.txCount) || 0;
      const state = isActive(row) ? 'Active' : 'Inactive';
      const origin = rule.explicit ? 'Règle propre' : rule.sourceLabel === 'Hérité de la catégorie' ? 'Héritée' : '';
      const effective = [origin, analysis(rule)].filter(Boolean).join(' · ');
      const select = setMapping('Règle d’analyse : ' + sub, 'saveAnalyticSubcategoryMapping', [name, sub], rule.explicit ? valueFor(rule) : '__inherit__', true);
      const actions = id
        ? action('Modifier', 'editSubcategory', [id]) + order('moveSubcategory', id, sub, true)
          + action(isActive(row) ? 'Désactiver' : 'Réactiver', 'toggleSubcategoryActive', [id, !isActive(row)])
          + action('Supprimer', 'deleteSubcategory', [id], 'danger')
        : action('Enregistrer', 'importExistingSubcategory', [name, sub]);
      return `<div class="tb-subcat-row"><div class="tb-subcat-main">
<strong>${color(String(row?.color || '').trim(), 'tb-subcat-color')}${esc(sub)}</strong>
<span class="tb-category-meta"><span class="tb-advanced-only">${count(usages, 'usage')} · </span>${state}</span></div>
<span class="tb-cat-rule tb-advanced-only">${esc(effective)}</span>
${menu(sub, `<label class="tb-advanced-only">Règle d’analyse${select}</label>` + actions)}
</div>`;
    }).join('');
    const add = action('+ Sous-catégorie', 'addSubcategory', [name]);
    const actions = action('Modifier', 'editCategory', [name]) + add
      + `<div class="tb-cat-mobile-order">${order('moveCategory', name, name, true)}</div>`
      + action('Supprimer', 'deleteCategory', [name], 'danger');
    const stats = `${count(subs.length, 'sous-catégorie')} · ${active}/${subs.length} actives${usage ? ' · ' + count(usage, 'transaction') : ''}`;
    return `<article class="tb-category-card">
<details class="tb-category-fold" data-category="${esc(name)}" ${expanded.includes(name) ? 'open' : ''}>
<summary class="tb-category-head"><span aria-hidden="true" class="tb-cat-chevron"></span>${color(colors[name] || '#94a3b8')}<span><strong class="tb-category-name">${esc(name)}</strong><small class="tb-category-meta">${stats}</small></span></summary>
<div class="tb-category-body">
<label class="tb-category-toolbar tb-advanced-only"><span>Analyse de la catégorie</span>${setMapping('Analyse : ' + name, 'saveAnalyticCategoryMapping', [name], valueFor(mapping), false)}</label>
<div class="tb-category-sublist">${subHtml}</div>
${add}
</div></details>
<div class="tb-category-head-actions"><div class="tb-cat-desktop-order">${order('moveCategory', name, name)}</div>${menu(name, actions)}</div>
</article>`;
  }).join('');
  const note = simpleMode ? '<div class="tb-simple-mode-note">Règles d’analyse disponibles en mode avancé.</div>' : '';
  return note + (body || '<p class="muted">Aucune catégorie.</p>');
}

export function renderGuidedCategoryModalBody({
  name = '',
  color = '#94a3b8',
  mapping = '__unmapped__',
  analyticSelectOptions = () => '',
  esc = defaultEsc,
} = {}) {
  return `<div class="tb-cat-modal-fields"><div class="field"><label for="tb-cat-create-name">Nom</label><input id="tb-cat-create-name" class="input" type="text" placeholder="Ex: Santé" value="${esc(name)}" /></div><div class="field"><label for="tb-cat-create-color">Couleur</label><input id="tb-cat-create-color" class="input" type="color" value="${esc(color || '#94a3b8')}" /></div></div><div class="field"><label for="tb-cat-create-mapping">Mapping analytique</label><select id="tb-cat-create-mapping" class="input">${analyticSelectOptions(mapping || '__unmapped__', false)}</select></div><div class="muted" style="margin-top:8px">Choisis le rattachement analytique. “À classer” ne crée aucune règle SQL.</div>`;
}

export function renderGuidedSubcategoryModalBody({
  category = '',
  name = '',
  color = '',
  categoryColor = '#94a3b8',
  mapping = '__inherit__',
  analyticSelectOptions = () => '',
  esc = defaultEsc,
} = {}) {
  const inheritsColor = !String(color || '').trim();
  const pickerColor = inheritsColor ? categoryColor : color;
  return `<div class="field"><label>Catégorie</label><input class="input" type="text" value="${esc(category)}" disabled /></div><div class="tb-cat-modal-fields"><div class="field"><label for="tb-subcat-create-name">Nom</label><input id="tb-subcat-create-name" class="input" type="text" placeholder="Ex: Visa" value="${esc(name)}" /></div><div class="field"><label for="tb-subcat-create-color">Couleur</label><input id="tb-subcat-create-color" class="input" type="color" value="${esc(pickerColor || '#94a3b8')}" ${inheritsColor ? 'disabled' : ''} /><label class="tb-check-row" style="margin-top:6px"><input id="tb-subcat-color-inherit" type="checkbox" ${inheritsColor ? 'checked' : ''} onchange="document.getElementById('tb-subcat-create-color').disabled=this.checked" /> Hériter de la catégorie</label></div></div><div class="field"><label for="tb-subcat-create-mapping">Mapping analytique</label><select id="tb-subcat-create-mapping" class="input">${analyticSelectOptions(mapping || '__inherit__', true)}</select></div><div class="muted" style="margin-top:8px">Par défaut, couleur et analyse héritent de la catégorie.</div>`;
}

export function validateCategoryDraft({
  name = '',
  color = '#94a3b8',
} = {}) {
  const cleanName = String(name || '').trim();
  const cleanColor = String(color || '#94a3b8').trim() || '#94a3b8';
  if (!cleanName) return { ok: false, reason: 'Nom de catégorie vide.' };
  if (!/^#[0-9a-fA-F]{6}$/.test(cleanColor)) return { ok: false, reason: 'Couleur invalide.' };
  return { ok: true, reason: '', name: cleanName, color: cleanColor };
}

export function prepareCategoryUpsertDraft({
  name = '',
  color = '#94a3b8',
  categories = [],
  userId = '',
  now = () => new Date().toISOString(),
} = {}) {
  const readiness = validateCategoryDraft({ name, color });
  if (!readiness.ok) return readiness;
  const existingName = (Array.isArray(categories) ? categories : [])
    .find((category) => String(category || '').trim().toLowerCase() === readiness.name.toLowerCase()) || null;
  if (existingName) return { ok: false, reason: 'Cette catégorie existe déjà.' };
  const timestamp = now();
  return {
    ok: true,
    reason: '',
    mode: 'insert',
    name: readiness.name,
    existingName: null,
    color: readiness.color,
    payload: {
      user_id: String(userId || '').trim(),
      name: readiness.name,
      color: readiness.color,
      sort_order: Array.isArray(categories) ? categories.length : 0,
      created_at: timestamp,
      updated_at: timestamp,
    },
  };
}

export function notifySettingsValidation({
  message = '',
  toastWarn = null,
  toastInfo = null,
  alertFn = null,
} = {}) {
  const text = String(message || 'Valeur invalide.').trim();
  if (!text) return { ok: false, method: 'none', message: '' };
  if (typeof toastWarn === 'function') {
    toastWarn(text);
    return { ok: true, method: 'toastWarn', message: text };
  }
  if (typeof toastInfo === 'function') {
    toastInfo(text);
    return { ok: true, method: 'toastInfo', message: text };
  }
  if (typeof alertFn === 'function') {
    alertFn(text);
    return { ok: true, method: 'alert', message: text };
  }
  return { ok: false, method: 'none', message: text };
}

export function prepareSubcategoryEditDraft({
  row = null,
  name = '',
  color = '',
  rows = [],
  currentId = '',
  previousRule = null,
  resolveCategoryId = () => null,
  now = () => new Date().toISOString(),
} = {}) {
  if (!row) return { ok: false, reason: 'Sous-catégorie introuvable.' };
  const category = String(row?.categoryName || row?.category_name || '').trim();
  const currentName = String(row?.name || '').trim();
  const cleanName = String(name || '').trim();
  const cleanColor = String(color || '').trim();
  if (!cleanName) return { ok: false, reason: 'Nom de sous-catégorie vide.' };
  const readiness = validateSubcategoryDraft({
    category,
    name: cleanName,
    color: cleanColor,
    rows,
    currentId,
  });
  if (!readiness.ok) return readiness;
  const previousMappingRuleId = previousRule?.id && currentName.toLowerCase() !== readiness.name.toLowerCase()
    ? String(previousRule.id)
    : null;
  return {
    ok: true,
    reason: '',
    category,
    name: readiness.name,
    color: readiness.color,
    previousMappingRuleId,
    payload: {
      name: readiness.name,
      color: readiness.color || null,
      category_id: row?.categoryId || row?.category_id || resolveCategoryId(category),
      category_name: category,
      updated_at: now(),
    },
  };
}

export function prepareAnalyticMappingRuleDraft({
  categoryName = '',
  subcategoryName = null,
  nextValue = '',
  userId = '',
} = {}) {
  const category = String(categoryName || '').trim();
  const subcategory = (subcategoryName === undefined || subcategoryName === null || String(subcategoryName || '').trim() === '')
    ? null
    : String(subcategoryName || '').trim();
  const value = String(nextValue || '').trim();
  const cleanUserId = String(userId || '').trim();
  if (!category) return { ok: false, reason: 'Catégorie invalide.' };
  const mappingStatus = (value === '__unmapped__' || value === '__inherit__')
    ? 'unmapped'
    : (value === '__excluded__' ? 'excluded' : 'mapped');
  const analyticFamily = mappingStatus === 'mapped' ? value : null;
  return {
    ok: true,
    reason: '',
    category,
    subcategory,
    value,
    mappingStatus,
    analyticFamily,
    rpcPayload: {
      p_user_id: cleanUserId,
      p_category_name: category,
      p_subcategory_name: subcategory,
      p_mapping_status: mappingStatus,
      p_analytic_family: analyticFamily,
    },
  };
}

function prepareSubcategoryInsertDraft({
  category = '',
  name = '',
  color = '',
  rows = [],
  userId = '',
  resolveCategoryId = () => null,
  now = () => new Date().toISOString(),
  sqlOnly = false,
} = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const readiness = validateSubcategoryDraft({
    category,
    name,
    color,
    rows: list,
    sqlOnly,
  });
  if (!readiness.ok) return readiness;
  const sortOrder = list.reduce((max, row) => Math.max(max, Number(row?.sortOrder ?? row?.sort_order ?? 0)), -1) + 1;
  const payload = {
    user_id: String(userId || '').trim(),
    category_id: resolveCategoryId(readiness.category),
    category_name: readiness.category,
    name: readiness.name,
    sort_order: sortOrder,
    is_active: true,
    updated_at: now(),
  };
  if (!sqlOnly) payload.color = readiness.color || null;
  const draft = {
    ok: true,
    reason: '',
    category: readiness.category,
    name: readiness.name,
    sortOrder,
    payload,
  };
  if (!sqlOnly) draft.color = readiness.color;
  return draft;
}

export function prepareSubcategoryImportDraft(options = {}) {
  return prepareSubcategoryInsertDraft({ ...options, sqlOnly: true });
}

export function prepareSubcategoryCreateDraft(options = {}) {
  return prepareSubcategoryInsertDraft({ ...options, sqlOnly: false });
}

export function prepareSubcategoryMoveDraft({
  rows = [],
  id = '',
  direction = '',
} = {}) {
  const list = (Array.isArray(rows) ? rows : []).filter((row) => row?.id);
  if (list.length <= 1) return { ok: false, reason: 'Ordre inchangé.' };
  const targetId = String(id || '');
  const currentIndex = list.findIndex((row) => String(row?.id) === targetId);
  if (currentIndex < 0) return { ok: false, reason: 'Sous-catégorie introuvable.' };
  const swapIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
  if (swapIndex < 0 || swapIndex >= list.length) return { ok: false, reason: 'Déplacement impossible.' };
  const ordered = list.slice();
  [ordered[currentIndex], ordered[swapIndex]] = [ordered[swapIndex], ordered[currentIndex]];
  const updates = ordered.map((row, index) => ({
    id: row.id,
    sort_order: (index + 1) * 10,
  }));
  const sortById = new Map(updates.map((row) => [String(row.id), row.sort_order]));
  const nextRows = (Array.isArray(rows) ? rows : []).map((row) => {
    const nextSort = sortById.get(String(row?.id || ''));
    return nextSort === undefined
      ? row
      : { ...row, sortOrder: nextSort, sort_order: nextSort };
  });
  return {
    ok: true,
    reason: '',
    updates,
    nextRows,
  };
}

export function validateSubcategoryDraft({
  category = '',
  name = '',
  color = '',
  rows = [],
  currentId = '',
  sqlOnly = false,
} = {}) {
  const cleanCategory = String(category || '').trim();
  const cleanName = String(name || '').trim();
  const cleanColor = String(color || '').trim();
  const current = String(currentId || '');
  const list = Array.isArray(rows) ? rows : [];
  if (!cleanCategory || !cleanName) return { ok: false, reason: 'Sous-catégorie invalide.' };
  if (cleanColor && !/^#[0-9a-fA-F]{6}$/.test(cleanColor)) return { ok: false, reason: 'Couleur invalide.' };
  const duplicate = list.find((row) => {
    if (current && String(row?.id || '') === current) return false;
    if (sqlOnly && !row?.id) return false;
    return String(row?.name || '').trim().toLowerCase() === cleanName.toLowerCase();
  });
  if (duplicate) {
    return {
      ok: false,
      reason: sqlOnly
        ? 'Cette sous-catégorie existe déjà en SQL pour cette catégorie.'
        : (current ? 'Une autre sous-catégorie porte déjà ce nom dans cette catégorie.' : 'Cette sous-catégorie existe déjà pour cette catégorie.'),
    };
  }
  return { ok: true, reason: '', category: cleanCategory, name: cleanName, color: cleanColor };
}
