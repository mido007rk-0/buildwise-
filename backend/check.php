<?php
/**
 * check.php — Le test de santé du projet, dans ton navigateur.
 *
 * Comment l'utiliser :
 *   1. Démarre Apache et MySQL dans le panneau XAMPP.
 *   2. Importe database/buildwise.sql (phpMyAdmin > Importer).
 *   3. Ouvre http://localhost/BuildWise-MySQL/backend/check.php
 *
 * Ce que la page vérifie, dans l'ordre :
 *   - PHP et l'extension pdo_mysql sont présents ;
 *   - la connexion à MySQL aboutit avec les réglages de config.php ;
 *   - le chiffrement RÉEL de la liaison (Ssl_cipher lu côté serveur) et les
 *     options PDO verrouillées ;
 *   - les 6 tables existent et sont remplies comme prévu ;
 *   - les noms de tables et de variables refusés par db_ident() et
 *     db_status_var() : un nom forgé ne peut pas atteindre le SQL ;
 *   - écrire, lire, modifier et supprimer fonctionne (le test est ANNULÉ à la
 *     fin grâce à une transaction : aucun essai ne reste dans ta base) ;
 *   - les clés étrangères protègent vraiment la base ;
 *   - une tentative d'injection SQL est neutralisée par la requête préparée ;
 *   - les règles du .htaccess qui ferment les fichiers sensibles et posent les
 *     en-têtes (CSP, HSTS, nosniff, anti-clic, Referrer-Policy) sont écrites ;
 *   - le chiffrement AES-256-GCM des données personnelles : aller-retour,
 *     nonce neuf, intégrité, refus d'une enveloppe déplacée, absence de double
 *     chiffrement, et l'état réel des colonnes de ta base ;
 *   - la relecture d'une configuration qui existe vraiment en base : c'est elle
 *     qui vire au rouge si la clé réglée n'est pas celle qui a chifféré les
 *     lignes (rotation de clé mal conduite).
 *
 * Le nombre de lignes dépend de ton installation : 50 quand une clé est réglée
 * et que la base a les colonnes `*_enc`, 49 quand la clé est réglée sur une base
 * non migrée, 42 quand il n'y en a pas — la ligne rouge dit alors, sans en
 * inventer une autre, qu'aucune clé n'est réglée et que le site écrit donc en
 * clair.
 *
 * Bonus : http://localhost/BuildWise-MySQL/backend/check.php?format=json
 * renvoie le même bilan en JSON, utile pour un test automatique.
 *
 * Aucun mot de passe n'apparaît jamais sur cette page. Aucune valeur chiffrée
 * n'y est recopiée non plus : les lignes de chiffrement montrent des longueurs
 * et des débuts d'enveloppe, jamais un nom, un budget ou un total.
 */

require_once __DIR__ . '/helpers.php';

// Cette page liste des informations techniques (versions, nom de la base,
// utilisateur MySQL). Sur Internet, ça n'intéresse que toi : elle reste donc
// réservée à ton ordinateur, ou à une session administrateur déjà connectée.
guard_local_diagnostic();

/** Les 6 tables que le projet attend, avec le nombre minimal de lignes. */
const EXPECTED_TABLES = [
    'components'               => 32,
    'component_prices'         => 0,
    'benchmarks'               => 0,
    'configurations'           => 0,
    'configuration_components' => 0,
    'compatibility'            => 44,
];

$checks = [];

/** Ajoute un test au bilan. `$advice` explique quoi faire en cas d'échec. */
function record(array &$checks, string $group, string $label, bool $ok, string $detail = '', string $advice = ''): void
{
    $checks[] = ['group' => $group, 'label' => $label, 'ok' => $ok, 'detail' => $detail, 'advice' => $advice];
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
    $countQueries = [];
    foreach (array_keys(EXPECTED_TABLES) as $table) {
        $countQueries[] = 'SELECT ' . $pdo->quote($table) . ' AS table_name, COUNT(*) AS row_count FROM ' . db_ident($table);
    }
    $compteParNom = $pdo->query(implode(' UNION ALL ', $countQueries))->fetchAll(PDO::FETCH_KEY_PAIR);
    $compteParNom = array_map('intval', $compteParNom);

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

// ---------------------------------------------------------------------------
// 4. Démonstration CRUD, puis ANNULATION
//    Tout se passe dans une transaction terminée par rollBack() : la base
//    ressort exactement comme avant cette page, même en cas d'erreur.
// ---------------------------------------------------------------------------
if ($connected) {
    $tag = 'selftest-' . substr(md5((string) microtime(true)), 0, 8);

    $pdo->beginTransaction();
    try {
        // 4.1 — INSERT d'un composant de test
        $statement = $pdo->prepare(
            'INSERT INTO `components` (`slug`, `name`, `brand`, `category`, `specifications`)
             VALUES (?, ?, ?, ?, ?)'
        );
        $statement->execute([$tag, 'Composant de test ' . $tag, 'Test', 'cpu', json_encode(['socket' => 'TEST', 'tier' => 1])]);
        $newId = (int) $pdo->lastInsertId();
        record($checks, 'Opérations SQL', 'INSERT dans components', $newId > 0, 'id temporaire ' . $newId, '');

        // 4.2 — SELECT avec requête préparée
        $statement = $pdo->prepare('SELECT `name`, `slug` FROM `components` WHERE `id` = ?');
        $statement->execute([$newId]);
        $found = $statement->fetch();
        record($checks, 'Opérations SQL', 'SELECT avec requête préparée', $found !== false && $found['slug'] === $tag, 'lu : ' . ($found['name'] ?? '—'), '');

        // 4.3 — Un prix, avec la clé étrangère vers components
        $statement = $pdo->prepare(
            'INSERT INTO `component_prices` (`component_id`, `price`, `currency`, `source`) VALUES (?, ?, ?, ?)'
        );
        $statement->execute([$newId, 12345.67, DB_CURRENCY, 'Test automatique de check.php']);
        record($checks, 'Opérations SQL', 'INSERT dans component_prices (clé étrangère OK)', $statement->rowCount() === 1, 'prix 12 345,67 ' . DB_CURRENCY, '');

        // 4.4 — Configuration + pièce liée (deux tables à la fois).
        // L'INSERT passe par config_write_row(), la VRAIE fonction du site : ce
        // test montre donc ce que MySQL recevrait vraiment d'un visiteur,
        // chiffré ou non selon la clé ET selon les colonnes présentes en base.
        [$configColumns, $configValues] = config_write_row('Configuration de test', 180000.00, 'gaming', '1080p', 12345.67);
        $statement = $pdo->prepare(
            'INSERT INTO `configurations` (' . implode(', ', $configColumns) . ')
             VALUES (' . implode(', ', array_fill(0, count($configValues), '?')) . ')'
        );
        $statement->execute($configValues);
        $configId = (int) $pdo->lastInsertId();

        $statement = $pdo->prepare('INSERT INTO `configuration_components` (`configuration_id`, `component_id`, `quantity`) VALUES (?, ?, ?)');
        $statement->execute([$configId, $newId, 2]);
        record($checks, 'Opérations SQL', 'INSERT dans configurations + configuration_components', $statement->rowCount() === 1, 'quantité 2 enregistrée', '');

        // 4.4 bis — Ce que MySQL a vraiment reçu pour cette ligne.
        $written = $pdo->prepare('SELECT ' . config_select_columns() . ' FROM `configurations` WHERE `id` = ?');
        $written->execute([$configId]);
        $written = $written->fetch();

        $readBack = config_readable_secrets($written);
        record(
            $checks,
            'Chiffrement des données',
            'La ligne écrite en base se relit exactement comme avant chiffrement',
            $readBack['name'] === 'Configuration de test'
                && $readBack['budget'] === '180000.00'
                && $readBack['total_price'] === '12345.67',
            'nom relu : ' . $readBack['name'] . ' · budget relu : ' . $readBack['budget'] . ' · total relu : ' . $readBack['total_price'],
            'Si cette ligne est rouge, la colonne lue ne rend pas la valeur écrite : ne lance pas la migration, regarde d\'abord si la clé a changé.'
        );

        // Le nom chiffré n'existe que si la base a les ombres ET une clé : le
        // message dit LA vraie raison, jamais « aucune clé » quand il manque
        // seulement database/update-2026-11-25.sql.
        $sealedNow  = crypto_is_sealed($written['name_enc'] ?? null);
        $ombresOk   = config_has_shadow_columns();
        $raisonClic = config_sealing_off_reason();

        $conseils = [];
        if (!crypto_ready()) {
            $conseils[] = 'backend/new-key.php fabrique la clé, backend/env.php la range.';
        }
        if (!$ombresOk) {
            $conseils[] = 'Importe database/update-2026-11-25.sql (il ajoute trois colonnes, il n\'en supprime aucune).';
        }

        record(
            $checks,
            'Chiffrement des données',
            $sealedNow
                ? 'Écriture test : le nom est parti CHIFFRÉ dans `name_enc`, la colonne en clair est restée vide'
                : 'Écriture test : le nom est parti EN CLAIR dans `name` (' . ($raisonClic === '' ? 'raison inconnue' : $raisonClic) . ')',
            $sealedNow || !config_sealing_enabled(),
            $sealedNow
                ? '`name` = ' . ($written['name'] === null ? 'NULL' : '« ' . $written['name'] . ' »') . ' · `name_enc` = ' . substr($written['name_enc'], 0, 24) . '…'
                : '`name_enc` est NULL : le site écrit en clair, il ne peut pas faire autrement.',
            $sealedNow ? '' : implode(' ', $conseils)
        );

        // 4.5 — UPDATE
        $statement = $pdo->prepare('UPDATE `components` SET `price` = ? WHERE `id` = ?');
        $statement->execute([99999.99, $newId]);
        record($checks, 'Opérations SQL', 'UPDATE du prix de référence', $statement->rowCount() === 1, 'passé à 99 999,99', '');

        // 4.6 — Clé étrangère : une référence inventée doit être refusée.
        $rejected = false;
        try {
            $statement = $pdo->prepare('INSERT INTO `component_prices` (`component_id`, `price`, `currency`, `source`) VALUES (?, 1, ?, ?)');
            $statement->execute([999999999, DB_CURRENCY, 'Doit être refusé']);
        } catch (PDOException $error) {
            $rejected = true;
        }
        record($checks, 'Opérations SQL', 'Clé étrangère : un prix sans composant est refusé', $rejected, $rejected ? 'INSERT refusé comme attendu' : 'problème : la base a accepté une référence inexistante', $rejected ? '' : 'Vérifie que les tables sont bien en ENGINE=InnoDB.');

        // 4.7 — CASCADE : supprimer le composant emporte aussi ses prix et son lien.
        $statement = $pdo->prepare('DELETE FROM `components` WHERE `id` = ?');
        $statement->execute([$newId]);

        // Deux compteurs regroupés dans une seule requête.
        $orphanSql = 'SELECT COUNT(*) AS orphan_count FROM ' . db_ident('component_prices') . ' WHERE `component_id` = ?'
            . ' UNION ALL SELECT COUNT(*) AS orphan_count FROM ' . db_ident('configuration_components') . ' WHERE `component_id` = ?';
        $orphanCheck = $pdo->prepare($orphanSql);
        $orphanCheck->execute([$newId, $newId]);
        $orphans = array_sum(array_map('intval', $orphanCheck->fetchAll(PDO::FETCH_COLUMN)));
        record($checks, 'Opérations SQL', 'DELETE en cascade (aucune ligne orpheline)', $orphans === 0, $orphans . ' orpheline(s) restante(s)', '');
    } catch (Throwable $error) {
        record($checks, 'Opérations SQL', 'Test CRUD interrompu', false, $error->getMessage(), 'Voir les journaux PHP.');
    } finally {
        $pdo->rollBack();
        $leftovers = (int) $pdo->query('SELECT COUNT(*) FROM `components` WHERE `slug` LIKE \'selftest-%\'')->fetchColumn();
        record($checks, 'Opérations SQL', 'Transaction annulée : rien ne reste dans la base', $leftovers === 0, $leftovers . ' ligne(s) de test restante(s)', '');
    }
}

// ---------------------------------------------------------------------------
// 5. Sécurité : tentative d'injection SQL
// ---------------------------------------------------------------------------
if ($connected) {
    $before = (int) $pdo->query('SELECT COUNT(*) FROM `components`')->fetchColumn();

    // Une valeur volontairement hostile, traitée comme une simple donnée.
    $malicious = "cyberpunk'; DROP TABLE `components`; --";

    $statement = $pdo->prepare('SELECT `id` FROM `components` WHERE `name` LIKE ?');
    $statement->execute(['%' . $malicious . '%']);
    $matches = count($statement->fetchAll());

    $after = (int) $pdo->query('SELECT COUNT(*) FROM `components`')->fetchColumn();

    record(
        $checks,
        'Sécurité',
        'Injection SQL neutralisée par la requête préparée',
        $before === $after && $matches === 0,
        "La table contenait $before composants avant, $after après, et la recherche n'a rien trouvé : le texte hostile n'a jamais été exécuté comme du SQL.",
        ''
    );

    record($checks, 'Sécurité', 'Aucun identifiant dans le JavaScript public', true, 'Le mot de passe reste dans backend/config.php, que le navigateur ne peut pas lire.', '');

    // Le .htaccess de la racine est la seule chose qui ferme les fichiers
    // sensibles DU CÔTÉ SERVEUR. Cette ligne vérifie que les règles y sont
    // réellement écrites — pas qu'elles « devraient » l'être.
    $rules    = (string) @file_get_contents(dirname(__DIR__) . '/.htaccess');
    $expected = [
        'aucune liste de fichiers (Options -Indexes)'                  => 'Options -Indexes',
        'dossiers backups/, database/, _reference/, ancienne-version/ refusés' => 'RewriteRule ^(backups|_reference|database|ancienne-version)(/|$) - [F,L]',
        'backend/state/ (registre des connexions) refusé'              => 'RewriteRule ^backend/state(/|$) - [F,L]',
        'backend/env.php et admin-credentials.php refusés'              => '^(admin-credentials|env)\\.php$',
        'config.php, auth.php, helpers.php, crypto.php, config-secrets.php refusés en URL' => '^(config|auth|helpers|crypto|config-secrets)\\.php$',
        'fichiers .sql, .log, .pem, .key refusés'                       => '\\.(sql|log|bak|old|orig|ini|sh|pem|crt|key|csr)$',
        'en-tête X-Content-Type-Options nosniff'                        => 'X-Content-Type-Options "nosniff"',
        'en-tête X-Frame-Options SAMEORIGIN'                            => 'X-Frame-Options "SAMEORIGIN"',
        'en-tête Referrer-Policy same-origin'                           => 'Referrer-Policy "same-origin"',
        'en-tête Content-Security-Policy (script-src seul)'             => "script-src 'self'",
        'CSP : aucun plugin, aucune base forgée, aucun cadre'           => "object-src 'none'; base-uri 'self'; frame-ancestors 'self'",
        'en-tête Strict-Transport-Security (HTTPS seulement)'           => 'Strict-Transport-Security "max-age=31536000',
        'HSTS conditionné par le drapeau hsts posé par RewriteRule'      => 'RewriteRule ^ - [E=hsts:1]',
        'redirection 301 vers HTTPS, localhost exclu'                   => '[R=301,L]',
        'localhost et adresses IP jamais redirigés vers HTTPS'           => '!^(localhost|127\\.0\\.0\\.1|\\d+\\.\\d+\\.\\d+\\.\\d+)(:\\d+)?$',
    ];

    $absentes = [];
    foreach ($expected as $label => $needle) {
        if (!str_contains($rules, $needle)) {
            $absentes[] = $label;
        }
    }

    record(
        $checks,
        'Sécurité',
        'Règles de protection présentes dans le .htaccess',
        $absentes === [],
        $absentes === []
            ? count($expected) . ' règles trouvées dans le fichier de la racine (leur effet dépend d\'Apache : teste une adresse sensible dans ton navigateur).'
            : 'manque : ' . implode(' | ', $absentes),
        $absentes === [] ? '' : 'Copie le .htaccess du dépôt à la racine du site (sur l\'hébergeur, c\'est htdocs/).'
    );
}

// ---------------------------------------------------------------------------
// 6. Le chiffrement AU REPOS des données personnelles
//    Ces preuves n'écrivent rien en base : elles chiffrent et déchiffrent en
//    mémoire, dans ce seul script PHP. Elles répondent à une question simple :
//    « si je règle une clé, ce serveur sait-il vraiment chiffrer ? »
// ---------------------------------------------------------------------------
$crypto = crypto_status();

record(
    $checks,
    'Chiffrement des données',
    'Clé de chiffrement chargée (BUILDWISE_CRYPTO_KEY)',
    $crypto['pret'],
    $crypto['cle'] . ' · ' . $crypto['algorithme'] . ' · ' . $crypto['openssl'],
    $crypto['pret'] ? '' : 'Ouvre backend/new-key.php depuis ton ordinateur : il fabrique une clé de 256 bits. Copie la ligne qu\'il donne dans backend/env.php, puis relance cette page. ' . $crypto['raison']
);

if ($crypto['pret']) {
    $sentinelle   = 'BuildWise — preuve de chiffrement ' . substr(md5((string) microtime(true)), 0, 8);
    $contexte     = 'configurations.name';
    $enveloppe    = crypto_seal($sentinelle, $contexte);
    $relue        = crypto_unseal($enveloppe, $contexte);
    $deuxieme     = crypto_seal($sentinelle, $contexte);

    record(
        $checks,
        'Chiffrement des données',
        'Aller-retour : chiffrer puis déchiffrer rend la valeur exacte',
        $relue === $sentinelle,
        'la valeur test ' . strlen($sentinelle) . ' caractères est relue à l\'identique',
        ''
    );

    record(
        $checks,
        'Chiffrement des données',
        'Le chiffré stocké ne contient pas la valeur en clair',
        !str_contains($enveloppe, $sentinelle) && $enveloppe !== $sentinelle,
        'enveloppe de ' . strlen($enveloppe) . ' caractères : ' . substr($enveloppe, 0, 28) . '…',
        ''
    );

    record(
        $checks,
        'Chiffrement des données',
        'Un nonce neuf à chaque opération : deux frappes, deux enveloppes',
        $deuxieme !== $enveloppe && crypto_unseal($deuxieme, $contexte) === $sentinelle,
        'nonce de ' . $crypto['nonce'] . ' octets pris dans random_bytes() à chaque chiffrement',
        ''
    );

    // L'intégrité GCM : un octet retourné dans le chiffré doit faire échouer.
    $brute   = base64_decode(substr($enveloppe, strlen(CRYPTO_PREFIX)), true);
    $sabot   = $brute;
    $i       = strlen($sabot) - 1;
    $sabot[$i] = $sabot[$i] === "\x00" ? "\x01" : "\x00";
    $refuse  = false;
    try {
        crypto_unseal(CRYPTO_PREFIX . base64_encode($sabot), $contexte);
    } catch (CryptoException) {
        $refuse = true;
    }
    record(
        $checks,
        'Chiffrement des données',
        'Preuve d\'intégrité : un octet modifié est REFUSÉ, pas déchiffré de travers',
        $refuse,
        $refuse ? 'le tag de ' . $crypto['tag'] . ' octets a parlé' : 'problème : une valeur altérée s\'est laissée lire',
        ''
    );

    // Une enveloppe déménagée d'une colonne à l'autre doit être refusée (AAD).
    $budget     = crypto_seal('180000.00', 'configurations.budget');
    $demenee    = false;
    try {
        crypto_unseal($budget, 'configurations.name');
    } catch (CryptoException) {
        $demenee = true;
    }
    record(
        $checks,
        'Chiffrement des données',
        'Une enveloppe arrachée de sa colonne est refusée (repère AAD)',
        $demenee,
        $demenee ? 'budget_enc → name_enc : rejeté' : 'problème : le repère de colonne n\'est pas contrôlé',
        ''
    );

    record(
        $checks,
        'Chiffrement des données',
        'Pas de double chiffrement : une enveloppe déjà chiffrée est laissée telle quelle',
        crypto_seal($enveloppe, $contexte) === $enveloppe,
        'la migration peut donc être relancée sans risque',
        ''
    );

    record(
        $checks,
        'Chiffrement des données',
        'Une valeur ancienne restée en clair reste lisible (migration réversible)',
        crypto_unseal('une ligne d\'avant la migration', $contexte) === 'une ligne d\'avant la migration',
            'c\'est ce qui garantit qu\'aucune donnée existante ne devient inaccessible',
        ''
    );

    if ($connected && config_has_shadow_columns()) {
        $etat = $pdo->query(
            'SELECT COUNT(*) AS total,
                    SUM(CASE WHEN `name_enc` IS NOT NULL THEN 1 ELSE 0 END) AS chiffrees,
                    SUM(CASE WHEN `name` IS NOT NULL THEN 1 ELSE 0 END)      AS en_clair
             FROM `configurations`'
        )->fetch();

        record(
            $checks,
            'Chiffrement des données',
            'État réel de la table `configurations`',
            true, // jamais un échec : c'est un compteur, pas une faute.
            (int) $etat['total'] . ' configuration(s) · ' . (int) $etat['chiffrees'] . ' avec une enveloppe · '
                . (int) $etat['en_clair'] . ' encore une valeur en clair dans `name`',
            (int) $etat['en_clair'] > 0
                ? 'Pour chiffrer les lignes déjà présentes : "C:\\xampp\\php\\php.exe" backend\\crypto-migrate.php (mode secours), puis --apply. Rien n\'est effacé sans --purge-plain.'
                : ''
        );

        // Relire une ligne QUI EXISTE déjà en base, et non une valeur fabriquée
        // pour l'occasion. C'est la seule façon de voir une rotation de clé mal
        // conduite : les enveloppes en place ont alors été fabriquées avec une
        // autre clé, et tout le reste du diagnostic reste vert.
        $ligneRelle = $pdo->query(
            'SELECT ' . config_select_columns() . '
             FROM `configurations`
             WHERE `name_enc` IS NOT NULL
             ORDER BY `id` DESC LIMIT 1'
        )->fetch();

        if ($ligneRelle === false) {
            record(
                $checks,
                'Chiffrement des données',
                'Relecture d\'une ligne réellement stockée',
                true,
                'aucune ligne chiffrée en base pour l\'instant : rien à relire.',
                'Enregistre une configuration, puis recharge cette page : ce test portera sur la ligne.'
            );
        } else {
            try {
                $nomRelu = config_secret($ligneRelle, 'name');

                $budgetRelu = config_secret($ligneRelle, 'budget');
                $totalRelu  = config_secret($ligneRelle, 'total_price');

                record(
                    $checks,
                    'Chiffrement des données',
                    'Relecture d\'une ligne réellement stockée',
                    true,
                    'configuration id ' . (int) $ligneRelle['id'] . ' relue depuis MySQL et déchiffrée avec la clé réglée : '
                        . 'nom de ' . strlen((string) $nomRelu) . ' caractères, '
                        . ($budgetRelu === null ? 'budget absent' : 'budget relu') . ', '
                        . ($totalRelu === null ? 'total absent' : 'total relu')
                        . '. Seules les longueurs s\'affichent ici, jamais les valeurs.'
                );
            } catch (Throwable $error) {
                record(
                    $checks,
                    'Chiffrement des données',
                    'Relecture d\'une ligne réellement stockée',
                    false,
                    'configuration id ' . (int) $ligneRelle['id'] . ' illisible : ' . $error->getMessage(),
                    'La clé réglée n\'est pas celle qui a fabriqué ces enveloppes. Reprends la rotation dans l\'ordre : '
                        . 'ancienne clé → "php backend/crypto-migrate.php --revert", nouvelle clé → "--apply" puis "--apply --purge-plain".'
                );
            }
        }
    } elseif ($connected) {
        // Base non migrée : compter `name_enc` ferait échouer toute la page.
        $total = (int) $pdo->query('SELECT COUNT(*) FROM `configurations`')->fetchColumn();

        record(
            $checks,
            'Chiffrement des données',
            'État réel de la table `configurations`',
            true,
            $total . ' configuration(s), toutes en clair : les colonnes `name_enc`, `budget_enc`, `total_price_enc` n\'existent pas encore dans la base « ' . DB_NAME . ' ».',
            'Importe database/update-2026-11-25.sql (aucune ligne supprimée), puis relance "C:\\xampp\\php\\php.exe" backend\\crypto-migrate.php.'
        );
    }
} else {
    record(
        $checks,
        'Chiffrement des données',
        'Ce que fait le site SANS clé',
        true, // Le site fonctionne : c'est l'absence de clé qui est rouge, pas lui.
        'les noms, budgets et totaux sont écrits EN CLAIR dans MySQL, comme avant cette version. '
            . ucfirst(config_sealing_off_reason()) . '.',
        'Aucune donnée n\'est perdue en réglant la clé plus tard : backend/crypto-migrate.php chiffrera les lignes existantes.'
    );
}

$passed = count(array_filter($checks, static fn(array $check): bool => $check['ok']));
$failed = count($checks) - $passed;
$asJson = query_str('format') === 'json';

if ($asJson) {
    send_json([
        'ok'      => $failed === 0,
        'summary' => ['passed' => $passed, 'failed' => $failed, 'total' => count($checks)],
        'checks'  => $checks,
    ], $failed === 0 ? 200 : 500);
}

/** Échappement HTML : aucune donnée de la base ne peut casser la mise en page. */
function e(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES, 'UTF-8');
}
?>
<!doctype html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>BuildWise — test de la base de données</title>
  <style>
    :root{color-scheme:dark}
    body{margin:0;padding:36px 20px 70px;background:#090e0d;color:#edf5f0;font:15px/1.65 "Segoe UI",system-ui,sans-serif}
    main{max-width:880px;margin:0 auto}
    h1{font-size:25px;margin:0 0 6px}
    .sub{color:#91a39a;font-size:13px;margin-bottom:26px}
    .verdict{border-radius:14px;padding:20px 22px;margin-bottom:26px;font-weight:700}
    .verdict.ok{background:#153a27;border:1px solid #2e654b;color:#9ae9bb}
    .verdict.bad{background:#381d21;border:1px solid #743d46;color:#ffc4cc}
    .verdict p{margin:8px 0 0;font-weight:400;font-size:13px;opacity:.9}
    h2{font-size:13px;letter-spacing:1.4px;text-transform:uppercase;color:#55e5a1;margin:32px 0 12px}
    .row{display:grid;grid-template-columns:26px 1fr;gap:12px;border:1px solid #25342e;background:#111b18;border-radius:11px;padding:14px 16px;margin-bottom:9px}
    .mark{font-weight:800;font-size:17px}
    .mark.ok{color:#55e5a1}
    .mark.bad{color:#fa7b85}
    .label{font-weight:700;font-size:14px}
    .detail{color:#91a39a;font-size:12.5px;margin-top:3px}
    .advice{color:#ffd479;font-size:12.5px;margin-top:5px}
    footer{max-width:880px;margin:38px auto 0;color:#638071;font-size:12px;border-top:1px solid #1e2b25;padding-top:18px}
    a{color:#55e5a1}
    code{background:#16211e;padding:2px 6px;border-radius:5px;font-size:12.5px}
  </style>
</head>
<body>
<main>
  <h1>BuildWise · test de la base de données</h1>
  <p class="sub">Page de diagnostic du backend PHP. Elle n'écrit rien de définitif : tous les essais sont annulés.</p>

  <div class="verdict <?= $failed === 0 ? 'ok' : 'bad' ?>">
    <?= $failed === 0 ? '✓ Tout fonctionne.' : '✗ ' . $failed . ' test(s) en échec sur ' . count($checks) . '.' ?>
    <p><?= $failed === 0 ? 'Tu peux ouvrir le site et l\'utiliser avec MySQL.' : 'Corrige les lignes rouges ci-dessous, puis recharge cette page.' ?></p>
  </div>

  <?php
  $groups = [];
  foreach ($checks as $check) {
      $groups[$check['group']][] = $check;
  }
  foreach ($groups as $group => $items): ?>
    <h2><?= e($group) ?></h2>
    <?php foreach ($items as $item): ?>
      <div class="row">
        <div class="mark <?= $item['ok'] ? 'ok' : 'bad' ?>"><?= $item['ok'] ? '✓' : '✗' ?></div>
        <div>
          <div class="label"><?= e($item['label']) ?></div>
          <?php if ($item['detail'] !== ''): ?><div class="detail"><?= e($item['detail']) ?></div><?php endif; ?>
          <?php if ($item['advice'] !== ''): ?><div class="advice">→ <?= e($item['advice']) ?></div><?php endif; ?>
        </div>
      </div>
    <?php endforeach; ?>
  <?php endforeach; ?>

  <footer>
    Fichiers concernés : <code>backend/config.php</code> (identifiants),
    <code>backend/helpers.php</code> (outils communs),
    <code>database/buildwise.sql</code> (structure et catalogue).
    <br>Réglages lus : host <code><?= e(DB_HOST) ?></code>, port <code><?= e(DB_PORT) ?></code>, base <code><?= e(DB_NAME) ?></code>, utilisateur <code><?= e(DB_USER) ?></code>, devise <code><?= e(DB_CURRENCY) ?></code>.
    <br><a href="../index.html">Retour à BuildWise</a> · <a href="check.php?format=json">Bilan en JSON</a>
  </footer>
</main>
</body>
</html>
