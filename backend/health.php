<?php
/**
 * health.php — Diagnostic public et minimal de BuildWise sur l'hébergeur.
 *
 * Ne renvoie jamais les identifiants, l'hôte MySQL, la clé AES ou les erreurs
 * techniques. Il indique uniquement si les briques indispensables répondent.
 */
require_once __DIR__ . '/helpers.php';

require_method('GET');

$drivers = PDO::getAvailableDrivers();
$pdoMysql = in_array('mysql', $drivers, true);
$databaseConnected = false;
$schemaReady = false;

if ($pdoMysql) {
    try {
        $connection = db();
        $connection->query('SELECT 1');

        $columns = $connection->query('SHOW COLUMNS FROM `configurations`')
            ->fetchAll(PDO::FETCH_COLUMN, 0);
        $schemaReady = is_array($columns)
            && in_array('name_enc', $columns, true)
            && in_array('budget_enc', $columns, true)
            && in_array('total_price_enc', $columns, true);

        $databaseConnected = true;
    } catch (Throwable $error) {
        // Les détails restent dans les journaux du serveur.
        error_log('BuildWise health check: ' . $error->getMessage());
    }
}

$cryptoReady = crypto_ready();
$opensslReady = extension_loaded('openssl');

send_ok([
    'runtime' => [
        'pdo_mysql' => $pdoMysql,
        'openssl' => $opensslReady,
        'aes_256_gcm_key_ready' => $cryptoReady,
    ],
    'database' => [
        'connected' => $databaseConnected,
        'encrypted_columns_ready' => $schemaReady,
    ],
    'healthy' => $pdoMysql && $opensslReady && $cryptoReady
        && $databaseConnected && $schemaReady,
]);
