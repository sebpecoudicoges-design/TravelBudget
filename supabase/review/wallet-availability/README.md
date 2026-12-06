# Disponibilité des wallets d’épargne

Lot indépendant, non déployé. Le filtre et le rangement n’écrivent aucune
donnée financière. « Cartes » est indépendant d’« Autres ». L’ordre se conserve uniquement sur cet appareil, par compte et
voyage ; l’ancien ordre local est réutilisé si présent.

Le marqueur `blocked_balance` est dans la devise du wallet. Le solde réel, les
transactions et le Budget ne changent pas. Le montant déduit du disponible
est borné au solde positif. Après déblocage, modifier le montant qui reste bloqué dans « Modifier »
(ou saisir 0 si tout a été débloqué). Aucun verrou bancaire, date d’échéance ou mouvement
automatique n’est créé.

Avant publication, appliquer et valider la migration en préproduction, puis
vérifier l’accès propriétaire et le parcours ancien client. Le nouveau client
peut lire une base qui n’a pas encore la colonne, en affichant zéro bloqué ;
ne pas proposer cette fonction en production sans sa colonne. La recette SQL
est pour une base vide et jetable.

Le réseau `card_network` est facultatif et réservé aux cartes, sans inférence,
numéro ni données bancaires de carte. Le nouveau client sait lire un ancien
schéma sans réseau. Appliquer la migration après celle de l’épargne et avant
de publier l’interface ; `card-network-verify.sql` vérifie une base jetable.
