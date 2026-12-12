# Membre Plus / Quotidien

Le niveau Plus est géré dans **Membres** par un administrateur. Il n'est pas lié à une facturation. Les rôles existants, les audiences de notifications et les données sont conservés. Un admin ou un testeur garde l'accès à Quotidien ; un membre standard ne voit ni le groupe, ni Sport, Alimentation et Travail, ni les cartes correspondantes dans le Dashboard ou Personnaliser. Budget journalier/semaine/mois, wallets et autres fonctions financières restent accessibles.

Après changement de niveau, l'interface se met à jour lors de la prochaine ouverture en ligne. Hors ligne, sans vérification du niveau, Quotidien est masqué au démarrage. Le passage en standard ne modifie ni les historiques ni les préférences de disposition. Les accès aux données par l'application restent soumis aux règles de propriété existantes.

La livraison web active la gestion du niveau et filtre les écrans web, sans modifier l’accès aux données des anciennes versions Android. L’application de la règle au niveau des tables est préparée dans `supabase/review/member-plus/daily-entitlement-native-cutover.sql`. À valider en staging avec une version Android compatible et à activer seulement lors d’un déploiement coordonné. Les règles d’isolation des données par compte restent inchangées.
