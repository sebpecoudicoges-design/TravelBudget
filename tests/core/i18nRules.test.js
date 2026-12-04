import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import vm from 'node:vm';

function loadDictionaries() {
  const code = fs.readFileSync('public/legacy/js/00_i18n.js', 'utf8');
  const enCode = fs.readFileSync('public/legacy/js/00_i18n_en.js', 'utf8');
  const sandbox = {
    window: {},
    document: {
      documentElement: {},
      querySelectorAll: () => [],
      getElementById: () => null,
      createElement: () => ({ set src(value) { this._src = value; }, get src() { return this._src; } }),
      head: { appendChild: () => {} },
    },
    localStorage: {
      getItem: () => null,
      setItem: () => {},
    },
  };
  sandbox.window.window = sandbox.window;
  sandbox.window.document = sandbox.document;
  sandbox.window.localStorage = sandbox.localStorage;
  vm.runInNewContext(code, sandbox);
  vm.runInNewContext(enCode, sandbox);
  vm.runInNewContext(fs.readFileSync('public/legacy/js/00_i18n_es.js', 'utf8'), sandbox);
  return sandbox.window.TB_I18N;
}

describe('i18n dictionaries', () => {
  it('keeps French and English keys in sync', () => {
    const dicts = loadDictionaries();
    const fr = Object.keys(dicts.fr).sort();
    const en = Object.keys(dicts.en).sort();

    expect(en).toEqual(fr);
  });

  it('preserves placeholders and HTML tags in the Spanish UI catalogue', () => {
    const { en, es } = loadDictionaries();
    const markers = (value) => [...(value?.match(/\{[\w-]+\}|<\/?[a-z]+>/g) ?? [])].sort();
    expect(Object.keys(en).filter(key => !Object.hasOwn(es, key))).toEqual([]);
    expect(es['app.lang_es']).toBe('Español');
    expect(es['nav.transactions']).toBe('Transacciones');
    expect(es['transactions.action.add']).toBe('Añadir transacción');
    for (const [key, value] of Object.entries(es)) {
      expect(value, key).not.toMatch(/[\uFFFD\u001A]/);
      if (en[key]) expect(markers(value), key).toEqual(markers(en[key]));
    }
  });


  it('does not let a stale dictionary request override the last selection', async () => {
    const source = fs.readFileSync('public/legacy/js/00_i18n.js', 'utf8');
    const storage = new Map();
    const scripts = new Map();
    const sandbox = {
      window: {}, console: { warn() {} },
      document: {
        documentElement: {},
        querySelectorAll: () => [],
        getElementById: () => null,
        createElement: () => ({}),
        head: { appendChild: script => scripts.set(script.src, script) },
      },
      localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    };
    vm.runInNewContext(source, sandbox);
    const { window } = sandbox;
    const es = window.tbSetLang('es');
    const en = window.tbSetLang('en');
    const register = code => {
      const file = 'legacy/js/00_i18n_' + code + '.js';
      vm.runInNewContext(fs.readFileSync('public/' + file, 'utf8'), sandbox);
      scripts.get(file).onload();
    };
    register('en');
    expect(await en).toBe(true);
    register('es');
    expect(await es).toBe(false);
    expect(window.tbGetLang()).toBe('en');
    expect(storage.get('tb_lang_v1')).toBe('en');
    expect(await window.tbSetLang('es')).toBe(true);
    expect(window.tbT('nav.transactions')).toBe('Transacciones');
    expect(window.tbAssetText('Placements indisponibles.', 'Investments unavailable.')).toBe('No se pudieron cargar las inversiones.');
    expect(sandbox.document.documentElement.lang).toBe('es');
    expect(await window.tbSetLang('constructor')).toBe(false);
  });

  it('documents the account deletion cancellation period in both languages', () => {
    const dicts = loadDictionaries();
    expect(dicts.fr['settings.account.deletion_help']).toContain('délai de 7 jours');
    expect(dicts.en['settings.account.deletion_help']).toContain('seven days');
  });

  it('contains the document module UI keys', () => {
    const dicts = loadDictionaries();

    expect(dicts.fr['documents.action.share']).toBeTruthy();
    expect(dicts.en['documents.action.share']).toBeTruthy();
    expect(dicts.fr['documents.share.duration']).toBeTruthy();
    expect(dicts.en['documents.share.duration']).toBeTruthy();
  });

  it('contains transaction bulk safety messages', () => {
    const dicts = loadDictionaries();

    expect(dicts.fr['transactions.bulk.error.locked']).toContain('{count}');
    expect(dicts.en['transactions.bulk.error.locked']).toContain('{count}');
    expect(dicts.fr['transactions.bulk.error.none']).toBeTruthy();
    expect(dicts.en['transactions.bulk.error.none']).toBeTruthy();
  });

  it('keeps treated French labels free of broken replacement characters', () => {
    const dicts = loadDictionaries();

    expect(dicts.fr['documents.folder.unclassified']).toBe('Non classé');
    expect(dicts.fr['documents.sort.name_asc']).toBe('Nom A → Z');
    expect(dicts.fr['settings.account.mode.advanced']).toBe('Avancé');
    expect(dicts.fr['trip.history.search_placeholder']).toBe('Libellé, montant, participant…');
    expect(dicts.fr['help.quick_start.trip']).toBe('Utiliser Partage si tu dépenses à plusieurs');
    expect(dicts.en['documents.sort.name_asc']).toBe('Name A → Z');
    expect(dicts.en['help.quick_start.transactions']).toBe('Enter a first transaction');
  });

  it('keeps the English dictionary outside the boot i18n file', () => {
    const boot = fs.readFileSync('public/legacy/js/00_i18n.js', 'utf8');
    const english = fs.readFileSync('public/legacy/js/00_i18n_en.js', 'utf8');

    expect(boot).not.toContain('    en: {');
    expect(boot).toContain('legacy/js/00_i18n_en.js');
    expect(english).toContain("window.tbRegisterI18nDict('en', dict)");
    expect(english).toContain('"app.lang": "Language"');
  });
});
