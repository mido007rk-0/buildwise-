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
