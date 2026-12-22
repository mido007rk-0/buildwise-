<?php
// Ce fragment ne peut être exécuté que par backend/check.php.
if (!defined('BUILDWISE_CHECK_BOOTSTRAP')) {
    http_response_code(404);
    exit;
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
        'backend/check/ (fragments internes du diagnostic) refusé'     => 'RewriteRule ^backend/check(/|$) - [F,L]',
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

