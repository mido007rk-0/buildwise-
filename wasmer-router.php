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
header('Cross-Origin-Resource-Policy: same-origin');
header('X-Permitted-Cross-Domain-Policies: none');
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
    '/backend/benchmarks.php',
    '/backend/login.php',
    '/backend/health.php',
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
    // Définir explicitement les types MIME : sur certains builds PHP/WASI,
    // mime_content_type() n'est pas disponible. Avec nosgiff, un type
    // application/octet-stream empêcherait le navigateur de lancer JS/CSS.
    $extension = strtolower(pathinfo($file, PATHINFO_EXTENSION));
    $mimeTypes = [
        'html' => 'text/html; charset=utf-8',
        'htm' => 'text/html; charset=utf-8',
        'css' => 'text/css; charset=utf-8',
        'js' => 'application/javascript; charset=utf-8',
        'mjs' => 'application/javascript; charset=utf-8',
        'json' => 'application/json; charset=utf-8',
        'txt' => 'text/plain; charset=utf-8',
        'xml' => 'application/xml; charset=utf-8',
        'svg' => 'image/svg+xml',
        'png' => 'image/png',
        'jpg' => 'image/jpeg',
        'jpeg' => 'image/jpeg',
        'gif' => 'image/gif',
        'webp' => 'image/webp',
        'ico' => 'image/x-icon',
        'woff' => 'font/woff',
        'woff2' => 'font/woff2',
        'ttf' => 'font/ttf',
    ];
    $mime = $mimeTypes[$extension] ?? 'application/octet-stream';
    header('Content-Type: ' . $mime);
    header('Content-Length: ' . (string) filesize($file));
    readfile($file);
    exit;
}

// Les scripts PHP publics restent exécutés par le serveur PHP intégré.
return false;
