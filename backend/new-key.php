<?php
/**
 * new-key.php — Fabrique la ligne à coller dans backend/env.php pour le chiffrement.
 *
 * Usage (chez toi, dans XAMPP) :
 *   1. Ouvre http://localhost/BuildWise-MySQL/backend/new-key.php
 *   2. Copie la ligne `define('BUILDWISE_CRYPTO_KEY', '…');` qu'il affiche
 *      et écris-la dans backend/env.php (créé depuis backend/env.example.php).
 *   3. Garde UNE COPIE DE LA CLÉ HORS DU SITE, par exemple dans un trousseau :
 *      sans elle, les configurations chiffrées sont définitivement illisibles.
 *   4. Lance la migration des anciennes lignes : backend/crypto-migrate.php
 *      (d'abord sans option pour voir ce qui serait fait, puis --apply).
 *
 * La clé est tirée de `random_bytes(32)`, la source aléatoire de PHP, branchée
 * sur le générateur du système. Elle n'est jamais écrite sur le disque par cette
 * page, jamais envoyée au JavaScript, et jamais copiée dans un journal.
 *
 * La page n'accepte que ton ordinateur local ou une session déjà connectée, sinon
 * n'importe qui pourrait s'en servir pour lire tes secrets.
 */

require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/crypto.php';

guard_local_diagnostic();

$mode   = isset($_GET['format']) && $_GET['format'] === 'txt';
$status = crypto_status();
?>
<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="robots" content="noindex, nofollow">
  <title>Nouvelle clé de chiffrement — BuildWise</title>
  <style>
    body { font-family: system-ui, sans-serif; background:#10141c; color:#e8ecf4; max-width:46rem; margin:3rem auto; padding:0 1.2rem; line-height:1.55; }
    h1 { font-size:1.35rem; letter-spacing:-.01em; }
    code { display:block; background:#161c28; border:1px solid #2b3548; border-radius:.5rem; padding:.8rem; word-break:break-all; font-size:.82rem; }
    .warn { color:#ffb3b3; } .ok { color:#8ff0b5; } .hint { color:#9aa6bd; font-size:.85rem; }
    a { color:#9ab4ff; }
  </style>
</head>
<body>
<?php
if ($mode) {
    // Version texte brut, pour copier sans mise en forme ni log d'Apache.
    header('Content-Type: text/plain; charset=utf-8');
    echo "Copie cette ligne dans backend/env.php :\n\n";
    echo "define('BUILDWISE_CRYPTO_KEY', '" . base64_encode(random_bytes(32)) . "');\n";
    exit;
}
?>
  <h1>Fabriquer une clé de chiffrement (AES-256-GCM)</h1>

  <?php if ($status['pret']): ?>
    <p class="ok">État actuel : une clé est déjà réglée (<?= htmlspecialchars($status['cle'], ENT_QUOTES) ?>),
      l'algorithme <?= htmlspecialchars($status['algorithme'], ENT_QUOTES) ?> est disponible.</p>
    <p class="hint">Si tu changes la clé maintenant, les données déjà chiffrées ne se reliront plus :
      fais d'abord une rotation propre avec <code style="display:inline;padding:.1rem .35rem">backend/crypto-migrate.php</code>.</p>
  <?php elseif ($status['raison'] !== ''): ?>
    <p class="warn">État actuel : le chiffrement n'est pas actif. <?= htmlspecialchars($status['raison'], ENT_QUOTES) ?></p>
  <?php endif; ?>

  <p class="hint">Clique pour obtenir une clé toute neuve (la page l'affiche une seule fois, elle ne la stocke pas) :</p>
  <p><a href="?format=txt">→ Fabriquer une clé (texte brut)</a> — puis reviens ici pour la procédure.</p>

  <h2 style="font-size:1rem;margin-top:2rem">Ce qu'il faut faire de la clé</h2>
  <ol class="hint">
    <li>Copier la ligne <code style="display:inline;padding:.1rem .35rem">define('BUILDWISE_CRYPTO_KEY', '…');</code>
      dans <code style="display:inline;padding:.1rem .35rem">backend/env.php</code>. Ce fichier n'est pas dans
      GitHub et Apache le refuse : la clé ne sort pas de ton ordinateur.</li>
    <li>Noter la même clé AILLEURS (trousseau de mots de passe, carnet). <b>Perdre la clé = perdre les
      configurations chiffrées</b> : personne, pas même le code, ne peut la reconstituer.</li>
    <li>Chiffrer les lignes déjà en base :
      <code style="display:inline;padding:.1rem .35rem">php backend/crypto-migrate.php</code> pour voir,
      puis avec <code style="display:inline;padding:.1rem .35rem">--apply</code> pour faire.</li>
    <li>Vérifier : <a href="check.php" style="color:#9ab4ff">backend/check.php</a>, groupe « Chiffrement des données ».</li>
  </ol>

  <p class="warn">Ne colle jamais cette clé dans un fichier du dépôt, dans le JavaScript, ni dans un ticket GitHub.</p>
</body>
</html>
