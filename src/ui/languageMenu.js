import './languageMenu.css';
(() => {
  'use strict';
  const { document, MutationObserver, requestAnimationFrame } = globalThis;
  if (!document || !MutationObserver) return;
  const LOCALES = Object.freeze({ fr: 'Français', en: 'English', es: 'Español' });
  const LABELS = Object.freeze({ fr: 'Choisir la langue', en: 'Choose language', es: 'Elegir idioma' });
  const TARGETS = '#tbHeaderLanguage, #tbSettingsLanguage, #tbAuthLanguage, select[data-tb-flag-language]';
  const widgets = new WeakMap();
  const locale = x => Object.hasOwn(LOCALES, x) ? x : 'fr';
  let active;
  function makeFlag(lang) {
    const img = document.createElement('img');
    img.width = 22;
    img.height = 15;
    img.alt = '';
    img.className = 'tb-flag-menu__flag';
    img.src = '/flag-' + locale(lang) + '.svg';
    return img;
  }

  function mount(native) {
    if (widgets.has(native)) return;
    const choices = [...native.options].filter(o => Object.hasOwn(LOCALES, o.value));
    if (choices.length < 2) return;
    const container = document.createElement('div');
    container.className = 'tb-flag-menu';
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'tb-flag-menu__trigger';
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.setAttribute('aria-expanded', 'false');
    const icon = makeFlag(native.value);
    const arrow = document.createElement('span');
    arrow.className = 'tb-flag-menu__arrow';
    arrow.setAttribute('aria-hidden', 'true');
    trigger.append(icon, arrow);
    const menu = document.createElement('div');
    menu.className = 'tb-flag-menu__options';
    menu.id = native.id + '-flag-options';
    menu.setAttribute('role', 'menu');
    menu.hidden = true;
    trigger.setAttribute('aria-controls', menu.id);
    const options = choices.map(option => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tb-flag-menu__option';
      btn.setAttribute('role', 'menuitemradio');
      btn.tabIndex = -1;
      btn.dataset.locale = option.value;
      btn.lang = option.value;
      btn.disabled = option.disabled;
      const label = document.createElement('span');
      label.textContent = LOCALES[option.value];
      const check = document.createElement('span');
      check.className = 'tb-flag-menu__check';
      check.setAttribute('aria-hidden', 'true');
      check.textContent = '✓';
      btn.append(makeFlag(option.value), label, check);
      btn.addEventListener('click', () => {
        close(true);
        if (native.value === option.value) return;
        native.value = option.value;
        sync();
        native.dispatchEvent(new Event('change', { bubbles: true }));
      });
      menu.append(btn);
      return btn;
    });
    const enabled = () => options.filter(b => !b.disabled);
    function sync() {
      const selected = locale(native.value);
      const label = LABELS[locale(document.documentElement.lang || selected)];
      icon.src = '/flag-' + selected + '.svg';
      trigger.setAttribute('aria-label', label + ' · ' + LOCALES[selected]);
      trigger.title = label + ' · ' + LOCALES[selected];
      menu.setAttribute('aria-label', label);
      for (const option of options) option.setAttribute('aria-checked', String(option.dataset.locale === selected));
    }
    function close(focus) {
      trigger.setAttribute('aria-expanded', 'false');
      menu.hidden = true;
      if (active === api) active = null;
      if (focus && trigger.isConnected) trigger.focus();
    }
    function open(edge) {
      if (active && active !== api) active.close(false);
      sync();
      trigger.setAttribute('aria-expanded', 'true');
      menu.hidden = false;
      menu.style.removeProperty('--tb-flag-menu-shift');
      const rect = menu.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      const shift = rect.left < 8 ? 8 - rect.left : Math.min(0, viewportWidth - 8 - rect.right);
      if (shift) menu.style.setProperty('--tb-flag-menu-shift', shift + 'px');
      const buttons = enabled();
      const chosen = buttons.find(b => b.dataset.locale === native.value);
      (edge === 'first' ? buttons[0] : edge === 'last' ? buttons.at(-1) : chosen || buttons[0])?.focus();
      active = api;
    }
    trigger.addEventListener('click', () => menu.hidden ? open() : close(true));
    trigger.addEventListener('keydown', event => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      open(event.key === 'ArrowUp' ? 'last' : 'first');
    });
    menu.addEventListener('keydown', event => {
      if (event.key === 'Tab') { close(true); return; }
      if (event.key === 'Escape') { event.preventDefault(); close(true); return; }
      const buttons = enabled();
      const current = buttons.indexOf(document.activeElement);
      const n = buttons.length;
      if (!n || !['Home', 'End', 'ArrowDown', 'ArrowUp'].includes(event.key)) return;
      event.preventDefault();
      buttons[event.key === 'Home' ? 0 : event.key === 'End' ? n - 1 : (current + (event.key === 'ArrowDown' ? 1 : n - 1)) % n].focus();
    });
    native.addEventListener('change', sync);
    container.append(trigger, menu);
    const settings = native.closest('label.tb-settings-language');
    if (settings) {
      settings.classList.add('tb-flag-menu__native-label');
      settings.after(container);
      container.classList.add('tb-flag-menu--settings');
    } else {
      native.after(container);
      native.parentElement.classList.add('tb-flag-menu__host');
    }
    native.classList.add('tb-flag-menu__native');
    const api = { container, close, sync };
    widgets.set(native, api);
    sync();
  }
  document.addEventListener('pointerdown', event => {
    if (active && !active.container.contains(event.target)) active.close(false);
  });
  function scan() { document.querySelectorAll(TARGETS).forEach(el => { mount(el); widgets.get(el)?.sync(); }); }
  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; scan(); });
  };
  new MutationObserver(records => {
    if (records.some(r => r.type === 'attributes' ||
      [...r.addedNodes].some(n => n.nodeType === 1 && (n.matches(TARGETS) || n.querySelector(TARGETS))))) schedule();
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['lang'] });
  document.addEventListener('DOMContentLoaded', scan, { once: true });
  scan();
})();
