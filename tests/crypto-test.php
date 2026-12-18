<?php
/**
 * Tests autonomes du chiffrement BuildWise.
 * Utilise une clé factice réservée à CI : aucune clé de production.
 */

require_once __DIR__ . '/../backend/crypto.php';

function check(bool $condition, string $message): void
{
    if (!$condition) {
        fwrite(STDERR, "ÉCHEC : {$message}\n");
        exit(1);
    }
}

check(crypto_ready(), 'AES-256-GCM doit être disponible avec la clé de test.');

$plain = 'Configuration de test — budget 125000 DZD';
$sealed = crypto_seal($plain, 'configurations.name');

check(is_string($sealed) && str_starts_with($sealed, CRYPTO_PREFIX), 'La valeur doit porter le préfixe chiffré.');
check($sealed !== $plain, 'Le texte clair ne doit pas être stocké tel quel.');
check(crypto_unseal($sealed, 'configurations.name') === $plain, 'Le déchiffrement doit restituer exactement le texte original.');
check(crypto_seal($sealed, 'configurations.name') === $sealed, 'Une enveloppe existante ne doit pas être chiffrée une seconde fois.');
check(crypto_unseal('ancienne valeur en clair', 'configurations.name') === 'ancienne valeur en clair', 'Les anciennes valeurs en clair doivent rester lisibles.');
check(crypto_seal(null, 'configurations.name') === null, 'NULL doit rester NULL.');
check(crypto_seal('', 'configurations.name') === '', 'Une chaîne vide doit rester vide.');

$otherFieldRejected = false;
try {
    crypto_unseal($sealed, 'configurations.budget');
} catch (CryptoException) {
    $otherFieldRejected = true;
}
check($otherFieldRejected, 'Une enveloppe ne doit pas être réutilisable dans une autre colonne.');

$bytes = base64_decode(substr($sealed, strlen(CRYPTO_PREFIX)), true);
$bytes[strlen($bytes) - 1] = chr(ord($bytes[strlen($bytes) - 1]) ^ 1);
$tampered = CRYPTO_PREFIX . base64_encode($bytes);

$tamperRejected = false;
try {
    crypto_unseal($tampered, 'configurations.name');
} catch (CryptoException) {
    $tamperRejected = true;
}
check($tamperRejected, 'Une enveloppe modifiée doit être rejetée par le contrôle GCM.');

echo "OK : tests AES-256-GCM réussis (aller-retour, intégrité, contexte, compatibilité).\n";
