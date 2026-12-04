(() => {
  'use strict';
  const copy = [
  [
    "Skip to content",
    "Aller au contenu",
    "Ir al contenido"
  ],
  [
    "Join the waitlist",
    "S’inscrire",
    "Apuntarme"
  ],
  [
    "EVERYDAY BUDGETING · TRAVEL READY",
    "BUDGET AU QUOTIDIEN ET EN VOYAGE",
    "PRESUPUESTO DIARIO Y DE VIAJE"
  ],
  [
    "Know what you",
    "Sache combien",
    "Descubre cuánto"
  ],
  [
    "can still",
    "tu peux encore",
    "te queda por"
  ],
  [
    "spend.",
    "dépenser.",
    "gastar."
  ],
  [
    "Your bank balance tells you what you have. What’s Left shows what you can spend today and what you’re on track to have at the end of your trip or budget period.",
    "Ton solde bancaire te dit ce que tu as. What’s Left te montre ce que tu peux dépenser aujourd’hui et ce qu’il devrait te rester à la fin de ton voyage ou de ta période de budget.",
    "Tu saldo bancario te dice cuánto tienes. What’s Left te muestra cuánto puedes gastar hoy y cuánto te quedaría al final de tu viaje o del período que elijas."
  ],
  [
    "See the app",
    "Voir l’app",
    "Ver la app"
  ],
  [
    "Early access or a launch email. You choose.",
    "Accès anticipé ou e-mail de lancement. À toi de choisir.",
    "Acceso anticipado o aviso de lanzamiento. Tú eliges."
  ],
  [
    "THE BUDGET CHECK",
    "POINT BUDGET",
    "TU PRESUPUESTO"
  ],
  [
    "Your budget at a glance",
    "Ton budget en un coup d’œil",
    "Tu presupuesto de un vistazo"
  ],
  [
    "APP PREVIEW",
    "APERÇU DE L’APP",
    "VISTA DE LA APP"
  ],
  [
    "Screen from the current app · Example data",
    "Capture réelle de l’app · Données fictives",
    "Captura real de la app · Datos de ejemplo"
  ],
  [
    "WHAT YOU CAN DO",
    "CE QUE TU PEUX FAIRE",
    "QUÉ PUEDES HACER"
  ],
  [
    "Less guessing.",
    "Moins d’incertitude.",
    "Menos dudas."
  ],
  [
    "More room to plan.",
    "Plus de marge pour prévoir.",
    "Más margen para planificar."
  ],
  [
    "01 / TODAY",
    "01 / AUJOURD’HUI",
    "01 / HOY"
  ],
  [
    "Check before you spend",
    "Vérifie avant de dépenser",
    "Comprueba antes de gastar"
  ],
  [
    "See what’s still available today against the budget you set.",
    "Vois ce qu’il te reste aujourd’hui sur le budget que tu t’es fixé.",
    "Mira cuánto te queda hoy del presupuesto que te has marcado."
  ],
  [
    "02 / THIS WEEK",
    "02 / CETTE SEMAINE",
    "02 / ESTA SEMANA"
  ],
  [
    "Spot a change in pace",
    "Vois si tu tiens le rythme",
    "Comprueba si vas al ritmo previsto"
  ],
  [
    "Compare spending for the week and the month without doing the maths yourself.",
    "Compare tes dépenses de la semaine et du mois sans sortir la calculatrice.",
    "Compara tus gastos de la semana y del mes sin hacer cuentas."
  ],
  [
    "03 / PERIOD END",
    "03 / FIN DE PÉRIODE",
    "03 / FIN DEL PERÍODO"
  ],
  [
    "Think past today",
    "Vois plus loin qu’aujourd’hui",
    "Mira más allá de hoy"
  ],
  [
    "Check your projected balance before the end of a trip or budget period.",
    "Estime ce qu’il te restera à la fin d’un voyage ou de ta période de budget.",
    "Estima cuánto te quedará al final de un viaje o del período que elijas."
  ],
  [
    "LOOK AHEAD",
    "PROJECTION",
    "PREVISIÓN"
  ],
  [
    "Am I on track to finish with enough left?",
    "Est-ce que je vais finir avec assez d’argent ?",
    "¿Me quedará suficiente dinero al final?"
  ],
  [
    "Your balance and your budget answer different questions. See what you’re projected to have after the days still ahead.",
    "Ton solde et ton budget ne disent pas la même chose. Estime ce qu’il te restera en tenant compte des jours à venir.",
    "Tu saldo y tu presupuesto no te dicen lo mismo. Estima cuánto te quedará teniendo en cuenta los días que faltan."
  ],
  [
    "Example data · Not a guarantee of future balance",
    "Données fictives · Le solde futur n’est pas garanti",
    "Datos de ejemplo · El saldo futuro no está garantizado"
  ],
  [
    "EARLY ACCESS",
    "ACCÈS ANTICIPÉ",
    "ACCESO ANTICIPADO"
  ],
  [
    "Get on the list.",
    "Rejoins la liste d’attente.",
    "Únete a la lista de espera."
  ],
  [
    "Want to try it before launch? Ask for a beta invite. Prefer to wait? Pick the launch email instead.",
    "Envie d’essayer avant le lancement ? Demande une invitation à la bêta. Tu préfères attendre ? Choisis l’e-mail de lancement.",
    "¿Quieres probar la app antes del lanzamiento? Pide una invitación a la beta. Si prefieres esperar, elige el aviso de lanzamiento."
  ],
  [
    "Signing up isn’t a guarantee of a beta spot.",
    "L’inscription ne garantit pas une place dans la bêta.",
    "Apuntarte no garantiza una plaza en la beta."
  ],
  [
    "Leave this blank",
    "Laisse ce champ vide",
    "Deja este campo en blanco"
  ],
  [
    "Email address",
    "Adresse e-mail",
    "Correo electrónico"
  ],
  [
    "What would you like to hear about?",
    "Quelles nouvelles veux-tu recevoir ?",
    "¿Qué avisos quieres recibir?"
  ],
  [
    "Choose one",
    "Choisis une option",
    "Elige una opción"
  ],
  [
    "A beta invitation",
    "Une invitation à la bêta",
    "Una invitación a la beta"
  ],
  [
    "A launch email",
    "Un e-mail de lancement",
    "Un aviso de lanzamiento"
  ],
  [
    "Both beta and launch",
    "Les deux",
    "Ambos"
  ],
  [
    "We’ll use your email only for the updates you choose. No newsletter.",
    "On utilise ton adresse uniquement pour les nouvelles choisies. Pas de newsletter.",
    "Solo usaremos tu correo para los avisos que elijas. Sin boletín."
  ],
  [
    "Waitlist privacy",
    "Confidentialité de la liste d’attente",
    "Privacidad de la lista de espera"
  ],
  [
    "Open the TravelBudget web app",
    "Ouvrir l’app web TravelBudget",
    "Abrir la app web de TravelBudget"
  ],
  [
    "Privacy",
    "Confidentialité",
    "Privacidad"
  ],
  [
    "Thanks for signing up.",
    "Merci pour ton inscription.",
    "Gracias por apuntarte."
  ],
  [
    "We’ll use your email for the beta invitation, the launch update, or both, depending on what you selected. Joining doesn’t guarantee a beta spot.",
    "On utilisera ton adresse pour t’envoyer une invitation à la bêta, un e-mail de lancement ou les deux, selon ton choix. L’inscription ne garantit pas une place dans la bêta.",
    "Usaremos tu correo para enviarte una invitación a la beta, un aviso de lanzamiento o ambos, según lo que hayas elegido. Apuntarte no garantiza una plaza en la beta."
  ],
  [
    "← Back to What’s Left",
    "← Retour à What’s Left",
    "← Volver a What’s Left"
  ],
  [
    "Waitlist privacy.",
    "Confidentialité de la liste d’attente",
    "Privacidad de la lista de espera"
  ],
  [
    "The What’s Left waitlist is run by the TravelBudget project. It collects your email address, the updates you select and, if present, whether you arrived from Instagram or TikTok. The form does not install analytics or ad tracking.",
    "La liste d’attente What’s Left est gérée par le projet TravelBudget. Elle recueille ton adresse e-mail, les nouvelles que tu choisis de recevoir et, si l’information est disponible, si tu viens d’Instagram ou de TikTok. Le formulaire n’installe aucun outil d’analyse ni de suivi publicitaire.",
    "El proyecto TravelBudget gestiona la lista de espera de What’s Left. Recoge tu correo, los avisos que elijas y, si consta, si llegaste desde Instagram o TikTok. El formulario no instala herramientas de análisis ni de seguimiento publicitario."
  ],
  [
    "What we use it for",
    "À quoi servent ces données",
    "Para qué usamos estos datos"
  ],
  [
    "We use your selection to send a beta invitation if a spot is available, a launch email, or both. The source label tells us which link brought sign-ups. We don’t sell the list or add you to a newsletter. Participation is optional and based on your choice.",
    "Selon ton choix, on t’envoie une invitation à la bêta si une place est disponible, un e-mail de lancement ou les deux. L’indication de provenance nous aide à savoir quel lien a mené à l’inscription. On ne vend pas la liste et on ne t’ajoute pas à une newsletter. L’inscription est facultative.",
    "Según tu elección, te enviamos una invitación a la beta si hay plazas, un aviso de lanzamiento o ambos. El origen nos indica qué enlace llevó a la inscripción. No vendemos la lista ni te suscribimos a un boletín. La participación es voluntaria."
  ],
  [
    "Where it goes",
    "Où vont ces données",
    "Dónde se guardan"
  ],
  [
    "Entries are handled by Netlify Forms and are not displayed on the website. We keep them only as long as necessary for the beta and launch updates you requested, unless you ask us to remove them sooner.",
    "Les inscriptions sont traitées par Netlify Forms et ne sont pas affichées sur le site. On les conserve le temps nécessaire pour les nouvelles de la bêta et du lancement que tu as demandées, sauf si tu demandes leur suppression plus tôt.",
    "Netlify Forms procesa las inscripciones, que no se muestran en el sitio. Solo las conservamos el tiempo necesario para enviarte los avisos solicitados, salvo que pidas antes que las eliminemos."
  ],
  [
    "Change your mind",
    "Si tu changes d’avis",
    "Si cambias de opinión"
  ],
  [
    "To request access, correction, deletion or to stop updates, use the contact details in the",
    "Pour accéder à tes données, les corriger, les supprimer ou ne plus recevoir de nouvelles, utilise les coordonnées de la",
    "Para acceder a tus datos, corregirlos, eliminarlos o dejar de recibir avisos, utiliza los datos de contacto del"
  ],
  [
    "TravelBudget privacy notice",
    "politique de confidentialité de TravelBudget",
    "aviso de privacidad de TravelBudget"
  ],
  [
    "You can also reply to any update to ask to be removed.",
    "Tu peux aussi répondre à un e-mail pour demander ton retrait de la liste.",
    "También puedes responder a cualquier aviso para pedir que te quitemos de la lista."
  ],
  [
    "What’s Left | Know what you can still spend",
    "What’s Left | Sache combien tu peux encore dépenser",
    "What’s Left | Descubre cuánto te queda por gastar"
  ],
  [
    "See what you can still spend today, stay on pace throughout the week, and plan what you want left at the end of a trip. Join the What’s Left waitlist.",
    "Vois ce que tu peux encore dépenser aujourd’hui, suis ton rythme de dépenses et prévois ce qu’il te restera en fin de voyage.",
    "Descubre cuánto puedes gastar hoy, sigue el ritmo de tus gastos y estima cuánto te quedará al final de tu viaje."
  ],
  [
    "A clearer budget for everyday life and travel. Join the waitlist for early access.",
    "Un budget plus clair au quotidien et en voyage. Inscris-toi pour découvrir l’app en avant-première.",
    "Un presupuesto más claro para el día a día y los viajes. Apúntate para probar la app antes del lanzamiento."
  ],
  [
    "Actual phone-sized app screenshot with the today, week and month budgets.",
    "Capture réelle sur mobile : budgets du jour, de la semaine et du mois.",
    "Captura real en móvil: presupuestos del día, la semana y el mes."
  ],
  [
    "Actual app card showing the projected wallet total at period end.",
    "Carte réelle de l’app : solde total estimé en fin de période.",
    "Tarjeta real de la app: saldo total estimado al final del período."
  ],
  [
    "Waitlist privacy | What’s Left",
    "Confidentialité de la liste d’attente | What’s Left",
    "Privacidad de la lista de espera | What’s Left"
  ],
  [
    "You’re on the list | What’s Left",
    "Tu es sur la liste | What’s Left",
    "Ya estás en la lista | What’s Left"
  ],
  [
    "Page language",
    "Langue de la page",
    "Idioma de la página"
  ]
];
  const supported = ['en', 'fr', 'es'];
  const key = 'whats-left-language';
  const params = new URLSearchParams(location.search);
  const detected = (navigator.languages?.length ? navigator.languages : [navigator.language])
    .map(locale => locale?.toLowerCase().split('-')[0]).find(locale => supported.includes(locale));
  const explicit = params.get('lang');
  let preferred;
  try { preferred = localStorage.getItem(key); } catch {}
  function remember(value) {
    try { localStorage.setItem(key, value); } catch {}
  }
  const picker = document.getElementById('wl-language');
  const localLinks = [...document.querySelectorAll('a[href]')].map(link => [link, link.getAttribute('href')])
    .filter(([,href]) => href.startsWith('.') && href.endsWith('/'));
  function render(language) {
    const column = supported.indexOf(language);
    document.documentElement.lang = language;
    for (const property of ['','alt','content','aria-label']) {
      const attribute = property ? 'data-copy-' + property : 'data-copy';
      document.querySelectorAll('[' + attribute + ']').forEach(node => {
        const value = copy[Number(node.getAttribute(attribute))][column];
        if (property) node.setAttribute(property, value);
        else node.textContent = value;
      });
    }
    if (picker) { picker.value = language; picker.hidden = false; }
    localLinks.forEach(([link, href]) => {
      const target = new URL(href, location.href);
      target.searchParams.set('lang', language);
      for (const tag of ['utm_source','utm_medium','utm_campaign','src']) {
        const value = params.get(tag);
        if (value) target.searchParams.set(tag, value);
      }
      link.href = target.href;
    });
  }
  const language = [explicit, preferred, detected, 'en'].find(value => supported.includes(value));
  if (explicit === language) remember(language);
  render(language);
  if (picker) picker.addEventListener('change', () => {
    const value = picker.value;
    if (!supported.includes(value)) return;
    remember(value);
    const url = new URL(location.href);
    url.searchParams.set('lang', value);
    history.replaceState(null, '', url);
    render(value);
  });
  // Keep the Netlify form name, action and stored values identical in every language.
  const source = params.get('utm_source') ?? params.get('src');
  const field = document.querySelector('input[name=source]');
  if (field && ['instagram','tiktok'].includes(source)) field.value = source;
})();
