<?php
/**
 * check.php — Le test de santé du projet, dans ton navigateur.
 *
 * Comment l'utiliser :
 *   1. Démarre Apache et MySQL dans le panneau XAMPP.
 *   2. Importe database/buildwise.sql (phpMyAdmin > Importer).
 *   3. Ouvre http://localhost/BuildWise-MySQL/backend/check.php
 *
 * Ce que la page vérifie, dans l'ordre :
 *   - PHP et l'extension pdo_mysql sont présents ;
 *   - la connexion à MySQL aboutit avec les réglages de config.php ;
 *   - le chiffrement RÉEL de la liaison (Ssl_cipher lu côté serveur) et les
 *     options PDO verrouillées ;
 *   - les 6 tables existent et sont remplies comme prévu ;
 *   - les noms de tables et de variables refusés par db_ident() et
 *     db_status_var() : un nom forgé ne peut pas atteindre le SQL ;
 *   - écrire, lire, modifier et supprimer fonctionne (le test est ANNULÉ à la
 *     fin grâce à une transaction : aucun essai ne reste dans ta base) ;
 *   - les clés étrangères protègent vraiment la base ;
 *   - une tentative d'injection SQL est neutralisée par la requête préparée ;
 *   - les règles du .htaccess qui ferment les fichiers sensibles et posent les
 *     en-têtes (CSP, HSTS, nosniff, anti-clic, Referrer-Policy) sont écrites ;
 *   - le chiffrement AES-256-GCM des données personnelles : aller-retour,
 *     nonce neuf, intégrité, refus d'une enveloppe déplacée, absence de double
 *     chiffrement, et l'état réel des colonnes de ta base ;
 *   - la relecture d'une configuration qui existe vraiment en base : c'est elle
 *     qui vire au rouge si la clé réglée n'est pas celle qui a chifféré les
 *     lignes (rotation de clé mal conduite).
 *
 * Le nombre de lignes dépend de ton installation : 50 quand une clé est réglée
 * et que la base a les colonnes `*_enc`, 49 quand la clé est réglée sur une base
 * non migrée, 42 quand il n'y en a pas — la ligne rouge dit alors, sans en
 * inventer une autre, qu'aucune clé n'est réglée et que le site écrit donc en
 * clair.
 *
 * Bonus : http://localhost/BuildWise-MySQL/backend/check.php?format=json
 * renvoie le même bilan en JSON, utile pour un test automatique.
 *
 * Aucun mot de passe n'apparaît jamais sur cette page. Aucune valeur chiffrée
 * n'y est recopiée non plus : les lignes de chiffrement montrent des longueurs
 * et des débuts d'enveloppe, jamais un nom, un budget ou un total.
 */

require_once __DIR__ . '/helpers.php';

// Cette page liste des informations techniques (versions, nom de la base,
// utilisateur MySQL). Sur Internet, ça n'intéresse que toi : elle reste donc
// réservée à ton ordinateur, ou à une session administrateur déjà connectée.
guard_local_diagnostic();

/** Les 6 tables que le projet attend, avec le nombre minimal de lignes. */
const EXPECTED_TABLES = [
    'components'               => 32,
    'component_prices'         => 0,
    'benchmarks'               => 0,
    'configurations'           => 0,
    'configuration_components' => 0,
    'compatibility'            => 44,
];

$checks = [];

/** Ajoute un test au bilan. `$advice` explique quoi faire en cas d'échec. */
function record(array &$checks, string $group, string $label, bool $ok, string $detail = '', string $advice = ''): void
{
    $checks[] = ['group' => $group, 'label' => $label, 'ok' => $ok, 'detail' => $detail, 'advice' => $advice];
}

// Les contrôles sont séparés par responsabilité. Les inclusions gardent
// le même contexte PHP : $checks, $pdo et $connected restent partagés.
define('BUILDWISE_CHECK_BOOTSTRAP', true);
require __DIR__ . '/check/environment-and-schema.php';
require __DIR__ . '/check/sql-and-security.php';
require __DIR__ . '/check/encryption.php';

$passed = count(array_filter($checks, static fn(array $check): bool => $check['ok']));
$failed = count($checks) - $passed;
$asJson = query_str('format') === 'json';

if ($asJson) {
    send_json([
        'ok'      => $failed === 0,
        'summary' => ['passed' => $passed, 'failed' => $failed, 'total' => count($checks)],
        'checks'  => $checks,
    ], $failed === 0 ? 200 : 500);
}

/** Échappement HTML : aucune donnée de la base ne peut casser la mise en page. */
function e(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES, 'UTF-8');
}
?>
<!doctype html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>BuildWise — test de la base de données</title>
  <style>
    :root{color-scheme:dark}
    body{margin:0;padding:36px 20px 70px;background:#090e0d;color:#edf5f0;font:15px/1.65 "Segoe UI",system-ui,sans-serif}
    main{max-width:880px;margin:0 auto}
    h1{font-size:25px;margin:0 0 6px}
    .sub{color:#91a39a;font-size:13px;margin-bottom:26px}
    .verdict{border-radius:14px;padding:20px 22px;margin-bottom:26px;font-weight:700}
    .verdict.ok{background:#153a27;border:1px solid #2e654b;color:#9ae9bb}
    .verdict.bad{background:#381d21;border:1px solid #743d46;color:#ffc4cc}
    .verdict p{margin:8px 0 0;font-weight:400;font-size:13px;opacity:.9}
    h2{font-size:13px;letter-spacing:1.4px;text-transform:uppercase;color:#55e5a1;margin:32px 0 12px}
    .row{display:grid;grid-template-columns:26px 1fr;gap:12px;border:1px solid #25342e;background:#111b18;border-radius:11px;padding:14px 16px;margin-bottom:9px}
    .mark{font-weight:800;font-size:17px}
    .mark.ok{color:#55e5a1}
    .mark.bad{color:#fa7b85}
    .label{font-weight:700;font-size:14px}
    .detail{color:#91a39a;font-size:12.5px;margin-top:3px}
    .advice{color:#ffd479;font-size:12.5px;margin-top:5px}
    footer{max-width:880px;margin:38px auto 0;color:#638071;font-size:12px;border-top:1px solid #1e2b25;padding-top:18px}
    a{color:#55e5a1}
    code{background:#16211e;padding:2px 6px;border-radius:5px;font-size:12.5px}
  </style>
</head>
<body>
<main>
  <h1>BuildWise · test de la base de données</h1>
  <p class="sub">Page de diagnostic du backend PHP. Elle n'écrit rien de définitif : tous les essais sont annulés.</p>

  <div class="verdict <?= $failed === 0 ? 'ok' : 'bad' ?>">
    <?= $failed === 0 ? '✓ Tout fonctionne.' : '✗ ' . $failed . ' test(s) en échec sur ' . count($checks) . '.' ?>
    <p><?= $failed === 0 ? 'Tu peux ouvrir le site et l\'utiliser avec MySQL.' : 'Corrige les lignes rouges ci-dessous, puis recharge cette page.' ?></p>
  </div>

  <?php
  $groups = [];
  foreach ($checks as $check) {
      $groups[$check['group']][] = $check;
  }
  foreach ($groups as $group => $items): ?>
    <h2><?= e($group) ?></h2>
    <?php foreach ($items as $item): ?>
      <div class="row">
        <div class="mark <?= $item['ok'] ? 'ok' : 'bad' ?>"><?= $item['ok'] ? '✓' : '✗' ?></div>
        <div>
          <div class="label"><?= e($item['label']) ?></div>
          <?php if ($item['detail'] !== ''): ?><div class="detail"><?= e($item['detail']) ?></div><?php endif; ?>
          <?php if ($item['advice'] !== ''): ?><div class="advice">→ <?= e($item['advice']) ?></div><?php endif; ?>
        </div>
      </div>
    <?php endforeach; ?>
  <?php endforeach; ?>

  <footer>
    Fichiers concernés : <code>backend/config.php</code> (identifiants),
    <code>backend/helpers.php</code> (outils communs),
    <code>database/buildwise.sql</code> (structure et catalogue).
    <br>Réglages lus : host <code><?= e(DB_HOST) ?></code>, port <code><?= e(DB_PORT) ?></code>, base <code><?= e(DB_NAME) ?></code>, utilisateur <code><?= e(DB_USER) ?></code>, devise <code><?= e(DB_CURRENCY) ?></code>.
    <br><a href="../index.html">Retour à BuildWise</a> · <a href="check.php?format=json">Bilan en JSON</a>
  </footer>
</main>
</body>
</html>
