# Décision du payeur et contestation

Deuxième lot en revue. Il ne fait pas partie des migrations ni du code de
production. Il n’ouvre pas d’API ; le code d’autorisation doit rester serveur.

Exemple fictif : Alice saisit 60 AUD payés par Bob, chacun a une part de
30 AUD. Avec un taux de 0,90 et un Budget NZD déjà configuré, la part d’Alice
apparaît à 27 NZD. Le solde Partage et les parts enregistrées comptent
pendant l’attente, avec mention du statut. Aucune sortie d’argent n’est
générée dans le Wallet de Bob tant qu’il n’a pas enregistré un paiement.
Les suggestions de règlements automatiques doivent exclure le provisoire.

- Acceptation : état confirmé, pas de mise en double des parts existantes.
- Refus : retrait atomique des imputations exactes et de la dépense
  (cascade des parts), avec trace de la décision. Une vraie écriture
  de caisse, un poste réaffecté ou un reçu devenu obsolète bloque le lot
  plutôt que d’effacer des données hors périmètre.
- Aucune réponse demandée à un payeur qui a saisi sa dépense ou à un invité
  sans compte. Aucun reclassement automatique des opérations existantes.
- Une contestation ne modifie ni l’original ni les totaux : un futur accord
  produira un ajustement rattaché à la dépense.

## Tests

`node --test payer-lifecycle.test.mjs` pour les règles de produit.
`PG_BIN=/chemin/vers/bin PG_MODULE=/chemin/vers/pg node verify-native.mjs`
pour PostgreSQL 17 isolé et deux sessions concurrentes. Les seules données
sont fictives. La recette suit les effets déjà enregistrés : elle ne prouve
pas la conversion FX de la création, qui appartient au lot F2/F7.

## Raccordement obligatoire avant activation

1. Brancher l’enregistrement et la décision sur l’écriture atomique F2/F7,
   avec identifiant stable et entrée notifications destinée au seul payeur.
   Les demandes historiques d’ajout au budget des autres membres ne doivent
   pas se transformer en droits de refus du paiement.
2. Rendre le statut lisible par les participants autorisés et afficher les
   parts provisoires sur Web et APK. Garder distincts le montant du voyage,
   l'imputation dans un Budget et le mouvement réel d’un Wallet personnel.
3. Empêcher les anciennes routes de modifier, supprimer ou solder une
   dépense v2 en attente ; les anciens clients doivent conserver l'accès à
   leur historique sans pouvoir contourner la décision. Un changement de
   montant, de parts ou de payeur exige une nouvelle demande.
4. Faire la recette complète sur la chaîne Supabase/PostgREST, les vues
   de Comptabilité/Analyse, les interruptions réseau, puis un ancien APK
   et les nouvelles interfaces. Pas de migration ni de déploiement avant ces preuves.

## Raccordement pilote (suite)

Le pont additif appelle le SQL F2/F7 existant **sans le modifier**. Il réutilise
son reçu, son autorisation de création hors ligne et son calcul de conversion.
Pour la nouvelle version seulement, la demande de paiement va au payeur lié ;
les demandes Budget de l’ancien parcours restent inchangées pour les dépenses
anciennes et les brouillons V1. La file V2 a son propre type et n’utilise pas
de repli vers V1 après une perte de réponse. Refuser puis rejouer la création
rend la trace du refus, sans recréer la dépense. Le statut alimente le badge
dans l’historique et la nouvelle carte Notifications. Le solde affiché inclut
les parts en attente, mais les suggestions de règlement du client les ignorent.

`PGLITE_MODULE=/chemin/vers/pglite/dist/index.js node verify-bridge.mjs` teste
le pont avec le vrai SQL candidat F2/F7 et des doubles pour les trois RPC
hébergés de création, de comptabilisation et d’invitation. Le test fait
cohabiter deux versions et vérifie leur séparation. La garde des mutations
rejette l’édition d’une dépense ou d’une imputation V2 en attente, mais laisse
modifier la dépense V1. Les deux portes d’activation restent désactivées.

Encore à faire avant activation : scénario interface navigateur avec deux
comptes et Supabase isolé, vérification sous anciennes APK, règles de clôture/
remboursement avec attentes et clôtures concurrentes, et couverture des cas
hors pilote. Le pilote V2 n’impute pour l’instant que la part Budget liée par
F2/F7 au déclarant ; les autres quotes-parts comptent au solde du voyage, sans
imputer automatiquement un Budget privé sans périmètre de Wallet convenu.
Les contestations restent au niveau du contrat métier. Ne jamais installer
les gardes V2 sur une base de production avant cette validation.

La recette navigateur dédiée est `tests/e2e/trip-payer-two-accounts.spec.js`,
avec `PGLITE_MODULE` comme pour le pont. Elle utilise deux sessions Chromium
séparées (déclarant desktop ; payeur largeur mobile), F2/F7 et le pont
dans une vraie base PostgreSQL embarquée, et les fixtures usuelles pour
l’authentification et certaines primitives Supabase. Elle simule une réponse
réseau perdue après le refus, puis vérifie le rejeu et une seconde dépense
confirmée. Elle ne contacte pas le Supabase public et ne teste pas l’APK,
les push Android ni un compte réel.

## Wallet choisi par le payeur

- En attente : seule la part provisoire déjà liée par la création est comptée dans le budget personnel de l’auteur. Le net partagé inclut le provisoire, mais il n’est ni réglable ni clôturable tant qu’une décision est ouverte.
- Validation : le payeur choisit un Wallet actif à lui, dans la devise du paiement. Une seule sortie de trésorerie est enregistrée pour le total, et une ligne interne distincte est affectée à son budget pour sa seule part. La part de l’auteur reste inchangée. La décision, les transactions, les liens et l’état de la notification sont atomiques.
- Refus : aucun mouvement côté payeur ; retrait de la dépense et des parts provisoires reconnues uniquement.
- La sélection du Wallet est conservée avec l’identifiant de réponse ; même requête = même résultat, pas de seconde écriture. Les dossiers historiques ne sont pas reclassés.
- Restent avant activation réelle : recette sur une installation Supabase isolée avec les vrais RPC (le RPC de transaction est exécuté tel quel ; les autres RPC historiques sont simulés) et contrôle de non-régression de l’APK .407 sur le même schéma. Tout reste désactivé par défaut.

### Compatibilité avec la version Play 10.5.407

Lecture des ressources du bundle Play signé : le client .407 comprend les
anciennes invitations Budget, mais pas le nouveau type de décision payeur.
Les commandes génériques de sa boîte ne peuvent plus faire disparaître une
demande V2 en attente : vérifié en base isolée avec les trois vrais RPC
historiques, sans bloquer le nettoyage des invitations V1. Ne pas activer pour
un voyage si le payeur ne dispose que de .407. Pour un pilote, les deux comptes
doivent utiliser le web compatible (ou une version Android ultérieure vérifiée).
Aucun test d'exécution sur appareil Android n'a été réalisé à ce stade.
