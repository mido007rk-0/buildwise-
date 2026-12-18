<?php
/**
 * config.php — La connexion à MySQL.
 *
 * SEULS LES FICHIERS DE backend/ ONT BESOIN DE CE DOCUMENT :
 *   c'est ici qu'ils vont chercher la connexion. Le JavaScript du navigateur,
 *   lui, ne lit jamais ce fichier. Le mot de passe reste donc sur ton
 *   ordinateur, dans le dossier backend/.
 *
 * POUR CHANGER TES IDENTIFIANTS :
 *   chez toi (XAMPP), modifie les valeurs entre guillemets ci-dessous. Elles
 *   correspondent aux réglages par défaut de XAMPP (utilisateur root, mot de
 *   passe vide).
 *
 *   sur un hébergeur, ne touche pas ce fichier : copie backend/env.example.php
 *   en backend/env.php et remplis-le. Les identifiants restent ainsi hors du
 *   code public, ce que le projet exige.
 *
 * AVANCÉ (facultatif) : chaque valeur peut aussi venir de backend/env.php (une
 * constante dont le nom commence par BUILDWISE_), sans modifier ce fichier.
 */

/**
 * PHP ne doit jamais afficher un avertissement AU MILIEU de la réponse JSON :
 * le JavaScript ne pourrait plus la lire et afficherait « le serveur a répondu
 * sans JSON ». Les erreurs partent donc dans le journal de PHP, pas dans la
 * réponse. Les erreurs de syntaxe de ce fichier restent visibles, elles :
 * PHP les affiche avant même d'exécuter cette ligne.
 */
ini_set('display_errors', '0');
ini_set('log_errors', '1');

/**
 * Lis une valeur de configuration, sinon utilise le défaut.
 *
 * Trois sources, dans cet ordre :
 *   1. une constante posée par backend/env.php  — la voie qui marche partout ;
 *   2. une vraie variable d'environnement       — si l'hébergeur sait en fournir ;
 *   3. le défaut écrit dans ce fichier          — XAMPP, chez toi.
 *
 * Pourquoi la constante d'abord : les hébergeurs gratuits mettent souvent
 * `putenv` dans leur liste `disable_functions` (c'est le cas d'InfinityFree).
 * Un fichier env.php basé sur `define()` ne dépend d'aucune fonction autorisée
 * ou interdite : il fait simplement du PHP.
 */
function env(string $name, string $default = ''): string
{
    if (defined($name)) {
        $value = (string) constant($name);
        return $value === '' ? $default : $value;
    }

    $value = getenv($name);
    return ($value === false || $value === '') ? $default : $value;
}

/**
 * SUR UN HÉBERGEUR — les identifiants ne vivent pas dans ce fichier.
 *
 * backend/env.php (fabriqué depuis backend/env.example.php) pose les constantes
 * avec les valeurs réelles : nom de la base en ligne, utilisateur, mot de passe
 * MySQL. Ce fichier-là ne quitte jamais ton ordinateur, n'est jamais dans la
 * ZIP, et Apache refuse de le servir (voir le .htaccess de la racine).
 *
 * Chez toi, dans XAMPP, il n'existe pas : les 5 valeurs par défaut ci-dessous
 * s'appliquent, et ton installation continue de fonctionner telle quelle.
 */
if (is_readable(__DIR__ . '/env.php')) {
    require_once __DIR__ . '/env.php';
}

/**
 * Fuseau horaire du projet. XAMPP arrive réglé sur « Europe/Berlin », qui a la
 * même heure que l'Algérie en hiver mais une heure d'avance en été. Comme le
 * site compare des dates de vérification de prix (« ce prix a-t-il été vu
 * aujourd'hui ? »), on fixe le fuseau algérien pour que « aujourd'hui » veuille
 * dire la même chose sur ton écran et dans PHP.
 *
 * Après le chargement de env.php : si tu changes de fuseau, tu le fais dans
 * env.php sans toucher à ce fichier.
 */
date_default_timezone_set(env('BUILDWISE_TIMEZONE', 'Africa/Algiers'));

// --- Ajuste ces 5 lignes selon ton installation -----------------------------
// Wasmer Edge fournit DB_HOST, DB_PORT, DB_NAME, DB_USERNAME et DB_PASSWORD.
// Les constantes BUILDWISE_* de backend/env.php restent prioritaires.
define('DB_HOST',     env('BUILDWISE_DB_HOST', (string) (getenv('DB_HOST') ?: '127.0.0.1')));
define('DB_PORT',     env('BUILDWISE_DB_PORT', (string) (getenv('DB_PORT') ?: '3306')));
define('DB_NAME',     env('BUILDWISE_DB_NAME', (string) (getenv('DB_NAME') ?: 'buildwise')));
define('DB_USER',     env('BUILDWISE_DB_USER', (string) (getenv('DB_USERNAME') ?: 'root')));
define('DB_PASSWORD', env('BUILDWISE_DB_PASSWORD', (string) (getenv('DB_PASSWORD') ?: '')));
// ---------------------------------------------------------------------------

// La devise affichée par le site. Change-la ici si tu travailles en EUR ou en TND.
define('DB_CURRENCY', env('BUILDWISE_CURRENCY', 'DZD'));

// --- Chiffrement TLS de la liaison PHP → MySQL ------------------------------
/**
 * Trois modes, et un seul d'entre eux prétend quoi que ce soit :
 *
 *   'off'      on ne demande pas TLS du tout ;
 *   'auto'     (défaut) on demande TLS seulement si un `BUILDWISE_DB_SSL_CA` est
 *              fourni ; sinon la connexion part en clair, et `db_tls()` le dit ;
 *   'required' la connexion est refusée si le chiffrement n'est pas réel.
 *
 * Ce que le mode ne fait PAS : il n'invente jamais un certificat. Sans fichier
 * d'autorité (CA), il n'y a ni chiffrement négocié ni vérification possible, et
 * c'est écrit noir sur blanc dans le rapport `db_tls()`.
 */
define('DB_TLS', strtolower(env('BUILDWISE_DB_TLS', 'auto')));

/** Chemin du fichier `.pem` de l'autorité de certification du serveur MySQL. */
define('DB_SSL_CA', env('BUILDWISE_DB_SSL_CA', ''));

/** Certificat et clé du client : uniquement si l'hébergeur exige du TLS bilatéral. */
define('DB_SSL_CERT', env('BUILDWISE_DB_SSL_CERT', ''));
define('DB_SSL_KEY',  env('BUILDWISE_DB_SSL_KEY', ''));

/**
 * Vérifier l'identité du serveur (nom du certificat + signature par le CA).
 * `true` est le réglage sûr. `false` ne se justifie que lorsque le serveur
 * présente un certificat auto-signé : le trafic reste chiffré, mais l'identité
 * du serveur n'est plus authentifiée — à n'employer qu'en connaissance de cause.
 */
define('DB_SSL_VERIFY', env('BUILDWISE_DB_SSL_VERIFY', 'true'));
// -----------------------------------------------------------------------------

/**
 * Retourne la connexion MySQL, créée une seule fois par requête PHP.
 *
 * Pourquoi ces réglages :
 *  - ERRMODE_EXCEPTION    : une erreur SQL remonte en exception, donc en message
 *                           clair pour le débutant, au lieu d'un écran blanc.
 *  - CHARSET utf8mb4      : les accents français et les spécifications JSON
 *                           s'enregistrent correctement.
 *  - EMULATE_PREPARES off : le vrai prepare/execute de MySQL est utilisé, ce qui
 *                           protège des injections SQL (consigne du projet).
 *  - LOCAL_INFILE off     : un fichier SQL malveillant ne peut pas faire lire un
 *                           fichier du serveur à travers le protocole MySQL.
 *  - MULTI_STATEMENTS off : une injection ne peut pas empiler une seconde
 *                           requête derrière la première.
 */
function db(): PDO
{
    static $pdo = null;

    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $dsn = 'mysql:host=' . DB_HOST . ';port=' . DB_PORT . ';dbname=' . DB_NAME . ';charset=utf8mb4';

    $options = [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
        PDO::ATTR_PERSISTENT         => false,
    ];

    // Ces deux constantes n'existent pas partout (elles dépendent de la
    // bibliothèque MySQL compilée avec PHP) : on les pose seulement si possible.
    if (defined('PDO::MYSQL_ATTR_LOCAL_INFILE')) {
        $options[PDO::MYSQL_ATTR_LOCAL_INFILE] = false;
    }
    if (defined('PDO::MYSQL_ATTR_MULTI_STATEMENTS')) {
        $options[PDO::MYSQL_ATTR_MULTI_STATEMENTS] = false;
    }

    tls_options($options);

    try {
        $pdo = new PDO($dsn, DB_USER, DB_PASSWORD, $options);
    } catch (PDOException $error) {
        // Le message technique (qui peut nommer l'hôte ou l'utilisateur) part
        // dans le journal PHP, jamais dans la réponse au navigateur.
        error_log('BuildWise connexion MySQL refusée: ' . $error->getMessage());

        if (DB_TLS === 'required') {
            throw new PDOException(
                'La connexion chiffrée (TLS) vers MySQL a été refusée par le serveur '
                . 'ou le certificat n\'a pas pu être vérifié.'
            );
        }

        throw $error;
    }

    // Mode « required » : on contrôle la promesse au lieu de la supposer.
    // `Ssl_cipher` vide = ligne en clair, donc ici on coupe court.
    if (DB_TLS === 'required' && db_tls()['encrypted'] === false) {
        $pdo = null;
        throw new PDOException(
            'BUILDWISE_DB_TLS = required, mais le serveur n\'a pas chiffré la connexion '
            . '(Ssl_cipher vide). Renseigne BUILDWISE_DB_SSL_CA, ou repasse en auto.'
        );
    }

    return $pdo;
}

/**
 * Ajoute les options TLS au tableau d'options PDO, quand le mode le permet.
 */
function tls_options(array &$options): void
{
    if (DB_TLS === 'off') {
        return;
    }

    $applied = false;

    // mysqlnd (le pilote de PHP sur la plupart des hébergeurs) ne négocie du
    // TLS que si au moins un fichier lui est indiqué : sans CA, rien n'est
    // chiffré. C'est pour ça que 'auto' sans CA reste une connexion en clair,
    // loyalement signalée par db_tls().
    $files = [
        'PDO::MYSQL_ATTR_SSL_CA'    => DB_SSL_CA,
        'PDO::MYSQL_ATTR_SSL_CERT'  => DB_SSL_CERT,
        'PDO::MYSQL_ATTR_SSL_KEY'   => DB_SSL_KEY,
    ];

    foreach ($files as $constant => $path) {
        if ($path === '' || !defined($constant)) {
            continue;
        }
        if (!is_readable($path)) {
            error_log('BuildWise TLS: fichier indiqué illisible pour ' . $constant . ' (' . $path . ')');
            continue;
        }
        $options[(int) constant($constant)] = $path;
        $applied = true;
    }

    // La vérification du certificat ne veut rien dire sans autorité de
    // certification : on ne la pose donc que si un CA est fourni.
    if ($applied && DB_SSL_CA !== '' && defined('PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT')) {
        $options[(int) constant('PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT')] =
            filter_var(DB_SSL_VERIFY, FILTER_VALIDATE_BOOLEAN);
    }
}

/**
 * Un nom de table ou de colonne, prêt à être collé dans une requête.
 *
 * Une requête préparée protège les VALEURS, jamais les NOMS : un identifiant
 * ne se remplace pas par un `?`. Là où le SQL doit être construit (liste de
 * tables, liste de colonnes), `db_ident()` est le seul passage autorisé : il
 * vérifie que le nom a la forme d'un nom de nos fichiers SQL, sinon il REFUSE.
 *
 * Ce n'est pas un nettoyage qui rendrait le texte « inoffensif » : c'est un
 * refus net. Une valeur venue du navigateur, d'un fichier ou d'une base
 * étrangère ne peut donc jamais atteindre le SQL, même par erreur.
 *
 * @throws InvalidArgumentException si le nom n'est pas un simple identifiant.
 */
function db_ident(string $name): string
{
    // `\z` et non `$` : en PCRE, `$` accepte un saut de ligne final caché,
    // exactement le genre de caractère qu'un nom forgé peut traîner.
    if (preg_match('/^[a-z][a-z0-9_]{0,63}\z/', $name) !== 1) {
        throw new InvalidArgumentException(sprintf(
            'Nom de table ou de colonne non reconnu (%d caractères) : seuls les noms ' .
            'de nos fichiers SQL sont acceptés.',
            strlen($name)
        ));
    }

    return '`' . $name . '`';
}

/**
 * Un nom de variable serveur MySQL, pour une requête « SHOW ... LIKE ».
 *
 * SHOW ne sait PAS prendre de placeholder : mesuré sur MariaDB,
 * `SHOW SESSION STATUS LIKE ?` répond « error in your SQL syntax ... near '?' ».
 * Le nom est donc contrôlé AVANT d'entrer dans le texte de la requête, avec les
 * mêmes bornes et le même refus net que db_ident().
 *
 * @throws InvalidArgumentException si ce n'est pas un nom de variable.
 */
function db_status_var(string $name): string
{
    if (preg_match('/^[A-Za-z][A-Za-z0-9_]{0,63}\z/', $name) !== 1) {
        throw new InvalidArgumentException(sprintf(
            'Nom de variable MySQL non reconnu (%d caractères).',
            strlen($name)
        ));
    }

    return $name;
}

/**
 * L'état RÉEL de la liaison, constaté sur le serveur après connexion.
 * Utilisé par backend/check.php : ce que tu lis ici vient de MySQL, pas d'un
 * commentaire dans le code.
 *
 * @return array{mode:string,encrypted:bool,cipher:string,version:string,
 *               verify:string,ca:string,have_ssl:string,ok:bool,message:string}
 */
function db_tls(): array
{
    $state = [
        'mode'     => DB_TLS,
        'encrypted' => false,
        'cipher'   => '',
        'version'  => '',
        'verify'   => DB_SSL_VERIFY,
        'ca'       => DB_SSL_CA === '' ? 'non fourni' : DB_SSL_CA,
        'have_ssl' => 'inconnu',
        'ok'       => true,
        'message'  => '',
    ];

    try {
        $static = db();
    } catch (Throwable) {
        $state['ok'] = false;
        $state['message'] = 'Connexion indisponible : état du chiffrement inconnu.';
        return $state;
    }

    // « SHOW SESSION STATUS LIKE ? » est refusé par MariaDB (mesuré : erreur
    // 1064 près du « ? »). Le nom entre donc dans le texte de la requête, mais
    // seulement après db_status_var(), qui ne laisse passer que la forme d'un
    // nom de variable. Une valeur venue d'ailleurs est refusée avant le SQL.
    foreach (['Ssl_cipher', 'Ssl_version'] as $variable) {
        try {
            $row = $static->query('SHOW SESSION STATUS LIKE \'' . db_status_var($variable) . '\'')
                ->fetch(PDO::FETCH_ASSOC);
            $value = (string) ($row['Value'] ?? '');
            if ($variable === 'Ssl_cipher') {
                $state['cipher'] = $value;
            } else {
                $state['version'] = $value;
            }
        } catch (Throwable) {
            // Une variable absente (pilule MariaDB minimale) ne doit pas
            // faire tomber toute la page de diagnostic.
        }
    }

    $state['encrypted'] = $state['cipher'] !== '';

    try {
        $row = $static->query("SHOW VARIABLES LIKE 'have_ssl'")->fetch(PDO::FETCH_ASSOC);
        $state['have_ssl'] = strtoupper((string) ($row['Value'] ?? 'inconnu'));
    } catch (Throwable) {
    }

    // « ok » veut dire : la réalité correspond à ce que le réglage annonçait.
    if ($state['encrypted']) {
        $state['message'] = 'Chiffré en ' . ($state['version'] !== '' ? $state['version'] : 'TLS')
            . ' (algorithme ' . $state['cipher'] . ')'
            . (DB_SSL_CA === '' ? ', identité du serveur non authentifiée' :
                (filter_var(DB_SSL_VERIFY, FILTER_VALIDATE_BOOLEAN)
                    ? ', certificat du serveur vérifié'
                    : ', certificat du serveur NON vérifié'));
    } elseif (DB_TLS === 'required') {
        $state['ok'] = false;
        $state['message'] = 'TLS exigé, mais la connexion est en clair.';
    } else {
        $state['message'] = 'Non chiffré (ligne en clair entre PHP et MySQL sur ' . DB_HOST . ':' . DB_PORT . ').'
            . ($state['have_ssl'] === 'DISABLED' ? ' Le serveur MySQL local n\'a aucun certificat TLS.' : '');
    }

    return $state;
}
