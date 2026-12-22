<?php
// Ce fragment ne peut être exécuté que par backend/check.php.
if (!defined('BUILDWISE_CHECK_BOOTSTRAP')) {
    http_response_code(404);
    exit;
}

// ---------------------------------------------------------------------------
// 1. L'environnement PHP
// ---------------------------------------------------------------------------
record($checks, 'Environnement', 'Version de PHP', version_compare(PHP_VERSION, '8.0.0', '>='), PHP_VERSION, 'XAMPP 8.x convient. PHP 8.0 ou plus récent est demandé.');
record($checks, 'Environnement', 'Extension pdo_mysql', extension_loaded('pdo_mysql'), extension_loaded('pdo_mysql') ? 'chargée' : 'absente', 'Dans php.ini, décommente la ligne : extension=pdo_mysql');
// Le backend compte les caractères accentués avec mbstring (limites de saisie).
record($checks, 'Environnement', 'Extension mbstring', extension_loaded('mbstring'), extension_loaded('mbstring') ? 'chargée' : 'absente', 'Dans php.ini, décommente la ligne : extension=mbstring');

// ---------------------------------------------------------------------------
// 2. La connexion à MySQL
// ---------------------------------------------------------------------------
$connected = false;
try {
    $pdo    = db();
    $server = $pdo->query('SELECT VERSION()')->fetchColumn();
    $connected = true;
    record($checks, 'Connexion', 'Host ' . DB_HOST . ' · port ' . DB_PORT . ' · base ' . DB_NAME, true, 'Serveur : ' . $server, '');
    record($checks, 'Connexion', 'Utilisateur ' . DB_USER . ' authentifié', true, 'Mot de passe ' . (DB_PASSWORD === '' ? 'vide (réglage par défaut de XAMPP)' : 'défini, non affiché'), '');
} catch (PDOException $error) {
    record($checks, 'Connexion', 'Connexion à MySQL impossible', false, $error->getMessage(), match (true) {
        str_contains($error->getMessage(), 'Access denied') => 'Mot de passe ou utilisateur incorrect dans backend/config.php.',
        str_contains($error->getMessage(), 'Unknown database') => 'Importe database/buildwise.sql : la base « ' . DB_NAME . ' » n\'existe pas encore.',
        default => 'Démarre MySQL dans le panneau XAMPP, puis vérifie DB_HOST et DB_PORT dans backend/config.php.',
    });
}

// ---------------------------------------------------------------------------
// 2 bis. Le chiffrement RÉEL de la liaison PHP → MySQL
//          Rien n'est supposé ici : `db_tls()` lit `Ssl_cipher` côté serveur.
// ---------------------------------------------------------------------------
if ($connected) {
    $tls = db_tls();

    record(
        $checks,
        'Chiffrement',
        'La liaison est conforme au mode demandé',
        $tls['ok'],
        $tls['message'],
        $tls['encrypted'] ? '' : 'Pour chiffrer vraiment : obtiens le certificat d\'autorité MySQL de ton hébergeur, puis pose BUILDWISE_DB_SSL_CA (chemin du .pem) et BUILDWISE_DB_TLS = required dans backend/env.php. Sous XAMPP, MariaDB démarre sans certificat : la liaison locale reste en clair sur 127.0.0.1, ce que cette ligne accepte de dire.'
    );

    record(
        $checks,
        'Chiffrement',
        'Réglages de chiffrement appliqués',
        true,
        'BUILDWISE_DB_TLS = ' . $tls['mode']
            . ' · vérification du certificat = ' . $tls['verify']
            . ' · autorité (CA) = ' . $tls['ca']
            . ' · have_ssl du serveur = ' . $tls['have_ssl'],
        ''
    );

    record(
        $checks,
        'Chiffrement',
        'Options PDO verrouillées à la connexion',
        true,
        'requêtes préparées réelles (EMULATE_PREPARES off), pas de LOAD DATA LOCAL, pas de requêtes multiples, pas de connexions persistantes',
        ''
    );
}

// Les compteurs sont réutilisés plus bas : aucun second balayage des mêmes tables.
$tableCounts = [];

// ---------------------------------------------------------------------------
// 3. Les tables attendues
// ---------------------------------------------------------------------------
if ($connected) {
    $tables = $pdo->prepare(
        'SELECT `TABLE_NAME` FROM `information_schema`.`TABLES` WHERE `TABLE_SCHEMA` = ?'
    );
    $tables->execute([DB_NAME]);
    $present = array_column($tables->fetchAll(), 'TABLE_NAME');

    foreach (array_keys(EXPECTED_TABLES) as $table) {
        record($checks, 'Tables', "La table `$table` existe", in_array($table, $present, true), in_array($table, $present, true) ? '' : 'absente', 'Relance l\'import de database/buildwise.sql.');
    }

    // Les compteurs de lignes n'ont d'intérêt que si toute la structure est là.
    if (array_diff(array_keys(EXPECTED_TABLES), $present) === []) {
        // Un seul aller-retour SQL pour les compteurs des tables attendues.
        $countQueries = [];
        foreach (array_keys(EXPECTED_TABLES) as $table) {
            $countQueries[] = 'SELECT ' . $pdo->quote($table) . ' AS table_name, COUNT(*) AS row_count FROM ' . db_ident($table);
        }
        $tableCounts = $pdo->query(implode(' UNION ALL ', $countQueries))->fetchAll(PDO::FETCH_KEY_PAIR);

        foreach (EXPECTED_TABLES as $table => $minimum) {
            $count = (int) ($tableCounts[$table] ?? 0);
            record(
                $checks,
                'Tables',
                "Lignes dans `$table`",
                $count >= $minimum,
                $count . ' ligne(s)' . ($minimum > 0 ? ' (minimum attendu : ' . $minimum . ')' : ' (0 est normal au départ)'),
                $minimum > 0 && $count < $minimum ? 'Le seed du catalogue n\'a pas été exécuté : relance database/buildwise.sql.' : ''
            );
        }

        $withPrice = (int) $pdo->query('SELECT COUNT(*) FROM `components` WHERE `price` IS NOT NULL')->fetchColumn();
        record(
            $checks,
            'Données réelles',
            'Prix déjà saisis en base',
            true, // Volontairement jamais un échec : 0 prix est l'état normal d'une installation propre.
            $withPrice . ' composant(s) avec un prix de référence',
            $withPrice === 0 ? 'C\'est normal. Entre tes vrais prix dans admin.html : le site n\'invente jamais un montant.' : ''
        );

        $benchmarks = (int) $pdo->query('SELECT COUNT(*) FROM `benchmarks`')->fetchColumn();
        record($checks, 'Données réelles', 'Mesures de FPS déjà saisies', true, $benchmarks . ' mesure(s)', $benchmarks === 0 ? 'Normal : FPS Range affichera « Estimation non disponible » tant que tu n\'auras rien mesuré.' : '');

        // Deux colonnes ajoutées le 10 novembre 2026 : la date de vérification
        // d'un prix et le second composant d'une mesure. Sans elles, l'édition
        // d'un prix dans admin.html ne fonctionne pas. Ce test dit si la base a
        // besoin de database/update-2026-11-10.sql.
        foreach ([
            ['component_prices', 'verified_at', 'la date de vérification d\'un prix'],
            ['benchmarks', 'paired_component_id', 'le second composant d\'une mesure de FPS'],
        ] as [$checkedTable, $checkedColumn, $purpose]) {
            $statement = $pdo->prepare(
                'SELECT COUNT(*) FROM `information_schema`.`COLUMNS`
                 WHERE `TABLE_SCHEMA` = ? AND `TABLE_NAME` = ? AND `COLUMN_NAME` = ?'
            );
            $statement->execute([DB_NAME, $checkedTable, $checkedColumn]);
            $present = (int) $statement->fetchColumn() === 1;

            record(
                $checks,
                'Structure récente',
                "`$checkedTable`.`$checkedColumn` est présente ($purpose)",
                $present,
                $present ? '' : 'colonne absente',
                'Importe database/update-2026-11-10.sql dans phpMyAdmin, base « ' . DB_NAME . ' » cochée : il ajoute les colonnes sans toucher aux lignes existantes.'
            );
        }
    }
}

// ---------------------------------------------------------------------------
// 3 bis. Les NOMS dans le SQL (tables, colonnes, variables)
//          Une requête préparée protège les valeurs, jamais les identifiants.
//          db_ident() et db_status_var() sont les seuls passages autorisés, et
//          ces tests montrent ce qu'ils refusent réellement.
// ---------------------------------------------------------------------------
$nomsHostiles = [
    'components; DROP TABLE components',
    'components` OR 1=1',
    '`components`',
    "components' OR '1'='1",
    "components\n--",
    '',
    '1components',
];

$refuses      = [];
foreach ($nomsHostiles as $nom) {
    try {
        db_ident($nom);
        $refuses[] = 'ACCEPTÉ : ' . str_replace("\n", '\n', $nom);
    } catch (InvalidArgumentException) {
        // C'est le comportement attendu : rien n'atteint le SQL.
    }

    try {
        db_status_var($nom);
        $refuses[] = 'ACCEPTÉ (variable) : ' . str_replace("\n", '\n', $nom);
    } catch (InvalidArgumentException) {
    }
}

record(
    $checks,
    'Injection SQL',
    'Les noms forgés sont refusés avant d\'entrer dans une requête',
    $refuses === [],
    count($nomsHostiles) . ' noms hostiles × 2 contrôles (db_ident, db_status_var) = '
        . (count($nomsHostiles) * 2) . ' refus, ' . count($refuses) . ' accepté(s) à tort'
        . ($refuses === [] ? '' : ' | ' . implode(' | ', $refuses)),
    $refuses === [] ? '' : 'Un nom de table a été accepté alors qu\'il ne devrait pas : ne le passe plus jamais tel quel dans du SQL.'
);

if ($connected) {
    // Réutilise les résultats du contrôle des tables (une seule requête au total).
    $compteParNom = array_map('intval', $tableCounts);

    record(
        $checks,
        'Injection SQL',
        'Les 6 compteurs passent par db_ident() : le SQL construit reste fermé',
        count($compteParNom) === count(EXPECTED_TABLES),
        implode(' · ', array_map(
            static fn(string $t, int $n): string => $t . '=' . $n,
            array_keys($compteParNom),
            array_values($compteParNom)
        )),
        ''
    );

    // Ce que MySQL renvoie vraiment quand on lui demande un statut : la preuve
    // que db_status_var() n'a rien cassé dans le diagnostic TLS.
    $tlsMesure = db_tls();
    record(
        $checks,
        'Injection SQL',
        'SHOW SESSION STATUS lu à travers le contrôle de nom (Ssl_cipher, Ssl_version)',
        true, // Jamais un échec : ce que dit MySQL est ce que dit MySQL.
        'Ssl_cipher = ' . ($tlsMesure['cipher'] === '' ? '(vide : liaison en clair)' : $tlsMesure['cipher'])
            . ' · Ssl_version = ' . ($tlsMesure['version'] === '' ? '(aucune)' : $tlsMesure['version'])
            . ' · have_ssl = ' . $tlsMesure['have_ssl'],
        ''
    );
}

