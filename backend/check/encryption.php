<?php
// Ce fragment ne peut être exécuté que par backend/check.php.
if (!defined('BUILDWISE_CHECK_BOOTSTRAP')) {
    http_response_code(404);
    exit;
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

