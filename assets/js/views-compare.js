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
