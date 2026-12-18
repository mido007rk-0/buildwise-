<?php
/**
 * auth.php — Le verrou des écritures.
 *
 * POURQUOI CE FICHIER EXISTE
 *   Tant que le site restait dans XAMPP, personne d'autre que toi n'y avait
 *   accès : l'administration n'avait donc pas de mot de passe. Publié sur
 *   Internet, ce serait different : chaque visiteur pourrait effacer tes prix.
 *   Cette feuille dit donc au serveur : « lire, tout le monde peut ; écrire,
 *   seulement moi ».
 *
 * CE QUI EST PROTÉGÉ
 *   POST, PUT et DELETE sur tous les fichiers de backend/, SAUF la création
 *   d'une configuration depuis le site public (configurations.php en POST),
 *   qui reste ouverte : c'est la fonction « Enregistrer mon PC » du visiteur.
 *
 * LES DEUX CONTRÔLES D'UNE ÉCRITURE
 *   1. La session : le navigateur doit prouver qu'il s'est connecté
 *      (cookie `buildwise_admin`, signé par PHP, jamais lisible en clair).
 *   2. Le jeton CSRF : une page d'un autre site ne doit pas pouvoir faire
 *      écrire ton navigateur sans que tu le veuilles. Le jeton est envoyé
 *      dans l'en-tête `X-BuildWise-Csrf`.
 *
 * LE MOT DE PASSE
 *   Il n'est écrit nulle part, pas même ici : voir admin-credentials.php.
 *
 * LES TENTATIVES RATÉES
 *   Cinq échecs = 300 secondes de pause. Le compte à rebours est tenu DEUX fois :
 *   dans la session (le comportement d'origine) et dans backend/state/, par
 *   adresse IP. Effacer son cookie ne remet donc plus le compteur à zéro.
 */

require_once __DIR__ . '/config.php';

/** Nom du cookie de session et clé qui dit « connecté » à l'intérieur. */
const ADMIN_COOKIE = 'buildwise_admin';
const ADMIN_FLAG   = 'buildwise_admin_ok';
const CSRF_KEY     = 'buildwise_csrf';
const ADMIN_IDLE_TIMEOUT = 1800; // 30 minutes sans activité

/** Combien de fois on peut se tromper avant une pause, et combien de temps. */
const MAX_FAILED   = 5;
const LOCK_SECONDS = 300;

/** Le poste de contrôle des tentatives ratées, par adresse IP (voir plus bas). */
function throttle_file(): string
{
    return __DIR__ . '/state/login-throttle.json';
}

/**
 * Le navigateur arrive-t-il bien par HTTPS ?
 *
 * Chez toi, Apache répond `HTTPS = on`. Sur un hébergeur mutualisé, la
 * decryption TLS s'arrête souvent au répartiteur de charge : c'est alors
 * l'en-tête `X-Forwarded-Proto` qui dit la vérité, et `$_SERVER['HTTPS']`
 * reste vide. Les deux sont donc consultés.
 */
function request_is_https(): bool
{
    $https = $_SERVER['HTTPS'] ?? '';
    if (is_string($https) && $https !== '' && strtolower($https) !== 'off') {
        return true;
    }

    return strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https';
}

/** Ouvre la session PHP une seule fois, avec des cookies bien réglés. */
function admin_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }

    // Un identifiant de session inventé par le visiteur est rejeté : sans ça,
    // on pourrait faire accepter au serveur un `PHPSESSID` préparé à l'avance.
    ini_set('session.use_strict_mode', '1');
    // L'identifiant ne circule jamais dans l'URL.
    ini_set('session.use_only_cookies', '1');

    session_set_cookie_params([
        'lifetime' => 0,          // le cookie meurt quand on ferme le navigateur
        'path'     => '/',
        'httponly' => true,       // le JavaScript des autres ne peut pas le lire
        'samesite' => 'Lax',      // ne part pas sur les sites étrangers
        'secure'   => request_is_https(), // en HTTPS sur l'hébergeur, comme en local
    ]);
    session_name(ADMIN_COOKIE);
    session_start();
}

/** L'empreinte attendue : variable d'environnement sinon le fichier. */
function admin_hash(): string
{
    $fromEnv = env('BUILDWISE_ADMIN_HASH', '');
    if ($fromEnv !== '') {
        return $fromEnv;
    }

    $file = __DIR__ . '/admin-credentials.php';
    if (!is_readable($file)) {
        return '';
    }

    require_once $file;

    return defined('BUILDWISE_ADMIN_HASH') ? BUILDWISE_ADMIN_HASH : '';
}

/** Le navigateur a-t-il déjà montré le mot de passe ? */
function is_admin(): bool
{
    admin_session();

    if (empty($_SESSION[ADMIN_FLAG])) {
        return false;
    }

    $lastActivity = (int) ($_SESSION['buildwise_admin_last_activity'] ?? 0);
    if ($lastActivity <= 0 || $lastActivity < time() - ADMIN_IDLE_TIMEOUT) {
        $_SESSION = [];
        session_regenerate_id(true);
        return false;
    }

    $_SESSION['buildwise_admin_last_activity'] = time();

    return true;
}

/**
 * Compte les mots de passe ratés PAR ADRESSE IP, pas seulement par cookie.
 *
 * Pourquoi : le compteur de session seul se jette avec un simple
 * « navigation privée ». Un attaquant qui change de cookie à chaque tentative ne
 * serait donc jamais bloqué. Le registre ne garde que l'empreinte SHA-256 de
 * l'adresse et deux nombres — jamais un mot de passe, jamais l'IP en clair.
 *
 * Le stockage est nécessaire à la connexion administrateur : si le dossier
 * n'est pas inscriptible (hébergement restrictif, `open_basedir`), la connexion
 * est temporairement refusée plutôt que de désactiver le verrou anti-bruteforce.
 *
 * Le fichier vit dans backend/state/, que le .htaccess refuse au navigateur.
 */
function throttle_key(): string
{
    return hash('sha256', 'buildwise|' . ($_SERVER['REMOTE_ADDR'] ?? 'adresse inconnue'));
}

/**
 * Ouvre le registre en verrou exclusif.
 * @return array{0:resource,1:array}|null null si le registre n'est pas disponible
 */
function throttle_open(): ?array
{
    $file = throttle_file();
    $dir  = dirname($file);

    if (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir)) {
        return null;
    }
    if (!is_writable($dir)) {
        return null;
    }

    $handle = @fopen($file, 'c+b');
    if ($handle === false || !flock($handle, LOCK_EX)) {
        if (is_resource($handle)) {
            fclose($handle);
        }
        return null;
    }

    rewind($handle);
    $state = json_decode((string) stream_get_contents($handle), true);

    return [$handle, is_array($state) ? $state : []];
}

/** Réécrit le registre, relâche le verrou et ferme le fichier. */
function throttle_write($handle, array $state): void
{
    rewind($handle);
    ftruncate($handle, 0);
    fwrite($handle, json_encode($state, JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT));
    fflush($handle);
    flock($handle, LOCK_UN);
    fclose($handle);
}

/**
 * Oublie les adresses silencieuses depuis un quart d'heure.
 * Une adresse reste dans le registre tant que son blocage court, ou tant
 * qu'elle a essayé il y a moins de 15 minutes.
 */
function throttle_prune(array $state): array
{
    foreach ($state as $stored => $entry) {
        if (!is_array($entry)) {
            unset($state[$stored]);
            continue;
        }

        $until = (int) ($entry['until'] ?? 0);
        $last  = (int) ($entry['at'] ?? 0);

        if ($until < time() && $last < time() - 900) {
            unset($state[$stored]);
        }
    }

    return $state;
}

/**
 * Cette adresse est-elle en pause ?
 * Retourne les secondes restantes, 0 si libre, -1 si le stockage est indisponible.
 * Une indisponibilité ne doit pas désactiver silencieusement le verrou anti-bruteforce.
 */
function throttle_wait(): int
{
    $opened = throttle_open();
    if ($opened === null) {
        return -1;
    }

    [$handle, $state] = $opened;
    $state = throttle_prune($state);
    $entry = $state[throttle_key()] ?? [];
    $until = is_array($entry) ? (int) ($entry['until'] ?? 0) : 0;
    flock($handle, LOCK_UN);
    fclose($handle);

    return $until > time() ? $until - time() : 0;
}

/**
 * Marque un échec pour cette adresse.
 * @return int les secondes de pause déclenchées par ce raté (0 si aucune)
 */
function throttle_fail(): int
{
    $opened = throttle_open();
    if ($opened === null) {
        return 0;
    }

    [$handle, $state] = $opened;
    $state = throttle_prune($state);
    $key   = throttle_key();
    $entry = $state[$key] ?? [];
    $fails = (is_array($entry) ? (int) ($entry['fails'] ?? 0) : 0) + 1;

    $state[$key] = ['fails' => $fails, 'until' => 0, 'at' => time()];
    $blocks      = 0;

    if ($fails >= MAX_FAILED) {
        $state[$key] = ['fails' => 0, 'until' => time() + LOCK_SECONDS, 'at' => time()];
        $blocks      = LOCK_SECONDS;
    }

    throttle_write($handle, throttle_prune($state));

    return $blocks;
}

/** Un mot de passe correct remet le compteur de cette adresse à zéro. */
function throttle_reset(): void
{
    $opened = throttle_open();
    if ($opened === null) {
        return;
    }

    [$handle, $state] = $opened;
    $state = throttle_prune($state);
    unset($state[throttle_key()]);
    throttle_write($handle, $state);
}

/**
 * Vérifie le mot de passe. Retourne false si c'est faux ou si l'on attend.
 * `$secondsLeft` reçoit le temps de pause restant, pour le message.
 */
function admin_login(string $password, int &$secondsLeft = 0): bool
{
    admin_session();

    $secondsLeft = 0;
    $blocked     = (int) ($_SESSION['buildwise_block_until'] ?? 0);

    if ($blocked > time()) {
        $secondsLeft = $blocked - time();
        return false;
    }

    // Deuxième verrou, indépendant du cookie cette fois. Si le registre
    // persistant est indisponible, on refuse temporairement la connexion :
    // retomber sur la seule session permettrait de contourner le verrou en
    // renouvelant le cookie à chaque tentative.
    $ipWait = throttle_wait();
    if ($ipWait < 0) {
        send_error(
            'Connexion administrateur temporairement indisponible.',
            503,
            'Le stockage anti-tentatives est indisponible. Réessaie lorsque le serveur pourra écrire dans backend/state/.'
        );
    }
    if ($ipWait > $secondsLeft) {
        $secondsLeft = $ipWait;
        return false;
    }

    $hash = admin_hash();

    // Sans empreinte enregistrée, on refuse tout : mieux vaut une porte
    // fermée qu'une porte grande ouverte à cause d'un fichier oublié.
    if ($hash === '' || !password_verify($password, $hash)) {
        $fails = (int) ($_SESSION['buildwise_fails'] ?? 0) + 1;
        $_SESSION['buildwise_fails'] = $fails;

        if ($fails >= MAX_FAILED) {
            $_SESSION['buildwise_block_until'] = time() + LOCK_SECONDS;
            $_SESSION['buildwise_fails']       = 0;
            $secondsLeft = LOCK_SECONDS;
        }

        $ipWait = throttle_fail();
        if ($ipWait > $secondsLeft) {
            $secondsLeft = $ipWait;
        }

        return false;
    }

    // Réussite : on repart de zéro et on change d'identifiant de session.
    throttle_reset();
    session_regenerate_id(true);
    $_SESSION[ADMIN_FLAG] = true;
    $_SESSION['buildwise_admin_last_activity'] = time();
    unset($_SESSION['buildwise_fails'], $_SESSION['buildwise_block_until']);

    // Un jeton neuf pour cette session connectée.
    $_SESSION[CSRF_KEY] = bin2hex(random_bytes(32));

    return true;
}

/** Oublie la connexion de ce navigateur. */
function admin_logout(): void
{
    admin_session();
    $_SESSION = [];

    if (ini_get('session.use_cookies')) {
        // Le cookie ne s'efface que si l'on redonne les mêmes réglages
        // (path, httponly, samesite, secure) que ceux posés à l'ouverture.
        setcookie(ADMIN_COOKIE, '', [
            'expires'  => time() - 3600,
            'path'     => '/',
            'httponly' => true,
            'samesite' => 'Lax',
            'secure'   => request_is_https(),
        ]);
    }

    session_destroy();
}

/** Le jeton CSRF de la session, créé si besoin. */
function csrf_token(): string
{
    admin_session();

    if (empty($_SESSION[CSRF_KEY])) {
        $_SESSION[CSRF_KEY] = bin2hex(random_bytes(32));
    }

    return $_SESSION[CSRF_KEY];
}

/** Le jeton reçu est-il bien celui de cette session ? */
function csrf_ok(string $token): bool
{
    admin_session();

    return $token !== ''
        && !empty($_SESSION[CSRF_KEY])
        && hash_equals($_SESSION[CSRF_KEY], $token);
}

/**
 * Une écriture publique vient-elle bien de CE site ?
 *
 * `require_admin_write()` laisse passer quelques méthodes sans mot de passe
 * (le bouton « Enregistrer mon PC » du visiteur). Ouverte, une écriture l'est
 * donc aussi à la page d'un autre site, qui ferait soumettre le navigateur à
 * l'insu de son propriétaire : c'est exactement le Cross-Site Request Forgery.
 *
 * Trois preuves, une suffit :
 *   1. session admin connectée + jeton CSRF valide — le cas de l'admin ;
 *   2. en-tête `Origin` dont l'adresse complète (nom + port) est celle du site ;
 *   3. à défaut, `Referer` avec la même comparaison.
 *
 * Un navigateur envoie `Origin` sur TOUT écriture — fetch, XHR et formulaire
 * expédiés depuis une autre page portent l'origine de cette page. La faille
 * qu'on ferme est donc bien celle du CSRF : une écriture venue d'ailleurs est
 * refusée sans rien demander au JavaScript.
 *
 * Une requête qui n'apporte NI `Origin` NI `Referer` est refusée (fail closed).
 * Les écritures publiques du site passent par fetch() depuis la page BuildWise :
 * les navigateurs modernes fournissent l'origine pour une requête POST. Un
 * client automatisé sans origine ne bénéficie donc pas d'une exception implicite.
 *
 * Le port compte : `localhost:8123` n'est pas `localhost`, et une origine
 * différente est une origine différente, même sur le même nom.
 */
function require_same_origin(): void
{
    if (is_admin() && csrf_ok((string) ($_SERVER['HTTP_X_BUILDWISE_CSRF'] ?? ''))) {
        return;
    }

    $ici  = strtolower((string) ($_SERVER['HTTP_HOST'] ?? ''));
    $vue  = false;
    $preuve = false;

    foreach (['HTTP_ORIGIN', 'HTTP_REFERER'] as $entete) {
        $recu = trim((string) ($_SERVER[$entete] ?? ''));

        if ($recu === '') {
            continue;
        }

        $vue = true;

        // `Origin: null` (iframe sandboxé, data:) n'est jamais ce site : refusé.
        $nom  = strtolower((string) (parse_url($recu, PHP_URL_HOST) ?? ''));
        $port = parse_url($recu, PHP_URL_PORT);

        if ($nom === '') {
            continue;
        }

        $la = $nom . ($port ? ':' . $port : '');

        if ($ici !== '' && $la === $ici) {
            $preuve = true;
            break;
        }
    }

    if ($preuve) {
        return;
    }

    send_error(
        'Origine absente ou étrangère : écriture refusée.',
        403,
        'Recharge BuildWise et réessaie depuis son adresse officielle. Les écritures sans preuve d’origine sont bloquées pour éviter les requêtes CSRF.'
    );
}

/**
 * Arrête la requête si une écriture arrive sans administrateur connecté.
 *
 * @param string[] $public méthodes qui restent ouvertes au visiteur
 *                         (ex. ['POST'] pour enregistrer une configuration).
 */
function require_admin_write(array $public = []): void
{
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

    // Lire n'est jamais protégé : la page d'accueil du cours reste publique.
    if (in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) {
        return;
    }

    // Écrire sans mot de passe est possible, mais seulement depuis ce site.
    if (in_array($method, $public, true)) {
        require_same_origin();
        return;
    }

    if (!is_admin()) {
        send_error(
            'Mot de passe administrateur demandé.',
            401,
            'Ouvre admin.html, connecte-toi, puis recommence. Les visiteurs, eux, ne peuvent que lire.',
        );
    }

    if (!csrf_ok((string) ($_SERVER['HTTP_X_BUILDWISE_CSRF'] ?? ''))) {
        send_error(
            'Jeton de sécurité absent ou périmé.',
            403,
            'Rafraîchis la page admin.html (F5) pour recharger le jeton, puis réessaie.',
        );
    }
}

/**
 * check.php sert à diagnostiquer une installation : il affiche des
 * informations techniques (versions, utilisateur MySQL). On ne le montre
 * donc qu'à toi, depuis ton ordinateur ou une session connectée.
 */
function guard_local_diagnostic(): void
{
    $address = $_SERVER['REMOTE_ADDR'] ?? '';
    $local   = in_array($address, ['127.0.0.1', '::1', 'localhost'], true);

    if ($local || is_admin()) {
        return;
    }

    send_error(
        'Diagnostic réservé à l\'ordinateur de l\'administrateur.',
        403,
        'Cette page indique des informations techniques sur ton installation. Connecte-toi dans admin.html pour la consulter à distance.',
    );
}
