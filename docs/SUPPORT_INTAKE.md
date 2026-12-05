# Support : listes d’inscription

L’interface web d’administration lit deux formulaires existants, sans les modifier :
`whats-left-waitlist` et `travelbudget-alpha`. Les demandes internes d’Aide restent séparées.

## Déploiement

1. Vérifier le lot Support, notamment la migration `20261204235000_support_tickets.sql` sur l’environnement prévu pour les tickets Supabase.
2. Fournir côté Netlify la variable **`TB_NETLIFY_FORMS_READ_TOKEN`** en secret, scope **Functions**, contexte **Production uniquement**. Utiliser un accès serveur limité au strict nécessaire pour lire les soumissions de ce projet ; si aucun accès suffisamment limité n’est disponible, ne pas activer le pont et conserver l’accès via le tableau de bord Netlify. N’ajouter ni préfixe `VITE_` ni valeur dans le dépôt.
3. Après déploiement, vérifier que seules les deux listes autorisées sont accessibles depuis un compte admin de démonstration. Vérifier un refus côté serveur avec un compte non-admin et une session absente ; les aperçus de PR ne doivent pas avoir accès aux vraies soumissions.
4. Les deux formulaires publics, les inscriptions existantes et la liste Play Console ne changent pas. Aucun e-mail, export ou ajout automatique de testeur n’est déclenché.

Le pont valide la session Supabase, relit le rôle courant sur le profil, exige l’admin puis lit une page du formulaire par son identifiant autorisé. Il ne transmet que l’adresse, la date et les champs de préférence/provenance ou de langue. Aucune mise en cache, adresse IP, trace navigateur ou journal technique n’est renvoyé.
