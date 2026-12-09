const text = {
  fr: {
    progression:'Question {n} sur 5', group:'Ton compte et tes réglages', back:'Retour', forward:'Continuer', skip:'Passer', save:'Enregistrer et continuer',
    fields:['E-mail de connexion','Devise de base du compte','Numéro WhatsApp','Date de naissance','Montant minimum'],
    titles:['Ton e-mail de connexion','Quelle est ta devise de base ?', 'Quel est ton numéro WhatsApp ?', 'Quelle est ta date de naissance ?', 'Quel solde veux-tu garder en sécurité ?'],
    hints:[
      'C’est l’adresse que tu utilises pour te connecter. Elle est déjà renseignée ; tu n’as rien à retaper.',
      'C’est la devise dans laquelle tu veux lire tes totaux. Tes comptes et tes périodes gardent leur propre devise.',
      'Si tu envoies un justificatif à What’s Left via WhatsApp, ton numéro permet d’associer le message à ton compte. Tu peux passer cette question.',
      'Elle sert à calculer ton âge pour les estimations d’énergie dans les fonctions Santé. Elle n’est pas nécessaire pour suivre ton budget.',
      'Pense à un coussin de sécurité. Le graphique de trésorerie te signale quand ton solde prévu passe sous ce montant. Le seuil est enregistré sur cet appareil.'
    ],
    currencyPlaceholder:'Cherche une devise, ex. EUR', empty:'Aucune devise trouvée.', select:'Choisis une devise dans la liste.',
    phonePlaceholder:'+33 6 12 34 56 78', invalidPhone:'Indique un numéro au format international, avec + et l’indicatif du pays.',
    invalidDate:'Indique une date de naissance valide, pas dans le futur.',
    fxNote:'Le taux est indisponible : le montant reste affiché dans sa devise actuelle.',
  },
  en: {
    progression:'Question {n} of 5', group:'Your account and settings', back:'Back', forward:'Continue', skip:'Skip', save:'Save and continue',
    fields:['Sign-in email','Account base currency','WhatsApp number','Date of birth','Minimum balance'],
    titles:['Your sign-in email','What’s your base currency?', 'What’s your WhatsApp number?', 'What’s your date of birth?', 'What balance do you want to keep as a buffer?'],
    hints:[
      'This is the email address you use to sign in. It’s already filled in, so there’s nothing to type.',
      'This is the currency you’ll see for your totals. Your accounts and budget periods keep their own currencies.',
      'If you send a receipt to What’s Left on WhatsApp, your number lets the app match it to your account. You can skip this question.',
      'It’s used to calculate your age for energy estimates in the Health features. It isn’t needed to track your budget.',
      'Think of this as a safety buffer. The cash flow chart flags when your projected balance drops below it. The threshold is saved on this device.'
    ],
    currencyPlaceholder:'Search for a currency, e.g. EUR', empty:'No matching currency.', select:'Choose a currency from the list.',
    phonePlaceholder:'+44 7700 900123', invalidPhone:'Enter an international phone number starting with + and a country code.',
    invalidDate:'Enter a valid date of birth that is not in the future.',
    fxNote:'The exchange rate is unavailable, so the amount stays in the currency shown.',
  },
  es: {
    progression:'Pregunta {n} de 5', group:'Tu cuenta y tus ajustes', back:'Atrás', forward:'Continuar', skip:'Omitir', save:'Guardar y continuar',
    fields:['Correo electrónico de acceso','Moneda base de la cuenta','Número de WhatsApp','Fecha de nacimiento','Saldo mínimo'],
    titles:['Tu correo electrónico de acceso','¿Cuál es tu moneda base?', '¿Cuál es tu número de WhatsApp?', '¿Cuál es tu fecha de nacimiento?', '¿Qué saldo quieres mantener como reserva?'],
    hints:[
      'Es el correo con el que inicias sesión. Ya está rellenado, así que no hace falta volver a escribirlo.',
      'Es la moneda en la que verás tus totales. Tus cuentas y periodos conservan su propia moneda.',
      'Si envías un recibo a What’s Left por WhatsApp, tu número permite asociarlo a tu cuenta. Puedes omitir esta pregunta.',
      'Sirve para calcular tu edad en las estimaciones de energía de las funciones de Salud. No hace falta para controlar tu presupuesto.',
      'Piensa en un colchón de seguridad. El gráfico de tesorería indica si el saldo previsto baja de ese importe. El umbral se guarda en este dispositivo.'
    ],
    currencyPlaceholder:'Busca una moneda, p. ej. EUR', empty:'No se encontró ninguna moneda.', select:'Elige una moneda de la lista.',
    phonePlaceholder:'+34 612 34 56 78', invalidPhone:'Introduce un número internacional que empiece por + y el prefijo del país.',
    invalidDate:'Introduce una fecha de nacimiento válida que no esté en el futuro.',
    fxNote:'El tipo de cambio no está disponible. El importe sigue en la moneda indicada.',
  },
};
export const accountQuestions = language => text[language] || text.fr;
export const normalizePhone = value => String(value || '').trim().replace(/[\s().-]/g,'');
export function validBirthDate(value) {
  if(!value)return true;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const iso=new Date(value+'T00:00:00Z');
  const now=new Date();
  const cutoff=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
  return Number.isFinite(+iso) && iso.toISOString().slice(0,10)===value && value<=cutoff;
}
