export function keepGuidedDialogInViewport(dialog) {
  const viewport=window.visualViewport;
  if(!viewport)return;
  const sync=()=>{
    dialog.style.setProperty('--tb-guide-viewport-height',viewport.height+'px');
    dialog.style.setProperty('--tb-guide-viewport-top',viewport.offsetTop+'px');
  };
  viewport.addEventListener('resize',sync);
  viewport.addEventListener('scroll',sync);
  dialog.addEventListener('close',()=>{
    viewport.removeEventListener('resize',sync);
    viewport.removeEventListener('scroll',sync);
  },{once:true});
  sync();
}

export function loadRealStartStyles() {
  if (document.getElementById('tb-real-start-style')) return;
  const link = document.createElement('link');
  link.id = 'tb-real-start-style';
  link.rel = 'stylesheet';
  link.href = new URL('./real-start.css', import.meta.url);
  document.head.append(link);
}

const copy = {
  fr: {
    badge: 'Premiers pas', exit: 'Quitter le guide', edit: 'Choisir mon budget par jour', editUnavailable: 'Ouvre ta période dans Budget pour la modifier.',
    budget: ['Ajuste ton budget', 'Combien veux-tu pouvoir dépenser par jour ? Une seule période suffit pour commencer. Enregistre tes changements avant de continuer.', 'Continuer vers les wallets'],
    wallets: ["Crée ton premier wallet", "Choisis où tu gardes ton argent. Tu indiqueras ensuite son nom, sa devise et son solde de départ.", "Continuer vers les transactions"],
    transaction: ["Veux-tu ajouter ta première transaction ?", "Ton wallet est prêt. Une dépense incluse dans ton budget réduit ce qu’il te reste à dépenser. Si tu la marques comme payée, elle est aussi déduite du solde du wallet. Tu peux le faire maintenant ou plus tard depuis Transactions.", "Ajouter ma première transaction"], later: "Plus tard",
    walletError: 'Le formulaire Wallet n’a pas pu s’ouvrir.', noBudget: 'Crée un budget avant de continuer.',
  },
  en: {
    badge: 'First steps', exit: 'Leave setup', edit: 'Set my daily budget', editUnavailable: 'Open your period in Budget to edit it.',
    budget: ['Set up your budget', 'Check the dates and how much you want to spend each day. One period is enough to get started. Save any changes in the form before continuing.', 'Continue to wallets'],
    wallets: ["Create your first wallet", "Choose where you keep your money, then enter its name, currency and starting balance.", "Continue to transactions"],
    transaction: ["Ready to add your first transaction?", "Your wallet is ready. An expense included in your budget reduces what you have left to spend. If you mark it as paid, it also reduces the wallet balance. You can do it now or later from Transactions.", "Add my first transaction"], later: "Later",
    walletError: 'The wallet form could not open.', noBudget: 'Create a budget before continuing.',
  },
  es: {
    badge: 'Primeros pasos', exit: 'Salir de la guía', edit: 'Elegir mi presupuesto diario', editUnavailable: 'Abre tu periodo en Presupuesto para editarlo.',
    budget: ['Ajusta tu presupuesto', 'Revisa las fechas y cuánto quieres gastar al día. Para empezar basta con un periodo. Guarda los cambios en el formulario antes de continuar.', 'Continuar a carteras'],
    wallets: ["Crea tu primera cartera", "Elige dónde guardas tu dinero. Después indica su nombre, moneda y saldo inicial.", "Continuar a transacciones"],
    transaction: ["¿Quieres añadir tu primera transacción?", "Tu cartera está lista. Un gasto incluido en tu presupuesto reduce lo que te queda por gastar. Si lo marcas como pagado, también se descuenta del saldo de la cartera. Puedes hacerlo ahora o más tarde desde Transacciones.", "Añadir mi primera transacción"], later: "Más tarde",
    walletError: 'No se pudo abrir el formulario de carteras.', noBudget: 'Crea un presupuesto antes de continuar.',
  },
};

export function openRealStart({language, isCurrent, showView, hasBudget, getWallet, createWallet, openTransaction, editPeriod, fromStep = "budget", resumeBudget, resumeWalletId, onTransactionChoice, onDefer}) {
  if (!isCurrent()) return;
  loadRealStartStyles();
  document.querySelectorAll('.tb-start-step').forEach(el => el.remove());
  const t = copy[language] || copy.fr;
  const panel = document.createElement('section');
  panel.className = 'card tb-start-step';
  panel.setAttribute('aria-labelledby','tb-start-heading');
  const label = document.createElement('p');
  label.className = 'tb-start-kicker';
  const track = document.createElement('div');
  track.className = 'tb-start-track';
  track.setAttribute('aria-hidden','true');
  track.replaceChildren(...Array.from({length:4},()=>document.createElement('span')));
  const heading = document.createElement('h2');
  heading.id = 'tb-start-heading';
  heading.tabIndex = -1;
  const detail = document.createElement('p');
  detail.className = 'muted';
  const status = document.createElement('p');
  status.className = 'muted';
  status.setAttribute('role','status');
  const actions = document.createElement('div');
  actions.className = 'tb-start-actions';
  panel.append(label,track,heading,detail,actions,status);
  const active = () => panel.isConnected && isCurrent();
  const button = (text, fn, primary = false) => {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = primary ? 'btn primary' : 'btn';
    control.textContent = text;
    control.onclick = () => { if (active()) fn(control); else panel.remove(); };
    actions.append(control);
    return control;
  };
  const display = (step, startImmediately = false, selectedWallet = null) => {
    if (!isCurrent()) { panel.remove(); return; }
    const view = {budget:'budget',wallets:'dashboard',transaction:'dashboard'}[step];
    showView(view);
    const root = document.getElementById('view-' + view);
    if (!root) { panel.remove(); return; }
    root.prepend(panel);
    const stepNumber = {budget:2,wallets:3,transaction:4}[step];
    label.textContent = t.badge + ' · ' + stepNumber + '/4';
    [...track.children].forEach((el,i) => el.classList.toggle('filled',i < stepNumber));
    const [title, body, first] = t[step];
    heading.textContent = title;
    detail.textContent = body;
    actions.replaceChildren();
    status.textContent = '';
    if (step === 'budget') {
      if (resumeBudget) {
        const resume = language === 'en' ? 'Create my budget' : language === 'es' ? 'Crear mi presupuesto' : 'Créer mon budget';
        button(resume, () => resumeBudget(), true);
      } else {
        button(t.edit, () => { if (!editPeriod?.()) status.textContent = t.editUnavailable; }, true);
      }
      button(first, () => { if (hasBudget()) display('wallets', true); else status.textContent = t.noBudget; });
    } else if (step === 'wallets') {
      let working = false;
      const next = wallet => {
        onTransactionChoice?.(wallet.id);
        display('transaction', false, wallet);
      };
      const startWallet = async () => {
        if (!active() || working) return;
        working = true;
        actions.querySelectorAll('button').forEach(btn => { btn.disabled = true; });
        try {
          const wallet = await createWallet();
          if (active() && wallet) next(wallet);
        } catch (_) {
          if (active()) status.textContent = t.walletError;
        } finally {
          working = false;
          if (active()) actions.querySelectorAll('button').forEach(btn => { btn.disabled = false; });
        }
      };
      const wallet = getWallet();
      const addWallet = language === 'en' ? 'Add a wallet' : language === 'es' ? 'Añadir una cartera' : 'Ajouter un wallet';
      const create = button(addWallet, startWallet, !wallet);
      if (wallet) {
        button(first, () => { const current = getWallet(); if (current) next(current); }, true);
      } else if (startImmediately) {
        queueMicrotask(() => {
          if (create.isConnected && active()) void startWallet();
        });
      }
    } else if (step === 'transaction') {
      const wallet = selectedWallet || getWallet(resumeWalletId);
      if (!wallet) { display('wallets'); return; }
      button(first, () => {
        panel.remove();
        showView('transactions');
        openTransaction(wallet.id);
      }, true);
      button(t.later, () => { onDefer?.(); panel.remove(); });
    }
    if (step !== 'transaction') button(t.exit, () => panel.remove());
    heading.focus({preventScroll:true});
    panel.scrollIntoView({block:'start'});
  };
  display(['wallets','transaction'].includes(fromStep) ? fromStep : 'budget', fromStep==='wallets');
}
