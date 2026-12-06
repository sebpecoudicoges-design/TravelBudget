import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { expect, it, vi } from 'vitest';
import { sortCategoryRowsAlphabetically } from '../../../src/features/settings/settingsCategoriesView.js';

const source = readFileSync('public/legacy/js/14_settings_periods_ui.js', 'utf8');
const handler = source.slice(source.indexOf('let _categoryOrderSaving'), source.indexOf('async function importExistingSubcategory'));
function fixture(names) {
  const rows = names.map((name, i) => ({ id: String(i + 1), name, color: '#040404', sortOrder: (i + 1) * 10 }));
  const writes = [];
  const state = { categoriesRows: rows.map(r => ({ ...r })) };
  const button = { disabled: false };
  const refreshFromServer = vi.fn(async () => {
    state.categoriesRows = rows.map(r => ({ ...r })).sort((a,b) => a.sortOrder - b.sortOrder);
  });
  const sb = { from: table => ({ update: values => ({ eq: (idKey, id) => ({ eq: async (userKey, userId) => {
    writes.push({ table, idKey, id, userKey, userId, values, disabled: button.disabled });
    rows.find(r => r.id === id).sortOrder = values.sort_order;
    return { error: null };
  } }) }) }) };
  const ui = vm.runInNewContext(`${handler}\n({ sortCategoriesAlphabetically, moveCategory })`, {
    sb, sbUser: { id: 'account-one' }, state, TB_CONST: { TABLES: { categories: 'categories' } },
    window: { TBSettingsCategoriesView: { sortCategoryRowsAlphabetically } },
    document: { documentElement: { lang: 'fr-FR' }, getElementById: id => id === 'cat-sort-az' ? button : null },
    safeCall: (_label, call) => call(), refreshFromServer, renderSettings: vi.fn(),
  });
  return { ui, state, button, writes, refreshFromServer };
}

it('sorts accents, ignores case and keeps the input unchanged', () => {
  const rows = [{id:'1',name:'Visa'}, {id:'2',name:'Équipement'}, {id:'3',name:'abonnements'}, {name:'local'}];
  expect(sortCategoryRowsAlphabetically(rows, 'fr').map(r => r.name)).toEqual(['abonnements','Équipement','Visa']);
  expect(rows[0].name).toBe('Visa');
});
it('persists only ranks for the signed-in account, avoids redundant writes and keeps manual ordering available', async () => {
  const { ui, state, button, writes, refreshFromServer } = fixture(['Travail','Équipement','Autre']);
  await ui.sortCategoriesAlphabetically();
  expect(state.categoriesRows.map(row => row.name)).toEqual(['Autre','Équipement','Travail']);
  expect(writes.map(({table,idKey,id,userKey,userId,values,disabled}) => [table,idKey,id,userKey,userId,Object.keys(values),disabled])).toEqual([
    ['categories','id','3','user_id','account-one',['sort_order','updated_at'],true],
    ['categories','id','1','user_id','account-one',['sort_order','updated_at'],true],
  ]);
  expect(refreshFromServer).toHaveBeenCalledTimes(1);
  expect(button.disabled).toBe(false);
  await ui.sortCategoriesAlphabetically();
  expect(writes).toHaveLength(2);
  await ui.moveCategory('Travail', 'up');
  expect(state.categoriesRows.map(row => row.name)).toEqual(['Autre','Travail','Équipement']);
});
it('connects the visible localized button to the sort handler', () => {
  const html = readFileSync('index.html', 'utf8');
  expect(html).toMatch(/id="cat-sort-az"[^>]*type="button"[^>]*onclick="sortCategoriesAlphabetically\(\)"[^>]*data-t="settings.categories.sort_az"/);
  for (const [file, label] of [['00_i18n','Trier A–Z'], ['00_i18n_en','Sort A–Z'], ['00_i18n_es','Ordenar A–Z']]) {
    expect(readFileSync(`public/legacy/js/${file}.js`, 'utf8')).toContain(`"settings.categories.sort_az": "${label}"`);
  }
});
