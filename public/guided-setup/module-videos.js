export const introGuide = { id: 'intro', duration: '1:00', poster: '../media/whats-left-premiers-pas-fr-v1.jpg', path: '../media/whats-left-premiers-pas-fr-v1.mp4', title: { fr: 'Découvre What’s Left en 1 minute', en: 'Meet What’s Left in one minute', es: 'Descubre What’s Left en un minuto' } };
const guides = [
  { id: 'budget', duration: '1:45', title: { fr: 'Budget : d’où vient ton disponible ?', en: 'Budget: where does your daily allowance come from?', es: 'Presupuesto: ¿de dónde sale lo que te queda?' } },
  { id: 'subscriptions', duration: '2:00', title: { fr: 'Abonnements : ce qui revient chaque mois', en: 'Subscriptions: what comes in and goes out each month', es: 'Suscripciones: lo que entra y sale cada mes' } },
  { id: 'partage', duration: '2:00', title: { fr: 'Partage : qui a payé, et qui doit quoi ?', en: 'Sharing: who paid, and who owes what?', es: 'Compartir: ¿quién pagó y quién debe qué?' }, note: { fr: 'La validation et la contestation présentées sont réservées au pilote web.', en: 'The approval and dispute features shown are limited to the web pilot.', es: 'La validación y las reclamaciones mostradas se limitan al piloto web.' } },
];
const labels = {
  fr: ['Guides vidéo', 'Vidéos en français, avec sous-titres intégrés.', 'Ouvrir la vidéo séparément'],
  en: ['Video guides', 'French videos with French captions.', 'Open video separately'],
  es: ['Guías en vídeo', 'Vídeos en francés con subtítulos en francés.', 'Abrir el vídeo por separado'],
};
const node = (tag, text) => {
  const el = document.createElement(tag);
  el.textContent = text || '';
  return el;
};

function guideLabel(guide, language) {
  return `${guide.title[language] || guide.title.fr} · ${guide.duration}`;
}

export function createGuidePlayer(guide, language) {
  const player = node('video');
  player.controls = true;
  player.playsInline = true;
  player.preload = 'none';
  player.width = 360;
  player.height = 640;
  player.setAttribute('aria-label', guideLabel(guide, language));
  const base = new URL(`../media/guides/${guide.id}-fr`, import.meta.url).href;
  player.poster = guide.poster ? new URL(guide.poster, import.meta.url).href : base + '.jpg';
  player.src = guide.path ? new URL(guide.path, import.meta.url).href : base + '.mp4';
  return player;
}

const entryCopy = {
  fr: ['Passer la vidéo', 'Vidéo en français, sous-titrée. À revoir dans Aide → Guides vidéo.', 'La vidéo n’est pas disponible. Tu peux continuer.'],
  en: ['Skip video', 'French video with captions. Watch again in Help → Video guides.', 'The video is unavailable. You can continue.'],
  es: ['Saltar el vídeo', 'Vídeo en francés con subtítulos. Puedes volver a verlo en Ayuda → Guías en vídeo.', 'El vídeo no está disponible. Puedes continuar.'],
};
const sessionViewed = new Set();

export function mountEntryVideo(view, guideId, language, { uid, isCurrent }) {
  if (!uid || !view?.isConnected || !isCurrent() || view.classList.contains('hidden')) return;
  const guide = guides.find(g => g.id === guideId);
  if (!guide || view.querySelector('[data-module-guide-entry]')) return;
  const key = `tb-module-guide-v1:${uid}:${guideId}`;
  if (sessionViewed.has(key)) return;
  try { if (localStorage.getItem(key) === '1') return; } catch (_) {}

  const [skip, replay, unavailable] = entryCopy[language] || entryCopy.fr;
  const section = node('section');
  section.className = 'tb-module-videos tb-module-guide-entry';
  section.dataset.moduleGuideEntry = guideId;
  const heading = node('h3', guideLabel(guide, language));
  const button = node('button', skip);
  button.type = 'button';
  button.className = 'btn';
  const actions = node('div');
  actions.className = 'tb-module-guide-actions';
  actions.append(heading, button);
  const video = createGuidePlayer(guide, language);
  const status = node('p');
  status.setAttribute('role', 'status');
  status.hidden = true;
  const hint = node('p', replay);
  hint.className = 'muted';
  section.append(actions, hint);
  if (guide.note) section.append(node('p', guide.note[language] || guide.note.fr));
  section.append(video, status);

  const observer = new MutationObserver(() => {
    if (!isCurrent() || view.classList.contains('hidden') || view.hidden) close();
  });
  function close() {
    observer.disconnect();
    window.removeEventListener('tb:auth_scope_changed', close);
    video.pause();
    video.removeAttribute('src');
    video.load();
    section.remove();
  }
  video.addEventListener('error', () => {
    if (!section.isConnected || !video.hasAttribute('src')) return;
    video.hidden = true;
    status.hidden = false;
    status.textContent = unavailable;
  });
  button.addEventListener('click', () => {
    close();
    const target = view.querySelector('h1, h2, h3');
    if (target) { if (!target.hasAttribute('tabindex')) target.tabIndex = -1; target.focus(); }
  });
  view.prepend(section);
  observer.observe(view, { attributes: true, attributeFilter: ['class', 'hidden'] });
  window.addEventListener('tb:auth_scope_changed', close);
  // Remember an actually displayed guide, not a pending dynamic import.
  sessionViewed.add(key);
  try { localStorage.setItem(key, '1'); } catch (_) {}
}

export function mountModuleVideos(section, language, { observeView, only, includeIntro = false } = {}) {
  if (section.dataset.language === language) return;
  const [title, description, open] = labels[language] || labels.fr;
  section.dataset.language = language;
  section.classList.add('tb-module-videos');
  const heading = only ? null : node('h3', title);
  const intro = node('p', description);
  intro.className = 'muted';
  section.replaceChildren(...(heading ? [heading, intro] : []));
  const list = includeIntro ? [introGuide, ...guides] : guides;
  for (const guide of only ? list.filter(g => g.id === only) : list) {
    const label = guideLabel(guide, language);
    const details = node('details');
    const summary = node('summary', label);
    const body = node('div');
    details.append(summary, body);
    section.append(details);
    let video;
    details.addEventListener('toggle', () => {
      if (!details.open) return video?.pause();
      if (video) return;
      video = createGuidePlayer(guide, language);
      video.addEventListener('play', () => {
        for (const player of section.querySelectorAll('video')) if (player !== video) player.pause();
      });
      const link = node('a', open);
      link.href = video.src;
      link.target = '_blank';
      link.rel = 'noopener';
      if (guide.note) body.append(node('p', guide.note[language] || guide.note.fr));
      body.append(video, link);
    });
  }
  if (observeView) {
    const ob = new MutationObserver(() => {
      if (observeView.classList.contains('hidden') || observeView.hidden) {
        for (const player of section.querySelectorAll('video')) player.pause();
      }
    });
    section.tbVideoObserver?.disconnect();
    section.tbVideoObserver = ob;
    ob.observe(observeView, { attributes: true, attributeFilter: ['class', 'hidden'] });
  }
}
