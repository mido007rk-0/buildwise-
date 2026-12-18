# Préparation de BuildWise pour Wasmer Edge

Ce dépôt contient un manifeste PHP (wasmer.toml), un modèle d'application
Wasmer (app.yaml) et un routeur HTTP (wasmer-router.php).

## Ce qui est configuré

- Le paquet `php/php` est épinglé sur la version `8.3.400`, recommandée dans l'annonce officielle Wasmer sur le support PHP/MySQL. La présence de `pdo_mysql` doit être validée séparément par un test du runtime.
- Le serveur PHP intégré sert la racine du dépôt, sans déplacer les pages ni les dossiers.
- La connexion MySQL utilise les variables fournies par Wasmer :
  DB_HOST, DB_PORT, DB_NAME, DB_USERNAME et DB_PASSWORD.
- Une base MySQL gérée est déclarée dans app.yaml.
- HTTPS est forcé par Wasmer Edge.
- wasmer-router.php ajoute les en-têtes de sécurité et refuse les fichiers/dossiers privés
  auparavant protégés par Apache dans .htaccess.

## Avant tout déploiement

1. Remplacer YOUR_WASMER_USERNAME dans app.yaml par le namespace exact du compte Wasmer.
2. Vérifier dans l'environnement Wasmer que PHP fournit bien les extensions pdo_mysql et
   mbstring. La documentation PHP de Wasmer décrit le serveur intégré, mais ne garantit
   pas explicitement ces deux extensions pour chaque paquet/runtime. Ne pas déployer en
   production tant que ce contrôle n'est pas vert.
3. Vérifier la connexion réelle à la base gérée et l'état TLS retourné par MySQL.
4. Configurer les secrets applicatifs dans le gestionnaire de secrets Wasmer, jamais dans Git :
   clé AES-256-GCM et empreinte du mot de passe administrateur.
5. Sauvegarder séparément la base source avant toute migration de données.

## Données et configurations enregistrées : précaution obligatoire

La base MySQL gérée par Wasmer est une nouvelle base. Sa déclaration ne copie aucune donnée
depuis l'ancien hébergement. Les configurations enregistrées doivent être transférées avec
leurs relations et rester publiquement lisibles via les routes GET existantes.

Ne pas importer directement database/buildwise-en-ligne.sql dans une base qui contient déjà
des données : ce fichier contient des instructions de reconstruction/suppression de tables.
Ne lancer aucun fichier SQL de mise à jour avant d'avoir comparé précisément le schéma source
et le schéma cible, créé une sauvegarde restaurable et préparé une migration non destructive.

Aucune migration SQL n'est lancée par ces fichiers de configuration.

## Vérification locale

Avec la CLI Wasmer installée, depuis la racine du dépôt :

    wasmer run .

Puis ouvrir l'adresse locale indiquée par la CLI. Vérifier la page d'accueil, les fichiers CSS/JS,
les routes PHP et les refus d'accès aux chemins privés. Le test de compatibilité MySQL doit ensuite
être réalisé avec une base de test, jamais avec la base contenant les configurations de production.

## État de préparation

La configuration est un point de départ vérifiable, pas une preuve de déploiement réussi.
La compatibilité effective de pdo_mysql, mbstring, PDO/MySQL TLS et le transfert sûr des
configurations doivent encore être validés avant publication.
