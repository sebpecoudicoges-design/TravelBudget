const guides = [
  { id: 'budget', duration: '1:45', title: { fr: 'Budget : d’où vient ton disponible ?', en: 'Budget: where does your daily allowance come from?', es: 'Presupuesto: ¿de dónde sale lo que te queda?' } },
  { id: 'subscriptions', duration: '2:00', title: { fr: 'Abonnements : ce qui revient chaque mois', en: 'Subscriptions: what comes in and goes out each month', es: 'Suscripciones: lo que entra y sale cada mes' } },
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

export function mountModuleVideos(section, language, { observeView } = {}) {
  if (window.Capacitor?.isNativePlatform?.() || section.dataset.language === language) return;
  const [title, description, open] = labels[language] || labels.fr;
  section.dataset.language = language;
  section.classList.add('tb-module-videos');
  const heading = node('h3', title);
  const intro = node('p', description);
  intro.className = 'muted';
  section.replaceChildren(heading, intro);
  for (const guide of guides) {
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
      video.poster = url.href + '.jpg';
      video.setAttribute('aria-label', label);
      video.src = url.href + '.mp4';
      video.addEventListener('play', () => {
        for (const player of section.querySelectorAll('video')) if (player !== video) player.pause();
        section.closest('dialog')?.querySelector(':scope > video')?.pause();
      });
      const link = node('a', open);
      link.href = video.src;
      link.target = '_blank';
      link.rel = 'noopener';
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
