<?php
/**
 * crypto-migrate.php — Passer les configurations existantes en AES-256-GCM.
 *
 * Réservé à la ligne de commande : il parcourt toutes les lignes personnelles
 * d'un coup, ce n'est pas une opération de navigateur.
 *
 *   "C:\xampp\php\php.exe" backend\crypto-migrate.php                       → ce qui SERAIT fait, rien d'écrit
 *   "C:\xampp\php\php.exe" backend\crypto-migrate.php --apply               → chiffre les lignes encore en clair
 *   "C:\xampp\php\php.exe" backend\crypto-migrate.php --apply --purge-plain  → chiffre, puis met le clair à NULL
 *   "C:\xampp\php\php.exe" backend\crypto-migrate.php --revert              → remet le déchiffré dans les
 *                                                                            colonnes en clair, vide les ombres
 *
 * LES QUATRE PROMESSES DE CE SCRIPT
 *   1. Le seul critère qui compte : la VALEUR LISIBLE ne change pas. Avant
 *      d'écrire, les trois champs de la ligne sont rendus lisibles (clair, ou
 *      déchiffré s'il y a déjà une enveloppe). Après l'écriture, la ligne est
 *      relue depuis MySQL et les trois champs sont rendus lisibles une seconde
 *      fois. Les trois comparaisons doivent tomber juste ; au moindre caractère
 *      qui bouge, la transaction est défaite et plus rien n'est écrit.
 *   2. Il ne chiffre jamais deux fois : une ombre qui contient déjà une
 *      enveloppe `v1:` n'est pas touchée.
 *   3. Il ne détruit le clair que sur ordre explicite (--purge-plain), colonne
 *      par colonne, et seulement après que l'ombre de cette colonne a été relue.
 *   4. Sans clé réglée, il refuse de partir : il ne promet pas de « chiffrer
 *      plus tard » et n'écrit jamais une ombre à moitié remplie.
 *
 * AVANT DE LE LANCER : sauvegarde dans `backups/` (règle du projet).
 * APRÈS : `backend/check.php`, groupe « Chiffrement des données », tout en vert.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    header('Content-Type: text/plain; charset=utf-8');
    echo "crypto-migrate.php se lance dans un terminal, pas dans un navigateur.\n";
    echo 'Exemple : "C:\xampp\php\php.exe" backend\crypto-migrate.php' . "\n";
    exit;
}

require_once __DIR__ . '/config-secrets.php';

$arguments = $_SERVER['argv'] ?? [];
$apply     = in_array('--apply', $arguments, true);
$revert    = in_array('--revert', $arguments, true);
$purge     = in_array('--purge-plain', $arguments, true);

$lines = [];

if ($apply && $revert) {
    $lines[] = 'Choisis l\'un ou l\'autre : --apply chiffre, --revert déchiffre. Pas les deux.';
    $ok      = false;
} elseif ($purge && (!$apply || $revert)) {
    $lines[] = '--purge-plain exige --apply et ne peut pas être combiné avec --revert.';
    $lines[] = 'Aucune opération n\'a été lancée et aucune donnée n\'a été modifiée.';
    $ok      = false;
} else {
    $ok = migrate($apply, $revert, $purge, $lines);
}

foreach ($lines as $line) {
    echo $line, "\n";
}

exit($ok ? 0 : 1);

/**
 * Le travail, et ce qu'on en dit au terminal.
 *
 * @param string[] $lines remplie au fil de l'eau, c'est le compte rendu affiché
 */
function migrate(bool $apply, bool $revert, bool $purge, array &$lines): bool
{
    if (!enc_columns_exist(['name_enc', 'budget_enc', 'total_price_enc'])) {
        return migration_schema_error($lines);
    }

    $rows = db()->query('SELECT ' . CONFIG_COLUMNS . ' FROM \`configurations\` ORDER BY \`id\`')->fetchAll();
    migration_append_overview($rows, $lines);

    if ($rows === []) {
        $lines[] = 'Rien à faire : aucune configuration en base.';
        return true;
    }

    $counts = migration_count_rows($rows);
    migration_append_counts($counts, $lines);

    if (!$apply && !$revert && !$purge) {
        migration_append_dry_run($counts, $lines);
        return true;
    }

    if (!crypto_ready()) {
        $lines[] = 'ARRÊT : aucune clé de chiffrement utilisable (BUILDWISE_CRYPTO_KEY vide ou mal écrite).';
        $lines[] = 'La clé existante doit rester configurée dans l’environnement privé ; aucune donnée n’a été modifiée.';
        return false;
    }

    $pdo = db();
    $pdo->beginTransaction();

    try {
        $result = migration_process_rows($rows, $pdo, $revert, $purge);
        $pdo->commit();
    } catch (Throwable $error) {
        $pdo->rollBack();
        $lines[] = 'ÉCHEC : tout est annulé, aucune ligne n’a été modifiée en base.';
        $lines[] = 'Raison : ' . $error->getMessage();
        return false;
    }

    migration_append_result($result, $revert, $purge, $lines);

    return true;
}

/** Signaler une structure incomplète sans toucher à la base. */
function migration_schema_error(array &$lines): bool
{
    $lines[] = 'ARRÊT : la base n’a pas encore les colonnes name_enc, budget_enc, total_price_enc.';
    $lines[] = 'La structure doit être mise à jour par un fichier SQL relu séparément.';
    return false;
}

/** Afficher le contexte général sans exposer de valeur personnelle. */
function migration_append_overview(array $rows, array &$lines): void
{
    $lines[] = 'Base            : ' . DB_NAME;
    $lines[] = 'Lignes          : ' . count($rows) . ' configuration(s)';
    $lines[] = 'Clé réglée      : ' . (crypto_ready() ? 'oui' : 'NON');
    $lines[] = '';
}

/** Classer les lignes selon l’état des colonnes claires et chiffrées. */
function migration_count_rows(array $rows): array
{
    $counts = ['clear' => 0, 'partial' => 0, 'sealed' => 0];

    foreach ($rows as $row) {
        $hasPlain = config_has_clear($row);
        $hasShadow = config_has_sealed($row);

        if ($hasPlain && $hasShadow) {
            $counts['partial']++;
        } elseif ($hasShadow) {
            $counts['sealed']++;
        } elseif ($hasPlain) {
            $counts['clear']++;
        }
    }

    return $counts;
}

/** Afficher le bilan initial. */
function migration_append_counts(array $counts, array &$lines): void
{
    $lines[] = sprintf(
        'Départ          : %d entièrement chiffrée(s) · %d encore en clair · %d à moitié chiffrée(s)',
        $counts['sealed'],
        $counts['clear'],
        $counts['partial']
    );
    $lines[] = '';
}

/** Expliquer le mode simulation : aucune écriture n’est effectuée. */
function migration_append_dry_run(array $counts, array &$lines): void
{
    $lines[] = 'MODE SECOURS — rien n’a été écrit. Voici ce que ferait --apply :';
    $lines[] = sprintf(
        '  · %d ligne(s) en clair recevraient une enveloppe.',
        $counts['clear'] + $counts['partial']
    );
    $lines[] = sprintf('  · %d ligne(s) déjà chiffrée(s) resteraient inchangées.', $counts['sealed']);
    $lines[] = '  · chaque ligne serait relue et comparée à sa valeur d’origine.';
    $lines[] = '';
    $lines[] = 'Pour écrire : --apply';
    $lines[] = 'Pour effacer le clair après vérification : --apply --purge-plain';
    $lines[] = 'Pour revenir en arrière : --revert';
}

/**
 * Traiter toutes les lignes dans la transaction ouverte par migrate().
 *
 * @return array{sealed:int,untouched:int,purged:int,reverted:int,checked:int}
 */
function migration_process_rows(array $rows, PDO $pdo, bool $revert, bool $purge): array
{
    $counts = ['sealed' => 0, 'untouched' => 0, 'purged' => 0, 'reverted' => 0, 'checked' => 0];

    foreach ($rows as $row) {
        if ($revert) {
            if (row_revert($row, $pdo)) {
                $counts['reverted']++;
            }
            $counts['checked']++;
            continue;
        }

        if (row_encrypt($row, $pdo)) {
            $counts['sealed']++;
        } else {
            $counts['untouched']++;
        }
        $counts['checked']++;

        if ($purge && row_purge($row, $pdo)) {
            $counts['purged']++;
        }
    }

    return $counts;
}

/** Afficher le résultat après validation de la transaction. */
function migration_append_result(array $counts, bool $revert, bool $purge, array &$lines): void
{
    $lines[] = $revert
        ? sprintf('RETOUR ARRIÈRE terminé : %d ligne(s) remise(s) en clair, ombres chiffrées vidées.', $counts['reverted'])
        : sprintf(
            '%s terminé : %d ligne(s) chiffrée(s), %d déjà en ordre, %d ligne(s) dont le clair a été mis à NULL.',
            $purge ? 'CHIFFREMENT + PURGE' : 'CHIFFREMENT',
            $counts['sealed'],
            $counts['untouched'],
            $counts['purged']
        );
    $lines[] = sprintf('Contrôle : %d ligne(s) relues depuis MySQL et déchiffrées, 0 écart.', $counts['checked']);
    $lines[] = 'Le contrôle final est disponible dans backend/check.php.';
}

/** Les trois colonnes ombres existent-elles bien dans cette base ? */
function enc_columns_exist(array $columns): bool
{
    $placeholders = implode(', ', array_fill(0, count($columns), '?'));
    $statement    = db()->prepare(
        'SELECT COUNT(*) FROM `information_schema`.`COLUMNS`
         WHERE `TABLE_SCHEMA` = ? AND `TABLE_NAME` = ? AND `COLUMN_NAME` IN (' . $placeholders . ')'
    );
    $statement->execute(array_merge([DB_NAME, 'configurations'], $columns));

    return (int) $statement->fetchColumn() === count($columns);
}

/**
 * Chiffrer les champs d'une ligne qui ne le sont pas encore, puis revérifier.
 *
 * @return bool une ombre a-t-elle été écrite ?
 */
function row_encrypt(array $row, PDO $pdo): bool
{
    $before = config_readable_secrets($row);

    $sets   = [];
    $params = [];

    foreach (CONFIG_SECRETS as $field => $map) {
        $clear   = $row[$map['plain']] ?? null;
        $already = crypto_is_sealed($row[$map['enc']] ?? null);

        if ($clear === null || $clear === '' || $already) {
            continue; // rien à chiffrer ici, ou c'est déjà fait
        }

        $sets[]   = sprintf('`%s` = ?', $map['enc']);
        $params[] = config_seal_plain($field, (string) $clear);
    }

    if ($sets === []) {
        return false;
    }

    $pdo->prepare('UPDATE `configurations` SET ' . implode(', ', $sets) . ' WHERE `id` = ?')
        ->execute(array_merge($params, [(int) $row['id']]));

    assert_readable_unchanged(config_reread((int) $row['id']), $before, 'après chiffrement');

    return true;
}

/**
 * Mettre les colonnes en clair à NULL — seulement quand l'ombre qui les
 * remplace est remplie et relit la bonne valeur, et seulement si --purge-plain
 * a été demandé.
 *
 * @return bool du clair a-t-il été effacé sur cette ligne ?
 */
function row_purge(array $row, PDO $pdo): bool
{
    $before = config_readable_secrets($row);
    $fresh  = config_reread((int) $row['id']);

    $sets = [];
    foreach (CONFIG_SECRETS as $field => $map) {
        if (($fresh[$map['plain']] ?? null) === null) {
            continue; // déjà purgée
        }
        if (!crypto_is_sealed($fresh[$map['enc']] ?? null)) {
            throw new CryptoException(sprintf(
                'Purge refusée pour la ligne %d, colonne « %s » : rien de chiffré ne la remplace. '
                . 'Relance --apply d\'abord, ou laisse le clair en place.',
                $row['id'],
                $field
            ));
        }
        $sets[] = sprintf('`%s` = NULL', $map['plain']);
    }

    if ($sets === []) {
        return false;
    }

    $pdo->prepare('UPDATE `configurations` SET ' . implode(', ', $sets) . ' WHERE `id` = ?')
        ->execute([(int) $row['id']]);

    $after = config_reread((int) $row['id']);
    assert_readable_unchanged($after, $before, 'après purge du clair');

    foreach (CONFIG_SECRETS as $field => $map) {
        if (($after[$map['plain']] ?? null) !== null) {
            throw new CryptoException(sprintf('MySQL n\'a pas mis `%s` à NULL sur la ligne %d.', $map['plain'], $row['id']));
        }
    }

    return true;
}

/**
 * Remettre le déchiffré dans les colonnes en clair et vider les ombres.
 * L'inverse exact de row_encrypt : le site retombe sur son écriture d'avant.
 */
function row_revert(array $row, PDO $pdo): bool
{
    $before = config_readable_secrets($row);

    $sets   = [];
    $params = [];

    foreach (CONFIG_SECRETS as $field => $map) {
        $shadow = $row[$map['enc']] ?? null;
        if (!crypto_is_sealed($shadow)) {
            continue;
        }

        // La valeur déchiffrée rejoint la colonne d'à côté telle quelle : MySQL
        // convertit « 123456.00 » en DECIMAL tout seul, alors qu'un (float) ici
        // aurait risqué d'arrondir un total ou de tronquer une saisie.
        $plain    = crypto_unseal((string) $shadow, $map['context']);
        $sets[]   = sprintf('`%s` = ?', $map['plain']);
        $params[] = $plain;
        $sets[]   = sprintf('`%s` = NULL', $map['enc']);
    }

    if ($sets === []) {
        return false;
    }

    $pdo->prepare('UPDATE `configurations` SET ' . implode(', ', $sets) . ' WHERE `id` = ?')
        ->execute(array_merge($params, [(int) $row['id']]));

    $after = config_reread((int) $row['id']);

    foreach (CONFIG_SECRETS as $field => $map) {
        if (crypto_is_sealed($after[$map['enc']] ?? null)) {
            throw new CryptoException(sprintf('L\'ombre `%s` n\'a pas été vidée sur la ligne %d.', $map['enc'], $row['id']));
        }
    }

    assert_readable_unchanged($after, $before, 'après retour arrière');

    return true;
}

/**
 * Le contrôle au cœur de ce script : la valeur lisible avant doit être
 * exactement la valeur lisible après.
 *
 * Le message ne recopie AUCUNE valeur protégée, seulement sa longueur : un
 * journal Apache se lit plus facilement qu'on ne croit.
 */
function assert_readable_unchanged(array $row, array $before, string $when): void
{
    $after = config_readable_secrets($row);

    foreach ($before as $field => $expected) {
        if ($after[$field] !== $expected) {
            throw new CryptoException(sprintf(
                'Écart %s sur la ligne %d, colonne « %s » : %d caractère(s) attendus, %d lus après déchiffrement.',
                $when,
                (int) $row['id'],
                $field,
                $expected === null ? 0 : strlen($expected),
                $after[$field] === null ? 0 : strlen($after[$field])
            ));
        }
    }
}
