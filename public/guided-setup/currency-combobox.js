// A single editable control for both lookup and selection in account setup.
export function mountCurrencyCombobox({ input, list, status, codes, initial, language, noResults, chooseResult, onChange }) {
  const names = new Intl.DisplayNames([language || 'fr'], { type:'currency' });
  const clean = value => String(value).normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase();
  const rows = [...new Set(codes)].filter(code=>/^[A-Z]{3}$/.test(code)).map(code=>({code,name:names.of(code)}));
  const display = row => row.code + ' · ' + row.name;
  let chosen = rows.find(row=>row.code===initial) || rows[0];
  let visible = [];
  let active = -1;
  let open = false;
  const close = () => {
    open = false;
    list.hidden = true;
    input.setAttribute('aria-expanded','false');
    input.removeAttribute('aria-activedescendant');
  };
  const recover = () => { input.value = display(chosen); status.textContent = ''; close(); };
  const choose = row => {
    chosen = row;
    recover();
    onChange?.(row.code);
  };
  function highlight(index) {
    active = index;
    [...list.children].forEach((el,i) => el.classList.toggle('is-current',i===active));
    if (active < 0) input.removeAttribute('aria-activedescendant');
    else {
      const row = list.children[active];
      input.setAttribute('aria-activedescendant',row.id);
      row.scrollIntoView({block:'nearest'});
    }
  }
  function show(query) {
    const term = clean(query);
    const score = row => clean(row.code).startsWith(term) ? 0 : clean(row.name).startsWith(term) ? 1 :
      clean(display(row)).includes(term) ? 2 : 3;
    visible = term ? rows.filter(row=>score(row)<3).sort((a,b)=>score(a)-score(b)) :
      [chosen,...rows.filter(row=>row!==chosen)];
    list.replaceChildren(...visible.map(row=>{
      const option=document.createElement('li');
      option.id=list.id+'-'+row.code;
      option.setAttribute('role','option');
      option.setAttribute('aria-selected',String(row===chosen));
      const code=document.createElement('strong');
      code.textContent=row.code;
      option.append(code,document.createTextNode(row.name));
      option.addEventListener('pointerdown',event=>{if(event.pointerType==='mouse')event.preventDefault();});
      option.addEventListener('click',()=>choose(row));
      return option;
    }));
    list.hidden=!visible.length;
    open=true;
    input.setAttribute('aria-expanded',String(!!visible.length));
    status.textContent=visible.length ? '' : noResults;
    highlight(-1);
  }
  function confirm() {
    if (input.value===display(chosen)) return true;
    const term=clean(input.value);
    const selectable=rows.filter(row=>[row.code,row.name,display(row)].some(value=>clean(value)===term));
    if(selectable.length===1){choose(selectable[0]);return true;}
    show(input.value);
    if(visible.length===1){choose(visible[0]);return true;}
    status.textContent=visible.length?chooseResult:noResults;
    input.focus({preventScroll:true});
    return false;
  }
  recover();
  input.addEventListener('click',()=>{if(!open){const selected=input.value===display(chosen); show(selected?'':input.value);if(selected)input.select();}});
  input.addEventListener('input',()=>show(input.value));
  input.addEventListener('blur',()=>setTimeout(()=>{if(document.activeElement!==input)close();},120));
  input.addEventListener('keydown',event=>{
    if(event.isComposing)return;
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){
      event.preventDefault();
      if(!open)show(input.value===display(chosen)?'':input.value);
      if(visible.length)highlight(active<0?(event.key==='ArrowDown'?0:visible.length-1):
        (active+(event.key==='ArrowDown'?1:-1)+visible.length)%visible.length);
    }else if(event.key==='Enter'&&open){
      event.preventDefault();
      if(active>=0)choose(visible[active]);else confirm();
    }else if(event.key==='Escape'&&open){
      event.preventDefault();event.stopPropagation();recover();
    }
  });
  return { currency:()=>chosen.code, confirm };
}
