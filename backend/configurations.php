<?php
/**
 * configurations.php — Les PC enregistrés.
 *
 * Une configuration = une ligne dans `configurations` (le nom, le budget,
 * l'usage, la résolution, le total) + une ligne par pièce dans
 * `configuration_components` (avec la quantité). C'est la relation
 * plusieurs-à-plusieurs entre un PC et des composants.
 *
 * Sur le total : `total_price` est calculé par le serveur à partir des prix
 * réellement présents dans `component_prices`. Si une pièce n'a pas de prix
 * en base, le total reste NULL au lieu d'afficher un montant incomplet comme
 * s'il était complet. Les prix saisis à la main dans PC Builder, eux,
 * continuent d'exister dans le navigateur (localStorage), comme avant.
 *
 * Utilisations :
 *   backend/configurations.php          → les 50 dernières configurations (lecture publique)
 *   backend/configurations.php?id=3     → une configuration avec ses composants (lecture publique)
 *   POST backend/configurations.php     → enregistrer la configuration du PC Builder
 *   DELETE backend/configurations.php?id=3 → supprimer une configuration
 *
 * CE QUE CE FICHIER CHIFFRE, ET POURQUOI
 *   Le nom de la configuration, le budget déclaré et le total engagé parlent de
 *   la personne, pas des pièces : ce sont les trois seules colonnes envoyées
 *   dans une enveloppe AES-256-GCM (backend/crypto.php). Elles s'écrivent dans
 *   `name_enc`, `budget_enc`, `total_price_enc` et les colonnes en clair
 *   restent NULL. Si la clé ou les colonnes manquent, la création est refusée
 *   avec HTTP 503 : aucune nouvelle donnée personnelle n'est enregistrée en clair.
 *   Le catalogue (noms des pièces, caractéristiques, prix, FPS) reste en clair :
 *   MySQL doit pouvoir trier, joindre et comparer ces colonnes, ce qu'un champ
 *   chiffré ne permet plus.
 */

require_once __DIR__ . '/helpers.php';

handle(function (): void {
    // Seule la CREATION d'une configuration reste publique : c'est le bouton
    // « Enregistrer mon PC » du visiteur. La supprimer demande le mot de passe.
    require_admin_write(['POST']);

    switch ($_SERVER['REQUEST_METHOD'] ?? 'GET') {
        case 'GET':
            $id = query_int('id');
            $id === null ? list_configurations() : single_configuration($id);
            break;
        case 'POST':
            create_configuration();
            break;
        case 'DELETE':
            delete_configuration();
            break;
        default:
            send_error('Méthode non acceptée ici.', 405, 'Utilise GET, POST ou DELETE.');
    }
});

/**
 * Liste + ses composants.
 * Les composants de TOUTES les configurations sont lus en une seule requête
 * (Table IN) : avec une requête par configuration, 50 configs = 51 requêtes.
 */
function list_configurations(): void
{
    $configurations = db()->query(
        'SELECT ' . config_select_columns() . '
         FROM `configurations`
         ORDER BY `created_at` DESC, `id` DESC
         LIMIT 50'
    )->fetchAll();

    if ($configurations === []) {
        send_ok(
            ['configurations' => []],
            [
                'count' => 0,
                'emptyMessage' => 'Aucune configuration enregistrée dans la base. Enregistre une configuration depuis PC Builder.',
            ]
        );
    }

    $ids  = array_map(static fn(array $row): int => (int) $row['id'], $configurations);
    $link = components_of($ids);

    $result = array_map(function (array $row) use ($link): array {
        return format_configuration($row, $link[(int) $row['id']] ?? []);
    }, $configurations);

    send_ok(['configurations' => $result], ['count' => count($result)]);
}

/** Une configuration détaillée. */
function single_configuration(int $id): void
{
    $statement = db()->prepare(
        'SELECT ' . config_select_columns() . '
         FROM `configurations` WHERE `id` = ?'
    );
    $statement->execute([$id]);
    $row = $statement->fetch();

    if ($row === false) {
        send_error('Cette configuration n\'existe pas dans la base.', 404, 'Utilise configurations.php sans id pour voir la liste.');
    }

    send_ok(['configuration' => format_configuration($row, components_of([$id])[$id] ?? [])]);
}

/**
 * Enregistrement d'une configuration envoyée par PC Builder.
 *
 * Corps attendu :
 * {
 *   "name": "Ma configuration",
 *   "budget": 180000,
 *   "usage": "gaming",
 *   "resolution": "1080p",
 *   "parts": { "cpu": "r5-7600", "gpu": 18, "board": "b650-ddr5", ... }
 * }
 * `parts` accepte le slug (r5-7600) ou l'id numérique (18). Une valeur vide
 * ou inconnue est ignorée silencieusement, jamais inventée.
 */
function create_configuration(): void
{
    // Fail closed : ne jamais enregistrer nom/budget/total en clair si le
    // chiffrement AES-256-GCM ou les colonnes dédiées ne sont pas disponibles.
    // La lecture publique reste inchangée, y compris pour les anciennes lignes.
    if (!config_sealing_enabled()) {
        send_error(
            'Enregistrement temporairement indisponible : le chiffrement des configurations n’est pas prêt.',
            503,
            'L’administrateur doit configurer la clé AES-256-GCM et appliquer la mise à jour SQL des colonnes de chiffrement.'
        );
    }

    $body = request_body();

    $name       = clean_text(body_required($body, 'name', 'Nom de la configuration'), 150, 'Nom de la configuration');
    $budget     = body_money($body, 'budget', 'Budget', true);
    $usage      = body_choice($body, 'usage', ['gaming', 'code', 'video', '3d', 'office'], 'Utilisation', 'gaming');
    $resolution = body_choice($body, 'resolution', RESOLUTIONS, 'Résolution', RESOLUTIONS[0]);

    $parts = resolve_parts($body['parts'] ?? []);

    if ($parts === []) {
        send_error('Aucun composant reconnu dans cette configuration.', 422, 'Sélectionne au moins une pièce dans PC Builder avant d\'enregistrer.');
    }

    $total = database_total($parts);

    $pdo = db();
    $pdo->beginTransaction();
    try {
        [$columns, $values] = config_write_row($name, $budget, $usage, $resolution, $total);

        $insertConfig = $pdo->prepare(
            'INSERT INTO `configurations` (' . implode(', ', $columns) . ')
             VALUES (' . implode(', ', array_fill(0, count($values), '?')) . ')'
        );
        $insertConfig->execute($values);
        $configurationId = (int) $pdo->lastInsertId();

        $insertLink = $pdo->prepare(
            'INSERT INTO `configuration_components`
                (`configuration_id`, `component_id`, `quantity`)
             VALUES (?, ?, ?)'
        );
        foreach ($parts as $componentId => $quantity) {
            $insertLink->execute([$configurationId, $componentId, $quantity]);
        }

        $pdo->commit();
    } catch (Throwable $error) {
        $pdo->rollBack();
        throw $error;
    }

    $read = $pdo->prepare(
        'SELECT ' . config_select_columns() . '
         FROM `configurations` WHERE `id` = ?'
    );
    $read->execute([$configurationId]);

    send_ok(
        ['configuration' => format_configuration($read->fetch(), components_of([$configurationId])[$configurationId] ?? [])],
        [
            'message' => $total === null
                ? 'Configuration enregistrée. Total non calculé : certaines pièces n\'ont pas encore de prix en base.'
                : 'Configuration enregistrée avec un total basé sur les prix de la base.',
            'totalPriceComplete' => $total !== null,
        ]
    );
}

/** Suppression. Les composants liés partent avec, grâce à ON DELETE CASCADE. */
function delete_configuration(): void
{
    require_method('DELETE');

    $id = query_int('id');
    if ($id === null) {
        send_error('Il manque l\'id de la configuration à supprimer.', 422, 'Utilise configurations.php?id=123');
    }

    $statement = db()->prepare('DELETE FROM `configurations` WHERE `id` = ?');
    $statement->execute([$id]);

    if ($statement->rowCount() === 0) {
        send_error('Cette configuration n\'existe pas dans la base.', 404, '');
    }

    send_ok(['deleted' => $id], ['message' => 'Configuration supprimée, ainsi que les pièces qui y étaient liées.']);
}

/**
 * Transforme `parts` (slug ou id, ou tableau de composants) en
 * [component_id => quantité].
 *
 * Les slugs sont résolus en bloc par une requête préparée avec un placeholder
 * par slug demandé : c'est rapide et ça ne laisse aucune valeur brute dans le SQL.
 *
 * @return array<int, int>
 */
function resolve_parts($parts): array
{
    if (!is_array($parts)) {
        return [];
    }

    // Le catalogue comporte peu de catégories : borne les entrées pour éviter
    // qu'une requête publique fabrique une liste SQL démesurée.
    if (count($parts) > 64) {
        send_error('Trop de composants dans cette configuration.', 422, 'Une configuration ne peut contenir plus de 64 entrées de composants.');
    }

    // PC Builder envoie { "cpu": "r5-7600", ... } ; on accepte aussi
    // [ { "slug": "r5-7600", "quantity": 2 }, ... ] pour une saisie fine.
    $wanted = [];
    foreach ($parts as $value) {
        if (is_array($value)) {
            $slug = trim((string) ($value['slug'] ?? $value['componentId'] ?? ''));
            $qty  = (int) ($value['quantity'] ?? 1);
        } else {
            $slug = trim((string) $value);
            $qty  = 1;
        }

        // Une pièce non sélectionnée arrive en valeur vide : on l'ignore.
        if ($slug === '' || (ctype_digit($slug) && (int) $slug < 1)) {
            continue;
        }

        $wanted[] = ['ref' => $slug, 'quantity' => max(1, min($qty, 99)), 'isId' => ctype_digit($slug)];
    }

    if ($wanted === []) {
        return [];
    }

    // Résout toutes les références en deux requêtes préparées au maximum.
    // Les valeurs restent des paramètres : seuls les marqueurs IN sont construits.
    $wantedIds = [];
    $wantedSlugs = [];
    foreach ($wanted as $entry) {
        if ($entry['isId']) {
            $wantedIds[] = (int) $entry['ref'];
        } else {
            $wantedSlugs[] = $entry['ref'];
        }
    }

    $wantedIds = array_values(array_unique($wantedIds));
    $wantedSlugs = array_values(array_unique($wantedSlugs));
    $bySlug = [];
    $byId = [];

    if ($wantedIds !== []) {
        $idPlaceholders = implode(', ', array_fill(0, count($wantedIds), '?'));
        $findIds = db()->prepare(
            "SELECT `id` FROM `components` WHERE `id` IN ($idPlaceholders)"
        );
        $findIds->execute($wantedIds);
        foreach ($findIds->fetchAll(PDO::FETCH_COLUMN) as $foundId) {
            $foundId = (int) $foundId;
            $byId[$foundId] = $foundId;
        }
    }

    if ($wantedSlugs !== []) {
        $slugPlaceholders = implode(', ', array_fill(0, count($wantedSlugs), '?'));
        $findSlugs = db()->prepare(
            "SELECT `id`, `slug` FROM `components` WHERE `slug` IN ($slugPlaceholders)"
        );
        $findSlugs->execute($wantedSlugs);
        foreach ($findSlugs->fetchAll() as $row) {
            $bySlug[(string) $row['slug']] = (int) $row['id'];
        }
    }

    $result = [];
    foreach ($wanted as $entry) {
        $componentId = $entry['isId']
            ? ($byId[(int) $entry['ref']] ?? null)
            : ($bySlug[$entry['ref']] ?? null);

        if ($componentId === null) {
            continue;
        }
        // Une catégorie ne doit apparaître qu'une fois : la quantité s'accumule.
        $result[$componentId] = ($result[$componentId] ?? 0) + $entry['quantity'];
    }

    return $result;
}

/**
 * Total en DZD calculé avec les prix de la base.
 * NULL dès qu'une pièce manque de prix : mieux vaut aucun total qu'un faux total.
 *
 * @param array<int, int> $parts
 */
function database_total(array $parts): ?float
{
    if ($parts === []) {
        return null;
    }

    $placeholders = implode(', ', array_fill(0, count($parts), '?'));
    $statement    = db()->prepare(
        "SELECT c.`id`, lp.`price`
         FROM `components` c
         " . SQL_LATEST_PRICE_JOIN . "
         WHERE c.`id` IN ($placeholders)"
    );
    $statement->execute(array_keys($parts));
    $rows = $statement->fetchAll();

    $pricesById = [];
    foreach ($rows as $row) {
        if ($row['price'] === null) {
            return null; // une pièce sans prix => total partiel, donc non enregistré
        }
        $pricesById[(int) $row['id']] = (float) $row['price'];
    }

    $total = 0.0;
    foreach ($parts as $componentId => $quantity) {
        $total += $pricesById[$componentId] * $quantity;
    }

    return round($total, 2);
}

/**
 * Les composants des configurations demandées, classés par id de configuration.
 *
 * @param int[] $configurationIds
 * @return array<int, array>
 */
function components_of(array $configurationIds): array
{
    if ($configurationIds === []) {
        return [];
    }

    $placeholders = implode(', ', array_fill(0, count($configurationIds), '?'));
    $statement    = db()->prepare(
        "SELECT lc.`configuration_id`, lc.`quantity`,
                c.`id`, c.`slug`, c.`name`, c.`brand`, c.`category`, c.`specifications`, c.`image`,
                lp.`price` AS `latest_price`, lp.`currency`, lp.`source`, lp.`updated_at` AS `price_updated_at`
         FROM `configuration_components` lc
         JOIN `components` c ON c.`id` = lc.`component_id`
         " . SQL_LATEST_PRICE_JOIN . "
         WHERE lc.`configuration_id` IN ($placeholders)
         ORDER BY c.`category`, c.`name`"
    );
    $statement->execute($configurationIds);

    $grouped = [];
    foreach ($statement->fetchAll() as $row) {
        $grouped[(int) $row['configuration_id']][] = [
            'id'          => (int) $row['id'],
            'slug'        => $row['slug'],
            'name'        => $row['name'],
            'brand'       => $row['brand'],
            'category'    => $row['category'],
            'quantity'    => (int) $row['quantity'],
            'price'       => $row['latest_price'] === null ? null : (float) $row['latest_price'],
            'currency'    => $row['currency'] ?? DB_CURRENCY,
            'priceSource' => $row['source'] ?? null,
            'priceDate'   => $row['price_updated_at'] ?? null,
        ];
    }

    return $grouped;
}

/** Une configuration prête pour le JavaScript. */
function format_configuration(array $row, array $components): array
{
    $name   = config_secret($row, 'name');
    $budget = config_secret($row, 'budget');
    $total  = config_secret($row, 'total_price');

    return [
        'id'              => (int) $row['id'],
        'name'            => $name,
        'budget'          => $budget === null ? null : (float) $budget,
        'usage'           => $row['usage'],
        'resolution'      => $row['resolution'],
        'totalPrice'      => $total === null ? null : (float) $total,
        // Faux = le total n'a pas pu être calculé entièrement depuis la base.
        'totalIsComplete' => $total !== null,
        'createdAt'       => $row['created_at'],
        'components'      => $components,
    ];
}

/**
 * config_write_row(), config_secret() et config_seal_money() ne sont pas ici :
 * ils vivent dans backend/config-secrets.php, que ce fichier reçoit via
 * helpers.php. Le site, le diagnostic `check.php` et l'outil de migration
 * `crypto-migrate.php` partagent ainsi la même carte des colonnes chiffrées —
 * trois lectures différentes du même secret seraient trois façons de se
 * contredire.
 */
