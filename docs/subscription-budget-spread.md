# Répartir une échéance de budget
Le mode se choisit dans **Abonnements → Modifier**, pour les règles d’échéances automatiques incluses dans le budget. Le champ n’apparaît pas pour le suivi manuel ou une dépense hors budget. L’aperçu indique la date du paiement, les dates de répartition et la moyenne par jour.

- Le jour du paiement (par défaut), le mois civil, la semaine civile (lundi–dimanche), ou J−X à J+Y inclus (0 à 31 jours pour chaque côté).
- La date d’opération et son montant demeurent inchangés. Le budget se sert des dates de répartition existantes ; le wallet et la trésorerie se servent de l’opération. La règle n’ajoute ni débit ni transaction fictive.
- Quand la plage désirée comporte un jour non couvert par les périodes du budget, l’échéance garde le montant entier au jour du paiement. L’aperçu le signale. Cela évite de perdre le montant attribuable aux jours sans budget.
- Un changement s’applique aux échéances automatiques non validées. Les échéances réglées, confirmées ou modifiées individuellement sont conservées. La règle antérieure (v3) des applications déjà installées reste utilisable sans effacer le choix de répartition enregistré par le web.
