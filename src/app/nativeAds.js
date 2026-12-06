import { registerPlugin } from '@capacitor/core';
import { AdMob, BannerAdPluginEvents, InterstitialAdPluginEvents } from '@capacitor-community/admob';
import { App } from '@capacitor/app';
import { createAdsSession } from './adsSession.js';

export async function installNativeAds(win, gate) {
  const output = win.document.getElementById('tb-ad-status');
  const labels = {
    consent: 'Vérification du consentement Google…',
    'consent-ready': 'Consentement vérifié.',
    'consent-blocked': 'Google ne permet pas encore de demander des annonces.',
    initializing: 'Initialisation des annonces…',
    'opening-loading': 'Chargement de l’annonce d’ouverture…',
    'banner-loading': 'Chargement de la bannière…',
    'banner-loaded': 'Bannière chargée.',
  };
  const status = value => { if (output) { output.hidden = false; output.textContent = `Publicité : ${labels[value] || value}`; } };
  status('consent');
  const placement = registerPlugin('TravelBudgetAds');
  const { testing } = await placement.configuration();
  const ids = testing ? {
    open: 'ca-app-pub-3940256099942544/9257395921', banner: 'ca-app-pub-3940256099942544/9214589741',
  } : {
    open: 'ca-app-pub-4442850970011184/3365349065', banner: 'ca-app-pub-4442850970011184/2941681387',
  };
  // This release is for APK/closed Alpha testing. Do not use a banner or
  // app-open ad unit for this placement, and do not serve live test traffic.
  ids.analysis = 'ca-app-pub-3940256099942544/1033173712';
  let foreground = (await App.getState()).isActive;
  const button = win.document.getElementById('tb-ad-privacy');
  const report = error => {
    status(`indisponible — ${String(error?.message || error || 'Erreur inconnue').slice(0, 300)}`);
    console.warn('[TB Ads]', error);
  };
  const session = createAdsSession({ sdk: AdMob, ids, gate,
    online: () => win.navigator.onLine !== false, active: () => foreground,
    setInset: height => placement.inset({ height }), report, status,
    privacyStatus: required => { if (button) button.hidden = !required; },
  });
  await AdMob.addListener(BannerAdPluginEvents.SizeChanged, size => { void session.sizeChanged(size.height); });
  await AdMob.addListener(BannerAdPluginEvents.Loaded, () => status('banner-loaded'));
  await AdMob.addListener(BannerAdPluginEvents.FailedToLoad, error => { void session.failedBanner(error); });
  await AdMob.addListener(InterstitialAdPluginEvents.Dismissed, () => session.interstitialClosed());
  await AdMob.addListener(InterstitialAdPluginEvents.FailedToShow, () => session.interstitialClosed());
  win.tbShowAnalysisInterstitial = () => { void session.showAnalysis(); };
  await App.addListener('appStateChange', state => { foreground = state.isActive; void session.stateChanged(); });
  win.addEventListener('offline', () => { void session.stateChanged(); });
  win.addEventListener('online', () => { void session.stateChanged(); });
  button?.addEventListener('click', async () => {
    button.disabled = true;
    try { await session.privacy(); } catch (error) { report(error); } finally { button.disabled = false; }
  });
  await session.start();
}
