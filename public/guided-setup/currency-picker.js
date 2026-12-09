export function addCurrencySearch(select, language = 'fr') {
  if (!select) return;
  const txt = (fr, en, es) => language === 'es' ? es : language === 'en' ? en : fr;
  const label = document.createElement('label');
  label.className = 'field tb-currency-search';
  label.textContent = txt('Rechercher une devise', 'Search for a currency', 'Buscar una moneda');
  const search = document.createElement('input');
  search.type = 'search';
  search.autocomplete = 'off';
  search.placeholder = txt('Code ou nom, ex. AUD', 'Code or name, e.g. AUD', 'Código o nombre, p. ej., AUD');
  const status = document.createElement('small');
  status.className = 'muted';
  status.setAttribute('aria-live', 'polite');
  label.append(search, status);
  (select.closest('label') || select).before(label);

  const names = new Intl.DisplayNames([language], { type: 'currency' });
  const normalized = text => String(text).normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
  const options = [...select.options];
  for (const option of options) {
    if (/^[A-Z]{3}$/.test(option.value)) option.textContent = option.value + ' · ' + names.of(option.value);
  }
  let matches = options;
  const filter = () => {
    const value = select.value;
    const term = normalized(search.value);
    const score = option => {
      const code = normalized(option.value);
      const name = normalized(names.of(option.value));
      return code.startsWith(term) ? 0 : name.startsWith(term) ? 1 : (code.includes(term) || name.includes(term)) ? 2 : 3;
    };
    matches = term ? options.filter(option => score(option) < 3).sort((a, b) => score(a) - score(b)) : options;
    const selected = options.find(option => option.value === value);
    select.replaceChildren(...matches, ...(selected && !matches.includes(selected) ? [selected] : []));
    select.value = value;
    status.textContent = term && !matches.length ? (txt('Aucune devise trouvée', 'No matching currency', 'No se encontró ninguna moneda')) : '';
  };
  search.addEventListener('input', filter);
  search.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    const term = normalized(search.value);
    const match = matches.find(option => normalized(option.value) === term) || (matches.length === 1 ? matches[0] : null);
    if (match) {
      select.value = match.value;
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    select.focus();
  });
}
