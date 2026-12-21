# Architecture de BuildWise

## Vue d'ensemble

BuildWise suit une architecture en trois couches : interface web, API PHP et base MySQL.
Le navigateur ne se connecte jamais directement à MySQL. Toutes les lectures et écritures passent par les points d'entrée PHP prévus à cet effet.

## 1. Interface (navigateur)

- `index.html` : document d'entrée de l'application.
- `assets/js/app.js` : démarrage, état de l'interface, navigation et actions utilisateur.
- `assets/js/api.js` : échanges HTTP avec le backend.
- `assets/js/catalog.js` : préparation des données du catalogue.
- `assets/js/views.js` : rendu des écrans HTML.
- `assets/css/` : présentation visuelle.

Les vues affichent les données reçues de l'API. Elles ne contiennent ni identifiants MySQL ni clé de chiffrement.

## 2. Backend PHP

- `backend/config.php` : configuration et création de la connexion PDO.
- `backend/helpers.php` : fonctions communes aux réponses JSON, validation et contrôles d'écriture.
- `backend/auth.php` et `backend/login.php` : session administrateur, jeton CSRF et limitation des tentatives.
- `backend/crypto.php` : chiffrement et déchiffrement AES-256-GCM.
- `backend/components.php`, `prices.php`, `compatibility.php`, `configurations.php`, `benchmarks.php` : accès métier aux données.

Les valeurs reçues du navigateur doivent être validées côté serveur. Les valeurs SQL sont transmises avec des requêtes préparées PDO ; les noms de tables et de colonnes dynamiques passent par une validation dédiée.

## 3. Données MySQL

MySQL conserve le catalogue, les prix, la compatibilité, les benchmarks et les configurations.
Les colonnes personnelles prévues sont chiffrées côté PHP avant leur insertion. La clé AES reste dans la configuration privée de l'hébergement, jamais dans le JavaScript ni dans le dépôt.

Les configurations enregistrées restent lisibles publiquement par les routes GET prévues. Les opérations d'administration restent protégées.

## 4. Sécurité et frontière HTTP

- `wasmer-router.php` applique les en-têtes HTTP et refuse les chemins internes avant de servir les ressources.
- `.htaccess` applique les règles équivalentes sur Apache.
- Les fichiers de secrets, les exports SQL, les sauvegardes et les journaux ne sont pas des ressources publiques.
- Le navigateur utilise HTTPS ; les cookies d'administration sont HttpOnly et SameSite, avec l'attribut Secure lorsque la requête est reconnue comme HTTPS.

## 5. Déploiement

Le dépôt GitHub contient le code versionné. Wasmer exécute PHP et fournit les variables de connexion MySQL. Les secrets et les données de production sont configurés séparément du code.

## Règles de maintenance

1. Ne jamais placer de mot de passe, clé AES ou identifiant privé dans les fichiers JavaScript ou dans Git.
2. Ne jamais réinitialiser ou réimporter la base pour une correction de code.
3. Toute nouvelle route d'écriture doit appliquer les contrôles d'administration ou l'exception métier explicitement documentée.
4. Toute nouvelle route PHP doit être ajoutée explicitement à la liste des routes publiques du routeur Wasmer si elle doit être appelée depuis le navigateur.
5. Préserver les noms de champs et les contrats JSON utilisés par le frontend lors d'une refactorisation.
6. Vérifier les tests GitHub Actions et le fonctionnement du site après chaque changement de routage ou de backend.
