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
