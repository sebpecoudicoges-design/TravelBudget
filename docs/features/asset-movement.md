<!-- atlas-meta
{
  "id": "assets.movement",
  "dependencies": ["budget.transaction", "wallet.balance", "budget.daily", "analysis.budget-actual", "trip.budget-link", "sync.offline"],
  "impacts": { "wallet": "required", "dailyBudget": "required", "analysis": "required", "trip": "possible", "offline": "required", "android": "required" },
  "files": ["src/core/assetRules.js", "src/features/assets/assetView.js", "public/legacy/js/41_assets_core.js", "public/legacy/js/42_assets_ui.js", "supabase/migrations/20260628002020_asset_budget_and_work_career_v2.sql", "supabase/migrations/20260712004235_asset_transaction_links_budget_policy.sql"],
  "tests": ["tests/core/assetRules.test.js", "tests/features/assets/assetView.test.js", "tests/data/assetTransactionLinksMigration.test.js", "tests/ui/assetsDomainContract.test.js", "tests/ui/assetsModalContract.test.js"],
  "validation": { "commit": "001c0abd6d568d0607d4a21960aed5c8465ba837", "date": "2026-07-14", "verifiedBy": "Codex repository inspection" }
}
-->
# assets.movement — Achat, transfert, vente et amortissement d'un actif

## Utilisateur

Patrimoine > créer un actif, enregistrer un mouvement, gérer les propriétaires et lier une transaction Budget ou Trip.

## Source de vérité

- Calculs purs de valeur, amortissement et parts : `src/core/assetRules.js`.
- Rendus de formulaires et cartes : `src/features/assets/assetView.js`.
- Orchestration et persistance actuelles : scripts Patrimoine legacy et Supabase.
- Politique d'inclusion budgétaire des liens : schéma/migrations PostgreSQL.

## Données

- `assets`, `asset_owners`, `asset_ownership_events`, `asset_transaction_links`.
- Lien optionnel vers une transaction wallet ou une dépense Trip.
- Politique d'inclusion et amortissement mensuel proratisé par part de propriété.

## Conséquences à vérifier

- Transaction ou dépense Trip liée au bon actif et au bon voyage.
- Débit wallet et budget conformes à la politique d'inclusion.
- Amortissement et Analyse non doublés avec le prix d'achat.
- Transfert et vente conservent l'historique de propriété.
- Modales et actions disponibles sur Android et après reconnexion.

## Risques connus

- Achat compté immédiatement puis de nouveau via amortissement.
- Lien ancien non rechargé par ID.
- Mauvais Trip actif lors de la création d'un mouvement lié.

## Patrimoine financier hors trésorerie

Une enveloppe par placement appartient au **compte**, pas à un voyage. Le relevé de départ suffit pour commencer. Les relevés sont des valeurs absolues de fin de journée ; les mouvements du même jour sont réputés compris dans le relevé. Au-delà du dernier relevé, les mouvements connus ajustent la valeur affichée. Le résidu entre deux relevés n'est pas automatiquement classé comme un rendement.

Les apports employeur et autres sources externes, rendements confirmés, frais, impôts et assurances n'écrivent pas dans les wallets. Un versement ou retrait vers un Wallet référence une opération existante, réglée et hors budget, dans la même devise ; pas de nouvelle transaction ni de conversion de référence et aucune double association. Le taux affiché à titre indicatif ne change jamais l'historique en devise d'origine.

Pour préparer une livraison : valider en base isolée Auth/PostgREST et les droits, appliquer la migration avant le client et vérifier l'export et les parcours de remise à zéro. La suppression complète Auth déclenche la cascade ; « Vider compte » et les exports ne sont pas raccordés dans ce lot. Le bilan Compta ajoute ces placements au patrimoine hors trésorerie, une fois par bilan, au niveau du compte. Les transferts Wallet confirmés et rapprochés sans conflit sont exclus du résultat ; les cours manquants ne sont pas assimilés à zéro. Les créances continuent d'être suivies par leurs sources existantes. Les biens physiques continuent à utiliser leur valeur d'usage amortie ; les estimations de marché des biens ne sont pas incluses dans ce lot.

## Sortie d'un actif ou d'une quote-part

L'historique garde les mouvements même lorsque la part personnelle passe à zéro. Il distingue l'écart par rapport au prix d'achat personnel du résultat de cession après amortissement à la date de l'événement. La valeur résiduelle prévue n'est pas automatiquement l'amortissement déjà réalisé. Le Budget conserve les échéances du calendrier existant jusqu'à la date de cession incluse lorsque l'identité, la quote-part détenue sans interruption et la date sont établies ; les échéances après cette date cessent. Ne pas reconstituer un historique lors de cessions ambiguës en inventant les parts.

L'évolution d'un placement se consulte par date d'opération ou de relevé, en devise du compte. Le détail distingue cotisations employeur, apports personnels, frais, rendement confirmé, écart de relevé inexpliqué et effet de change. Les points s'appuient sur les taux datés ; une date dont le taux manque garde le montant d'origine et n'est pas représentée comme un point à zéro. Les graphiques ne reclassent aucun mouvement.
