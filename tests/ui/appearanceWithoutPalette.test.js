import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { expect, test, vi } from 'vitest';
import { parse } from 'parse5';

test('keeps the old palette controls inert while preserving the theme switch', () => {
  const tree = parse(readFileSync('index.html', 'utf8'));
  const all = (node, out = []) => { out.push(node); for (const child of node.childNodes || []) all(child, out); return out; };
  const nodes = all(tree);
  const card = nodes.find(n => n.attrs?.some(a => a.name === 'class' && a.value.includes('tb-settings-card--palette')));
  expect(card.attrs.map(a => a.name)).toEqual(expect.arrayContaining(['hidden', 'inert']));
  expect(nodes.some(n => n.attrs?.some(a => a.name === 'onclick' && a.value === 'toggleTheme()'))).toBe(true);
});

test('stored palettes survive sync but no longer override the theme or make a network write', async () => {
  const colors = { accent: '#111111', good: '#222222', warn: '#333333', bad: '#444444' };
  const values = new Map([['palette', JSON.stringify(colors)], ['preset', 'Custom']]);
  const removeProperty = vi.fn();
  const from = vi.fn();
  const preset = { closest: () => ({ hidden: true }), addEventListener: vi.fn() };
  const ctx = vm.createContext({
    document: { documentElement: { style: { removeProperty } }, getElementById: id => id === 'p-preset' ? preset : null },
    localStorage: { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) },
    PALETTE_KEY: 'palette', PRESET_KEY: 'preset', PALETTES: { Ocean: colors }, sbUser: { id: 'fake' }, sb: { from },
    console,
  });
  vm.runInContext(readFileSync('public/legacy/js/02_palette_local_server_sync_robuste.js', 'utf8'), ctx);
  await ctx.applyPalette(colors, 'Custom', { persistLocal: true, persistRemote: false });
  ctx.initPaletteUI();
  expect(removeProperty.mock.calls.flat()).toEqual(['--accent', '--accent-soft', '--good', '--warn', '--bad']);
  expect(preset.addEventListener).not.toHaveBeenCalled();
  expect(values.get('palette')).toBe(JSON.stringify(colors));
  expect(values.get('preset')).toBe('Custom');
  expect(from).not.toHaveBeenCalled();
});
