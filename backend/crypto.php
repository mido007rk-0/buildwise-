<?php
/**
 * crypto.php — Le chiffrement des données personnelles, en AES-256-GCM.
 *
 * CE QUE CE FICHIER PROTÈGE, ET CE QU'IL NE PROTÈGE PAS
 *   Il rend illisibles, dans MySQL et dans les fichiers de sauvegarde SQL, les
 *   trois colonnes qui parlent de TOI : le nom d'une configuration, le budget
 *   déclaré et le coût total engagé. C'est ce qu'on appelle un chiffrement « au
 *   repos » : il sert si quelqu'un vole un dump `.sql` ou un fichier de base.
 *   Il ne sert à rien sur le trajet du navigateur : là, c'est HTTPS qui protège,
 *   et backend/config.php qui chiffre la ligne PHP → MySQL quand TLS est offert.
 *   Tant que le site affiche une valeur, elle est déchiffrée en mémoire : quiconque
 *   peut te voir à l'écran peut lire la valeur, clé ou pas.
 *
 * POURQUOI AES-256-GCM ET RIEN D'AUTRE
 *   - 256 bits de clé : l'espace de recherche est assez grand pour qu'aucune
 *     machine ne le parcoure.
 *   - GCM = chiffrement PLUS preuve d'intégrité. Le `tag` de 16 octets ne se
 *     calcule que sur le vrai contenu : changer un seul octet du chiffré, ou
 *     échanger deux lignes, fait échouer le déchiffrement au lieu de produire
 *     un faux budget.
 *   - Un `nonce` de 12 octets pris au hasard À CHAQUE opération. Sans lui, deux
 *     lignes contenant le même budget donneraient exactement le même chiffré,
 *     et quelqu'un pourrait les comparer sans connaître la clé. 12 octets est la
 *     taille que GCM attend.
 *
 * LE FORMAT STOCKÉ DANS LA BASE
 *   v1:<base64 de nonce(12) | tag(16) | chiffré>
 *   Le préfixe `v1` n'est pas décoratif : il dit à la fois « c'est chiffré » et
 *   « avec quelle version du format ». Une valeur qui ne commence pas par `v1:`
 *   est une donnée plus ancienne, restée en clair, et elle reste lisible — c'est
 *   ce qui rend la migration réversible. Il empêche aussi de chiffrer deux fois :
 *   une enveloppe est toujours rendue telle quelle.
 *
 * OÙ EST LA CLÉ
 *   Elle ne vit NI dans ce fichier, NI dans la base, NI dans le JavaScript. Elle
 *   vient de la variable d'environnement BUILDWISE_CRYPTO_KEY (ou de la constante
 *   du même nom dans backend/env.php, seule voie possible chez la plupart des
 *   hébergeurs gratuits où `putenv` est interdit). Sans clé, la création de
 *   nouvelles configurations est refusée (HTTP 503) : aucune nouvelle donnée
 *   personnelle n'est enregistrée en clair. Les anciennes configurations
 *   restent lisibles ; leur contenu historique n'est pas automatiquement migré.
 *   backend/check.php indique l'état réel du chiffrement.
 */

require_once __DIR__ . '/config.php';

/** Le nom de l'enveloppe et de l'algorithme — changer l'un sans l'autre serait un piège. */
const CRYPTO_PREFIX = 'v1:';
const CRYPTO_CIPHER  = 'aes-256-gcm';
const CRYPTO_NONCE_BYTES = 12;
const CRYPTO_TAG_BYTES   = 16;

/** Une erreur de chiffrement, en français, sans jamais contenir la clé ni la donnée. */
class CryptoException extends RuntimeException
{
}

/**
 * Une clé de 32 octets, lue dans l'environnement.
 *
 * Deux écritures acceptées, parce qu'un fichier `.ini` ou un panneau de contrôle
 * ne sait pas toujours envoyer de vrais octets : base64 (32 octets encodés en 44
 * caractères) ou hexadécimal (64 caractères). Toute autre forme est refusée —
 * une clé trop courte affaiblirait le chiffrement en silence.
 */
function crypto_key(): string
{
    $raw = trim(env('BUILDWISE_CRYPTO_KEY', ''));

    if ($raw === '') {
        throw new CryptoException(
            'Aucune clé de chiffrement n\'est réglée (BUILDWISE_CRYPTO_KEY est vide). '
            . 'Ouvre backend/new-key.php chez toi, copie la ligne qu\'il affiche dans backend/env.php.'
        );
    }

    $decoded = null;

    if (preg_match('/^[A-Za-z0-9+\/]{43}=$/', $raw)) {
        $decoded = base64_decode($raw, true);
    } elseif (preg_match('/^[0-9a-fA-F]{64}$/', $raw)) {
        $decoded = hex2bin($raw);
    }

    if ($decoded === false || $decoded === null || strlen($decoded) !== 32) {
        // Le message ne copie jamais la valeur : elle serait un secret recopié dans un journal.
        throw new CryptoException(
            'La clé BUILDWISE_CRYPTO_KEY n\'est pas une clé de 256 bits : attends 44 caractères '
            . 'base64 (finissant par « = ») ou 64 caractères hexadécimaux.'
        );
    }

    return $decoded;
}

/**
 * Le chiffrement est-il réellement utilisable ici ?
 * Réponse honnête : il faut la clé ET l'algorithme dans l'OpenSSL de ce PHP.
 */
function crypto_ready(): bool
{
    if (!defined('OPENSSL_RAW_DATA') || !in_array(CRYPTO_CIPHER, openssl_get_cipher_methods(), true)) {
        return false;
    }

    try {
        crypto_key();
        return true;
    } catch (CryptoException $error) {
        return false;
    }
}

/** Une valeur est-elle déjà une enveloppe chiffrée ? */
function crypto_is_sealed(?string $value): bool
{
    return is_string($value) && str_starts_with($value, CRYPTO_PREFIX);
}

/**
 * Chiffre une donnée.
 *
 * @param string|null $plain  ce qui doit devenir secret (null reste null)
 * @param string      $context « configurations.name » par exemple : sert de repère
 *                            authentifié (AAD). Déplacer une enveloppe d'UN champ
 *                            vers un AUTRE est alors refusé au déchiffrement.
 */
function crypto_seal(?string $plain, string $context): ?string
{
    if ($plain === null || $plain === '') {
        return $plain;
    }

    // Déjà chiffrée : on ne chiffre JAMAIS deux fois (consigne de migration).
    if (crypto_is_sealed($plain)) {
        return $plain;
    }

    $nonce = random_bytes(CRYPTO_NONCE_BYTES);
    $tag   = '';

    $cipher = openssl_encrypt(
        $plain,
        CRYPTO_CIPHER,
        crypto_key(),
        OPENSSL_RAW_DATA,
        $nonce,
        $tag,
        crypto_context($context),
        CRYPTO_TAG_BYTES
    );

    if ($cipher === false || strlen($tag) !== CRYPTO_TAG_BYTES) {
        throw new CryptoException('Le chiffrement a échoué sur ce serveur (OpenSSL n\'a pas répondu).');
    }

    return CRYPTO_PREFIX . base64_encode($nonce . $tag . $cipher);
}

/**
 * Rend la donnée lisible.
 *
 * Une valeur ancienne, restée en clair, est rendue telle quelle : c'est ce qui
 * fait que le site continue de fonctionner pendant et après la migration.
 */
function crypto_unseal(?string $stored, string $context): ?string
{
    if ($stored === null || $stored === '') {
        return $stored;
    }

    if (!crypto_is_sealed($stored)) {
        return $stored;
    }

    $bytes = base64_decode(substr($stored, strlen(CRYPTO_PREFIX)), true);

    if ($bytes === false || strlen($bytes) <= CRYPTO_NONCE_BYTES + CRYPTO_TAG_BYTES) {
        throw new CryptoException('L\'enveloppe chiffrée est tronquée ou abîmée : rien ne peut en être lu.');
    }

    $nonce = substr($bytes, 0, CRYPTO_NONCE_BYTES);
    $tag   = substr($bytes, CRYPTO_NONCE_BYTES, CRYPTO_TAG_BYTES);
    $cipher = substr($bytes, CRYPTO_NONCE_BYTES + CRYPTO_TAG_BYTES);

    $plain = openssl_decrypt(
        $cipher,
        CRYPTO_CIPHER,
        crypto_key(),
        OPENSSL_RAW_DATA,
        $nonce,
        $tag,
        crypto_context($context)
    );

    if ($plain === false) {
        // Trois causes possibles, un seul message : mauvaise clé, octet modifié,
        // ou enveloppe volée d'un autre champ. Aucun détail technique dehors.
        throw new CryptoException(
            'Impossible de déchiffrer cette donnée : la clé ne convient pas, ou le contenu a été modifié '
            . '(c\'est justement la preuve d\'intégrité de AES-256-GCM qui parle).'
        );
    }

    return $plain;
}

/** Le repère authentifié (AAD) : il attache l'enveloppe à sa table et à sa colonne. */
function crypto_context(string $context): string
{
    return 'buildwise|' . $context;
}

/**
 * Ce que le diagnostic `check.php` affichera : l'état réel, pas l'intention.
 *
 * @return array{pret:bool,raison:string,algorithme:string,cle:string,nonce:int,tag:int,openssl:string}
 */
function crypto_status(): array
{
    $state = [
        'pret'       => false,
        'raison'     => '',
        'algorithme' => CRYPTO_CIPHER,
        'cle'        => 'absente',
        'nonce'      => CRYPTO_NONCE_BYTES,
        'tag'        => CRYPTO_TAG_BYTES,
        'openssl'    => defined('OPENSSL_VERSION_TEXT') ? OPENSSL_VERSION_TEXT : 'extension openssl absente',
    ];

    if (!defined('OPENSSL_RAW_DATA')) {
        $state['raison'] = 'L\'extension openssl de PHP est absente : rien ne peut être chiffré ici.';
        return $state;
    }

    if (!in_array(CRYPTO_CIPHER, openssl_get_cipher_methods(), true)) {
        $state['raison'] = 'Cet OpenSSL ne propose pas aes-256-gcm : rien ne peut être chiffré ici.';
        return $state;
    }

    try {
        $key = crypto_key();
        $state['cle'] = 'présente, ' . strlen($key) * 8 . ' bits';
    } catch (CryptoException $error) {
        $state['raison'] = $error->getMessage();
        return $state;
    }

    $state['pret'] = true;
    $state['raison'] = 'Clé de 256 bits chargée, algorithme disponible.';

    return $state;
}
