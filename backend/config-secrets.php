<?php
/**
 * config-secrets.php — Où vivent les données personnelles d'une configuration.
 *
 * CE QUE CE FICHIER DÉCIDE
 *   Trois colonnes de `configurations` parlent de la PERSONNE et non des
 *   pièces : le nom du PC, le budget déclaré, le total engagé. Ce sont les
 *   seules à passer dans une enveloppe AES-256-GCM (backend/crypto.php).
 *   Le catalogue — noms de processeurs et de cartes graphiques,
 *   caractéristiques techniques, prix des composants, mesures de FPS — reste
 *   EN CLAIR, parce que MySQL doit pouvoir trier, joindre et comparer ces
 *   valeurs : un champ chiffré ne se trie plus, ne se joint plus, et un prix
 *   chiffré ne peut plus servir à calculer une recommandation.
 *
 *   Ce fichier est séparé de configurations.php pour une raison technique
 *   qui compte : configurations.php lance handle() et termine la requête PHP.
 *   Un outil de ligne de commande comme backend/crypto-migrate.php ne peut
 *   donc pas l'inclure. La carte des colonnes chiffrées est donc partagée ici,
 *   et le site, la migration et le diagnostic lisent TOUS la même.
 *
 * LE MÉCANISME DES « COLONNES OMBRES »
 *   Chaque champ a deux colonnes : l'ancienne, en clair, et une nouvelle
 *   `*_enc` qui reçoit l'enveloppe. La lecture préfère l'ombre ; si elle est
 *   vide, elle retombe sur le clair. Conséquences :
 *     - une base non migrée, une base en cours de migration et une base
 *       entièrement chiffrée se lisent avec le même code ;
 *     - la migration est réversible tant que le clair n'a pas été purgé ;
 *     - une valeur déjà chiffrée n'est jamais chiffrée une deuxième fois.
 */

require_once __DIR__ . '/crypto.php';

/**
 * Les trois champs concernés, avec leur ombre et leur repère authentifié.
 *
 * Le `context` n'est pas un commentaire : il est recopié dans le calcul du tag
 * (AAD). Une enveloppe qu'on arracherait de `budget_enc` pour la glisser dans
 * `name_enc` est donc refusée au déchiffrement, même avec la bonne clé.
 */
const CONFIG_SECRETS = [
    'name'        => ['plain' => 'name',        'enc' => 'name_enc',        'context' => 'configurations.name'],
    'budget'      => ['plain' => 'budget',      'enc' => 'budget_enc',      'context' => 'configurations.budget'],
    'total_price' => ['plain' => 'total_price', 'enc' => 'total_price_enc', 'context' => 'configurations.total_price'],
];

/**
 * Colonnes que tout SELECT de `configurations` doit ramener : le clair ET
 * l'ombre. Une seule écriture, pour que les requêtes du site, du diagnostic et
 * de la migration ne divergent jamais.
 */
const CONFIG_COLUMNS = '`id`, `name`, `name_enc`, `budget`, `budget_enc`, `usage`, `resolution`, `total_price`, `total_price_enc`, `created_at`';

/** La même liste, pour une base qui n'a PAS encore reçu update-2026-11-25.sql. */
const CONFIG_COLUMNS_LEGACY = '`id`, `name`, `budget`, `usage`, `resolution`, `total_price`, `created_at`';

/**
 * Les colonnes ombres existent-elles dans la base branchée ?
 *
 * Une seule question à `information_schema` par requête PHP (static), et une
 * réponse qui change tout : sans ces colonnes, le site doit continuer de
 * fonctionner comme avant — sinon mettre à jour le code sans importer le SQL
 * suffirait à casser le site. Ce n'est pas une tolérance paresseuse : c'est la
 * migration RÉVERSIBLE que la consigne exige, mesurée sur la base réelle au
 * lieu d'être supposée.
 */
function config_has_shadow_columns(): bool
{
    static $asked  = false;
    static $exists = false;

    if ($asked) {
        return $exists;
    }

    $asked = true;

    $statement = db()->prepare(
        'SELECT COUNT(*) FROM `information_schema`.`COLUMNS`
         WHERE `TABLE_SCHEMA` = ? AND `TABLE_NAME` = ?
           AND `COLUMN_NAME` IN (\'name_enc\', \'budget_enc\', \'total_price_enc\')'
    );
    $statement->execute([DB_NAME, 'configurations']);

    return $exists = ((int) $statement->fetchColumn() === 3);
}

/** La liste de colonnes que cette base sait accepter. */
function config_select_columns(): string
{
    return config_has_shadow_columns() ? CONFIG_COLUMNS : CONFIG_COLUMNS_LEGACY;
}

/**
 * Le chiffrement est-il réellement applicable ICI, maintenant ?
 *
 * Les deux conditions, sans exception : une clé utilisable ET les colonnes qui
 * savent la recevoir. Si l'une manque, la création publique est refusée avec
 * HTTP 503 ; les anciennes lignes restent lisibles. Le diagnostic `check.php`
 * indique la condition manquante sans prétendre que les données sont protégées.
 */
function config_sealing_enabled(): bool
{
    return crypto_ready() && config_has_shadow_columns();
}

/**
 * Pourquoi le site écrit en clair, QUAND il écrit en clair.
 * Chaîne vide quand tout est en ordre ; sinon la raison exacte, pour que le
 * diagnostic n'invente pas un coupable (clé absente ≠ colonnes absentes).
 */
function config_sealing_off_reason(): string
{
    $raisons = [];

    if (!crypto_ready()) {
        $raisons[] = 'aucune clé de chiffrement réglée (BUILDWISE_CRYPTO_KEY)';
    }

    if (!config_has_shadow_columns()) {
        $raisons[] = 'les colonnes `name_enc`, `budget_enc`, `total_price_enc` manquent dans la base « '
            . DB_NAME . ' »';
    }

    return implode(' et ', $raisons);
}

/**
 * Les colonnes et les valeurs d'un INSERT dans `configurations`.
 *
 * Une écriture n'est autorisée que si la clé AES-256-GCM ET les trois colonnes
 * ombres sont disponibles. La route HTTP vérifie ce prérequis avant de traiter
 * la demande ; ce garde-fou interne empêche aussi tout appelant futur de
 * retomber silencieusement sur une écriture en clair.
 *
 * Les noms de colonnes sortent de listes fixes de CE fichier, jamais du
 * navigateur : la concaténation du SQL reste fermée, les valeurs passent
 * toujours par des placeholders `?`.
 *
 * @return array{0:string[],1:string[]}
 */
function config_write_row(string $name, ?float $budget, string $usage, string $resolution, ?float $total): array
{
    if (!config_sealing_enabled()) {
        throw new CryptoException(
            'Écriture refusée : le chiffrement AES-256-GCM ou les colonnes dédiées ne sont pas prêts.'
        );
    }

    return [
        ['`name_enc`', '`budget_enc`', '`usage`', '`resolution`', '`total_price_enc`'],
        [
            crypto_seal($name, CONFIG_SECRETS['name']['context']),
            config_seal_money($budget, CONFIG_SECRETS['budget']['context']),
            $usage,
            $resolution,
            config_seal_money($total, CONFIG_SECRETS['total_price']['context']),
        ],
    ];
}

/**
 * La valeur lisible d'une donnée personnelle.
 *
 * Ordre de lecture : l'ombre chiffrée si elle est remplie, sinon la colonne en
 * clair. C'est ce qui fait qu'une base non migrée, une base migrée à moitié et
 * une base entièrement chiffrée se lisent toutes les trois avec le même code.
 *
 * Une ligne chiffrée lue avec une mauvaise (ou absente) clé lève CryptoException
 * et la requête échoue : mieux vaut une erreur franche que du base64 présenté au
 * navigateur comme si c'était un nom de PC.
 */
function config_secret(array $row, string $field): ?string
{
    $map    = CONFIG_SECRETS[$field];
    $sealed = $row[$map['enc']] ?? null;

    if ($sealed !== null && $sealed !== '') {
        return crypto_unseal((string) $sealed, $map['context']);
    }

    $plain = $row[$map['plain']] ?? null;

    return ($plain === null || $plain === '') ? null : (string) $plain;
}

/**
 * Chiffrer une valeur qui se trouvait dans la colonne en clair.
 *
 * Les montants passent par sprintf('%.2f') avant l'enveloppe : un DECIMAL(12,2)
 * se rend « 180000.00 », et c'est exactement ce que le déchiffrement devra
 * rendre pour que la valeur redevienne le même nombre.
 */
function config_seal_plain(string $field, string $clear): ?string
{
    $context = CONFIG_SECRETS[$field]['context'];

    return $field === 'name'
        ? crypto_seal($clear, $context)
        : config_seal_money((float) $clear, $context);
}

/**
 * Un montant chiffré s'écrit en texte : `sprintf('%.2f')` fixe l'écriture, donc
 * ce que rend le déchiffrement se range dans un DECIMAL(12,2) sans surprise
 * (PHP aurait pu rendre « 180000 » ou « 180000.1 » selon la valeur).
 */
function config_seal_money(?float $amount, string $context): ?string
{
    return $amount === null ? null : crypto_seal(sprintf('%.2f', $amount), $context);
}

/**
 * Les trois valeurs personnelles d'une ligne, telles qu'un visiteur les verrait.
 *
 * C'est LE témoin dont se sert la migration : avant d'écrire, puis après, on
 * compare ces trois valeurs et non les colonnes. Une migration réussie est
 * donc définie par « le visiteur voit exactement la même chose », ce qui couvre
 * à la fois le chiffrement, la purge du clair et le retour arrière.
 *
 * @return array{name:string|null,budget:string|null,total_price:string|null}
 */
function config_readable_secrets(array $row): array
{
    $readable = [];
    foreach (array_keys(CONFIG_SECRETS) as $field) {
        $readable[$field] = config_secret($row, $field);
    }

    return $readable;
}

/** Une des trois colonnes en clair contient-elle encore une valeur ? */
function config_has_clear(array $row): bool
{
    foreach (CONFIG_SECRETS as $map) {
        $value = $row[$map['plain']] ?? null;
        if ($value !== null && $value !== '') {
            return true;
        }
    }

    return false;
}

/** Une des trois ombres contient-elle déjà une enveloppe chiffrée ? */
function config_has_sealed(array $row): bool
{
    foreach (CONFIG_SECRETS as $map) {
        if (crypto_is_sealed($row[$map['enc']] ?? null)) {
            return true;
        }
    }

    return false;
}

/**
 * Relire une ligne de `configurations` avec TOUTES ses colonnes, clair et ombre.
 * La relecture est obligatoire après chaque écriture de la migration : sans
 * elle, on croirait avoir chiffré alors qu'on a seulement envoyé un UPDATE.
 */
function config_reread(int $id): array
{
    $statement = db()->prepare('SELECT ' . CONFIG_COLUMNS . ' FROM `configurations` WHERE `id` = ?');
    $statement->execute([$id]);
    $row = $statement->fetch();

    if ($row === false) {
        throw new CryptoException('La configuration ' . $id . ' a disparu de la base pendant l\'opération.');
    }

    return $row;
}
