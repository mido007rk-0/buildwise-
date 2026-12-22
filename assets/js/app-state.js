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
