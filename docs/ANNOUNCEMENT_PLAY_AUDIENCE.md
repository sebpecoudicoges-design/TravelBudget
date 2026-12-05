# Push d’annonces pour Android Google Play

Le formulaire d’administration sépare le test sur son compte, les membres, les testeurs, les administrateurs et tous les comptes. Le comptage et l’autorisation sont recalculés côté serveur avant publication. Le push est facultatif et distinct de l’annonce visible dans l’app.

Seuls les appareils Android dont la vérification native retrouve le package Play et le Play Store comme installateur, et dont le jeton est actif, sont comptés. L’envoi vérifie encore la préférence et restreint la requête FCM à `fr.pecloud.travelbudget`. Le package de l’APK direct n’est pas autorisé pour ces annonces. Le signal d’installation est celui de la plateforme sur l’appareil, pas une attestation Play Integrity côté serveur. Les anciennes inscriptions sans signal Play ne sont pas comptées.

## Activation

- Appliquer la migration et mettre à jour la fonction `send-mobile-notification` avant de publier l’interface/publier la version Play. Vérifier avec le déploiement exact de la fonction que seul le flux annonce utilise la restriction de package ; ne pas modifier les notifications personnelles.
- Ne pas passer le mode campagne de `self` à `all` pour le test. Aucun envoi réel n’est déclenché par le déploiement. Si un rollout précédent est encore en cours, les appareils hors critères restent exclus.
- Faire le test sur un téléphone autorisé ayant installé depuis Google Play après mise à jour et ouverture de l’app. Vérifier le consentement, la notification système et le clic vers Annonces, puis un retrait de consentement. Vérifier séparément qu’un APK direct n’est pas éligible.
- Après réception confirmée du push de test uniquement, décider séparément d’ouvrir l’envoi aux audiences. Les chiffres d’audience portent sur les comptes avec au moins un appareil éligible ; ils ne garantissent pas l’affichage sur tous les téléphones.
