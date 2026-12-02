# F13 : phase 1, route d’envoi suivie, purge en pause

Les trois parcours Documents, Transactions et Trip appellent la fonction write-personal-document. Une confirmation manquante ne crée pas de rattachement. Aucune reprise via l’ancienne route n’est prévue dans le nouveau client.

En production, le 2 décembre 2026 (UTC), l’exécuteur process-account-deletions a été remplacé par une réponse 503 non destructive. Il n’accède pas aux demandes existantes. La migration 20261202231105 et la nouvelle fonction d’envoi ont été installées avant les clients. Les règles Storage lues en production autorisent l’ouverture et le retrait par le propriétaire du dossier sans dépendre de owner_id. Ce comportement est passé avec de vrais services Supabase locaux et des fichiers fictifs. Le test unitaire du client est tests/core/personalDocumentUploadClient.test.js.

Ne pas confondre la publication Web avec la distribution des versions Android. Cette phase laisse les anciens clients envoyer des fichiers. Tant que la fin des envois historiques ne peut pas être attestée avec une source faisant autorité et que les écritures de service (dont WhatsApp) ne sont pas couvertes, la suppression automatique reste en pause. Un inventaire vide ou un délai arbitraire ne suffit pas. Ne pas revenir à l’ancien exécuteur pour annuler cette phase.
