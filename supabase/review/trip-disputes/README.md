# Contestation indépendante dans Partage

Candidat hors migrations. Le participant avec une part positive ouvre une
contestation depuis **Détail** après confirmation du paiement, ou sur un
ancien partage déjà compté. Il saisit un motif. Le payeur et le demandeur
sont les seuls à le lire. Le payeur peut répondre « Accepter la correction »
ou « Refuser la correction ». Le demandeur peut retirer la contestation
avant réponse. Deux réponses différentes ne peuvent pas remplacer une
réponse déjà enregistrée. Le mode lecture est possible pour l’historique.

L’accord affiche « Correction acceptée, à faire ». La modification se fait
à la main dans les écrans habituels. Le payeur peut ensuite marquer
« Correction déclarée effectuée » ou refuser finalement la correction.
Les changements d’état sont historisés séparément. La dépense,
les dettes, le Budget et les Wallets ne changent pas. Un futur ajustement
financier devra être un mouvement distinct, rattaché à l’original, avec
sa propre recette. Aucun push ni traitement automatique n’est ajouté.

La porte client et celle de nouvelles contestations côté données sont
désactivées. Aucun participant sans compte ou sans quote-part n’est invité
à contester. L'ancien paiement demeure intact ; seules les écritures dans
les tables de contestation sont touchées.

Pour tester localement, exécuter `PGLITE_MODULE=/chemin/vers/pglite/dist/index.js node verify.mjs`.
La recette utilise des noms et montants fictifs et vérifie vie privée, blocage
avant paiement, absence de doublon et non-régression de la comptabilité. Avant
activation, vérifier le parcours deux comptes dans la vraie chaîne Auth/API et
les cas de rectification partielle, de clôture et de suppression de compte.
