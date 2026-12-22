/**
 * admin.js — La page de saisie des données (admin.html).
 *
 * Pourquoi cette page existe :
 *   la base MySQL est livrée vide de tout prix et de toute mesure de FPS.
 *   Personne n'invente un chiffre à la place du marché algérien. C'est donc toi
 *   qui saisis les prix et les mesures que tu as réellement observés, avec la
 *   source de chaque chiffre. Le site affiche ensuite ces données, et affiche
 *   « non renseigné » tant qu'elles n'existent pas.
 *
 * Ce fichier ne contient AUCUN identifiant de base de données. Il parle à PHP
 * par l'intermédiaire de API (assets/js/api.js), exactement comme le site.
 *
 * Cinq onglets :
 *   Composants  → ajouter une pièce au catalogue (jamais un prix)
 *   Prix        → enregistrer un prix observé, le corriger, voir l'historique
 *   FPS         → enregistrer une mesure de performance sourcée, la corriger
 *   Compatibilité → consigner un constat humain entre deux pièces
 *   PC          → relire et supprimer les configurations enregistrées
 *
 * Ajouter ou corriger ?
 *   « Enregistrer » (POST) ajoute une observation nouvelle — le prix vient de
 *   bouger. Le bouton « Modifier » d'une ligne charge cette ligne dans le
 *   formulaire, et « Mettre à jour » (PUT) la rectifie sans doublon.
 */

/* ---------------------------------------------------------------------- */
/* 1. État de la page                                                      */
/* ---------------------------------------------------------------------- */

const ADMIN = {
  /** Onglet affiché. */
  tab: 'components',
  /** Catalogue complet, lu une fois et partagé par tous les formulaires. */
  components: [],
  games: [],
  summary: null,
  /** Lignes de la liste à droite, par onglet. */
  lists: { prices: [], benchmarks: [], compat: [], configs: [] },
  /** Historique des prix, par id de composant. */
  history: {},
  historyFor: null,
  /** Ce qui est tapé dans les formulaires, conservé entre deux dessins d'écran. */
  values: {},
  /**
   * Ligne en cours de rectification, ou null si un formulaire ajoute.
   * Forme : { kind: 'price' | 'benchmark', id: 12 }.
   * C'est ce qui fait la différence entre « Enregistrer » (POST) et
   * « Mettre à jour » (PUT) : sans ça, corriger une faute de frappe créerait
   * une ligne de plus au lieu de rectifier la première.
   */
  editing: null,
  /** Erreur du dernier appel (message + conseil), ou null. */
  error: null,
  /** Vrai pendant un envoi : les boutons sont alors désactivés. */
  busy: false,
  loaded: false,
  /**
   * État du verrou administrateur, renvoyé par backend/login.php.
   * `checked` évite d'afficher « non connecté » pendant le premier appel.
   */
  auth: { checked: false, signedIn: false, configured: true },
};

const tabs = [
  { id: 'components', name: 'Composants' },
  { id: 'prices', name: 'Prix' },
  { id: 'benchmarks', name: 'Mesures FPS' },
  { id: 'compat', name: 'Compatibilité' },
  { id: 'configs', name: 'PC enregistrés' },
];

/* ---------------------------------------------------------------------- */
/* 2. Les choix proposés aux formulaires                                   */
/* ---------------------------------------------------------------------- */

/** Doit rester identique à SPEC_FIELDS dans backend/components.php. */
const specFields = {
  cpu: [
    { key: 'socket', label: 'Socket du processeur', type: 'text', placeholder: 'AM5, LGA1700…' },
    { key: 'tier', label: 'Niveau de performance (1 à 5)', type: 'number', min: 1, max: 5 },
  ],
  gpu: [
    { key: 'tier', label: 'Niveau de performance (1 à 5)', type: 'number', min: 1, max: 5 },
    { key: 'vram', label: 'Mémoire vidéo (Go)', type: 'number', min: 1, max: 48 },
  ],
  board: [
    { key: 'socket', label: 'Socket de la carte mère', type: 'text', placeholder: 'AM5, LGA1700…' },
    { key: 'ramType', label: 'Génération de mémoire', type: 'ram' },
  ],
  ram: [
    { key: 'ramType', label: 'Génération de mémoire', type: 'ram' },
    { key: 'gb', label: 'Capacité totale (Go)', type: 'number', min: 1, max: 512 },
  ],
  storage: [
    { key: 'gb', label: 'Capacité (Go)', type: 'number', min: 1, max: 65536 },
    { key: 'type', label: 'Type (NVMe, SATA…)', type: 'text', placeholder: 'NVMe' },
  ],
  psu: [{ key: 'watts', label: 'Puissance (watts)', type: 'number', min: 100, max: 2000 }],
  case: [{ key: 'format', label: 'Format (ATX, micro-ATX…)', type: 'text', placeholder: 'ATX' }],
  cooler: [{ key: 'kind', label: 'Type (air, AIO…)', type: 'text', placeholder: 'air' }],
};

const ramTypes = ['DDR3', 'DDR4', 'DDR5'];
const currencies = ['DZD', 'EUR', 'USD', 'TND'];
const resolutions = ['1080p', '1440p', '4K'];
const qualityLabels = { low: 'Faible', medium: 'Moyen', high: 'Élevé', ultra: 'Ultra', custom: 'Perso' };
const statusLabels = { compatible: 'Compatible', incompatible: 'Incompatible', unknown: 'À vérifier' };

/* ---------------------------------------------------------------------- */
/* 3. Petits outils d'écriture du HTML                                     */
/* ---------------------------------------------------------------------- */

/* ---------------------------------------------------------------------- */
/* 4. Chargement des données                                               */
/* ---------------------------------------------------------------------- */

/**
 * Relit ce dont l'onglet affiché a besoin.
 * `Promise.all` : les requêtes partent ensemble, et une échec n'empêche pas
 * les autres d'arriver — l'erreur est affichée dans la bannière rouge.
 */
async function loadTab() {
  const calls = [API.get('components.php', { limit: 500 }), API.get('components.php', { action: 'summary' })];

  const listCall = {
    prices: () => API.get('prices.php'),
    benchmarks: () => Promise.all([API.get('benchmarks.php'), API.get('benchmarks.php', { action: 'games' })]),
    compat: () => API.get('compatibility.php'),
    configs: () => API.get('configurations.php'),
    components: () => null,
  }[ADMIN.tab]();

  if (listCall) calls.push(listCall);

  const results = await Promise.all(calls);

  ADMIN.components = results[0].data.components;
  ADMIN.summary = results[1].data;

  const list = results[2];
  if (ADMIN.tab === 'prices') ADMIN.lists.prices = list.data.prices;
  if (ADMIN.tab === 'benchmarks') {
    ADMIN.lists.benchmarks = list[0].data.benchmarks;
    ADMIN.games = list[1].data.games.map((game) => game.name);
  }
  if (ADMIN.tab === 'compat') ADMIN.lists.compat = list.data.records;
  if (ADMIN.tab === 'configs') ADMIN.lists.configs = list.data.configurations;

  ADMIN.loaded = true;
}

/** Oublie les caches qui viennent de changer après une saisie ou une suppression. */
function forgetCache(endpoint) {
  if (endpoint === 'prices.php') ADMIN.history = {};
  if (endpoint === 'benchmarks.php') ADMIN.games = [];
}

/** Envoi commun à toutes les écritures : verrou, appel, relecture, message. */
async function submit(endpoint, body, after, method = 'post') {
  if (ADMIN.busy) return;

  ADMIN.busy = true;
  ADMIN.error = null;
  render();

  try {
    const response = await API[method](endpoint, body);
    forgetCache(endpoint);
    await after?.(response);
    await loadTab();
    notify(response.meta?.message || 'Enregistré dans la base MySQL.');
  } catch (error) {
    ADMIN.error = error;
    noteAuthProblem(error);
  }

  ADMIN.busy = false;
  render();
}

async function remove(endpoint, id) {
  if (ADMIN.busy) return;

  ADMIN.busy = true;
  ADMIN.error = null;
  render();

  try {
    const response = await API.del(endpoint, { id });
    forgetCache(endpoint);
    // La ligne qu'on était en train de rectifier vient de disparaître.
    if (ADMIN.editing && endpointKind[endpoint] === ADMIN.editing.kind && ADMIN.editing.id === id) {
      ADMIN.editing = null;
      clearForm(formPrefix[ADMIN.tab]);
    }
    await loadTab();
    notify(response.meta?.message || 'Ligne supprimée de la base.');
  } catch (error) {
    ADMIN.error = error;
    noteAuthProblem(error);
  }

  ADMIN.busy = false;
  render();
}

/* 5. Les onglets sont définis dans assets/js/admin-tabs.js, chargé avant ce fichier. */


const renderers = {
  components: tabComponents,
  prices: tabPrices,
  benchmarks: tabBenchmarks,
  compat: tabCompat,
  configs: tabConfigs,
};

/* ---------------------------------------------------------------------- */
/* 6. Dessin de la page                                                    */
/* ---------------------------------------------------------------------- */

/** Copie ce qui est tapé dans les champs, pour ne rien perdre au redraw. */
function capture() {
  document.querySelectorAll('#admin [data-field]').forEach((el) => {
    ADMIN.values[el.dataset.field] = el.value;
  });
}

/** Remet un formulaire à ses valeurs de départ après une saisie réussie. */
function clearForm(prefix) {
  Object.keys(ADMIN.values).forEach((key) => {
    if (key.startsWith(prefix)) delete ADMIN.values[key];
  });
  Object.entries(formDefaults).forEach(([key, value]) => {
    if (key.startsWith(prefix)) ADMIN.values[key] = value;
  });
}

/** « 1 prix » / « 3 prix » : le singulier et le pluriel sont écrits à la main. */
const counted = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function statusChips() {
  const totals = ADMIN.summary?.totals;
  if (!totals) {
    return '<div class="admin-status"><span class="bad">Lecture des compteurs impossible</span></div>';
  }

  const chips = [
    { text: counted(totals.components, 'composant', 'composants') },
    // Un prix ou une mesure à zéro doit rester visible comme un manque.
    { text: counted(totals.price_records, 'prix sourcé', 'prix sourcés'), warn: totals.price_records === 0 },
    { text: counted(totals.benchmarks, 'mesure de FPS', 'mesures de FPS'), warn: totals.benchmarks === 0 },
    { text: counted(totals.compatibility_rows, 'constat de compatibilité', 'constats de compatibilité') },
    { text: counted(totals.configurations, 'PC enregistré', 'PC enregistrés') },
  ];

  return `<div class="admin-status">${chips.map((chip) =>
    `<span class="${chip.warn ? 'bad' : ''}">${esc(chip.text)}</span>`).join('')}</div>`;
}

/**
 * Barre de connexion, posée au-dessus des onglets.
 *
 * Elle ne fait que demander le mot de passe à backend/login.php : la page
 * n'apprend jamais l'empreinte attendue, et le mot de passe tapé n'est ni
 * enregistré dans ADMIN.values ni dessiné de nouveau après un redraw.
 */
function authBar() {
  if (!ADMIN.auth.checked) return '';

  if (ADMIN.auth.configured === false) {
    return `<div class="alert bad">Aucun mot de passe n'est configuré sur ce serveur : le fichier
      <code>backend/admin-credentials.php</code> est absent. Les écritures restent donc fermées —
      voir <code>backend/new-password.php</code> pour en choisir un.</div>`;
  }

  if (ADMIN.auth.signedIn) {
    return `<div class="admin-auth ok">
      <span class="dot ok"></span>
      <span><b>Connecté.</b> Tu peux enregistrer, corriger et supprimer.</span>
      <button class="button outline" type="button" data-logout="1" ${ADMIN.busy ? 'disabled' : ''}>Se déconnecter</button>
    </div>`;
  }

  return `<div class="admin-auth">
    <span class="dot"></span>
    <form data-form="auth">
      <label>Mot de passe administrateur
        <input type="password" name="password" autocomplete="current-password" placeholder="Celui que tu as choisi pour l'administration" />
      </label>
      <button class="button primary" type="submit" ${ADMIN.busy ? 'disabled' : ''}>Se connecter</button>
    </form>
    <small>Sans connexion, la page reste en lecture : tu vois tout, tu n'écris rien.</small>
  </div>`;
}

function render() {
  const content = ADMIN.loaded
    ? renderers[ADMIN.tab]()
    : { left: panel('Chargement', '<p class="spec-note">Lecture de la base MySQL…</p>'), right: '' };

  const error = ADMIN.error
    ? `<div class="alert bad">Échec de l'opération : ${esc(ADMIN.error.message)}${ADMIN.error.hint ? ` — ${esc(ADMIN.error.hint)}` : ''}</div>`
    : '';

  const adminMarkup = `
  <div class="admin-wrap">
    <div class="admin-top">
      <div>
        <div class="eyebrow">BUILDWISE / BASE DE DONNÉES</div>
        <h1>Saisie des données</h1>
        <p>
          Cette page écrit dans MySQL par l'intermédiaire de backend/. Elle ne contient aucun mot de
          passe : seul le PHP serveur connaît ses identifiants. Rien n'est inventé : une ligne absente
          reste absente, et le site l'affiche comme telle.
        </p>
      </div>
      <div class="admin-links">
        <a href="index.html">← Retour au site</a>
        <a href="backend/check.php">Vérifier la connexion</a>
        <a href="README.md">Documentation</a>
      </div>
    </div>

    ${statusChips()}
    ${authBar()}
    ${error}

    <div class="admin-tabs">
      ${tabs.map((tab) => `<button class="admin-tab ${ADMIN.tab === tab.id ? 'on' : ''}" data-tab="${tab.id}" type="button">${esc(tab.name)}</button>`).join('')}
      <button class="admin-tab" data-refresh="1" type="button" title="Relire la base">Actualiser</button>
    </div>

    <div class="admin-grid">
      <div class="stack">${content.left}</div>
      <div class="stack">${content.right}</div>
    </div>
  </div>`;
  document.getElementById('admin').replaceChildren(safeAdminFragment(adminMarkup));

  // Second relevé : un <select> non touché par l'utilisateur a déjà une valeur
  // affichée (le premier composant de la liste). On l'enregistre pour que le
  // formulaire envoie exactement ce que la page montre.
  capture();
}

function notify(text) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => el.classList.remove('show'), 3600);
}

/* ---------------------------------------------------------------------- */
/* 7. Événements                                                           */
/* ---------------------------------------------------------------------- */

async function refresh() {
  try {
    await loadTab();
    ADMIN.error = null;
  } catch (error) {
    // La base est peut-être éteinte : on l'affiche, la page reste utilisable.
    ADMIN.error = error;
    ADMIN.loaded = true;
  }
  render();
}

/* ---------------------------------------------------------------------- */
