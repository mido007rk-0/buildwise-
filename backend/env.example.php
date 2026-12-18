<?php
/**
 * env.example.php — Le modèle des identifiants en ligne.
 *
 * HÉBERGEMENT CLASSIQUE : copie ce fichier sous le nom env.php et renseigne
 * les identifiants MySQL ci-dessous, sans jamais partager cette copie.
 *
 * WASMER EDGE : ne crée pas env.php pour les identifiants MySQL. Wasmer injecte
 * DB_HOST, DB_PORT, DB_NAME, DB_USERNAME et DB_PASSWORD au démarrage ; config.php
 * les lit automatiquement. Les constantes BUILDWISE_* définies ici restent
 * prioritaires si tu as volontairement besoin de remplacer une valeur.
 * Ne mets aucun mot de passe dans GitHub.
 *
 * Ce fichier n'est PAS chargé par le site : c'est backend/env.php qui l'est.
 * Apache refuse les deux (voir le .htaccess de la racine), donc un visiteur
 * qui tape backend/env.php dans son navigateur obtient « accès refusé ».
 *
 * En local, dans XAMPP, rien de tout cela n'est nécessaire : env.php absent,
 * config.php garde ses valeurs par défaut (root, mot de passe vide).
 *
 * POURQUOI des `define()` et pas des `putenv()` :
 *   beaucoup d'hébergeurs gratuits — InfinityFree compris — placent `putenv`
 *   dans leur liste `disable_functions`. Appeler cette fonction là-bas ferait
 *   planter le site entier. `define()` n'est jamais désactivée : elle pose une
 *   constante, et config.php lit les constantes en premier.
 */

// --- Renseigne ces 5 lignes avec les valeurs de ton hébergeur ---------------
define('BUILDWISE_DB_HOST',     '<HOTE_MYSQL>');          // « MySQL Host » du panneau
define('BUILDWISE_DB_PORT',     '3306');                      // presque toujours 3306
define('BUILDWISE_DB_NAME',     '<NOM_DE_LA_BASE>');    // nom complet de la base
define('BUILDWISE_DB_USER',     '<UTILISATEUR>');              // utilisateur de la base
define('BUILDWISE_DB_PASSWORD', '');                         // renseigne le mot de passe MySQL sur le serveur
// ----------------------------------------------------------------------------

// Deux réglages que tu peux laisser tels quels.
define('BUILDWISE_CURRENCY', 'DZD');
define('BUILDWISE_TIMEZONE', 'Africa/Algiers');

/**
 * --- CHIFFREMENT TLS DE LA LIAISON PHP → MySQL -----------------------------
 *
 * Trois valeurs, et une seule règle : ce fichier ne promet jamais un
 * chiffrement que le serveur refuse. L'état réellement observé s'affiche dans
 * backend/check.php (groupe « Chiffrement »), ligne par ligne.
 *
 *   BUILDWISE_DB_TLS       'off' | 'auto' (défaut) | 'required'
 *   BUILDWISE_DB_SSL_CA    chemin d'un fichier .pem d'autorité de certification
 *   BUILDWISE_DB_SSL_VERIFY 'true' (défaut) | 'false'
 *
 * Chez toi, sous XAMPP : laisse tout tel quel, voire supprime ces lignes.
 * Le MariaDB livré avec XAMPP démarre sans certificat (`have_ssl = DISABLED`) :
 * demander TLS là n'apporte rien, et la liaison locale reste en clair sur
 * 127.0.0.1, ce que `check.php` affiche sans détour.
 *
 * Sur InfinityFree : trois choses, dont deux viennent de l'hébergeur et aucune
 * n'a pu être mesurée depuis ce poste (il n'a pas les droits MySQL en ligne) :
 *   1. un administrateur confirme qu'on ne peut PAS interroger la base d'un
 *      compte gratuit depuis l'extérieur du compte : PHP et MySQL sont donc
 *      tous les deux chez l'hébergeur et la liaison ne traverse pas Internet ;
 *   2. le même administrateur indique que les connexions chiffrées ne sont pas
 *      refusées en tant que telles ;
 *   3. en revanche l'hébergeur ne publie pas l'autorité de certification de son
 *      serveur MySQL. Sans ce certificat, PHP ne peut PAS vérifier l'identité
 *      du serveur — et sans fichier de certificat du tout, le pilote mysqlnd ne
 *      négocie même pas le TLS.
 * Deux attitudes honnêtes :
 *
 *   1. ne rien mettre ici  → liaison en clair vers `sqlNNN.epizy.com`, et
 *      `check.php` l'écrit ;
 *   2. si l'hébergeur te fournit un `ca-certificates.pem` :
 *        define('BUILDWISE_DB_TLS', 'required');
 *        define('BUILDWISE_DB_SSL_CA', '/chemin/vers/ca-certificates.pem');
 *      alors la connexion est chiffrée ET refusée si le certificat ne convient
 *      pas. Sans certificat fourni par l'hébergeur, ne mets pas 'required' :
 *      le site refuserait purement et simplement de démarrer.
 *
 * define('BUILDWISE_DB_TLS', 'auto');
 * define('BUILDWISE_DB_SSL_CA', '');
 * define('BUILDWISE_DB_SSL_VERIFY', 'true');
 */

/**
 * --- CHIFFREMENT AU REPOS DES CONFIGURATIONS (AES-256-GCM) -----------------
 *
 * La clé qui protège `configurations.name`, `budget` et `total_price`.
 *
 *   define('BUILDWISE_CRYPTO_KEY', 'coller-ici-les-44-caracteres-base64');
 *
 * La forme attendue est celle que renvoie `new-key.php` : 44 caractères base64
 * dont le dernier est « = » (32 octets), ou 64 caractères hexadécimaux. Toute
 * autre longueur est refusée par `crypto_key()`, qui ne chiffre jamais avec une
 * clé plus courte que prévu.
 *
 * Où la trouver : ouvre backend/new-key.php DEPUIS TON ORDINATEUR (la page est
 * refusée depuis une autre adresse). Elle fabrique 32 octets au hasard avec
 * `random_bytes()`, et affiche la ligne `define(...)` déjà en forme base64 :
 * copier, coller ici, enregistrer.
 *
 * Ce que la clé est, et ce qu'elle n'est pas :
 *   - elle ne chiffre RIEN sans les colonnes `name_enc`, `budget_enc`,
 *     `total_price_enc` : importe d'abord database/update-2026-11-25.sql ;
 *   - sans elle, le site fonctionne et écrit en clair (comportement d'avant) ;
 *   - PERDRE LA CLÉ = PLUS AUCUN MOYEN DE LIRE les configurations chiffrées.
 *     Il n'existe pas de « mot de passe de récupération » : c'est le principe
 *     même du chiffrement.
 *
 * SAUVEGARDE, avant la première écriture chiffrée :
 *   1. copie la ligne complète dans un endroit qui n'est PAS le dépôt : gestion
 *      de mots de passe, fichier chiffré, papier fort. Jamais dans un .sql,
 *      jamais dans le code, jamais dans une capture d'écran envoyée à quelqu'un ;
 *   2. garde aussi la sauvegarde SQL datée de la base (voir plus bas) : la clé
 *      ouvre les enveloppes, la sauvegarde rend les lignes.
 *
 * ROTATION (quand on croit la clé divulguée, ou une fois par an) :
 *   La rotation n'est PAS un simple remplacement : il faut réécrire les lignes,
 *   car elles sont scellées avec l'ancienne clé. Les quatre étapes, dans cet
 *   ordre, avec `C:\xampp\php\php.exe backend\crypto-migrate.php` :
 *     1. sauvegarde SQL de la base (phpMyAdmin > Exporter, « SQL ») ;
 *     2. `--revert` AVEC L'ANCIENNE CLÉ : les valeurs reviennent en clair dans
 *        `name`, `budget`, `total_price`. Sans l'ancienne clé, cette étape est
 *        impossible — c'est pour ça que la sauvegarde de l'étape 1 compte ;
 *     3. remplace la valeur de BUILDWISE_CRYPTO_KEY par une clé toute neuve
 *        (backend/new-key.php), et vérifie dans backend/check.php que la ligne
 *        « Clé de chiffrement chargée » est verte ;
 *     4. `--apply` avec la nouvelle clé, contrôle que tout se relit, puis
 *        `--apply --purge-plain` pour effacer les colonnes en clair.
 *   Entre 2 et 4, les valeurs séjournent en clair dans la base : fais-le quand
 *   personne d'autre n'y a accès, et garde l'ancienne clé de côté jusqu'à la
 *   fin du 4 (elle seule peut défaire un échec en route).
 *
 * Cette clé n'a RIEN à voir avec les mots de passe : ceux du site (admin,
 * comptes) restent hachés par `password_hash()` et vérifiés par
 * `password_verify()`. Un hachage ne se déchiffre pas — et ne doit pas.
 */

/**
 * Facultatif : le mot de passe de l'administration.
 *
 * Par défaut, le site lit l'empreinte dans backend/admin-credentials.php.
 * Si tu préfères ne jamais écrire l'empreinte dans ce fichier-là sur
 * l'hébergeur, décommente la ligne ci-dessous et colle-y l'empreinte fabriquée
 * par backend/new-password.php (ouvre cette page après être connecté dans
 * admin.html, puis clique sur « Fabriquer l'empreinte »).
 *
 * define('BUILDWISE_ADMIN_HASH', '$2y$10$coller ici l empreinte');
 */
