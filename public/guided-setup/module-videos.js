const introGuide = { id: 'intro', duration: '1:00', path: '../media/whats-left-premiers-pas-fr-v1.mp4', title: { fr: 'Découvre What’s Left en 1 minute', en: 'Meet What’s Left in one minute', es: 'Descubre What’s Left en un minuto' } };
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
    const label = `${guide.title[language] || guide.title.fr} · ${guide.duration}`;
    const details = node('details');
    const summary = node('summary', label);
    const body = node('div');
    const url = new URL(`../media/guides/${guide.id}-fr`, import.meta.url);
    details.append(summary, body);
    section.append(details);
    let video;
    details.addEventListener('toggle', () => {
      if (!details.open) return video?.pause();
      if (video) return;
      video = node('video');
      video.controls = true;
      video.playsInline = true;
      video.preload = 'none';
      video.width = 360;
      video.height = 640;
      if (!guide.path) video.poster = url.href + '.jpg';
      video.setAttribute('aria-label', label);
      video.src = guide.path ? new URL(guide.path, import.meta.url).href : url.href + '.mp4';
      video.addEventListener('play', () => {
        for (const player of section.querySelectorAll('video')) if (player !== video) player.pause();
        section.closest('dialog')?.querySelector(':scope > video')?.pause();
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
