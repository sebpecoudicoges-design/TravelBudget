# Partage : verrouiller l’adhésion aux voyages

Candidat hors des migrations déployées. Base d’examen : What’s Left 10.5.407.
Ne pas appliquer en production sans prévoir une session isolée Supabase/PostgREST
et une revue des invitations existantes. Aucun accès historique n’est supprimé.

- L’ancienne création de voyage peut encore enregistrer son vrai propriétaire ;
  rejouer cet enregistrement ne peut pas changer la ligne.
- Les invitations ordinaires conservent le lien à usage unique. Les invitations
  nominatives exigent l’adresse vérifiée et mémorisent le destinataire à l’émission.
  La boîte d’invitations se sert de la même adresse.
- Un invité sans compte reste un participant de calcul sans droit de connexion.
  Les anciens clients et les deux RPC conservent leur contrat de réponse.
- Avant publication : vérifier les droits via API, le parcours web et au moins un
  APK Play déjà installé. L’ancien client pouvait présenter une invitation avec
  adresse comme lien générique en cas d’erreur de création ; la correction web
  ne peut pas changer le code d’un binaire déjà distribué. Examiner la stratégie
  de renouvellement des anciens liens génériques avec le propriétaire du projet.
- Les contrôles agrégés de production n’ont retrouvé ni propriétaire secondaire
  ni adhésion non-propriétaire sans fiche liée. Ces deux indicateurs ne prouvent
  pas l’origine de toutes les adhésions ; ils ne justifient aucune suppression.
- La désactivation de la migration ne doit jamais rétablir les anciennes règles
  ouvertes. En cas d’incompatibilité prévoir un blocage ciblé des nouvelles
  adhésions le temps du correctif, en gardant lecture et historique.

## Recette locale

Sur une base PostgreSQL 17 **vide et jetable**, exécuter
`psql --set=ON_ERROR_STOP=1 -f verify.sql`. Le script crée des rôles et des
voyages fictifs : ne pas le lancer sur une base existante. La recette couvre
la création et la modification par le propriétaire, son upsert rejoué,
une invitation nominative et un lien de lecture, l’accès avant consentement
et les autorisations des fonctions. Ce n’est pas une recette Android ou
un test contre la production.

## Suite : paiement puis contestation

Le refus actuel change l’état de la notification, sans annuler les écritures.
Ne pas réutiliser cette notification comme source d’état comptable : placer la
décision sur la dépense et la consommation de la demande dans la même transaction
que les effets liés. Uniquement pour les nouvelles dépenses sous ce contrat ;
aucune requalification automatique des anciennes opérations.

- Une dépense déclarée pour un autre payeur inscrit contribue provisoirement aux
  Budgets et au solde du voyage. L’interface indique « En attente du payeur » et
  distingue le solde du voyage d’un débit dans le portefeuille personnel du payeur.
- L’accord consolide une seule fois sans ajouter à nouveau les parts. Le refus
  neutralise toutes les imputations et la dette de cette dépense, sans effacer
  les mouvements réels sans lien ; conserver un historique « Refusée » à valider.
  Distinguer un règlement réel déjà effectué d’un montant provisoire pour ne
  jamais réécrire la trésorerie : recommandation de régler uniquement les montants
  confirmés, à valider avant activation.
- La dépense saisie par son propre payeur est confirmée immédiatement. Les autres
  participants pourront ouvrir un litige séparé ; aucun mouvement financier
  tant que la correction n’a pas été décidée. Un ajustement garde le lien vers
  l’original. Le parcours d’un payeur invité sans compte ainsi que le sort des
  anciennes demandes restent à cadrer explicitement.
- Rejouer F2/F7 en PostgreSQL avec 60 AUD à deux (part 30 AUD, soit 27 NZD au taux
  0,9), puis coupure réseau, double clic et modification pendant l’attente.
  Attendre part provisoire de 27 NZD, zéro écriture supplémentaire à l’accord,
  zéro effet résiduel au refus ; tester aussi payeur = déclarant.
