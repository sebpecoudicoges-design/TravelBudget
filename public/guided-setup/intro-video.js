import { keepGuidedDialogInViewport, loadRealStartStyles } from "./real-start.js";
import { createGuidePlayer, introGuide } from "./module-videos.js";

// This optional introduction is separate from the account setup milestones.
const active = new Map();
const seen = new Set();
const keyFor = uid => 'tb-first-steps-intro-v1:' + uid;
const copy = {
  fr: ['Découvre What’s Left en 1 minute', 'Du tableau de bord aux réglages : vois comment une dépense change ton budget et le solde de ton wallet. Vidéo en français.', 'Commencer directement', 'Continuer vers Premiers pas', 'La vidéo n’est pas disponible. Tu peux quand même commencer.', 'L’essentiel en texte', 'Le tableau de bord montre ce qu’il te reste à dépenser. Dans Transactions, choisis un wallet et enregistre ta dépense : si elle compte dans ton budget et qu’elle est payée, elle réduit à la fois ton budget restant et le solde du wallet. Budget définit ta cible et tes périodes. Réglages permet de choisir notamment ta devise de base.'],
  en: ['Meet What’s Left in one minute', 'From the dashboard to settings, see how an expense changes your budget and your wallet balance. The video is in French.', 'Start directly', 'Continue to First steps', 'The video is unavailable. You can still get started.', 'Read the essentials', 'The dashboard shows what you have left to spend. In Transactions, choose a wallet and record an expense. A paid expense included in your budget reduces both your remaining budget and the wallet balance. Use Budget to set your target and periods, and Settings to choose your base currency.'],
  es: ['Descubre What’s Left en un minuto', 'Del panel a los ajustes: descubre cómo un gasto cambia tu presupuesto y el saldo de tu cartera. El vídeo está en francés.', 'Empezar directamente', 'Continuar a Primeros pasos', 'El vídeo no está disponible. Puedes empezar igualmente.', 'Leer lo esencial', 'El panel muestra cuánto te queda por gastar. En Transacciones, elige una cartera y registra un gasto. Si está pagado e incluido en el presupuesto, reduce tanto el presupuesto restante como el saldo de la cartera. En Presupuesto defines tu objetivo y tus periodos. En Ajustes puedes elegir la moneda base.'],
};

export async function offerFirstStepsVideo({ uid, isCurrent, language }) {
  if (!isCurrent() || seen.has(uid) ||
      !HTMLDialogElement.prototype.showModal) return;
  try { if (localStorage.getItem(keyFor(uid)) === '1') return; } catch (_) {}
  // A second boot callback for the same account must not open another dialog.
  if (active.has(uid)) return active.get(uid);
  if (document.querySelector('#tb-guided-account-quiz, #tb-welcome-video')) return;

  const [title, description, skip, next, unavailable, read, transcript] = copy[language] || copy.fr;
  const dialog = document.createElement('dialog');
  dialog.id = 'tb-welcome-video';
  dialog.className = 'card tb-guided-account tb-welcome-video';
  dialog.setAttribute('closedby', 'closerequest');
  dialog.setAttribute('aria-labelledby', 'tb-welcome-video-title');
  dialog.setAttribute('aria-describedby', 'tb-welcome-video-description');
  dialog.innerHTML = '<div class="tb-guided-account-body"><h2 id="tb-welcome-video-title" tabindex="-1"></h2>' +
    '<p class="muted" id="tb-welcome-video-description"></p>' +
    '<p class="muted" role="status"></p><details><summary></summary><p></p></details></div>' +
    '<footer class="tb-guided-account-footer"><div class="tb-quiz-actions">' +
    '<button class="btn primary" type="button" data-continue></button></div></footer>';
  const heading = dialog.querySelector('h2');
  const status = dialog.querySelector('[role=status]');
  const nextButton = dialog.querySelector('[data-continue]');
  heading.textContent = title;
  dialog.querySelector('#tb-welcome-video-description').textContent = description;
  dialog.querySelector('summary').textContent = read;
  dialog.querySelector('details p').textContent = transcript;
  nextButton.textContent = skip;
  const video = createGuidePlayer(introGuide, language);
  status.before(video);
  video.addEventListener('error', () => {
    if (!video.hasAttribute('src')) return;
    status.textContent = unavailable;
    nextButton.textContent = skip;
    video.hidden = true;
    nextButton.focus();
  });
  video.addEventListener('playing', () => { nextButton.textContent = next; });
  video.addEventListener('ended', () => nextButton.focus());
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  active.set(uid, pending);

  function close(remember = true) {
    if (!active.has(uid)) return;
    if (remember && isCurrent()) {
      seen.add(uid);
      try { localStorage.setItem(keyFor(uid), '1'); } catch (_) {}
    }
    video.pause();
    video.removeAttribute('src');
    video.load();
    window.removeEventListener('tb:auth_scope_changed', onScopeChange);
    if (dialog.open) dialog.close();
    dialog.remove();
    active.delete(uid);
    finish();
  }
  function onScopeChange() { if (!isCurrent()) close(false); }
  nextButton.addEventListener('click', () => close());
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  window.addEventListener('tb:auth_scope_changed', onScopeChange);
  try {
    loadRealStartStyles();
    document.body.append(dialog);
    dialog.showModal();
    keepGuidedDialogInViewport(dialog);
    heading.focus({preventScroll:true});
  } catch (_) { close(false); }
  return pending;
}
