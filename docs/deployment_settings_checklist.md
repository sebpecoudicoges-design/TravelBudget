# Deployment Settings Checklist

## Supabase Auth

In Supabase Dashboard > Authentication > URL Configuration, keep these URLs aligned with the active Netlify site.

- Site URL: `https://stunning-dieffenbachia-2b2ed0.netlify.app`
- Redirect URLs:
  - `https://stunning-dieffenbachia-2b2ed0.netlify.app`
  - `https://stunning-dieffenbachia-2b2ed0.netlify.app/`
  - `http://localhost:5173`
  - `http://127.0.0.1:5173`

If a custom domain is added later, add both the bare domain and trailing-slash variant.

## Supabase Edge Functions

Public webhook functions:

- `whatsapp-inbox`: `verify_jwt=false`, because Twilio cannot send a Supabase JWT.

Admin functions should run with `verify_jwt=true` and still validate the caller role with `profiles.role = 'admin'` inside the function before using the service role key.

## Supabase RPC Grants

Sensitive `SECURITY DEFINER` RPCs should not be executable by `anon`.

Apply:

- `db_dumps/patch_security_rpc_anon_revoke.sql`

Expected result:

- `anon`: no execute
- `authenticated`: execute
- `service_role`: execute

## Netlify

This project uses `npm` for deployment:

- Install: `npm ci`
- Build: `npm run build`
- Publish directory: `dist`

Keep only one package manager lockfile long term to avoid editor and CI ambiguity.

## Public Links

Before a Play Store submission or a public project-page update, run:

- `npm run links:check`

Expected result:

- `public/projet.html` links resolve locally or over HTTPS.
- `public/privacy.html` anchors and support links remain valid.
- The current APK link responds before it is referenced from the public page.

## Android App Bundle

Use the debug APK for fast device tests, then the AAB workflow for Play Store readiness.

- Local unsigned/sanity bundle: `npm run android:bundle-check`
- Signed Play Store bundle: `npm run android:bundle-release`

The signed command requires these local environment variables. Keep the keystore and passwords out of Git.

- `TB_ANDROID_KEYSTORE_PATH`
- `TB_ANDROID_KEYSTORE_PASSWORD`
- `TB_ANDROID_KEY_ALIAS`
- `TB_ANDROID_KEY_PASSWORD`

Expected result:

- `public/downloads/travelbudget-<version>-<stamp>-release.aab` exists.
- The script prints file size and SHA-256.
- Signed builds run `jarsigner -verify -certs`.
- `versionName` and `versionCode` still derive from `package.json`.


## Parcours Aide / support (web)

- Confirmer que Netlify détecte le formulaire `travelbudget-support` (séparé de l’Alpha), avec le honeypot `bot-field`.
- Vérifier sur le site cible que la réponse au POST du formulaire contient le marqueur de reçu dédié. Utiliser uniquement un commentaire synthétique et, pour tester la réponse, une adresse de test autorisée. Confirmer l’arrivée parmi les demandes vérifiées (ou regarder le dossier Spam), sans publier de données de compte.
- Si une notification est souhaitée, associer **uniquement** le formulaire de support à l’adresse de support approuvée dans Netlify, en vérifiant le destinataire, le périmètre de l’équipe et l’absence de modification des notifications Alpha.
- Le paquet Android charge des pages locales et conserve le brouillon e-mail. Un futur envoi direct natif devra utiliser une destination HTTPS fixe et validée sans joindre de session, cookies ou logs bruts. Tester l’acceptation et le reçu avec des données synthétiques sur Android avant de signaler cette prise en charge.
## Annonces et alerte Android

- Appliquer et valider la migration des annonces, puis déployer dans cet ordre `send-mobile-notification` et `dispatch-mobile-notifications`. La file Android est désactivée à l’installation (`announcement_private.push_gate.mode = off`). Laisser le cron existant inchangé : traitement maximal de 12 comptes par passage horaire, sans promesse d’heure ou d’affichage sur un téléphone.
- Avant activation, contrôler en base isolée les trois audiences, les comptes sans accord ou appareil, la portée des droits et la lecture du seul compte connecté. Le mode `self` limite le système Android au compte de l’administrateur émetteur pour le pilote ; toute activation `self` ou `all` est une décision séparée. L’alerte est neutre et ouvre Annonces depuis le tableau de bord ; aucun lien externe ni contenu d’annonce ne quitte l’écran authentifié.
- Tester sur un appareil Android autorisé la préférence Notifications, le jeton actif, l’autorisation Android et le clic en avant-plan/arrière-plan. Les comptes web reçoivent uniquement le message dans l’application. Un reçu de file n’est pas une livraison : consulter les résultats agrégés du dispatcher. Les demandes ambiguës ou interrompues ne sont jamais relancées automatiquement pour éviter les doublons.


### Pilote Partage : alertes privées
- Déployer les migrations d’invitation, de notifications et de nom d’affichage, puis les deux fonctions Edge (envoi, puis dispatch) avant la publication web. Le passage planifié existant sert la file Partage (max. cinq événements par passage, éligibles 24 h).
- Vérifier d’abord les alertes dans la cloche sur les deux sessions de test. Vérifier ensuite la réception sur une installation Google Play autorisée, puis le comportement du clic en arrière-plan et à froid. Les opérations Partage V2 demeurent réservées au pilote web ; la notification Android ne les active pas à elle seule.
- Aucun libellé de dépense, motif de contestation ou montant envoyé à Firebase. Aucun rejeu des anciennes opérations. Pas de bandeau d’audit pour les transactions privées d’un autre compte.
