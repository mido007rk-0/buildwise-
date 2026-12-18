<?php
/**
 * Routeur du serveur PHP intégré sur Wasmer.
 *
 * Wasmer n'exécute pas les règles Apache de .htaccess. Ce routeur reproduit
 * les refus de fichiers sensibles et pose les en-têtes HTTP côté PHP.
 * Les fichiers publics existants sont ensuite servis normalement.
 */

declare(strict_types=1);

$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
$path = is_string($path) ? rawurldecode($path) : '/';
$path = str_replace('\\', '/', $path);
$path = '/' . ltrim($path, '/');

// Wasmer force HTTPS au niveau Edge (app.yaml).
header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('Referrer-Policy: same-origin');
header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self'; connect-src 'self'; form-action 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; frame-src 'none'");
header('Permissions-Policy: camera=(), microphone=(), geolocation=()');

// Répertoires de données, sauvegardes et anciennes versions.
$blockedPrefixes = [
    '/database/',
    '/backups/',
    '/_reference/',
    '/ancienne-version/',
    '/backend/state/',
];

foreach ($blockedPrefixes as $prefix) {
    if (str_starts_with($path . (str_ends_with($path, '/') ? '' : '/'), $prefix)) {
        http_response_code(404);
        exit;
    }
}

// Fichiers internes qui ne doivent jamais être accessibles par URL.
$blockedPaths = [
    '/wasmer-router.php',
    '/README-deploiement.md',
    '/backend/env.php',
    '/backend/admin-credentials.php',
    '/backend/config.php',
    '/backend/auth.php',
    '/backend/helpers.php',
    '/backend/crypto.php',
    '/backend/config-secrets.php',
    '/backend/new-key.php',
    '/backend/new-password.php',
    '/backend/check.php',
    '/backend/crypto-migrate.php',
];

if (in_array($path, $blockedPaths, true)) {
    http_response_code(404);
    exit;
}

// Bloque les fichiers cachés et les exports/clefs, y compris les nouveaux.
if (preg_match('~(?:^|/)\.[^/]+~', $path) === 1
    || preg_match('~\.(?:sql|log|bak|old|orig|ini|sh|pem|crt|key|csr)(?:$|/)~i', $path) === 1) {
    http_response_code(404);
    exit;
}

// Le serveur PHP intégré sert lui-même les fichiers existants.
return false;
