/* BuildWise frontend bundle.
 * Generated from the classic scripts below in their original load order.
 * Keep the source files separate for maintenance; this file is the production entry.
 */
/* ===== Original: assets/js/api.js ===== */
/**
 * api.js — Le seul endroit du site qui parle au backend PHP.
 *
 * Le JavaScript n'a jamais accès à MySQL : il envoie une requête HTTP à un
 * fichier de backend/, qui lui répond en JSON. C'est ce qui protège le mot de
 * passe de la base : il reste dans backend/config.php, sur ton ordinateur.
 *
 * Quatre fonctions suffisent pour tout le site :
 *   API.get('components.php', {category:'gpu'})
 *   API.post('prices.php', {component_id:14, price:98500, source:'Boutique X', verified_at:'2026-11-10'})
 *   API.put('prices.php', {id:3, price:96000, ...})   → rectifier une saisie
 *   API.del('configurations.php', {id:3})
 */

const API = {
  /** Dossier des fichiers PHP, relatif à index.html. */
  base: 'backend/',

  /**
   * Jeton de sécurité reçu de backend/login.php. Il accompagne chaque écriture
   * (POST, PUT, DELETE) pour prouver que la demande vient bien de cette page.
   * Le site public, qui ne fait que lire, n'en a jamais besoin.
   */
  csrf: null,
  signedIn: null,

  /**
   * Construit une URL avec ses paramètres d'URL.
   * URLSearchParams encode correctement les accents et les espaces
   * (« Cyberpunk 2077 » devient Cyberpunk+2077), utile pour les filtres.
   */
  url(path, params) {
    const clean = String(path).replace(/^\/+/, '');
    const url = new URL(this.base + clean, window.location.href);
    const query = new URLSearchParams();

    Object.entries(params || {}).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        query.set(key, value);
      }
    });

    const text = query.toString();
    if (text) url.search = text;
    return url;
  },

  /**
   * Appel bas niveau : envoie la requête, lit le JSON, transforme les erreurs
   * en un seul objet { message, hint } que les pages savent afficher.
   */
  async request(path, { method = 'GET', params = null, body = null } = {}) {
    // Cas très fréquent en débutant : double-clic sur index.html.
    // En file://, aucune requête PHP n'est possible : on l'explique tout de suite.
    if (window.location.protocol === 'file:') {
      throw this.problem(
        "Le site est ouvert en fichier local, sans serveur PHP.",
        "Ouvre http://localhost/BuildWise-MySQL/ dans ton navigateur, Apache et MySQL étant démarrés dans XAMPP. Les étapes sont dans README.md."
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);

    let response;
    try {
      response = await fetch(this.url(path, params), {
        method,
        // Le cookie de session part tout seul ; le jeton, lui, voyage en
        // en-tête : c'est ce qui bloque les écrites venues d'un autre site.
        headers: {
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(method === 'GET' || !this.csrf ? {} : { 'X-BuildWise-Csrf': this.csrf }),
        },
        credentials: 'same-origin',
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch (error) {
      clearTimeout(timer);
      throw this.problem(
        error.name === 'AbortError'
          ? 'Le serveur PHP met trop de temps à répondre.'
          : 'Impossible de joindre le backend PHP.',
        (window.location.hostname === 'buildwise.wasmer.app' ? 'Sur Wasmer, ouvre https://buildwise.wasmer.app/backend/health.php et transmets le résultat.' : 'Vérifie que Apache et MySQL sont démarrés dans XAMPP, puis ouvre backend/check.php.')
      );
    }
    clearTimeout(timer);

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw this.problem(
        'Le serveur a répondu sans JSON (' + response.status + ').',
        (window.location.hostname === 'buildwise.wasmer.app' ? 'Sur Wasmer, ouvre https://buildwise.wasmer.app/backend/health.php et transmets le résultat.' : 'PHP est probablement absent ou un fichier de backend/ affiche une erreur. Ouvre backend/check.php.')
      );
    }

    if (!response.ok || payload.ok !== true) {
      throw this.problem(
        (payload.error && payload.error.message) || 'Le backend a refusé la requête (' + response.status + ').',
        (payload.error && payload.error.hint) || ''
      );
    }

    // On renvoie { data, meta } tels que fabriqués par le PHP.
    return payload;
  },

  /** Fabrique une erreur homogène, avec un conseil d'action pour l'utilisateur. */
  problem(message, hint) {
    const error = new Error(message);
    error.hint = hint || '';
    error.name = 'BuildWiseApiError';
    return error;
  },

  get(path, params) {
    return this.request(path, { method: 'GET', params });
  },

  post(path, body) {
    return this.request(path, { method: 'POST', body });
  },

  /** Rectifie une ligne déjà enregistrée (prix, mesure de FPS). */
  put(path, body) {
    return this.request(path, { method: 'PUT', body });
  },

  del(path, params) {
    return this.request(path, { method: 'DELETE', params });
  },

  /* ------------------------------------------------------------------ *
   * Mot de passe administrateur (trois appels, tous vers login.php)
   *
   * Le site public n'utilise aucune de ces fonctions : il ne fait que lire,
   * et la lecture est ouverte à tout le monde. admin.html, lui, s'en sert
   * pour obtenir le jeton qui accompagne chaque écriture.
   * ------------------------------------------------------------------ */

  /** « Suis-je déjà connecté ? » + le jeton de sécurité de cette session. */
  async authStatus() {
    const answer = await this.get('login.php');
    this.csrf = answer.data.csrf || null;
    this.signedIn = answer.data.signedIn === true;
    return answer.data;
  },

  /** Envoie le mot de passe à PHP, puis mémorise le nouveau jeton. */
  async login(password) {
    const answer = await this.post('login.php', { action: 'login', password });
    this.csrf = answer.data.csrf || null;
    this.signedIn = answer.data.signedIn === true;
    return answer.data;
  },

  async logout() {
    const answer = await this.post('login.php', { action: 'logout' });
    this.csrf = null;
    this.signedIn = false;
    return answer.data;
  },
};

;
/* ===== Original: assets/js/catalog.js ===== */
/**
 * catalog.js — Le catalogue qui venait du JavaScript, lu depuis MySQL.
 *
 * Dans la version d'origine, les 32 composants étaient écrits à la main dans
 * BuildWise.html. Ils vivent maintenant dans la table `components`, et ce
 * fichier les met en cache pour que les pages restent rapides.
 *
 * Ce qui reste du JavaScript, volontairement :
 *   labels, order, games, uses, doctorFlows.
 * Ce ne sont pas des données métier : ce sont des mots d'interface (les
 * libellés des familles, l'ordre d'affichage, les familles de problèmes du
 * PC Doctor). Les stocker en base n'apporterait rien et rendrait la
 * maintenance plus difficile pour un débutant.
 */

/** Les familles de composants, dans l'ordre métier du PC Builder. */
const order = ['cpu', 'gpu', 'board', 'ram', 'storage', 'psu', 'case', 'cooler'];

/** Libellés affichés dans l'interface. */
const labels = {
  cpu: 'Processeur', gpu: 'Carte graphique', board: 'Carte mère', ram: 'Mémoire RAM',
  storage: 'Stockage', psu: 'Alimentation', case: 'Boîtier', cooler: 'Refroidissement',
};

/** Jeux proposés par défaut. Les jeux déjà mesurés en base s'ajoutent à cette liste. */
const defaultGames = ['Valorant', 'Counter-Strike 2', 'Fortnite', 'GTA V', 'Cyberpunk 2077', 'Warzone', 'Minecraft', 'Autre jeu'];

/** Usages proposés. La valeur envoyée en base est l'id (colonne `usage`). */
const uses = [
  { id: 'gaming', name: 'Gaming' }, { id: 'code', name: 'Programmation' },
  { id: 'video', name: 'Montage vidéo' }, { id: '3d', name: 'Modélisation 3D' },
  { id: 'office', name: 'Bureautique' },
];

/** Arborescence du PC Doctor : textes d'aide, pas des données de base. */
const doctorFlows = {
  fps: { name: 'Baisse de FPS', questions: ['Le problème apparaît-il dans un seul jeu ?', 'Les pilotes graphiques ont-ils été mis à jour récemment ?'], steps: ['Fermer les programmes gourmands et relever l’utilisation CPU/GPU/RAM dans le gestionnaire des tâches.', 'Vérifier les températures avec un logiciel de surveillance fiable.', 'Comparer les paramètres graphiques et la résolution avant/après la baisse.', 'Tester le jeu avec les overlays désactivés.'] },
  slow: { name: 'PC lent', questions: ['Le ralentissement concerne-t-il tout Windows ?', 'Le disque système est-il presque plein ?'], steps: ['Ouvrir le gestionnaire des tâches et vérifier l’usage du disque et de la RAM.', 'Vérifier l’espace libre du disque système.', 'Désactiver uniquement les applications de démarrage non essentielles.', 'Lancer une analyse de sécurité avec l’outil intégré au système.'] },
  heat: { name: 'Surchauffe', questions: ['Les ventilateurs tournent-ils normalement ?', 'Le PC s’éteint-il pendant une charge élevée ?'], steps: ['Arrêter les tests lourds si les températures sont anormalement élevées.', 'Nettoyer les grilles sans ouvrir l’alimentation électrique.', 'Vérifier la circulation d’air et l’absence d’obstruction.', 'Faire contrôler la fixation du refroidisseur si le problème persiste.'] },
  boot: { name: 'Problème de démarrage', questions: ['Les ventilateurs ou voyants s’allument-ils ?', 'Un message d’erreur s’affiche-t-il ?'], steps: ['Contrôler la prise, le câble et l’interrupteur du bloc d’alimentation.', 'Débrancher les accessoires USB non essentiels puis réessayer.', 'Noter les bips, voyants de diagnostic ou messages affichés.', 'Éviter toute intervention interne sous tension ; contacter un technicien si nécessaire.'] },
  noise: { name: 'Bruit inhabituel', questions: ['Le bruit vient-il d’un ventilateur ?', 'Se produit-il seulement sous charge ?'], steps: ['Sauvegarder les données si le bruit provient d’un disque dur mécanique.', 'Éteindre l’ordinateur et contrôler les obstructions visibles.', 'Localiser le bruit sans toucher aux pièces mobiles.', 'Faire examiner tout cliquetis électrique ou bruit du bloc d’alimentation.'] },
  wifi: { name: 'Connexion Wi-Fi', questions: ['D’autres appareils ont-ils le même souci ?', 'Le problème concerne-t-il un seul réseau ?'], steps: ['Redémarrer l’adaptateur réseau et le routeur si possible.', 'Tester un autre appareil sur le même réseau.', 'Mettre à jour le pilote depuis le constructeur.', 'Comparer 2,4 GHz et 5 GHz suivant portée et interférences.'] },
  crash: { name: 'Plantages et instabilité', questions: ['Une erreur ou un code apparaît-il ?', 'Le problème a-t-il commencé après une mise à jour matérielle ?'], steps: ['Noter le message exact et les conditions du plantage.', 'Sauvegarder les fichiers importants.', 'Revenir aux réglages de fréquence d’origine en cas d’overclocking.', 'Tester progressivement RAM et stockage avec des outils reconnus.'] },
};

/**
 * Le catalogue, sous la même forme que l'ancienne version :
 *   catalog.cpu  →  [{ id:1, slug:'r5-5600', name:'…', socket:'AM4', tier:2, price:null }, …]
 *
 * Les champs techniques (socket, ramType, tier, gb, watts) sont sortis du
 * JSON `specifications` et posés à plat sur l'objet. C'est ce qui permet au
 * Compatibility Checker de rester écrit exactement comme avant.
 */
const catalog = { cpu: [], gpu: [], board: [], ram: [], storage: [], psu: [], case: [], cooler: [] };

/** Accès rapide par slug et par id numérique. */
const bySlug = {};
const byId = {};

const DB = {
  /** 'chargement' | 'pret' | 'hors-ligne' — sert à la pastille d'état. */
  status: 'chargement',
  error: null,
  /** Compteurs renvoyés par components.php?action=summary. */
  totals: {},
  /** Derniers prix connus, par slug. */
  prices: {},
  /** Configurations stockées dans MySQL. */
  configurations: [],
  configurationsError: '',
  /** Jeux déjà mesurés en base. */
  measuredGames: [],
  /** Petits caches pour ne pas rappeler PHP à chaque dessin d'écran. */
  statsCache: {},
  compatCache: {},
  historyCache: {},
  /** Message de la dernière lecture de compatibilité qui a échoué, ou ''. */
  compatError: '',

  /**
   * Charge tout ce dont les pages ont besoin dès l'ouverture du site.
   * Les quatre requêtes partent en même temps : c'est plus rapide, et une
   * seule brique en échec ne casse pas les autres.
   */
  async load() {
    this.status = 'chargement';
    this.error = null;

    const [components, summary, configurations, games] = await Promise.allSettled([
      API.get('components.php', { limit: 500 }),
      API.get('components.php', { action: 'summary' }),
      API.get('configurations.php'),
      API.get('benchmarks.php', { action: 'games' }),
    ]);

    // Sans composants, le site ne peut rien afficher : c'est l'erreur bloquante.
    if (components.status !== 'fulfilled') {
      this.status = 'hors-ligne';
      this.error = components.reason;
      return false;
    }

    // Une réponse HTTP 200 ne suffit pas : vérifie le JSON avant de remplir
    // le catalogue, sinon une réponse PHP inattendue laisse l'écran de démarrage.
    const rows = components.value?.data?.components;
    if (!Array.isArray(rows)) {
      this.status = 'hors-ligne';
      this.error = new Error('Le backend a répondu, mais la liste des composants est absente ou invalide.');
      return false;
    }

    try {
      this.fill(rows);
    } catch (error) {
      this.status = 'hors-ligne';
      this.error = new Error('Impossible de lire le catalogue : ' + (error?.message || 'réponse invalide'));
      return false;
    }

    if (summary.status === 'fulfilled' && summary.value?.data?.totals) {
      this.totals = summary.value.data.totals;
    }
    if (games.status === 'fulfilled' && Array.isArray(games.value?.data?.games)) {
      this.measuredGames = games.value.data.games.map((game) => game.name).filter(Boolean);
    }
    if (configurations.status === 'fulfilled' && Array.isArray(configurations.value?.data?.configurations)) {
      this.configurations = configurations.value.data.configurations;
      this.configurationsError = '';
    } else {
      this.configurations = [];
      this.configurationsError = configurations.status === 'rejected'
        ? configurations.reason?.message || 'Lecture des configurations impossible.'
        : 'Réponse des configurations invalide.';
    }

    this.status = 'pret';
    return true;
  },

  /** Range la réponse de MySQL dans `catalog`, `bySlug`, `byId` et `prices`. */
  fill(components) {
    order.forEach((type) => { catalog[type] = []; });
    Object.keys(bySlug).forEach((key) => delete bySlug[key]);
    Object.keys(byId).forEach((key) => delete byId[key]);
    this.prices = {};

    components.forEach((raw) => {
      const item = { ...raw, ...(raw.specifications || {}) };

      // `value` porte le slug, qui sert de référence dans les formulaires et
      // dans le localStorage, exactement comme l'ancien `id` du catalogue JS.
      item.value = raw.slug;

      if (catalog[item.category]) catalog[item.category].push(item);
      bySlug[item.slug] = item;
      byId[item.id] = item;

      // On ne garde que les prix réellement présents en base.
      if (item.price !== null && item.price !== undefined) {
        this.prices[item.slug] = {
          value: Number(item.price),
          currency: item.currency || 'DZD',
          source: item.priceSource,
          sourceUrl: item.priceSourceUrl,
          // La date affichée est celle de la vérification du prix ; la date
          // d'enregistrement en base ne sert que de secours.
          date: item.priceVerifiedAt || item.priceUpdatedAt,
        };
      }
    });
  },

  /**
   * Les mesures de FPS correspondant à un jeu + résolution + qualité.
   * C'est la source unique de la page FPS Range : vide en base, vide à l'écran.
   */
  async stats({ game, resolution, settings, category }) {
    const key = this.statsKey({ game, resolution, settings, category });
    if (this.statsCache[key]) return this.statsCache[key];

    const response = await API.get('benchmarks.php', {
      action: 'stats', game, resolution, graphics_settings: settings, category,
    });

    this.statsCache[key] = { stats: response.data.stats, meta: response.meta };
    return this.statsCache[key];
  },

  /** La clé qui identifie une demande de mesures, pour le cache et pour les vues. */
  statsKey({ game, resolution, settings, category }) {
    return [game, resolution, settings, category].join('|');
  },

  /** Résultat déjà reçu, ou null si la lecture n'est pas encore terminée. */
  cachedStats({ game, resolution, settings, category }) {
    return this.statsCache[this.statsKey({ game, resolution, settings, category })] ?? null;
  },

  /** Les constatations de compatibilité enregistrées entre plusieurs pièces. */
  async compatFor(ids) {
    const key = this.compatKey(ids);
    if (!key) return [];
    if (this.compatCache[key]) return this.compatCache[key];

    const response = await API.get('compatibility.php', { ids: key });
    this.compatCache[key] = response.data.records;
    return this.compatCache[key];
  },

  compatKey(ids) {
    return (ids || []).slice().sort((a, b) => a - b).join(',');
  },

  /** Constatations déjà reçues pour une liste de pièces, ou null. */
  cachedCompat(ids) {
    const key = this.compatKey(ids);
    return key ? (this.compatCache[key] ?? null) : [];
  },

  /** Tout l'historique des prix d'un composant (page admin). */
  async priceHistory(componentId) {
    if (this.historyCache[componentId]) return this.historyCache[componentId];
    const response = await API.get('prices.php', { component_id: componentId });
    this.historyCache[componentId] = response.data.prices;
    return response.data.prices;
  },

  /** Oublie un cache : à utiliser après une saisie, pour relire la valeur fraîche. */
  invalidate(kind, key) {
    if (kind === 'stats') this.statsCache = {};
    if (kind === 'compat') {
      this.compatCache = {};
      this.compatError = '';
    }
    if (kind === 'history') delete this.historyCache[key];
    if (kind === 'configurations') this.configurations = [];
  },

  /** Liste des jeux : celles du site + celles déjà mesurées, sans doublon. */
  games() {
    const merged = [...defaultGames];
    this.measuredGames.forEach((name) => {
      if (!merged.includes(name)) merged.push(name);
    });
    return merged;
  },

  /** Vrai seulement si au moins un prix existe en base. */
  hasPrices() {
    return Object.keys(this.prices).length > 0;
  },
};

/**
 * Retrouve un composant à partir de sa famille et de sa valeur de formulaire.
 *
 * La valeur peut être un slug ('r5-7600', comme dans l'ancienne version et
 * dans le localStorage du navigateur) ou un id numérique (14), donc les
 * configurations déjà enregistrées continuent de fonctionner sans migration.
 */
function part(type, ref) {
  if (ref === null || ref === undefined || ref === '') return null;

  const found = bySlug[ref] ?? byId[Number(ref)] ?? null;
  if (found) return found;

  // Dernier recours : la famille demandée, si on sait de quelle famille il s'agit.
  if (type && catalog[type]) {
    return catalog[type].find((item) => String(item.slug) === String(ref)) ?? null;
  }
  return null;
}

/** Prix en base pour une référence de composant, ou null si aucun prix connu. */
function databasePrice(ref) {
  const component = typeof ref === 'object' && ref !== null ? ref : part(null, ref);
  if (!component) return null;
  return DB.prices[component.slug] ?? null;
}

/** Formatage d'un montant : 98500 → « 98 500 DZD ». */
function formatDzd(n) {
  return Number(n).toLocaleString('fr-DZ') + ' DZD';
}

/** Une date de base (« 2026-11-10 17:02:11 ») lisible dans l'interface. */
function formatDate(value) {
  if (!value) return '';
  const date = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('fr-DZ', { day: '2-digit', month: 'short', year: 'numeric' });
}

;
/* ===== Original: assets/js/views.js ===== */
/**
 * views.js — Les 11 écrans de BuildWise.
 *
 * Chaque fonction retourne une chaîne de HTML, exactement comme dans la
 * version d'origine. Les classes et le squelette ne changent pas : c'est le
 * CSS de la version 2.0 qui dessine tout. Seules les valeurs affichées
 * viennent maintenant de MySQL, via DB et catalog.
 *
 * Règle reprise du projet d'origine, appliquée partout :
 *   un prix ou un FPS absent de la base reste affiché comme absent.
 */

/** Échappe le HTML : un nom de composant saisi en base ne peut pas casser la page. */
const safe = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * « 1 mesure » / « 3 mesures » : évite les « mesure(s) » difficiles à lire.
 * `one` et `many` portent le mot entier, accords compris.
 */
const plural = (n, one, many) => `${n} ${Number(n) === 1 ? one : many}`;

/**
 * Fabrique les <option> d'un menu déroulant.
 *
 * La valeur d'une option est, dans cet ordre :
 *   x.value → la référence du catalogue MySQL (le slug, 'r5-7600'),
 *   x.id    → un id simple ('60' pour 60 FPS, 'gaming' pour un usage),
 *   x       → une chaîne nue ('1080p').
 * C'est le slug qui est utilisé pour les composants, comme dans la version
 * d'origine : les configurations déjà enregistrées dans le navigateur
 * continuent de se retrouver dans les menus déroulants.
 */
const optionValue = (x) => x?.value ?? x?.id ?? x;

function options(list, selected) {
  return list.map((x) => `<option value="${safe(optionValue(x))}" ${String(selected) === String(optionValue(x)) ? 'selected' : ''}>${safe(x.name ?? x)}</option>`).join('');
}

const chooser = (items, value, field, attrs = '') => `<select data-field="${field}" ${attrs}>${options(items, value)}</select>`;
const input = (value, field, type = 'text', placeholder = '', attrs = '') => `<input type="${type}" value="${safe(value)}" placeholder="${safe(placeholder)}" data-field="${field}" ${attrs}/>`;

function panel(title, body, cls = '') {
  return `<section class="panel ${cls}"><div class="panel-title">${title}</div>${body}</section>`;
}

const buttonRoute = (r, label, cls = 'button primary') => `<button class="${cls}" data-route="${r}">${label} <span aria-hidden="true">↗</span></button>`;
const mini = (label, value, detail = '') => `<div class="metric"><span>${label}</span><strong>${value}</strong><small>${detail}</small></div>`;

/**
 * Pastille d'état de la base, en haut de chaque page.
 * Elle remplace l'ancienne mention « Mode local · pas de prix live », qui
 * n'était plus vraie dès lors que le site est branché sur MySQL.
 */
function databaseChip() {
  if (DB.status === 'chargement') {
    return `<div class="data-label db-loading"><span class="pulse"></span> Chargement depuis MySQL…</div>`;
  }

  if (DB.status === 'hors-ligne') {
    return `<div class="data-label db-offline"><span class="pulse"></span> Base MySQL hors ligne</div>`;
  }

  const priceCount = Object.keys(DB.prices).length;
  const text = priceCount > 0
    ? `Base MySQL · ${priceCount} prix sourcé${priceCount > 1 ? 's' : ''}`
    : `Base MySQL · ${DB.totals.components || 0} composants, aucun prix saisi`;

  return `<div class="data-label"><span class="pulse"></span> ${safe(text)}</div>`;
}

function appHeader(title, kicker, desc) {
  return `<div class="page-head"><div><div class="eyebrow">${kicker}</div><h1>${title}</h1><p>${desc}</p></div>${databaseChip()}</div>`;
}

/**
 * Bandeau de panne de base, affiché sur toutes les pages quand PHP ou MySQL
 * ne répond pas. Message clair, aucune donnée inventée pour masquer l'absence.
 */
function offlineBanner() {
  if (DB.status !== 'hors-ligne') return '';

  const message = String(DB.error?.message || 'erreur inconnue').replace(/\.+$/, '');
  const hint = String(DB.error?.hint || '').replace(/\.+$/, '');

  return `<div class="alert bad">
    <b>Base de données injoignable :</b> ${safe(message)}.
    ${hint ? `<span class="src">${safe(hint)}.</span>` : ''}
    <div class="db-links"><a href="backend/check.php">Ouvrir le diagnostic backend/check.php</a><button class="text-link" data-action="retry-db">Réessayer</button></div>
  </div>`;
}

/* --------------------------------------------------------------------- */
/*  Règles techniques — inchangées par rapport à la version d'origine.    */
/* --------------------------------------------------------------------- */

/**
 * Les 6 contrôles du Compatibility Checker.
 * Ils lisent `socket` et `ramType`, qui arrivent maintenant de la colonne
 * JSON `specifications` de MySQL, mise à plat par catalog.js.
 */
function checkBuild(build) {
  const cpu = part('cpu', build.parts.cpu);
  const board = part('board', build.parts.board);
  const ram = part('ram', build.parts.ram);
  const tests = [];

  if (cpu && board) tests.push({ title: 'Socket CPU / carte mère', state: cpu.socket === board.socket ? 'ok' : 'bad', detail: `CPU ${safe(cpu.socket)} · carte mère ${safe(board.socket)}. Validation indicative du socket ; BIOS à vérifier.` });
  else tests.push({ title: 'Socket CPU / carte mère', state: 'unknown', detail: 'CPU et carte mère à sélectionner.' });

  if (ram && board) tests.push({ title: 'Génération RAM / carte mère', state: ram.ramType === board.ramType ? 'ok' : 'bad', detail: `RAM ${safe(ram.ramType)} · carte mère ${safe(board.ramType)}. Fréquence, capacité max et QVL non vérifiées.` });
  else tests.push({ title: 'Génération RAM / carte mère', state: 'unknown', detail: 'RAM et carte mère à sélectionner.' });

  tests.push({ title: 'Carte graphique / boîtier', state: 'unknown', detail: 'Longueur exacte du GPU et dégagement intérieur du boîtier non renseignés.' });
  tests.push({ title: 'Alimentation / composants', state: 'unknown', detail: 'Puissance système, qualité du bloc et connecteurs non vérifiés. La puissance nominale seule ne suffit pas.' });
  tests.push({ title: 'Refroidissement / CPU', state: 'unknown', detail: 'Montage sur socket, hauteur ou radiateur et capacité thermique à confirmer chez le fabricant.' });
  tests.push({ title: 'Connectiques et dimensions', state: 'unknown', detail: 'Ports, format de carte, emplacements M.2 et câblage à contrôler sur les fiches fabricant.' });

  return tests;
}

/** Total des prix affichés dans le formulaire (base + saisies manuelles). */
function total(build) {
  const nums = order.map((k) => Number(build.prices?.[k]));
  const count = order.filter((k) => build.prices?.[k] !== '' && build.prices?.[k] != null && Number.isFinite(Number(build.prices[k])) && Number(build.prices[k]) >= 0).length;

  return {
    value: nums.reduce((a, n) => a + (Number.isFinite(n) && n >= 0 ? n : 0), 0),
    count,
    complete: count === order.length,
  };
}

/** Combien des prix du formulaire viennent réellement de la base. */
function priceOrigins(build) {
  let fromDatabase = 0;
  let manual = 0;

  order.forEach((key) => {
    const value = build.prices?.[key];
    if (value === '' || value === null || value === undefined || !Number.isFinite(Number(value))) return;
    if (build.priceOrigin?.[key] === 'manuel') manual += 1;
    else fromDatabase += 1;
  });

  return { fromDatabase, manual, declared: fromDatabase + manual };
}

/** Une petite ligne de provenance : « 98 500 DZD · Boutique · vérifié le 10 nov. 2026 ». */
function priceSourceLine(price) {
  if (!price) return '';
  const parts = [`<b>${formatDzd(price.value)}</b>`];
  if (price.source) parts.push(safe(price.source));
  if (price.date) parts.push(`vérifié le ${formatDate(price.date)}`);
  if (price.sourceUrl) parts.push(`<a href="${safe(price.sourceUrl)}" target="_blank" rel="noopener noreferrer">voir la source</a>`);
  return `<span class="src">${parts.join(' · ')}</span>`;
}

/**
 * Une ligne du catalogue sans marque enregistrée désigne une famille
 * (« SSD NVMe 1 To », « Alimentation 650 W ») et non un produit vendu tel quel :
 * aucun prix vérifié ne peut lui être rattaché honnêtement.
 */
function needsExactModel(component) {
  return Boolean(component) && !component.brand;
}

/* --------------------------------------------------------------------- */

/* Les écrans sont chargés dans index.html après ce fichier. */

;
/* ===== Original: assets/js/views-main.js ===== */
/** Écrans BuildWise — fonctions extraites de views.js sans changer leur logique. */

/*  1 / Accueil                                                            */
/* --------------------------------------------------------------------- */

function home() {
  const saved = state.saved.length;
  const inDatabase = DB.configurations.length;
  const checked = checkBuild(state.build);
  const priceCount = Object.keys(DB.prices).length;

  return `${offlineBanner()}
  <div class="hero">
    <div class="hero-glow"></div>
    <div class="hero-copy">
      <div class="hero-pill"><span class="pulse"></span> BUILDWISE 2.0 <span class="line">/</span> ALGERIA EDITION</div>
      <h1>Build smarter.<br/><em>Game better.</em></h1>
      <p>Construis, compare et améliore ton PC avec une seule plateforme. Des conseils clairs, des contrôles de compatibilité transparents et un budget en dinars algériens.</p>
      <div class="hero-actions">${buttonRoute('builder', 'Créer ma configuration')}${buttonRoute('goal', 'Trouver mon PC idéal', 'button subtle')}</div>
      <div class="hero-foot"><span>◉ Conçu pour l’Algérie</span><span>◇ Analyse explicable</span><span>↗ Base MySQL locale</span></div>
    </div>
    <div class="hero-visual">
      <div class="pc-illustration">
        <div class="pc-top"><span>BUILDWISE / SYSTEM 01</span><span>● ● ●</span></div>
        <div class="pc-window">
          <div class="fan f1">✳</div><div class="fan f2">✳</div>
          <div class="gpu-line"></div><div class="core-block">BW</div>
          <div class="circuit">│ ━ ┃ ─ │ ━ ┃</div>
        </div>
        <div class="pc-bottom"><span>POWERED BY SMART CHOICES</span><span class="green">● ONLINE</span></div>
      </div>
      <div class="float-tag">✓ Compatibility insights</div>
    </div>
  </div>

  <div class="metrics">
    ${mini('COMPOSANTS EN BASE', String(DB.totals.components || catalog.cpu.length + catalog.gpu.length || '—'), 'Table components')}
    ${mini('PRIX SOURCÉS', String(priceCount), priceCount ? 'Table component_prices' : 'Aucun : saisis-les dans admin.html')}
    ${mini('MESURES DE FPS', String(DB.totals.benchmarks || 0), DB.totals.benchmarks ? 'Table benchmarks' : 'Aucune mesure en base')}
    ${mini('DEVISE', DB.totals.currency || 'DZD', `${saved} configuration${saved > 1 ? 's' : ''} dans ce navigateur, ${inDatabase} en base`)}
  </div>

  <div class="section-header">
    <div><div class="eyebrow">TOOLKIT</div><h2>Tout pour ton prochain PC</h2></div>
    <span>Choisis un outil pour commencer ↘</span>
  </div>
  <div class="feature-grid">${[
    ['builder', '▣', 'PC Builder', 'Assemble une configuration et suis tes dépenses en DZD.'],
    ['compare', '⇄', 'SmartPrice', 'Compare des configurations avec les données disponibles.'],
    ['compat', '◇', 'Compatibility Checker', 'Vérifie les correspondances techniques connues.'],
    ['doctor', '✚', 'PC Doctor', 'Résous les problèmes courants étape par étape.'],
    ['goal', '◎', 'GoalMatch', 'Définis tes objectifs et découvre une orientation matérielle.'],
    ['resolution', '▤', 'Resolution Advisor', 'Choisis entre 1080p, 1440p et 4K.'],
  ].map(([r, ic, title, desc]) => `<button class="feature-card" data-route="${r}"><div class="feature-icon">${ic}</div><h3>${title}</h3><p>${desc}</p><span class="feature-link">Explorer ↗</span></button>`).join('')}</div>

  <div class="why">
    <div><div class="eyebrow">POURQUOI BUILDWISE ?</div><h2>La transparence avant les chiffres.</h2>
    <p>Pas de fausses offres algériennes, pas de pourcentages de bottleneck inventés et pas de FPS sortis de nulle part. Lorsque les données manquent, BuildWise l’indique.</p></div>
    <div class="why-points">
      <div>01 <b>Budget local</b><span>Prix en dinars algériens, avec leur source</span></div>
      <div>02 <b>Conseils utiles</b><span>Règles expliquées, pas de verdict opaque</span></div>
      <div>03 <b>Respect des sources</b><span>Un statut inconnu reste inconnu</span></div>
    </div>
  </div>

  ${DB.status === 'pret' ? `<div class="db-links"><a href="admin.html">Gérer les prix et les mesures (admin.html)</a><a href="backend/check.php">Diagnostic de la base</a></div>` : ''}`;
}

/* --------------------------------------------------------------------- */
/*  2 / PC Builder                                                         */
/* --------------------------------------------------------------------- */

function builder() {
  const b = state.build;
  const t = total(b);
  const origins = priceOrigins(b);
  const tests = checkBuild(b);
  const errors = tests.filter((x) => x.state === 'bad').length;

  const rows = order.map((key, index) => {
    // Le filtre de marque (toutes marques / AMD / Intel) fonctionnait déjà.
    const filtered = (key === 'cpu' && b.cpuBrand !== 'all' ? catalog[key].filter((x) => x.brand === b.cpuBrand)
      : key === 'gpu' && b.gpuBrand !== 'all' ? catalog[key].filter((x) => x.brand === b.gpuBrand)
      : catalog[key]);

    const selected = part(key, b.parts[key]);
    const price = databasePrice(b.parts[key]);
    const manual = b.priceOrigin?.[key] === 'manuel';

    // Une seule ligne de provenance, pour ne pas contredire le montant affiché.
    const source = manual
      ? `<span class="src">Montant saisi à la main, non vérifié en base.${price ? ` Prix connu en base pour cette pièce : ${formatDzd(price.value)}.` : ' Aucun prix en base pour cette pièce.'}</span>`
      : price
        ? priceSourceLine(price)
        : selected
          ? `<span class="src">${needsExactModel(selected)
            ? 'Prix non renseigné : cette ligne du catalogue n’a pas encore de marque ni de modèle précis.'
            : 'Prix non renseigné : aucun prix vérifié en base pour ce composant.'}</span>`
          : '';

    return `<div class="part-row">
      <div class="part-index">${String(index + 1).padStart(2, '0')}</div>
      <div class="part-select">
        <label>${labels[key]}</label>
        ${chooser([{ id: '', name: '— Non sélectionné —' }, ...filtered], b.parts[key], 'part.' + key)}
      </div>
      <div class="part-price">
        <label>Prix · DZD</label>
        ${input(b.prices[key] ?? '', 'price.' + key, 'number', 'Non renseigné', 'min="0"')}
        ${source}
      </div>
    </div>`;
  }).join('');

  return `${appHeader('PC Builder', 'BUILD / 01', 'Compose ta configuration. Les prix viennent de la base MySQL quand ils existent ; tu peux aussi en saisir un à la main.')}
  ${offlineBanner()}
  <div class="two-col">
    <div class="stack">
      ${panel('01 / Ton objectif', `<div class="form-grid">
        <label>Nom de la configuration${input(b.name, 'build.name')}</label>
        <label>Budget maximal (DZD)${input(b.budget, 'build.budget', 'number', '', 'min="0"')}</label>
        <label>Utilisation${chooser(uses, b.use, 'build.use')}</label>
        <label>Résolution${chooser(['1080p', '1440p', '4K'], b.resolution, 'build.resolution')}</label>
        <label>Jeu principal${chooser(DB.games(), b.game, 'build.game')}</label>
        <label>Préférence processeur${chooser([{ id: 'all', name: 'Toutes marques' }, { id: 'AMD', name: 'AMD' }, { id: 'Intel', name: 'Intel' }], b.cpuBrand, 'build.cpuBrand')}</label>
        <label>Préférence GPU${chooser([{ id: 'all', name: 'Toutes marques' }, { id: 'NVIDIA', name: 'NVIDIA' }, { id: 'AMD', name: 'AMD' }], b.gpuBrand, 'build.gpuBrand')}</label>
      </div>`)}

      ${panel('02 / Composants', `<div class="parts-list">${rows}</div>
        <p class="hint">Catalogue lu dans la table <b>components</b> de MySQL. Les noms marquant une famille (« type », « modèle à préciser »), vérifie le modèle exact avant achat. Pour ajouter une pièce, passe par admin.html.</p>`)}
    </div>

    <div class="stack sticky-stack">
      ${panel('Récapitulatif', `
        <div class="summary-number">${formatDzd(t.value)}</div>
        <p class="hint">${t.count} / ${order.length} prix renseignés · ${t.complete ? 'Total entièrement renseigné' : 'Total partiel, ne représente pas le coût complet'}</p>
        ${t.count ? `<span class="src">${origins.fromDatabase} prix venant de la base · ${plural(origins.manual, 'montant saisi à la main', 'montants saisis à la main')}</span>` : ''}
        <div class="budget-track"><span style="width:${b.budget > 0 ? Math.min(t.value / Number(b.budget) * 100, 100) : 0}%"></span></div>
        <div class="summary-split"><span>Budget cible</span><b>${formatDzd(Number(b.budget) || 0)}</b></div>
        <div class="summary-split"><span>Écart sur prix affichés</span><b class="${t.value > Number(b.budget) ? 'red' : 'green'}">${formatDzd((Number(b.budget) || 0) - t.value)}</b></div>
        ${errors ? `<div class="alert bad">${plural(errors, 'incompatibilité de référence détectée', 'incompatibilités de référence détectées')}.</div>` : `<div class="alert muted">Les contrôles incomplets restent à vérifier.</div>`}
        <div class="button-stack">
          <button class="button primary full" data-action="save-build" ${DB.status === 'hors-ligne' ? 'disabled' : ''}>Enregistrer cette configuration ↗</button>
          <button class="button outline full" data-action="export">Exporter les données JSON</button>
        </div>
        ${DB.status === 'hors-ligne' ? '<p class="hint">Enregistrement en base indisponible : le backend PHP ne répond pas.</p>' : ''}`)}

      ${panel('Contrôles rapides', `<div class="checks">${tests.slice(0, 3).map((x) => `<div><span class="dot ${x.state}"></span>${x.title}<strong>${x.state === 'ok' ? 'Indicatif OK' : x.state === 'bad' ? 'Conflit' : 'À vérifier'}</strong></div>`).join('')}</div>
        <button class="text-link" data-route="compat">Ouvrir le Compatibility Checker ↗</button>`)}

      ${panel('Guide du choix', `<p class="body-muted">${b.use === 'gaming' ? 'En jeu, le GPU influence souvent fortement la fluidité et la résolution possible.' : b.use === 'video' || b.use === '3d' ? 'Pour les projets lourds, mémoire, CPU, GPU et stockage doivent être évalués ensemble.' : b.use === 'code' ? 'Privilégie une RAM adaptée à tes outils, un SSD et un processeur capable de tenir tes charges.' : 'Un SSD, suffisamment de RAM et une plateforme fiable priment sur une carte graphique coûteuse.'}</p>
        <p class="hint">${DB.hasPrices() ? 'Les prix affichés viennent de la table component_prices, avec leur source et leur date.' : 'Aucun prix en base : saisis-les dans admin.html pour que le total devienne réel.'}</p>`)}
  </div>`;
}

/* --------------------------------------------------------------------- */

;
/* ===== Original: assets/js/views-compare.js ===== */
/** Écrans BuildWise — fonctions extraites de views.js sans changer leur logique. */

/*  3 / SmartPrice                                                         */
/* --------------------------------------------------------------------- */

/**
 * Les configurations comparables : celles de MySQL ET celles déjà stockées
 * dans le navigateur par l'ancienne version. Rien n'est supprimé.
 */
function comparableConfigurations() {
  const fromDatabase = DB.configurations.map((config) => ({
    key: 'db-' + config.id,
    source: 'base',
    id: config.id,
    name: config.name,
    createdAt: config.createdAt,
    // `parts` est reconstruit par famille pour réutiliser les mêmes affichages.
    parts: Object.fromEntries((config.components || []).map((item) => [item.category, item.slug])),
    prices: Object.fromEntries((config.components || []).map((item) => [item.category, item.price])),
  }));

  const fromBrowser = state.saved.map((config) => ({
    key: 'local-' + config.id,
    source: 'local',
    id: config.id,
    name: config.name,
    createdAt: null,
    parts: config.parts,
    prices: config.prices,
  }));

  return [...fromDatabase, ...fromBrowser];
}

/**
 * Prépare les cellules d'une configuration pour le tableau SmartPrice.
 * Le rendu reste identique ; le calcul est fait une seule fois par configuration.
 */
function comparisonCells(config) {
  return order.map((key) => {
    const component = part(key, config.parts[key]);
    const price = config.prices?.[key];
    const hasPrice = price !== '' && price !== null && price !== undefined && Number.isFinite(Number(price));

    return `<div>${safe(component?.name || 'Non sélectionné')}${hasPrice
      ? `<span class="src">${formatDzd(Number(price))}</span>`
      : '<span class="src">Prix non renseigné</span>'}</div>`;
  });
}

/** Calcule le total connu sans présenter un prix manquant comme un coût réel. */
function comparisonTotal(config) {
  return order.reduce((sum, key) => sum + (Number(config.prices?.[key]) >= 0 ? Number(config.prices[key]) : 0), 0);
}

/** Indique si les huit familles de composants possèdent un prix renseigné. */
function hasCompleteComparisonPrices(config) {
  return order.every((key) => config.prices?.[key] !== '' && config.prices?.[key] != null);
}

/**
 * Cherche une mesure commune aux deux GPU dans le cache.
 * Seules les mesures présentes dans le même jeu, la même résolution et la
 * même qualité sont comparées.
 */
function commonGpuBenchmark(gpuA, gpuB) {
  if (!gpuA || !gpuB || gpuA.slug === gpuB.slug) return null;

  const entries = Object.values(DB.statsCache)
    .filter((entry) => entry && entry.stats && entry.stats.length);

  for (const entry of entries) {
    const bySlug = Object.fromEntries(entry.stats.map((stat) => [stat.slug, stat]));
    const statA = bySlug[gpuA.slug];
    const statB = bySlug[gpuB.slug];

    if (statA && statB) {
      return {
        game: entry.meta.game,
        resolution: entry.meta.resolution,
        settings: entry.meta.settings,
        a: statA.avgFps,
        b: statB.avgFps,
        measures: statA.measures + statB.measures,
      };
    }
  }

  return null;
}

/**
 * État vide de SmartPrice : séparé du calcul de comparaison pour garder
 * le contrôleur compare() court et facile à relire.
 */
function comparisonEmptyState() {
  return `${appHeader('SmartPrice', 'ANALYSE / 02', 'Compare tes configurations sauvegardées. Aucune performance chiffrée n’est déduite sans benchmark.')}
  ${offlineBanner()}
  ${panel('Deux configurations requises', `<div class="empty">
    <div class="empty-icon">⇄</div>
    <h3>Enregistre au moins deux configurations</h3>
    <p>Crée tes configurations dans PC Builder pour les comparer ici. Elles sont stockées dans la table <b>configurations</b> et dans ton navigateur.</p>
    ${DB.status === 'hors-ligne' ? '<p>La base est injoignable : enregistre au moins deux configurations locales pour comparer.</p>' : ''}
    ${buttonRoute('builder', 'Ouvrir PC Builder')}
  </div>`)}`;
}

/** Construit l'écran SmartPrice à partir des deux configurations choisies. */
function comparisonPage(arr, a, b) {
  const cellsA = comparisonCells(a);
  const cellsB = comparisonCells(b);
  const totalA = comparisonTotal(a);
  const totalB = comparisonTotal(b);
  const completeA = hasCompleteComparisonPrices(a);
  const completeB = hasCompleteComparisonPrices(b);
  const gpuA = part('gpu', a.parts.gpu);
  const gpuB = part('gpu', b.parts.gpu);
  const measuredDifference = commonGpuBenchmark(gpuA, gpuB);

  return `${appHeader('SmartPrice', 'ANALYSE / 02', 'Compare tes configurations sauvegardées. Aucune performance chiffrée n’est déduite sans benchmark.')}
  ${offlineBanner()}
  ${panel('Sélection des configurations', `<div class="form-grid">
    <label>Configuration A${chooser(arr.map((x) => ({ id: x.key, name: `${x.name} (${x.source === 'base' ? 'base' : 'navigateur'})` })), a?.key, 'cmpA')}</label>
    <label>Configuration B${chooser(arr.map((x) => ({ id: x.key, name: `${x.name} (${x.source === 'base' ? 'base' : 'navigateur'})` })), b?.key, 'cmpB')}</label>
  </div>`)}
  
  <div class="compare-table">
    <div class="compare-heading"><span>COMPOSANT</span><strong>${safe(a?.name)}</strong><strong>${safe(b?.name)}</strong></div>
    ${order.map((key, index) => `<div class="compare-line"><span>${labels[key]}</span>${cellsA[index]}${cellsB[index]}</div>`).join('')}
    <div class="compare-line total-line"><span>Coût ${a.source === 'base' ? 'en base' : 'renseigné'}</span><strong>${formatDzd(totalA)} ${completeA ? '' : '(partiel)'}</strong><strong>${formatDzd(totalB)} ${completeB ? '' : '(partiel)'}</strong></div>
  </div>

  ${panel('Lecture intelligente', `<div class="advice-list">
    <div><b>Rapport performances / prix</b><p>${measuredDifference && completeA && completeB
      ? `Calculable uniquement pour ${safe(measuredDifference.game)} en ${safe(measuredDifference.resolution)} (${safe(measuredDifference.settings)}) : ${measuredDifference.a} FPS contre ${measuredDifference.b} FPS mesurés en base, pour un coût de ${formatDzd(totalA)} contre ${formatDzd(totalB)}.`
      : 'Non calculable sans benchmarks sourcés dans la table benchmarks et prix complets dans les deux configurations.'}</p></div>
    <div><b>Comparaison technique</b><p>Tu peux voir précisément quels composants diffèrent ; les écarts de FPS ne sont pas inférés à partir de simples noms.${measuredDifference ? ` Seule mesure commune trouvée : ${safe(measuredDifference.game)}, ${plural(measuredDifference.measures, 'mesure en base', 'mesures en base')}.` : ' Aucune mesure commune aux deux cartes graphiques n\'est encore en base.'}</p></div>
    <div><b>Meilleur choix</b><p>${completeA && completeB
      ? `La configuration la moins chère sur la base des montants connus est ${safe(totalA <= totalB ? a.name : b.name)}. Cela ne prouve pas qu’elle est la plus performante.`
      : 'Renseigne les huit prix dans chaque configuration (en base ou à la main) pour comparer les coûts complets.'}</p></div>
  </div>`)}`;
}

/** Contrôleur : sélectionne les deux configurations puis délègue le rendu. */
function compare() {
  const arr = comparableConfigurations();
  if (arr.length < 2) return comparisonEmptyState();

  const a = arr.find((x) => x.key === state.cmpA) || arr[0];
  const b = arr.find((x) => x.key === state.cmpB) || arr[1];
  return comparisonPage(arr, a, b);
}

/* --------------------------------------------------------------------- */
/*  4 / Upgrade Path                                                       */
/* --------------------------------------------------------------------- */

;
/* ===== Original: assets/js/views-upgrade.js ===== */
/** Écran Upgrade Path séparé de SmartPrice. */

function upgrade() {
  const b = state.build;
  const ram = part('ram', b.parts.ram);
  const disk = part('storage', b.parts.storage);
  const budget = Number(state.upgradeBudget) || 0;

  /**
   * Pour une famille, les pièces réellement tarifées en base, de la moins
   * chère à la plus chère. Une famille sans prix renvoie une liste vide,
   * ce que l'écran affiche honnêtement comme « aucun prix connu ».
   */
  const pricedOptions = (type) => catalog[type]
    .map((item) => ({ item, price: DB.prices[item.slug] }))
    .filter((entry) => entry.price)
    .sort((x, y) => x.price.value - y.price.value);

  const gpuOptions = pricedOptions('gpu');
  const ramOptions = pricedOptions('ram');
  const storageOptions = pricedOptions('storage');

  const affordable = (options, excludeSlug) => options
    .filter((entry) => entry.item.slug !== excludeSlug)
    .find((entry) => entry.price.value <= budget);

  const listing = (title, entries, excludeSlug, note) => {
    if (entries.length === 0) {
      return `<div class="advice-card"><span>${title}</span><h3>Aucun prix en base</h3><p>Impossible de dire ce qu'un upgrade coûterait : la table <b>component_prices</b> ne contient encore aucun prix pour cette famille.</p><small>${note}</small></div>`;
    }

    const best = affordable(entries, excludeSlug);
    const lines = entries.slice(0, 3).map((entry) => `<div class="summary-split"><span>${safe(entry.item.name)}</span><b class="${entry.price.value <= budget ? 'green' : 'red'}">${formatDzd(entry.price.value)}</b></div>`).join('');

    return `<div class="advice-card"><span>${title}</span><h3>${best ? 'Une option tient dans le budget' : 'Rien sous ce budget'}</h3>
      ${lines}
      <small>${best ? `Moins chère option disponible en base : ${safe(best.item.name)} à ${formatDzd(best.price.value)} · ${safe(best.price.source || 'source non précisée')}.` : `Le budget déclaré (${formatDzd(budget)}) reste sous le prix le plus bas connu (${formatDzd(entries[0].price.value)}).`} ${note}</small></div>`;
  };

  return `${appHeader('Upgrade Path', 'ÉVOLUTION / 03', 'Évalue les améliorations possibles à partir de ta configuration actuelle.')}
  ${offlineBanner()}
  ${panel('Ta machine actuelle', `<p class="body-muted">L’analyse utilise les composants du PC Builder. Mets-les à jour avant de lancer des pistes d’amélioration.</p>
    <div class="form-grid">
      <label>Budget d’upgrade (DZD)${input(state.upgradeBudget, 'upgradeBudget', 'number', '', 'min="0"')}</label>
      <label>Usage souhaité${chooser(uses, b.use, 'build.use')}</label>
    </div>
    <button class="button outline" data-route="builder">Modifier mes composants ↗</button>`)}

  <div class="section-header"><h2>Pistes d’amélioration</h2><span>Conseils qualitatifs — coûts et compatibilité à confirmer</span></div>
  <div class="advice-cards">${[
    ['01', 'Mémoire vive', ram?.gb < 32 ? 'Passer à 32 Go peut aider pour multitâche, montage et certaines charges créatives.' : 'Ta capacité RAM actuelle est déjà adaptée à de nombreux usages.', 'Vérifier type, emplacements et capacité max de la carte mère.'],
    ['02', 'Stockage', disk?.slug === 'ssd-500' ? 'Un SSD plus spacieux peut améliorer le confort si ton disque est saturé.' : 'Conserver ton SSD si sa capacité, sa santé et ses débits te conviennent.', 'Vérifier les ports disponibles et le format du SSD.'],
    ['03', 'Carte graphique', 'Pour une résolution supérieure ou des jeux plus lourds, comparer des GPU avec benchmarks du même jeu.', 'Vérifier espace boîtier, puissance et connecteurs de l’alimentation.'],
    ['04', 'Processeur', 'Le gain dépend des applications ; une mise à niveau peut imposer carte mère et RAM.', 'Vérifier socket, BIOS, refroidissement et coût de plateforme.'],
  ].map(([n, title, detail, warning]) => `<div class="advice-card"><span>${n}</span><h3>${title}</h3><p>${detail}</p><small>À contrôler : ${warning}</small></div>`).join('')}</div>

  <div class="section-header"><h2>Ce que la base sait des prix</h2><span>Budget d'upgrade : ${formatDzd(budget)}</span></div>
  <div class="advice-cards">
    ${listing('GPU', gpuOptions, b.parts.gpu, 'Le gain réel dépend des mesures de FPS, pas du prix.')}
    ${listing('RAM', ramOptions, b.parts.ram, 'Garde le socket et la génération de ta carte mère.')}
    ${listing('STOCKAGE', storageOptions, b.parts.storage, 'Vérifie la place disponible sur la carte mère.')}
  </div>

  <div class="alert muted">Budget déclaré : ${formatDzd(budget)}. ${DB.hasPrices() ? 'Les montants ci-dessus viennent de la table component_prices, avec leur source.' : 'Sans prix locaux vérifiés, BuildWise ne peut pas affirmer qu’un upgrade est achetable dans cette limite.'}</div>`;
}

/* --------------------------------------------------------------------- */

;
/* ===== Original: assets/js/views-performance.js ===== */
/** Écrans BuildWise — fonctions extraites de views.js sans changer leur logique. */

/*  5 / FPS Range                                                          */
/* --------------------------------------------------------------------- */

/**
 * Le processeur derrière une moyenne de FPS.
 * Une moyenne peut mélanger des mesures relevées avec des processeurs
 * différents : le dire évite de laisser croire que toutes les mesures ont le
 * même contexte. Rien ici n'est calculé à partir des FPS : c'est un comptage
 * de lignes de la table benchmarks, renvoyé par l'action stats.
 */
function contextLine(stat) {
  if (stat.pairedParts > 1) {
    return `<p class="body-muted">${plural(stat.measures, 'Mesure', 'Mesures')} relevées avec ${plural(stat.pairedParts, 'processeur différent', 'processeurs différents')} : la moyenne mélange donc des contextes de test différents. Chaque mesure garde la pièce associée à son test, visible dans <a href="admin.html">l'administration</a>.</p>`;
  }
  if (stat.pairedParts === 1) {
    return '<p class="body-muted">Toutes ces mesures ont été relevées avec le même processeur.</p>';
  }
  return '<p class="body-muted">Aucune de ces mesures n\'indique le processeur utilisé pendant le test.</p>';
}

function fps() {
  const b = state.build;
  const conditions = { game: b.game, resolution: b.resolution, settings: state.fpsQuality || 'high', category: 'gpu' };

  // Le premier dessin de l'écran déclenche la lecture en base ; les suivants
  // relisent le cache, sans rappeler PHP inutilement.
  requestBenchmarkStats(conditions);

  const loaded = DB.cachedStats(conditions);
  const gpu = part('gpu', b.parts.gpu);
  const settings = conditions.settings;
  const stats = loaded?.stats ?? [];
  const selectedStat = gpu ? stats.find((s) => s.slug === gpu.slug) : null;

  const table = `<div class="measure-table">
    <div class="measure-head"><span>CARTE GRAPHIQUE</span><span>FPS MOYEN</span><span>MIN / MAX</span><span>MESURES</span><span>SOURCE</span></div>
    ${stats.map((s) => `<div class="measure-row">
      <span>${safe(s.component)}${s.brand ? ` <small class="src">${safe(s.brand)}</small>` : ''}</span>
      <b>${s.avgFps}</b>
      <span>${s.minFps} / ${s.maxFps}</span>
      <span>${s.measures}</span>
      <span class="src">${formatDate(s.lastMeasure)}</span>
    </div>`).join('')}
  </div>`;

  const result = () => {
    if (!loaded) {
      return `<div class="no-data"><div class="no-data-badge">…</div><h2>Lecture des mesures en cours</h2><p>BuildWise demande les benchmarks enregistrés pour ${safe(b.game)} en ${safe(b.resolution)}, qualité ${safe(settings)}.</p></div>`;
    }

    if (stats.length === 0) {
      return `<div class="no-data">
        <div class="no-data-badge">— FPS</div>
        <h2>Estimation non disponible</h2>
        <p>${safe(loaded.meta.emptyMessage || 'Aucune mesure qualifiée avec source, configuration complète et conditions de test correspondant à cette sélection n’est enregistrée dans cette version.')}</p>
        <div class="data-chip">SOURCE : TABLE BENCHMARKS</div>
        <div class="data-chip">MESURES POUR CE JEU : ${DB.totals.benchmarks || 0}</div>
        <div class="db-links"><a href="admin.html">Ajouter une mesure réelle</a></div>
      </div>`;
    }

    const headline = selectedStat
      ? `<div class="fps-big">${selectedStat.avgFps}</div>
         <p class="body-muted">FPS moyens mesurés pour <b>${safe(gpu.name)}</b> sur ${safe(b.game)} en ${safe(b.resolution)}, qualité ${safe(settings)} — ${plural(selectedStat.measures, 'mesure en base', 'mesures en base')}, entre ${selectedStat.minFps} et ${selectedStat.maxFps} FPS.</p>
         ${contextLine(selectedStat)}`
      : `<p class="body-muted">Ce jeu a des mesures en base, mais aucune ne concerne la carte graphique sélectionnée (${safe(gpu ? gpu.name : 'aucune carte sélectionnée')}). Choisis-en une autre ou ajoute une mesure.</p>`;

    return `${panel('Conditions de test et résultat', headline)}${panel(`Autres cartes mesurées · ${safe(b.game)} · ${safe(b.resolution)} · ${safe(settings)}`, table)}`;
  };

  return `${appHeader('FPS Range', 'PERFORMANCE / 04', 'Un estimateur responsable affiche des mesures sourcées ou indique qu’il manque des données.')}
  ${offlineBanner()}
  ${panel('Conditions de test demandées', `<div class="form-grid">
    <label>Processeur${chooser(catalog.cpu, b.parts.cpu, 'part.cpu')}</label>
    <label>Carte graphique${chooser(catalog.gpu, b.parts.gpu, 'part.gpu')}</label>
    <label>Mémoire${chooser(catalog.ram, b.parts.ram, 'part.ram')}</label>
    <label>Jeu${chooser(DB.games(), b.game, 'build.game')}</label>
    <label>Résolution${chooser(['1080p', '1440p', '4K'], b.resolution, 'build.resolution')}</label>
    <label>Qualité${chooser([{ id: 'low', name: 'Faible' }, { id: 'medium', name: 'Moyenne' }, { id: 'high', name: 'Élevée' }, { id: 'ultra', name: 'Ultra' }], settings, 'fpsQuality')}</label>
  </div>`)}
  ${result()}`;
}

/* --------------------------------------------------------------------- */
/*  6 / Bottleneck — qualitatif, comme dans la version d'origine           */
/* --------------------------------------------------------------------- */

function bottleneck() {
  const b = state.build;
  const ram = part('ram', b.parts.ram);

  return `${appHeader('Bottleneck Explainer', 'ANALYSE / 05', 'Comprends les limitations possibles sans faux pourcentages.')}
  ${offlineBanner()}
  ${panel('Contexte', `<div class="form-grid">
    <label>Processeur${chooser(catalog.cpu, b.parts.cpu, 'part.cpu')}</label>
    <label>Carte graphique${chooser(catalog.gpu, b.parts.gpu, 'part.gpu')}</label>
    <label>RAM${chooser(catalog.ram, b.parts.ram, 'part.ram')}</label>
    <label>Utilisation${chooser(uses, b.use, 'build.use')}</label>
    <label>Résolution${chooser(['1080p', '1440p', '4K'], b.resolution, 'build.resolution')}</label>
  </div>`)}
  <div class="advice-cards">${[
    ['CPU', 'Peut limiter les fréquences d’images élevées, certaines simulations et tâches fortement dépendantes du processeur.'],
    ['GPU', b.resolution === '4K' ? 'À 4K, la charge graphique est souvent importante ; vérifie benchmarks et mémoire vidéo du jeu.' : 'Selon les détails graphiques du jeu, le GPU peut être le facteur limitant.'],
    ['RAM', ram?.gb < 32 ? '16 Go peuvent devenir contraignants pour certaines applications lourdes et le multitâche.' : 'La quantité de RAM déclarée offre une marge pour de nombreux usages, sans garantir l’absence de saturation.'],
    ['STOCKAGE', 'Un SSD peut accélérer les chargements, mais n’augmente pas automatiquement les FPS moyens.'],
  ].map(([name, p]) => `<div class="advice-card"><div class="eyebrow">${name}</div><p>${p}</p></div>`).join('')}</div>
  <div class="alert muted">Un véritable diagnostic nécessite mesures d’utilisation CPU/GPU, températures, RAM, disque et test de charge sur l’application concernée.</div>`;
}

/* --------------------------------------------------------------------- */
/*  7 / PC Doctor — aucune donnée de base nécessaire                      */
/* --------------------------------------------------------------------- */

function doctor() {
  const f = doctorFlows[state.problem] || doctorFlows.fps;

  return `${appHeader('PC Doctor', 'SUPPORT / 06', 'Un diagnostic guidé, avec des étapes simples et sans manipulation électrique dangereuse.')}
  ${offlineBanner()}
  ${panel('Quel est ton problème ?', `<div class="issue-grid">${Object.entries(doctorFlows).map(([id, x]) => `<button class="issue ${id === state.problem ? 'selected' : ''}" data-problem="${id}">${id === state.problem ? '<span class="pulse"></span>' : '<span>○</span>'}${x.name}</button>`).join('')}</div>`)}
  <div class="diagnostic">
    <div class="diag-top"><span>DIAGNOSTIC GUIDÉ</span><span>Étape ${Math.min(state.diagStep + 1, f.questions.length + 1)} / ${f.questions.length + 1}</span></div>
    ${state.diagStep < f.questions.length
      ? `<h2>${f.questions[state.diagStep]}</h2><p>Note la réponse pour la suite du diagnostic. Les conseils sont conservateurs même si tu ne connais pas la réponse.</p>
         <div class="answer-row"><button class="button outline" data-action="diag-next">Oui</button><button class="button outline" data-action="diag-next">Non</button><button class="button subtle" data-action="diag-next">Je ne sais pas</button></div>`
      : `<h2>Plan de vérification</h2><ol class="steps">${f.steps.map((x) => `<li>${x}</li>`).join('')}</ol>
         <div class="alert muted">Si tu constates de la fumée, une odeur de brûlé ou des étincelles : arrête et débranche le PC, puis consulte un professionnel.</div>
         <button class="button primary" data-action="diag-reset">Recommencer le diagnostic ↻</button>`}
  </div>`;
}

/* --------------------------------------------------------------------- */

;
/* ===== Original: assets/js/views-advisors.js ===== */
/** Écrans BuildWise — fonctions extraites de views.js sans changer leur logique. */

/*  8 / GoalMatch                                                          */
/* --------------------------------------------------------------------- */

function goal() {
  const b = Number(state.goalBudget) || 0;
  const goalUse = state.goalUse;
  const res = state.goalRes;
  const fpsTarget = state.goalFps;

  const focus = goalUse === 'gaming'
    ? (res === '4K' ? 'Priorité à la carte graphique et à un écran adapté ; prévoir un budget matériel plus exigeant.' : 'Priorité à un GPU adapté au jeu et une plateforme CPU/RAM équilibrée.')
    : goalUse === 'office' ? 'Privilégier SSD, 16 Go de RAM selon besoins et fiabilité globale.'
    : goalUse === 'code' ? 'Viser une bonne capacité RAM, un SSD rapide et un CPU polyvalent.'
    : 'Évaluer les logiciels, mémoire, accélération GPU et besoins CPU avant de choisir.';

  // Le devis n'est proposé que si des prix existent réellement en base.
  const priced = order.flatMap((key) => catalog[key].map((item) => ({ item, price: DB.prices[item.slug] })))
    .filter((entry) => entry.price && (entry.item.tier ?? 0) >= 2)
    .sort((x, y) => x.price.value - y.price.value);

  const estimate = () => {
    if (!DB.hasPrices()) {
      return `<div class="alert muted">Aucun prix en base : impossible de proposer honnêtement une liste d’achat respectant exactement ${formatDzd(b)}. Entre des prix vérifiés dans admin.html.</div>`;
    }
    if (priced.length === 0) {
      return `<div class="alert muted">Les prix existants en base ne couvrent pas encore les familles nécessaires à cette orientation.</div>`;
    }
    return `<div class="alert muted">Quelques pièces tarifées existent en base (à partir de ${formatDzd(priced[0].price.value)}). Un devis complet demanderait un prix pour chacune des huit familles ; le total affiché reste donc partiel.</div>`;
  };

  return `${appHeader('GoalMatch', 'RECOMMANDATION / 07', 'Définis ton objectif pour obtenir des recommandations qualitatives, sans inventer un devis.')}
  ${offlineBanner()}
  ${panel('Ton PC idéal, pour quoi faire ?', `<div class="form-grid">
    <label>Budget disponible (DZD)${input(state.goalBudget, 'goalBudget', 'number', '', 'min="0"')}</label>
    <label>Utilisation principale${chooser(uses, goalUse, 'goalUse')}</label>
    <label>Jeu principal${chooser(DB.games(), state.goalGame, 'goalGame')}</label>
    <label>Résolution visée${chooser(['1080p', '1440p', '4K'], res, 'goalRes')}</label>
    <label>Objectif de fluidité${chooser([{ id: '60', name: '60 FPS' }, { id: '120', name: '120 FPS' }, { id: '144', name: '144 FPS' }, { id: '240', name: '240 FPS' }], fpsTarget, 'goalFps')}</label>
  </div>`)}
  <div class="recommendation">
    <div class="eyebrow">ORIENTATION PERSONNALISÉE</div>
    <h2>${res} / ${safe(fpsTarget)} FPS ciblés</h2>
    <p>${focus}</p>
    <div class="recommend-grid">
      <div><span>Budget</span><b>${formatDzd(b)}</b></div>
      <div><span>Usage</span><b>${uses.find((x) => x.id === goalUse)?.name || '—'}</b></div>
      <div><span>Statut</span><b>À confirmer par tests</b></div>
    </div>
    ${estimate()}
    <div class="alert muted">Ce niveau de FPS n’est pas garanti. ${DB.totals.benchmarks ? `${plural(DB.totals.benchmarks, 'mesure existe', 'mesures existent')} en base : vérifie les conditions exactes dans FPS Range.` : 'Aucune mesure de FPS n’est enregistrée en base.'}</div>
    <button class="button primary" data-action="goal-builder">Continuer dans PC Builder ↗</button>
  </div>`;
}

/* --------------------------------------------------------------------- */
/*  9 / Compatibility Checker                                              */
/* --------------------------------------------------------------------- */

function compatibility() {
  const b = state.build;
  const tests = checkBuild(b);
  const ok = tests.filter((x) => x.state === 'ok').length;
  const bad = tests.filter((x) => x.state === 'bad').length;

  // Constatations humaines enregistrées en base pour les pièces de cette config.
  const ids = order.map((key) => part(key, b.parts[key])?.id).filter(Boolean);
  requestCompatibility(ids);
  const records = DB.cachedCompat(ids) || [];

  return `${appHeader('Compatibility Checker', 'VALIDATION / 08', 'Contrôles partiels fondés sur les champs du catalogue ; une inconnue n’est jamais validée.')}
  ${offlineBanner()}
  <div class="metrics compact">
    ${mini('MATCHES INDICATIFS', String(ok), 'Socket et génération RAM')}
    ${mini('CONFLITS', String(bad), 'Règles renseignées')}
    ${mini('À VÉRIFIER', String(tests.filter((x) => x.state === 'unknown').length), 'Données manquantes')}
  </div>

  ${panel('Contrôle de la configuration active', `<div class="checks-detail">${tests.map((x) => `<div class="check-detail"><span class="status-icon ${x.state}">${x.state === 'ok' ? '✓' : x.state === 'bad' ? '×' : '?'}</span><div><h3>${x.title}</h3><p>${x.detail}</p></div><span class="status-name ${x.state}">${x.state === 'ok' ? 'Correspondance indicative' : x.state === 'bad' ? 'Conflit' : 'Inconnu'}</span></div>`).join('')}</div>`)}

  ${DB.compatError ? `<div class="alert bad">Lecture des constatations impossible : ${safe(DB.compatError)} Les six contrôles ci-dessus restent calculés depuis le catalogue.</div>` : ''}

  ${panel('Constatations enregistrées dans la base', records.length === 0
    ? `<div class="empty"><div class="empty-icon">◇</div><h3>Aucune constatation pour ces pièces</h3><p>La table <b>compatibility</b> contient ${plural(DB.totals.compatibility_rows || 0, 'ligne', 'lignes')}, mais aucune ne concerne les composants de cette configuration. Les règles techniques ci-dessus restent valables.</p>${DB.status === 'pret' ? '<div class="db-links"><a href="admin.html">Ajouter une constatation</a></div>' : ''}</div>`
    : `<div class="checks-detail">${records.map((r) => `<div class="check-detail"><span class="status-icon ${r.status === 'compatible' ? 'ok' : r.status === 'incompatible' ? 'bad' : ''}">${r.status === 'compatible' ? '✓' : r.status === 'incompatible' ? '×' : '?'}</span><div><h3>${safe(r.component.name)} ↔ ${safe(r.with.name)}</h3><p>${safe(r.notes || 'Aucune note jointe.')}</p></div><span class="status-name ${r.status === 'compatible' ? 'ok' : r.status === 'incompatible' ? 'bad' : ''}">${r.status === 'compatible' ? 'Constat compatible' : r.status === 'incompatible' ? 'Constat conflit' : 'À vérifier'}</span></div>`).join('')}</div>
       <p class="hint">Ces lignes viennent de la table compatibility : elles ont été saisies par une personne, pas déduites automatiquement.</p>`)}

  <div class="alert muted">Le contrôle socket/RAM se fonde sur le référentiel indicatif stocké dans la table components. Il ne constitue pas une certification du modèle exact. Vérifie la documentation fabricant, la révision BIOS et les dimensions avant achat.</div>
  <button class="button primary" data-route="builder">Modifier la configuration ↗</button>`;
}

/* --------------------------------------------------------------------- */
/*  10 / Resolution Advisor                                                */
/* --------------------------------------------------------------------- */

function resolution() {
  const b = state.build;

  return `${appHeader('Resolution Advisor', 'AFFICHAGE / 09', 'Compare le rendu et la charge graphique selon tes priorités.')}
  ${offlineBanner()}
  ${panel('Tes priorités', `<div class="form-grid">
    <label>Carte graphique${chooser(catalog.gpu, b.parts.gpu, 'part.gpu')}</label>
    <label>Jeu${chooser(DB.games(), state.resGame, 'resGame')}</label>
    <label>Fluidité cible${chooser([{ id: '60', name: '60 FPS' }, { id: '120', name: '120 FPS' }, { id: '144', name: '144 FPS' }, { id: '240', name: '240 FPS' }], state.resTarget, 'resTarget')}</label>
    <label>Résolution de ton écran${chooser(['1080p', '1440p', '4K'], b.resolution, 'build.resolution')}</label>
  </div>`)}
  <div class="res-grid">${[
    ['1080p', '1920 × 1080', 'Charge généralement plus faible ; souvent pertinent pour la haute fluidité.'],
    ['1440p', '2560 × 1440', 'Compromis entre netteté et puissance GPU nécessaire.'],
    ['4K', '3840 × 2160', 'Image plus détaillée, charge GPU beaucoup plus importante.'],
  ].map(([name, pixels, detail]) => `<div class="res-card ${b.resolution === name ? 'selected' : ''}">
    <div class="res-screen"><div class="res-inner"></div></div>
    <h3>${name}</h3><div class="mono">${pixels}</div><p>${detail}</p>
    <button class="button ${b.resolution === name ? 'subtle' : 'outline'}" data-set-res="${name}">${b.resolution === name ? 'Résolution actuelle' : 'Choisir pour ma config'}</button>
  </div>`).join('')}</div>
  <p class="hint">Le GPU sélectionné ne suffit pas pour garantir les FPS à cette résolution : il faut des tests du jeu, de ses réglages et des versions matérielles exactes.</p>`;
}

/* --------------------------------------------------------------------- */
/*  11 / Game Settings Advisor                                             */
/* --------------------------------------------------------------------- */

function settings() {
  const s = state.settingsPreset;
  const presets = {
    performance: { textures: 'Moyennes si VRAM limitée', shadows: 'Faibles / moyennes', aa: 'Faible ou adapté au jeu', rt: 'Désactivé', scaling: 'Évaluer DLSS/FSR/XeSS si compatible' },
    balanced: { textures: 'Selon VRAM disponible', shadows: 'Moyennes', aa: 'Moyen / élevé', rt: 'À tester, désactivé par défaut', scaling: 'Qualité si nécessaire et pris en charge' },
    quality: { textures: 'Élevées si VRAM suffisante', shadows: 'Élevées', aa: 'Élevé', rt: 'Activer seulement après mesure des performances', scaling: 'Natif ou mode Qualité selon résultat' },
  };
  const p = presets[s];

  return `${appHeader('Game Settings Advisor', 'OPTIMISATION / 10', 'Des points de départ à tester dans le jeu, pas des gains FPS garantis.')}
  ${offlineBanner()}
  ${panel('Personnaliser le conseil', `<div class="form-grid">
    <label>Jeu${chooser(DB.games(), state.settingsGame, 'settingsGame')}</label>
    <label>Carte graphique${chooser(catalog.gpu, state.build.parts.gpu, 'part.gpu')}</label>
    <label>Priorité${chooser([{ id: 'performance', name: 'Fluidité' }, { id: 'balanced', name: 'Équilibré' }, { id: 'quality', name: 'Qualité visuelle' }], s, 'settingsPreset')}</label>
    <label>Mémoire vidéo connue ?${chooser([{ id: 'unknown', name: 'Inconnue' }, { id: 'low', name: '6 Go ou moins' }, { id: 'mid', name: '8 Go' }, { id: 'high', name: '12 Go ou plus' }], state.settingsVRAM, 'settingsVRAM')}</label>
  </div>`)}
  ${panel('Réglages de départ', `<div class="setting-lines">${[
    ['Textures', state.settingsVRAM === 'low' ? 'Basses / moyennes selon consommation VRAM' : p.textures],
    ['Ombres', p.shadows],
    ['Anti-aliasing', p.aa],
    ['Ray tracing', p.rt],
    ['Upscaling', p.scaling],
  ].map(([k, v]) => `<div><span>${k}</span><strong>${v}</strong></div>`).join('')}</div>
    <p class="hint">Disponibilité et efficacité des technologies d’upscaling à vérifier pour le jeu, le pilote et la carte sélectionnés.</p>`)}
  ${panel('Impact des réglages', `<div class="advice-list">${[
    ['Textures', 'Consomment surtout de la mémoire vidéo ; une saturation peut causer des saccades.'],
    ['Ombres et effets', 'Peuvent peser sur le GPU. Les réduire est un test utile en cas de chute de FPS.'],
    ['Ray tracing', 'Peut augmenter fortement la charge GPU ; tester avec et sans.'],
    ['DLSS / FSR / XeSS', 'Le rendu interne plus faible peut améliorer les performances dans certains jeux compatibles, avec compromis visuels variables.'],
  ].map(([title, text]) => `<div><b>${title}</b><p>${text}</p></div>`).join('')}</div>`)}`;
}

;
/* ===== Original: assets/js/app-state.js ===== */
/** Module BuildWise extrait de app.js sans changement de logique. */

/**
 * app.js — Le démarrage, l'état et les clics.
 *
 * Ce fichier reprend telle quelle la machine à états de BuildWise 2.0 :
 * les mêmes noms de champs, le même localStorage, les mêmes boutons.
 * Ce qui change : avant d'afficher un écran, le site lit la base MySQL via
 * api.js, et l'enregistrement d'une configuration écrit aussi dans PHP.
 *
 * Ordre de chargement voulu dans index.html :
 *   api.js  →  catalog.js  →  views.js  →  app.js
 */

/** Même clé que la version d'origine : les configurations déjà enregistrées
 *  dans le navigateur restent lisibles, aucune migration nécessaire. */
const STORE = 'buildwise-v2-mvp';

const routes = [
  ['home', 'Accueil'],
  ['builder', 'PC Builder'],
  ['compare', 'SmartPrice'],
  ['upgrade', 'Upgrade Path'],
  ['fps', 'FPS Range'],
  ['bottleneck', 'Bottleneck'],
  ['doctor', 'PC Doctor'],
  ['goal', 'GoalMatch'],
  ['compat', 'Compatibility'],
  ['resolution', 'Resolution Advisor'],
  ['settings', 'Game Settings'],
];

const icons = {
  home: '◫', builder: '▣', compare: '⇄', upgrade: '↗', fps: '◉',
  bottleneck: '◈', doctor: '✚', goal: '◎', compat: '◇', resolution: '▤', settings: '☷',
};

/**
 * La configuration de départ, identique à celle de la version d'origine.
 * `priceOrigin` est le seul champ ajouté : il note, famille par famille,
 * si le montant affiché vient de la base ('base') ou d'une saisie à la
 * main ('manuel'). C'est ce qui permet d'afficher un total honnête.
 */
function initialBuild() {
  return {
    name: 'Ma configuration',
    budget: '180000',
    use: 'gaming',
    resolution: '1080p',
    game: 'Valorant',
    cpuBrand: 'all',
    gpuBrand: 'all',
    parts: {
      cpu: 'r5-7600', gpu: 'rtx4060', board: 'b650-ddr5', ram: 'ddr5-16',
      storage: 'ssd-1t', psu: 'psu-650', case: 'case-atx', cooler: 'cooler-air',
    },
    prices: {},
    priceOrigin: {},
  };
}

/**
 * Relit l'état sauvegardé, en complétant ce qui manque pour rester compatible.
 *
 * La fusion est indispensable : un état écrit par une version antérieure ne
 * contient que `build`, `saved` et `route`. Rendu tel quel, toutes les valeurs
 * ajoutées depuis (`settingsPreset`, `resGame`, …) seraient `undefined`, et une
 * vue qui les lit échouerait en silence — `render()` aurait alors abandonné avant
 * d'écrire le HTML, laissant la page précédente affichée. Les clés absentes
 * reprennent donc leur défaut ; les clés présentes gardent ce que tu as choisi.
 */
function load() {
  const defaults = defaultState();

  try {
    const stored = JSON.parse(localStorage.getItem(STORE));
    if (stored && stored.build && Array.isArray(stored.saved)) {
      stored.build.priceOrigin = stored.build.priceOrigin || {};
      return { ...defaults, ...stored };
    }
  } catch {
    // Un localStorage corrompu ne doit pas empêcher le site de s'ouvrir.
  }

  return defaults;
}

/** Les valeurs de départ, telles qu'une installation neuve les trouverait. */
function defaultState() {
  return {
    build: initialBuild(),
    saved: [],
    route: 'home',
    problem: 'fps',
    diagStep: 0,
    goalBudget: 180000,
    goalUse: 'gaming',
    goalRes: '1080p',
    goalFps: '60',
    goalGame: 'Valorant',
    upgradeBudget: 40000,
    resGame: 'Cyberpunk 2077',
    resTarget: '60',
    settingsPreset: 'balanced',
    settingsGame: 'Cyberpunk 2077',
    settingsVRAM: 'unknown',
    settingsRT: 'off',
    cmpA: '',
    cmpB: '',
    fpsQuality: 'high',
  };
}

const state = load();

function persist() {
  localStorage.setItem(STORE, JSON.stringify(state));
}

/** Devient vrai dès que la première lecture de la base est terminée. */
let booted = false;

;
/* ===== Original: assets/js/app-data.js ===== */
/** Module BuildWise extrait de app.js sans changement de logique. */

/* ---------------------------------------------------------------------- */
/*  Les lectures déclenchées par les pages, sans bloquer l'affichage.      */
/* ---------------------------------------------------------------------- */

/**
 * Les vues sont des fonctions qui renvoient du HTML : elles ne peuvent pas
 * attendre. Elles demandent donc une lecture, affichent ce qu'elles ont déjà
 * (le cache, ou rien), et la page se redessine quand la réponse arrive.
 * `pending` empêche la même lecture de partir deux fois.
 */
const pending = { stats: new Set(), compat: new Set() };

/** Mesures de FPS pour un jeu + une résolution + une qualité. */
function requestBenchmarkStats(conditions) {
  const key = DB.statsKey(conditions);
  if (DB.cachedStats(conditions) || pending.stats.has(key)) return;

  pending.stats.add(key);
  DB.stats(conditions)
    .then(() => {
      if (state.route === 'fps') render();
    })
    .catch((error) => {
      // La page doit expliquer l'échec au lieu de laisser « en cours » :
      // on mémorise une réponse vide dont le message est la cause réelle.
      DB.statsCache[key] = {
        stats: [],
        meta: {
          ...conditions,
          emptyMessage: `La lecture des mesures a échoué : ${error.message}`,
        },
      };
      if (state.route === 'fps') render();
    })
    .finally(() => pending.stats.delete(key));
}

/** Constatations de compatibilité déjà saisies en base pour ces pièces. */
function requestCompatibility(ids) {
  const key = DB.compatKey(ids);
  if (!key || DB.compatCache[key] || pending.compat.has(key)) return;

  pending.compat.add(key);
  DB.compatFor(ids)
    .then(() => {
      DB.compatError = '';
      if (state.route === 'compat') render();
    })
    .catch((error) => {
      DB.compatCache[key] = [];
      DB.compatError = error.message;
      if (state.route === 'compat') render();
    })
    .finally(() => pending.compat.delete(key));
}

/* ---------------------------------------------------------------------- */
/*  Les prix de la base dans le PC Builder.                                */
/* ---------------------------------------------------------------------- */

/**
 * Place le prix connu en base dans le champ de la famille concernée.
 * Un montant déjà présent (saisi à la main ou non) n'est jamais écrasé :
 * « Ne remplace pas les données existantes sans vérifier leur utilité ».
 */
function fillPriceFromDatabase(key) {
  const current = state.build.prices[key];
  const hasValue = current !== '' && current !== null && current !== undefined
    && Number.isFinite(Number(current));
  if (hasValue) return false;

  const price = databasePrice(state.build.parts[key]);
  if (!price) return false;

  state.build.prices[key] = String(price.value);
  state.build.priceOrigin[key] = 'base';
  return true;
}

/** Au démarrage : complète tous les prix que la base connaît vraiment. */
function autofillPrices() {
  const changed = order.map((key) => fillPriceFromDatabase(key)).filter(Boolean).length;
  if (changed) persist();
  return changed;
}

/**
 * Quand on change de pièce dans une famille, le champ prix suit la nouvelle
 * sélection : le montant précédent appartenait à l'autre composant.
 */
function resyncPrice(key) {
  const price = databasePrice(state.build.parts[key]);

  if (price) {
    state.build.prices[key] = String(price.value);
    state.build.priceOrigin[key] = 'base';
    return;
  }

  state.build.prices[key] = '';
  delete state.build.priceOrigin[key];
}

;
/* ===== Original: assets/js/app-render.js ===== */
/** Module BuildWise extrait de app.js sans changement de logique. */

/* ---------------------------------------------------------------------- */
/*  Affichage                                                              */
/* ---------------------------------------------------------------------- */

/** Écran d'ouverture, le temps que PHP réponde. */
function bootScreen() {
  return `<div class="boot">
    <div class="boot-mark">B<span>W</span></div>
    <h1>BuildWise</h1>
    <p>Lecture de la base MySQL…</p>
    <small>Si ce message reste à l'écran, le backend PHP ne répond pas : ouvre <b>backend/check.php</b> ou lis le README.md.</small>
  </div>`;
}

function statusLabel() {
  if (DB.status === 'chargement') return 'CHARGEMENT / MYSQL';
  if (DB.status === 'hors-ligne') return 'BASE HORS LIGNE';

  const prices = Object.keys(DB.prices).length;
  return prices ? `MYSQL / ${prices} PRIX SOURCÉS` : 'MYSQL / AUCUN PRIX SAISI';
}

/**
 * Le squelette de la page (menu, barre du haut, pied) — mêmes classes et même
 * ordre que la version d'origine. Seuls deux textes changent : la pastille du
 * haut, qui disait « DEMO DATA / OFFLINE », et l'astuce du menu latéral, qui
 * parlait d'un site 100 % local.
 */
/**
 * Nettoie le HTML produit par les vues avant insertion dans le DOM.
 * Les balises actives et attributs non autorisés sont retirés.
 */
function sanitizeAppMarkup(markup) {
const parsed = new DOMParser().parseFromString(markup, 'text/html');
const fragment = document.createDocumentFragment();
const allowedTags = new Set([
  'A', 'ASIDE', 'B', 'BR', 'BUTTON', 'DIV', 'EM', 'FOOTER', 'H1', 'H2',
  'H3', 'INPUT', 'LABEL', 'LI', 'MAIN', 'NAV', 'OL', 'OPTION', 'P',
  'SECTION', 'SELECT', 'SMALL', 'SPAN', 'STRONG', 'UL',
]);
const blockedTags = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'TEMPLATE']);
const allowedAttributes = new Set([
  'class', 'id', 'role', 'title', 'href', 'target', 'rel', 'type', 'value',
  'placeholder', 'min', 'max', 'step', 'name', 'for', 'selected', 'disabled',
  'colspan', 'rowspan', 'scope', 'aria-label', 'aria-live',
]);

function cleanNode(node) {
  if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.nodeValue || '');
  if (node.nodeType !== Node.ELEMENT_NODE) return null;

  const tag = node.tagName;
  if (blockedTags.has(tag)) return null;

  const children = document.createDocumentFragment();
  for (const child of node.childNodes) {
    const cleaned = cleanNode(child);
    if (cleaned) children.append(cleaned);
  }

  if (!allowedTags.has(tag)) return children;

  const clean = document.createElement(tag.toLowerCase());
  for (const attribute of node.attributes) {
    const name = attribute.name.toLowerCase();
    const value = attribute.value;
    if (name.startsWith('data-') || allowedAttributes.has(name)) {
      if (name === 'href') {
        const url = value.trim();
        if (!/^(https?:|mailto:|\/|#|\.\/|\.\.\/)/i.test(url)) continue;
      }
      if (name === 'target' && value !== '_blank' && value !== '_self') continue;
      clean.setAttribute(name, value);
    } else if (name === 'style' && /^width:\s*(?:100|[0-9]{1,2})(?:\.[0-9]+)?%\s*;?$/i.test(value.trim())) {
      clean.setAttribute('style', value.trim());
    }
  }
  clean.append(children);
  return clean;
}

for (const child of parsed.body.childNodes) {
  const cleaned = cleanNode(child);
  if (cleaned) fragment.append(cleaned);
}

  return fragment;
}

function render() {
  const r = state.route;
  const views = {
    home, builder, compare, upgrade, fps, bottleneck, doctor, goal,
    compat: compatibility, resolution, settings,
  };

  const markup = `
<div class="shell">
  <aside class="sidebar">
    <button class="logo" data-route="home"><span class="logo-mark">B<span>W</span></span><span>Build<span>Wise</span><small>2.0</small></span></button>
    <div class="nav-head">WORKSPACE</div>
    <nav aria-label="Navigation principale">${routes.map(([id, name]) => `<button data-route="${id}" class="nav-item ${r === id ? 'active' : ''}"><span class="nav-icon">${icons[id]}</span><span>${name}</span>${r === id ? '<span class="active-dot"></span>' : ''}</button>`).join('')}</nav>
    <div class="sidebar-bottom">
      <div class="tip"><span class="tip-icon">✦</span><b>PHP + MySQL</b><p>Composants, prix, mesures et configurations viennent de la base <b>buildwise</b>. Le mot de passe reste dans backend/config.php, jamais dans le JavaScript.</p></div>
      <div class="sidebar-foot"><span class="pulse"></span> BUILDWISE 2.0 <span>•</span> BASE MYSQL</div>
    </div>
  </aside>
  <main class="main">
    <div class="topbar">
      <div class="breadcrumb">BUILDWISE <span>/</span> ${safe(routes.find((x) => x[0] === r)?.[1] || 'Accueil')}</div>
      <div class="topbar-right">
        <span class="top-status"><span class="pulse"></span> ${safe(statusLabel())}</span>
        <button class="top-action" data-action="export" title="Exporter tes données">↓ EXPORT</button>
      </div>
    </div>
    <div class="content">${booted ? (views[r] || home)() : bootScreen()}</div>
    <footer><span>© 2026 BuildWise · Built to make better decisions.</span><span>Données indicatives · Prix et FPS seulement s'ils sont sourcés en base</span></footer>
  </main>
</div>
<div id="toast" class="toast" role="status" aria-live="polite"></div>`;

  document.getElementById('app').replaceChildren(sanitizeAppMarkup(markup));
}
function navigate(route) {
  state.route = route;
  persist();
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

let toastTimer;
function notify(text) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

;
/* ===== Original: assets/js/app-actions.js ===== */
/** Module BuildWise extrait de app.js sans changement de logique. */

/* ---------------------------------------------------------------------- */
/*  Formulaire                                                             */
/* ---------------------------------------------------------------------- */

function update(field, value) {
  let shouldRender = false;

  if (field.startsWith('build.')) {
    state.build[field.slice(6)] = value;
    shouldRender = true;
  } else if (field.startsWith('part.')) {
    const key = field.slice(5);
    state.build.parts[key] = value;
    resyncPrice(key);
    shouldRender = true;
  } else if (field.startsWith('price.')) {
    const key = field.slice(6);
    state.build.prices[key] = value;

    if (value === '' || value === null) delete state.build.priceOrigin[key];
    else state.build.priceOrigin[key] = 'manuel';

    shouldRender = true;
  } else {
    state[field] = value;
    shouldRender = true;
  }

  // Comportement d'origine : un filtre de marque qui ne correspond plus à la
  // pièce choisie sélectionne la première pièce de cette marque.
  if (field === 'build.cpuBrand' || field === 'build.gpuBrand') {
    const type = field.endsWith('cpuBrand') ? 'cpu' : 'gpu';
    const brand = state.build[type + 'Brand'];
    if (brand !== 'all' && part(type, state.build.parts[type])?.brand !== brand) {
      state.build.parts[type] = catalog[type].find((x) => x.brand === brand)?.slug ?? '';
      resyncPrice(type);
    }
  }

  persist();
  if (shouldRender) render();
}

document.addEventListener('change', (event) => {
  const field = event.target?.dataset?.field;
  if (field) update(field, event.target.value);
});

/* ---------------------------------------------------------------------- */
/*  Enregistrer une configuration                                          */
/* ---------------------------------------------------------------------- */

/**
 * Deux écritures, comme convenu :
 *   1. la copie navigateur (localStorage), celle de la version d'origine ;
 *   2. la ligne en base, via POST backend/configurations.php.
 * Si la base est muette, la copie navigateur reste : rien n'est perdu, et le
 * message le dit au lieu de faire semblant d'avoir enregistré.
 */
async function saveBuild() {
  const local = JSON.parse(JSON.stringify(state.build));
  local.id = 'bw-' + Date.now();
  local.name = local.name?.trim() || 'Configuration sans nom';
  state.saved.push(local);
  persist();

  if (DB.status === 'hors-ligne') {
    render();
    notify('Enregistrée dans ce navigateur uniquement : la base MySQL ne répond pas.');
    return;
  }

  let message = 'Enregistrement en base…';

  try {
    const response = await API.post('configurations.php', {
      name: local.name,
      budget: Number(state.build.budget) || null,
      usage: state.build.use,
      resolution: state.build.resolution,
      parts: state.build.parts,
    });

    const saved = response.data.configuration;
    const list = await API.get('configurations.php');
    DB.configurations = list.data.configurations;

    message = saved.totalPrice === null
      ? `Enregistrée en base (id ${saved.id}). Total non calculé : il manque un prix en base pour au moins une pièce.`
      : `Enregistrée en base (id ${saved.id}) · total calculé : ${formatDzd(saved.totalPrice)}.`;
  } catch (error) {
    message = 'Enregistrée dans ce navigateur. La base a refusé : ' + error.message;
  }

  // render() reconstruit le bandeau de notification : le message vient après.
  render();
  notify(message);
}

/** Relance la lecture de la base après une panne (bouton « Réessayer »). */
async function retryDatabase() {
  booted = true;
  DB.status = 'chargement';
  render();

  const ok = await DB.load();
  let message;

  if (ok) {
    autofillPrices();
    const priced = Object.keys(DB.prices).length;
    message = `Base relue : ${DB.totals.components || 0} composants, ${priced} prix sourcé${priced > 1 ? 's' : ''}.`;
  } else {
    message = 'Toujours impossible de joindre PHP ou MySQL : ouvre backend/check.php.';
  }

  render();
  notify(message);
}

/* ---------------------------------------------------------------------- */
/*  Clics                                                                  */
/* ---------------------------------------------------------------------- */

document.addEventListener('click', (event) => {
  const item = event.target.closest('[data-route],[data-action],[data-problem],[data-set-res]');
  if (!item) return;

  if (item.dataset.route) {
    navigate(item.dataset.route);
    return;
  }

  if (item.dataset.problem) {
    state.problem = item.dataset.problem;
    state.diagStep = 0;
    persist();
    render();
    return;
  }

  if (item.dataset.setRes) {
    state.build.resolution = item.dataset.setRes;
    persist();
    render();
    return;
  }

  const action = item.dataset.action;

  if (action === 'save-build') {
    saveBuild();
    return;
  }

  if (action === 'retry-db') {
    retryDatabase();
    return;
  }

  if (action === 'export') {
    const blob = new Blob(
      [JSON.stringify({
        exportedAt: new Date().toISOString(),
        base: 'les prix et mesures affichés viennent de MySQL, à la date de cette exportation',
        build: state.build,
        saved: state.saved,
      }, null, 2)],
      { type: 'application/json' },
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'buildwise-configurations.json';
    link.click();
    URL.revokeObjectURL(url);
    notify('Fichier JSON exporté.');
    return;
  }

  if (action === 'diag-next') {
    state.diagStep = Math.min(state.diagStep + 1, doctorFlows[state.problem].questions.length);
    persist();
    render();
    return;
  }

  if (action === 'diag-reset') {
    state.diagStep = 0;
    persist();
    render();
    return;
  }

  if (action === 'goal-builder') {
    state.build.budget = String(state.goalBudget);
    state.build.use = state.goalUse;
    state.build.resolution = state.goalRes;
    state.build.game = state.goalGame;
    navigate('builder');
  }
});

// Deux onglets ouverts, la même base : l'autre page prévient, comme avant.
window.addEventListener('storage', (event) => {
  if (event.key === STORE) location.reload();
});

;
/* ===== Original: assets/js/app-start.js ===== */
/** Module BuildWise extrait de app.js sans changement de logique. */

/* ---------------------------------------------------------------------- */
/*  Démarrage                                                              */
/* ---------------------------------------------------------------------- */

function showStartupError(error) {
  const root = document.getElementById('app');
  if (!root) return;

  const message = error?.message || 'Erreur inconnue pendant le démarrage.';
  const screen = document.createElement('main');
  screen.className = 'boot';
  const heading = document.createElement('h1');
  heading.textContent = 'BuildWise — démarrage interrompu';
  const detail = document.createElement('p');
  detail.textContent = message;
  const advice = document.createElement('small');
  advice.textContent = 'Le site a rencontré une erreur JavaScript. Les données MySQL ne sont pas modifiées.';
  screen.append(heading, detail, advice);
  root.replaceChildren(screen);
}

async function boot() {
  try {
    render();

    let ok = false;
    try {
      ok = await DB.load();
    } catch (error) {
      DB.status = 'hors-ligne';
      DB.error = error;
    }

    booted = true;

    if (ok) {
      try {
        autofillPrices();
      } catch (error) {
        console.error('BuildWise: remplissage des prix impossible', error);
      }
    }

    try {
      render();
    } catch (error) {
      console.error('BuildWise: affichage impossible', error);
      showStartupError(error);
      return;
    }

    if (!ok) {
      notify(DB.error?.message || 'La base de données est injoignable.');
    }
  } catch (error) {
    console.error('BuildWise: erreur au démarrage', error);
    showStartupError(error);
  }
}

boot();

;
/* ===== Original: assets/js/app.js ===== */
/** Point d'entrée historique conservé ; les modules sont chargés dans index.html. */
