<?php
/**
 * Routeur du serveur PHP intégré sur Wasmer.
 *
 * Wasmer n'exécute pas les règles Apache de .htaccess. Ce routeur reproduit
 * les refus de fichiers sensibles et pose les en-têtes HTTP côté PHP.
 * Les fichiers publics existants sont ensuite servis normalement.
 */

declare(strict_types=1);

$rawPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
$decodedPath = is_string($rawPath) ? rawurldecode($rawPath) : '/';
$decodedPath = str_replace('\\', '/', $decodedPath);

// Canonicalise les segments avant toute règle d'accès : /a/../backend/x.php
// doit être traité comme /backend/x.php, jamais comme un chemin distinct.
$segments = [];
foreach (explode('/', $decodedPath) as $segment) {
    if ($segment === '' || $segment === '.') {
        continue;
    }
    if ($segment === '..') {
        array_pop($segments);
        continue;
    }
    $segments[] = $segment;
}
$path = '/' . implode('/', $segments);
if (str_ends_with($decodedPath, '/')) {
    $path .= '/';
}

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

// Seules les routes PHP prévues pour le navigateur sont exécutables par URL.
// Les fichiers de configuration, d'authentification et les futurs scripts
// internes restent inaccessibles même si un nouveau fichier est ajouté.
$publicBackendEndpoints = [
    '/backend/components.php',
    '/backend/prices.php',
    '/backend/compatibility.php',
    '/backend/configurations.php',
    '/backend/login.php',
];

if (str_starts_with($path, '/backend/') && preg_match('~\\.php(?:/|$)~i', $path) === 1
    && !in_array($path, $publicBackendEndpoints, true)) {
    http_response_code(404);
    exit;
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
if (preg_match('~(?:^|/)\\.[^/]+~', $path) === 1
    || preg_match('~\\.(?:sql|log|bak|old|orig|ini|sh|pem|crt|key|csr)(?:$|/)~i', $path) === 1) {
    http_response_code(404);
    exit;
}

// Pour les ressources statiques, le routeur les sert lui-même afin que les
// en-têtes posés plus haut soient conservés (le serveur intégré peut les perdre
// lorsqu'on lui retourne simplement "false" pour un fichier statique).
$root = realpath(__DIR__);
$relative = ltrim($path, '/');
$target = $relative === '' ? 'index.html' : $relative;
$file = realpath(__DIR__ . DIRECTORY_SEPARATOR . $target);

if ($file !== false && $root !== false
    && str_starts_with($file, $root . DIRECTORY_SEPARATOR)
    && is_file($file)
    && strtolower(pathinfo($file, PATHINFO_EXTENSION)) !== 'php') {
    $mime = function_exists('mime_content_type') ? mime_content_type($file) : false;
    header('Content-Type: ' . ($mime ?: 'application/octet-stream'));
    header('Content-Length: ' . (string) filesize($file));
    readfile($file);
    exit;
}

// Les scripts PHP publics restent exécutés par le serveur PHP intégré.
return false;
